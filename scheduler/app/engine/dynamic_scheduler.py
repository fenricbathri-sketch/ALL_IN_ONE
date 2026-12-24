from app.engine import clock
from app.engine.closures import coach_closed, coach_may_differ
from app.config import active_config
import uuid
from datetime import date, datetime
from collections import defaultdict, Counter
from typing import List, Dict, Tuple, Optional, Set, Any

from app.models.student import StudentModel
from app.models.coach import CoachModel
from app.models.schedule import ScheduleResult, ScheduledClass, CoachCommunicationSlot
from app.config import (
    SystemConfig, DEFAULT_CONFIG, WEEKDAY_NAMES, batch_max_capacity, placement_rank, canonical_coach_name, level_number, may_start_class,
    normalize_batch_type
)
from app.engine.time_utils import (
    get_day_name, generate_date_range, is_slot_in_preference, parse_slot_range,
    parse_time_to_minutes, format_minutes_to_slot_time, derive_coach_availability_from_classes
)
from app.engine.coach_selector import NewPlacementCoachRules, is_sunday_tournament_slot, tournament_excluded_coaches
from app.engine.batch_builder import EngineClass, ClassMember
from app.engine.coach_capacity import Busy, busy_of_class, clash, parallel_on, too_many_students, with_student
from app.engine.coach_load import counted_day, cover_limit, cover_pools, seat_order
from app.engine.accountability import AccountabilityTracker
from app.engine.timetable_style import seats_first
from app.engine.weeks import week_dates
from app.utils.time_utils import parse_time_slot_sort_key

def resolve_coach_name(name: str) -> str:
    """Canonical coach name (upper case, aliases resolved: BRYNMOR -> BRYN)."""
    if not name:
        return "Unassigned"
    return canonical_coach_name(name)

def normalize_slot_string(slot_str: str) -> str:
    """Normalizes slots like '6:00 PM' or '18:00:00' to '06:00 PM – 07:00 PM'."""
    s = slot_str.strip()
    if "–" in s or "-" in s:
        return s
    start_min, end_min = parse_slot_range(s)
    if start_min is not None and end_min is not None:
        return f"{format_minutes_to_slot_time(start_min)} – {format_minutes_to_slot_time(end_min)}"
    return s

def weekly_partition(target_dates: List[date], config: Any = None) -> List[List[date]]:
    """Splits the dates into the academy's weeks (also when the last weekday, normally Sunday, is a day off and not in the list)."""
    from app.engine.closures import weekly_day_off
    from app.engine.weeks import first_day, last_weekday
    last = last_weekday(config)
    no_last_day = weekly_day_off(last, config)
    weeks: List[List[date]] = [[]]
    for i, d_obj in enumerate(target_dates):
        if no_last_day and weeks[-1] and first_day(d_obj, config) != first_day(weeks[-1][-1], config):
            weeks.append([])
        weeks[-1].append(d_obj)
        if get_day_name(d_obj) == last and i < len(target_dates) - 1:
            weeks.append([])
    return [w for w in weeks if w]

def weekly_targets(quota: int, num_weeks: int) -> List[int]:
    """Even weekly spread of a monthly count; the remainder goes to the earliest weeks."""
    if num_weeks <= 0:
        return []
    base, rem = divmod(max(0, quota), num_weeks)
    return [base + (1 if w < rem else 0) for w in range(num_weeks)]

def balanced_weekly_targets(quota: int, weeks: List[List[date]]) -> List[int]:
    """
    Even spread of a monthly count over the weeks, in proportion to each week's usable days, so a one-day week
    at the start or end of the month (November 2026 starts on a Sunday) takes a small share instead of a full
    week's. Leftover classes go to the weeks with the largest remaining share, earliest first. No week is asked
    for more classes than it has usable dates.
    """
    caps = [len(w) for w in weeks]
    total = sum(caps)
    if quota <= 0 or total <= 0:
        return [0 for _ in weeks]
    quota = min(quota, total)
    ideal = [quota * cap / total for cap in caps]
    targets = [int(x) for x in ideal]
    order = sorted(range(len(weeks)), key=lambda i: (-(ideal[i] - targets[i]), i))
    left = quota - sum(targets)
    while left > 0:
        progressed = False
        for i in order:
            if left > 0 and targets[i] < caps[i]:
                targets[i] += 1
                left -= 1
                progressed = True
        if not progressed:
            break
    return targets

class PlacementState:
    """
    Every class of the period being built (protected replay, recurring classes and new classes), indexed for
    the hard checks: coach overlap and daily / monthly counts, and one class per student per date.
    """
    def __init__(self, classes: List[EngineClass], config: SystemConfig):
        self.config = config
        self.duration = config.class_duration_minutes or 60
        self.parallel = parallel_on(config)      # may a coach have several classes at once? (coach_capacity.py)
        self.classes: List[EngineClass] = []
        self.by_date: Dict[str, List[EngineClass]] = defaultdict(list)
        self.coach_day: Dict[Tuple[str, str], List[EngineClass]] = defaultdict(list)
        self.coach_month: Counter = Counter()
        self.coach_counted: Counter = Counter()  # (coach, month) -> the classes that count for the waves (coach_load.py)
        self._counted_days = {wd: counted_day(wd, config) for wd in WEEKDAY_NAMES}
        self.student_dates: Dict[str, Counter] = defaultdict(Counter)
        self.used_ids: Set[str] = set()
        for cls in classes:
            self.add_class(cls)

    def add_class(self, cls: EngineClass):
        self.classes.append(cls)
        self.by_date[cls.date].append(cls)
        self.coach_day[(cls.coach_key, cls.date)].append(cls)
        self.coach_month[(cls.coach_key, cls.date[:7])] += 1
        self.coach_counted[(cls.coach_key, cls.date[:7])] += self._counts(cls)
        self.used_ids.add(cls.class_id)
        for m in cls.members:
            self.student_dates[m.student_id][cls.date] += 1

    def remove_class(self, cls: EngineClass):
        self.classes.remove(cls)
        self.by_date[cls.date].remove(cls)
        self.coach_day[(cls.coach_key, cls.date)].remove(cls)
        self.coach_month[(cls.coach_key, cls.date[:7])] -= 1
        self.coach_counted[(cls.coach_key, cls.date[:7])] -= self._counts(cls)
        self.used_ids.discard(cls.class_id)
        for m in cls.members:
            self.student_dates[m.student_id][cls.date] -= 1

    def _counts(self, cls: EngineClass) -> int:
        return 0 if getattr(cls, "tournament", None) or not self._counted_days.get(cls.day, True) else 1

    def own_classes(self, student_id: str) -> List[EngineClass]:
        """The student's regular classes of the period, also the ones that repeat from last month."""
        return [c for d, n in self.student_dates[student_id].items() if n > 0 for c in self.by_date[d]
                if not getattr(c, "tournament", None) and student_id in c.member_ids()]

    def home_coach(self, student_id: str) -> Optional[str]:
        """The main coach a student already has (an existing student who is short of classes keeps them); None for a new student."""
        used = Counter(c.coach_key for c in self.own_classes(student_id))
        return max(sorted(used), key=lambda c: used[c]) if used else None

    def add_member(self, cls: EngineClass, member: ClassMember):
        cls.add_member(member, placed=True)
        self.student_dates[member.student_id][cls.date] += 1

    def remove_member(self, cls: EngineClass, student_id: str):
        cls.remove_member(student_id)
        self.student_dates[student_id][cls.date] -= 1

    def move_member(self, cls: EngineClass, to: EngineClass, student_id: str):
        """From one class into another on the same date. Who was placed by this run stays so; the others still count as repeating."""
        placed, member = student_id in cls.placed_ids, next(m for m in cls.members if m.student_id == student_id)
        self.remove_member(cls, student_id)
        to.add_member(member, placed=placed)
        self.student_dates[student_id][to.date] += 1

    def student_busy(self, student_id: str, date_str: str) -> bool:
        return self.student_dates[student_id][date_str] > 0

    def coach_classes_on(self, coach_key: str, date_str: str) -> int:
        return len(self.coach_day[(coach_key, date_str)])

    def coach_classes_in_week(self, coach_key: str, date_str: str) -> int:
        """The coach's classes in the academy's week of this date, tournaments too (as engine v2 and the change checks count them)."""
        return sum(len(self.coach_day.get((coach_key, d), ())) for d in week_dates(date_str, self.config))

    def coach_classes_in_month(self, coach_key: str, month: str) -> int:
        return self.coach_month[(coach_key, month)]

    def coach_overlap(self, coach_key: str, date_str: str, start_min: int, level: Optional[str] = None,
                      batch_type: Optional[str] = None, students: int = 1) -> Optional[EngineClass]:
        """
        The coach's class that stops a new class at start_min, if any: with one class at a time every class in those minutes,
        otherwise what coach_capacity.clash says about a class of this level, type and size.
        """
        if self.parallel:
            mine = {c.class_id: c for c in self.coach_day[(coach_key, date_str)]}
            found = clash(coach_key, Busy(start_min, self.duration, None, (level,) if level else (), batch_type, students),
                          [busy_of_class(c, self.duration) for c in mine.values()], self.config)
            return mine[found.other.class_id] if found else None
        end_min = start_min + self.duration
        for other in self.coach_day[(coach_key, date_str)]:
            if other.start_min < end_min and start_min < other.start_min + self.duration:
                return other
        return None

    def seat_allowed(self, cls: EngineClass) -> bool:
        """May one more student come, as far as the coach's other classes at that time are concerned (most students at once)?"""
        if not self.parallel:
            return True
        others = [busy_of_class(c, self.duration) for c in self.coach_day[(cls.coach_key, cls.date)] if c is not cls]
        return too_many_students(cls.coach_key, with_student(busy_of_class(cls, self.duration)), others, self.config) is None

    def new_class_id(self, date_str: str, coach_key: str, time_slot: str) -> str:
        base = f"CLS_{date_str}_{coach_key}_{time_slot.replace(':', '').replace(' ', '')}"
        cls_id, n = base, 2
        while cls_id in self.used_ids:
            cls_id, n = f"{base}_{n}", n + 1
        return cls_id

class PlacementOption:
    def __init__(self, kind: str, date_str: str, day: str, start_min: int, coach_key: str,
                 level_rank: int, pref_miss: int, cls: Optional[EngineClass] = None):
        self.kind = kind  # 'join' or 'new'
        self.date_str = date_str
        self.day = day
        self.start_min = start_min
        self.coach_key = coach_key
        self.level_rank = level_rank  # 0 exact level, 1 one level above/below
        self.pref_miss = pref_miss    # 1 when outside the student's stated time window for that day
        self.cls = cls
        self.is_exception = False
        self.over_max = 0             # 1 = a new class for a coach already at their monthly maximum (soft: last choice)

class NewStudentPlacer:
    """
    Places new students (and explicit reschedules) per spec §3, around every class already in the state:
    strict batch type, exact level first then one level apart (Basic 1 isolated), capacities G 8 / L 3 / I 1,
    strict coach qualification, coordinators never, the slot permission gate (§4), coach windows and caps (§5),
    no coach overlap (coach_capacity.py), one class per student per date. The monthly count is spread evenly over the weeks.
    One main coach: the one who can teach most of the student's classes themselves; only the last 1-3 classes they cannot take go to
    1-2 other coaches (Sundays: coach_may_differ). A free seat comes before a new class, the fullest class first. New classes go to
    the coaches in waves (coach_load.py). Deterministic: same input, same output.
    """
    def __init__(self, state: PlacementState, rules: NewPlacementCoachRules, config: SystemConfig):
        self.state = state
        self.rules = rules
        self.config = config
        self.reject_reasons: Dict[str, Counter] = defaultdict(Counter)
        self._start_cache: Dict[Tuple[str, str], List[int]] = {}

    def _allowed_starts(self, student: StudentModel, day: str) -> List[int]:
        key = (student.student_id, day)
        if key not in self._start_cache:
            # Same rule as the suggestions: the permission gate, narrowed by the student's stated day
            # windows / time preference (a stated window is a hard limit, not a ranking hint)
            from app.engine.suggestion_engine import student_day_starts
            self._start_cache[key] = [parse_time_to_minutes(t) for t in student_day_starts(student.model_dump(), day, self.config)]
        return self._start_cache[key]

    def _coach_rank(self, coach_key: str, student: StudentModel, month: str, new_class: bool = True) -> Tuple[int, int, int]:
        """The coach the student asked for, then the one order for new classes: wave, place in the list (a free seat has no wave)."""
        preferred = canonical_coach_name(student.preferred_coach) if student.preferred_coach else ""
        wave, place = self.rules.new_class_order(coach_key, student.student_level, month, self.state.coach_counted[(coach_key, month)])
        return (0 if preferred and coach_key == preferred else 1, wave if new_class else 0, place)

    def _options_on(self, student: StudentModel, d_obj: date, coach_filter: List[str], together: int = 1) -> List[PlacementOption]:
        """together: how many students a new class would start with (a batch type can refuse to start one under its minimum)."""
        sid = student.student_id
        d_str = d_obj.strftime("%Y-%m-%d")
        day = get_day_name(d_obj)
        from app.engine.closures import coach_closed, regular_class_day
        if not regular_class_day(day, self.config):       # a weekly day off, or a Sunday kept for tournaments
            return []
        level, b_type = student.student_level, normalize_batch_type(student.batch_type)
        starts = self._allowed_starts(student, day)
        pref = student.get_day_preference(day)
        # Clevermate: a coach on declared leave that date takes no class (academy holidays never reach the placer)
        coach_filter = [c for c in coach_filter if not coach_closed(d_str, c, self.config)]
        allowed_coaches = set(coach_filter)
        excluded_tournament = tournament_excluded_coaches(self.config)
        options: List[PlacementOption] = []

        def pref_miss(start_min: int) -> int:
            slot = f"{format_minutes_to_slot_time(start_min)} – {format_minutes_to_slot_time(start_min + self.state.duration)}"
            return 0 if is_slot_in_preference(slot, pref) else 1

        # 1. Existing classes the student may join (they keep their coach and time)
        for cls in self.state.by_date.get(d_str, []):
            if cls.start_min not in starts or cls.coach_key not in allowed_coaches:
                continue
            if not self.rules.is_qualified(cls.coach_key, level):
                continue
            comp, _ = cls.join_compatibility(level, b_type, self.config)
            if comp is None or not self.state.seat_allowed(cls):
                continue
            if cls.coach_key in excluded_tournament and is_sunday_tournament_slot(day, cls.time_slot, level, b_type, self.config):
                continue
            options.append(PlacementOption("join", d_str, day, cls.start_min, cls.coach_key,
                                           0 if comp == "exact" else 1, pref_miss(cls.start_min), cls))

        # 2. A new class of the student's own level (always an exact-level option)
        for start_min in starts if may_start_class(b_type, together, self.config) else []:
            for coach_key in coach_filter:
                if self.state.coach_overlap(coach_key, d_str, start_min, level, b_type):
                    self.reject_reasons[sid][f"{coach_key} already teaches at that time"] += 1
                    continue
                ok, reason = self.rules.check_new_class(
                    coach_key, day, start_min,
                    classes_that_day=self.state.coach_classes_on(coach_key, d_str),
                    classes_this_month=self.state.coach_classes_in_month(coach_key, d_str[:7]),
                    sunday_tournament=is_sunday_tournament_slot(day, format_minutes_to_slot_time(start_min), level, b_type, self.config)
                )
                full = self._week_full(coach_key, d_str) if ok else None
                if not ok or full:
                    self.reject_reasons[sid][full or reason] += 1
                    continue
                opt = PlacementOption("new", d_str, day, start_min, coach_key, 0, pref_miss(start_min))
                opt.over_max = 1 if self.rules.over_monthly_max(coach_key, self.state.coach_classes_in_month(coach_key, d_str[:7])) else 0
                options.append(opt)
        return options

    @staticmethod
    def _pattern_rank(opt: "PlacementOption", pattern: Set[Tuple[str, int, str]], weekly_slots: int) -> Tuple[int, int]:
        """
        Weekly timing consistency: (miss, distance). miss 0 = repeats one of the student's weekly slots (same
        weekday, time and coach) or nothing is chosen yet; 1 = a new weekday while the weekly routine is still being
        set up; 2 = a one-off timing. distance = minutes from the nearest routine time (+90 for another coach), so
        the nearest feasible alternative wins when the usual slot is not free. Only ranks options; every option
        here already passed the hard rules.
        """
        if not pattern or (opt.day, opt.start_min, opt.coach_key) in pattern:
            return (0, 0)
        days = {d for d, _, _ in pattern}
        miss = 1 if (opt.day not in days and len(days) < weekly_slots) else 2
        dist = min(abs(opt.start_min - s) + (0 if c == opt.coach_key else 90) for _, s, c in pattern)
        return (miss, dist)

    def _week_full(self, coach_key: str, date_str: str) -> Optional[str]:
        return self.rules.week_full(coach_key, lambda: self.state.coach_classes_in_week(coach_key, date_str))

    def _weeks_free(self, student: StudentModel, opt: "PlacementOption") -> Tuple[int, int]:
        """
        How many dates of the period on the option's weekday could repeat it, and how many there are: the coach already
        teaches a class at that start (to join) or is free then (to open one), and the student is free that day. A ranking
        hint only; each later class is still checked against every rule when it is placed.
        """
        n = dates = 0
        for d in getattr(self, "_period_dates", []):
            if get_day_name(d) != opt.day:
                continue
            d_str = d.strftime("%Y-%m-%d")
            if self.state.student_busy(student.student_id, d_str):
                continue
            dates += 1
            busy = self.state.coach_overlap(opt.coach_key, d_str, opt.start_min, student.student_level, normalize_batch_type(student.batch_type))
            if opt.kind == "join" and self.state.parallel:
                n += 1 if any(c.start_min == opt.start_min for c in self.state.coach_day[(opt.coach_key, d_str)]) else 0
            elif opt.kind == "join":
                n += 1 if busy is not None and busy.start_min == opt.start_min else 0
            else:
                n += 1 if busy is None and not self._week_full(opt.coach_key, d_str) else 0
        return n, dates

    def _best(self, student: StudentModel, dates: List[date], coach_filter: List[str], chosen: Set[str],
              pattern: Optional[Set[Tuple[str, int, str]]] = None, weekly_slots: int = 1) -> Optional[PlacementOption]:
        if not coach_filter:
            return None
        chosen_dates = [datetime.strptime(c, "%Y-%m-%d").date() for c in chosen]
        fill_first = seats_first(self.config)
        best, best_key = None, None
        for d_obj in dates:
            d_str = d_obj.strftime("%Y-%m-%d")
            if d_str in chosen or self.state.student_busy(student.student_id, d_str):
                continue
            # Spread a student's classes: avoid back-to-back days when another day works
            adjacent = 1 if any(abs((d_obj - c).days) == 1 for c in chosen_dates) else 0
            for opt in self._options_on(student, d_obj, coach_filter):
                # Same weekday, time and coach every week comes right after the exact level. While the weekly routine is
                # being set up a free seat comes before a new class: a class that repeats (nearly) every week, the fullest one
                # first. Among new classes the time that is free in more weeks wins (so the routine can repeat)
                (miss, distance), joins = self._pattern_rank(opt, pattern or set(), weekly_slots), opt.kind == "join"
                weeks, of = self._weeks_free(student, opt) if miss == 1 or not pattern else (0, 0)
                # The coach part follows the one coach ranking: the student's own wish, wave, place in the list, then over the
                # monthly maximum (soft), then id. The coach's preferred timing only decides between equal times
                key = (opt.level_rank, 1 if fill_first and not joins else 0, miss, 0 if joins else 1, 1 if weeks < of - 1 else 0,
                       seat_order(student.batch_type, len(opt.cls.members), self.config) if joins else 0, distance, -weeks, opt.pref_miss,
                       self.rules.preferred_miss(opt.coach_key, opt.day, opt.start_min), adjacent,
                       d_str, opt.start_min, self._coach_rank(opt.coach_key, student, d_str[:7], not joins), opt.over_max, opt.coach_key)
                if best_key is None or key < best_key:
                    best, best_key = opt, key
        return best

    def _apply(self, opt: PlacementOption, member: ClassMember, ops: list):
        if opt.kind == "join":
            self.state.add_member(opt.cls, member)
            ops.append(("join", opt.cls, opt))
        else:
            time_slot = format_minutes_to_slot_time(opt.start_min)
            cls = EngineClass(
                class_id=self.state.new_class_id(opt.date_str, opt.coach_key, time_slot),
                date=opt.date_str,
                day=opt.day,
                start_min=opt.start_min,
                time_slot=time_slot,
                coach_name=opt.coach_key,
                origin="new"
            )
            self.state.add_class(cls)
            self.state.add_member(cls, member)
            ops.append(("new", cls, opt))

    def _undo(self, ops: list, student_id: str):
        for kind, cls, _ in reversed(ops):
            if kind == "join":
                self.state.remove_member(cls, student_id)
            else:
                self.state.remove_member(cls, student_id)
                self.state.remove_class(cls)

    def _cover(self, student_id: str, primary: Optional[str], months: Set[str]) -> Counter:
        """coach -> the student's counted cover classes in `months` (YYYY-MM): the limit is per month, so a month built in the same run
        after another one gets its own allowance (SCH-06); not with the main coach, not on Sunday, not a substitute for the main coach's
        leave. The main coach (home_coach) still comes from every month in the run."""
        return Counter(c.coach_key for c in self.state.own_classes(student_id)
                       if c.date[:7] in months and c.coach_key != primary and not coach_may_differ(c.day, self.config) and not coach_closed(c.date, primary, self.config))

    def _plan(self, student: StudentModel, member: ClassMember, quota: int, weeks: List[List[date]],
              primary: str, others: List[str]) -> Tuple[list, Dict[str, Any]]:
        """Greedy plan with one main coach; Sundays may use another coach (coach_may_differ), and what the main coach cannot take goes
        to ONE other coach, for at most the batch type's "most classes a second coach may give" (coach_load.cover_pools). A date
        the main coach is on leave may go to any coach: a one-day substitute, not counted."""
        ops: list = []
        chosen: Set[str] = set()
        targets = balanced_weekly_targets(quota, weeks)
        all_dates = [d for w in weeks for d in w]
        cover = self._cover(student.student_id, primary, {d.strftime("%Y-%m") for d in all_dates})
        self._period_dates = all_dates
        sundays = [d for d in all_dates if coach_may_differ(get_day_name(d), self.config)]
        # The student's weekly routine (weekday, start, coach), built from the first classes placed
        pattern: Set[Tuple[str, int, str]] = set()
        weekly_slots = max(targets) if targets else 1

        def place_one(dates: List[date], allow_cover: bool) -> bool:
            opt = self._best(student, dates, [primary], chosen, pattern, weekly_slots)
            if opt is None:
                opt = self._best(student, [d for d in dates if d in sundays], others, chosen, pattern, weekly_slots)
            if opt is None and allow_cover:      # the main coach's leave: a one-day substitute, not counted (the cover coach first)
                leave = [d for d in dates if d not in sundays and coach_closed(d.isoformat(), primary, self.config)]
                for pool in ([c for c in others if c in cover], others):
                    opt = opt or self._best(student, leave, pool, chosen, pattern, weekly_slots)
                if opt is not None:
                    opt.is_exception = True
            if opt is None and allow_cover:
                # the one cover coach the batch type allows (coach_load.cover_pools), the one who covers already first
                for pool in cover_pools(cover, others, student.batch_type, self.config):
                    opt = opt or self._best(student, [d for d in dates if d not in sundays], pool, chosen, pattern, weekly_slots)
                if opt is not None:
                    opt.is_exception = True
                    cover[opt.coach_key] += 1
            if opt is None:
                return False
            self._apply(opt, member, ops)
            chosen.add(opt.date_str)
            routine_days = {d for d, _, _ in pattern}
            if opt.day not in routine_days and len(routine_days) < weekly_slots:
                pattern.add((opt.day, opt.start_min, opt.coach_key))
            return True

        # Week by week at the even share; a week that cannot take its share passes it on to the next week
        carry = 0
        for w_idx, w_dates in enumerate(weeks):
            need = targets[w_idx] + carry
            got = 0
            while got < need and len(ops) < quota and place_one(w_dates, allow_cover=False):
                got += 1
            carry = need - got
        # Anything still missing: any free date of the period (cover coaches are allowed here)
        while len(ops) < quota and place_one(all_dates, allow_cover=True):
            pass

        stats = {
            "placed": len(ops),
            "own": sum(1 for _, _, opt in ops if not opt.is_exception),
            "joins": sum(1 for k, _, _ in ops if k == "join"),
            "adjacent": sum(1 for _, _, opt in ops if opt.level_rank > 0),
            "over_max": sum(1 for _, _, opt in ops if getattr(opt, "over_max", 0))
        }
        return ops, stats

    def place_student(self, student: StudentModel, quota: int, dates: List[date]) -> Dict[str, Any]:
        """Places one student. Returns {placed, quota, coach, reason, notes}."""
        sid = student.student_id
        result = {"placed": 0, "quota": quota, "coach": None, "reason": None, "notes": []}
        if quota <= 0:
            result["reason"] = "QUOTA_NOT_GIVEN: No monthly class count was given for this student, so nothing was placed."
            return result

        usable = self._usable(student, dates)
        if not usable:
            avail_days = [d for d in ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] if student.is_available_on_day(d)]
            result["reason"] = f"STUDENT_UNAVAILABLE: Available on {len(avail_days)} day(s) ({', '.join(avail_days) if avail_days else 'None'}) and none of them falls in this period."
            return result

        candidates = self.rules.qualified_coaches(student.student_level)
        if not candidates:
            result["reason"] = (
                f"NO_QUALIFIED_COACH: No coach qualified to teach level '{student.student_level}'. "
                f"No active trainer is listed for this level in the coach priority (coordinators never teach)."
            )
            return result

        if level_number(student.student_level, self.config) is None:
            result["reason"] = (
                f"LEVEL_UNKNOWN: Level '{student.student_level}' is not one of the academy's levels, so no trainer "
                f"or class can be matched. Set the student's level first."
            )
            return result

        if not any(self._allowed_starts(student, get_day_name(d)) for d in usable):
            result["reason"] = "NO_PERMITTED_SLOT: None of the student's available days has a slot they may use (permission-only slots need an explicit request)."
            return result

        member = ClassMember(sid, student.student_name, student.student_level, student.batch_type)
        weeks = self._weeks(student, dates)

        # Try every qualified coach as the student's main coach. Best plan: most classes placed, fewest one-level-apart classes
        # (exact level first), most classes with the main coach, then the tie-breaks: the coach the student asked for, more free
        # seats used, the order for new classes (wave, place in the list). An existing student who is short keeps their coach
        best_key, best_primary = None, None
        home = self.state.home_coach(sid)
        month = dates[0].strftime("%Y-%m") if dates else ""
        for primary in [home] if home in candidates else candidates:
            others = [c for c in candidates if c != primary]
            ops, stats = self._plan(student, member, quota, weeks, primary, others)
            self._undo(ops, sid)
            wish, wave, place = self._coach_rank(primary, student, month, new_class=stats["joins"] < stats["placed"])
            key = (
                -stats["placed"],
                stats["adjacent"],
                -stats["joins"] if seats_first(self.config) else 0,
                -stats["own"],
                wish,
                -stats["joins"],
                wave,
                place,
                stats["over_max"],
                primary
            )
            if best_key is None or key < best_key:
                best_key, best_primary = key, primary

        others = [c for c in candidates if c != best_primary]
        ops, stats = self._plan(student, member, quota, weeks, best_primary, others)
        result["placed"] = stats["placed"]
        result["coach"] = best_primary
        self._note(student, ops, best_primary)

        if stats["placed"] < quota:
            top = [r for r, _ in self.reject_reasons[sid].most_common(2)]
            detail = "; ".join(top) if top else "no compatible class or free coach slot was left"
            result["reason"] = (
                f"NO_VALID_SLOT: Placed {stats['placed']} of {quota} classes. Coach capacity or slots exhausted for "
                f"'{student.student_level}' ({normalize_batch_type(student.batch_type) or '?'}) on the student's available days: {detail}."
            )
        return result

    @staticmethod
    def _usable(student: StudentModel, dates: List[date]) -> List[date]:
        return [d for d in dates if student.is_available_on_day(get_day_name(d))
                and (not student.start_date or d.strftime("%Y-%m-%d") >= str(student.start_date)[:10])]

    def _weeks(self, student: StudentModel, dates: List[date]) -> List[List[date]]:
        usable = set(self._usable(student, dates))
        return [w for w in ([d for d in w if d in usable] for w in weekly_partition(dates, self.config)) if w]

    def _note(self, student: StudentModel, ops: list, main_coach: str):
        """Writes on every class how the student came into it."""
        sid = student.student_id
        for kind, cls, opt in ops:
            level_note = "exact level" if opt.level_rank == 0 else "one level apart (no exact-level option was free)"
            if kind == "join":
                how = f"joined the existing {cls.time_slot} class with {cls.coach_key} ({level_note})"
            else:
                how = f"new {normalize_batch_type(student.batch_type)} class with {cls.coach_key} at {cls.time_slot}"
            if cls.coach_key != main_coach:
                how += (f"; Sunday class (main coach {main_coach})" if coach_may_differ(cls.day, self.config)
                        else f"; covers a class {main_coach} (main coach) has no hour for")
            cls.warnings.append(f"New placement: {student.student_name} ({sid}) {how}.")

    def open_together(self, todo: List[Tuple[StudentModel, int, List[date]]], results: Dict[str, Dict[str, Any]]):
        """
        The new classes of the batch types that start none under their minimum (under_size_policy 'block'): place_student opens none for
        one student, so the students of one type and level who are still short get weekly times they share. The time that gives the most
        classes comes first, on the dates when enough of them can come; each student keeps one coach (Sundays excepted, see coach_may_differ). Then whoever is
        still short takes a free seat. todo = (student, quota, dates); results is completed. Nothing to do without such a type.
        """
        from app.engine.reason_text import class_too_small_text
        groups: Dict[Tuple[str, str], List[Tuple[StudentModel, int, List[date]]]] = defaultdict(list)
        for student, quota, dates in todo:
            if not may_start_class(student.batch_type, 1, self.config) and str(results[student.student_id]["reason"]).startswith("NO_VALID_SLOT"):
                groups[(normalize_batch_type(student.batch_type), student.student_level)].append((student, quota, dates))
        for (b_type, _), short in groups.items():
            for student, _, _ in short:
                if not results[student.student_id]["placed"]:
                    results[student.student_id]["coach"] = None
            while self._open_shared_time(b_type, short, results):
                pass
            for student, quota, dates in short:
                result = results[student.student_id]
                self._join_more(student, quota, dates, result)
                result["reason"] = None if result["placed"] >= quota else (
                    f"NO_VALID_SLOT: Placed {result['placed']} of {quota} classes. {class_too_small_text(b_type, self.config)}")

    def _open_shared_time(self, b_type: str, short: List[Tuple[StudentModel, int, List[date]]], results: Dict[str, Dict[str, Any]]) -> bool:
        """One weekly time (weekday, start, coach) for the students of open_together, on every date when enough can come. False when there is none."""
        left = {st.student_id: quota - results[st.student_id]["placed"] for st, quota, _ in short}
        coming: Dict[Tuple[str, int, str], Dict[str, list]] = defaultdict(lambda: defaultdict(list))
        for student, _, dates in short:
            sid = student.student_id
            if left[sid] <= 0:
                continue
            main, qualified = results[sid]["coach"], self.rules.qualified_coaches(student.student_level)
            for d_obj in self._usable(student, dates):
                d_str, day = d_obj.strftime("%Y-%m-%d"), get_day_name(d_obj)
                if self.state.student_busy(sid, d_str):
                    continue
                for opt in self._options_on(student, d_obj, qualified if main is None or coach_may_differ(day, self.config) else [main], together=len(short)):
                    if opt.kind == "new":
                        coming[(day, opt.start_min, opt.coach_key)][d_str].append((student, opt))
        best, best_key = None, None
        for (day, start_min, coach), by_date in coming.items():
            need, plan = dict(left), []
            for d_str in sorted(by_date):
                who = sorted((x for x in by_date[d_str] if need[x[0].student_id] > 0), key=lambda x: (-need[x[0].student_id], x[0].student_id))
                who = who[:batch_max_capacity(b_type, self.config)]
                while who and self.state.parallel and self.state.coach_overlap(coach, d_str, start_min, who[0][0].student_level, b_type, len(who)):
                    who.pop()          # with all of them the coach would have too many students at once
                if who and may_start_class(b_type, len(who), self.config):
                    plan.append(who)
                    for student, _ in who:
                        need[student.student_id] -= 1
            if not plan:
                continue
            seats, month = [x for who in plan for x in who], min(by_date)[:7]
            key = (-len(seats), sum(o.pref_miss for _, o in seats), self.rules.preferred_miss(coach, day, start_min),
                   self.rules.new_class_order(coach, seats[0][0].student_level, month, self.state.coach_counted[(coach, month)]),
                   sum(o.over_max for _, o in seats), WEEKDAY_NAMES.index(day), start_min, coach)
            if best_key is None or key < best_key:
                best, best_key = plan, key
        for who in best or []:
            cls = None
            for student, opt in who:
                member, ops = ClassMember(student.student_id, student.student_name, student.student_level, student.batch_type), []
                if cls is not None:
                    opt = PlacementOption("join", opt.date_str, opt.day, opt.start_min, opt.coach_key, 0, opt.pref_miss, cls)
                self._apply(opt, member, ops)
                cls = ops[0][1]
                result = results[student.student_id]
                result["placed"] += 1
                result["coach"] = result["coach"] or opt.coach_key
                self._note(student, ops, result["coach"])
        return best is not None

    def _join_more(self, student: StudentModel, quota: int, dates: List[date], result: Dict[str, Any]):
        """Free seats for the classes a student is still short of: their main coach, then cover coaches as in place_student."""
        if not result["placed"]:
            result.update(self.place_student(student, quota, dates))
            return
        sid, main = student.student_id, result["coach"]
        others = [c for c in self.rules.qualified_coaches(student.student_level) if c != main]
        ops, _ = self._plan(student, ClassMember(sid, student.student_name, student.student_level, student.batch_type), quota - result["placed"],
                            self._weeks(student, dates), main, others)
        self._note(student, ops, main)
        result["placed"] += len(ops)

    def fill_gaps(self, todo: List[Tuple[StudentModel, int, List[date]]], results: Dict[str, Dict[str, Any]]):
        """
        Nobody stays short while a coach the batch type allows still has a matching hour or a free seat: the classes that the main coach
        and the cover classes left open go to the main coach or the one cover coach (coach_load.cover_pools), the one who can take the
        most first; any other coach only on a date the main coach is on leave (a one-day substitute). The student furthest behind goes first.
        """
        short = [(st, q, dates) for st, q, dates in todo if str(results[st.student_id].get("reason") or "").startswith("NO_VALID_SLOT")]
        for student, quota, dates in sorted(short, key=lambda x: (placement_rank(x[0].batch_type), results[x[0].student_id]["placed"] / max(1, x[1]), placement_order_key(x[0]))):
            sid, result = student.student_id, results[student.student_id]
            member = ClassMember(sid, student.student_name, student.student_level, student.batch_type)
            weeks, month = self._weeks(student, dates), dates[0].strftime("%Y-%m") if dates else ""
            while result["placed"] < quota:
                best, best_key = None, None
                qualified = self.rules.qualified_coaches(student.student_level)
                main = self.state.home_coach(sid)
                cover = self._cover(sid, main, {month})
                allowed = {c for pool in cover_pools(cover, [c for c in qualified if c != main], student.batch_type, self.config) for c in pool}
                limit = cover_limit(student.batch_type, self.config)
                need = quota - result["placed"]

                def scope(coach: str) -> Tuple[List[List[date]], int]:
                    if main is None or coach == main:
                        return weeks, need
                    if coach in allowed:
                        return weeks, need if limit is None else min(need, max(0, limit - sum(cover.values())))
                    return [[d for d in w if coach_closed(d.isoformat(), main, self.config)] for w in weeks], need

                for coach in qualified:
                    w, n = scope(coach)
                    if n <= 0 or not any(w):
                        continue
                    ops, stats = self._plan(student, member, n, w, coach, [])
                    self._undo(ops, sid)
                    key = (-stats["placed"], stats["adjacent"], -stats["joins"], self._coach_rank(coach, student, month), coach)
                    if stats["placed"] and (best_key is None or key < best_key):
                        best, best_key = coach, key
                if best is None:
                    break
                w, n = scope(best)
                ops, stats = self._plan(student, member, n, w, best, [])
                result["coach"] = result["coach"] or best
                self._note(student, ops, result["coach"])
                result["placed"] += stats["placed"]
            if result["placed"] >= quota:
                result["reason"] = None
            else:
                result["reason"] = f"NO_VALID_SLOT: Placed {result['placed']} of {quota} classes.{result['reason'].split(' classes.', 1)[-1]}"


def placement_order_key(student: StudentModel) -> Tuple[int, int, str]:
    """Deterministic order: whose batch type gets the coach hours first (config.placement_rank: Individual, Squad, Group); lower
    levels first; then student id."""
    return (placement_rank(student.batch_type), level_number(student.student_level) or 99, student.student_id)

def place_new_students(
    students: List[StudentModel],
    coaches: List[CoachModel],
    target_dates: List[date],
    config: Optional[SystemConfig] = None,
    existing_classes: Optional[List[EngineClass]] = None,
    derived_availability: Optional[Dict[str, dict]] = None,
    quotas: Optional[Dict[str, int]] = None,
    allowed_dates: Optional[Dict[str, Set[str]]] = None
) -> Tuple[PlacementState, Dict[str, Dict[str, Any]]]:
    """
    Places the given students around existing_classes (which are never changed, only joined).
    quotas: student_id -> classes to place (default: required_classes).
    allowed_dates: student_id -> ISO dates the student may be placed on (default: every target date).
    Returns (state with every class, {student_id: placement result}).
    """
    config = config if config is not None else active_config()
    state = PlacementState(list(existing_classes or []), config)
    rules = NewPlacementCoachRules(coaches, config, derived_availability, share_percent=0)   # v1: the old first wave (coach_load.py)
    placer = NewStudentPlacer(state, rules, config)
    results: Dict[str, Dict[str, Any]] = {}
    todo: List[Tuple[StudentModel, int, List[date]]] = []
    for student in sorted(students, key=placement_order_key):
        quota = (quotas or {}).get(student.student_id, student.required_classes)
        dates = target_dates
        if allowed_dates is not None and student.student_id in allowed_dates:
            dates = [d for d in target_dates if d.strftime("%Y-%m-%d") in allowed_dates[student.student_id]]
        results[student.student_id] = placer.place_student(student, quota, dates)
        todo.append((student, quota, dates))
    placer.open_together(todo, results)
    placer.fill_gaps(todo, results)
    return state, results

def derive_all_coach_availability(classes: List[Dict[str, Any]], config: SystemConfig) -> Dict[str, dict]:
    """Uploaded-schedule availability for every coach without a table entry (GRIER, MABEL, SAGE)."""
    return {
        canonical_coach_name(c): derive_coach_availability_from_classes(classes, c)
        for c in config.absolute_schedule_derived_coaches
    }

def build_coach_schedule(scheduled_classes: List[ScheduledClass]) -> List[CoachCommunicationSlot]:
    """Output 1: coaches teaching at each (date, day, time slot)."""
    coach_schedule_map: Dict[Tuple[str, str, str], List[str]] = defaultdict(list)
    for s_cls in scheduled_classes:
        key = (s_cls.date, s_cls.day, s_cls.time_slot)
        if s_cls.coach_name and s_cls.coach_name != "Unassigned":
            if s_cls.coach_name not in coach_schedule_map[key]:
                coach_schedule_map[key].append(s_cls.coach_name)
    return [
        CoachCommunicationSlot(date=k[0], day=k[1], time_slot=k[2], coaches=v)
        for k, v in sorted(coach_schedule_map.items(), key=lambda item: (parse_time_slot_sort_key(item[0][0], item[0][2]), item[0][2]))
    ]

def run_dynamic_scheduler(
    students: List[StudentModel],
    coaches: List[CoachModel],
    start_date: date,
    end_date: date,
    config: Optional[SystemConfig] = None,
    schedule_id: Optional[str] = None,
    master_batches: Optional[List[Dict[str, Any]]] = None,
    random_seed: int = 42
) -> ScheduleResult:
    """
    New-placement scheduler: every given student is placed as a NEW student with the §3 rules (see
    NewStudentPlacer), on an empty calendar. run_scheduler uses the same placer around the protected and
    recurring classes. Deterministic; master_batches and random_seed are accepted for compatibility only.
    - Zero-loss invariant: Required = Scheduled + Deficit, with a reason for every deficit.
    """
    config = config if config is not None else active_config()
    if not schedule_id:
        schedule_id = f"SCH_{uuid.uuid4().hex[:8].upper()}"

    if not students:
        return ScheduleResult(
            schedule_id=schedule_id,
            start_date=start_date.strftime("%Y-%m-%d"),
            end_date=end_date.strftime("%Y-%m-%d"),
            total_students_considered=0,
            successfully_scheduled_students=0,
            unscheduled_students_count=0,
            accountability_passed=True,
            scheduled_classes=[],
            unscheduled_records=[],
            coach_schedule=[],
            created_at=clock.real_now().isoformat(),
            status="Empty"
        )

    from app.engine.reference_scheduler import load_absolute_source
    target_dates = generate_date_range(start_date, end_date)
    derived = derive_all_coach_availability(load_absolute_source().get("classes", []), config)
    state, results = place_new_students(students, coaches, target_dates, config, [], derived)

    tracker = AccountabilityTracker(students)
    scheduled_classes: List[ScheduledClass] = []
    for cls in sorted(state.classes, key=lambda c: (c.date, c.start_min, c.coach_key)):
        s_cls = cls.to_scheduled_class(None, config)
        if s_cls:
            scheduled_classes.append(s_cls)
            for sid in s_cls.student_ids:
                tracker.record_class_scheduled(sid)
    for sid, res in results.items():
        if res.get("reason"):
            tracker.record_failure_reason(sid, res["reason"])

    total_in, scheduled_cnt, unscheduled_cnt, acc_passed, unscheduled_recs = tracker.generate_report()
    return ScheduleResult(
        schedule_id=schedule_id,
        status="Draft",
        start_date=start_date.strftime("%Y-%m-%d"),
        end_date=end_date.strftime("%Y-%m-%d"),
        total_students_considered=len(students),
        successfully_scheduled_students=scheduled_cnt,
        unscheduled_students_count=unscheduled_cnt,
        accountability_passed=acc_passed,
        scheduled_classes=scheduled_classes,
        unscheduled_records=unscheduled_recs,
        coach_schedule=build_coach_schedule(scheduled_classes),
        created_at=clock.real_now().isoformat()
    )

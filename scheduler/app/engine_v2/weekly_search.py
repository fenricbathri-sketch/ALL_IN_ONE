"""
Absolute Weekly Schedule, step L2d: one fixed week for the whole academy (docs/features/17_absolute_weekly_schedule.md, section 10).

The question: which weekly times (weekday, start, coach) give as many students as possible their whole monthly number, the same every
week? Never a class on an odd date: what does not fit into the week is reported as short, and an Admin solves it once.

How:
  1. A model month of exactly 4 weeks (a February of 28 days that starts on the academy's first weekday), on copies of the data without
     holidays, leave, breaks, start dates and temporary changes: only what is true every week.
  2. The Sunday tournaments, as every Build makes them. The regular number = monthly number minus the student's Sundays.
  3. The solver of engine v2 (model.py + cpsat.py) gives whole weekly times, one coach for each student. It is asked twice, as a Build
     does (with and without the coaches' first share).
  4. Whoever is short is completed: the missing times with the same coach, else the whole week with another one. A seat in a class of the
     same level comes first, then a new class, then a seat one level apart where the batch type or Mixed allows it.
  5. A second coach, never a third: by itself only for a part of a weekly time that completes the week inside the batch type's limit
     (cover_max_classes). A whole weekly time is only a proposal. All proposals fit together: each one keeps its seat and hour.
  6. The whole answer is built once more from nothing with every rule. What does not pass is taken out.

It never uses the date-by-date parts of place.py, saves nothing and changes no Build. Every hard rule is asked where it already is:
PlacementState, NewPlacementCoachRules, join_compatibility. One weekly class = its four dated classes there. A number that is no multiple
of 4 has one time with fewer weeks; in this search that time keeps a whole seat, so it can never overfill a class.
Golden hour: no seats are held (golden=None). They are held for strict students who may come later; here everybody is placed at once, and
the solver serves strict students before cost.

The answer has only the engine's codes (student ID, coach key, batch type code), never a name. The web server turns them into its ids.
"""
import time
from collections import Counter, defaultdict
from dataclasses import dataclass, field, replace
from datetime import date, timedelta
from typing import Any, Dict, Iterable, List, Optional, Set, Tuple

from app.config import canonical_coach_name, level_id, level_number, may_start_class
from app.engine.batch_builder import ClassMember, EngineClass
from app.engine.coach_capacity import busy_of_class, clash
from app.engine.coach_load import cover_limit
from app.engine.dynamic_scheduler import PlacementState
from app.engine.time_utils import format_minutes_to_slot_time, get_day_name
from app.engine.weeks import starts_on

PROGRAM = 1                                   # raised when the search changes: part of the server's input hash, so old proposals say "out of date"
WEEKS = 4
WHOLE = 15                                    # every week: 1st = 1, 2nd = 2, 3rd = 4, 4th = 8
WEEKS_FOR = {1: 1, 2: 5, 3: 7, 4: WHOLE}      # classes a month at one weekly time -> its weeks (0.50 = 1st and 3rd)
WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
EXACT, NEW, APART = 0, 1, 2                   # what a place is, best first


# ── 1. The model month and the copies ────────────────────────────────────────

def model_month(after: date, config: Any) -> List[date]:
    """The 28 days of the next February that has 28 days and starts on the academy's first weekday."""
    year = after.year + 1
    while (date(year, 3, 1) - date(year, 2, 1)).days != 28 or date(year, 2, 1).weekday() != starts_on(config):
        year += 1
    return [date(year, 2, 1) + timedelta(days=n) for n in range(28)]


def next_month(today: date) -> str:
    return (today.replace(day=1) + timedelta(days=32)).strftime("%Y-%m")


def last_day(month: str) -> date:
    first = date.fromisoformat(f"{month}-01")
    return (first + timedelta(days=32)).replace(day=1) - timedelta(days=1)


def every_week(record: Dict[str, Any]) -> Dict[str, Any]:
    """A copy of the student without anything that is only true for some dates."""
    prefs = record.get("schedule_prefs")
    if isinstance(prefs, dict):
        prefs = {**prefs, "temporary_overrides": []}
    return {**record, "breaks": None, "start_date": None, "replan_from": None, "schedule_prefs": prefs}


def weekly_students(records: Iterable[Dict[str, Any]], today: date) -> List[Any]:
    """The students the week is for, as copies for every week. Not: on a break, left, or starting after the end of next month. Always the full monthly number, also for somebody who starts in the middle of a month."""
    from app.engine.student_status import current_break, is_left
    from app.models.student import StudentModel
    end = last_day(next_month(today)).isoformat()
    out = []
    for rec in records:
        if is_left(rec) or rec.get("is_active") is False or current_break(rec, today) or str(rec.get("start_date") or "")[:10] > end:
            continue
        out.append(StudentModel(**every_week(rec)))
    return sorted(out, key=lambda s: s.student_id)


# ── 2. The Sunday tournaments ────────────────────────────────────────────────

def _tournaments(students: List[Any], coaches: List[Any], days: List[date], config: Any, excel_rows: Iterable[Dict[str, Any]]) -> List[EngineClass]:
    """The four Sundays, as a Build makes them. A monthly number below 4 keeps its first Sundays; a Sunday left with too few players falls away."""
    from app.engine.tournaments import build_sunday_tournaments, excel_sundays
    written = excel_sundays(excel_rows or [], {s.student_id: s for s in students})
    classes, _, _ = build_sunday_tournaments(students, coaches, days, config, [], today=days[0], excel=written)
    number = {s.student_id: int(s.required_classes or 0) for s in students}
    played: Counter = Counter()
    for cls in sorted(classes, key=lambda c: (c.date, c.start_min, c.class_id)):
        for sid in sorted(cls.member_ids()):
            if played[sid] >= number[sid]:
                cls.remove_member(sid)
            else:
                played[sid] += 1
    fewest = max(2, int(config.tournament_rules.min_size or 0))
    return [c for c in classes if c.size >= fewest]


def _weekly_tournaments(classes: List[EngineClass]) -> List[Dict[str, Any]]:
    """The dated tournaments as weekly classes. The same one every Sunday = the same id without its date (tournaments.tournament_id: levels,
    start, the Excel's coach, and "_2" for a second one), so a Sunday that fell away never moves its players into another one."""
    groups: Dict[tuple, Dict[str, int]] = defaultdict(lambda: defaultdict(int))
    coach: Dict[tuple, Optional[str]] = {}
    for cls in sorted(classes, key=lambda c: (c.date, c.start_min, c.class_id)):
        mark = cls.tournament or {}
        key = (cls.start_min, tuple(mark.get("levels") or []), cls.class_id.replace(cls.date, ""))
        coach[key] = (mark.get("excel") or {}).get("coach")
        for sid in cls.member_ids():
            groups[key][sid] |= 1 << _week_of(cls.date)
    return [{"start": k[0], "levels": list(k[1]), "coach": coach[k], "students": dict(v)} for k, v in sorted(groups.items())]


def _week_of(d: str) -> int:
    return (int(d[8:10]) - 1) // 7


# ── The week while it is made ────────────────────────────────────────────────

@dataclass(eq=False)
class Weekly:
    """One weekly class: the same class on the four dates of its weekday."""
    seq: int
    weekday: str
    start: int
    coach: str
    btype: str
    rows: List[EngineClass]

    @property
    def size(self) -> int:
        return self.rows[0].size

    def sids(self) -> List[str]:
        return [m.student_id for m in self.rows[0].members]


@dataclass
class Taken:
    """A place just given to a student, with what it says about the choice."""
    weekly: Weekly
    kind: int
    wish: int                                 # 0 = their 1st choice of time, …


class Week:
    """The weekly classes on top of PlacementState, whose rules decide. Every student in a class keeps a seat in all four weeks."""

    def __init__(self, base: List[EngineClass], dates: Dict[str, List[str]], config: Any, rules: Any):
        self.base, self.dates, self.config, self.rules = base, dates, config, rules
        self.state = PlacementState(base, config)
        self.month = next(iter(dates.values()))[0][:7]
        self.classes: List[Weekly] = []
        self.by_coach: Dict[str, List[Weekly]] = defaultdict(list)
        self.seats: Dict[str, List[Weekly]] = defaultdict(list)
        self._seq = 0

    # ── asking ──
    def can_open(self, coach: str, weekday: str, start: int, level: str, btype: str) -> bool:
        for d in self.dates.get(weekday) or []:
            if self.state.coach_overlap(coach, d, start, level, btype) is not None:
                return False
            ok, _ = self.rules.check_new_class(coach, weekday, start, classes_that_day=self.state.coach_classes_on(coach, d),
                                               classes_this_month=self.state.coach_classes_in_month(coach, self.month), sunday_tournament=False)
            if not ok or not self.rules.limits_ok(self.state, coach, d, start):
                return False
        return bool(self.dates.get(weekday))

    def free_day(self, sid: str, weekday: str) -> bool:
        return not any(self.state.student_busy(sid, d) for d in self.dates.get(weekday) or [])

    def can_join(self, w: Weekly, s: Any) -> Optional[int]:
        """EXACT, APART (one level apart, where the rule of the batch type allows it) or None."""
        if not self.rules.is_qualified(w.coach, s.level):
            return None
        kind = EXACT
        for row in w.rows:
            fits, _ = row.join_compatibility(s.level, s.btype, self.config)
            if fits is None or not self._beside(row, s):
                return None
            if fits == "adjacent":
                kind = APART
        return kind

    def _beside(self, row: EngineClass, s: Any) -> bool:
        """A coach with several classes at once: may this class stand beside the others with the student in it? Not only the number of
        students: a student one level apart would also bring a second level to that time ("only the same level at once")."""
        if not self.state.parallel:
            return True
        grown = busy_of_class(row, self.state.duration)
        grown = replace(grown, levels=tuple(sorted({*grown.levels, s.level})), students=grown.students + 1)
        others = [busy_of_class(c, self.state.duration) for c in self.state.coach_day[(row.coach_key, row.date)] if c is not row]
        return clash(row.coach_key, grown, others, self.config) is None

    def may_leave(self, w: Weekly) -> bool:
        """A type that starts no class under its smallest size keeps enough students, or the class goes completely."""
        return w.size == 1 or may_start_class(w.btype, w.size - 1, self.config)

    # ── changing ──
    def open(self, coach: str, weekday: str, start: int, btype: str) -> Weekly:
        slot = format_minutes_to_slot_time(start)
        rows = [EngineClass(class_id=self.state.new_class_id(d, coach, slot), date=d, day=weekday, start_min=start, time_slot=slot,
                            coach_name=coach, origin="new") for d in self.dates[weekday]]
        self._seq += 1
        w = Weekly(self._seq, weekday, start, coach, btype, rows)
        self._put(w)
        return w

    def _put(self, w: Weekly) -> None:
        for row in w.rows:
            self.state.add_class(row)
        self.classes.append(w)
        self.by_coach[w.coach].append(w)

    def join(self, w: Weekly, s: Any) -> None:
        if not w.size and w not in self.by_coach[w.coach]:
            self._put(w)                      # (it was closed when its last student left)
        for row in w.rows:
            self.state.add_member(row, ClassMember(s.sid, s.name, s.level, s.btype))
        self.seats[s.sid].append(w)

    def leave(self, w: Weekly, sid: str) -> None:
        for row in w.rows:
            self.state.remove_member(row, sid)
        self.seats[sid].remove(w)
        if not w.size:
            for row in w.rows:
                self.state.remove_class(row)
            self.classes.remove(w)
            self.by_coach[w.coach].remove(w)

    def copy(self) -> "Week":
        new = Week(self.base, self.dates, self.config, self.rules)
        for w in self.classes:
            c = new.open(w.coach, w.weekday, w.start, w.btype)
            c.seq = w.seq                     # (the same class keeps its number: a proposal names it)
            for m in w.rows[0].members:
                for row in c.rows:
                    new.state.add_member(row, ClassMember(m.student_id, m.student_name, m.level, m.batch_type))
                new.seats[m.student_id].append(c)
        new._seq = max(new._seq, self._seq)
        return new


# ── 4. Completing a student ──────────────────────────────────────────────────

def _wish(s: Any, start: int) -> int:
    return s.ranked.index(start) if start in s.ranked else (len(s.ranked) if s.ranked else 0)


def _place(week: Week, s: Any, coach: str) -> Optional[Taken]:
    """The best place this coach has for one more weekly time of the student, taken at once. None: there is none."""
    best: Optional[tuple] = None
    open_days = [wd for wd in WEEKDAYS if len(s.dates_by_wd.get(wd, [])) == WEEKS and week.free_day(s.sid, wd)]
    for w in week.by_coach.get(coach, []):
        if w.btype != s.btype or w.weekday not in open_days or w.start not in s.starts_by_wd[w.weekday]:
            continue
        kind = week.can_join(w, s)
        if kind is not None:
            key = (kind, _wish(s, w.start), int(bool(s.preferred_days) and w.weekday not in s.preferred_days), -w.size,
                   WEEKDAYS.index(w.weekday), w.start, w.seq)
            if best is None or key < best[0]:
                best = (key, w)
    if (best is None or best[0][0] != EXACT) and may_start_class(s.btype, 1, week.config):
        for wd in open_days:
            for start in s.starts_by_wd[wd]:
                key = (NEW, _wish(s, start), int(bool(s.preferred_days) and wd not in s.preferred_days),
                       week.rules.preferred_miss(coach, wd, start), WEEKDAYS.index(wd), start, 0)
                if (best is None or key < best[0]) and week.can_open(coach, wd, start, s.level, s.btype):
                    best = (key, (wd, start))
    if best is None:
        return None
    kind, target = best[0][0], best[1]
    w = target if isinstance(target, Weekly) else week.open(coach, target[0], target[1], s.btype)
    week.join(w, s)
    return Taken(w, kind, best[0][1])


def _places(week: Week, s: Any, coach: str, wanted: int) -> List[Taken]:
    """Up to `wanted` weekly times with one coach (each on another weekday), taken."""
    got: List[Taken] = []
    while len(got) < wanted:
        one = _place(week, s, coach)
        if one is None:
            break
        got.append(one)
    return got


def _give_back(week: Week, s: Any, got: List[Taken]) -> None:
    for t in reversed(got):
        week.leave(t.weekly, s.sid)


def _coaches(week: Week, s: Any) -> List[str]:
    """Who may teach the student: the coach they asked for, then the order of new classes: how full a coach is (coach_load.py), then the
    level's priority table."""
    counted, asked = week.state.coach_counted, canonical_coach_name(s.model.preferred_coach) if s.model.preferred_coach else ""
    return sorted(week.rules.qualified_coaches(s.level),
                  key=lambda c: (0 if c == asked else 1, *week.rules.new_class_order(c, s.level, week.month, counted[(c, week.month)]), c))


def _worth(got: List[Taken], place: int) -> tuple:
    """Of two coaches with the same number of times, the lower: fewer places one level apart, fewer new classes, better times, earlier coach."""
    return (sum(1 for t in got if t.kind == APART), sum(1 for t in got if t.kind == NEW), sum(t.wish for t in got), place)


def _complete(week: Week, s: Any) -> bool:
    """All weekly times of the student with one coach, or as many as possible. True: the week is complete."""
    mine = list(week.seats[s.sid])
    if len(mine) >= s.k:
        return True
    home = mine[0].coach if mine else None
    more: List[Taken] = _places(week, s, home, s.k - len(mine)) if home else []
    if home and len(mine) + len(more) == s.k:
        return True
    if any(not week.may_leave(w) for w in mine):
        return False
    _give_back(week, s, more)
    for w in mine:
        week.leave(w, s.sid)
    best: Optional[tuple] = None
    for place, coach in enumerate(_coaches(week, s)):
        got = _places(week, s, coach, s.k)
        key = (-len(got), _worth(got, place))
        _give_back(week, s, got)
        if got and (best is None or key < best[0]):
            best = (key, coach)
    if best is not None and (-best[0][0] == s.k or -best[0][0] > len(mine) + len(more)):
        return len(_places(week, s, best[1], s.k)) == s.k
    for w in mine:                            # nobody can take all of them: back to the coach they had
        week.join(w, s)
    return len(mine) + len(_places(week, s, home, s.k - len(mine))) == s.k if home else False


def _is_short(week: Week, s: Any) -> bool:
    return len(week.seats[s.sid]) < s.k


def _short_order(week: Week, students: List[Any]) -> List[Any]:
    """Strict times first, then the batch type that gets coach hours first (Individual, Squad, Group), then who is furthest behind."""
    return sorted((s for s in students if _is_short(week, s)),
                  key=lambda s: (0 if s.strict else 1, s.type_rank, len(week.seats[s.sid]) / max(1, s.k), s.idx))


def _score(week: Week, students: List[Any]) -> tuple:
    """Complete weeks first, then classes, then fewer classes for the coaches."""
    return (sum(1 for s in students if not _is_short(week, s)), sum(len(week.seats[s.sid]) for s in students), -len(week.classes))


def _improve(week: Week, students: List[Any]) -> Week:
    for _ in range(3):
        before = _score(week, students)
        for s in _short_order(week, students):
            _complete(week, s)
        if _score(week, students) <= before:
            break
    # The short students out, and in again in another order: what one of them holds without a complete week can complete another
    choices = lambda s: sum(len(s.starts_by_wd.get(wd, [])) for wd in s.dates_by_wd)  # noqa: E731
    orders = [lambda s: (s.type_rank, s.k, choices(s), s.idx), lambda s: (s.k, choices(s), s.type_rank, s.idx), lambda s: (s.type_rank, choices(s), s.idx)]
    for order in orders:
        short = _short_order(week, students)
        if not short:
            break
        trial = week.copy()
        out = []
        for s in short:
            mine = list(trial.seats[s.sid])
            if all(trial.may_leave(w) for w in mine):
                for w in mine:
                    trial.leave(w, s.sid)
                out.append(s)
        for s in sorted(out, key=order):
            _complete(trial, s)
        for s in _short_order(trial, students):
            _complete(trial, s)
        if _score(trial, students) > _score(week, students):
            week = trial
    return week


# ── 5. A second coach ────────────────────────────────────────────────────────

def _missing(week: Week, s: Any) -> int:
    """Classes a month the student still needs (every time they have is a whole one while one is missing)."""
    return max(0, s.quota - WEEKS * len(week.seats[s.sid]))


def _second_coach(week: Week, s: Any, wanted: int) -> List[Taken]:
    """`wanted` times with ONE other coach, or nothing. The first coach keeps at least as many."""
    mine = week.seats[s.sid]
    if not mine or wanted > len(mine):
        return []
    home, best = mine[0].coach, None
    for place, coach in enumerate(_coaches(week, s)):
        if coach == home:
            continue
        got = _places(week, s, coach, wanted)
        key = _worth(got, place)
        _give_back(week, s, got)
        if len(got) == wanted and (best is None or key < best[0]):
            best = (key, coach)
    return _places(week, s, best[1], wanted) if best else []


def _cover_inside_limit(week: Week, students: List[Any]) -> Dict[str, str]:
    """Part of a weekly time with a second coach, inside the batch type's limit: it goes into the week. Never a whole time (4 classes).
    {student: the second coach}."""
    out: Dict[str, str] = {}
    for s in _short_order(week, students):
        missing, limit = _missing(week, s), cover_limit(s.btype, week.config)
        if 0 < missing < WEEKS and (limit is None or missing <= limit):
            got = _second_coach(week, s, 1)
            if got:
                out[s.sid] = got[0].weekly.coach
    return out


def _proposals(week: Week, students: List[Any]) -> Dict[str, List[Weekly]]:
    """Who would be complete when one other coach takes the missing whole times. Worked out in a copy, one after the other, so all fit together."""
    trial, out = week.copy(), {}
    for s in _short_order(trial, students):
        wanted = s.k - len(trial.seats[s.sid])
        got = _second_coach(trial, s, wanted)
        if got:
            out[s.sid] = [t.weekly for t in got]
    return out


# ── 6. The last check, and the weeks of each time ────────────────────────────

def _weeks_of_times(week: Week, s: Any, covered: Dict[str, str]) -> List[Tuple[Weekly, int]]:
    """The student's times with their weeks: all whole, except the rest of a number that is no multiple of 4. That is the second coach's
    time when there is one, else the last time of the academy's week."""
    first = starts_on(week.config)
    mine = sorted(week.seats[s.sid], key=lambda w: ((WEEKDAYS.index(w.weekday) - first) % 7, w.start))
    rest = s.quota - WEEKS * (len(mine) - 1) if len(mine) == s.k else WEEKS
    if rest == WEEKS or not mine:
        return [(w, WHOLE) for w in mine]
    part = next((w for w in mine if w.coach == covered[s.sid]), mine[-1]) if s.sid in covered else mine[-1]
    return [(w, WEEKS_FOR[rest] if w is part else WHOLE) for w in mine]


def _checked(week: Week, people: Dict[str, Any], covered: Dict[str, str]) -> Tuple[Week, Dict[str, str], int]:
    """The same week built from nothing, every class and every seat against every rule. What does not pass is left out.
    Returns the week, who still has a second coach, and how many seats were left out (0 is normal: more says the search has a mistake,
    except for a type that starts no class under its smallest size, see below)."""
    new, covered, out = Week(week.base, week.dates, week.config, week.rules), dict(covered), 0
    for w in sorted(week.classes, key=lambda x: x.seq):
        opened: Optional[Weekly] = None
        for sid in w.sids():
            s = people[sid]
            ok = (w.start in s.starts_by_wd.get(w.weekday, []) and len(s.dates_by_wd.get(w.weekday, [])) == WEEKS and new.free_day(sid, w.weekday)
                  and len(new.seats[sid]) < s.k and s.btype == w.btype)
            if ok and opened is None:
                ok = week.rules.is_qualified(w.coach, s.level) and new.can_open(w.coach, w.weekday, w.start, s.level, w.btype)
                if ok:
                    opened = new.open(w.coach, w.weekday, w.start, w.btype)
            elif ok:
                ok = new.can_join(opened, s) is not None
            if ok:
                new.join(opened, s)
            else:
                out += 1
    # The smallest size counts in every week the class runs: a time with fewer weeks can leave a week with too few. Known limit: then the
    # whole class goes, also when only the one with fewer weeks is too many.
    while True:
        # A second coach has only the part that completes the week. Not complete any more: the part would become a whole time, so it goes
        for sid in [x for x in covered if len(new.seats[x]) < people[x].k]:
            for w in [w for w in new.seats[sid] if w.coach == covered[sid]]:
                new.leave(w, sid)
                out += 1
            del covered[sid]
        here: Dict[int, Counter] = defaultdict(Counter)
        for sid in list(new.seats):
            for w, weeks in _weeks_of_times(new, people[sid], covered) if new.seats[sid] else []:
                for n in range(WEEKS):
                    here[w.seq][n] += 1 if weeks & (1 << n) else 0
        weak = next((w for w in new.classes if any(n and not may_start_class(w.btype, n, new.config) for n in here[w.seq].values())), None)
        if weak is None:
            return new, covered, out
        for sid in weak.sids():
            new.leave(weak, sid)
            out += 1


# ── The search ───────────────────────────────────────────────────────────────

def _only_whole_times(mm: Any) -> None:
    """Keeps the options that are free in all four weeks, and no spare time: k times of four dates are the whole number."""
    from app.engine_v2.solver.model import _possible
    kept = [o for o in mm.options if len(o.dates) == WEEKS and len(mm.sessions[o.sess].dates) == WEEKS]
    by_student: Dict[int, List[int]] = defaultdict(list)
    by_session: Dict[int, List[int]] = defaultdict(list)
    for n, o in enumerate(kept):
        o.idx = n
        by_student[o.s].append(n)
        by_session[o.sess].append(n)
    mm.options, mm.by_student, mm.by_session = kept, dict(by_student), dict(by_session)
    for s in mm.students:
        s.max_slots = min(s.max_slots, s.k)
        s.possible = _possible(s, [kept[i] for i in by_student.get(s.idx, [])], mm.sessions)


def _seated(mm: Any, solution: Any, empty: Week) -> Week:
    """The solver's answer as a week."""
    week, made = empty, {}
    for s in mm.students:
        for oi in sorted(solution.chosen.get(s.idx, [])):
            sess = mm.sessions[mm.options[oi].sess]
            if len(week.seats[s.sid]) >= s.k or not week.free_day(s.sid, sess.weekday):
                continue
            w = made.get(sess.idx)
            if w is None:
                if not week.can_open(sess.coach, sess.weekday, sess.start, s.level, s.btype):
                    continue
                w = made[sess.idx] = week.open(sess.coach, sess.weekday, sess.start, sess.btype)
            elif week.can_join(w, s) is None:
                continue
            week.join(w, s)
    return week


def _why_short(week: Week, s: Any) -> str:
    """no_data: nothing to plan with. no_time: too few weekdays of their own. no_coach: no coach of the level works at enough of these
    times. no_seat: the coaches do, but they are full."""
    if s.reason and not s.reason.startswith(("NO_QUALIFIED_COACH", "STUDENT_UNAVAILABLE")):
        return "no_data"
    days = [wd for wd in WEEKDAYS if len(s.dates_by_wd.get(wd, [])) == WEEKS and s.starts_by_wd.get(wd)]
    if len(days) < s.k:
        return "no_coach" if s.reason and s.reason.startswith("NO_QUALIFIED_COACH") else "no_time"
    for coach in week.rules.qualified_coaches(s.level):
        works = [wd for wd in days if any(week.rules.check_new_class(coach, wd, t, classes_that_day=0, classes_this_month=0, sunday_tournament=False)[0]
                                          for t in s.starts_by_wd[wd])]
        if len(works) >= s.k:
            return "no_seat"
    return "no_coach"


def _clock(minutes: int) -> str:
    return f"{minutes // 60:02d}:{minutes % 60:02d}"


@dataclass
class Found:
    plan: Dict[str, Any]
    info: Dict[str, Any] = field(default_factory=dict)


def coach_rules(coaches: List[Any], config: Any, source: Optional[Dict[str, Any]] = None) -> Any:
    """The rules about a coach for a new class, with each coach's limits. source: the last published month (load_absolute_source), for the
    hours of coaches without a table entry. The trial run of a month (weekly_trial.py) asks the same ones."""
    from app.engine.coach_selector import NewPlacementCoachRules
    from app.engine.dynamic_scheduler import derive_all_coach_availability
    from app.engine_v2.solver.place import CachedRules
    rules = CachedRules(NewPlacementCoachRules(coaches, config, derive_all_coach_availability((source or {}).get("classes") or [], config)))
    rules.limits = {c.canonical_name(): (c.max_in_a_row, c.max_per_week) for c in coaches if c.max_in_a_row or c.max_per_week}
    return rules


def search(records: List[Dict[str, Any]], coaches: List[Any], config: Any, today: date, policy: Any = None,
           source: Optional[Dict[str, Any]] = None, time_limit: Optional[float] = None) -> Found:
    """records: the raw student records. source: the last published month (load_absolute_source), for the academy's Excel Sundays and the
    hours of coaches without a table entry. Nothing that is given is changed."""
    from app.engine.closures import weekly_day_off
    from app.engine.tournaments import tournaments_auto_for
    from app.engine_v2.solver.cpsat import solve_month_model
    from app.engine_v2.solver.model import build_month_model, costs_from_policy
    t0 = time.perf_counter()
    if policy is None:
        from app.engine_v2.api import load_policy
        policy = load_policy()
    source = source or {}
    config = config.model_copy(update={"closures": [], "coach_breaks": []})
    days = model_month(today, config)
    students = weekly_students(records, today)
    unknown = {str(r.get("student_id")) for r in records if r.get("level_unresolved") or r.get("batch_type_unresolved")}
    # Unknown level or batch type: "no data" until an Admin sets it, so they stand in no class and in no tournament
    fixed = _tournaments([s for s in students if s.student_id not in unknown], coaches, days, config, source.get("excel_sundays") or []) if tournaments_auto_for(next_month(today), config) else []
    sundays: Counter = Counter(sid for c in fixed for sid in c.member_ids())
    regular = {s.student_id: max(0, int(s.required_classes or 0) - sundays[s.student_id]) for s in students}

    rules = coach_rules(coaches, config, source)
    plan_days = [d for d in days if not weekly_day_off(d.strftime("%A"), config)]
    dates: Dict[str, List[str]] = defaultdict(list)
    for d in plan_days:
        dates[get_day_name(d)].append(d.isoformat())
    dates = dict(dates)

    to_place = [s for s in students if regular[s.student_id] > 0 and s.student_id not in unknown]
    empty = lambda: Week(fixed, dates, config, rules)  # noqa: E731
    mm = build_month_model(to_place, coaches, plan_days, config, PlacementState(fixed, config), rules,
                           {s.student_id: regular[s.student_id] for s in to_place}, costs=costs_from_policy(policy), today=days[0])
    _only_whole_times(mm)
    active = [s for s in mm.students if s.reason is None]
    people = {s.sid: s for s in mm.students}

    best: Optional[Week] = None
    solved: List[Any] = []
    for share in (True, False) if active else ():      # (place.solve_new_students: in a busy academy the coaches' first share can cost classes)
        sol = solve_month_model(mm, time_limit=float(time_limit or getattr(policy, "limit_build_seconds", 10.0)), start_share=share)
        solved.append(sol)
        week = _improve(_seated(mm, sol, empty()), active)
        if best is None or _score(week, active) > _score(best, active):
            best = week
        if not any(_is_short(best, s) for s in active):
            break
    best = best or empty()
    covered = _cover_inside_limit(best, active)
    best, covered, removed = _checked(best, people, covered)
    wanted = _proposals(best, active)
    plan = _plan(best, mm.students, students, regular, unknown, covered, wanted, fixed, records, config)
    return Found(plan, {"program": PROGRAM, "students": len(students), "solver_status": "/".join(s.status for s in solved),
                        "deterministic": all(s.deterministic for s in solved), "removed_by_check": removed,
                        "half_times": sum(1 for s in students if regular[s.student_id] % WEEKS), "tournaments": bool(fixed),
                        "second_coach_parts": len(covered), "seconds": round(time.perf_counter() - t0, 1)})


def _plan(week: Week, placed: List[Any], students: List[Any], regular: Dict[str, int], unknown: Set[str], covered: Dict[str, str],
          wanted: Dict[str, List[Weekly]], fixed: List[EngineClass], records: List[Dict[str, Any]], config: Any) -> Dict[str, Any]:
    """The answer as the web server saves it (section 10, "A proposal"), with the engine's codes instead of ids."""
    minutes = int(config.class_duration_minutes or 60)
    batch = {str(r.get("student_id")): r.get("assigned_batch_id") for r in records}
    level = {s.student_id: (level_number(s.student_level, config), level_id(s.student_level, config)) for s in students}   # (place, id)
    weeks: Dict[int, Dict[str, int]] = defaultdict(dict)
    for s in placed:
        for w, mask in _weeks_of_times(week, s, covered):
            weeks[w.seq][s.sid] = mask

    def row(kind: str, btype: Optional[str], weekday: int, start: int, length: int, coach: Optional[str], who: Dict[str, int]) -> Dict[str, Any]:
        levels = sorted(level[sid] for sid in who if level[sid][0] is not None)     # by the academy's order, not by the number
        batches = Counter(str(batch[sid]) for sid in who if batch.get(sid)) if kind == "regular" else Counter()
        return {"kind": kind, "batch_type": btype, "weekday": weekday, "start": _clock(start), "minutes": length, "coach": coach,
                "level_from": levels[0][1] if levels else None, "level_to": levels[-1][1] if levels else None,
                "batch_id": min(batches, key=lambda b: (-batches[b], b)) if batches else None,
                "students": [{"student": sid, "weeks": who[sid]} for sid in sorted(who)]}

    first = starts_on(config)
    rows = [(w.seq, row("regular", w.btype, WEEKDAYS.index(w.weekday), w.start, minutes, w.coach, weeks[w.seq])) for w in week.classes]
    rows += [(0, row("tournament", None, 6, t["start"], minutes, t["coach"], t["students"])) for t in _weekly_tournaments(fixed)]
    rows.sort(key=lambda x: ((x[1]["weekday"] - first) % 7, x[1]["start"], x[1]["kind"], x[1]["batch_type"] or "", x[1]["coach"] or "", x[0]))
    key_of = {}
    classes = []
    for n, (seq, r) in enumerate(rows, 1):
        if seq:                               # (0 = a tournament)
            key_of[seq] = f"c{n}"
        classes.append({"key": f"c{n}", **r})

    short = []
    known = {s.sid: s for s in placed}
    for st in students:
        sid, need = st.student_id, regular[st.student_id]
        if int(st.required_classes or 0) <= 0 or sid in unknown:
            short.append({"student": sid, "reason": "no_data", "second_coach": []})
            continue
        s = known.get(sid)
        if s is None or not need or (s.reason is None and not _is_short(week, s)):
            continue
        extra = wanted.get(sid) or []
        rest = need - WEEKS * (s.k - 1)
        in_order = sorted(extra, key=lambda w: ((WEEKDAYS.index(w.weekday) - first) % 7, w.start))
        short.append({"student": sid, "reason": _why_short(week, s), "second_coach": [
            {"class_key": key_of.get(w.seq), "weekday": WEEKDAYS.index(w.weekday), "start": _clock(w.start),
             "minutes": minutes, "coach": w.coach, "weeks": WEEKS_FOR[rest] if n == len(in_order) else WHOLE} for n, w in enumerate(in_order, 1)]})
    return {"version": 1, "classes": classes, "short": short}


# ── The queued task (the web server asks for it and saves the answer; nothing is saved here) ──

def _task(payload: Dict[str, Any]) -> Dict[str, Any]:
    from app import main as m
    from app.engine import clock
    from app.engine.scheduler import load_absolute_source
    from app.models.coach import CoachModel
    m.ensure_active_data()
    found = search(m.ACTIVE_DATA.get("students", []), [CoachModel(**c) for c in m.ACTIVE_DATA.get("coaches", [])], m.CURRENT_CONFIG,
                   clock.today(), source=load_absolute_source())
    return {"plan": found.plan, "info": found.info}


def register_tasks() -> None:
    from app.engine.engine_queue import engine_queue
    engine_queue.register_handler("weekly_plan_search", _task, emits_change=False)

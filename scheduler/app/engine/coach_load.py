"""
How full is a coach, and who gets the next NEW class? One answer for both engines, the Action Center, vacant batches, make-up classes,
holidays, rescheduling, handover and the Coach Workload page (owner, 2026-12-20).

utilisation = the coach's regular classes in the month / the class times they have in it
class times = the academy's start times inside the coach's hours, one class after the other, at most the daily limit a day and the weekly
              limit a week, without holidays, the coach's leave and Sundays kept for tournaments; never more than their monthly maximum

New classes go to coaches in waves. Inside a wave the place in the level's list decides, so the owner's order still counts:
  START        under their first share: 20 % of their class times (at least 5 classes; their monthly minimum when that is more).
               Every coach who can take the class gets that share before anybody gets more, wherever they are in the list
               (owner 2026-12-21: with only 5, coaches at the end of the list stayed under 10 % while the top had 46 %)
  UNDER_80     the baseline: no coach is held back for being busy before 80 %
  UNDER_85, UNDER_90   one step of 5 % after the other
  UNDER_100    the rest of the hours
  FULL         every class time taken or the monthly maximum reached (a target, so still used when nobody else can)
  LAST_RESORT  marked "Last resort" for the level (Coaches → Coach priority)
A wave only orders coaches. It never refuses one: the hard rules do that. Joining a class that exists adds no class to its coach, so a
free seat is never weighed by waves.
"""
import calendar
import math
from collections import defaultdict
from datetime import date
from typing import Any, Dict, Iterable, List, Optional, Tuple

from app.config import batch_type_config, canonical_coach_name, get_coach_schedule_limits

START, UNDER_80, UNDER_85, UNDER_90, UNDER_100, FULL, LAST_RESORT = range(7)
STEPS = ((80, UNDER_80), (85, UNDER_85), (90, UNDER_90), (100, UNDER_100))      # (below this percentage, the wave)
LIGHT_COACH_CLASSES = 5                                                         # fewer than this is "almost no classes"
FIRST_SHARE_PERCENT = 20       # every coach's first share of their class times, asked before anybody gets more (owner 2026-12-21)

# A student has one main coach. What the main coach cannot take goes to ONE other coach, never a third (owner, 2026-12-20), for at most
# the batch type's "most classes a second coach may give" (Settings → Batch types; the standard: Individual no limit, Squad 2, Group 3).
# Sundays (coach_may_differ) and a one-day substitute while the main coach is on leave do not count.
COVER_COACHES = 1


def cover_limit(batch_type: Any, config: Any) -> Optional[int]:
    """The most classes the one cover coach may take for one student in a month: the batch type's setting, None = no limit."""
    kind = batch_type_config(batch_type, config)
    value = getattr(kind, "cover_max_classes", None)
    return None if value is None else max(0, int(value))


def cover_pools(cover: Dict[str, int], others: List[str], batch_type: Any, config: Any) -> List[List[str]]:
    """
    The coaches who may take one more class the main coach cannot, in the order to ask them: the cover coach the student has already,
    then (only while they have none) any other. [] when the cover limit is reached. cover: coach -> counted cover classes.
    """
    limit = cover_limit(batch_type, config)
    if limit is not None and sum(cover.values()) >= limit:
        return []
    return [[c for c in others if c in cover], [c for c in others if c not in cover] if len(cover) < COVER_COACHES else []]


def seat_order(batch_type: Any, students: int, config: Any) -> int:
    """Which class with a free seat is filled first (lower = first): the fullest, so classes fill up one after the other, or the
    emptiest when the batch type balances its sizes (Academy Configuration)."""
    kind = batch_type_config(batch_type, config)
    return students if kind is not None and kind.fill_order == "balance_sizes" else -students


def counted_day(weekday: str, config: Any) -> bool:
    """Weekdays whose classes are part of the utilisation: the ones with regular classes. A Sunday kept for tournaments is not."""
    from app.engine.closures import regular_class_day
    return (weekday != "Sunday" or getattr(config, "regular_classes_on_sunday", None) is True) and regular_class_day(weekday, config)


def counted_classes(classes: Iterable[Dict[str, Any]], month: str, config: Any) -> Dict[str, int]:
    """coach -> regular classes of the month (class rows as the schedule has them)."""
    out: Dict[str, int] = defaultdict(int)
    days: Dict[str, bool] = {}
    for c in classes:
        d = str(c.get("date") or "")[:10]
        if not d.startswith(month) or c.get("tournament") or c.get("is_tournament"):
            continue
        day = date.fromisoformat(d).strftime("%A")
        if day not in days:
            days[day] = counted_day(day, config)
        if days[day]:
            out[canonical_coach_name(c.get("coach_name"))] += 1
    return dict(out)


class MonthLoad:
    """One month's coaches as every suggestion sees them (Action Center, vacant batches, make-ups, holidays, rescheduling, handover):
    the class times each coach has and the classes in them now."""

    def __init__(self, config: Any, month: str, classes: Iterable[Dict[str, Any]], coaches: Iterable[Any] = ()):
        self.config, self.load = config, CoachLoad(config, month, coaches)
        self.counted = counted_classes(classes, self.load.month, config)

    def classes(self, coach: str) -> int:
        return self.counted.get(canonical_coach_name(coach), 0)

    def order(self, coach: str, levels: Iterable[Any]) -> Tuple[int, int]:
        """(wave, place in the list of the class's highest level) for one more class of this coach: the lowest is asked first."""
        from app.engine.coach_ranking import new_class_order
        return new_class_order(self.config, coach, levels, self.load, self.classes(coach))

    def steps(self, coach: str, levels: Iterable[Any]) -> int:
        """The same order as steps down one long list, for the weighted scores."""
        from app.engine.coach_ranking import new_class_steps
        return new_class_steps(self.config, coach, levels, self.load, self.classes(coach))


class Loads:
    """CoachLoad per month, for callers that plan more than one."""

    def __init__(self, config: Any, coaches: Iterable[Any] = (), share_percent: Optional[int] = None):
        self.config, self.coaches, self.share_percent = config, list(coaches), share_percent
        self._months: Dict[str, "CoachLoad"] = {}

    def __call__(self, month: str) -> "CoachLoad":
        key = str(month)[:7]
        if key not in self._months:
            self._months[key] = CoachLoad(self.config, key, self.coaches, self.share_percent)
        return self._months[key]


class CoachLoad:
    """The coaches' class times in one month, worked out once per coach. Make one per build or request: later changes are not seen."""

    def __init__(self, config: Any, month: str, coaches: Iterable[Any] = (), share_percent: Optional[int] = None):
        """coaches: the coach records (model or dict); only their weekly limit is read, everything else is in the configuration.
        share_percent: the first share (None = FIRST_SHARE_PERCENT; 0 = the old first wave of LIGHT_COACH_CLASSES, engine v1)."""
        self.config, self.month, self.share_percent = config, str(month)[:7], share_percent
        get = lambda c, k: c.get(k) if isinstance(c, dict) else getattr(c, k, None)
        self.week_max = {canonical_coach_name(get(c, "coach_name")): int(get(c, "max_per_week")) for c in coaches if get(c, "max_per_week")}
        self._slots: Dict[str, Optional[int]] = {}
        self._weeks: Optional[List[List[Tuple[str, str]]]] = None

    def _dates(self) -> List[List[Tuple[str, str]]]:
        """The month's counted dates as (iso, weekday), one list per week of the academy."""
        if self._weeks is None:
            from app.engine.weeks import first_day
            y, m = int(self.month[:4]), int(self.month[5:7])
            weeks: Dict[date, List[Tuple[str, str]]] = defaultdict(list)
            for n in range(1, calendar.monthrange(y, m)[1] + 1):
                d = date(y, m, n)
                if counted_day(d.strftime("%A"), self.config):
                    weeks[first_day(d, self.config)].append((d.isoformat(), d.strftime("%A")))
            self._weeks = list(weeks.values())
        return self._weeks

    def _per_day(self, coach: str, weekday: str) -> int:
        from app.engine.coach_capacity import limits_of
        from app.engine.time_utils import coach_daily_cap, coach_window_allows, get_slot_rules, parse_time_to_minutes
        duration = getattr(self.config, "class_duration_minutes", 60) or 60
        fit, free_from = 0, 0
        for t, start in sorted((parse_time_to_minutes(r.start), r.start) for r in get_slot_rules(weekday, self.config)):
            if t >= free_from and coach_window_allows(coach, weekday, start, self.config):
                fit, free_from = fit + 1, t + duration
        return min(fit * limits_of(coach, self.config)[0], coach_daily_cap(coach, weekday, self.config) or 0)

    def slots(self, coach: str) -> Optional[int]:
        """The coach's class times in the month. None: no hours on record for this coach (there is no percentage then)."""
        key = canonical_coach_name(coach)
        if key not in self._slots:
            self._slots[key] = self._count(key)
        return self._slots[key]

    def _count(self, coach: str) -> Optional[int]:
        from app.engine.closures import coach_closed
        limits = get_coach_schedule_limits(coach, self.config)
        if limits is None:
            return None
        per_day = {wd: self._per_day(coach, wd) for wd in {wd for week in self._dates() for _, wd in week}}
        total = 0                # (the days of a recorded break stay in: the coach's classes on them are counted too until they are handed over)
        for week in self._dates():
            n = sum(per_day[wd] for iso, wd in week if per_day[wd] and not coach_closed(iso, coach, self.config, breaks=False))
            total += min(n, self.week_max.get(coach, n))
        return min(total, limits.monthly_max) if limits.monthly_max is not None else total

    def percent(self, coach: str, classes: int) -> Optional[int]:
        slots = self.slots(coach)
        return round(100 * classes / slots) if slots else None

    def first_classes(self, coach: str, share: bool = True) -> int:
        """The classes a coach gets before anybody else (wave START): their first share (owner 2026-12-21) = 20 % of their class
        times, at least LIGHT_COACH_CLASSES, their monthly minimum when that is more; never more than their class times.
        Live January 2027 had 5: every coach left the first wave with one student, nobody reached 80 %, so the top of the list
        took every later class (the last coaches had 7-8 of 100); with the share every coach got 19–35.
        share=False: the old first wave (LIGHT_COACH_CLASSES), which Engine v2's second start answer uses (solver/cpsat.py)."""
        slots = self.slots(coach)
        pct = (FIRST_SHARE_PERCENT if self.share_percent is None else self.share_percent) if share else 0
        if slots is None or pct <= 0:     # engine v1 places one student after the other: spreading early cost it classes (KPI 914 -> 876)
            return LIGHT_COACH_CLASSES if slots is None else min(LIGHT_COACH_CLASSES, slots)
        limits = get_coach_schedule_limits(canonical_coach_name(coach), self.config)
        share = max(LIGHT_COACH_CLASSES, math.ceil(pct * slots / 100),
                    (limits.monthly_min or 0) if limits is not None else 0)
        return min(share, slots)

    def minimum(self, coach: str) -> int:
        """What a coach keeps when classes are merged: their monthly minimum, or a few for one who has none."""
        limits = get_coach_schedule_limits(canonical_coach_name(coach), self.config)
        return max(limits.monthly_min or 0 if limits is not None else 0, self.first_classes(coach))

    def last_resort(self, coach: str, level: Any) -> bool:
        limits = get_coach_schedule_limits(canonical_coach_name(coach), self.config)
        return limits is not None and str(level or "").strip() in limits.last_resort_levels

    def wave(self, coach: str, classes: int, level: Any = None) -> int:
        """The wave of a coach who has this many classes now. Lower = asked first."""
        if level is not None and self.last_resort(coach, level):
            return LAST_RESORT
        slots = self.slots(coach)
        if slots is not None and classes >= slots:
            return FULL
        if classes < self.first_classes(coach):
            return START
        if slots is None:
            return UNDER_80
        return next(wave for percent, wave in STEPS if classes * 100 < percent * slots)

    def percent_text(self, coach: str, classes: int) -> str:
        percent = self.percent(coach, classes)
        return "" if percent is None else f"{percent} % of their class times"

    def edges(self, coach: str) -> List[int]:
        """The class counts at which a coach enters the next wave (80, 85, 90, 100 %), for a solver that adds a cost at each."""
        slots = self.slots(coach)
        return [] if slots is None else [math.ceil(percent * slots / 100) for percent, _ in STEPS]

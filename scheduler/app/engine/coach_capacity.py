"""
May this coach take this class at this time? The one place that answers it, for both engines, manual changes, Reschedule,
handover, vacant batches, compensation and the coach's free times (docs/features/14_dynamic_academy_config.md §2.5).

"One class at a time" ON (the Clevermate standard): any other class in those minutes is a clash, as always. The switch wins
over a coach's own setting. OFF: a coach may have several classes at once when
  * every one of them is a batch type that may run beside another class (never a one-on-one class, never a tournament),
  * they have the same level (unless the academy allows different ones),
  * no minute has more classes, or more students together, than allowed (the coach's own limit, else the academy's).
Each of them counts as a class of its own for the day, the week, the month and pay.

It also tells two parallel classes of one coach apart (weekly_tracks): a weekly class used to be "weekday, start, coach".
"""
from collections import Counter, defaultdict
from dataclasses import dataclass, replace
from typing import Any, Dict, Iterable, List, Optional, Sequence, Set, Tuple

from app.config import batch_type_config, canonical_coach_name, is_one_on_one


@dataclass(frozen=True)
class Busy:
    """A class as far as the coach's time is concerned."""
    start: int
    minutes: int = 60
    class_id: Optional[str] = None
    levels: Tuple[str, ...] = ()
    batch_type: Optional[str] = None
    students: int = 0
    tournament: bool = False

    @property
    def end(self) -> int:
        return self.start + self.minutes


@dataclass(frozen=True)
class Clash:
    """Why the coach can't: overlap (one class at a time) | alone | level | classes | students, and the class in the way."""
    kind: str
    other: Busy
    limit: Optional[int] = None

    def text(self, time_text) -> str:
        """The second half of a sentence ("DEAN …"). time_text: minutes -> the time as the page shows it."""
        at = time_text(self.other.start)
        return {
            "overlap": f"already teaches at {at}",
            "alone": f"teaches a class at {at} that can't run beside another one",
            "level": f"teaches another level at {at}",
            "classes": f"already has {self.limit} classes at the same time",
            "students": f"would have more than {self.limit} students at the same time",
        }[self.kind]


def parallel_on(config: Any) -> bool:
    """Does the academy let a coach have several classes at once?"""
    rules = getattr(config, "coach_rules", None)
    return rules is not None and not rules.one_class_at_a_time


def limits_of(coach: Optional[str], config: Any) -> Tuple[int, Optional[int]]:
    """(most classes at the same minute, most students of them together or None). (1, None) = one class at a time."""
    if not parallel_on(config):
        return 1, None
    rules = config.coach_rules
    own = (getattr(config, "coach_parallel", None) or {}).get(canonical_coach_name(coach)) if coach else None
    if own is None or own.mode == "academy_default":
        return rules.max_parallel_classes, rules.max_students_at_once
    if own.mode == "one_only":
        return 1, None
    return own.max_parallel_classes or rules.max_parallel_classes, own.max_students_at_once or rules.max_students_at_once


def in_words(config: Any) -> Optional[Tuple[str, str]]:
    """(name, sentence) of the rule for the rule book's page while a coach may have several classes at once; else None."""
    if not parallel_on(config):
        return None
    rules, (most, students) = config.coach_rules, limits_of(None, config)
    types = [b.name for code, b in config.batch_types.items() if may_run_beside(code, config)]
    if not types or most < 2:
        return None
    return ("Classes at the same time per coach",
            f"A coach may teach up to {most} classes at the same time"
            + (f" with at most {students} students together" if students else "")
            + (", all of the same level" if rules.parallel_same_level_only else "")
            + f", only of these batch types: {', '.join(types)}. Every other class needs the coach alone. A coach's own limit in Coaches comes first.")


def may_run_beside(batch_type: Optional[str], config: Any) -> bool:
    """May a class of this type run beside another one? One-on-one: the coach has only this student, so never."""
    if not batch_type or is_one_on_one(batch_type, config):
        return False
    found = batch_type_config(batch_type, config)
    return bool(found and found.can_run_parallel)


def overlap(a: Busy, b: Busy) -> bool:
    return a.start < b.end and b.start < a.end


def clash(coach: Optional[str], new: Busy, others: Iterable[Busy], config: Any) -> Optional[Clash]:
    """What stops the coach from having `new` beside the coach's other classes of that day; None = nothing."""
    here = [o for o in others if overlap(new, o)]
    if not here:
        return None
    most, students = limits_of(coach, config)
    if most <= 1:
        return Clash("overlap", here[0])
    for o in here:
        if new.tournament or o.tournament or not may_run_beside(new.batch_type, config) or not may_run_beside(o.batch_type, config):
            return Clash("alone", o)
    if config.coach_rules.parallel_same_level_only:
        for o in here:
            if not new.levels or set(new.levels) != set(o.levels):      # an unknown level is not "the same"
                return Clash("level", o)
    # the fullest minute: classes that follow each other do not add up (4:00 and 5:00 beside a class at 4:30 are two at once)
    for minute in sorted({new.start} | {o.start for o in here if o.start > new.start}):
        at = [o for o in here if o.start <= minute < o.end]
        if len(at) + 1 > most:
            return Clash("classes", at[0], most)
        if at and students is not None and sum(o.students for o in at) + new.students > students:
            return Clash("students", at[0], students)
    return None


def too_many_students(coach: Optional[str], grown: Busy, others: Iterable[Busy], config: Any) -> Optional[Clash]:
    """
    A student joins a class that is already there: only the number of students at once can be new. `grown` = the class with
    the student in it, `others` = the coach's other classes of the day. Always None with one class at a time.
    """
    students = limits_of(coach, config)[1]
    if students is None:
        return None
    here = [o for o in others if overlap(grown, o)]
    for minute in sorted({grown.start} | {o.start for o in here if o.start > grown.start}):
        at = [o for o in here if o.start <= minute < o.end]
        if at and sum(o.students for o in at) + grown.students > students:
            return Clash("students", at[0], students)
    return None


# ─────────────────────────────────────────────────────────────────────────────
# A class as the different parts of the engine keep it → Busy
# ─────────────────────────────────────────────────────────────────────────────

def busy_of_class(cls: Any, minutes: int = 60) -> Busy:
    """From an EngineClass (a month being built)."""
    t = getattr(cls, "tournament", None) or {}
    types = cls.distinct_batch_types()
    return Busy(cls.start_min, int(t.get("duration_minutes") or minutes), cls.class_id,
                tuple(cls.distinct_levels()) or ((cls.student_level,) if cls.student_level else ()),
                types[0] if len(types) == 1 else (cls.batch_type if not types else None), cls.size, bool(t))


def busy_of_row(row: Dict[str, Any], minutes: int = 60, levels: Optional[Dict[str, Any]] = None) -> Optional[Busy]:
    """
    From a class of the effective schedule (None = it has no time). levels: student_id -> level; the students' own levels say
    what is taught (a class keeps its label when its students change); without them the class's label. A caller that knows only
    some of the students gives the levels itself (taught_levels).
    """
    from app.engine.rule_engine import parse_time_to_minutes
    start = row.get("start_min")
    if start is None:
        start = parse_time_to_minutes(str(row.get("time_slot") or ""))
    if start is None:
        return None
    t = row.get("tournament") or {}
    sids = row.get("student_ids") or []
    found = tuple(row.get("taught_levels") or (sorted({str(levels[s]) for s in sids if levels.get(s)}) if levels else ()))
    label = row.get("student_level")
    return Busy(int(start), int((t.get("duration_minutes") if isinstance(t, dict) else None) or row.get("duration_min") or minutes),
                row.get("class_id"), found or ((str(label),) if label and label != "MIXED" else ()), row.get("batch_type"),
                len(sids), bool(t or row.get("is_tournament")))


def with_student(busy: Busy, n: int = 1) -> Busy:
    return replace(busy, students=busy.students + n)


class CoachDays:
    """
    The coaches' classes per date, for the parts of the engine that look at one month of effective-schedule classes and only
    need this when a coach may have several at once. put() adds the classes a plan would open or fill, so the next ones count them.
    """

    def __init__(self, classes: Iterable[Dict[str, Any]], config: Any, levels: Optional[Dict[str, Any]] = None):
        self.config = config
        self.minutes = getattr(config, "class_duration_minutes", 60) or 60
        self.days: Dict[Tuple[str, str], Dict[Any, Busy]] = defaultdict(dict)
        for n, c in enumerate(classes):
            busy = busy_of_row(c, self.minutes, levels)
            if busy is not None:
                self.days[(canonical_coach_name(c.get("coach_name")), str(c.get("date"))[:10])][c.get("class_id") or f"#{n}"] = busy

    def new(self, start: int, level: Optional[str], batch_type: Optional[str], students: int = 1, class_id: Optional[str] = None) -> Busy:
        return Busy(start, self.minutes, class_id, (level,) if level else (), batch_type, students)

    def clash(self, coach: str, d: str, new: Busy) -> Optional[Clash]:
        """What stops the coach from having this class that date (a class of the same id is the class itself)."""
        return clash(coach, new, [b for k, b in self.days.get((canonical_coach_name(coach), d), {}).items() if k != new.class_id], self.config)

    def seat(self, coach: str, d: str, class_id: Any, n: int = 1) -> Optional[Clash]:
        """What stops n more students from joining a class that is there."""
        day = self.days.get((canonical_coach_name(coach), d), {})
        if class_id not in day:
            return None
        return too_many_students(coach, with_student(day[class_id], n), [b for k, b in day.items() if k != class_id], self.config)

    def put(self, coach: str, d: str, class_id: Any, busy: Busy) -> None:
        self.days[(canonical_coach_name(coach), d)][class_id] = busy

    def join(self, coach: str, d: str, class_id: Any, n: int = 1) -> None:
        day = self.days.get((canonical_coach_name(coach), d), {})
        if class_id in day:
            day[class_id] = with_student(day[class_id], n)


def class_to_join(classes: Iterable[Dict[str, Any]], coach: str, d: str, start: str, level: Any, batch_type: Any, config: Any) -> Optional[Dict[str, Any]]:
    """The coach's own class at this date and start that a student of this type and level can join (a free seat), or None."""
    from app.config import batch_max_capacity, normalize_batch_type
    from app.engine.time_utils import normalize_start_time
    for c in classes:
        if (str(c.get("date"))[:10] == d and canonical_coach_name(c.get("coach_name")) == canonical_coach_name(coach)
                and normalize_start_time(c.get("time_slot") or "") == start and not (c.get("tournament") or c.get("is_tournament"))
                and not c.get("pending_coach_reassignment") and c.get("student_level") == level
                and normalize_batch_type(c.get("batch_type")) == normalize_batch_type(batch_type)
                and 0 < len(c.get("student_ids") or []) < batch_max_capacity(batch_type, config)):
            return c
    return None


# ─────────────────────────────────────────────────────────────────────────────
# Telling parallel classes apart
# ─────────────────────────────────────────────────────────────────────────────

def weekly_names(classes: Iterable[Dict[str, Any]]) -> Dict[Any, str]:
    """
    {class id: its weekly class} for effective-schedule classes of ONE weekday and start: the coach, and "COACH|2" for the
    second class the coach has at that time (parallel classes). The part before "|" is always the coach.
    """
    per: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    for c in classes:
        per[canonical_coach_name(c.get("coach_name"))].append(c)
    out: Dict[Any, str] = {}
    for coach, rows in per.items():
        n_of = weekly_tracks([(c.get("class_id"), str(c.get("date"))[:10], c.get("student_ids") or [],
                               (c.get("batch_type"), c.get("student_level"))) for c in rows])
        out.update({cid: coach if n == 1 else f"{coach}|{n}" for cid, n in n_of.items()})
    return out


def weekly_tracks(rows: Sequence[Tuple[Any, str, Iterable[str], Any]]) -> Dict[Any, int]:
    """
    The classes of ONE weekly time (same weekday, start and coach) as weekly classes: {key: 1, 2, …}.
    rows: (key, date, student ids, kind) — kind is anything that says what the class is, e.g. (batch type, level).
    One class on every date: all are 1. Otherwise the classes of different weeks that share the most students belong
    together; one that shares none goes to a weekly class of the same kind that has no class that date, else it starts a new
    one. The same classes always give the same answer.
    """
    by_date: Dict[str, List[Tuple[Any, Set[str], Any]]] = defaultdict(list)
    for key, d, members, kind in rows:
        by_date[d].append((key, set(members), kind))
    if all(len(v) == 1 for v in by_date.values()):
        return {key: 1 for key, *_ in rows}
    tracks: List[Tuple[Counter, Any]] = []
    out: Dict[Any, int] = {}
    for d in sorted(by_date):
        todo = sorted(by_date[d], key=lambda r: str(r[0]).zfill(8))
        pairs = sorted((-sum(seen[s] for s in members), n, i) for i, (_, members, _) in enumerate(todo)
                       for n, (seen, _) in enumerate(tracks) if any(s in seen for s in members))
        took: Dict[int, int] = {}                                   # class of this date -> weekly class
        for _, n, i in pairs:
            if i not in took and n not in took.values():
                took[i] = n
        for i, (key, members, kind) in enumerate(todo):
            if i not in took:
                same = [n for n, (_, k) in enumerate(tracks) if k == kind and n not in took.values()]
                if same:
                    took[i] = same[0]
                else:
                    tracks.append((Counter(), kind))
                    took[i] = len(tracks) - 1
            tracks[took[i]][0].update(members)
            out[key] = took[i] + 1
    return out

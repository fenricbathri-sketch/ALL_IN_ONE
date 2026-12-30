"""
Absolute Weekly Schedule, step L3a: the fixed week written on the dates of one month (docs/features/17_absolute_weekly_schedule.md,
section 16; the rules: docs/PLAN_absolute_weekly_schedule_2026-12-29.md, 5.2 and 5.3).

`make_month` only calculates: the week, the people, the calendar, today and what must stay go in; the classes of the month, the choices
that were made and a reason for every date without a class come out. It reads no clock and no database, saves nothing, and no Build uses it.

The same data always gives the same month, and the choices it returns give the same month again when they are put in.

How:
  1. Every place of a student gets its dates: the 1st to 4th of the weekday that are ticked. A time that replaces another one in this month
     gives what the old one still owed; a time that was added gives its full number; who joins gets the ticked dates that are left.
  2. The monthly number is a hard stop: the last date falls away.
  3. A lost class (holiday, coach on leave) moves to the 5th date of its weekday, with its students.
  4. Who could not come along, or still misses a date: a date of the same weekly class they have no tick on (the 5th one first).
  5. What is still missing is a problem for a person. Never a class at another time by itself.

Dates before today, and classes that are frozen (started, or with attendance), are taken over as they were and never worked out again.

Every rule is asked where it already is: closures.py (holiday, leave, days without regular classes), student_status.py (break, left),
PlacementState, NewPlacementCoachRules and join_compatibility (seat, coach). The old way (scheduler.run_existing_schedule) cannot do this:
it guesses the week from last month's dates, knows one time a weekday for each student, joins two classes of one coach at one time, and fills
a short student up on any day.

Not here yet: the coach of a Sunday tournament and too few players, a seat in another class (L3b); the four checks (L3c); one-time
changes on top (L3d).
"""
from collections import defaultdict
from dataclasses import dataclass, field, replace
from datetime import date, timedelta
from typing import Any, Dict, Iterable, List, Optional, Sequence, Set, Tuple

from app.config import canonical_coach_name, may_start_class
from app.engine.batch_builder import ClassMember, EngineClass
from app.engine.closures import coach_closed, declared_holiday, regular_class_day, weekly_day_off
from app.engine.coach_capacity import busy_of_class, clash
from app.engine.dynamic_scheduler import PlacementState
from app.engine.student_status import is_blocked_on, is_left, left_before
from app.engine.time_utils import format_minutes_to_slot_time

WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
NOBODY = "UNASSIGNED"                         # the engine's word for a class without a coach

# Why a ticked date has no class for the student
NOT_DUE = ("not_started", "break", "left")    # the month's number is smaller by these
LOST = ("holiday", "coach_away", "closed_day")   # the class cannot take place: another date, or a person


# ── What goes in: the rows of the weekly tables (17 file, section 8), in the engine's names ──

@dataclass(frozen=True)
class Term:
    """When and with whom a weekly class runs, from the day `first` to the day `last` (None = no end)."""
    weekday: int                              # 0 = Monday
    start: int                                # minutes
    minutes: int
    coach: Optional[str]
    first: str
    last: Optional[str] = None


@dataclass(frozen=True)
class Place:
    """One student's place in a weekly class."""
    id: str
    student: str
    first: str
    last: Optional[str] = None
    weeks: int = 15                           # 1st = 1, 2nd = 2, 3rd = 4, 4th = 8
    started_as: str = "added"                 # joined, added, replaced, returned, on_again
    ended_as: Optional[str] = None            # off, paused, moved, weeks, left, deleted
    previous: Optional[str] = None            # the place this one replaces


@dataclass(frozen=True)
class WeeklyClass:
    id: str
    kind: str                                 # regular, tournament
    batch_type: Optional[str]
    terms: Tuple[Term, ...]
    places: Tuple[Place, ...]


@dataclass(frozen=True)
class Choice:
    """A decision that stays (weekly_choices). other_date: the whole class of `class_date` comes on `new_date`. student_date: one student
    comes on `new_date`, for the class they lost on `class_date`, or for none (then it is empty)."""
    what: str                                 # other_date, student_date
    class_id: str
    new_date: str
    class_date: Optional[str] = None
    student: Optional[str] = None
    new_start: Optional[int] = None           # only a person chooses another time
    coach: Optional[str] = None               # only a person chooses another coach
    made_by: str = "app"                      # app, person


@dataclass(frozen=True)
class Dated:
    """One class on one date. `stands_for`: the date it was moved from. `frozen`: it was there before and stays as it is."""
    key: str
    class_id: str
    date: str
    start: int
    minutes: int
    coach: Optional[str]
    kind: str
    batch_type: Optional[str]
    students: Tuple[str, ...]
    stands_for: Optional[str] = None
    frozen: bool = False


# ── What comes out ──

@dataclass(frozen=True)
class Tick:
    """What became of one ticked date of one student. state: held (frozen), written, moved (to new_date), not_due (why: NOT_DUE), lost
    (why: LOST; a problem unless it is carried), carried (the time that replaced this one gives it), enough (the time has given what it
    owed), over (above the monthly number), past (before today and not held: nothing is worked out again)."""
    class_id: str
    student: str
    date: str
    state: str
    why: Optional[str] = None
    new_date: Optional[str] = None


@dataclass(frozen=True)
class Problem:
    """For a person. lost: a lost class without another date. missing: a changed time gives too few dates. choice: a person's choice no
    longer fits. over: the week gives more than the monthly number."""
    kind: str
    student: Optional[str]
    class_id: Optional[str]
    date: Optional[str] = None
    why: Optional[str] = None
    count: int = 1


@dataclass(frozen=True)
class Count:
    """given = the student's dates in this month; of = their number for this month (smaller for who joined, had a break or left)."""
    given: int
    of: int


@dataclass
class Month:
    month: str
    classes: List[Dated] = field(default_factory=list)
    choices: List[Choice] = field(default_factory=list)          # in force: the ones that were given and still fit, and new ones
    withdrawn: List[Choice] = field(default_factory=list)        # given, but not needed or not possible any more
    ticks: List[Tick] = field(default_factory=list)
    problems: List[Problem] = field(default_factory=list)
    counts: Dict[str, Count] = field(default_factory=dict)

    def dates_of(self, student: str, class_id: Optional[str] = None) -> List[str]:
        return sorted(c.date for c in self.classes if student in c.students and class_id in (None, c.class_id))


# ── Inside ──

@dataclass
class _Part:
    """One place inside one stretch of the month in which its class stays on the same weekday. The dates are worked out for each part."""
    cls: WeeklyClass
    place: Place
    weekday: int
    first: str                                # its first and last day in this month
    last: str
    ends: bool                                # it ends before the month does
    before: Optional["_Part"] = None          # the part of this month it replaces
    replaced: bool = False                    # another part goes on for it
    full: bool = False                        # added in this month: it gives its full number, also with a 5th date
    root: str = ""                            # the first day of the first part of the row
    owed: int = 0                             # what the row of parts has to give in this month
    used: int = 0                             # of that: held, written, or gone because of a break
    write: List[str] = field(default_factory=list)
    lost: List[Tuple[str, str]] = field(default_factory=list)    # due, but the class cannot take place: (date, why)
    missing: int = 0

    @property
    def sid(self) -> str:
        return self.place.student


def month_days(month: str) -> List[str]:
    first = date.fromisoformat(f"{month}-01")
    out = []
    while first.strftime("%Y-%m") == month:
        out.append(first.isoformat())
        first += timedelta(days=1)
    return out


def _covers(row: Any, d: str) -> bool:
    return row.first <= d and (row.last is None or d <= row.last)


def _next_day(d: str) -> str:
    return (date.fromisoformat(d) + timedelta(days=1)).isoformat()


class _Maker:
    def __init__(self, month: str, week: Sequence[WeeklyClass], records: Dict[str, Dict[str, Any]], rules: Any, config: Any, today: str,
                 frozen: Iterable[Dated], choices: Iterable[Choice], numbers: Optional[Dict[str, int]]):
        self.month, self.week, self.records = month, sorted(week, key=lambda c: c.id), records
        self.rules, self.config, self.today = rules, config, today
        self.days = month_days(month)
        self.on: Dict[int, List[str]] = defaultdict(list)        # weekday -> its 4 or 5 dates
        for d in self.days:
            self.on[date.fromisoformat(d).weekday()].append(d)
        self.by_id = {c.id: c for c in self.week}
        self.numbers = {sid: int((numbers or {}).get(sid, rec.get("required_classes")) or 0) for sid, rec in records.items()}
        self.given = list(choices)
        self.out = Month(month)
        self.state = PlacementState([], config)
        self.rows: Dict[Tuple[str, str], Tuple[Dated, EngineClass]] = {}      # (class, date) -> one class has one session on one date
        self.frozen: Dict[Tuple[str, str], Dated] = {}
        self.instead: Dict[Tuple[str, str], Dated] = {}                       # (class, date) -> the frozen class that stands for it
        for row in sorted(frozen, key=lambda r: (r.date, r.key)):
            row = replace(row, frozen=True)
            self.frozen[(row.class_id, row.date)] = row
            if row.stands_for:
                self.instead[(row.class_id, row.stands_for)] = row
            self._put(row)
        self.parts: List[_Part] = []
        self.ticks: Dict[Tuple[str, str, str], Tick] = {}                     # (class, student, date)
        self.not_due: Dict[str, Set[Tuple[str, str]]] = defaultdict(set)      # student -> (class, date) taken off this month's number
        self.used_choices: Set[int] = set()

    # ── asking ──

    def term_on(self, cls: WeeklyClass, d: str) -> Optional[Term]:
        return next((t for t in cls.terms if _covers(t, d)), None)

    def away(self, sid: str, d: str) -> Optional[str]:
        """Why the student is not there on this date, or None."""
        rec = self.records.get(sid)
        if rec is None or (is_left(rec) and not left_before(rec, d)):
            return "left"
        if str(rec.get("start_date") or "")[:10] > d:
            return "not_started"
        return "break" if is_blocked_on(rec, d) else None

    def cannot_run(self, cls: WeeklyClass, term: Term, d: str) -> Optional[str]:
        """Why this weekly class cannot take place on this date, or None. The classes of a coach's recorded break stay until somebody
        hands them over, as in a Build. The coach of a tournament is chosen for each Sunday, so nobody's leave stops it."""
        if declared_holiday(d, self.config):
            return "holiday"
        day = WEEKDAYS[date.fromisoformat(d).weekday()]
        if cls.kind != "regular":
            return "closed_day" if weekly_day_off(day, self.config) else None
        if not regular_class_day(day, self.config):
            return "closed_day"
        return "coach_away" if term.coach and coach_closed(d, term.coach, self.config, breaks=False) else None

    def settled(self, class_id: str, d: str) -> bool:
        return d < self.today or (class_id, d) in self.frozen

    def total(self, sid: str) -> int:
        """The student's dates in this month so far."""
        return sum(1 for n in self.state.student_dates[sid].values() if n > 0)

    # ── writing ──

    def _member(self, sid: str) -> ClassMember:
        rec = self.records.get(sid) or {}
        return ClassMember(sid, str(rec.get("student_name") or sid), str(rec.get("student_level") or ""), str(rec.get("batch_type") or ""))

    def _engine_class(self, row: Dated) -> EngineClass:
        cls = EngineClass(class_id=row.key, date=row.date, day=WEEKDAYS[date.fromisoformat(row.date).weekday()], start_min=row.start,
                          time_slot=format_minutes_to_slot_time(row.start), coach_name=row.coach or NOBODY, batch_type=row.batch_type,
                          members=[self._member(sid) for sid in row.students], protected=True, origin="weekly_plan")
        if row.kind == "tournament":
            cls.tournament = {"kind": "sunday", "duration_minutes": row.minutes}
        return cls

    def _put(self, row: Dated) -> None:
        cls = self._engine_class(row)
        self.rows[(row.class_id, row.date)] = (row, cls)
        self.state.add_class(cls)

    def _seat(self, class_id: str, d: str, sid: str) -> None:
        row, cls = self.rows[(class_id, d)]
        self.state.add_member(cls, self._member(sid))
        self.rows[(class_id, d)] = (replace(row, students=tuple(sorted({*row.students, sid}))), cls)

    def _row(self, cls: WeeklyClass, term: Term, d: str, students: Iterable[str], stands_for: Optional[str] = None,
             start: Optional[int] = None, coach: Optional[str] = None) -> Dated:
        key = f"wk:{cls.id}:{stands_for}:r" if stands_for else f"wk:{cls.id}:{d}"
        return Dated(key, cls.id, d, term.start if start is None else start, term.minutes, coach or term.coach, cls.kind, cls.batch_type,
                     tuple(sorted(students)), stands_for)

    def _tick(self, part: _Part, d: str, state: str, why: Optional[str] = None, new_date: Optional[str] = None) -> None:
        self.ticks[(part.cls.id, part.sid, d)] = Tick(part.cls.id, part.sid, d, state, why, new_date)

    # ── 1. The dates of every place ──

    def _stretches(self, cls: WeeklyClass) -> List[Tuple[int, str, str, bool]]:
        """The parts of this month in which the class stays on one weekday: (weekday, first, last, follows the one before at once).
        A new coach or start on the same weekday changes no date."""
        out: List[Tuple[int, str, str, bool]] = []
        for t in sorted(cls.terms, key=lambda t: t.first):
            first, last = max(t.first, self.days[0]), min(t.last or self.days[-1], self.days[-1])
            if first > last:
                continue
            follows = bool(out) and _next_day(out[-1][2]) == first
            if follows and out[-1][0] == t.weekday:
                out[-1] = (t.weekday, out[-1][1], last, out[-1][3])
            else:
                out.append((t.weekday, first, last, follows))
        return out

    def _make_parts(self) -> None:
        last_part: Dict[str, _Part] = {}                                      # place -> its last part in this month
        todo = [(p, c) for c in self.week for p in c.places]
        for place, cls in sorted(todo, key=lambda x: (x[0].first, x[1].id, x[0].id)):
            own: Optional[_Part] = None
            for weekday, a, b, follows in self._stretches(cls):
                first, last = max(place.first, a), min(place.last or self.days[-1], b)
                if first > last:
                    continue
                part = _Part(cls, place, weekday, first, last, ends=last < self.days[-1], root=first)
                if own is not None:
                    before = own if follows else None                         # the whole class went to another weekday
                elif place.first > self.days[0] and place.started_as == "replaced":
                    before = last_part.get(place.previous or "")
                    part.full = before is None
                else:
                    before = None
                    part.full = place.first > self.days[0] and place.started_as == "added"
                if before is not None:
                    before.replaced, part.before, part.root = True, before, before.root
                own = last_part[place.id] = part
                self.parts.append(part)

    def _ticked(self, part: _Part, weekday: Optional[int] = None) -> List[str]:
        """The ticked dates of the whole month, inside the part or not."""
        return [d for n, d in enumerate(self.on[part.weekday if weekday is None else weekday][:4]) if part.place.weeks & (1 << n)]

    def _owed(self, part: _Part) -> int:
        """What the part, and every one that replaces it, has to give in this month."""
        size = bin(part.place.weeks).count("1")
        if part.before is not None:
            if size == bin(part.before.place.weeks).count("1"):
                return part.before.owed                                       # the new time gives what the old one had to give
            return sum(1 for d in self._ticked(part) if d >= part.root)       # fewer or more weeks than before: its own number
        if part.full:
            return size
        # As if it did not end in this month: what follows takes over the rest. Days of a break after the end belong to what follows
        return sum(1 for d in self._ticked(part) if d >= part.first and (d > part.last or self.away(part.sid, d) is None))

    def _not_here_before(self, part: _Part) -> None:
        """Who joined, came back or went away in this month has a smaller number: the ticked dates before or after their time."""
        p, cls = part.place, part.cls.id
        if part.before is None and part.first == p.first > self.days[0] and p.started_as in ("joined", "returned"):
            since = next((o.last for o in reversed(self.parts) if o.place.id == p.previous), "") if p.previous else ""
            self.not_due[part.sid].update((cls, d) for d in self._ticked(part) if since < d < part.first)
        came_back = any(o.place.previous == p.id for o in self.parts)
        if part.last == p.last and p.ended_as in ("paused", "left") and not came_back:
            self.not_due[part.sid].update((cls, d) for d in self._ticked(part) if d > part.last)

    def _dates(self, part: _Part, spent: Dict[int, int]) -> None:
        """Which ticked dates the part gives. spent: what the parts before it have used, each date counted for one successor."""
        cls, sid = part.cls, part.sid
        part.owed = self._owed(part)
        self._not_here_before(part)
        need = part.owed
        if part.before is not None:
            take = min(need, spent.get(id(part.before), 0))
            spent[id(part.before)] = spent.get(id(part.before), 0) - take
            need -= take
            part.used += take
        ticks = [d for d in self._ticked(part) if part.first <= d <= part.last]

        def use() -> None:
            nonlocal need
            need, part.used = need - 1, part.used + 1
        # Held on a date without a tick (a 5th one, or another week): it counts for this time as well
        for (class_id, d), row in self.frozen.items():
            if class_id == cls.id and sid in row.students and part.first <= d <= part.last and d not in ticks and row.stands_for not in ticks:
                use()
        lost: List[Tuple[str, str]] = []
        for d in ticks:
            row = self.frozen.get((cls.id, d))
            moved = self.instead.get((cls.id, d))
            if row is not None and sid in row.students:
                self._tick(part, d, "held")
                use()
                continue
            if moved is not None and sid in moved.students:
                self._tick(part, d, "moved", new_date=moved.date)
                use()
                continue
            gone = self.away(sid, d)
            if gone:
                self._tick(part, d, "not_due", gone)
                if part.before is None or need > 0:                           # (a new time that has given everything loses nothing)
                    self.not_due[sid].add((cls.id, d))
                    part.used += part.before is not None
                    need -= part.before is not None or part.full
                continue
            why = self.cannot_run(cls, self.term_on(cls, d), d) or (self.cannot_run_moved(cls, d) if moved is not None else None)
            if why and row is None:
                lost.append((d, why))
            elif self.settled(cls.id, d):
                self._tick(part, d, "past")
                use()
            elif need <= 0:
                self._tick(part, d, "enough")
            else:
                part.write.append(d)
                use()
        need = max(0, need)
        part.lost = lost[:need]
        for d, why in lost[need:]:
            self._tick(part, d, "enough", why)
        need -= len(part.lost)
        if part.replaced:                                                     # what is open goes over to the new time
            for d, why in part.lost:
                self._tick(part, d, "carried", why)
            part.lost = []
        elif not part.ends and (part.full or part.before is not None):
            part.missing = need

    @staticmethod
    def cannot_run_moved(cls: WeeklyClass, d: str) -> str:
        """The class of this date was already held on another one, without this student. The first date does not come back."""
        return "holiday"

    # ── 2. The hard stop ──

    def _hard_stop(self) -> None:
        mine: Dict[str, List[_Part]] = defaultdict(list)
        for part in self.parts:
            mine[part.sid].append(part)
        for sid, parts in sorted(mine.items()):
            number = self.numbers.get(sid, 0)
            total = self.total(sid) + sum(len(p.write) + len(p.lost) for p in parts)
            over = 0
            while total > number:
                last = max(((d, p.cls.id, n, why) for n, p in enumerate(parts) for d, why in [*((d, None) for d in p.write), *p.lost]),
                           key=lambda x: x[:3], default=None)
                if last is None:
                    break                                                     # only classes that were held are left
                d, _, n, why = last
                if why is None:
                    parts[n].write.remove(d)
                else:
                    parts[n].lost.remove((d, why))
                self._tick(parts[n], d, "over", why)
                total, over = total - 1, over + 1
            if over:
                self.out.problems.append(Problem("over", sid, None, count=over))
            for part in parts:
                part.missing = min(part.missing, max(0, number - total))
                total += part.missing

    def _write_ticked(self) -> None:
        who: Dict[Tuple[str, str], List[str]] = defaultdict(list)
        for part in self.parts:
            for d in part.write:
                who[(part.cls.id, d)].append(part.sid)
                self._tick(part, d, "written")
        for (class_id, d), students in sorted(who.items(), key=lambda x: (x[0][1], x[0][0])):
            cls = self.by_id[class_id]
            self._put(self._row(cls, self.term_on(cls, d), d, students))

    # ── 3. and 4. Another date ──

    def _may_open(self, row: Dated) -> bool:
        """A class on a date it is not on yet: the day, the coach's hours and limits, and the coach's other classes."""
        cls, d = self._engine_class(row), row.date
        day = cls.day
        if row.kind != "regular":
            return not (declared_holiday(d, self.config) or weekly_day_off(day, self.config))
        if not row.coach or not regular_class_day(day, self.config) or not may_start_class(row.batch_type, len(row.students), self.config):
            return False
        coach = canonical_coach_name(row.coach)
        if coach_closed(d, coach, self.config):                               # nothing new on a day of a recorded break either
            return False
        if self.state.parallel:
            others = [busy_of_class(c, self.state.duration) for c in self.state.coach_day[(coach, d)]]
            if clash(coach, busy_of_class(cls, self.state.duration), others, self.config) is not None:
                return False
        elif self.state.coach_overlap(coach, d, row.start) is not None:
            return False
        ok, _ = self.rules.check_new_class(coach, day, row.start, classes_that_day=self.state.coach_classes_on(coach, d),
                                           classes_this_month=self.state.coach_classes_in_month(coach, self.month), sunday_tournament=False)
        return bool(ok) and self.rules.limits_ok(self.state, coach, d, row.start)

    def _may_join(self, class_id: str, d: str, sid: str) -> bool:
        row, cls = self.rows[(class_id, d)]
        if row.frozen:
            return False
        member = self._member(sid)
        if row.kind != "regular":
            return cls.size < int(self.config.tournament_rules.max_size or 0)
        if cls.join_compatibility(member.level, member.batch_type, self.config)[0] is None:
            return False
        if not self.state.parallel:
            return True
        grown = busy_of_class(cls, self.state.duration)
        grown = replace(grown, levels=tuple(sorted({*grown.levels, member.level})), students=grown.students + 1)
        others = [busy_of_class(c, self.state.duration) for c in self.state.coach_day[(cls.coach_key, d)] if c is not cls]
        return clash(cls.coach_key, grown, others, self.config) is None

    def _can_come(self, part: _Part, d: str) -> bool:
        return (part.first <= d <= part.last or _covers(part.place, d) and self.term_on(part.cls, d) is not None) \
            and self.away(part.sid, d) is None and not self.state.student_busy(part.sid, d)

    def _fifth(self, weekday: int) -> Optional[str]:
        return self.on[weekday][4] if len(self.on[weekday]) > 4 else None

    def _move_class(self, cls: WeeklyClass, d: str, parts: List[_Part], choice: Optional[Choice]) -> bool:
        """The whole lost class of `d` on another date: the chosen one, else the 5th of its weekday."""
        to = choice.new_date if choice else self._fifth(parts[0].weekday)
        by_hand = choice is not None and choice.made_by == "person"
        if to is None or to[:7] != self.month or to <= self.today or (cls.id, to) in self.rows:
            return False
        if not by_hand and (to != self._fifth(parts[0].weekday) or to <= d):
            return False
        term = self.term_on(cls, to)
        if term is None or (not by_hand and term.weekday != parts[0].weekday):
            return False
        coming = [p for p in parts if self._can_come(p, to)]
        row = self._row(cls, term, to, [p.sid for p in coming], stands_for=d, start=choice.new_start if choice else None,
                        coach=choice.coach if choice else None)
        if not coming or not self._may_open(row):
            return False
        self._put(row)
        self.out.choices.append(choice or Choice("other_date", cls.id, to, class_date=d))
        for p in coming:
            why = next(w for x, w in p.lost if x == d)
            p.lost.remove((d, why))
            p.used += 1
            self._tick(p, d, "moved", why, to)
        return True

    def _other_dates(self, part: _Part, after: str) -> List[str]:
        """Dates of the student's own weekly class without a tick for them, after `after`: the 5th one first (rule 4)."""
        ticked = set(self._ticked(part))
        fifth = self._fifth(part.weekday)
        rest = [d for d in self.on[part.weekday][:4] if d not in ticked]
        return [d for d in ([fifth] if fifth else []) + rest
                if d > after and d > self.today and part.first <= d <= part.last and not self.settled(part.cls.id, d)]

    def _give_date(self, part: _Part, d: Optional[str], choice: Optional[Choice]) -> bool:
        """One student on another date of their weekly class, for the lost date `d` or (None) because the time still owes one."""
        after = d if d is not None else (date.fromisoformat(part.first) - timedelta(days=1)).isoformat()
        possible = self._other_dates(part, after)
        if choice is not None:
            if choice.made_by == "person" and choice.new_date > self.today and choice.new_date[:7] == self.month \
                    and not self.settled(part.cls.id, choice.new_date):
                possible = [choice.new_date]
            else:
                possible = [x for x in possible if x == choice.new_date]
        for to in possible:
            term = self.term_on(part.cls, to)
            if term is None or not self._can_come(part, to):
                continue
            if (part.cls.id, to) in self.rows:
                if not self._may_join(part.cls.id, to, part.sid):
                    continue
                self._seat(part.cls.id, to, part.sid)
            else:
                row = self._row(part.cls, term, to, [part.sid], start=choice.new_start if choice else None, coach=choice.coach if choice else None)
                if not self._may_open(row):
                    continue
                self._put(row)
            self.out.choices.append(choice or Choice("student_date", part.cls.id, to, class_date=d, student=part.sid))
            part.used += 1
            if d is None:
                part.missing -= 1
            else:
                why = next(w for x, w in part.lost if x == d)
                part.lost.remove((d, why))
                self._tick(part, d, "moved", why, to)
            return True
        return False

    def _other_dates_for_all(self) -> None:
        """First every choice that is there already, so nothing new takes its seat or its coach. Then what is still open."""
        def lost_classes() -> List[Tuple[str, str, List[_Part]]]:
            by: Dict[Tuple[str, str], List[_Part]] = defaultdict(list)
            for part in self.parts:
                for d, _ in part.lost:
                    by[(d, part.cls.id)].append(part)
            return [(d, c, by[(d, c)]) for d, c in sorted(by)]

        def open_parts() -> List[Tuple[Optional[str], _Part]]:
            out = [(d, p) for p in self.parts for d, _ in p.lost] + [(None, p) for p in self.parts for _ in range(p.missing)]
            return sorted(out, key=lambda x: (x[0] or x[1].first, x[1].cls.id, x[1].sid, x[0] is None))

        blocked: Set[Tuple[str, Optional[str], Optional[str]]] = set()        # a person has chosen; the app does not choose again
        for d, class_id, parts in lost_classes():
            n = self._choice("other_date", class_id, d, None)
            if n is None:
                continue
            if self._move_class(self.by_id[class_id], d, parts, self.given[n]):
                self.used_choices.add(n)
            elif self.given[n].made_by == "person":
                blocked.add((class_id, d, None))
        for d, part in open_parts():
            n = self._choice("student_date", part.cls.id, d, part.sid)
            if n is None:
                continue
            if self._give_date(part, d, self.given[n]):
                self.used_choices.add(n)
            elif self.given[n].made_by == "person":
                blocked.add((part.cls.id, d, part.sid))
        for d, class_id, parts in lost_classes():
            if (class_id, d, None) not in blocked:
                self._move_class(self.by_id[class_id], d, parts, None)
        for d, part in open_parts():
            if (part.cls.id, d, None) not in blocked and (part.cls.id, d, part.sid) not in blocked:
                self._give_date(part, d, None)
        self._sort_choices(blocked)

    def _choice(self, what: str, class_id: str, d: Optional[str], sid: Optional[str]) -> Optional[int]:
        return next((n for n, c in enumerate(self.given) if n not in self.used_choices
                     and (c.what, c.class_id, c.class_date, c.student) == (what, class_id, d, sid)), None)

    def _sort_choices(self, blocked: Set[Tuple[str, Optional[str], Optional[str]]]) -> None:
        """What becomes of the choices that were not used: done (its class was held), a problem (a person's), or withdrawn."""
        for n, c in enumerate(self.given):
            if n in self.used_choices:
                continue
            row = self.frozen.get((c.class_id, c.new_date))
            if row is not None and (c.student in row.students if c.what == "student_date" else row.stands_for == c.class_date):
                self.out.choices.append(c)
            elif (c.class_id, c.class_date, c.student) in blocked:
                self.out.choices.append(c)
                self.out.problems.append(Problem("choice", c.student, c.class_id, c.class_date, "no_longer_fits"))
            else:
                self.out.withdrawn.append(c)

    # ── 5. The answer ──

    def make(self) -> Month:
        self._make_parts()
        spent: Dict[int, int] = {}
        for part in self.parts:                                               # a part always comes after the one it replaces
            self._dates(part, spent)
            spent[id(part)] = part.used
        self._hard_stop()
        self._write_ticked()
        self._other_dates_for_all()
        for part in self.parts:
            for d, why in part.lost:
                self._tick(part, d, "lost", why)
                self.out.problems.append(Problem("lost", part.sid, part.cls.id, d, why))
            if part.missing:
                self.out.problems.append(Problem("missing", part.sid, part.cls.id, count=part.missing))
        out = self.out
        out.classes = sorted((row for row, _ in self.rows.values()), key=lambda r: (r.date, r.start, r.key))
        out.ticks = [self.ticks[k] for k in sorted(self.ticks, key=lambda k: (k[1], k[2], k[0]))]
        out.choices.sort(key=_choice_order)
        out.withdrawn.sort(key=_choice_order)
        out.problems.sort(key=lambda p: (p.date or "", p.kind, p.class_id or "", p.student or ""))
        for sid in sorted({p.sid for p in self.parts}):
            out.counts[sid] = Count(self.total(sid), max(0, self.numbers.get(sid, 0) - len(self.not_due[sid])))
        return out


def _choice_order(c: Choice) -> tuple:
    return (c.class_date or c.new_date, c.new_date, c.class_id, c.student or "", c.what)


def make_month(month: str, week: Sequence[WeeklyClass], records: Dict[str, Dict[str, Any]], rules: Any, config: Any, today: str,
               frozen: Iterable[Dated] = (), choices: Iterable[Choice] = (), numbers: Optional[Dict[str, int]] = None) -> Month:
    """
    month: "2027-01". records: {student ID: raw record}. rules: CachedRules(NewPlacementCoachRules(…)), as the search builds them.
    today: "2027-01-10"; dates before it are only taken over from `frozen`. frozen: the classes of this month's weekly plan that were held,
    have started or have attendance, with the students who count for them. numbers: the monthly number where it is not the one in the
    record (a number that changed inside this month, L4).
    """
    return _Maker(month, week, records, rules, config, today, frozen, choices, numbers).make()

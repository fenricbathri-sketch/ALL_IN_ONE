"""
Absolute Weekly Schedule, steps L3a and L3b: the fixed week written on the dates of one month (docs/features/17_absolute_weekly_schedule.md,
section 16; the rules: docs/PLAN_absolute_weekly_schedule_2026-12-29.md, 5.2 and 5.3).

`make_month` only calculates: the week, the people, the calendar, today and what must stay go in; the classes of the month, the choices
that were made and a reason for every date without a class come out. It reads no clock and no database, saves nothing, and no Build uses it.

The same data always gives the same month, and the choices it returns give the same month again when they are put in.

How:
  1. Every place of a student gets its dates: the 1st to 4th of the weekday that are ticked. A time that replaces another one in this month
     gives what the old one still owed; a time that was added gives its full number; who joins gets the ticked dates that are left.
  2. The monthly number is a hard stop: the last dates fall away.
  3. A lost class (holiday, coach on leave) moves to the 5th date of its weekday, with its students.
  4. Who could not come along, or still misses a date: a date of the same weekly class they have no tick on (the 5th one first).
  5. What is still missing is a problem for a person. Never a class at another time by itself.
  6. With `coaches` (L3b): a Sunday with too few players does not take place (its players have lost it, like on a holiday); who would be alone
     on a new date first gets a free seat in another class of that day; and every Sunday tournament gets its coach, the one with the fewest
     classes of the month. Without `coaches` the Sundays are written as the week says: no coach, and nobody counts the players.
  Choices that are there already come before new ones: a person's first, then the app's in the order in which they were made.

Dates before today, and classes that are frozen (started, or with attendance), are taken over as they were and never worked out again.

Every rule is asked where it already is: closures.py (holiday, leave, days without regular classes), student_status.py (break, left),
PlacementState, NewPlacementCoachRules and join_compatibility (seat, coach). The old way (scheduler.run_existing_schedule) cannot do this:
it guesses the week from last month's dates, knows one time a weekday for each student, joins two classes of one coach at one time, and fills
a short student up on any day.

One-time changes: only a substitute (`Substitute`, L3d) is known here, because with one the class is not lost. Every other change of one date
is put on the finished month (weekly_trial.py).

What comes out is checked before anybody may save it: weekly_checks.py (L3c), make_checked_month.
"""
from collections import Counter, defaultdict
from dataclasses import dataclass, field, replace
from datetime import date, timedelta
from itertools import combinations
from typing import Any, Dict, Iterable, List, Optional, Sequence, Set, Tuple

from app.config import canonical_coach_name, may_start_class
from app.engine.batch_builder import ClassMember, EngineClass
from app.engine.closures import coach_closed, declared_holiday, regular_class_day, weekly_day_off
from app.engine.coach_capacity import busy_of_class, clash
from app.engine.coach_load import counted_day, cover_pools, seat_order
from app.engine.dynamic_scheduler import PlacementState
from app.engine.student_status import is_blocked_on, is_left, left_before
from app.engine.suggestion_engine import student_day_starts
from app.engine.time_utils import format_minutes_to_slot_time, parse_time_to_minutes
from app.engine.tournaments import TournamentCoaches, _group_levels, eligible_for_sunday, student_sunday_starts

WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
NOBODY = "UNASSIGNED"                         # the engine's word for a class without a coach

# Why a ticked date has no class for the student
NOT_DUE = ("not_started", "break", "left")    # the month's number is smaller by these
LOST = ("holiday", "coach_away", "closed_day", "too_few", "class_moved")     # the class cannot take place: another date, or a person. class_moved:
                                              # it was held on another date already, without this student, or its day was given to another date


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
    previous: Optional[str] = None            # the place this one goes on from (replaced, returned, on again)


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
    comes on `new_date`, for the class they lost on `class_date`, or for none (then it is empty). tournament_coach: `coach` runs the Sunday
    tournament that is held on `class_date` (= `new_date`, the real day, also when it stands for another one)."""
    what: str                                 # other_date, student_date, tournament_coach
    class_id: str
    new_date: str
    class_date: Optional[str] = None
    student: Optional[str] = None
    new_start: Optional[int] = None           # only a person chooses another time; empty = the usual one, also on another weekday
    coach: Optional[str] = None               # only a person chooses another coach
    made_by: str = "app"                      # app, person
    # The order in which they were made. Two that want the same student, seat or coach: a person's wins, then the lower number. New ones get
    # the next numbers. Without it the month could not be made again from its choices
    nr: int = field(default=0, compare=False)
    target: Optional[str] = None              # student_date: the other weekly class in which the student sits that day (target_class_id)

    @property
    def at(self) -> str:
        """The weekly class whose session the student comes to."""
        return self.target or self.class_id


@dataclass(frozen=True)
class Substitute:
    """A person's change of one class on one day: another coach takes it, whether its own is on leave or not. Only for a regular class; who
    runs a Sunday is the choice tournament_coach. `key`: the class it is for (Dated.key, so a class that was moved has its own). One for each
    class. Another time on the same day is no substitute but a choice of a person (other_date)."""
    key: str
    coach: str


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
    owed), over (above the monthly number), past (before today and not held: nothing is worked out again). Only weekly_checks.py says left_out
    (why: the rule; new_date: the class that was left out was on that date)."""
    class_id: str
    student: str
    date: str
    state: str
    why: Optional[str] = None
    new_date: Optional[str] = None
    in_class: Optional[str] = None            # moved: into another weekly class


@dataclass(frozen=True)
class Problem:
    """For a person; never for a student who has left. lost: a lost class without another date. missing: a changed time gives too few dates.
    choice: a person's choice no longer fits (its lost dates are named beside it: one card, not two). over: the week is above the monthly
    number, so many dates fell away (not when only this month had one too many). no_coach: nobody can run this Sunday tournament, or the coach
    a person chose cannot; `why` names the reason for each coach. rule (only from weekly_checks.py): the class of `date`, or the seat of
    `student` in it, was left out; `why` is the rule, `count` how many students it had."""
    kind: str
    student: Optional[str]
    class_id: Optional[str]
    date: Optional[str] = None
    why: Optional[str] = None
    count: int = 1


@dataclass(frozen=True)
class Count:
    """given = the student's classes in this month; of = their number for this month (smaller for who joined, had a break or left).
    given <= of <= the monthly number, unless more was held before the number went down."""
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
    unused: List[Substitute] = field(default_factory=list)       # given, but not in their class (a holiday, moved, held on another day or by somebody else)

    def dates_of(self, student: str, class_id: Optional[str] = None) -> List[str]:
        return sorted(c.date for c in self.classes if student in c.students and class_id in (None, c.class_id))


# ── Inside ──

@dataclass(eq=False)
class _Part:
    """One place inside one stretch of the month in which its class stays on the same weekday. The dates are worked out for each part."""
    cls: WeeklyClass
    place: Place
    weekday: int
    first: str                                # its first and last day in this month
    last: str
    ends: bool                                # it ends before the month does
    how: str = ""                             # how the place began, when it began inside this month (Place.started_as)
    before: Optional["_Part"] = None          # the part of this month it replaces
    after: List["_Part"] = field(default_factory=list)           # the parts that replace it
    back_from: Optional["_Part"] = None       # the part before a break (or before it was switched off) that it goes on from
    back: Optional["_Part"] = None            # the other way round
    full: bool = False                        # added in this month: it gives its full number, also with a 5th date
    root: str = ""                            # the first day of the first part of the row
    owed: int = 0                             # what the row of parts has to give in this month
    used: int = 0                             # of that: held, written, or gone because the student was not there
    handed: int = 0                           # lost dates of the part before a break
    rest: int = 0                             # what the part before a break still had to give, without the dates of the break
    write: List[str] = field(default_factory=list)
    lost: List[Tuple[str, str]] = field(default_factory=list)    # due, but the class cannot take place: (date, why)
    missing: int = 0

    @property
    def sid(self) -> str:
        return self.place.student

    @property
    def size(self) -> int:
        return _size(self.place)


def month_days(month: str) -> List[str]:
    first = date.fromisoformat(f"{month}-01")
    out = []
    while first.strftime("%Y-%m") == month:
        out.append(first.isoformat())
        first += timedelta(days=1)
    return out


def _size(place: Place) -> int:
    """In how many weeks the student comes: 1 to 4."""
    return bin(place.weeks).count("1")


def _covers(row: Any, d: str) -> bool:
    return row.first <= d and (row.last is None or d <= row.last)


def _emptied(place: Place) -> bool:
    """Changed again on the day it started: the row was never used (17 file, section 8)."""
    return place.last is not None and place.last < place.first


def _next_day(d: str) -> str:
    return (date.fromisoformat(d) + timedelta(days=1)).isoformat()


class _Maker:
    def __init__(self, month: str, week: Sequence[WeeklyClass], records: Dict[str, Dict[str, Any]], rules: Any, config: Any, today: str,
                 frozen: Iterable[Dated], choices: Iterable[Choice], numbers: Optional[Dict[str, int]], coaches: Optional[Sequence[Any]] = None,
                 few: Iterable[Tuple[str, str]] = (), substitutes: Iterable[Substitute] = ()):
        self.month, self.week, self.records = month, sorted(week, key=lambda c: c.id), records
        self.rules, self.config, self.today = rules, config, today
        self.days = month_days(month)
        self.on: Dict[int, List[str]] = defaultdict(list)        # weekday -> its 4 or 5 dates
        for d in self.days:
            self.on[date.fromisoformat(d).weekday()].append(d)
        self.by_id = {c.id: c for c in self.week}
        self.places = {p.id: p for c in self.week for p in c.places}
        self.emptied = {p.previous: p for p in sorted(self.places.values(), key=lambda p: (p.first, p.id)) if p.previous and _emptied(p)}
        self.numbers = {sid: int((numbers or {}).get(sid, rec.get("required_classes")) or 0) for sid, rec in records.items()}
        choices = sorted(choices, key=_choice_order)
        self.given = [c for c in choices if c.what != "tournament_coach"]
        self.coach_given = [c for c in choices if c.what == "tournament_coach"]
        self.substitutes = {s.key: s.coach for s in substitutes}              # key of the class -> who takes it that day
        self.instead_of: Dict[str, Optional[str]] = {}                        # the same key -> the coach it would have had
        self.coaches, self.few = coaches, set(few)                            # few: (class, date) of the tournaments with too few players
        self.fewest = max(2, int(config.tournament_rules.min_size or 0))
        self.ran_short: Dict[Tuple[str, str], bool] = {}
        self.ticked_on: Set[Tuple[str, str]] = set()                          # (class, date) with somebody whose ticked date it is
        self.out = Month(month)
        self.state = PlacementState([], config)
        self.rows: Dict[Tuple[str, str], Tuple[Dated, EngineClass]] = {}      # (class, date) -> one class has one session on one date
        self.on_day: Dict[str, Set[str]] = defaultdict(set)                   # date -> the classes that run
        self.frozen: Dict[Tuple[str, str], Dated] = {}
        self.instead: Dict[Tuple[str, str], Dated] = {}                       # (class, date) -> the class that stands for it on another date
        for row in sorted(frozen, key=lambda r: (r.date, r.key)):
            row = replace(row, frozen=True)
            self.frozen[(row.class_id, row.date)] = row
            if row.stands_for:
                self.instead[(row.class_id, row.stands_for)] = row
            self._put(row)
        self.parts: List[_Part] = []
        self.mine: Dict[str, List[_Part]] = defaultdict(list)                 # student -> their parts
        self.last_part: Dict[str, _Part] = {}                                 # place -> its last part in this month
        self.ticks: Dict[Tuple[str, str, str], Tick] = {}                     # (class, student, date)
        self.not_due: Dict[str, Set[Tuple[str, str]]] = defaultdict(set)      # student -> (class, date) taken off this month's number
        self.of: Dict[str, int] = {}                                          # student -> their number for this month
        # What a held class counts for (_settle_held)
        self.held_for: Dict[Tuple[str, str, str], str] = {}                   # (class, student, ticked date) -> the day it was held on
        self.elsewhere: Dict[Tuple[str, str, str], str] = {}                  # the same key -> the other class it was held in
        self.additional: Set[Tuple[str, str, str]] = set()                    # (class, day, student): held, for no ticked date
        # (class the student sat in, day, student) -> (weekly class, its lost date) of the choice it was
        self.by_choice: Dict[Tuple[str, str, str], Tuple[str, Optional[str]]] = {}
        self.used_choices: Set[int] = set()
        self.in_order = sorted(range(len(self.given)), key=lambda n: (self.given[n].made_by != "person", self.given[n].nr, self.given[n].what,
                                                                      self.given[n].class_date is None))
        self.last_nr = max((c.nr for c in choices), default=0)
        # What was decided for one student alone: (class, lost date, student) -> the new date
        self.own_date = {(c.class_id, c.class_date, c.student): c.new_date for c in self.given if c.what == "student_date" and c.class_date}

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

    def cannot_run(self, cls: WeeklyClass, d: str) -> Optional[str]:
        """Why this weekly class cannot take place on this date, or None. The classes of a coach's recorded break stay until somebody
        hands them over, as in a Build. The coach of a tournament is chosen for each Sunday, so nobody's leave stops it."""
        if declared_holiday(d, self.config):
            return "holiday"
        day = WEEKDAYS[date.fromisoformat(d).weekday()]
        term = self.term_on(cls, d)
        if cls.kind != "regular":
            if weekly_day_off(day, self.config):
                return "closed_day"
            if self._too_few(cls, d):
                return "too_few"
        elif not regular_class_day(day, self.config):
            return "closed_day"
        else:
            # (with a substitute: is that one there? The app never goes back to the usual coach by itself, a person decided it)
            coach = self.substitutes.get(f"wk:{cls.id}:{d}") or (term.coach if term is not None else None)
            if coach and coach_closed(d, coach, self.config, breaks=False):
                return "coach_away"
        # Nothing is in the way any more (a holiday was taken back), but the class of this date was held on another one already
        return "class_moved" if (cls.id, d) in self.instead else None

    def _too_few(self, cls: WeeklyClass, d: str) -> bool:
        """Has this tournament too few players on this date? For a day to come make_month finds that out and gives it in `few`. A day that is
        over and on which it was not held: when its players were too few, or something was chosen in its place already. (With enough players
        nobody knows why there is no record of it, so nothing is made up for.)"""
        if self.coaches is None:
            return False
        if (cls.id, d) in self.few:
            return True
        if d >= self.today or (cls.id, d) in self.frozen:
            return False
        if (cls.id, d) not in self.ran_short:
            players = {p.sid for p in self.parts if p.cls.id == cls.id and p.first <= d <= p.last and d in self._ticked(p) and not self.away(p.sid, d)}
            self.ran_short[(cls.id, d)] = 0 < len(players) < self.fewest or any((c.class_id, c.class_date) == (cls.id, d) for c in self.given)
        return self.ran_short[(cls.id, d)]

    def settled(self, class_id: str, d: str) -> bool:
        return d < self.today or (class_id, d) in self.frozen

    def _settle_held(self) -> None:
        """For which ticked date of the student every held class counts: for one date only. Its own day is the normal case. Who was given this
        day for a lost date of their own: that date, also when they sat in another class. Who came along when the class was moved: the date it
        stands for."""
        chosen: Dict[Tuple[str, str, str], Tuple[str, Optional[str]]] = {}
        for c in (self.given[n] for n in self.in_order):
            if c.what == "student_date":
                chosen.setdefault((c.at, c.new_date, c.student or ""), (c.class_id, c.class_date))
        for (class_id, d), row in self.frozen.items():                        # (in the order of the dates)
            for sid in row.students:
                key, stood = (class_id, d, sid), row.stands_for
                ticks = self._own_ticks(class_id, sid)
                home, counts = class_id, d                                    # type: str, Optional[str]
                if key in chosen and (d not in ticks or stood or self.cannot_run(self.by_id[class_id], d)):
                    # (on a normal date of theirs, on which the class did run, they would have come anyway: the choice gave nothing)
                    home, counts = self.by_choice[key] = chosen[key]
                    ticks = self._own_ticks(home, sid)
                elif stood is not None and stood in ticks and not self.away(sid, stood) and (class_id, stood, sid) not in self.own_date:
                    counts = stood
                if counts is not None and counts in ticks and (home, sid, counts) not in self.held_for:
                    self.held_for[(home, sid, counts)] = d
                    if home != class_id:
                        self.elsewhere[(home, sid, counts)] = class_id
                else:
                    self.additional.add((home, d, sid))

    def _own_ticks(self, class_id: str, sid: str) -> Set[str]:
        return {d for p in self.mine.get(sid, []) if p.cls.id == class_id for d in self._ticked(p) if p.first <= d <= p.last}

    def total(self, sid: str) -> int:
        """The student's classes in this month so far. Two on one day, which a person may allow, are two: the monthly number counts classes."""
        return sum(n for n in self.state.student_dates[sid].values() if n > 0)

    def has_left(self, part: _Part) -> bool:
        return self.away(part.sid, self.days[-1]) == "left" or self._ended(part.place) == "left"

    # ── writing ──

    def _member(self, sid: str) -> ClassMember:
        rec = self.records.get(sid) or {}
        return ClassMember(sid, str(rec.get("student_name") or sid), str(rec.get("student_level") or ""), str(rec.get("batch_type") or ""))

    def _engine_class(self, row: Dated) -> EngineClass:
        cls = EngineClass(class_id=row.key, date=row.date, day=WEEKDAYS[date.fromisoformat(row.date).weekday()], start_min=row.start,
                          time_slot=format_minutes_to_slot_time(row.start), batch_type=row.batch_type,
                          # The coaches of the Sundays are chosen last (_sunday_coaches), so no regular class may depend on them: the month would
                          # be another one as soon as they are known
                          coach_name=NOBODY if row.kind != "regular" and self.coaches is not None else row.coach or NOBODY,
                          members=[self._member(sid) for sid in row.students], protected=True, origin="weekly_plan")
        if row.kind == "tournament":
            cls.tournament = {"kind": "sunday", "duration_minutes": row.minutes}
        return cls

    def _put(self, row: Dated) -> None:
        cls = self._engine_class(row)
        self.rows[(row.class_id, row.date)] = (row, cls)
        self.on_day[row.date].add(row.class_id)
        self.state.add_class(cls)

    def _seat(self, class_id: str, d: str, sid: str) -> None:
        row, cls = self.rows[(class_id, d)]
        self.state.add_member(cls, self._member(sid))
        self.rows[(class_id, d)] = (replace(row, students=tuple(sorted({*row.students, sid}))), cls)

    def _row(self, cls: WeeklyClass, term: Term, d: str, students: Iterable[str], stands_for: Optional[str] = None,
             start: Optional[int] = None, coach: Optional[str] = None) -> Dated:
        key = f"wk:{cls.id}:{stands_for}:r" if stands_for else f"wk:{cls.id}:{d}"
        coach = coach or term.coach
        if cls.kind == "regular" and key in self.substitutes:                 # (made for this very class, so it counts more than a coach who was
            self.instead_of[key], coach = coach, self.substitutes[key]        # named together with a date)
        return Dated(key, cls.id, d, term.start if start is None else start, term.minutes, coach, cls.kind, cls.batch_type,
                     tuple(sorted(students)), stands_for)

    def _tick(self, part: _Part, d: str, state: str, why: Optional[str] = None, new_date: Optional[str] = None,
              in_class: Optional[str] = None) -> None:
        self.ticks[(part.cls.id, part.sid, d)] = Tick(part.cls.id, part.sid, d, state, why, new_date, in_class)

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
        todo = [(p, c) for c in self.week for p in c.places]
        for place, cls in sorted(todo, key=lambda x: (x[0].first, x[1].id, x[0].id)):       # what is replaced comes before what replaces it
            own: Optional[_Part] = None
            for weekday, a, b, follows in self._stretches(cls):
                first, last = max(place.first, a), min(place.last or self.days[-1], b)
                if first > last:
                    continue
                part = _Part(cls, place, weekday, first, last, ends=last < self.days[-1], root=first)
                if own is not None:
                    if follows:                                               # the whole class went to another weekday
                        self._replaces(part, own)
                elif place.first > self.days[0]:
                    before, part.how = self._goes_on_from(place)
                    if part.how == "replaced" and before is not None:
                        self._replaces(part, before)
                    elif part.how in ("replaced", "added"):
                        part.full = True
                    elif before is not None:
                        part.back_from, before.back = before, part
                own = self.last_part[place.id] = part
                self.parts.append(part)
                self.mine[part.sid].append(part)

    @staticmethod
    def _replaces(part: _Part, before: _Part) -> None:
        before.after.append(part)
        part.before, part.root, part.full = before, before.root, before.full

    def _goes_on_from(self, place: Place) -> Tuple[Optional[_Part], str]:
        """The part of this month `place` goes on from, and how it began. A row that was emptied gave nothing: what replaced it goes on
        from the row before that one, and began the way the emptied one did (joined on the 15th, corrected the same day: joined)."""
        how, p = place.started_as, place
        while p.previous in self.places:
            part = self.last_part.get(p.previous)
            if part is not None:
                return part, how
            p = self.places[p.previous]
            if not _emptied(p):
                break                                                         # it ran, but not in this month
            if how == "replaced":
                how = p.started_as
        return None, how

    def _ended(self, place: Place) -> Optional[str]:
        """How the row ended. When the one after it was emptied, that one says it (moved on the 10th, a break entered on the 10th)."""
        while place.id in self.emptied:
            place = self.emptied[place.id]
        return place.ended_as

    def _gone_after(self, part: _Part) -> List[str]:
        """The ticked dates after the end of the row on which the student has a break or has left, as the week says it. An emptied row says how
        it went on from its first day (a break from the 10th, back on the 21st, switched off the same day: only the dates in between)."""
        out: List[str] = []
        if part.last != part.place.last:                                      # it is the class that ends or changes here
            return out
        row: Optional[Place] = part.place
        since = _next_day(part.last)
        while row is not None:
            then = self.emptied.get(row.id)
            if row.ended_as in ("paused", "left"):
                out += [d for d in self._ticked(part) if since <= d and (then is None or d < then.first)]
            if then is not None:
                since = then.first
            row = then
        return out

    def _away_by_week(self, sid: str, d: str) -> bool:
        """Does the week itself say that the student was not there yet, or had a break, on this date?"""
        return any((p.how in ("joined", "returned") and p.back_from is None and d < p.first)
                   or (p.back is not None and p.back.how == "returned" and p.last < d < p.back.first) for p in self.mine[sid])

    def _ticked(self, part: _Part) -> List[str]:
        """The ticked dates of the whole month, inside the part or not."""
        return [d for n, d in enumerate(self.on[part.weekday][:4]) if part.place.weeks & (1 << n)]

    def _owed(self, part: _Part) -> int:
        """What the part, and every one that replaces it, has to give in this month. Dates the student is away on are in it: they are taken
        off one by one when they come up."""
        if part.before is not None and part.size == part.before.size:
            return part.before.owed                                           # the new time gives what the old one had to give
        if part.back_from is not None and part.size == part.back_from.size:
            return part.handed + part.rest                                    # back again: what was left before, without the dates in between
        if part.full:
            return part.size
        # Its own number since the row began; also the dates after its end, because what replaces it gives them
        return part.handed + sum(1 for d in self._ticked(part) if d >= part.root)

    def _not_here(self, part: _Part) -> None:
        """Who joined in this month, or came back from a break of last month, has a smaller number: the ticked dates before their time."""
        cls, ticked = part.cls.id, self._ticked(part)
        if part.how in ("joined", "returned"):
            if part.back_from is None:                                        # (else the row before the break has done it, _dates)
                self.not_due[part.sid].update((cls, d) for d in ticked if d < part.first)
        elif part.full and part.before is None:                               # added for somebody who joined, or had a break, in this month
            for d in ticked:
                if d < part.first and (self.away(part.sid, d) or self._away_by_week(part.sid, d)):
                    self.not_due[part.sid].add((cls, d))
                    part.owed -= 1

    def _dates(self, part: _Part) -> None:
        """Which ticked dates the part gives. `used` holds already what counts of the part before it (_share_out)."""
        cls, sid = part.cls, part.sid
        if part.before is None:
            part.owed = self._owed(part)
        self._not_here(part)
        need = part.owed - part.used
        ticks = [d for d in self._ticked(part) if part.first <= d <= part.last]

        def use() -> None:
            nonlocal need
            need, part.used = need - 1, part.used + 1
        lost: List[Tuple[str, str]] = part.lost                               # (what a break handed over comes first)
        for d in ticks:
            row, to = self.frozen.get((cls.id, d)), self.held_for.get((cls.id, sid, d))
            gone = self.away(sid, d)
            why = self.cannot_run(cls, d)
            if why is None and row is not None and (row.stands_for or sid in row.students):
                why = "class_moved"                                           # another date was held on this day
            other = self.elsewhere.get((cls.id, sid, d))
            if to == d and other is None:
                self._tick(part, d, "held")
                use()
            elif to:
                self._tick(part, d, "moved", new_date=to, in_class=other)
                use()
            elif gone:
                self._tick(part, d, "not_due", gone)
                if need > 0:                                                  # (a time that has given everything loses nothing)
                    self.not_due[sid].add((cls.id, d))
                    use()
            elif why:
                lost.append((d, why))
            elif need <= 0:
                self._tick(part, d, "enough")
            elif self.settled(cls.id, d):
                self._tick(part, d, "past")
                use()
            else:
                part.write.append(d)
                use()
        need = max(0, need)
        # The dates after this row on which the student is not there; like the ones above they come before what was lost
        later = self._between(part) if part.back is not None else [] if part.after else self._gone_after(part)
        if part.back is None or part.back.how == "returned":                  # (switched off for a while: the month's number stays)
            self.not_due[sid].update((cls.id, d) for d in later[:need])
        need = max(0, need - len(later))
        for d, why in lost[need:]:
            self._tick(part, d, "enough", why)
        part.lost = lost[:need]
        need -= len(part.lost)
        if part.before is not None or part.full or part.back_from is not None:
            # Held on a date without a tick (a 5th one, or another week), and not in place of a ticked one: it was given for a missing date.
            # Never instead of a ticked date that is still to come: then it was an additional date of a person
            to_come = sum(1 for d in self._ticked(part.back) if d >= part.back.first) if part.back is not None else 0
            for had in sorted(x for c, x, s in self.additional if (c, s) == (cls.id, sid)):
                if need > to_come and part.first <= had <= part.last and had not in ticks:
                    use()
        if part.after:                                                        # what is open goes over to the new time
            self._carry(part)
        elif part.back is not None:                                           # the same after a break, or when it is switched on again
            part.back.handed, part.back.rest = len(part.lost), need
            if (part.back.cls.id, part.back.weekday) == (cls.id, part.weekday):
                part.back.lost, part.lost = part.lost, []                     # the same class: it still comes along when the class moves
            else:
                self._carry(part)
        elif not part.ends or (part.last == part.place.last and self._ended(part.place) in ("paused", "left")):
            part.missing = need
        self._share_out(part)

    def _between(self, part: _Part) -> List[str]:
        """The ticked dates between this row and the one that goes on from it after a break, or after it was switched off."""
        return [d for d in self._ticked(part) if part.back is not None and part.last < d < part.back.first]

    def _carry(self, part: _Part) -> None:
        for d, why in part.lost:
            self._tick(part, d, "carried", why)
        part.lost = []

    def _share_out(self, part: _Part) -> None:
        """What the part has given counts for what replaces it, all of it, also when that owes less (it may be replaced once more). Two times
        that replace one: first for the one that has too few ticked dates left itself (Tuesday becomes Wednesday 1st + 3rd and Thursday
        2nd + 4th on the 10th: the 5th was the first Wednesday), then for the one that comes earlier in the month."""
        def short(p: _Part) -> int:
            return p.owed - p.used - sum(1 for d in self._ticked(p) if d >= p.first)
        for p in part.after:
            p.handed = part.handed
            p.owed = self._owed(p)
        for _ in range(part.used if part.after else 0):
            still = [p for p in part.after if p.owed > p.used] or part.after
            min(still, key=lambda p: (-short(p), self._ticked(p))).used += 1

    # ── 2. The hard stop ──

    def _hard_stop(self) -> None:
        """Never more than the monthly number: the last dates fall away. That is a problem only when the week itself is above the number, not
        when just this month has one too many (a change in the middle of it)."""
        for sid, parts in sorted(self.mine.items()):
            number = self.numbers.get(sid, 0)
            total = self.total(sid) + sum(len(p.write) + len(p.lost) for p in parts)
            over = 0
            while total > number:
                dates = [(d, p.cls.id, n, why) for n, p in enumerate(parts) for d, why in [*((d, "") for d in p.write), *p.lost]]
                if not dates:
                    break                                                     # only classes that were held are left
                d, _, n, why = max(dates)
                if why:
                    parts[n].lost.remove((d, why))
                else:
                    parts[n].write.remove(d)
                self._tick(parts[n], d, "over", why or None)
                total, over = total - 1, over + 1
            if over and sum(p.size for p in parts if not p.ends) > number:
                self.out.problems.append(Problem("over", sid, None, count=over))
            for part in parts:
                part.missing = min(part.missing, max(0, number - total))
                total += part.missing
            # What was left for them (6 of 6). A week above the number loses its last dates first, so it never says "6 of 2"
            self.of[sid] = min(number, max(number - len(self.not_due[sid]), total))

    def _write_ticked(self) -> None:
        who: Dict[Tuple[str, str], List[str]] = defaultdict(list)
        for part in self.parts:
            for d in part.write:
                who[(part.cls.id, d)].append(part.sid)
                self.ticked_on.add((part.cls.id, d))
                self._tick(part, d, "written")
        for (class_id, d), students in sorted(who.items(), key=lambda x: (x[0][1], x[0][0])):
            cls = self.by_id[class_id]
            term = self.term_on(cls, d)
            if term is not None:                                              # (a part lies inside a term)
                self._put(self._row(cls, term, d, students))

    # ── 3. and 4. Another date ──

    def _may_open(self, row: Dated) -> bool:
        """A class on a date it is not on yet: the day, the coach's hours and limits, and the coach's other classes."""
        cls, d = self._engine_class(row), row.date
        day = cls.day
        if row.kind != "regular":
            return (row.class_id, d) not in self.few and not (declared_holiday(d, self.config) or weekly_day_off(day, self.config))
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
        """The student still has their place in this class on that day, the class runs then, and they are here and have nothing else."""
        return _covers(part.place, d) and self.term_on(part.cls, d) is not None \
            and self.away(part.sid, d) is None and not self.state.student_busy(part.sid, d)

    def _too_early(self, d: str, choice: Optional[Choice]) -> bool:
        """Something new comes tomorrow at the earliest. What was decided before stays on its own day too."""
        return d < self.today or (d == self.today and choice is None)

    def _fifth(self, weekday: int) -> Optional[str]:
        return self.on[weekday][4] if len(self.on[weekday]) > 4 else None

    def _move_class(self, cls: WeeklyClass, d: str, parts: List[_Part], choice: Optional[Choice]) -> bool:
        """The whole lost class of `d` on another date: the chosen one, else the 5th of its weekday. One date moves only once."""
        fifth = self._fifth(parts[0].weekday)
        to = choice.new_date if choice else fifth
        by_hand = choice is not None and choice.made_by == "person"
        if to is None or to[:7] != self.month or self._too_early(to, choice) or (cls.id, to) in self.rows or (cls.id, d) in self.instead:
            return False
        if not by_hand and (to != fifth or to <= d):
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
        self.instead[(cls.id, d)] = row
        self.out.choices.append(choice or Choice("other_date", cls.id, to, class_date=d, nr=self._next_nr()))
        for p in coming:
            self._found(p, d, to)
        return True

    def _found(self, part: _Part, d: Optional[str], to: str, in_class: Optional[str] = None) -> None:
        """The lost date `d`, or (None) a missing one, has its new date."""
        if d is None:
            part.missing = max(0, part.missing - 1)                           # (an additional date of a person: nothing was missing)
        else:
            why = next(w for x, w in part.lost if x == d)
            part.lost.remove((d, why))
            self._tick(part, d, "moved", why, to, in_class)

    def _other_dates(self, part: _Part, after: str, choice: Optional[Choice]) -> List[str]:
        """Dates of the student's own weekly class without a tick for them, after `after`: the 5th one first (rule 4)."""
        ticked = set(self._ticked(part))
        fifth = self._fifth(part.weekday)
        rest = [d for d in self.on[part.weekday][:4] if d not in ticked]
        return [d for d in ([fifth] if fifth else []) + rest
                if d > after and part.first <= d <= part.last and not self._too_early(d, choice) and not self.settled(part.cls.id, d)]

    # ── A seat in another class (L3b) ──

    def _free_at(self, sid: str, d: str, row: Dated) -> bool:
        rec = self.records.get(sid)
        if rec is None:
            return False
        if row.kind != "regular":
            return eligible_for_sunday(rec, self.config) and row.start in student_sunday_starts(rec, self.config, also=[row.start])
        return row.start in {parse_time_to_minutes(t) for t in student_day_starts(rec, WEEKDAYS[date.fromisoformat(d).weekday()], self.config)}

    def _coach_fits(self, part: _Part, row: Dated, stored: bool) -> bool:
        """The student's main coach, or the one second coach they may have, for at most the number of classes in Settings (coach_load.py).
        stored: the seat was given already. The limit was asked then; asked again it would count classes that were given after it."""
        if not row.coach or coach_closed(row.date, row.coach, self.config):   # nothing new on a day of a recorded break
            return False
        # (a class that is covered on this day is still one of its usual coach)
        coach, day = canonical_coach_name(self.instead_of.get(row.key) or row.coach), WEEKDAYS[date.fromisoformat(row.date).weekday()]
        if stored or not counted_day(day, self.config):
            return True
        # (a substitute for one day is nobody's second coach, coach_load.py)
        used = Counter(c.coach_key for c in self.state.own_classes(part.sid)
                       if c.coach_key != NOBODY and counted_day(c.day, self.config) and c.class_id not in self.substitutes)
        term = self.term_on(part.cls, row.date)
        own = canonical_coach_name(term.coach) if term is not None and term.coach else ""
        main = max(sorted(used), key=lambda c: (used[c], c == own)) if used else own
        if coach == main:
            return True
        cover = {c: n for c, n in used.items() if c != main}
        return any(coach in pool for pool in cover_pools(cover, [coach], self._member(part.sid).batch_type, self.config))

    def _seats(self, part: _Part, d: str, stored: bool = False) -> List[str]:
        """The other weekly classes that run on this date anyway and have a fitting free seat, the best one first: the coach of their own
        class, then the class that is filled first (Settings), then the earlier one. A tournament only for a tournament."""
        member, found = self._member(part.sid), []
        term = self.term_on(part.cls, d)
        own = canonical_coach_name(term.coach) if term is not None and term.coach else None
        for class_id in sorted(self.on_day[d]):
            row, cls = self.rows[(class_id, d)]
            if class_id == part.cls.id or row.kind != part.cls.kind or not self._may_join(class_id, d, part.sid) or not self._free_at(part.sid, d, row):
                continue
            if row.kind != "regular":
                if member.level not in _group_levels({m.level for m in cls.members}, self.config):
                    continue
            elif not self._coach_fits(part, row, stored):
                continue
            same = row.kind == "regular" and canonical_coach_name(row.coach or "") == own
            found.append((not same, seat_order(row.batch_type, cls.size, self.config), row.start, class_id))
        return [x[-1] for x in sorted(found)]

    def _other_coach(self, there: Dated, coach: Optional[str]) -> bool:
        """Did a person choose another coach than this class has? (A Sunday has none yet: _sunday_coaches follows the person's choice.) A
        substitute who came later takes nobody's seat away: then the coach counts whom the class would have had, or the substitute by name."""
        if coach is None or (there.kind != "regular" and self.coaches is not None):
            return False
        return canonical_coach_name(coach) not in {canonical_coach_name(c or NOBODY) for c in (there.coach, self.instead_of.get(there.key, there.coach))}

    def _sit_in(self, part: _Part, d: str, choice: Choice, open_new: bool) -> bool:
        """The seat of a choice that is there already. The app's must still fit. A person may put the student into any class with a free seat,
        also where nobody else comes yet (`open_new`), for example a tournament Sunday for a lost Tuesday."""
        cls = self.by_id.get(choice.at)
        if cls is None:
            return False
        if choice.made_by != "person":
            if cls.id not in self._seats(part, d, stored=True):
                return False
        elif (cls.id, d) not in self.rows:
            term = self.term_on(cls, d)
            if term is None or not open_new:
                return False
            row = self._row(cls, term, d, [part.sid], start=choice.new_start, coach=choice.coach)
            if not self._may_open(row):
                return False
            self._put(row)
            return True
        else:
            there = self.rows[(cls.id, d)][0]
            if choice.new_start not in (None, there.start) or self._other_coach(there, choice.coach) or not self._may_join(cls.id, d, part.sid):
                return False
        self._seat(cls.id, d, part.sid)
        return True

    def _give_date(self, part: _Part, d: Optional[str], choice: Optional[Choice], open_new: bool = True) -> bool:
        """One student on another date of their weekly class, for the lost date `d` or (None) because the time still owes one. Who would be
        alone there first gets a seat in another class of that day."""
        after = d if d is not None else (date.fromisoformat(part.first) - timedelta(days=1)).isoformat()
        if choice is not None and choice.made_by == "person":                 # any date of this month, also on another weekday
            to = choice.new_date
            possible = [to] if to[:7] == self.month and not self._too_early(to, choice) and not self.settled(choice.at, to) else []
        else:
            possible = self._other_dates(part, after, choice)
            if d is not None and (d, "too_few") in part.lost and not self._too_early(d, choice):
                possible.insert(0, d)                                         # the day itself is free: perhaps another tournament has a seat
            possible = [x for x in possible if choice is None or x == choice.new_date]
        start, coach = (choice.new_start, choice.coach) if choice else (None, None)
        for to in possible:
            term = self.term_on(part.cls, to)
            if term is None or not self._can_come(part, to):
                continue
            other = choice.target if choice is not None else None
            if choice is not None and other is not None:
                if not self._sit_in(part, to, choice, open_new):
                    continue
            elif (part.cls.id, to) in self.rows:
                there = self.rows[(part.cls.id, to)][0]                       # one class has one session on one date
                other_hour = start is not None and start != there.start
                if other_hour or self._other_coach(there, coach) or not self._may_join(part.cls.id, to, part.sid):
                    continue
                self._seat(part.cls.id, to, part.sid)
            elif choice is None and self.coaches is not None and (seats := self._seats(part, to)):
                other = seats[0]
                self._seat(other, to, part.sid)
            else:
                # Without an hour or a coach of its own it is the class's usual one, also on another weekday
                row = self._row(part.cls, term, to, [part.sid], start=start, coach=coach)
                if not self._may_open(row):
                    continue
                self._put(row)
            self.out.choices.append(choice or Choice("student_date", part.cls.id, to, class_date=d, student=part.sid, nr=self._next_nr(), target=other))
            self._found(part, d, to, other)
            return True
        return False

    def _extra_date(self, choice: Choice, open_new: bool) -> bool:
        """A choice that stands for no lost date. It gives what a changed time still owes. A person may also give one to anybody who is below
        their number for this month; above it, it would be a compensation class."""
        mine = [p for p in self.mine.get(choice.student or "", []) if p.cls.id == choice.class_id and _covers(p.place, choice.new_date)]
        part = next((p for p in mine if p.missing), mine[-1] if mine else None)
        if part is None:
            return False
        if not part.missing:
            open_dates = sum(len(p.lost) + p.missing for p in self.mine[part.sid])
            if choice.made_by != "person" or self.total(part.sid) + open_dates >= self.of[part.sid]:
                return False
        return self._give_date(part, None, choice, open_new)

    def _next_nr(self) -> int:
        self.last_nr += 1
        return self.last_nr

    def _who_lost(self, class_id: str, d: str) -> List[_Part]:
        """Who has lost the class of this date, without the students for whom something of their own was decided."""
        return [p for p in self.parts if p.cls.id == class_id and (class_id, d, p.sid) not in self.own_date and any(x == d for x, _ in p.lost)]

    def _lost_classes(self) -> List[Tuple[str, str]]:
        """(lost date, class)"""
        return sorted({(d, p.cls.id) for p in self.parts for d, _ in p.lost})

    def _open(self) -> List[Tuple[Optional[str], _Part]]:
        """Every lost date and every missing one: (lost date or None, part)."""
        found: List[Tuple[Optional[str], _Part]] = [(d, p) for p in self.parts for d, _ in p.lost]
        found += [(None, p) for p in self.parts for _ in range(p.missing)]
        return sorted(found, key=lambda x: (x[0] or x[1].first, x[1].cls.id, x[1].sid, x[0] is None))

    def _all_other_dates(self) -> None:
        """First every choice that is there already, so nothing new takes its student, its seat or its coach. Then what is still open, until
        nothing more is found. New choices get the next numbers, so the next run puts everything in the same order again."""
        self._held_choices()
        blocked: Set[Tuple[str, Optional[str], Optional[str]]] = set()        # a person has chosen; the app does not choose again
        waiting = [n for n in self.in_order if n not in self.used_choices]
        for n in waiting:
            c = self.given[n]
            if self._apply(n, False) is False and c.made_by == "person":
                blocked.add((c.class_id, c.class_date, c.student))
        while self._new_dates(blocked):
            pass
        # Last, what waited for these: a person's date for one student may join a class that the app has put on that day only now. And a class
        # that runs only for a person's choice starts here, so it is in nobody's way; then the app's seats in it, and whoever is still open
        for n in waiting:
            if n not in self.used_choices and (self.coaches is not None or self.given[n].made_by == "person"):
                self._apply(n, True)
        while self.coaches is not None and self._new_dates(blocked):
            pass
        self._sort_choices(blocked)

    def _apply(self, n: int, open_new: bool) -> Optional[bool]:
        """Puts a choice that was there already on its date. False: it does not fit. None: what it stands for is not lost (any more)."""
        c, done = self.given[n], None
        if c.what == "student_date" and c.class_date is None:
            done = self._extra_date(c, open_new)
        elif c.what == "student_date":
            part = next((p for p in self.mine.get(c.student or "", []) if p.cls.id == c.class_id and any(d == c.class_date for d, _ in p.lost)), None)
            done = self._give_date(part, c.class_date, c, open_new) if part is not None else None
        elif c.what == "other_date" and c.class_date is not None:
            parts = self._who_lost(c.class_id, c.class_date)
            done = self._move_class(self.by_id[c.class_id], c.class_date, parts, c) if parts else None
        if done:
            self.used_choices.add(n)
        return done

    def _new_dates(self, blocked: Set[Tuple[str, Optional[str], Optional[str]]]) -> bool:
        """One round: every lost class, then every student. Was anything found?"""
        found = False
        for d, class_id in self._lost_classes():
            if self.cannot_run(self.by_id[class_id], d) == "too_few":            # they are too few on the 5th date as well; one by one they can
                continue                                                      # meet others there, or sit in another tournament
            parts = self._who_lost(class_id, d)
            if parts and (class_id, d, None) not in blocked and self._move_class(self.by_id[class_id], d, parts, None):
                found = True
        for lost, part in self._open():
            if not blocked & {(part.cls.id, lost, None), (part.cls.id, lost, part.sid)} and self._give_date(part, lost, None):
                found = True
        return found

    def _held_choices(self) -> None:
        """A choice whose class was held is done: it stays as it is and stops nothing."""
        for n, c in enumerate(self.given):
            row, key = self.frozen.get((c.class_id, c.new_date)), (c.at, c.new_date, c.student or "")
            if c.what == "student_date":
                held = key in self.by_choice and self.by_choice[key] == (c.class_id, c.class_date)
            else:
                held = row is not None and row.stands_for is not None and row.stands_for == c.class_date
            if held:
                self.used_choices.add(n)
                self.out.choices.append(c)

    def _sort_choices(self, blocked: Set[Tuple[str, Optional[str], Optional[str]]]) -> None:
        """What becomes of the choices that were not used: a problem (a person's that does not fit any more), or withdrawn. A person's for one
        student whose day was held stays, also when nothing is open for it any more: it is what happened."""
        for n, c in enumerate(self.given):
            if n in self.used_choices:
                continue
            if c.made_by == "person" and (c.class_id, c.class_date, c.student) in blocked:
                self.out.choices.append(c)
                self.out.problems.append(Problem("choice", c.student, c.class_id, c.class_date or c.new_date, "no_longer_fits"))
            elif c.made_by == "person" and c.what == "student_date" and (c.at, c.new_date) in self.frozen \
                    and c.student in self.frozen[(c.at, c.new_date)].students:
                self.out.choices.append(c)
            else:
                self.out.withdrawn.append(c)

    # ── 5. The Sundays (L3b) ──

    def too_small(self) -> Optional[Tuple[str, str]]:
        """The next tournament with too few players, or None: first the normal Sundays. A date for lost classes comes after them, because their
        players may still come to it. Of two on one day the one whose players can all sit in another one, so that one is left."""
        if self.coaches is None:
            return None

        def stuck(class_id: str, d: str, students: Sequence[str]) -> bool:
            mine = [p for p in self.parts if p.cls.id == class_id and p.sid in students and p.first <= d <= p.last]
            return len({p.sid for p in mine if self._seats(p, d)}) < len(students)
        small = [((class_id, d) not in self.ticked_on, d, stuck(class_id, d, row.students), class_id) for (class_id, d), (row, _) in self.rows.items()
                 if row.kind != "regular" and not row.frozen and len(row.students) < self.fewest]
        if not small:
            return None
        _, d, _, class_id = min(small)
        return class_id, d

    def _sunday_coaches(self) -> None:
        """Who runs each tournament. Everything else is fixed by now. Stored ones stay as long as they can come; then the coach the academy's
        own Excel names; then, one Sunday after the other, the coach with the fewest classes of the month. Nobody's Sunday depends on
        another one that is filled later, so the same coaches come out when they are put in."""
        who = TournamentCoaches(self.coaches or [], self.config)
        if not self.coaches:
            who.pool = []                                                     # (nobody, never the names of the level lists)
        todo: Dict[Tuple[str, str], Dated] = {}
        for key, (row, _) in sorted(self.rows.items(), key=lambda x: (x[0][1], x[1][0].start, x[0][0])):
            if row.kind != "regular" and not row.frozen:
                todo[key] = row
            elif row.coach:
                who.take(canonical_coach_name(row.coach), row.date, row.start, row.minutes)

        def give(key: Tuple[str, str], coach: Optional[str]) -> None:
            row = todo.pop(key)
            self.rows[key] = (replace(row, coach=coach), self.rows[key][1])
            if coach is not None:
                who.take(coach, row.date, row.start, row.minutes)

        def problem(key: Tuple[str, str], why: str) -> None:
            self.out.problems.append(Problem("no_coach", None, key[0], key[1], why))

        decided: Set[Tuple[str, str]] = set()
        # A person's choice of the coach first, then the coach they named together with a date (the first one, when they named two), then the app's
        named = [self.given[n] for n in sorted(self.used_choices) if self.given[n].made_by == "person" and self.given[n].coach]
        for c in sorted([*self.coach_given, *named], key=lambda c: (c.made_by != "person", c.what != "tournament_coach", c.nr)):
            if c.what != "tournament_coach":                                  # (it is in the answer already, for its date)
                key, coach = (c.at, c.new_date), canonical_coach_name(c.coach or "")
                if key in todo and key not in decided:
                    row = todo[key]
                    no = who.why_not(coach, row.date, row.start, minutes=row.minutes)
                    give(key, coach if no is None else None)
                    decided.add(key)
                    if no is not None:
                        problem(key, f"{coach}: {no[0]}")
                continue
            key, cls = (c.class_id, c.class_date or c.new_date), self.by_id.get(c.class_id)
            if cls is None or key in decided or key[1][:7] != self.month or self.term_on(cls, key[1]) is None:
                self.out.withdrawn.append(c)
                continue
            if key not in todo:                                               # held already, or not on this day now (a holiday): the same coach
                self.out.choices.append(c)                                    # has it again when it comes back. Counted for nobody
                decided.add(key)
                continue
            row, coach = todo[key], canonical_coach_name(c.coach or "")
            no = who.why_not(coach, row.date, row.start, minutes=row.minutes)
            if no is None:
                give(key, coach)
            elif c.made_by == "person":
                give(key, None)                                               # the app chooses nobody else
                problem(key, f"{coach}: {no[0]}")
            else:
                self.out.withdrawn.append(c)
                continue
            self.out.choices.append(c)
            decided.add(key)
        for key, row in list(todo.items()):
            term = self.term_on(self.by_id[key[0]], row.date)
            if term is not None and term.coach:
                coach = canonical_coach_name(term.coach)
                no = who.why_not(coach, row.date, row.start, minutes=row.minutes)
                if no is None or no[0] in ("hours", "week"):                  # what the Excel says counts more than hours and limits, as in a Build
                    give(key, coach)
        for d in sorted({key[1] for key in todo}):
            for key, chosen in self._share_out_day(who, d, [(k, r) for k, r in todo.items() if k[1] == d]):
                row = todo[key]
                if chosen is None:
                    problem(key, "; ".join(f"{c}: {(who.why_not(c, d, row.start, minutes=row.minutes) or ('busy',))[0]}" for c in who.pool))
                else:
                    self.out.choices.append(Choice("tournament_coach", key[0], d, class_date=d, coach=chosen, nr=self._next_nr()))
                give(key, chosen)

    def _share_out_day(self, who: TournamentCoaches, d: str, games: List[Tuple[Tuple[str, str], Dated]]) -> Iterable[Tuple[Tuple[str, str], Optional[str]]]:
        """A coach for as many of the day's tournaments as possible; the ones without come last, when everybody else is known."""
        def levels(key: Tuple[str, str]) -> List[str]:
            return _group_levels({m.level for m in self.rows[key][1].members}, self.config)
        if all(row.minutes == who.minutes for _, row in games):
            able = [(key, row) for key, row in games if any(who.free(c, d, row.start) for c in who.pool)]
            for n in range(len(able), -1, -1):
                for some in combinations(able, n):
                    found = who.share_out(d, [(levels(key), row.start) for key, row in some])
                    if found is not None:
                        has = {key: coach for (key, _), coach in zip(some, found)}
                        return [*has.items(), *((key, None) for key, _ in games if key not in has)]
        return self._one_by_one(who, d, games, levels)

    def _one_by_one(self, who: TournamentCoaches, d: str, games: List[Tuple[Tuple[str, str], Dated]], levels: Any) -> Iterable[Tuple[Tuple[str, str], Optional[str]]]:
        """For tournaments of another length than a class. Each answer is used before the next one is worked out."""
        for key, row in games:
            yield key, next((c for c in who.order(levels(key), self.month) if who.free(c, d, row.start, minutes=row.minutes)), None)

    # ── 6. The answer ──

    def make(self) -> Month:
        self._make_parts()
        self._settle_held()
        for part in self.parts:                                               # a part always comes after the one it goes on from
            self._dates(part)
        self._hard_stop()
        self._write_ticked()
        self._all_other_dates()
        if self.coaches is not None and self.too_small() is None:             # (else the month is made once more without that one)
            self._sunday_coaches()
        elif self.coaches is None:
            self.out.choices += self.coach_given                              # (not looked at; nothing disappears without a word)
        for part in self.parts:
            here = not self.has_left(part)                                    # nobody has to find a date for somebody who has left
            for d, why in part.lost:
                self._tick(part, d, "lost", why)
                if here:
                    self.out.problems.append(Problem("lost", part.sid, part.cls.id, d, why))
            if part.missing and here:
                self.out.problems.append(Problem("missing", part.sid, part.cls.id, count=part.missing))
        out = self.out
        out.classes = sorted((row for row, _ in self.rows.values()), key=lambda r: (r.date, r.start, r.key))
        out.ticks = [self.ticks[k] for k in sorted(self.ticks, key=lambda k: (k[1], k[2], k[0]))]
        out.choices.sort(key=_choice_order)
        out.withdrawn.sort(key=_choice_order)
        out.problems.sort(key=lambda p: (p.date or "", p.kind, p.class_id or "", p.student or ""))
        out.counts = {sid: Count(self.total(sid), self.of[sid]) for sid in sorted(self.mine)}
        there = {(r.key, canonical_coach_name(r.coach or "")) for r in out.classes if r.kind == "regular"}
        out.unused = [Substitute(key, coach) for key, coach in sorted(self.substitutes.items()) if (key, canonical_coach_name(coach)) not in there]
        return out


def _choice_order(c: Choice) -> tuple:
    # (new_date or "": the table allows a tournament_coach with its class_date alone)
    return (c.class_date or c.new_date, c.new_date or "", c.class_id, c.student or "", c.what, c.target or "", c.coach or "")


def make_month(month: str, week: Sequence[WeeklyClass], records: Dict[str, Dict[str, Any]], rules: Any, config: Any, today: str,
               frozen: Iterable[Dated] = (), choices: Iterable[Choice] = (), numbers: Optional[Dict[str, int]] = None,
               coaches: Optional[Sequence[Any]] = None, substitutes: Iterable[Substitute] = ()) -> Month:
    """
    month: year and month (YYYY-MM). records: {student ID: raw record}. rules: CachedRules(NewPlacementCoachRules(…)), as the search
    builds them. today: YYYY-MM-DD; dates before it are only taken over from `frozen`. frozen: the classes of this month's weekly plan
    that were held, have started or have attendance, with the students who count for them. numbers: the monthly number where it is not
    the one in the record (a number that changed inside this month, L4). coaches: everybody who teaches (CoachModel). Only with them the
    Sundays get a coach and need enough players, and a student alone may sit in another class; L3d always gives them. An empty list is
    an academy without coaches: every Sunday is then a problem. substitutes: who takes a class of this month on one day, one for each class.
    """
    held, in_force, covers = list(frozen), list(choices), list(substitutes)
    withdrawn: List[Choice] = []
    few: Set[Tuple[str, str]] = set()
    while True:
        maker = _Maker(month, week, records, rules, config, today, held, in_force, numbers, coaches, few, covers)
        out = maker.make()
        small = maker.too_small()
        if small is not None:                                                 # one at a time: its players may make another one large enough
            few.add(small)
            continue
        if not out.withdrawn:
            break
        few = set()
        # Once more without them: a choice that is gone may leave no trace, or the month could not be made again from the ones that stay
        gone = {id(c) for c in out.withdrawn}
        withdrawn, in_force = withdrawn + out.withdrawn, [c for c in in_force if id(c) not in gone]
    out.withdrawn = sorted((c for c in withdrawn if c not in out.choices), key=_choice_order)      # (not what was found again)
    return out

"""
Absolute Weekly Schedule, step L3c: the four checks between the maker (weekly_maker.py) and a saved month (the rules:
docs/PLAN_absolute_weekly_schedule_2026-12-29.md, 5.8, point 4; the decisions: docs/features/17_absolute_weekly_schedule.md, section 16).

  (a) Nothing stands in the month that can never take place: see _what_cannot_be.    } Only the class concerned, or the seat of the one
  (b) Nobody is above the monthly number.                                            } student, is left out; a person hears of it.
  (c) Nothing that was held or has started changed, and nothing new lies in the past.        } The program has a fault: no month comes out,
  (d) Every ticked date is accounted for: a class that is there, or a reason that is true.   } the caller keeps the old one.

Nobody can go over them. Normally they find nothing, and the month goes through as it is.

They only calculate, like the maker: no clock, no database, nothing saved. They do not ask the maker how it got its answer: the ticked dates
are counted here once more, and each line is compared with the classes that are really there. Every rule is asked where it already is:
closures.py (holiday, leave), student_status.py (break, left), the rule book (engine_v2/rules: a coach in two classes at once).

What is left out does not move to another date by itself: that is for a person. The choices of the month stay as they are, so the month can be
made again from them, and the same is left out again.

Not checked here, on purpose: level, batch type, size, the hours of coach and student, limits. An admin may go over these with a reason, and
such a date stays in the month with a mark (the plan file, 7.3, point 10): that is the report of L3d. An empty week gives an empty month, and
that is right here: whoever reads the week (L3d) must know that it was read.
"""
from calendar import monthrange
from collections import Counter, defaultdict
from dataclasses import dataclass, field, replace
from datetime import date
from typing import Any, Dict, Iterable, List, Optional, Sequence, Set, Tuple

from app.config import canonical_coach_name
from app.engine.closures import coach_closed, declared_holiday, regular_class_day, weekly_day_off
from app.engine.student_status import is_blocked_on, is_left, left_before
from app.engine.time_utils import format_minutes_to_slot_time
from app.engine_v2.rules import Member, Placement, RuleContext, check
from app.engine_v2.weekly_maker import NOBODY, WEEKDAYS, Choice, Count, Dated, Month, Problem, Substitute, Tick, WeeklyClass, make_month

# Why something was left out: the name of the rule in the rule book (its words: engine_v2/rules, BY_ID)
TWO_AT_ONCE = "COACH_NO_OVERLAP"
ON_LEAVE = "COACH_ON_LEAVE"
CLOSED = "ACADEMY_CLOSED"
SUNDAY = "SUNDAY_TOURNAMENTS_ONLY"
ON_BREAK = "STUDENT_ON_BREAK"
NOT_HERE = "STUDENT_ACTIVE_DATES"
TWICE = "STUDENT_ONE_A_DAY"                       # here only two classes at the same time; a second one at another time an admin may allow
ABOVE = "STUDENT_MONTHLY_COUNT"
TOO_FEW = "too_few"                               # no rule of the book: who is left after that are too few players for a tournament

STATES = ("held", "written", "moved", "not_due", "lost", "carried", "enough", "over", "past", "left_out")
Seat = Tuple[str, str, str]                       # (weekly class, date, student)


@dataclass(frozen=True)
class Fault:
    """The program is wrong, not the data. For the log: what is saved about a run holds only how many (17 file, section 8)."""
    check: str                                    # c, d
    what: str
    class_id: Optional[str] = None
    student: Optional[str] = None
    date: Optional[str] = None


@dataclass
class Checked:
    """month: what may be written, or None: keep the old one and show the red card."""
    month: Optional[Month]
    faults: List[Fault] = field(default_factory=list)


def _runs(row: Any, d: str) -> bool:
    return row.first <= d and (row.last is None or d <= row.last)


def ticked_dates(month: str, week: Iterable[WeeklyClass]) -> Set[Tuple[str, str, str]]:
    """(weekly class, student, date) of every ticked date of the month, worked out from the calendar alone: the class and the place run on
    that day, it is the weekday of the class, and the 1st to 4th of them in the month that is ticked."""
    year, number = (int(x) for x in month.split("-"))
    days = [date(year, number, n) for n in range(1, monthrange(year, number)[1] + 1)]
    found = set()
    for cls in week:
        for day in days:
            nth, d = (day.day - 1) // 7, day.isoformat()
            term = next((t for t in cls.terms if _runs(t, d)), None)
            if nth < 4 and term is not None and term.weekday == day.weekday():
                found |= {(cls.id, p.student, d) for p in cls.places if p.weeks & (1 << nth) and _runs(p, d)}
    return found


class _Checks:
    def __init__(self, month: Month, week: Sequence[WeeklyClass], records: Dict[str, Dict[str, Any]], config: Any, today: str,
                 frozen: Iterable[Dated], numbers: Optional[Dict[str, int]], coaches: Optional[Sequence[Any]], choices: Iterable[Choice] = (),
                 substitutes: Iterable[Substitute] = ()):
        self.given, self.week, self.records, self.config, self.today = month, list(week), records, config, today
        self.frozen = [replace(r, frozen=True) for r in frozen]
        self.numbers, self.coaches, self.choices = numbers or {}, coaches, list(choices)
        self.covered = {s.key: s.coach for s in substitutes}                  # key of a class -> who takes it on that one day
        self.by_id = {c.id: c for c in self.week}
        self.expected = ticked_dates(month.month, self.week)
        self.normal = {(class_id, d) for class_id, _, d in self.expected}     # the days on which the week itself has the class
        self.rows = {(r.class_id, r.date): r for r in month.classes}          # as the maker gave them, also what is left out below
        self.faults: List[Fault] = []
        self.left: Dict[Seat, str] = {}                                       # what was left out, and why
        self.cards: List[Problem] = []

    def fault(self, which: str, what: str, class_id: Optional[str] = None, student: Optional[str] = None, d: Optional[str] = None) -> None:
        self.faults.append(Fault(which, what, class_id, student, d))

    def number_of(self, sid: str) -> int:
        return int(self.numbers.get(sid, (self.records.get(sid) or {}).get("required_classes")) or 0)

    def away(self, sid: str, d: str) -> Optional[str]:
        """Why the student is not there on this date, from the record alone, or None."""
        rec = self.records.get(sid)
        if rec is None or (is_left(rec) and not left_before(rec, d)):
            return "left"
        if str(rec.get("start_date") or "")[:10] > d:
            return "not_started"
        return "break" if is_blocked_on(rec, d) else None

    # ── (a) What cannot be ──

    def _first_come(self, row: Dated) -> tuple:
        """Of two that cannot both be, the one that comes first here stays: what was held, then a coach's own class before one they only cover,
        then a normal date of the week before one that was moved there, then the weekly class that is there longer."""
        cls = self.by_id.get(row.class_id)
        normal = row.stands_for is None and (row.class_id, row.date) in self.normal
        return not row.frozen, row.kind == "regular" and row.key in self.covered, not normal, min((t.first for t in cls.terms), default="") if cls is not None else "", row.class_id, row.date

    def _day_closed(self, row: Dated) -> Optional[str]:
        day = WEEKDAYS[date.fromisoformat(row.date).weekday()]
        if declared_holiday(row.date, self.config) or weekly_day_off(day, self.config):
            return CLOSED
        return SUNDAY if row.kind == "regular" and not regular_class_day(day, self.config) else None

    def _coach_cannot(self, ctx: RuleContext, row: Dated, students: Sequence[str]) -> Optional[str]:
        """On leave, or in another class at that time. During a recorded break the classes stay until somebody hands them over, as in a Build.
        Without `coaches` a tournament has no coach of its own yet, so nobody's leave stops it, as in the maker."""
        if row.coach in (None, "", NOBODY):
            return None
        if (row.kind == "regular" or self.coaches is not None) and coach_closed(row.date, row.coach, self.config, breaks=False):
            return ON_LEAVE
        recs = [(s, self.records.get(s) or {}) for s in students]
        there = Placement(date.fromisoformat(row.date), row.start, canonical_coach_name(row.coach),
                          [Member(s, str(r.get("student_level") or ""), r.get("batch_type")) for s, r in recs], list(students), row.batch_type,
                          is_tournament=row.kind != "regular", class_id=row.key, minutes=row.minutes if row.kind != "regular" else None)
        return TWO_AT_ONCE if check(ctx, there, only=[TWO_AT_ONCE]) else None

    def _what_cannot_be(self) -> None:
        """One class after the other, each one against those that stay. What was held is never judged, but it is in the way of the others."""
        ctx = RuleContext(self.config, [], self.records, {})
        busy: Dict[Tuple[str, str], List[Tuple[int, int]]] = defaultdict(list)           # (student, date) -> from, to
        usual = int(getattr(self.config, "class_duration_minutes", 60) or 60)
        for row in sorted(self.given.classes, key=self._first_come):
            # A regular class has the academy's length, a tournament its own: the same as in the rule book
            until = row.start + (row.minutes if row.kind != "regular" else usual)
            stays = list(row.students)
            if not row.frozen:
                closed = self._day_closed(row)
                if closed:
                    self._leave_out(row, stays, closed)
                    continue
                for sid in row.students:
                    gone = self.away(sid, row.date)
                    why = ON_BREAK if gone == "break" else NOT_HERE if gone else None
                    if why is None and any(a < until and row.start < b for a, b in busy[(sid, row.date)]):
                        why = TWICE
                    if why:
                        self._leave_out_one(row, sid, why)
                        stays.remove(sid)
                why = self._coach_cannot(ctx, row, stays) if stays else None
                if why:
                    self._leave_out(row, stays, why)
                    continue
            for sid in stays:
                busy[(sid, row.date)].append((row.start, until))
            if stays and row.coach not in (None, "", NOBODY):
                ctx.add_class({"class_id": row.key, "date": row.date, "time_slot": format_minutes_to_slot_time(row.start), "batch_type": row.batch_type,
                               "student_ids": stays, "tournament": {"duration_minutes": row.minutes} if row.kind != "regular" else None},
                              canonical_coach_name(row.coach), row.date, row.start)

    def _leave_out(self, row: Dated, students: Sequence[str], why: str) -> None:
        """The whole class: one card, however many students it has."""
        self.left.update({(row.class_id, row.date, s): why for s in students})
        self.cards.append(Problem("rule", None, row.class_id, row.date, why, max(1, len(students))))

    def _leave_out_one(self, row: Dated, sid: str, why: str) -> None:
        self.left[(row.class_id, row.date, sid)] = why
        self.cards.append(Problem("rule", sid, row.class_id, row.date, why))

    def _still_in(self, row: Dated) -> List[str]:
        return [s for s in row.students if (row.class_id, row.date, s) not in self.left]

    def _too_few_left(self) -> None:
        """A tournament with too few players does not take place, as in the maker (only with `coaches`, like there)."""
        if self.coaches is None:
            return
        fewest = max(2, int(self.config.tournament_rules.min_size or 0))
        for row in self.given.classes:
            stay = self._still_in(row)
            if row.kind != "regular" and not row.frozen and 0 < len(stay) < fewest:
                self._leave_out(row, stay, TOO_FEW)

    # ── (b) The monthly number ──

    def _never_above(self) -> None:
        """The last dates fall away, as in the maker. What was held always stays, also when it is more than the number of today."""
        mine: Dict[str, List[Dated]] = defaultdict(list)
        for row in self.given.classes:
            for sid in self._still_in(row):
                mine[sid].append(row)
        for sid, rows in sorted(mine.items()):
            ahead = sorted((r for r in rows if not r.frozen), key=lambda r: (r.date, r.start, r.class_id))
            for _ in range(min(len(ahead), len(rows) - self.number_of(sid))):            # (nothing when it is not above)
                self._leave_out_one(ahead.pop(), sid, ABOVE)

    def _seat_of(self, line: Tick) -> Seat:
        """Where the line says that the student is: on its own date, or on the one it was moved to."""
        return (line.in_class or line.class_id, line.new_date or line.date, line.student)

    def corrected(self) -> Month:
        """The month without what was left out. Nothing was: the same month."""
        if not self.left:
            return self.given
        old, classes = self.given, []
        for row in old.classes:
            stay = self._still_in(row)
            if stay or not row.students:
                classes.append(row if len(stay) == len(row.students) else replace(row, students=tuple(stay)))
        there = {(r.class_id, r.date) for r in classes}
        ticks = [replace(t, state="left_out", why=self.left[self._seat_of(t)]) if t.state in ("written", "moved") and self._seat_of(t) in self.left else t
                 for t in old.ticks]
        # A tournament that is gone needs no coach any more: one card for one thing
        problems = [p for p in old.problems if p.kind != "no_coach" or (p.class_id, p.date) in there] + self.cards
        problems.sort(key=lambda p: (p.date or "", p.kind, p.class_id or "", p.student or ""))
        given = Counter(sid for row in classes for sid in row.students)
        return replace(old, classes=classes, ticks=ticks, problems=problems, counts={s: Count(given[s], c.of) for s, c in old.counts.items()})

    # ── (c) The past stays ──

    def _the_past_stays(self, m: Month) -> None:
        there, held = Counter(r for r in m.classes if r.frozen), Counter(self.frozen)
        for row in held - there:
            self.fault("c", "a class that was held is not there, or is not the same", row.class_id, None, row.date)
        for row in there - held:
            self.fault("c", "a class is called held that was not", row.class_id, None, row.date)
        for row in m.classes:
            if not row.frozen and row.date < self.today:
                self.fault("c", "a new class in the past", row.class_id, None, row.date)

    # ── (d) Every ticked date ──

    def _reasons(self, class_id: str, d: str) -> Set[str]:
        """What the calendar, and what was held, say about a lost class of this date."""
        cls, day, found = self.by_id[class_id], WEEKDAYS[date.fromisoformat(d).weekday()], set()
        if declared_holiday(d, self.config):
            found.add("holiday")
        if not regular_class_day(day, self.config) if cls.kind == "regular" else weekly_day_off(day, self.config):
            found.add("closed_day")
        there = self.rows.get((class_id, d))
        if cls.kind == "regular":
            # (asked only when the day is open, like in the maker: a holiday closes the day for every coach, but that is no leave. Who has a
            # substitute on this day is not missed, it is the substitute who has to be there)
            cover = self.covered.get(f"wk:{class_id}:{d}")
            if not found and any(c and coach_closed(d, c, self.config, breaks=False) for c in ([cover] if cover else [t.coach for t in cls.terms if _runs(t, d)])):
                found.add("coach_away")
        elif self.coaches is not None and (there is None or there.stands_for):
            found.add("too_few")                                              # (who the players were only the maker knows; each of them is told)
        if any(r.class_id == class_id and d in (r.stands_for, r.date) for r in self.frozen):
            found.add("class_moved")
        return found

    def _changes(self, sid: str) -> bool:
        """Does anything of this student's week begin or end inside the month? Only then a time may have given enough, or hand a date over."""
        month = self.given.month
        for cls in self.week:
            mine = [p for p in cls.places if p.student == sid]
            rows: Tuple[Any, ...] = (*cls.terms, *mine) if mine else ()
            for r in rows:
                if (r.first[:7] == month and r.first[-2:] != "01") or (r.last or "")[:7] == month:
                    return True
        return False

    def _begins_or_ends(self, class_id: str, sid: str, begins: bool) -> bool:
        """The same for one weekly class: only a time that begins inside the month may have given enough, only one that ends hands a date over."""
        month, cls = self.given.month, self.by_id[class_id]
        rows: Tuple[Any, ...] = (*cls.terms, *(p for p in cls.places if p.student == sid))
        if begins:
            return any(r.first[:7] == month and r.first[-2:] != "01" for r in rows)
        return any((r.last or "")[:7] == month for r in rows)

    def _nobody_hears(self, sid: str) -> bool:
        """Has the student left? Then a lost date is nobody's work."""
        rec = self.records.get(sid)
        return rec is None or is_left(rec) or any(p.ended_as == "left" for c in self.week for p in c.places if p.student == sid)

    def _no_doubles(self) -> None:
        """Looked at first: (a) would take the second one for a clash, leave it out, and nobody would see that the program is wrong."""
        keys, days = Counter(r.key for r in self.given.classes), Counter((r.class_id, r.date) for r in self.given.classes)
        for r in self.given.classes:
            if keys[r.key] > 1 or days[(r.class_id, r.date)] > 1 or len(set(r.students)) < len(r.students):
                self.fault("d", "one class, or one student in it, twice", r.class_id, None, r.date)

    def _every_date(self, m: Month) -> None:
        for r in m.classes:
            if not r.frozen and (r.date[:7] != m.month or r.class_id not in self.by_id or not r.students):
                self.fault("d", "a class of another month, of no weekly class, or without a student", r.class_id, None, r.date)
            elif not r.frozen and self._not_its_own(r):
                self.fault("d", "the class is not the one of the week", r.class_id, None, r.date)
        for r in self.given.classes:
            # A forgotten substitute: (a) finds the usual coach there, on leave, and leaves the class out. So these are looked at as well
            if r.key in self.covered and not r.frozen and r.class_id in self.by_id and r.students and not self._still_in(r) and self._not_its_own(r):
                self.fault("d", "the class is not the one of the week", r.class_id, None, r.date)
        seats = {(r.class_id, r.date, s): r for r in m.classes for s in r.students}
        lines = {(t.class_id, t.student, t.date): t for t in m.ticks}
        if len(lines) != len(m.ticks):
            self.fault("d", "a ticked date has two lines")
        for class_id, sid, d in sorted(self.expected - lines.keys()):
            self.fault("d", "nothing is said about a ticked date", class_id, sid, d)
        for class_id, sid, d in sorted(lines.keys() - self.expected):
            self.fault("d", "a line about a date that is not ticked", class_id, sid, d)
        told = {(p.kind, p.student, p.class_id, p.date) for p in m.problems}
        for r in m.classes:
            if r.kind != "regular" and not r.frozen and self.coaches is not None and not r.coach and ("no_coach", None, r.class_id, r.date) not in told:
                self.fault("d", "a tournament without a coach, and nobody hears of it", r.class_id, None, r.date)
        was_held = {(r.class_id, r.date) for r in self.frozen}
        named: Counter = Counter()
        for key in sorted(lines.keys() & self.expected):
            t, (class_id, sid, d) = lines[key], key
            wrong = self._not_true(t, seats, told, was_held)
            if wrong:
                self.fault("d", wrong, class_id, sid, d)
            if t.state in ("written", "held", "moved"):
                named[self._seat_of(t)] += 1
        for seat, n in sorted(named.items()):
            if n > 1:
                self.fault("d", "one class counts for two dates", seat[0], seat[2], seat[1])
        chosen = {(c.at, c.new_date, c.student) for c in m.choices if c.what == "student_date"}
        for seat in sorted(seats.keys() - named.keys() - chosen):
            if not seats[seat].frozen:
                self.fault("d", "a class nobody asked for", seat[0], seat[2], seat[1])
        self._every_choice()
        self._nobody_is_short(m)

    def _not_true(self, t: Tick, seats: Dict[Seat, Dated], told: Set[tuple], was_held: Set[Tuple[str, str]]) -> Optional[str]:
        """What is wrong with this line, or None."""
        seat, here = self._seat_of(t), (t.class_id, t.date)
        if t.state in ("written", "held", "moved"):
            row = seats.get(seat)
            if row is None or (t.state != "moved" and row.frozen != (t.state == "held")):
                return "the class of this line is not there"
            if t.state == "moved" and not row.frozen and not (t.why and any(self._moves(c, t) for c in self.given.choices)):
                return "moved, but there is no reason or no choice for it"
        if t.state == "not_due":
            return None if t.why == self.away(t.student, t.date) else "not due, but the student is there"
        if t.state == "left_out":
            known = {("rule", None, seat[0], seat[1]), ("rule", t.student, seat[0], seat[1])} & told
            return "left out, and nobody hears of it" if not known or seat in seats else None
        if t.why and t.why not in self._reasons(*here):
            return "the reason is not true"
        if t.state == "lost":
            if not t.why:
                return "lost without a reason"
            if ("lost", t.student, *here) not in told and not self._nobody_hears(t.student):
                return "lost, and nobody hears of it"
        if t.state in ("enough", "carried") and not self._begins_or_ends(t.class_id, t.student, t.state == "enough"):
            return "nothing of this class changed, so nothing was given already"
        if t.state == "past" and t.date >= self.today and here not in was_held:
            return "this date is still to come"
        return None if t.state in STATES else "a word nobody knows"

    @staticmethod
    def _moves(c: Choice, t: Tick) -> bool:
        """Is this the choice that moved the date of the line?"""
        return (c.class_id, c.class_date, c.new_date, c.target) == (t.class_id, t.date, t.new_date, t.in_class) \
            and (c.what == "other_date" or (c.what == "student_date" and c.student == t.student))

    def _not_its_own(self, r: Dated) -> bool:
        """Is this class another one than its weekly class says: kind, type, length, time, coach, or its key? Only a choice may change time and
        coach, and only the substitute may stand where one was given. (Which weekday, the lines say: a class that no ticked date and no choice asks for is found there.)"""
        cls = self.by_id[r.class_id]
        term = next((t for t in cls.terms if _runs(t, r.date)), None)
        if term is None:
            return True
        # (the coach of a Sunday may be stored with its class_date alone, the maker asks in the same way)
        mine = [c for c in self.given.choices if (c.at, c.new_date or c.class_date) == (r.class_id, r.date)]
        coaches = {canonical_coach_name(c) if c else None for c in (term.coach, *(c.coach for c in mine if c.coach))}
        if r.kind != "regular" and self.coaches is not None:
            coaches.add(None)                                                 # (nobody could come: _every_date asks for the card)
        elif r.kind == "regular" and r.key in self.covered:
            coaches = {canonical_coach_name(self.covered[r.key])}
        key = f"wk:{r.class_id}:{r.stands_for}:r" if r.stands_for else f"wk:{r.class_id}:{r.date}"
        return (r.kind, r.batch_type, r.minutes, r.key) != (cls.kind, cls.batch_type, term.minutes, key) \
            or r.start not in {term.start, *(c.new_start for c in mine)} or (canonical_coach_name(r.coach) if r.coach else None) not in coaches \
            or bool(r.stands_for and not any(c.what == "other_date" and c.class_date == r.stands_for for c in mine))

    def _every_choice(self) -> None:
        """A choice in force is seen in the month, or a person hears that it no longer fits. None that was given is gone without a word. Asked
        about the month as the maker gave it: what (a) and (b) leave out has its own card."""
        m = self.given
        told = {(p.kind, p.student, p.class_id, p.date) for p in m.problems}
        for c in m.choices:
            if c.what == "tournament_coach":
                d = c.class_date or c.new_date
                row = self.rows.get((c.class_id, d))
                seen = self.coaches is None or row is None or row.frozen or ("no_coach", None, c.class_id, d) in told \
                    or canonical_coach_name(row.coach or "") == canonical_coach_name(c.coach or "")
            else:
                row = self.rows.get((c.at, c.new_date))
                seen = row is not None and (row.stands_for == c.class_date if c.what == "other_date" else c.student in row.students)
            if not seen and ("choice", c.student, c.class_id, c.class_date or c.new_date) not in told:
                self.fault("d", "a choice that did nothing, and nobody hears of it", c.class_id, c.student, c.new_date)
        for c in self.choices:
            if c not in m.choices and c not in m.withdrawn:
                self.fault("d", "a choice is gone without a word", c.class_id, c.student, c.new_date)
        # A substitute has a class of this month, or it is said that they have none. (Held by somebody else: they have none. Who stands in a class
        # to come, _not_its_own asks)
        there = {r.key for r in m.classes if r.kind == "regular" and (not r.frozen or canonical_coach_name(r.coach or "") == canonical_coach_name(self.covered.get(r.key) or ""))}
        unused = {s.key for s in m.unused}
        for key in sorted({*self.covered, *unused}):
            if (key in there) == (key in unused) or key not in self.covered:
                self.fault("d", "a substitute without a class, and nobody hears of it", key)

    def _nobody_is_short(self, m: Month) -> None:
        """Dates fall away only above the monthly number, and the numbers that are shown are the ones of the classes. Not seen here: a changed
        time that still owes a date and has no card (`missing`). What it owes only the maker knows; "11 of 12" shows it."""
        given = Counter(sid for r in m.classes for sid in r.students)         # classes, not days: a person may allow two on one day
        states: Dict[str, Counter] = defaultdict(Counter)
        for t in m.ticks:
            states[t.student][t.state] += 1
        missing = Counter({s: sum(p.count for p in m.problems if p.kind == "missing" and p.student == s) for s in states})
        taken = Counter(s for _, _, s in self.left)
        held = {s for r in self.frozen for s in r.students}
        above = {p.student for p in m.problems if p.kind == "over"}
        for sid in sorted({*states, *given}):
            had, number, count = states[sid], self.number_of(sid), m.counts.get(sid)
            if count is None or count.given != given[sid] or (count.of > number and sid not in held):
                if count is not None or sid not in held:                      # (held, and not in the week of this month any more: no number)
                    self.fault("d", "the number of classes is not the one of the month", None, sid)
            if had["over"] and given[sid] + had["lost"] + missing[sid] + taken[sid] < number:
                self.fault("d", "a date fell away below the monthly number", None, sid)
            if self._changes(sid):
                continue
            # The same week all month: every number is known
            if had["over"] and sum(had.values()) > number and sid not in above:
                self.fault("d", "the week is above the monthly number, and nobody hears of it", None, sid)
            if sid in self.records and sid not in held:
                due = sum(had.values()) - had["not_due"] - had["past"]
                if had["over"] != max(0, due - number):
                    self.fault("d", "too many or too few dates fell away", None, sid)
                elif count is not None and count.of != min(number, max(number - had["not_due"], due)):
                    self.fault("d", "the number of classes is not the one of the month", None, sid)

    def run(self) -> Checked:
        self._no_doubles()
        self._what_cannot_be()
        self._too_few_left()
        self._never_above()
        self._too_few_left()
        month = self.corrected()
        self._the_past_stays(month)
        self._every_date(month)
        return Checked(None if self.faults else month, self.faults)


def check_month(month: Month, week: Sequence[WeeklyClass], records: Dict[str, Dict[str, Any]], config: Any, today: str, frozen: Iterable[Dated] = (),
                numbers: Optional[Dict[str, int]] = None, coaches: Optional[Sequence[Any]] = None, choices: Iterable[Choice] = (),
                substitutes: Iterable[Substitute] = ()) -> Checked:
    """The four checks on a month of the maker. The arguments are the ones it was made from (weekly_maker.make_month)."""
    return _Checks(month, week, records, config, today, frozen, numbers, coaches, choices, substitutes).run()


def make_checked_month(month: str, week: Sequence[WeeklyClass], records: Dict[str, Dict[str, Any]], rules: Any, config: Any, today: str,
                       frozen: Iterable[Dated] = (), choices: Iterable[Choice] = (), numbers: Optional[Dict[str, int]] = None,
                       coaches: Optional[Sequence[Any]] = None, substitutes: Iterable[Substitute] = ()) -> Checked:
    """The maker and its checks in one: the only way to a month that may be saved."""
    week, held, decided, covers = list(week), [replace(r, students=tuple(r.students)) for r in frozen], list(choices), list(substitutes)
    made = make_month(month, week, records, rules, config, today, held, decided, numbers, coaches, covers)
    return check_month(made, week, records, config, today, held, numbers, coaches, decided, covers)

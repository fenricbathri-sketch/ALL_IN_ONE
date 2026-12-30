"""
Absolute Weekly Schedule, the week written on the dates of one month (app/engine_v2/weekly_maker.py; the rules:
docs/PLAN_absolute_weekly_schedule_2026-12-29.md, 5.2 and 5.3; the decisions: docs/features/17_absolute_weekly_schedule.md, section 16).
Made-up people only. The dates are typed by hand from a calendar, never taken from what the program answered.

Every month made by `plan` is looked at from four more sides:
  * `look` reads only the answer and what went in, and works out ticks, seats, coaches and numbers by itself;
  * the choices that come out, put in again, give exactly the same month;
  * the same input in another order gives exactly the same month;
  * made again from any later day, with the classes before that day held, it is the same month.

January 2027:  Mon 4 11 18 25 · Tue 5 12 19 26 · Wed 6 13 20 27 · Thu 7 14 21 28 · Fri 1 8 15 22 29 · Sat 2 9 16 23 30 · Sun 3 10 17 24 31
February 2027: Mon 1 8 15 22 · Tue 2 9 16 23 · Wed 3 10 17 24 · Thu 4 11 18 25 · Fri 5 12 19 26 · Sat 6 13 20 27 · Sun 7 14 21 28
"""
import copy
import itertools
import random
from collections import defaultdict
from dataclasses import replace
from datetime import date, timedelta

import pytest

from app.engine.coach_selector import NewPlacementCoachRules
from app.engine.dynamic_scheduler import derive_all_coach_availability
from app.engine_v2.solver.place import CachedRules
from app.engine_v2.weekly_maker import Choice, Dated, Place, Problem, Term, WeeklyClass, make_month
from app.models.coach import CoachModel
from tests.test_parallel_classes import document as several_at_once
from tests.test_parallel_classes import staff as trainers
from tests.test_weekly_search import DAYS, document, pupil, teacher, use  # noqa: F401

MON, TUE, WED, THU, FRI, SAT, SUN = range(7)
BEFORE = "2026-12-31"                                 # the whole month is still ahead
LONG_AGO = "2026-11-01"
FIRST, SECOND, THIRD, FOURTH = 1, 2, 4, 8
ME, YOU, ANNA, BEN, CARL = (f"MU{n:04d}" for n in range(1, 6))
NUMBERS = itertools.count(1)


def jan(day):
    return f"2027-01-{day:02d}"


def feb(day):
    return f"2027-02-{day:02d}"


# ── What goes in ─────────────────────────────────────────────────────────────

def place(student, first=LONG_AGO, last=None, weeks=15, how="added", ended=None, after=None, name=None):
    """One student's place. `after`: the place it goes on from (its name)."""
    return Place(name or f"place {next(NUMBERS):05d}", student, first, last, weeks, how, ended, after)


def weekly(name, weekday, *places, start=19, coach="TRAINER1", code="G", terms=None, minutes=60):
    """A weekly class at a full hour. terms: [(weekday, start, coach, first, last)] when it changes."""
    terms = terms or [(weekday, start, coach, LONG_AGO, None)]
    return WeeklyClass(name, "regular", code, tuple(Term(w, h * 60, minutes, c, a, b) for w, h, c, a, b in terms), tuple(places))


def tournament(*places, name="sun"):
    return WeeklyClass(name, "tournament", None, (Term(SUN, 11 * 60, 60, None, LONG_AGO),), tuple(places))


def person(n, number=12, **extra):
    return pupil(n, days=DAYS, number=number, **extra)


def away(first, last, back):
    """A break whose return an Admin confirmed: the student is there again on `back`."""
    return {"breaks": [{"break_id": "b1", "start_date": first, "end_date": last, "status": "resumed", "resumed_on": back}]}


def holiday(d):
    return {"date": d, "scope": "academy", "name": "Holiday"}


def leave(coach, d):
    return {"date": d, "scope": "coaches", "coaches": [coach], "name": "Leave"}


def moved(name, lost, to, **more):
    return Choice("other_date", name, to, class_date=lost, **more)


def alone(name, student, lost, to, **more):
    return Choice("student_date", name, to, class_date=lost, student=student, **more)


# ── The checker of its own: no function of the program is used here ──────────

def _runs(row, d):
    return row.first <= d and (row.last is None or d <= row.last)


def _calendar(month):
    d, out = date.fromisoformat(f"{month}-01"), []
    while d.isoformat()[:7] == month:
        out.append(d)
        d += timedelta(days=1)
    return out


def _ticked(cls, p, d):
    """Is this the date of a ticked week of the class's weekday, while the class and the place run?"""
    term = [t for t in cls.terms if _runs(t, d.isoformat())]
    week = (d.day - 1) // 7
    return bool(term) and term[0].weekday == d.weekday() and week < 4 and bool(p.weeks & (1 << week)) and _runs(p, d.isoformat())


def _away(rec, d):
    """Why the student is not there, from the record alone, or None."""
    if rec is None or (rec["status"] == "LEFT" and not d < (rec.get("left_date") or "")):
        return "left"
    if (rec.get("start_date") or "") > d:
        return "not_started"
    for b in rec.get("breaks") or []:
        if b["start_date"] <= d and (b["status"] != "resumed" or d < b["resumed_on"]):
            return "break"
    return None


def _changes(week, student, month):
    """Does anything of this student's week begin or end inside the month?"""
    rows = [r for c in week if any(p.student == student for p in c.places) for r in (*c.terms, *(p for p in c.places if p.student == student))]
    return any(r.first[:7] == month and r.first[-2:] != "01" or (r.last or "")[:7] == month for r in rows)


def unlike(a, b):
    """What is different in two months, short enough to read in a report."""
    found: list = [(name, "only in the first", [r for r in getattr(a, name) if r not in getattr(b, name)],
                    "only in the second", [r for r in getattr(b, name) if r not in getattr(a, name)])
                   for name in ("classes", "choices", "withdrawn", "ticks", "problems") if getattr(a, name) != getattr(b, name)]
    if a.counts != b.counts:
        found.append(("counts", {s: (a.counts.get(s), b.counts.get(s)) for s in {*a.counts, *b.counts} if a.counts.get(s) != b.counts.get(s)}))
    return found


def look(out, week, people, doc, today, frozen, given, number_of):
    classes, by_date = {c.id: c for c in week}, {}
    closures = doc["closures"]
    closed = {c["date"] for c in closures if c["scope"] != "coaches"}
    on_leave = {(k, c["date"]) for c in closures if c["scope"] == "coaches" for k in c["coaches"]}
    most = {b["engine_code"]: b["max_size"] for b in doc["batch_types"]}
    held = {(f.class_id, f.date): replace(f, frozen=True) for f in frozen}
    for f in held.values():
        assert f in out.classes, ("a class that was held has changed", f)
    assert len({r.key for r in out.classes}) == len(out.classes), "two classes with one key"
    dates = defaultdict(list)
    for r in out.classes:
        assert (r.class_id, r.date) not in by_date, ("one class twice on one date", r)
        by_date[(r.class_id, r.date)] = r
        for s in r.students:
            dates[s].append(r.date)
        if (r.class_id, r.date) in held:
            assert r == held[(r.class_id, r.date)]
            continue
        cls, d = classes[r.class_id], date.fromisoformat(r.date)
        assert r.date[:7] == out.month and r.date >= today and not r.frozen, ("a new class in the past or in another month", r)
        assert r.students and len(set(r.students)) == len(r.students), r
        assert r.date not in closed, ("a class on a holiday", r)
        assert r.key == (f"wk:{r.class_id}:{r.stands_for}:r" if r.stands_for else f"wk:{r.class_id}:{r.date}")
        assert r.kind == cls.kind and r.batch_type == cls.batch_type
        term = [t for t in cls.terms if _runs(t, r.date)]
        assert len(term) == 1, r
        mine = [c for c in out.choices if c.class_id == r.class_id and c.new_date == r.date]
        assert r.start in {term[0].start, *(c.new_start for c in mine)} and r.coach in {term[0].coach, *(c.coach for c in mine)}, r
        if r.kind == "regular":
            assert d.weekday() != SUN and (r.coach, r.date) not in on_leave, ("the coach cannot come", r)
            assert len(r.students) <= most[r.batch_type], ("more students than seats", r)
            if r.stands_for or not any(_ticked(cls, p, d) for p in cls.places if p.student in r.students):
                assert not [b for b in doc["coach_breaks"] if b["coach"] == r.coach and b["from"] <= r.date <= b["to"]], ("new on a coach's break", r)
        for s in r.students:
            assert _away(people.get(s), r.date) is None, ("a class for a student who is away", s, r)
            assert any(_runs(p, r.date) for p in cls.places if p.student == s), ("a student without a place on this day", s, r)
            if r.stands_for or not any(_ticked(cls, p, d) for p in cls.places if p.student == s):
                assert any((c.what, c.class_date) == ("other_date", r.stands_for) or (c.what, c.student) == ("student_date", s) for c in mine), \
                    ("a date without a tick and without a choice", s, r)
        if mine and r.kind == "regular" and doc["coach_rules"]["one_class_at_a_time"]:
            minutes = doc["class_minutes"]
            others = [o for o in out.classes if o is not r and (o.coach, o.date) == (r.coach, r.date) and o.kind == "regular"]
            assert not [o for o in others if o.start < r.start + minutes and r.start < o.start + minutes], ("the coach has another class then", r)
    for s, ds in dates.items():
        assert len(set(ds)) == len(ds), ("a student twice on one day", s, sorted(ds))
    # The numbers
    students = {p.student for c in week for p in c.places if any(_runs(p, d.isoformat()) and _runs(t, d.isoformat())
                                                               for d in _calendar(out.month) for t in c.terms)}
    assert set(out.counts) == students
    for s, count in out.counts.items():
        before = sum(1 for f in frozen if s in f.students)
        assert count.given == len(dates[s]), (s, count)
        assert count.of <= number_of(s) and count.given <= max(count.of, before), ("above the monthly number", s, count)
    # Every ticked date has its line, and the line is true
    expected = {(c.id, p.student, d.isoformat()) for c in week for p in c.places for d in _calendar(out.month) if _ticked(c, p, d)}
    lines = {(t.class_id, t.student, t.date): t for t in out.ticks}
    assert set(lines) == expected and len(lines) == len(out.ticks), "a ticked date without a line, or a line without a tick"
    problems = {(p.kind, p.student, p.class_id, p.date) for p in out.problems}
    for (cid, s, d), t in lines.items():
        there = by_date.get((cid, d))
        if t.state in ("written", "held"):
            assert there is not None and s in there.students and there.frozen == (t.state == "held"), t
        elif t.state == "moved":
            assert s in by_date[(cid, t.new_date)].students, t
        else:
            assert t.state in ("not_due", "lost", "carried", "enough", "over", "past"), t
            assert t.why or t.state in ("enough", "over", "past"), ("no reason", t)
            given_here = [c for c in out.choices if c.class_id == cid and c.new_date == d]      # another date of theirs came on this day
            assert there is None or s not in there.students or given_here, ("the line says no class, but there is one", t)
        # The reason is the one in the calendar and in the record
        reasons = {"holiday"} if d in closed else set()
        if classes[cid].kind == "regular":
            reasons |= {"closed_day"} if date.fromisoformat(d).weekday() == SUN else set()
            reasons |= {"coach_away"} if any((x.coach, d) in on_leave for x in classes[cid].terms if _runs(x, d)) else set()
        if any(f.class_id == cid and (f.stands_for == d or (f.date == d and given_day(f, out))) for f in frozen):
            reasons |= {"class_moved"}
        if t.state == "not_due":
            assert t.why == _away(people.get(s), d), ("not due, but the record does not say so", t)
        elif t.why:
            assert t.why in reasons, ("a reason that is not true", t, reasons)
        if t.state == "past":
            assert d < today or (cid, d) in held, ("past, but it is still to come", t)
        if t.state in ("enough", "carried"):
            assert _changes(week, s, out.month), ("nothing of this student's week changed", t)
        rec = people.get(s, {"status": "LEFT"})
        gone = rec["status"] == "LEFT" or any(p.ended_as == "left" for p in classes[cid].places if p.student == s)
        if t.state == "lost" and not gone:
            assert ("lost", s, cid, d) in problems, ("a lost class nobody hears of", t)
    # The numbers once more, from the lines. Who has the same week all month: every date is there, lost, not due, or too many
    for s, count in out.counts.items():
        mine = [t.state for t in out.ticks if t.student == s]
        if s in people and not frozen and not _changes(week, s, out.month):
            due = len(mine) - mine.count("not_due")
            assert mine.count("over") == max(0, due - number_of(s)), ("too many or too few dates fell away", s, mine)
            assert count.of == min(number_of(s), max(number_of(s) - mine.count("not_due"), due)), ("the number for this month", s, count, mine)
            assert count.given >= due - mine.count("over") - mine.count("lost"), (s, count, mine)
        if "over" in mine:
            missing = sum(p.count for p in out.problems if p.kind == "missing" and p.student == s)
            assert count.given + mine.count("lost") + missing >= number_of(s), ("a date fell away below the monthly number", s, count, mine)
    # No choice disappears without a word
    assert sorted(repr(replace(c, nr=0)) for c in given) == sorted(repr(replace(c, nr=0)) for c in out.choices + out.withdrawn if c in given)


def given_day(row, out):
    """Was another date than its own held on the day of this class?"""
    return row.stands_for or any(c.what == "student_date" and (c.class_id, c.new_date) == (row.class_id, row.date) for c in out.choices)


@pytest.fixture
def plan(use):  # noqa: F811
    """plan(week, people) -> the month, looked at from all sides (see the top)."""
    def go(week, people, closures=(), breaks=(), today=BEFORE, month="2027-01", frozen=(), choices=(), coaches=None, doc=None, numbers=None):
        doc = doc or document(quota=12, tournaments=True)
        doc["closures"], doc["coach_breaks"] = list(closures), list(breaks)
        coaches = coaches or [teacher("TRAINER1"), teacher("TRAINER2")]
        cfg = use(doc, coaches)
        models = [CoachModel(**c) for c in coaches]
        rules = CachedRules(NewPlacementCoachRules(models, cfg, derive_all_coach_availability([], cfg)))
        rules.limits = {c.canonical_name(): (c.max_in_a_row, c.max_per_week) for c in models if c.max_in_a_row or c.max_per_week}
        records = {r["student_id"]: r for r in people}
        week, frozen, choices = list(week), list(frozen), list(choices)
        untouched = copy.deepcopy((week, records, frozen, choices))

        def number_of(sid):
            return int((numbers or {}).get(sid, records.get(sid, {}).get("required_classes")) or 0)
        out = make_month(month, week, records, rules, cfg, today, frozen, choices, numbers)
        look(out, week, records, doc, today, frozen, choices, number_of)
        again = make_month(month, week, records, rules, cfg, today, frozen, out.choices, numbers)
        assert not unlike(again, replace(out, withdrawn=[])), "the choices, put in again, give another month"
        turned = make_month(month, week[::-1], dict(reversed(list(records.items()))), rules, cfg, today, frozen[::-1], choices[::-1], numbers)
        assert not unlike(turned, out), "the order of what goes in changes the month"

        def seen(m):
            """Without what may differ when a part of the month is over."""
            return replace(m, classes=[replace(r, frozen=False) for r in m.classes], ticks=[], withdrawn=[],
                           problems=[p for p in m.problems if p.kind != "over"])
        for day in _calendar(month):
            if day.isoformat() > today:
                past = [r for r in out.classes if r.date < day.isoformat() or r.frozen]
                later = make_month(month, week, records, rules, cfg, day.isoformat(), past, out.choices, numbers)
                assert not unlike(seen(later), seen(out)), ("made again on", day)
        assert (week, records, frozen, choices) == untouched, "what was given has been changed"
        return out
    return go


def days(out, student, *names):
    """The days of the month on which the student has these classes, for example [5, 12, 19, 26]."""
    return [int(r.date[-2:]) for r in out.classes if student in r.students and r.class_id in names]


def number(out, student=ME):
    c = out.counts[student]
    return f"{c.given} of {c.of}"


def problems(out):
    return [(p.kind, p.student, p.class_id, p.date and int(p.date[-2:]), p.count) for p in out.problems]


def three(tue=(), sat=(), sun=(), more=(), **same):
    """Tuesday 7 PM, Saturday 7 PM and the Sunday tournament of the example student; `same` counts for all three places."""
    return [weekly("tue", TUE, *(tue or [place(ME, name="t", **same)])), weekly("sat", SAT, *(sat or [place(ME, name="s", **same)])),
            tournament(*(sun or [place(ME, name="u", **same)])), *more]


# ── The table of the plan file, 5.3 ──────────────────────────────────────────

def test_the_normal_month(plan):
    out = plan(three(), [person(1)])
    assert (days(out, ME, "tue"), days(out, ME, "sat"), days(out, ME, "sun")) == ([5, 12, 19, 26], [2, 9, 16, 23], [3, 10, 17, 24])
    assert number(out) == "12 of 12" and not out.problems and not out.choices


def test_ten_with_a_half_saturday(plan):
    out = plan(three(sat=[place(ME, weeks=FIRST | THIRD)]), [person(1, 10)])
    assert (days(out, ME, "tue"), days(out, ME, "sat"), days(out, ME, "sun")) == ([5, 12, 19, 26], [2, 16], [3, 10, 17, 24])
    assert number(out) == "10 of 10" and not out.problems


@pytest.mark.parametrize("record", [{}, {"start_date": jan(15)}])
def test_who_joins_on_the_15th(plan, record):
    week = three(first=jan(15), how="joined")
    out = plan(week, [person(1, **record)])
    assert (days(out, ME, "tue"), days(out, ME, "sat"), days(out, ME, "sun")) == ([19, 26], [16, 23], [17, 24])
    assert number(out) == "6 of 6" and not out.problems
    full = plan(week, [person(1, **record)], month="2027-02")
    assert (days(full, ME, "tue"), days(full, ME, "sat"), days(full, ME, "sun")) == ([2, 9, 16, 23], [6, 13, 20, 27], [7, 14, 21, 28])
    assert number(full) == "12 of 12"


def test_who_joins_by_the_start_date_alone(plan):
    """The first week of a new student may be there from the first day; the record says when they start."""
    out = plan(three(), [person(1, start_date=jan(15))])
    assert (days(out, ME, "tue"), days(out, ME, "sat"), days(out, ME, "sun")) == ([19, 26], [16, 23], [17, 24]) and number(out) == "6 of 6"


def test_a_holiday_moves_to_the_fifth_saturday(plan):
    out = plan(three(), [person(1)], [holiday(jan(9))])
    assert (days(out, ME, "tue"), days(out, ME, "sat"), days(out, ME, "sun")) == ([5, 12, 19, 26], [2, 16, 23, 30], [3, 10, 17, 24])
    assert number(out) == "12 of 12" and not out.problems and out.choices == [moved("sat", jan(9), jan(30))]
    assert [r.key for r in out.classes if r.date == jan(30)] == ["wk:sat:2027-01-09:r"]


def test_a_holiday_without_a_fifth_tuesday(plan):
    out = plan(three(), [person(1)], [holiday(jan(26))])
    assert (days(out, ME, "tue"), days(out, ME, "sat"), days(out, ME, "sun")) == ([5, 12, 19], [2, 9, 16, 23], [3, 10, 17, 24])
    assert number(out) == "11 of 12" and problems(out) == [("lost", ME, "tue", 26, 1)]


def test_a_break_from_the_10th_to_the_20th(plan):
    out = plan(three(), [person(1, **away(jan(10), jan(20), jan(21)))])
    assert (days(out, ME, "tue"), days(out, ME, "sat"), days(out, ME, "sun")) == ([5, 26], [2, 9, 23], [3, 24])
    assert number(out) == "7 of 7" and not out.problems


def paused(name):
    """The same break written into the week: every place ends on the 9th and starts again on the 21st."""
    return [place(ME, last=jan(9), ended="paused", name=f"{name}1"), place(ME, jan(21), how="returned", after=f"{name}1", name=f"{name}2")]


@pytest.mark.parametrize("in_week,in_record", [(False, True), (True, False), (True, True)])
@pytest.mark.parametrize("closures,saturdays", [((), [2, 9, 23]), ((9,), [2, 23, 30])])
def test_a_break_is_the_same_in_the_week_and_in_the_record(plan, in_week, in_record, closures, saturdays):
    """Also with a class that was lost before the break: it still comes on the 30th."""
    week = three(paused("t"), paused("s"), paused("u")) if in_week else three()
    out = plan(week, [person(1, **(away(jan(10), jan(20), jan(21)) if in_record else {}))], [holiday(jan(d)) for d in closures])
    assert (days(out, ME, "tue"), days(out, ME, "sat"), days(out, ME, "sun")) == ([5, 26], saturdays, [3, 24])
    assert number(out) == "7 of 7" and not out.problems


# ── The changes below the table: the month as a whole, and on the day the change is made ──

def stopped(name, last, ended="moved", **more):
    return place(ME, last=jan(last), ended=ended, name=name, **more)


CHANGES = {
    # name: (the week before, the week after, the day, the dates of every class, number, problems)
    "Tuesday becomes Wednesday on the 10th": (
        three(), three(tue=[stopped("t", 9)], more=[weekly("wed", WED, place(ME, jan(10), how="replaced", after="t"))]),
        10, {"tue": [5], "wed": [13, 20, 27], "sat": [2, 9, 16, 23], "sun": [3, 10, 17, 24]}, "12 of 12", []),
    "in a shortened month": (
        three(first=jan(15), how="joined"),
        three(first=jan(15), how="joined", tue=[place(ME, jan(15), jan(19), how="joined", ended="moved", name="t")],
              more=[weekly("wed", WED, place(ME, jan(20), how="replaced", after="t"))]),
        20, {"tue": [19], "wed": [20], "sat": [16, 23], "sun": [17, 24]}, "6 of 6", []),
    "with half weeks": (
        three(tue=[place(ME, weeks=FIRST | THIRD, name="t")]),
        three(tue=[stopped("t", 9, weeks=FIRST | THIRD)], more=[weekly("wed", WED, place(ME, jan(10), weeks=FIRST | THIRD, how="replaced", after="t"))]),
        10, {"tue": [5], "wed": [20], "sat": [2, 9, 16, 23], "sun": [3, 10, 17, 24]}, "10 of 10", []),
    "one too many": (
        three(tue=[place("NOBODY")], more=[weekly("fri", FRI, place(ME, name="f"))]),
        three(tue=[place("NOBODY"), place(ME, jan(10), how="replaced", after="f")], more=[weekly("fri", FRI, stopped("f", 9))]),
        10, {"fri": [1, 8], "tue": [12, 19], "sat": [2, 9, 16, 23], "sun": [3, 10, 17, 24]}, "12 of 12", []),
    "one too few": (
        three(), three(tue=[stopped("t", 11)], more=[weekly("mon", MON, place(ME, jan(12), how="replaced", after="t"))]),
        12, {"tue": [5], "mon": [18, 25], "sat": [2, 9, 16, 23], "sun": [3, 10, 17, 24]}, "11 of 12", [("missing", ME, "mon", None, 1)]),
    "Saturday is added": (
        three(sat=[place("NOBODY")]), three(sat=[place("NOBODY"), place(ME, jan(10))]),
        10, {"tue": [5, 12, 19, 26], "sat": [16, 23, 30], "sun": [3, 10, 17, 24]}, "11 of 12", [("missing", ME, "sat", None, 1)]),
    "Tuesday is switched off": (
        three(), three(tue=[stopped("t", 9, "off")]),
        10, {"tue": [5], "sat": [2, 9, 16, 23], "sun": [3, 10, 17, 24]}, "9 of 12", []),
    "every Saturday becomes the 1st and 3rd": (
        three(), three(sat=[stopped("s", 9, "weeks"), place(ME, jan(10), weeks=FIRST | THIRD, how="replaced", after="s")]),
        10, {"tue": [5, 12, 19, 26], "sat": [2, 9], "sun": [3, 10, 17, 24]}, "10 of 12", []),
}


@pytest.mark.parametrize("name", CHANGES)
def test_a_change_in_the_middle_of_the_month(plan, name):
    before, after, day, expected, count, trouble = CHANGES[name]
    people = [person(1, 10 if name == "with half weeks" else 12)]
    whole = plan(after, people)
    assert {k: days(whole, ME, k) for k in expected} == expected
    assert (number(whole), problems(whole)) == (count, trouble)
    # On the day itself: the month was written from the old week, and what was held stays
    old = plan(before, people)
    today = plan(after, people, today=jan(day), frozen=[r for r in old.classes if r.date < jan(day)])
    assert {k: days(today, ME, k) for k in expected} == expected
    assert (number(today), problems(today)) == (count, trouble)


def test_who_joins_on_the_3rd_gets_no_fifth_saturday(plan):
    out = plan(three(first=jan(3), how="joined"), [person(1)])
    assert (days(out, ME, "tue"), days(out, ME, "sat"), days(out, ME, "sun")) == ([5, 12, 19, 26], [9, 16, 23], [3, 10, 17, 24])
    assert number(out) == "11 of 11" and not out.problems


# ── Lost classes ─────────────────────────────────────────────────────────────

def test_one_fifth_date_for_two_lost_classes(plan):
    out = plan(three(), [person(1)], [holiday(jan(9)), holiday(jan(16))])
    assert days(out, ME, "sat") == [2, 23, 30] and number(out) == "11 of 12"
    assert out.choices == [moved("sat", jan(9), jan(30))] and problems(out) == [("lost", ME, "sat", 16, 1)]


def test_a_month_without_a_fifth_date(plan):
    out = plan(three(), [person(1)], [holiday(feb(13))], month="2027-02")
    assert days(out, ME, "sat") == [6, 20, 27] and number(out) == "11 of 12" and problems(out) == [("lost", ME, "sat", 13, 1)]


def test_the_coach_is_away_on_the_fifth_date(plan):
    out = plan(three(), [person(1)], [holiday(jan(9)), leave("TRAINER1", jan(30))])
    assert days(out, ME, "sat") == [2, 16, 23] and problems(out) == [("lost", ME, "sat", 9, 1)] and not out.choices


@pytest.mark.parametrize("coach,other", [("TRAINER1", [23]), ("TRAINER2", [23, 30])])
def test_two_classes_want_the_fifth_date(plan, coach, other):
    """1st + 3rd and 2nd + 4th Saturday at the same hour. With one coach only the first lost class gets the 30th."""
    week = [weekly("a", SAT, place(ME, weeks=FIRST | THIRD)), weekly("b", SAT, place(YOU, weeks=SECOND | FOURTH), coach=coach)]
    out = plan(week, [person(1, 2), person(2, 2)], [holiday(jan(2)), holiday(jan(9))])
    assert days(out, ME, "a") == [16, 30] and days(out, YOU, "b") == other


@pytest.mark.parametrize("minutes,other", [(60, [23, 30]), (90, [23])])
def test_the_class_length_counts_on_the_new_date(plan, minutes, other):
    """5 PM and 6 PM with one coach: possible with 1 hour, not with 1 h 30."""
    week = [weekly("a", SAT, place(ME, weeks=FIRST | THIRD), start=17, minutes=minutes),
            weekly("b", SAT, place(YOU, weeks=SECOND | FOURTH), start=18, minutes=minutes)]
    out = plan(week, [person(1, 2), person(2, 2)], [holiday(jan(2)), holiday(jan(9))], doc=document(quota=12, tournaments=True, minutes=minutes))
    assert days(out, ME, "a") == [16, 30] and days(out, YOU, "b") == other


def test_a_leave_loses_the_class_and_a_recorded_break_does_not(plan):
    out = plan(three(), [person(1)], [leave("TRAINER1", jan(9))])
    assert days(out, ME, "sat") == [2, 16, 23, 30] and [t.why for t in out.ticks if t.state == "moved"] == ["coach_away"]
    out = plan(three(), [person(1)], breaks=[{"coach": "TRAINER1", "from": jan(8), "to": jan(10)}])
    assert days(out, ME, "sat") == [2, 9, 16, 23] and not out.choices
    # but nothing new on a day of the break
    out = plan(three(), [person(1)], [holiday(jan(9))], [{"coach": "TRAINER1", "from": jan(29), "to": jan(31)}])
    assert days(out, ME, "sat") == [2, 16, 23] and problems(out) == [("lost", ME, "sat", 9, 1)]


def test_a_tournament_moves_to_the_fifth_sunday(plan):
    out = plan(three(), [person(1)], [holiday(jan(10))])
    assert days(out, ME, "sun") == [3, 17, 24, 31] and number(out) == "12 of 12"


def test_a_day_without_regular_classes(plan):
    """Every Sunday is a tournament day: a regular class there cannot run, and every date says so."""
    out = plan([weekly("s", SUN, place(ME), start=11)], [person(1, 4)])
    assert not out.classes and number(out) == "0 of 4" and {t.why for t in out.ticks} == {"closed_day"}
    assert problems(out) == [("lost", ME, "s", d, 1) for d in (3, 10, 17, 24)]


def test_a_class_without_a_coach_stays_but_moves_nowhere(plan):
    out = plan([weekly("s", SAT, place(ME), coach=None)], [person(1, 4)], [holiday(jan(9))])
    assert days(out, ME, "s") == [2, 16, 23] and problems(out) == [("lost", ME, "s", 9, 1)]


def test_the_fifth_date_in_place_of_the_first_week(plan):
    out = plan([weekly("s", SAT, place(ME, weeks=FIRST | THIRD), place(YOU))], [person(1, 2), person(2, 4)], [holiday(jan(2))])
    assert days(out, ME, "s") == [16, 30] and days(out, YOU, "s") == [9, 16, 23, 30]


def test_another_week_when_there_is_no_fifth_date(plan):
    """1st + 3rd Saturday; the 1st is a holiday: the 2nd, together with the others."""
    out = plan([weekly("s", SAT, place(ME, weeks=FIRST | THIRD), place(YOU))], [person(1, 2), person(2, 4)], [holiday(feb(6))], month="2027-02")
    assert days(out, ME, "s") == [13, 20] and days(out, YOU, "s") == [13, 20, 27]
    assert out.choices == [alone("s", ME, feb(6), feb(13))] and problems(out) == [("lost", YOU, "s", 6, 1)]


def test_a_full_class_in_the_other_weeks(plan):
    """A Squad has four seats: the 2nd and 4th Saturday are full."""
    people = [person(1, 2, code="L"), person(2, 2, code="L"), *(person(n, 4, code="L") for n in (3, 4, 5))]
    places = [place(ME, weeks=FIRST | THIRD), place(YOU, weeks=SECOND | FOURTH), place(ANNA), place(BEN), place(CARL)]
    out = plan([weekly("s", SAT, *places, code="L")], people, [holiday(feb(6))], month="2027-02")
    assert days(out, ME, "s") == [20] and days(out, YOU, "s") == [13, 27]
    assert problems(out) == [("lost", s, "s", 6, 1) for s in (ME, ANNA, BEN, CARL)]


def test_a_type_that_starts_no_class_under_its_smallest_size(plan):
    """Nobody else is there in the 2nd and 4th week, and one student alone may not start a Group."""
    week = [weekly("s", SAT, place(ME, weeks=FIRST | THIRD))]
    for policy, expected in (("flag", [13, 20]), ("block", [20])):
        out = plan(week, [person(1, 2)], [holiday(feb(6))], month="2027-02", doc=document(quota=12, G={"under_size_policy": policy}))
        assert days(out, ME, "s") == expected


def test_who_cannot_come_on_the_new_date(plan):
    """YOU has a break from the 28th on: the class moves without them, and their lost date stays open."""
    you = person(2, 4, breaks=[{"break_id": "b1", "start_date": jan(28), "end_date": feb(10), "status": "active", "resumed_on": None}])
    out = plan([weekly("s", SAT, place(ME), place(YOU))], [person(1, 4), you], [holiday(jan(9))])
    assert days(out, ME, "s") == [2, 16, 23, 30] and days(out, YOU, "s") == [2, 16, 23]
    assert number(out, YOU) == "3 of 4" and problems(out) == [("lost", YOU, "s", 9, 1)]


def test_something_new_never_comes_today(plan):
    """On the 30th it is too late for a new class on the 30th."""
    held = [r for r in plan(three(), [person(1)]).classes if r.date < jan(30) and r.date != jan(9)]
    out = plan(three(), [person(1)], [holiday(jan(9))], today=jan(30), frozen=held)
    assert days(out, ME, "sat") == [2, 16, 23] and problems(out) == [("lost", ME, "sat", 9, 1)]
    out = plan(three(), [person(1)], [holiday(jan(9))], today=jan(29), frozen=held)
    assert days(out, ME, "sat") == [2, 16, 23, 30] and not out.problems


# ── The whole class changes ──────────────────────────────────────────────────

def test_a_new_coach_and_start_change_no_date(plan):
    terms = [(SAT, 19, "TRAINER1", LONG_AGO, jan(14)), (SAT, 18, "TRAINER2", jan(15), None)]
    out = plan([weekly("s", SAT, place(ME), terms=terms)], [person(1, 4)], [holiday(jan(9))])
    assert [(int(r.date[-2:]), r.start // 60, r.coach) for r in out.classes] == [
        (2, 19, "TRAINER1"), (16, 18, "TRAINER2"), (23, 18, "TRAINER2"), (30, 18, "TRAINER2")]


@pytest.mark.parametrize("old,new,expected", [(TUE, WED, [5, 13, 20, 27]), (FRI, TUE, [1, 8, 12, 19]), (SAT, TUE, [2, 9, 12, 19])])
def test_the_whole_class_goes_to_another_weekday(plan, old, new, expected):
    terms = [(old, 19, "TRAINER1", LONG_AGO, jan(9)), (new, 19, "TRAINER1", jan(10), None)]
    out = plan([weekly("s", old, place(ME), place(YOU), terms=terms)], [person(1, 4), person(2, 4)])
    assert days(out, ME, "s") == days(out, YOU, "s") == expected and number(out) == "4 of 4" and not out.problems


def test_a_lost_class_goes_over_to_the_new_weekday(plan):
    """Tuesday the 5th was a holiday; from the 10th it is Friday: 15, 22 and the 5th Friday come in place of what was not given."""
    terms = [(TUE, 19, "TRAINER1", LONG_AGO, jan(9)), (FRI, 19, "TRAINER1", jan(10), None)]
    out = plan([weekly("s", TUE, place(ME), terms=terms)], [person(1, 4)], [holiday(jan(5))])
    assert days(out, ME, "s") == [15, 22, 29] and number(out) == "3 of 4" and problems(out) == [("missing", ME, "s", None, 1)]


def test_two_weekly_classes_of_one_coach_at_one_time_stay_two(plan):
    """An academy that lets a coach have several classes at once. March 2027 has five Mondays."""
    doc, staff = several_at_once(("POD",), monthly_quota=4), trainers({"Monday": ["18:00-19:00"]})[:1]
    people = [pupil(n, 3, "POD", days=["Monday"], number=4) for n in range(1, 7)]
    ids = [p["student_id"] for p in people]
    week = [weekly("a", MON, *map(place, ids[:3]), start=18, code="POD"), weekly("b", MON, *map(place, ids[3:]), start=18, code="POD")]
    out = plan(week, people, [holiday("2027-03-08")], month="2027-03", doc=doc, coaches=staff)
    assert [(r.class_id, int(r.date[-2:]), len(r.students)) for r in out.classes] == [(c, d, 3) for d in (1, 15, 22, 29) for c in "ab"]


# ── The monthly number ───────────────────────────────────────────────────────

def test_the_number_is_below_the_week(plan):
    out = plan(three(), [person(1, 8)])
    assert (days(out, ME, "tue"), days(out, ME, "sat"), days(out, ME, "sun")) == ([5, 12], [2, 9, 16], [3, 10, 17])
    assert number(out) == "8 of 8" and out.problems == [Problem("over", ME, None, count=4)]


def test_the_number_below_the_week_in_a_shortened_month(plan):
    out = plan(three(first=jan(15), how="joined"), [person(1, 8)])
    assert number(out) == "6 of 6" and not out.problems


@pytest.mark.parametrize("none", [0, None])
def test_no_monthly_number_means_no_class_and_says_so(plan, none):
    out = plan(three(), [person(1, none)])
    assert not out.classes and number(out) == "0 of 0" and problems(out) == [("over", ME, None, None, 12)]


def test_a_number_that_is_not_the_one_in_the_record(plan):
    out = plan(three(), [person(1)], numbers={ME: 10})
    assert (days(out, ME, "tue"), days(out, ME, "sun"), number(out)) == ([5, 12, 19], [3, 10, 17], "10 of 10")


def test_only_this_month_has_one_too_many(plan):
    """Friday stops on the 9th, Saturday was added on the 4th: 4 + 4 + 2 + 3 = 13. The last date falls away; the week is right, no problem."""
    week = three(sat=[place(ME, jan(4))], more=[weekly("fri", FRI, stopped("f", 9, "off"))])
    out = plan(week, [person(1)])
    assert {k: days(out, ME, k) for k in ("tue", "fri", "sat", "sun")} == {"tue": [5, 12, 19], "fri": [1, 8], "sat": [9, 16, 23], "sun": [3, 10, 17, 24]}
    assert number(out) == "12 of 12" and not out.problems


@pytest.mark.parametrize("record", [{}, {"start_date": jan(15)}])
def test_added_for_somebody_who_joined_in_this_month(plan, record):
    """Joined on the 15th, Sunday added on the 20th: nothing is owed for the Sundays before the 15th, also when only the week says so."""
    week = three(tue=[place(ME, jan(15), how="joined")], sat=[place(ME, jan(15), how="joined")], sun=[place(ME, jan(20))])
    out = plan(week, [person(1, **record)])
    assert (days(out, ME, "tue"), days(out, ME, "sat"), days(out, ME, "sun")) == ([19, 26], [16, 23], [24, 31])
    assert number(out) == "6 of 6" and not out.problems


# ── Rows that follow each other ──────────────────────────────────────────────

def test_joined_and_corrected_on_the_same_day(plan):
    """The first row was emptied. The new one is still "joined": no 5th date, and 6 of 6."""
    first = place(ME, jan(15), jan(14), how="joined", ended="moved", name="t")
    week = three(first=jan(15), how="joined", tue=[first], more=[weekly("fri", FRI, place(ME, jan(15), how="replaced", after="t"))])
    out = plan(week, [person(1)])
    assert (days(out, ME, "tue"), days(out, ME, "fri"), number(out)) == ([], [15, 22], "6 of 6") and not out.problems


def test_changed_twice_on_the_same_day(plan):
    empty = place(ME, jan(10), jan(9), how="replaced", ended="moved", after="t", name="w")
    week = three(tue=[stopped("t", 9)], more=[weekly("wed", WED, empty), weekly("thu", THU, place(ME, jan(10), how="replaced", after="w"))])
    out = plan(week, [person(1)])
    assert (days(out, ME, "tue"), days(out, ME, "thu"), number(out)) == ([5], [14, 21, 28], "12 of 12") and not out.problems


def test_a_change_taken_back_on_the_same_day(plan):
    empty = place(ME, jan(10), jan(9), how="replaced", ended="moved", after="t", name="w")
    week = three(tue=[stopped("t", 9), place(ME, jan(10), how="replaced", after="w")], more=[weekly("wed", WED, empty)])
    out = plan(week, [person(1)])
    assert days(out, ME, "tue") == [5, 12, 19, 26] and number(out) == "12 of 12" and not out.problems


@pytest.mark.parametrize("wed,thu", [("a", "b"), ("b", "a")])
def test_two_times_that_replace_one(plan, wed, thu):
    """Tuesday becomes Wednesday 1st + 3rd and Thursday 2nd + 4th. The names of the classes change nothing."""
    week = three(tue=[stopped("t", 9)], more=[weekly(wed, WED, place(ME, jan(10), weeks=FIRST | THIRD, how="replaced", after="t")),
                                              weekly(thu, THU, place(ME, jan(10), weeks=SECOND | FOURTH, how="replaced", after="t"))])
    out = plan(week, [person(1)])
    assert (days(out, ME, "tue"), days(out, ME, wed), days(out, ME, thu)) == ([5], [20], [14, 28])
    assert number(out) == "12 of 12" and not out.problems


def test_added_and_then_fewer_weeks(plan):
    """Saturday added on the 10th (16 is held), from the 20th Thursday 1st + 3rd: it owes two, one was given."""
    week = three(sat=[place(ME, jan(10), jan(19), ended="moved", name="s")],
                 more=[weekly("thu", THU, place(ME, jan(20), weeks=FIRST | THIRD, how="replaced", after="s"))])
    out = plan(week, [person(1)])
    assert (days(out, ME, "sat"), days(out, ME, "thu"), number(out)) == ([16], [21], "10 of 12") and not out.problems


def test_added_then_a_break_then_replaced(plan):
    """The Saturday of the break (16) is gone, and Monday does not give it once more: one date is there, two are missing, not three."""
    week = three(sat=[place(ME, jan(10), jan(20), ended="moved", name="s")], more=[weekly("mon", MON, place(ME, jan(21), how="replaced", after="s"))])
    out = plan(week, [person(1, **away(jan(14), jan(20), jan(21)))])
    assert {k: days(out, ME, k) for k in ("tue", "sat", "mon", "sun")} == {"tue": [5, 12, 26], "sat": [], "mon": [25], "sun": [3, 10, 24]}
    assert number(out) == "7 of 9" and problems(out) == [("missing", ME, "mon", None, 2)]


def test_back_from_a_break_in_another_class(plan):
    """Tuesday the 5th was a holiday. After the break it is Wednesday: the 27th, and the lost one is still open."""
    week = [weekly("tue", TUE, stopped("t", 9, "paused")), weekly("wed", WED, place(ME, jan(21), how="returned", after="t"))]
    out = plan(week, [person(1, 4)], [holiday(jan(5))])
    assert days(out, ME, "tue", "wed") == [27] and number(out) == "1 of 2" and problems(out) == [("missing", ME, "wed", None, 1)]
    assert [(t.date, t.state) for t in out.ticks] == [(jan(5), "carried"), (jan(27), "written")]


def test_switched_off_and_on_again(plan):
    week = three(sat=[stopped("s", 9, "off"), place(ME, jan(20), how="on_again", after="s")])
    out = plan(week, [person(1)])
    assert days(out, ME, "sat") == [2, 9, 23] and number(out) == "11 of 12"


@pytest.mark.parametrize("in_week", [True, False])
def test_who_has_left_gives_nobody_work(plan, in_week):
    """Left on the 15th; Saturday the 9th was a holiday. The class goes to the 30th without them, and there is no problem."""
    end = {"last": jan(14), "ended": "left"} if in_week else {}
    week = three(sat=[place(ME, **end), place(YOU)], tue=[place(ME, **end)], sun=[place(ME, **end)])
    out = plan(week, [person(1, status="LEFT", left_date=jan(15)), person(2, 4)], [holiday(jan(9))])
    assert (days(out, ME, "tue"), days(out, ME, "sat"), days(out, ME, "sun")) == ([5, 12], [2], [3, 10])
    assert number(out) == "5 of 6" and not out.problems and days(out, YOU, "sat") == [2, 16, 23, 30]
    assert [(t.date, t.why) for t in out.ticks if t.state == "lost"] == [(jan(9), "holiday")]


def test_somebody_nobody_knows(plan):
    """A place of a student who is not in the records any more: no class, no problem."""
    out = plan([weekly("s", SAT, place(ME), place("GONE"))], [person(1, 4)])
    assert days(out, ME, "s") == [2, 9, 16, 23] and not days(out, "GONE", "s") and number(out, "GONE") == "0 of 0" and not out.problems


def test_back_from_a_break_on_a_day_with_fewer_dates(plan):
    """Tuesday the 5th; the 12th and 19th are in the break, so one is left: Friday the 22nd."""
    week = [weekly("tue", TUE, stopped("t", 9, "paused")), weekly("fri", FRI, place(ME, jan(21), how="returned", after="t"))]
    out = plan(week, [person(1, 4)])
    assert (days(out, ME, "tue"), days(out, ME, "fri"), number(out)) == ([5], [22], "2 of 2") and not out.problems


def test_paused_back_and_switched_off_on_the_same_day(plan):
    """The row of the 21st was emptied: the 12th and 19th are in the break, the 26th was switched off."""
    out = plan([weekly("tue", TUE, stopped("t", 9, "paused"), place(ME, jan(21), jan(20), how="returned", ended="off", after="t"))], [person(1, 4)])
    assert days(out, ME, "tue") == [5] and number(out) == "1 of 2" and not out.problems


def test_two_changes_with_other_weeks(plan):
    """Friday gave three (1, 8, 15), more than Tuesday 1st + 3rd owes. Monday, every week again, gives the fourth and not a fifth."""
    week = [weekly("fri", FRI, stopped("f", 15)),
            weekly("tue", TUE, place(ME, jan(16), jan(17), weeks=FIRST | THIRD, how="replaced", ended="moved", after="f", name="t")),
            weekly("mon", MON, place(ME, jan(18), how="replaced", after="t"))]
    out = plan(week, [person(1)])
    assert (days(out, ME, "fri"), days(out, ME, "tue"), days(out, ME, "mon"), number(out)) == ([1, 8, 15], [], [18], "4 of 12") and not out.problems


@pytest.mark.parametrize("fri,sat", [("a", "b"), ("b", "a")])
def test_two_times_that_replace_one_and_both_are_short(plan, fri, sat):
    """Friday 1st + 3rd and Saturday 2nd + 4th from the 10th, each has one date left. The 5th counts for Friday, the earlier one in the month:
    Saturday still owes one and gets the 30th, whatever the classes are called."""
    week = [weekly("tue", TUE, stopped("t", 9)), weekly(fri, FRI, place(ME, jan(10), weeks=FIRST | THIRD, how="replaced", after="t")),
            weekly(sat, SAT, place(ME, jan(10), weeks=SECOND | FOURTH, how="replaced", after="t"))]
    out = plan(week, [person(1, 4)])
    assert (days(out, ME, "tue"), days(out, ME, fri), days(out, ME, sat), number(out)) == ([5], [15], [23, 30], "4 of 4") and not out.problems


def no_end(first):
    """A break nobody has come back from yet."""
    return {"breaks": [{"break_id": "b1", "start_date": first, "end_date": feb(10), "status": "active", "resumed_on": None}]}


def _goes_on(old, first, weeks=15, paused_on=None, back=None):
    """The rows after a change on the day `first`. paused_on, back: the break written into the week."""
    if paused_on is None:
        return [place(ME, jan(first), weeks=weeks, how="replaced", after=old)]
    rows = [place(ME, jan(first), jan(paused_on - 1), weeks=weeks, how="replaced", ended="paused", after=old, name="n1")]
    return rows + ([place(ME, jan(back), weeks=weeks, how="returned", after="n1", name="n2")] if back else [])


HALF, FRI_TUE, TUE_MON = ("sat", SAT, "s", 9, "sat", SAT, 10, 5), ("fri", FRI, "f", 9, "tue", TUE, 10, 15), ("tue", TUE, "t", 11, "mon", MON, 12, 15)
BREAKS = {
    # name: (the change, first day of the break, back on, holidays, the dates of every class, number, problems)
    "half weeks, no class date in the break": (HALF, 13, 16, (), {"sat": [2, 9]}, "2 of 4", []),
    "half weeks, not back yet": (HALF, 13, None, (), {"sat": [2, 9]}, "2 of 4", []),
    "one too many": (FRI_TUE, 15, 23, (), {"fri": [1, 8], "tue": [12]}, "3 of 3", []),
    "one too many and a holiday": (FRI_TUE, 15, 23, (12,), {"fri": [1, 8], "tue": [26]}, "3 of 3", []),
    "one too few, not back yet": (TUE_MON, 19, None, (), {"tue": [5], "mon": [18]}, "2 of 3", [("missing", ME, "mon", None, 1)]),
}


@pytest.mark.parametrize("in_week", [True, False])
@pytest.mark.parametrize("name", BREAKS)
def test_a_break_after_a_change_is_the_same_in_the_week_and_in_the_record(plan, name, in_week):
    (old, old_day, old_row, last, new, new_day, first, weeks), start, back, closures, expected, count, trouble = BREAKS[name]
    rows = _goes_on(old_row, first, weeks, start, back) if in_week else _goes_on(old_row, first, weeks)
    before = stopped(old_row, last)
    week = [weekly(old, old_day, before, *rows)] if old == new else [weekly(old, old_day, before), weekly(new, new_day, *rows)]
    record = {} if in_week else away(jan(start), jan(back - 1), jan(back)) if back else no_end(jan(start))
    out = plan(week, [person(1, 4, **record)], [holiday(jan(d)) for d in closures])
    assert {k: days(out, ME, k) for k in expected} == expected
    assert (number(out), problems(out)) == (count, trouble)


# ── Decisions ────────────────────────────────────────────────────────────────

@pytest.mark.parametrize("choice", [moved("tue", jan(26), jan(30), made_by="person"), alone("tue", ME, jan(26), jan(30), made_by="person")])
def test_a_persons_choice_stays_in_the_next_run(plan, choice):
    """Tuesday the 26th goes to the 30th by hand. Saturday the 9th moves there too, by the app and without ME; in the next run as well."""
    week = [weekly("tue", TUE, place(ME)), weekly("sat", SAT, place(ME), place(YOU), start=18)]
    out = plan(week, [person(1, 8), person(2, 4)], [holiday(jan(9)), holiday(jan(26))], choices=[choice])
    assert (days(out, ME, "tue"), days(out, ME, "sat"), days(out, YOU, "sat")) == ([5, 12, 19, 30], [2, 16, 23], [2, 16, 23, 30])
    assert number(out) == "7 of 8" and problems(out) == [("lost", ME, "sat", 9, 1)] and out.choices == [moved("sat", jan(9), jan(30)), choice]


def test_what_was_decided_first_stays(plan):
    """ME has two classes on Saturday. The 23rd went to the 30th already; then the 2nd is lost as well: that class moves without ME."""
    week = [weekly("a", SAT, place(ME, weeks=FIRST | THIRD), place(YOU, weeks=FIRST | THIRD)),
            weekly("b", SAT, place(ME, weeks=SECOND | FOURTH), place(ANNA, weeks=SECOND | FOURTH), start=18, coach="TRAINER2")]
    first = moved("b", jan(23), jan(30), nr=1)
    out = plan(week, [person(1, 4), person(2, 2), person(3, 2)], [holiday(jan(2)), holiday(jan(23))], choices=[first])
    assert (days(out, ME, "a"), days(out, ME, "b"), days(out, YOU, "a"), days(out, ANNA, "b")) == ([16], [9, 30], [16, 30], [9, 30])
    assert out.choices == [moved("a", jan(2), jan(30)), first] and [c.nr for c in out.choices] == [2, 1]
    assert problems(out) == [("lost", ME, "a", 2, 1)]


@pytest.mark.parametrize("more", [{"what": "other_date"}, {"what": "student_date", "student": ME}])
def test_a_lost_day_on_which_another_date_is_held(plan, more):
    """The coach is away on the 9th and the 16th. An Admin gives the class of the 9th to the other coach, on the 16th. The 16th itself is still
    lost and comes on the 30th, also when the 16th is over. YOU has only the 16th."""
    choice = Choice(class_id="s", new_date=jan(16), class_date=jan(9), coach="TRAINER2", made_by="person", **more)
    out = plan([weekly("s", SAT, place(ME), place(YOU, weeks=THIRD))], [person(1, 4), person(2, 1)],
               [leave("TRAINER1", jan(9)), leave("TRAINER1", jan(16))], choices=[choice])
    assert days(out, ME, "s") == [2, 16, 23, 30] and days(out, YOU, "s") == [30]
    assert (number(out), number(out, YOU)) == ("4 of 4", "1 of 1") and not out.problems and out.choices == [choice, moved("s", jan(16), jan(30))]


def test_who_was_on_a_break_when_the_class_was_lost(plan):
    """The class of the 9th goes to the 30th. ME had a break on the 9th and comes on the 30th for the 16th: 3 of 3, also when it is over."""
    people = [person(1, 4, **away(jan(8), jan(10), jan(11))), person(2, 4)]
    out = plan([weekly("s", SAT, place(ME), place(YOU))], people, [holiday(jan(9)), holiday(jan(16))])
    assert days(out, ME, "s") == days(out, YOU, "s") == [2, 23, 30] and (number(out), number(out, YOU)) == ("3 of 3", "3 of 4")
    assert out.choices == [moved("s", jan(9), jan(30)), alone("s", ME, jan(16), jan(30))] and problems(out) == [("lost", YOU, "s", 16, 1)]


@pytest.mark.parametrize("weeks,closures,mine,count,trouble,own", [
    (FIRST | SECOND, (2,), [9, 30], "2 of 4", [], alone("s", ME, None, jan(30))),
    (SECOND | THIRD | FOURTH, (2, 16), [9, 23, 30], "3 of 4", [("lost", YOU, "s", 16, 1)], alone("s", ME, jan(16), jan(30)))])
def test_a_date_of_ones_own_in_a_class_that_stands_for_another(plan, weeks, closures, mine, count, trouble, own):
    """The class of the 2nd goes to the 30th. ME has other weeks from the 10th on and joins it for something else: a date that is missing, or the
    16th. When the 30th is over it still counts for that, and the choice stays."""
    week = [weekly("s", SAT, place(ME, last=jan(9), ended="weeks", name="s1"), place(ME, jan(10), weeks=weeks, how="replaced", after="s1"), place(YOU))]
    out = plan(week, [person(1, 4), person(2, 4)], [holiday(jan(d)) for d in closures])
    assert days(out, ME, "s") == mine and (number(out), problems(out)) == (count, trouble)
    assert out.choices == [moved("s", jan(2), jan(30)), own]


def test_a_persons_date_on_a_day_above_the_number(plan):
    """3 a month, four Saturdays: the 23rd falls away. The 9th is lost and an Admin gives the 23rd for it. The choice stays when it is over."""
    choice = alone("s", ME, jan(9), jan(23), made_by="person")
    out = plan([weekly("s", SAT, place(ME))], [person(1, 3)], [holiday(jan(9))], choices=[choice])
    assert days(out, ME, "s") == [2, 16, 23] and number(out) == "3 of 3" and out.choices == [choice]
    assert problems(out) == [("over", ME, None, None, 1)]


def test_a_choice_that_is_gone_leaves_no_trace(plan):
    """The app once gave ME the 23rd, which is a normal date now. Without it ME comes along with the class, like everybody."""
    old = alone("s", ME, jan(9), jan(23), nr=1)
    out = plan([weekly("s", SAT, place(ME), place(YOU))], [person(1, 4), person(2, 4)], [holiday(jan(9))], choices=[old])
    assert days(out, ME, "s") == days(out, YOU, "s") == [2, 16, 23, 30]
    assert out.choices == [moved("s", jan(9), jan(30))] and out.withdrawn == [old] and not out.problems


def test_a_persons_date_in_a_class_that_the_app_puts_there(plan):
    """One student alone may not start this Group. The class of the 9th moves to the 30th, so ME can join it for the 16th."""
    choice = alone("s", ME, jan(16), jan(30), made_by="person")
    out = plan([weekly("s", SAT, place(ME, weeks=THIRD), place(YOU), place(ANNA))], [person(1, 1), person(2, 4), person(3, 4)],
               [holiday(jan(9)), holiday(jan(16))], choices=[choice], doc=document(quota=12, G={"under_size_policy": "block", "min_size": 2}))
    assert days(out, ME, "s") == [30] and days(out, YOU, "s") == days(out, ANNA, "s") == [2, 23, 30]
    assert out.choices == [moved("s", jan(9), jan(30)), choice] and problems(out) == [("lost", YOU, "s", 16, 1), ("lost", ANNA, "s", 16, 1)]



def test_the_holiday_is_taken_back(plan):
    choice = moved("sat", jan(9), jan(30))
    out = plan(three(), [person(1)], choices=[choice])
    assert days(out, ME, "sat") == [2, 9, 16, 23] and out.withdrawn == [choice] and not out.choices


def test_the_holiday_is_taken_back_after_the_class_was_held(plan):
    """The 9th does not come back. YOU could not come on the 30th and has lost it: the reason is honest."""
    you = person(2, 4, breaks=[{"break_id": "b1", "start_date": jan(28), "end_date": feb(10), "status": "active", "resumed_on": None}])
    week, people, choice = [weekly("s", SAT, place(ME), place(YOU))], [person(1, 4), you], moved("s", jan(9), jan(30))
    held = plan(week, people, [holiday(jan(9))]).classes
    out = plan(week, people, today=jan(31), frozen=held, choices=[choice])
    assert days(out, ME, "s") == [2, 16, 23, 30] and days(out, YOU, "s") == [2, 16, 23]
    assert out.choices == [choice] and [(t.student, t.date, t.why) for t in out.ticks if t.state == "lost"] == [(YOU, jan(9), "class_moved")]


def test_a_class_that_was_held_earlier_does_not_come_twice(plan):
    """An Admin moved the class of the 23rd to Friday the 22nd. It was held, then the holiday is taken back: no class on the 23rd, no second
    class on the 30th for all. YOU was not there and may come on the 30th alone."""
    choice = moved("s", jan(23), jan(22), made_by="person")
    week, people = [weekly("s", SAT, place(ME), place(YOU))], [person(1, 4), person(2, 4)]
    held = [replace(r, students=(ME,)) if r.stands_for else r
            for r in plan(week, people, [holiday(jan(23))], choices=[choice]).classes]
    assert [r.date for r in held] == [jan(2), jan(9), jan(16), jan(22)]
    out = plan(week, people, today=jan(23), frozen=held, choices=[choice])
    assert days(out, ME, "s") == [2, 9, 16, 22] and days(out, YOU, "s") == [2, 9, 16, 30]
    assert out.choices == [choice, alone("s", YOU, jan(23), jan(30))] and not out.problems


@pytest.mark.parametrize("more,start,coach", [({}, 19, "TRAINER1"), ({"new_start": 18 * 60, "coach": "TRAINER2"}, 18, "TRAINER2")])
def test_a_person_gives_the_class_another_day(plan, more, start, coach):
    """Friday the 29th. Without an hour and a coach it is the usual ones."""
    choice = moved("sat", jan(9), jan(29), made_by="person", **more)
    out = plan(three(), [person(1)], [holiday(jan(9))], choices=[choice])
    assert days(out, ME, "sat") == [2, 16, 23, 29] and out.choices == [choice] and not out.problems
    assert [(r.key, r.start // 60, r.coach) for r in out.classes if r.date == jan(29)] == [("wk:sat:2027-01-09:r", start, coach)]


@pytest.mark.parametrize("to,closures", [(jan(29), [leave("TRAINER1", jan(29))]), (jan(26), []), (feb(5), []), (jan(29), [holiday(jan(29))])])
def test_a_persons_day_that_no_longer_fits(plan, to, closures):
    """The coach is away, the student has a class that day, another month, a holiday. The app chooses nothing else, although the 30th is free."""
    choice = moved("sat", jan(9), to, made_by="person")
    out = plan(three(), [person(1)], [holiday(jan(9)), *closures], choices=[choice])
    assert days(out, ME, "sat") == [2, 16, 23] and out.choices == [choice]
    assert problems(out) == [("choice", None, "sat", 9, 1), ("lost", ME, "sat", 9, 1)]


def test_a_persons_day_for_one_student_wins(plan):
    """The class goes to the 30th; for ME an Admin has chosen Thursday the 28th."""
    choice = alone("s", ME, jan(9), jan(28), made_by="person")
    week, people = [weekly("s", SAT, place(ME), place(YOU))], [person(1, 4), person(2, 4)]
    out = plan(week, people, [holiday(jan(9))], choices=[choice])
    assert days(out, ME, "s") == [2, 16, 23, 28] and days(out, YOU, "s") == [2, 16, 23, 30] and not out.problems
    # The coach is away on the 28th: a problem, and ME is not taken along by itself
    out = plan(week, people, [holiday(jan(9)), leave("TRAINER1", jan(28))], choices=[choice])
    assert days(out, ME, "s") == [2, 16, 23] and days(out, YOU, "s") == [2, 16, 23, 30]
    assert problems(out) == [("choice", ME, "s", 9, 1), ("lost", ME, "s", 9, 1)]


def test_a_persons_day_on_which_the_student_comes_anyway(plan):
    """The 9th is lost and an Admin gives the 16th, a normal date of the student: nothing is made up for, also when the 16th is over."""
    choice = alone("sat", ME, jan(9), jan(16), made_by="person")
    out = plan(three(), [person(1)], [holiday(jan(9))], choices=[choice])
    assert days(out, ME, "sat") == [2, 16, 23] and problems(out) == [("choice", ME, "sat", 9, 1), ("lost", ME, "sat", 9, 1)]


def test_an_additional_date_from_a_person(plan):
    """8 of 12: a ninth date on Friday the 29th stays. With 12 of 12 it is too many, and on a day that is ticked already there is nothing to add."""
    choice = alone("tue", ME, None, jan(29), made_by="person")
    out = plan([weekly("tue", TUE, place(ME)), tournament(place(ME))], [person(1)], choices=[choice])
    assert days(out, ME, "tue") == [5, 12, 19, 26, 29] and number(out) == "9 of 12" and out.choices == [choice] and not out.problems
    out = plan(three(), [person(1)], choices=[choice])
    assert days(out, ME, "tue") == [5, 12, 19, 26] and out.choices == [choice] and problems(out) == [("choice", ME, "tue", 29, 1)]
    twice = replace(choice, new_date=jan(26))
    out = plan([weekly("tue", TUE, place(ME)), tournament(place(ME))], [person(1)], choices=[twice])
    assert days(out, ME, "tue") == [5, 12, 19, 26] and problems(out) == [("choice", ME, "tue", 26, 1)]


def test_an_additional_date_takes_no_later_date_away(plan):
    """1st + 3rd Saturday, and an Admin gave the 9th as well: the 16th still comes (made again from every day by `plan`)."""
    choice = alone("sat", ME, None, jan(9), made_by="person")
    out = plan([weekly("sat", SAT, place(ME, weeks=FIRST | THIRD))], [person(1, 4)], choices=[choice])
    assert days(out, ME, "sat") == [2, 9, 16] and number(out) == "3 of 4" and not out.problems


def test_the_app_forgets_a_date_nobody_needs(plan):
    """An additional date of the app, for a time that owes nothing."""
    choice = alone("sat", ME, None, jan(30))
    out = plan([weekly("sat", SAT, place(ME))], [person(1)], choices=[choice])
    assert days(out, ME, "sat") == [2, 9, 16, 23] and out.withdrawn == [choice]


# ── Many made-up weeks ───────────────────────────────────────────────────────

def _some_week(rng):
    """12 weekly classes, 20 students, and what happens to them: joined, moved, off, half weeks, a break, left. Nobody sits twice on one day."""
    slots = [(w, h, c) for w in range(6) for h in (17, 18, 19) for c in ("TRAINER1", "TRAINER2", "TRAINER3")]
    chosen = rng.sample(slots, 12)
    seats: dict[int, list] = {i: [] for i in range(12)}
    people = []
    for n in range(1, 21):
        sid, record = f"MU{n:04d}", {}
        mine: dict[int, int] = {}                                             # weekday -> class
        for i in rng.sample(range(12), 12):
            if len(mine) < rng.choice((1, 2, 3)) and len(seats[i]) < 8 and chosen[i][0] not in mine:
                mine[chosen[i][0]] = i
        free = [i for i in range(12) if chosen[i][0] not in mine and len(seats[i]) < 7]
        event, day = rng.choice(("none", "none", "joined", "moved", "off", "weeks", "break", "pause", "left")), rng.randint(2, 28)
        total = 0
        for k, i in enumerate(mine.values()):
            weeks = rng.choice((15, 15, 15, 5, 10, 7))
            row = place(sid, weeks=weeks, name=f"{sid}-{k}")
            total += bin(weeks).count("1")
            rows = [row]
            if event == "joined":
                rows = [replace(row, first=jan(day), started_as="joined")]
            elif event == "left":
                rows = [replace(row, last=jan(day - 1), ended_as="left")]
            elif event == "off" and k == 0:
                rows = [replace(row, last=jan(day - 1), ended_as="off")]
            elif event == "weeks" and k == 0:
                rows = [replace(row, last=jan(day - 1), ended_as="weeks"),
                        place(sid, jan(day), weeks=rng.choice((3, 9, 14)), how="replaced", after=row.id, name=f"{sid}-w")]
            elif event == "pause":
                rows = [replace(row, last=jan(day - 1), ended_as="paused")]
                if day < 24:
                    rows.append(place(sid, jan(day + 7), weeks=weeks, how="returned", after=row.id, name=f"{sid}-{k}b"))
            elif event == "moved" and k == 0 and free:
                rows = [replace(row, last=jan(day - 1), ended_as="moved")]
                seats[rng.choice(free)].append(place(sid, jan(day), weeks=weeks, how="replaced", after=row.id, name=f"{sid}-m"))
            seats[i].extend(rows)
        if event == "break":
            record = away(jan(day), jan(min(31, day + 9)), jan(day + 10) if day <= 21 else feb(day - 20))
        elif event == "left":
            record = {"status": "LEFT", "left_date": jan(day)}
        elif event == "joined" and rng.random() < 0.5:
            record = {"start_date": jan(day)}
        people.append(person(n, rng.choice((total, total, total, max(1, total - 2), total + 2)), **record))
    week = [weekly(f"c{i:02d}", w, *seats[i], start=h, coach=c) for i, (w, h, c) in enumerate(chosen)]
    closures = [holiday(jan(d)) for d in rng.sample(range(1, 32), rng.randint(0, 4))]
    closures += [leave(rng.choice(("TRAINER1", "TRAINER2", "TRAINER3")), jan(rng.randint(1, 31))) for _ in range(rng.randint(0, 4))]
    return week, people, closures


@pytest.mark.parametrize("seed", range(25))
def test_many_weeks_from_all_sides(plan, seed):
    """No date is typed here: `look`, the choices put in again, another order and every later day must hold (see the top)."""
    week, people, closures = _some_week(random.Random(seed))
    staff = [teacher(f"TRAINER{n}") for n in (1, 2, 3)]
    out = plan(week, people, closures, coaches=staff)
    # A student with a coach and a class of their own changes nothing for the others
    more = plan([*week, weekly("own", SAT, place("MU0099"), coach="TRAINER4")], [*people, person(99, 4)], closures, coaches=[*staff, teacher("TRAINER4")])
    assert [r for r in more.classes if r.class_id != "own"] == out.classes
    assert {s: c for s, c in more.counts.items() if s != "MU0099"} == out.counts


def test_an_empty_week(plan):
    out = plan([], [person(1)])
    assert (out.classes, out.ticks, out.problems, out.counts) == ([], [], [], {})


def test_a_class_that_was_held_stays_as_it_was(plan):
    """Another hour, another coach, a student more than the week says: nothing of a held class is worked out again."""
    held = Dated("wk:sat:2027-01-02", "sat", jan(2), 17 * 60, 60, "TRAINER2", "regular", "G", (ME, YOU))
    out = plan(three(sat=[place(ME), place(YOU, jan(3))]), [person(1), person(2, 4)], today=jan(4), frozen=[held])
    assert out.classes[0] == replace(held, frozen=True) and days(out, ME, "sat") == [2, 9, 16, 23]

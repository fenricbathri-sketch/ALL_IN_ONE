"""
Absolute Weekly Schedule, the four checks between the maker and a saved month (app/engine_v2/weekly_checks.py; the rules:
docs/PLAN_absolute_weekly_schedule_2026-12-29.md, 5.8, point 4; the decisions: docs/features/17_absolute_weekly_schedule.md, section 16).
Made-up people only. The dates are typed by hand from the calendar at the top of test_weekly_maker.py.

The other half of these tests is in test_weekly_maker.py: every month that is made there also goes through the checks, from every later day
too, and nothing may be found. Here are the months in which something must be found:
  * the week itself is impossible (one coach, two classes at one time);
  * `then`: the academy has changed since the month was made (a holiday, a break, no classes on Sunday), so the maker did not know it;
  * `change`: what a faulty program would have made of the month.
"""
import copy
from collections import defaultdict
from dataclasses import replace
from types import SimpleNamespace

import pytest

from app.engine.coach_selector import NewPlacementCoachRules
from app.engine.dynamic_scheduler import derive_all_coach_availability
from app.engine_v2.rules import BY_ID
from app.engine_v2.solver.place import CachedRules
from app.engine_v2.weekly_checks import (ABOVE, CLOSED, NOT_HERE, ON_BREAK, ON_LEAVE, SUNDAY, TOO_FEW, TWICE, TWO_AT_ONCE, check_month,
                                         make_checked_month)
from app.engine_v2.weekly_maker import Choice, Count, Dated, Problem, make_month
from app.models.coach import CoachModel
from tests.test_weekly_maker import (BEFORE, LONG_AGO, ME, MON, FRI, SAT, SUN, THU, TUE, WED, YOU, away, cover, days, holiday, jan, leave, moved, number, pair, person,
                                     place, plan, stopped, sunday_staff, three, tournament, unlike, weekly)  # noqa: F401
from tests.test_weekly_search import DAYS, PART, document, use  # noqa: F401


@pytest.fixture
def checked(use):  # noqa: F811
    """checked(week, people) -> made (the maker's month), month (after the checks, None = the old one stays), faults."""
    def go(week, people, closures=(), breaks=(), today=BEFORE, month="2027-01", frozen=(), coaches=None, doc=None, sundays=False, change=None, then=None, choices=(), covers=()):
        doc = doc or document(quota=12, tournaments=True)
        doc["closures"], doc["coach_breaks"] = list(closures), list(breaks)
        coaches = coaches or sunday_staff()
        cfg = use(doc, coaches)
        models = [CoachModel(**c) for c in coaches]
        rules = CachedRules(NewPlacementCoachRules(models, cfg, derive_all_coach_availability([], cfg)))
        records, frozen, staff = {r["student_id"]: r for r in people}, list(frozen), models if sundays else None
        made = make_month(month, week, records, rules, cfg, today, frozen, choices, None, staff, covers)
        before, looked_at = copy.deepcopy(made), change(made) if change else made
        if then:
            doc = {**doc, "closures": list(then.get("closures", closures)), "coach_breaks": list(then.get("breaks", breaks))}
            if "sunday" in then:
                doc["scheduling"] = {**doc["scheduling"], "regular_classes_on_sunday": then["sunday"]}
            cfg, records = use(doc, coaches), {r["student_id"]: r for r in then.get("people", people)}
        found = check_month(looked_at, week, records, cfg, today, frozen, None, staff, choices, covers)
        assert made == before, "the checks have changed what they were given"
        assert (found.month is None) == bool(found.faults)
        if not change and not then:
            both = make_checked_month(month, week, records, rules, cfg, today, frozen, choices, None, staff, covers)
            assert both.month == found.month and both.faults == found.faults
            if found.month is not None:
                again = make_checked_month(month, week, records, rules, cfg, today, frozen, found.month.choices, None, staff, covers)
                assert again.month is not None and not unlike(again.month, replace(found.month, withdrawn=[])), "made again it is another month"
        return SimpleNamespace(made=made, month=found.month, faults=found.faults)
    return go


def cards(found):
    """(student or None = the whole class, class, day, rule, how many students) of everything that was left out."""
    return [(p.student, p.class_id, int(p.date[-2:]), p.why, p.count) for p in found.month.problems if p.kind == "rule"]


def line(out, name, day, student=ME):
    return next(t for t in out.ticks if (t.class_id, t.date, t.student) == (name, jan(day), student))


def held(name, day, *students, start=19, coach="TRAINER1", kind="regular"):
    return Dated(f"wk:{name}:{jan(day)}", name, jan(day), start * 60, 60, coach, kind, "G" if kind == "regular" else None, students)


def test_the_names_are_those_of_the_rule_book():
    assert {ABOVE, CLOSED, NOT_HERE, ON_BREAK, ON_LEAVE, SUNDAY, TWICE, TWO_AT_ONCE} <= set(BY_ID) and TOO_FEW not in BY_ID
    assert BY_ID[TWO_AT_ONCE].override == BY_ID[ON_BREAK].override == "never"


def test_a_good_month_goes_through_as_it_is(checked):
    found = checked(three(), [person(1)], [holiday(jan(9)), holiday(jan(26))])
    assert found.month is found.made and number(found.month) == "11 of 12"


# ── (a) What cannot be ───────────────────────────────────────────────────────

@pytest.mark.parametrize("older, newer", [("a", "b"), ("b", "a")])
def test_a_coach_in_two_classes_at_once(checked, older, newer):
    """The weekly class that is there longer stays, whatever its name. The other one is a card for each date, and moves nowhere by itself."""
    who = {older: ME, newer: YOU}
    week = [weekly(n, SAT, place(who[n]), terms=[(SAT, 19, "TRAINER1", LONG_AGO if n == older else "2026-12-01", None)]) for n in ("a", "b")]
    found = checked(week, [person(1, 4), person(2, 4)])
    assert days(found.month, ME, older) == [2, 9, 16, 23] and not days(found.month, YOU, newer)
    assert cards(found) == [(None, newer, d, TWO_AT_ONCE, 1) for d in (2, 9, 16, 23)]
    assert (number(found.month), number(found.month, YOU)) == ("4 of 4", "0 of 4") and not found.month.choices
    assert {(t.state, t.why) for t in found.month.ticks if t.student == YOU} == {("left_out", TWO_AT_ONCE)}


def test_what_was_held_comes_first(checked):
    """On the 9th the newer class was held, so the older one is left out on this day. From the 16th on it is the other way round."""
    week = [weekly("a", SAT, place(ME)), weekly("b", SAT, place(YOU), terms=[(SAT, 19, "TRAINER1", "2026-12-01", None)])]
    found = checked(week, [person(1, 4), person(2, 4)], today=jan(9), frozen=[held("b", 9, YOU)])
    assert days(found.month, ME, "a") == [16, 23] and days(found.month, YOU, "b") == [9]
    assert cards(found) == [(None, "a", 9, TWO_AT_ONCE, 1), (None, "b", 16, TWO_AT_ONCE, 1), (None, "b", 23, TWO_AT_ONCE, 1)]


@pytest.mark.parametrize("minutes, fits", [(60, True), (90, False)])
def test_the_class_length_counts(checked, minutes, fits):
    """5 PM and 6 PM with one coach: two classes of an hour fit, two of 1 h 30 do not."""
    week = [weekly(n, SAT, place(s), start=h, minutes=minutes) for n, s, h in (("a", ME, 17), ("b", YOU, 18))]
    found = checked(week, [person(1, 4), person(2, 4)], doc=document(quota=12, tournaments=True, minutes=minutes))
    assert cards(found) == ([] if fits else [(None, "b", d, TWO_AT_ONCE, 1) for d in (2, 9, 16, 23)])


@pytest.mark.parametrize("start, fits", [(19, False), (18, True)])
def test_a_student_in_two_classes(checked, start, fits):
    """At the same time: only this student's seat is left out, the others keep their class. At another time an admin may allow it: it stays."""
    week = [weekly("a", SAT, place(ME)), weekly("b", SAT, place(ME), place(YOU), start=start, coach="TRAINER2")]
    found = checked(week, [person(1, 8), person(2, 4)])
    assert days(found.month, ME, "a") == days(found.month, YOU, "b") == [2, 9, 16, 23]
    assert days(found.month, ME, "b") == ([2, 9, 16, 23] if fits else [])
    assert cards(found) == ([] if fits else [(ME, "b", d, TWICE, 1) for d in (2, 9, 16, 23)])


@pytest.mark.parametrize("today, was_held", [(BEFORE, ()), (jan(10), (2, 9))])
def test_two_classes_a_day_count_as_two(checked, today, was_held):
    """Two weekly classes on Saturday and a monthly number of 7: seven classes on four days. The eighth falls away, with a card, and that is no
    fault. The same when the first four of them were held."""
    week = [weekly("a", SAT, place(ME)), weekly("b", SAT, place(ME), start=18, coach="TRAINER2")]
    past = [held(name, d, ME, start=start, coach=coach) for d in was_held for name, start, coach in (("a", 19, "TRAINER1"), ("b", 18, "TRAINER2"))]
    found = checked(week, [person(1, 7)], today=today, frozen=past)
    assert not found.faults and found.month is found.made and not cards(found)
    assert (days(found.month, ME, "a"), days(found.month, ME, "b")) == ([2, 9, 16, 23], [2, 9, 16]) and number(found.month) == "7 of 7"
    assert line(found.month, "b", 23).state == "over" and [(p.kind, p.count) for p in found.month.problems] == [("over", 1)]


def test_a_leave_stops_no_tournament_before_its_coach_is_chosen(checked):
    """Without `coaches` the coach of a Sunday is only the one the Excel names. The maker leaves it in, and so do the checks."""
    found = checked([pair(coach="TRAINER1")], [person(1, 4), person(2, 4)], [leave("TRAINER1", jan(10))])
    assert found.month is found.made and days(found.month, ME, "sun") == [3, 10, 17, 24]


CHANGED: dict[str, tuple[dict, list[tuple]]] = {
    "a holiday": ({"closures": [holiday(jan(9))]}, [(None, "sat", 9, CLOSED, 2)]),
    "a leave": ({"closures": [leave("TRAINER1", jan(9))]}, [(None, "sat", 9, ON_LEAVE, 2)]),
    "another coach's leave": ({"closures": [leave("TRAINER2", jan(9))]}, []),
    "a recorded break of the coach: the classes wait for the handover": ({"breaks": [{"coach": "TRAINER1", "from": jan(8), "to": jan(10)}]}, []),
    "a student on a break": ({"people": [person(1, 4, **away(jan(8), jan(12), jan(13))), person(2, 4)]}, [(ME, "sat", 9, ON_BREAK, 1)]),
    "a student who left": ({"people": [person(1, 4, status="LEFT", left_date=jan(10)), person(2, 4)]}, [(ME, "sat", d, NOT_HERE, 1) for d in (16, 23)]),
    "a student who starts later": ({"people": [person(1, 4, start_date=jan(9)), person(2, 4)]}, [(ME, "sat", 2, NOT_HERE, 1)]),
}


@pytest.mark.parametrize("name", CHANGED)
def test_what_the_maker_did_not_know(checked, name):
    then, expected = CHANGED[name]
    found = checked([weekly("sat", SAT, place(ME), place(YOU))], [person(1, 4), person(2, 4)], then=then)
    assert not found.faults and cards(found) == expected
    for who, other in ((ME, YOU), (YOU, ME)):
        out = {d for s, _, d, _, _ in expected if s != other}
        assert days(found.month, who, "sat") == [d for d in (2, 9, 16, 23) if d not in out]
        assert number(found.month, who) == f"{4 - len(out)} of 4"


def test_a_regular_class_on_a_sunday(checked):
    """Made while the academy had regular classes on Sunday; then it switches them off."""
    doc = document(quota=12, tournaments=False)
    doc["scheduling"]["regular_classes_on_sunday"] = True
    found = checked([weekly("s", SUN, place(ME), start=11)], [person(1, 4)], doc=doc, then={"sunday": False})
    assert days(found.made, ME, "s") == [3, 10, 17, 24] and not found.month.classes
    assert cards(found) == [(None, "s", d, SUNDAY, 1) for d in (3, 10, 17, 24)]


def test_a_date_that_was_moved_is_left_out_too(checked):
    """Saturday the 9th is on the 30th; then the coach goes on leave on the 30th. The choice stays, so the month can be made again."""
    found = checked([weekly("sat", SAT, place(ME))], [person(1, 4)], [holiday(jan(9))], then={"closures": [holiday(jan(9)), leave("TRAINER1", jan(30))]})
    assert days(found.made, ME, "sat") == [2, 16, 23, 30] and days(found.month, ME, "sat") == [2, 16, 23]
    t = line(found.month, "sat", 9)
    assert (t.state, t.why, t.new_date) == ("left_out", ON_LEAVE, jan(30)) and cards(found) == [(None, "sat", 30, ON_LEAVE, 1)]
    assert found.month.choices == found.made.choices != [] and number(found.month) == "3 of 4"


@pytest.mark.parametrize("sundays", [True, False])
def test_a_tournament_with_one_player_left(checked, sundays):
    """One of two players is on a break on the 10th. With `coaches` the other one does not play alone; without them nobody counts the players."""
    found = checked([pair()], [person(1, 4), person(2, 4)], sundays=sundays, then={"people": [person(1, 4, **away(jan(9), jan(12), jan(13))), person(2, 4)]})
    alone = [(None, "sun", 10, TOO_FEW, 1)] if sundays else []
    assert not found.faults and cards(found) == [*alone, (ME, "sun", 10, ON_BREAK, 1)]
    assert days(found.month, ME, "sun") == [3, 17, 24] and days(found.month, YOU, "sun") == ([3, 17, 24] if sundays else [3, 10, 17, 24])


# ── (b) The monthly number ───────────────────────────────────────────────────

def test_one_class_too_many(checked):
    """A 13th class of 12: the last one of the month goes, the rest is as it was."""
    def one_more(m):
        last = next(r for r in m.classes if (r.class_id, r.date) == ("sat", jan(23)))
        return replace(m, classes=[*m.classes, replace(last, key=f"wk:sat:{jan(30)}", date=jan(30))])
    found = checked(three(), [person(1)], change=one_more)
    assert not found.faults and cards(found) == [(ME, "sat", 30, ABOVE, 1)]
    assert found.month.classes == found.made.classes and found.month.ticks == found.made.ticks and found.month.counts == found.made.counts


def test_more_was_held_than_the_number_of_today(checked):
    """Three were held, then the number went down to 2. What was held stays, and that is no fault."""
    found = checked([weekly("sat", SAT, place(ME))], [person(1, 2)], today=jan(20), frozen=[held("sat", d, ME) for d in (2, 9, 16)])
    assert found.month is found.made and number(found.month) == "3 of 2" and days(found.month, ME, "sat") == [2, 9, 16]


# ── (c) The past stays ───────────────────────────────────────────────────────

def _first(m, **other):
    """The month with something else in its first class (Saturday the 2nd, which was held)."""
    return replace(m, classes=[replace(m.classes[0], **other), *m.classes[1:]])


PAST = {
    "a held class is gone": (lambda m: replace(m, classes=m.classes[1:]), "a class that was held is not there, or is not the same"),
    "it has another coach": (lambda m: _first(m, coach="TRAINER2"), "a class that was held is not there, or is not the same"),
    "it has a student more": (lambda m: _first(m, students=(ME, YOU)), "a class that was held is not there, or is not the same"),
    "it is not called held any more": (lambda m: _first(m, frozen=False), "a new class in the past"),
    "a class to come is called held": (lambda m: replace(m, classes=[replace(r, frozen=True) for r in m.classes]), "a class is called held that was not"),
    "a new class in the past": (lambda m: replace(m, classes=[*m.classes, replace(held("tue", 5, ME), date=jan(1))]), "a new class in the past"),
}


@pytest.mark.parametrize("name", PAST)
def test_the_past_has_changed(checked, name):
    change, what = PAST[name]
    found = checked(three(), [person(1)], today=jan(4), frozen=[held("sat", 2, ME), held("sun", 3, ME, start=11, coach=None, kind="tournament")], change=change)
    assert found.month is None and ("c", what) in {(f.check, f.what) for f in found.faults}


# ── (d) Every ticked date ────────────────────────────────────────────────────

def _without(m, day=16, name="sat"):
    return replace(m, classes=[r for r in m.classes if (r.class_id, r.date) != (name, jan(day))])


def _says(m, state, day=16, name="sat", **more):
    """The month with another line about this date."""
    return replace(m, ticks=[replace(t, state=state, **more) if (t.class_id, t.date) == (name, jan(day)) else t for t in m.ticks])


def _more(m, **lists):
    return replace(m, **{name: [*getattr(m, name), *rows] for name, rows in lists.items()})


def _class(m, day, name="sat"):
    return next(r for r in m.classes if (r.class_id, r.date) == (name, jan(day)))


def _other(m, day=16, name="sat", **more):
    """The month with something else in one class."""
    return replace(m, classes=[replace(r, **more) if (r.class_id, r.date) == (name, jan(day)) else r for r in m.classes])


# The month they start from: Saturday the 9th was moved to the 30th, Tuesday the 26th is lost, 11 of 12
NOT_THERE = "the class of this line is not there"
NOTHING_NEW = "nothing of this class changed, so nothing was given already"
NOT_THE_WEEK = "the class is not the one of the week"
NOT_CHOSEN = "moved, but there is no reason or no choice for it"
WRONG = {
    "an empty month": (lambda m: replace(m, classes=[]), NOT_THERE),
    "an empty month without a line": (lambda m: replace(m, classes=[], ticks=[], counts={}), "nothing is said about a ticked date"),
    "one class is missing": (_without, NOT_THERE),
    "the moved class is missing": (lambda m: _without(m, 30), NOT_THERE),
    "a line is missing": (lambda m: replace(m, ticks=m.ticks[1:]), "nothing is said about a ticked date"),
    "a line twice": (lambda m: _more(m, ticks=m.ticks[:1]), "a ticked date has two lines"),
    "a line about the 5th Saturday": (lambda m: _more(m, ticks=[replace(line(m, "sat", 16), date=jan(30))]), "a line about a date that is not ticked"),
    "enough, but nothing changed": (lambda m: _says(_without(m), "enough"), NOTHING_NEW),
    "handed over, but to nobody": (lambda m: _says(m, "carried", 26, "tue"), NOTHING_NEW),
    "too many, but they are not": (lambda m: _says(_without(m), "over"), "a date fell away below the monthly number"),
    "a holiday that is none": (lambda m: _more(_says(_without(m), "lost", why="holiday"), problems=[Problem("lost", ME, "sat", jan(16), "holiday")]),
                               "the reason is not true"),
    "a leave that is none": (lambda m: _says(m, "lost", 26, "tue", why="coach_away"), "the reason is not true"),
    "a lost class without a card": (lambda m: replace(m, problems=[]), "lost, and nobody hears of it"),
    "a lost class without a reason": (lambda m: _says(m, "lost", 26, "tue", why=None), "lost without a reason"),
    "a break that is none": (lambda m: _says(_without(m), "not_due", why="break"), "not due, but the student is there"),
    "over, but it is to come": (lambda m: _says(_without(m), "past"), "this date is still to come"),
    "moved to a day without a class": (lambda m: _says(m, "moved", 9, new_date=jan(29)), NOT_THERE),
    "one class for two dates": (lambda m: _says(_without(m), "moved", new_date=jan(23)), "one class counts for two dates"),
    "a class nobody asked for": (lambda m: _more(m, classes=[replace(_class(m, 19, "tue"), key=f"wk:tue:{jan(29)}", date=jan(29))]), "a class nobody asked for"),
    "the same class twice": (lambda m: _more(m, classes=[_class(m, 16)]), "one class, or one student in it, twice"),
    "two classes with one key": (lambda m: _more(_without(m), classes=[replace(_class(m, 16), key=_class(m, 23).key)]), "one class, or one student in it, twice"),
    "a class of another month": (lambda m: _more(_without(m), classes=[replace(_class(m, 16), date="2027-02-20")]),
                                 "a class of another month, of no weekly class, or without a student"),
    "a class of no weekly class": (lambda m: _more(_without(m), classes=[replace(_class(m, 16), class_id="other")]),
                                   "a class of another month, of no weekly class, or without a student"),
    "a number that is not true": (lambda m: replace(m, counts={ME: Count(12, 12)}), "the number of classes is not the one of the month"),
    "a number of the month that is too small": (lambda m: replace(m, counts={ME: Count(11, 11)}), "the number of classes is not the one of the month"),
    "another coach": (lambda m: _other(m, coach="TRAINER2"), NOT_THE_WEEK),
    "no coach": (lambda m: _other(m, coach=None), NOT_THE_WEEK),
    "another time": (lambda m: _other(m, start=18 * 60), NOT_THE_WEEK),
    "another length": (lambda m: _other(m, minutes=90), NOT_THE_WEEK),
    "another batch type": (lambda m: _other(m, batch_type="S"), NOT_THE_WEEK),
    "another key": (lambda m: _other(m, key="wk:sat:other"), NOT_THE_WEEK),
    "it says it was moved, and nobody moved it": (lambda m: _other(m, stands_for=jan(9), key=f"wk:sat:{jan(9)}:r"), NOT_THE_WEEK),
    "moved by nobody": (lambda m: _says(_other(m, date=jan(22), key=f"wk:sat:{jan(22)}"), "moved", new_date=jan(22)), NOT_CHOSEN),
    "a choice is gone": (lambda m: replace(m, choices=[]), NOT_CHOSEN),
    "a choice that did nothing": (lambda m: _more(m, choices=[moved("sat", jan(16), jan(29))]), "a choice that did nothing, and nobody hears of it"),
    "left out without a card": (lambda m: _says(_without(m), "left_out", why=CLOSED), "left out, and nobody hears of it"),
    "a word nobody knows": (lambda m: _says(_without(m), "hidden"), "a word nobody knows"),
}


@pytest.mark.parametrize("name", WRONG)
def test_the_program_is_wrong(checked, name):
    change, what = WRONG[name]
    found = checked(three(), [person(1)], [holiday(jan(9)), holiday(jan(26))], change=change)
    assert days(found.made, ME, "sat") == [2, 16, 23, 30] and number(found.made) == "11 of 12", "the month they start from"
    assert found.month is None and what in {f.what for f in found.faults} and {f.check for f in found.faults} == {"d"}


def _faults(found):
    assert found.month is None and {f.check for f in found.faults} == {"d"}
    return {f.what for f in found.faults}


def test_enough_only_in_the_class_that_changed(checked):
    """Tuesday becomes Wednesday on the 10th. The Saturday stays as it is, so none of its dates can have been given already."""
    week = three(tue=[stopped("t", 9)], more=[weekly("wed", WED, place(ME, jan(10), how="replaced", after="t"))])
    good = checked(week, [person(1)])
    assert good.month is good.made and number(good.month) == "12 of 12"
    found = checked(week, [person(1)], change=lambda m: replace(_says(_without(m, 23), "enough", 23), counts={ME: Count(11, 12)}))
    assert NOTHING_NEW in _faults(found)


def test_the_week_is_above_the_number_and_nobody_hears_of_it(checked):
    found = checked([weekly("sat", SAT, place(ME))], [person(1, 3)], change=lambda m: replace(m, problems=[]))
    assert days(found.made, ME, "sat") == [2, 9, 16] and [p.kind for p in found.made.problems] == ["over"]
    assert _faults(found) == {"the week is above the monthly number, and nobody hears of it"}


def test_a_tournament_without_a_coach_and_without_a_card(checked):
    found = checked([pair()], [person(1, 4), person(2, 4)], sundays=True, change=lambda m: _other(m, 10, "sun", coach=None))
    assert "a tournament without a coach, and nobody hears of it" in _faults(found)


def test_too_few_players_but_the_tournament_is_there(checked):
    """You are told that the 10th does not take place, and ME plays alone. ME's seat is left out, and the month is refused."""
    def one_alone(m):
        m = _other(m, 10, "sun", students=(ME,))
        ticks = [replace(t, state="lost", why="too_few") if (t.student, t.date) == (YOU, jan(10)) else t for t in m.ticks]
        return replace(m, ticks=ticks, problems=[Problem("lost", YOU, "sun", jan(10), "too_few")], counts={**m.counts, YOU: Count(3, 4)})
    found = checked([pair()], [person(1, 4), person(2, 4)], sundays=True, change=one_alone)
    assert _faults(found) == {"the reason is not true"}


def test_a_decision_of_a_person_is_not_lost(checked):
    """An Admin put the class of the 9th on the 30th. In the answer it must still be the choice of a person."""
    decided = [moved("sat", jan(9), jan(30), made_by="person")]
    good = checked([weekly("sat", SAT, place(ME))], [person(1, 4)], [holiday(jan(9))], choices=decided)
    assert good.month is good.made and good.month.choices == decided and days(good.month, ME, "sat") == [2, 16, 23, 30]
    found = checked([weekly("sat", SAT, place(ME))], [person(1, 4)], [holiday(jan(9))], choices=decided,
                    change=lambda m: replace(m, choices=[replace(c, made_by="app") for c in m.choices]))
    assert _faults(found) == {"a choice is gone without a word"}


def test_the_coach_of_a_sunday_is_stored_with_one_date_only(checked):
    """The table allows a tournament_coach without new_date. The month is right, so nobody may refuse it."""
    decided = [Choice("tournament_coach", "sun", None, class_date=jan(17), coach="TRAINER2", made_by="person")]  # type: ignore[arg-type]
    found = checked([pair()], [person(1, 4), person(2, 4)], sundays=True, choices=decided)
    assert not found.faults and found.month is found.made and decided[0] in found.month.choices
    assert [r.coach for r in found.month.classes if r.date == jan(17)] == ["TRAINER2"]


# ── A substitute for one day (L3d) ───────────────────────────────────────────

@pytest.mark.parametrize("name, own", [("a", "b"), ("b", "a")])
def test_the_substitutes_own_class_comes_first(checked, name, own):
    """TRAINER2 teaches at that hour themself, in a class that is newer. It stays, whatever the two are called; the one they cover is left out."""
    week = [weekly(name, SAT, place(ME)), weekly(own, SAT, place(YOU), terms=[(SAT, 19, "TRAINER2", "2026-12-01", None)])]
    found = checked(week, [person(1, 4), person(2, 4)], [leave("TRAINER1", jan(9))], covers=[cover(name, 9)])
    assert days(found.month, YOU, own) == [2, 9, 16, 23] and days(found.month, ME, name) == [2, 16, 23]
    assert cards(found) == [(None, name, 9, TWO_AT_ONCE, 1)] and not found.month.choices


def test_the_substitute_goes_on_leave_after_the_month_was_made(checked):
    found = checked([weekly("s", SAT, place(ME))], [person(1, 4)], [leave("TRAINER1", jan(9))], covers=[cover("s", 9)],
                    then={"closures": [leave("TRAINER1", jan(9)), leave("TRAINER2", jan(9))]})
    assert cards(found) == [(None, "s", 9, ON_LEAVE, 1)] and number(found.month) == "3 of 4"


SUBSTITUTE = {
    "the usual coach stands there": (lambda m: _other(m, 9, coach="TRAINER1"), NOT_THE_WEEK),
    "nobody stands there": (lambda m: _other(m, 9, coach=None), NOT_THE_WEEK),
    "a third coach stands there": (lambda m: _other(m, 9, coach="TRAINER3"), NOT_THE_WEEK),
    "the class is lost all the same": (lambda m: _more(_says(_without(m, 9), "lost", 9, why="coach_away"), problems=[Problem("lost", ME, "sat", jan(9), "coach_away")]),
                                       "the reason is not true"),
    "nobody hears that one had no class": (lambda m: replace(m, unused=[]), "a substitute without a class, and nobody hears of it"),
    "it is said, but they have one": (lambda m: _more(m, unused=[cover("sat", 9)]), "a substitute without a class, and nobody hears of it"),
}


@pytest.mark.parametrize("name", SUBSTITUTE)
def test_the_program_forgets_a_substitute(checked, name):
    """TRAINER2 takes Saturday the 9th for a leave. For Tuesday the 26th there is one too, but it is a holiday."""
    change, what = SUBSTITUTE[name]
    found = checked(three(), [person(1)], [leave("TRAINER1", jan(9)), holiday(jan(26))], covers=[cover("sat", 9), cover("tue", 26)], change=change)
    assert days(found.made, ME, "sat") == [2, 9, 16, 23] and found.made.unused == [cover("tue", 26)], "the month they start from"
    assert what in _faults(found)


# ── An academy with every monthly number from 1 to 28 ────────────────────────

def everybody(tournaments):
    """28 students; the number of each is their place in the list. Whole weeks first, the rest in some weeks of one more weekday. Seven
    students in each class, a coach for each group, so nobody is in anybody's way."""
    order = [SUN, TUE, THU, SAT, MON, WED, FRI] if tournaments else [TUE, THU, SAT, MON, WED, FRI, SUN]
    seats = defaultdict(list)
    for n in range(1, 29):
        full, rest = divmod(n, 4)
        for k, weekday in enumerate(order[:full + (1 if rest else 0)]):
            seats[(weekday, (n - 1) // 7)].append(place(f"MU{n:04d}", weeks=15 if k < full else PART[rest]))
    week = []
    for (weekday, group), some in sorted(seats.items()):
        name = f"{DAYS[weekday]} {group}"
        week.append(tournament(*some, name=name, start=10 + group) if tournaments and weekday == SUN else
                    weekly(name, weekday, *some, start=(9 if weekday == SUN else 17) + group, coach=f"TRAINER{group + 1}"))
    return week, [person(n, n) for n in range(1, 29)], sunday_staff("TRAINER1", "TRAINER2", "TRAINER3", "TRAINER4")


def _numbers(out):
    return {int(s[2:]): number(out, s) for s in out.counts}


@pytest.mark.parametrize("month", ["2027-01", "2027-02"])
@pytest.mark.parametrize("tournaments", [True, False])
def test_every_number_from_1_to_28(checked, tournaments, month):
    """28 classes need all seven days: the Sunday tournament, or regular classes on Sunday when the academy has no tournaments."""
    week, people, staff = everybody(tournaments)
    doc = document(quota=12, tournaments=tournaments)
    doc["scheduling"]["regular_classes_on_sunday"] = None if tournaments else True
    found = checked(week, people, month=month, doc=doc, coaches=staff, sundays=True)
    assert found.month is found.made and not found.month.problems
    assert _numbers(found.month) == {n: f"{n} of {n}" for n in range(1, 29)}


def test_without_any_class_on_sunday_24_is_the_most(checked):
    """No tournaments and no regular classes on Sunday: 25 to 28 cannot be reached, and every missing date is named."""
    week, people, staff = everybody(False)
    doc = document(quota=12, tournaments=False)
    doc["scheduling"]["regular_classes_on_sunday"] = False
    found = checked(week, people, doc=doc, coaches=staff, sundays=True)
    assert found.month is found.made and _numbers(found.month) == {n: f"{min(n, 24)} of {n}" for n in range(1, 29)}
    assert sorted((p.student, p.kind, p.why) for p in found.month.problems) == [(f"MU{n:04d}", "lost", "closed_day") for n in range(25, 29) for _ in range(n - 24)]


@pytest.mark.parametrize("tournaments", [True, False])
def test_every_number_with_holidays_and_a_leave(checked, tournaments):
    """A lost class is on another date, or it has a card: together they are always the number. Made again from its choices it is the same month."""
    week, people, staff = everybody(tournaments)
    doc = document(quota=12, tournaments=tournaments)
    doc["scheduling"]["regular_classes_on_sunday"] = None if tournaments else True
    found = checked(week, people, [holiday(jan(9)), holiday(jan(10)), holiday(jan(26)), leave("TRAINER2", jan(14))], doc=doc, coaches=staff, sundays=True)
    assert found.month is found.made and found.month.choices
    for n in range(1, 29):
        sid = f"MU{n:04d}"
        lost = sum(1 for p in found.month.problems if p.student == sid and p.kind == "lost")
        assert (found.month.counts[sid].given + lost, found.month.counts[sid].of) == (n, n), sid


def test_every_number_from_all_sides(plan):  # noqa: F811
    """The same academy in the harder test of the maker: its own checker, another order, and made again from every later day."""
    week, people, staff = everybody(True)
    plan(week, people, [holiday(jan(9)), holiday(jan(10)), leave("TRAINER2", jan(14))], coaches=staff, sundays=True)

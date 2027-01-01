"""
Absolute Weekly Schedule, the saved month and the trial month side by side (app/engine_v2/weekly_compare.py; the decisions:
docs/features/17_absolute_weekly_schedule.md, section 16, "Decided for L3e"). Made-up people only. That the trial run's task calls it, and with
what, is tested in test_weekly_trial.py.
"""
import copy
from collections import Counter
from datetime import date
from types import SimpleNamespace

import pytest

from app import config as config_mod
from app.engine.time_utils import format_minutes_to_slot_time, parse_slot_range
from app.engine_v2 import weekly_compare as C
from app.engine_v2.weekly_checks import TWICE
from app.engine_v2.weekly_maker import WEEKDAYS
from app.models.coach import CoachModel
from tests.test_weekly_maker import SAT, TUE, holiday, jan, person, sunday_staff
from tests.test_weekly_search import use  # noqa: F401
from tests.test_weekly_trial import ANNA, ME, MONTH, ON_A_BREAK, PEOPLE, YOU, added, game, normal, one, proposal, tried  # noqa: F401

NOTHING = {k: 0 for k in C.PAIRS}


def as_saved(rows):
    """The same classes as another program would have saved them: other ids, the time as a range, the coach's name in small letters."""
    out = []
    for n, r in enumerate(rows):
        start = parse_slot_range(r["time_slot"])[0] or 0
        out.append({**copy.deepcopy(r), "class_id": f"CLS_{n}", "time_slot": f"{r['time_slot']} - {format_minutes_to_slot_time(start + 60)}",
                    "coach_name": f" {r['coach_name'].title()} "})
    return out


def old_row(number, day, start, coach, *students, **more):
    return {"class_id": f"CLS_{number}", "date": jan(day), "day": WEEKDAYS[date.fromisoformat(jan(day)).weekday()], "time_slot": start, "coach_name": coach,
            "student_ids": list(students), "student_level": "Level 5", "batch_name": "Level 5", "batch_type": "G", **more}


@pytest.fixture
def saved(tried):  # noqa: F811
    """saved() -> the normal plan as a saved month."""
    return lambda **rest: as_saved(tried(**rest).classes)


@pytest.fixture
def beside(tried, saved):  # noqa: F811
    """beside(old, plan) -> the comparison. old: the classes of the saved month (usual: those of the normal plan)."""
    def go(old=None, plan=None, people=None, holidays=(), turned=False, **rest):
        people, plan = PEOPLE if people is None else people, plan or normal()
        old = saved(people=people) if old is None else old
        out = tried(plan, people, **rest)
        month = {"scheduled_classes": old, "student_schedules": [{"student_id": s, "holiday_cancelled": n} for s, n in holidays]}
        new, records = list(out.classes), {p["student_id"]: p for p in people}
        if turned:
            month["scheduled_classes"], new, records = old[::-1], new[::-1], dict(reversed(records.items()))
        before = copy.deepcopy((month, new, records))
        found = C.side_by_side(MONTH, month, new, out.checked.month, {p["student"] for c in plan["classes"] for p in c["students"]}, records,
                               [CoachModel(**c) for c in sunday_staff()], config_mod.CURRENT_CONFIG, out.day)
        assert (month, new, records) == before, "the comparison has changed what it was given"
        return SimpleNamespace(**found, of={s["student"]: s for s in found["students"]}, raw=found)
    return go


# ── 1. Two seats ─────────────────────────────────────────────────────────────

def seat(hour, coach="A", sunday=False):
    return C.Seat(hour * 60, coach, sunday)


PAIRED = {
    "the same": ([seat(18)], [seat(18)], {"same": 1}),
    "another coach": ([seat(18)], [seat(18, "B")], {"coach": 1}),
    "another time": ([seat(18)], [seat(19)], {"time": 1}),
    "another time and coach": ([seat(18)], [seat(19, "B")], {"both": 1}),
    "nobody is no coach they have in common": ([seat(18, None)], [seat(19, None)], {"both": 1}),
    "nobody on both sides at the same time": ([seat(18, None)], [seat(18, None)], {"same": 1}),
    "the coach of a Sunday is chosen for each date": ([seat(11, "A", True)], [seat(11, "B", True)], {"sunday_coach": 1}),
    "a tournament that became a class": ([seat(11, "A", True)], [seat(11, "B")], {"coach": 1}),
    "only before": ([seat(18)], [], {"only_old": 1}),
    "only now": ([], [seat(18)], {"only_new": 1}),
    "two on one day, the equal one first": ([seat(18), seat(19, "B")], [seat(17), seat(19, "B")], {"same": 1, "time": 1}),
    "two before and the later one now": ([seat(18), seat(19)], [seat(19)], {"same": 1, "only_old": 1}),
    "the closest pair, not the first one": ([seat(17), seat(18)], [seat(18, "B"), seat(20)], {"coach": 1, "time": 1}),
}


@pytest.mark.parametrize("name", PAIRED)
def test_two_seats_of_one_date(name):
    old, new, found = PAIRED[name]
    assert +C.pair(old, new) == Counter(found) and +C.pair(old[::-1], new[::-1]) == Counter(found)


# ── 2. The two months ────────────────────────────────────────────────────────

def test_the_same_month_written_in_two_ways_is_no_difference(beside):
    out = beside()
    assert out.pairs == {**NOTHING, "same": 16}
    side = {"classes": 12, "seats": 16, "complete": 2, "short": 0}
    assert out.totals == {"number": 16, "old": side, "new": side}
    assert [(s["student"], s["number"], s["old"], s["new"], s["loses"], s["in_week"], s["why"]) for s in out.students] == [
        (ME, 12, 12, 12, 0, True, {}), (YOU, 4, 4, 4, 0, True, {})]
    assert all(s["times"]["old"] == s["times"]["new"] for s in out.students)
    assert out.of[ME]["times"]["new"] == [
        {"weekday": 1, "start": "19:00", "coach": "TRAINER1", "sunday": False, "dates": 4},
        {"weekday": 5, "start": "19:00", "coach": "TRAINER1", "sunday": False, "dates": 4},
        {"weekday": 6, "start": "11:00", "coach": None, "sunday": True, "dates": 4}]
    assert out.not_compared == {**{k: {"old": 0, "new": 0} for k in ("compensation", "extra", "left")}, "left_students": 0, "holiday": 0}
    assert out.old_rules == [], "as for the new month (test_the_normal_month)"


def test_the_order_of_everything_changes_nothing(beside, saved):
    old = saved() + [old_row("X", 6, "05:00 PM", "TRAINER2", ME, YOU), old_row("X", 6, "05:00 PM", "TRAINER2", YOU)]
    assert beside(old).raw == beside(old, turned=True).raw


def test_who_has_no_time_in_the_proposal_loses_the_most(beside, saved):
    """YOU had four Sundays and are not in the week any more; ANNA is new in it."""
    plan = proposal(one("c1", TUE, ME), one("c2", SAT, ME), game("c3", ME, ANNA))
    out = beside(plan=plan, people=[*PEOPLE, person(3, 4)], old=saved())
    assert [(s["student"], s["number"], s["old"], s["new"], s["loses"], s["in_week"]) for s in out.students] == [
        (YOU, 4, 4, 0, 4, False), (ME, 12, 12, 12, 0, True), (ANNA, 4, 0, 4, 0, True)]
    assert out.of[YOU]["pairs"] == {"only_old": 4} and out.of[ANNA]["pairs"] == {"only_new": 4}
    assert out.of[YOU]["times"]["new"] == [] and out.totals["number"] == 20
    assert [(out.totals[s]["complete"], out.totals[s]["short"]) for s in ("old", "new")] == [(2, 1), (2, 1)]


def test_above_the_monthly_number_is_nothing_to_lose(beside, saved):
    """13 before, 12 now, 12 a month."""
    out = beside(old=saved() + [old_row("X", 6, "05:00 PM", "TRAINER2", ME)])
    assert (out.of[ME]["old"], out.of[ME]["new"], out.of[ME]["loses"]) == (13, 12, 0) and out.pairs == {**NOTHING, "same": 16, "only_old": 1}


def test_why_a_date_is_gone(beside, saved):
    """Tuesday the 12th is a holiday and January has only four Tuesdays."""
    out = beside(old=saved(), closures=[holiday(jan(12))])
    assert (out.of[ME]["new"], out.of[ME]["loses"], out.of[ME]["why"]) == (11, 1, {"holiday": 1}) and out.students[0]["student"] == ME
    assert out.of[YOU]["why"] == {}


def test_what_the_checks_left_out_has_its_rule(beside):
    """As in test_what_was_left_out_is_counted_by_its_rule: one class of TRAINER1 on every Tuesday, and ME a second time on every Saturday."""
    plan = normal()
    plan["classes"] += [one("c4", TUE, ANNA), one("c5", SAT, ME, coach="TRAINER2")]
    out = beside(old=[], plan=plan, people=[person(1, 16), person(2, 4), person(3, 4)])
    assert sum((Counter(s["why"]) for s in out.students), Counter()) == {"COACH_NO_OVERLAP": 4, TWICE: 4}


def test_who_is_away_the_whole_month_loses_nothing(beside, saved):
    """ANNA's break is open. Without a class on either side they are not in the list; a class that is still there is shown."""
    people = [*PEOPLE, person(3, 4, **ON_A_BREAK)]
    assert ANNA not in beside(old=saved(), people=people).of
    out = beside(old=saved() + [old_row("X", 6, "05:00 PM", "TRAINER2", ANNA)], people=people)
    assert (out.of[ANNA]["number"], out.of[ANNA]["old"], out.of[ANNA]["new"], out.of[ANNA]["loses"]) == (0, 1, 0, 0)
    assert (out.totals["old"]["complete"], out.totals["old"]["short"]) == (2, 0)


def test_who_starts_next_month_is_not_short_this_month(beside, saved):
    """ANNA's first day is the 1st of February. One Tuesday a week for 12 a month: the maker alone would say that 8 are missing."""
    plan = normal()
    plan["classes"] += [one("c4", TUE, ANNA, coach="TRAINER2")]
    out = beside(plan=plan, old=saved(), people=[*PEOPLE, person(3, 12, start_date="2027-02-01")])
    assert ANNA not in out.of and (out.totals["number"], out.totals["new"]["short"]) == (16, 0)


def test_who_starts_in_the_middle_is_measured_as_the_saved_month_is(beside):
    """ME starts on Monday the 18th: two full weeks, so 6 of the 12. The fixed week has only four dates left for them (19, 23, 24, 26)."""
    old = [old_row(n, d, "05:00 PM", "TRAINER2", ME) for n, d in enumerate((19, 20, 23, 26, 27, 30))]
    out = beside(old=old, people=[person(1, 12, start_date="2027-01-18"), PEOPLE[1]])
    assert (out.of[ME]["number"], out.of[ME]["old"], out.of[ME]["new"], out.of[ME]["loses"]) == (6, 6, 4, 2)


# ── 3. What is not compared ──────────────────────────────────────────────────

def test_what_is_not_compared_is_counted(beside, saved):
    """On the 5th ANNA makes a class up in an ordinary one, and somebody nobody knows is in it too. An extra tournament uses no class."""
    people = [*PEOPLE, person(3, 4), person(4, 4, status="LEFT", left_date=jan(20))]
    gone = people[-1]["student_id"]
    old = saved()
    tue = next(r for r in old if r["date"] == jan(5))
    tue["student_ids"] += [ANNA, "MU0099"]
    tue["compensation_for"] = {ANNA: {"case_id": "x"}}
    old += [old_row("X", 6, "05:00 PM", "TRAINER2", ME, tournament={"kind": "manual", "extra": True}), old_row("Y", 7, "05:00 PM", "TRAINER2", gone)]
    out = beside(old, people=people, holidays=[(ME, 1), (YOU, 2)], more=[added("Z", 6, "06:00 PM", "TRAINER2", YOU)])
    assert out.not_compared == {"compensation": {"old": 1, "new": 1}, "extra": {"old": 1, "new": 0}, "left": {"old": 2, "new": 0},
                                "left_students": 2, "holiday": 3}
    assert (out.of[ANNA]["old"], out.of[ANNA]["new"]) == (0, 0) and gone not in out.of and "MU0099" not in out.of
    assert out.pairs == {**NOTHING, "same": 16} and out.totals["old"]["classes"] == out.totals["new"]["classes"] == 12


# ── 4. The rule book about the saved month ───────────────────────────────────

def test_the_saved_month_is_asked_about_too(beside, saved):
    """Two classes of one coach at the same time, saved with the same id: each one is in the way of the other."""
    old = saved() + [old_row("X", 6, "05:00 PM", "TRAINER1", ME), old_row("X", 6, "05:00 PM", "TRAINER1", YOU)]
    found = [{k: v for k, v in r.items() if k not in ("name", "kind")} for r in beside(old).old_rules if r["rule"] == "COACH_NO_OVERLAP"]
    assert found == [{"rule": "COACH_NO_OVERLAP", "classes": 2, "times": 1}]


def test_a_class_that_is_not_compared_is_not_judged(beside, saved):
    """A class with only a make-up seat is in the way, but nobody asks about it (the trial month: test_an_added_class_is_in_the_way_…)."""
    old = saved() + [old_row("X", 5, "07:00 PM", "TRAINER1", YOU, compensation_for={YOU: {"case_id": "x"}})]
    found = [r["classes"] for r in beside(old).old_rules if r["rule"] == "COACH_NO_OVERLAP"]
    assert found == [1]

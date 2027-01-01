"""
Absolute Weekly Schedule, a proposal of the search as one month, as a trial run (app/engine_v2/weekly_trial.py; the decisions:
docs/features/17_absolute_weekly_schedule.md, section 16, "Decided for L3d"). Made-up people only. The dates are typed by hand from the
calendar at the top of test_weekly_maker.py.

The maker and its checks have their own tests. Here: what goes into them, what is put on the month afterwards, and what the report says.
"""
import copy
import json
from collections import Counter
from datetime import date
from types import SimpleNamespace

import pytest

from app.engine_v2 import weekly_trial as W
from app.engine_v2.rules import BY_ID
from app.engine_v2.weekly_checks import CLOSED, TWICE, Checked, Fault
from app.engine_v2.weekly_maker import LOST, Dated, Month, Problem, Tick
from app.models.coach import CoachModel
from tests.test_absolute_v3_rules import fresh_db  # noqa: F401
from tests.test_parallel_classes import api, install, pupils  # noqa: F401
from tests.test_weekly_maker import FRI, MON, SAT, SUN, TUE, WED, holiday, jan, leave, person, sunday_staff
from tests.test_weekly_search import DAYS, document, teacher, use  # noqa: F401

ME, YOU, ANNA = (f"MU{n:04d}" for n in (1, 2, 3))
PERSONS = ("MU0", "Pupil", "TRAINER")                 # what every made-up student ID, student and coach is called
MONTH = "2027-01"
DECEMBER = date(2026, 12, 20)


def one(key, weekday, *students, start="19:00", coach="TRAINER1", code="G", weeks=15, **more):
    """A weekly class as the search gives it (weekly_search._plan)."""
    return {"key": key, "kind": "regular", "batch_type": code, "weekday": weekday, "start": start, "minutes": 60, "coach": coach,
            "level_from": "Level 5", "level_to": "Level 5", "batch_id": None, "students": [{"student": s, "weeks": weeks} for s in students], **more}


def game(key, *students, start="11:00", coach=None, **more):
    return one(key, SUN, *students, start=start, coach=coach, code=None, **{"kind": "tournament", **more})


def proposal(*classes):
    return {"version": 1, "classes": list(classes), "short": []}


def normal():
    """ME: Tuesday and Saturday 7 PM and the Sunday tournament, 12 a month. YOU: only the Sunday, 4 a month."""
    return proposal(one("c1", TUE, ME), one("c2", SAT, ME), game("c3", ME, YOU))


PEOPLE = [person(1), person(2, 4)]
ON_A_BREAK = {"breaks": [{"break_id": "b1", "start_date": "2026-12-01", "end_date": "2027-02-28", "status": "active"}]}       # all of January


def saved(number, action, about=None, before=None, after=None, **more):
    """A one-time change as the database gives it (get_exception_records_db): the class it is about stands only in `before`."""
    return {"id": number, "month": MONTH, "action_type": action, "before": {**({"class_id": about} if about else {}), **(before or {})},
            "after": after or {}, "affected_student_ids": [], "subtype": "manual", "reason": "Test", "status": "active", **more}


def handed(number, key, day, to, start="07:00 PM", by="TRAINER1", new_day=None, new_start=None):
    """`_build_move` (routers/clevermate.py): the class of this day to another coach, and perhaps to another day or start."""
    before = {"date": jan(day), "time_slot": start, "coach_name": by, "student_ids": [ME]}
    return saved(number, "move", key, before, {**before, "date": jan(new_day or day), "time_slot": new_start or start, "coach_name": to})


@pytest.fixture
def tried(use):  # noqa: F811
    """tried(plan) -> the trial run. put_on: what the finished month is given to; the first thing it gets is kept in `.given`."""
    def go(plan="normal", people=None, closures=(), coaches=None, today=DECEMBER, month=MONTH, changes=(), more=None, unmatched=(), doc=None, **rest):
        doc = doc or document(quota=12, tournaments=True)
        doc["closures"] = list(closures)
        coaches = coaches or sunday_staff()
        cfg = use(doc, coaches)
        given = []

        def put_on(base, without):
            given.append((copy.deepcopy(base), set(without)))
            return {"scheduled_classes": base["classes_data"] + list(more or []), "unmatched_change_ids": list(unmatched)}
        plan, people = normal() if plan == "normal" else plan, PEOPLE if people is None else people
        before = copy.deepcopy((plan, people, list(changes)))
        out = W.try_month(month, plan, people, [CoachModel(**c) for c in coaches], cfg, today, changes, put_on, **rest)
        assert (plan, people, list(changes)) == before, "the trial run has changed what it was given"
        assert not any(word in json.dumps(out.report) for word in PERSONS), "a person stands in the report"
        return SimpleNamespace(**vars(out), given=given)
    return go


def same(a, b):
    return {k: v for k, v in a.items() if k != "seconds"} == {k: v for k, v in b.items() if k != "seconds"}


# ── 1. The proposal as a week ────────────────────────────────────────────────

def test_the_proposal_becomes_a_week_that_runs_for_long(use):  # noqa: F811
    cfg = use(document(tournaments=True), sunday_staff())
    tue, sun = W.week_of(proposal(one("c1", TUE, ME, YOU, weeks=5), game("c2", ME)), MONTH, cfg)
    assert (tue.id, tue.kind, tue.batch_type, sun.kind, sun.batch_type) == ("c1", "regular", "G", "tournament", None)
    term = tue.terms[0]
    assert (term.weekday, term.start, term.minutes, term.coach, term.first, term.last) == (1, 1140, 60, "TRAINER1", "2025-12-31", None)
    assert [(p.student, p.weeks, p.first, p.last) for p in tue.places] == [(ME, 5, "2025-12-31", None), (YOU, 5, "2025-12-31", None)]
    assert len({p.id for c in (tue, sun) for p in c.places}) == 3 and sun.terms[0].coach is None


UNREADABLE = {
    "nothing": None,
    "no form": {"classes": [one("c1", TUE, ME)]},
    "another form": {"version": 2, "classes": [one("c1", TUE, ME)]},
    "no classes": proposal(),
    "no list": {"version": 1, "classes": "c1"},
    "a class without a day": proposal({k: v for k, v in one("c1", TUE, ME).items() if k != "weekday"}),
    "a class that is none": proposal("c1"),
    "a day that does not exist": proposal(one("c1", 7, ME)),
    "no time": proposal(one("c1", TUE, ME, start="late")),
    "a time that does not exist": proposal(one("c1", TUE, ME, start="25:00")),
    "no length": proposal(one("c1", TUE, ME, minutes=0)),
    "unknown kind": proposal(one("c1", TUE, ME, kind="party")),
    "unknown type": proposal(one("c1", TUE, ME, code="X")),
    "no type": proposal(one("c1", TUE, ME, code=None)),
    "a type that is a list": proposal(one("c1", TUE, ME, code=["G"])),
    "a number without an end": proposal(one("c1", TUE, ME, minutes=float("inf"))),
    "no coach": proposal(one("c1", TUE, ME, coach=None)),
    "nobody as coach": proposal(one("c1", TUE, ME, coach="UNASSIGNED")),
    "nobody in it": proposal(one("c1", TUE)),
    "somebody twice": proposal(one("c1", TUE, ME, ME)),
    "no week": proposal(one("c1", TUE, ME, weeks=0)),
    "a fifth week": proposal(one("c1", TUE, ME, weeks=16)),
    "two with one key": proposal(one("c1", TUE, ME), one("c1", SAT, ME)),
    "a tournament on a Tuesday": proposal({**game("c1", ME, YOU), "weekday": TUE}),
}


@pytest.mark.parametrize("name", UNREADABLE)
def test_a_proposal_that_cannot_be_read_is_an_error(tried, name):
    """Never a month without classes that looks fine. The text names nobody."""
    with pytest.raises(ValueError) as said:
        tried(UNREADABLE[name])
    assert "proposal" in str(said.value) and "MU0" not in str(said.value) and "TRAINER" not in str(said.value)


# ── 2. The month and what the report says ────────────────────────────────────

def test_the_normal_month(tried):
    out = tried()
    r = out.report
    assert (r["month"], r["refused"], r["faults"]) == (MONTH, False, 0)
    assert r["students"] == {"in_week": 2, "complete": 2, "short": 0, "no_dates": 0, "unknown": 0} and r["dates"] == {"given": 16, "of": 16}
    assert r["classes"] == {"written": 12, "moved": 0, "sundays": 4, "students_moved": 0}
    assert (r["left_out"], r["problems"], r["rules"], r["last"], r["warnings"]) == ({}, [], [], None, [])
    assert r["changes"] == {"on_top": 0, "substitutes": 0, "without_class": 0, "aside": {}}
    assert len(out.classes) == 12 and len(out.seats) == 16 and out.checked.month is not None
    assert r["plan"] == out.plan == W.digest(normal()), "without a name the proposal is called by what it says"


def test_this_month_is_tried_as_if_it_were_still_ahead(tried):
    """On the 20th nothing of this plan was held: the days before would all count as missing."""
    assert same(tried(today=date(2027, 1, 20)).report, tried().report)


def test_a_holiday_moves_or_loses_a_class(tried):
    moved = tried(closures=[holiday(jan(9))]).report                    # Saturday the 9th: there is a 30th
    assert moved["classes"]["moved"] == 1 and moved["students"]["complete"] == 2 and moved["problems"] == []
    lost = tried(closures=[holiday(jan(12))]).report                    # Tuesday the 12th: January has only four Tuesdays
    assert lost["classes"] == {"written": 11, "moved": 0, "sundays": 4, "students_moved": 0}
    assert lost["problems"] == [{"kind": "lost", "why": "holiday", "count": 1}] and lost["dates"] == {"given": 15, "of": 16}
    assert (lost["students"]["complete"], lost["students"]["short"]) == (1, 1)


def test_who_is_away_for_the_whole_month_is_not_short(tried):
    """ANNA's break is open, and the engine does not know the last one: for the maker they have left."""
    people = [*PEOPLE, person(3, 4, **ON_A_BREAK)]
    plan = normal()
    plan["classes"] += [one("c4", WED, ANNA), one("c5", FRI, "MU0099")]
    assert tried(plan, people).report["students"] == {"in_week": 4, "complete": 2, "short": 0, "no_dates": 2, "unknown": 1}


def test_what_was_left_out_is_counted_by_its_rule(tried):
    """One coach in two classes at once on every Tuesday; ME in two classes at the same time on every Saturday."""
    plan = normal()
    plan["classes"] += [one("c4", TUE, ANNA), one("c5", SAT, ME, coach="TRAINER2")]
    r = tried(plan, [person(1, 16), person(2, 4), person(3, 4)]).report
    assert r["left_out"] == {"COACH_NO_OVERLAP": {"classes": 4, "seats": 0}, TWICE: {"classes": 0, "seats": 4}}
    assert not [p for p in r["problems"] if p["kind"] == "rule"] and not [x for x in r["rules"] if x["rule"] in (TWICE, "COACH_NO_OVERLAP")], "not counted twice"


def test_a_sunday_nobody_can_run_has_no_name_in_the_report(tried):
    """No coach works on a Sunday. Its card names the reason for each coach: only the number goes out. No rule asks about a coach who is not there."""
    out = tried(coaches=[teacher("TRAINER1"), teacher("TRAINER2")])
    assert "TRAINER" in str([p.why for p in out.checked.month.problems]), "the card itself does name them"
    assert out.report["problems"] == [{"kind": "no_coach", "why": None, "count": 4}] and out.report["rules"] == []
    assert {c["coach_name"] for c in out.classes if c.get("tournament")} == {"UNASSIGNED"}


def test_a_month_that_is_refused_is_an_answer(tried, monkeypatch):
    monkeypatch.setattr(W, "make_checked_month", lambda *a, **k: Checked(None, [Fault("d", "one"), Fault("c", "two")]))
    out = tried()
    assert {k: v for k, v in out.report.items() if k != "seconds"} == {"month": MONTH, "plan": out.plan, "refused": True, "faults": 2}
    assert out.given == [] and out.classes == [] and out.seats == frozenset()


def test_only_known_reasons_go_out():
    assert set(LOST) < W.REASONS


# ── 3. The one-time changes ──────────────────────────────────────────────────

TUE5, TUE12 = f"wk:c1:{jan(5)}", f"wk:c1:{jan(12)}"
MADE_UP = {"compensation_for": {ME: {"case_id": "x"}}}
SORTED = {
    # name: (changes, substitutes, the ones put on top, set aside)
    "another coach for one day": ([handed("E1", TUE5, 5, "TRAINER2")], [(TUE5, "TRAINER2")], [], {}),
    "the later coach counts": ([handed("E1", TUE5, 5, "TRAINER2"), handed("E2", TUE5, 5, "TRAINER3", by="TRAINER2")], [(TUE5, "TRAINER3")], [], {}),
    "given back to the usual coach": ([handed("E1", TUE5, 5, "TRAINER2"), handed("E2", TUE5, 5, "TRAINER1", by="TRAINER2")], [], [], {}),
    "saved by the class editor": ([{**handed("E1", TUE5, 5, "TRAINER2"), "action_type": "reschedule"}], [(TUE5, "TRAINER2")], [], {}),
    "a batch given to another coach": ([{**handed("E1", TUE5, 5, "TRAINER2"), "action_type": "edit"}], [(TUE5, "TRAINER2")], [], {}),
    "another coach and another student": (
        [{**handed("E1", TUE5, 5, "TRAINER2"), "action_type": "edit", "after": {**handed("E1", TUE5, 5, "TRAINER2")["after"], "student_ids": [ME, YOU]}}], [], ["E1"], {}),
    "another coach and another type": (
        [{**handed("E1", TUE5, 5, "TRAINER2"), "action_type": "edit", "after": {**handed("E1", TUE5, 5, "TRAINER2")["after"], "batch_type": "L"}}], [], ["E1"], {}),
    "a class that was moved": ([handed("E1", f"wk:c2:{jan(9)}:r", 30, "TRAINER2")], [(f"wk:c2:{jan(9)}:r", "TRAINER2")], [], {}),
    "another time": ([handed("E1", TUE5, 5, "TRAINER1", new_start="06:00 PM")], [], ["E1"], {}),
    "another day and coach": ([handed("E1", TUE5, 5, "TRAINER2", new_day=6)], [], ["E1"], {}),
    "another time first, then another coach": (
        [handed("E1", TUE5, 5, "TRAINER1", new_start="06:00 PM"), handed("E2", TUE5, 5, "TRAINER2", start="06:00 PM")], [], ["E1", "E2"], {}),
    "another coach first, then another time": (
        [handed("E1", TUE5, 5, "TRAINER2"), handed("E2", TUE5, 5, "TRAINER2", by="TRAINER2", new_start="06:00 PM")], [(TUE5, "TRAINER2")], ["E2"], {}),
    "the coach of a Sunday": ([handed("E1", f"wk:c3:{jan(3)}", 3, "TRAINER2", start="11:00 AM")], [], ["E1"], {}),
    "a student of the week taken out": ([saved("E1", "remove_student", TUE5)], [], ["E1"], {}),
    "a compensation class": ([saved("E1", "add", after=MADE_UP)], [], ["E1"], {}),
    "an extra tournament": ([saved("E1", "add", after={"tournament": {"kind": "manual"}})], [], ["E1"], {}),
    "an added class that may be one of the old plan": ([saved("E1", "add", after={"student_ids": [ME]})], [], [], {"add": 1}),
    "a compensation class that was changed and then cancelled": (
        [saved("E1", "add", after=MADE_UP), saved("E2", "move", "CLS_E1"), saved("E3", "delete", "CLS_E1"), saved("E4", "delete", "CLS_E1")],
        [], ["E1", "E2", "E3"], {"delete": 1}),
    "the classes of the old plan": (
        [saved("E1", "delete", "CLS_9"), saved("E2", "remove_student", "CLS_9"), saved("E3", "delete", "TRN_2027-01-03_L5_660"), saved("E4", "edit")],
        [], [], {"delete": 2, "remove_student": 1, "edit": 1}),
}


@pytest.mark.parametrize("name", SORTED)
def test_which_change_goes_where(use, name):  # noqa: F811
    changes, substitutes, on_top, aside = SORTED[name]
    week = W.week_of(normal(), MONTH, use(document(tournaments=True), sunday_staff()))
    out = W.sort_changes(changes, week)
    assert [(s.key, s.coach) for s in out.substitutes] == substitutes and list(out.on_top) == on_top and dict(out.aside) == aside
    assert out.without == {c["id"] for c in changes} - set(on_top), "every change is either put on top or left out there"


def test_a_substitute_saves_the_class_of_a_coach_on_leave(tried):
    """Tuesday the 12th, TRAINER1 is away. Without a substitute it is lost: January has no fifth Tuesday."""
    away_that_day = [leave("TRAINER1", jan(12))]
    assert tried(closures=away_that_day).report["problems"] == [{"kind": "lost", "why": "coach_away", "count": 1}]
    out = tried(closures=away_that_day, changes=[handed("E1", TUE12, 12, "TRAINER2")])
    assert out.report["problems"] == [] and out.report["students"]["complete"] == 2
    assert out.report["changes"] == {"on_top": 0, "substitutes": 1, "without_class": 0, "aside": {}}
    assert [c["coach_name"] for c in out.classes if c["class_id"] == TUE12] == ["TRAINER2"]
    assert out.given[0][1] == {"E1"}, "the maker has done it: it is not put on the month a second time"


def test_changes_without_their_class_are_counted(tried):
    """The 12th is a holiday: there is no class for the substitute, and none a student could be taken out of. E3 was not found either."""
    changes = [handed("E1", TUE12, 12, "TRAINER2"), saved("E2", "remove_student", TUE12), saved("E3", "add_student", TUE5), saved("E4", "remove_student", TUE5)]
    out = tried(closures=[holiday(jan(12))], changes=changes, unmatched=["E2", "E3"])
    assert out.report["changes"] == {"on_top": 1, "substitutes": 0, "without_class": 3, "aside": {}}


def test_the_month_is_given_on_as_a_saved_one(tried):
    base, without = tried(changes=[saved("E1", "delete", "CLS_9")]).given[0]
    assert without == {"E1"} and set(base) == {"classes_data"} and len(base["classes_data"]) == 12
    rows = {c["class_id"]: c for c in base["classes_data"]}
    tue = rows[TUE5]
    assert (tue["date"], tue["day"], tue["time_slot"], tue["coach_name"]) == (jan(5), "Tuesday", "07:00 PM", "TRAINER1")
    assert (tue["student_ids"], tue["student_level"], tue["batch_type"]) == ([ME], "Level 5", "G") and "tournament" not in tue
    sun = rows[f"wk:c3:{jan(3)}"]
    assert sun["tournament"] == {"kind": "sunday", "duration_minutes": 60} and sun["day"] == "Sunday" and sun["batch_type"]


# ── 4. The rule book ─────────────────────────────────────────────────────────

def added(number, day, start, coach, *students):
    return {"class_id": f"CLS_{number}", "date": jan(day), "day": "Tuesday", "time_slot": start, "coach_name": coach, "student_ids": list(students),
            "student_level": "Level 5", "batch_type": "G", "compensation_for": {s: {"case_id": "x"} for s in students}}


def rule(report, name):
    return [{k: v for k, v in r.items() if k not in ("name", "kind")} for r in report["rules"] if r["rule"] == name]


def test_an_added_class_is_in_the_way_but_is_not_judged(tried):
    """On the 5th: TRAINER1 gets a compensation class at the same time, and ME one at 5 PM with somebody else. X1 itself is of no level."""
    out = tried(more=[added("X1", 5, "07:00 PM", "TRAINER1", "MU0099"), added("X2", 5, "05:00 PM", "TRAINER2", ME)])
    assert rule(out.report, "COACH_NO_OVERLAP") == [{"rule": "COACH_NO_OVERLAP", "classes": 1, "times": 1}]
    assert rule(out.report, "STUDENT_ONE_A_DAY") == [{"rule": "STUDENT_ONE_A_DAY", "classes": 1, "times": 1}]
    assert len(out.report["rules"]) == 2, "nobody asks about the added classes"


def test_what_does_not_fit_any_more_is_counted(tried):
    """TRAINER1 no longer teaches Level 5: eight classes at two weekly times. The Sundays are not asked: any coach may run one."""
    staff = [teacher("TRAINER1", days=DAYS, levels=("Level 3",)), teacher("TRAINER2", days=DAYS)]
    out = tried(coaches=staff)
    assert rule(out.report, "COACH_QUALIFIED") == [{"rule": "COACH_QUALIFIED", "classes": 8, "times": 2}]
    assert out.report["left_out"] == {} and out.report["students"]["complete"] == 2, "such a date stays in the month, with a mark"


def test_a_class_is_asked_about_as_a_new_one(tried):
    """Hours, the daily limit: silently not asked for a class that is only joined. TRAINER1 takes one class a day, and not before 6 PM."""
    staff = [teacher("TRAINER1", days=DAYS, window="18:00-21:00", caps=(1,) * 7), teacher("TRAINER2", days=DAYS)]
    plan = proposal(one("c1", TUE, ME), one("c2", SAT, ME, start="17:00"), one("c4", TUE, YOU, start="18:00"))
    r = tried(plan, [person(1, 8), person(2, 4)], coaches=staff).report
    assert rule(r, "COACH_WORKING_HOURS") == [{"rule": "COACH_WORKING_HOURS", "classes": 4, "times": 1}]
    assert rule(r, "COACH_DAILY_CAP") == [{"rule": "COACH_DAILY_CAP", "classes": 8, "times": 2}]


@pytest.mark.parametrize("most, above", [(8, []), (7, [{"rule": "COACH_MONTHLY_NUMBER", "classes": 1, "coaches": 1}]),
                                         (5, [{"rule": "COACH_MONTHLY_NUMBER", "classes": 3, "coaches": 1}])])
def test_a_coachs_monthly_number_is_asked_once(tried, most, above):
    """TRAINER1 has exactly 8 regular classes. Exactly the number is not above it, and no class counts against itself."""
    plan = proposal(one("c1", TUE, ME), one("c2", SAT, ME))
    out = tried(plan, [person(1, 8)], coaches=[teacher("TRAINER1", days=DAYS, monthly_capacity_max=most), teacher("TRAINER2", days=DAYS)])
    assert rule(out.report, "COACH_MONTHLY_NUMBER") == above


# ── 5. The last trial run, and warnings ──────────────────────────────────────

def test_what_is_different_from_the_last_run(tried):
    first = tried(name="p1")
    last = W.Last(first.plan, first.seats)
    again = tried(name="p1", last=last).report
    assert again["last"] == {"plan": "p1", "same_plan": True, "before": 16, "now": 16, "new": 0, "gone": 0, "known": 0} and again["warnings"] == []
    # The Tuesday is a holiday now: gone, and everybody knows why
    assert tried(name="p1", last=last, closures=[holiday(jan(12))]).report["last"] == {
        "plan": "p1", "same_plan": True, "before": 16, "now": 15, "new": 0, "gone": 1, "known": 1}
    # Another proposal: the same key c1 is another class. Only the student and the date count
    other = proposal(one("c1", SAT, ME), one("c2", MON, ME), game("c3", ME, YOU))
    assert tried(other, name="p2", last=last).report["last"] == {
        "plan": "p1", "same_plan": False, "before": 16, "now": 16, "new": 4, "gone": 4, "known": 0}


SEATS = [("A", f"day {n}") for n in range(100)]
A_CLASS = Dated(f"wk:c1:{jan(5)}", "c1", jan(5), 1140, 60, "TRAINER1", "regular", "G", ("A",))


@pytest.mark.parametrize("before, now, known, warning", [
    (100, 81, 0, None),                                 # 19 gone: below the percentage
    (100, 80, 0, "much_emptier"),
    (100, 80, 1, None),                                 # one of them has a reason of its own
    (40, 21, 0, None),                                  # 19 of 40 are many percent, but few dates
    (40, 20, 0, "much_emptier"),
    (0, 0, 0, None)])
def test_much_emptier_needs_a_percentage_and_a_number(before, now, known, warning):
    month = Month(MONTH, classes=[A_CLASS], ticks=[Tick("c1", "A", f"day {before - 1 - n}", "lost", "holiday") for n in range(known)])
    changed = W.compared(month, frozenset(SEATS[:now]), "p2", W.Last("p1", frozenset(SEATS[:before])))
    assert W.warnings_of(month, frozenset(SEATS[:now]), changed) == ([warning] if warning else [])


def test_much_different_is_not_emptier():
    month, new = Month(MONTH, classes=[A_CLASS]), frozenset(("B", f"day {n}") for n in range(50))
    now = frozenset(SEATS[:50]) | new
    assert W.warnings_of(month, now, W.compared(month, now, "p2", W.Last("p1", frozenset(SEATS)))) == ["much_different"]


@pytest.mark.parametrize("left_out, seats, warning", [(10, 190, ["much_left_out"]), (9, 50, []), (10, 191, [])])
def test_much_was_left_out(left_out, seats, warning):
    month = Month(MONTH, classes=[A_CLASS], problems=[Problem("rule", None, "c1", jan(5), CLOSED, left_out)])
    assert W.warnings_of(month, frozenset((("A", str(n)) for n in range(seats))), None) == warning


def test_a_month_without_classes_is_a_warning(tried):
    """The week is not empty, but everybody in it is on a break."""
    r = tried(proposal(one("c1", TUE, ME)), [person(1, 4, **ON_A_BREAK)]).report
    assert (r["refused"], r["classes"]["written"], r["warnings"]) == (False, 0, ["empty_month"])


# ── 6. The task and its address, with a stored academy ───────────────────────

MARCH = [f"2030-03-{d:02d}" for d in (5, 12, 19, 26)]           # Tuesdays; the clock stands on 25 February 2030


@pytest.fixture
def stored(api, monkeypatch):  # noqa: F811
    """Two students of Level 3 in a class of the old plan (Tuesday 6 PM, TRAINER1), and the same time as a proposal."""
    from app import main as m
    people = pupils(2, required_classes=4)
    ids = [p["student_id"] for p in people]
    install(people, [{"class_id": f"CLS_{d}", "date": d, "day": "Tuesday", "time_slot": "06:00 PM", "coach_name": "TRAINER1", "student_ids": ids,
                      "student_level": "Level 3", "batch_type": "POD", "batch_name": "Level 3"} for d in MARCH])
    monkeypatch.setattr(W, "_LAST", {})
    return SimpleNamespace(web=api, main=m, ids=ids, plan=proposal(one("c1", TUE, *ids, start="18:00", code="POD")))


def test_the_task_with_the_changes_that_are_stored(stored):
    """E1: a substitute for the 5th. E2: somebody was taken out of the old plan's class of the 12th; by day, time and
    coach it would fit the week's class. E3: a compensation class. Nothing is saved."""
    from app.engine.effective_schedule_service import get_effective_schedule
    from app.storage.database import get_active_baseline_db, get_exception_records_db, save_exception_record_db
    who, other = stored.ids
    seat = {"date": MARCH[0], "time_slot": "06:00 PM", "coach_name": "TRAINER1", "student_ids": stored.ids}

    def save(number, action, day, start, coach, before, after, about):
        save_exception_record_db({"id": number, "month": "2030-03", "date": day, "start_time": start, "coach_id": coach, "class_key": f"{day}||{start}||{coach}",
                                  "action_type": action, "affected_student_ids": about, "before": before, "after": after, "subtype": "manual",
                                  "reason": "Test", "status": "active"})
    save("E1", "move", MARCH[0], "06:00 PM", "TRAINER2", {"class_id": f"wk:c1:{MARCH[0]}", **seat}, {**seat, "coach_name": "TRAINER2"}, stored.ids)
    save("E2", "remove_student", MARCH[1], "06:00 PM", "TRAINER1", {"class_id": "CLS_gone", "student_ids": stored.ids}, {"student_ids": [other]}, [who])
    save("E3", "add", "2030-03-13", "05:00 PM", "TRAINER2", {}, {"student_level": "Level 3", "batch_type": "POD", "student_ids": [who],
                                                                 "compensation_for": {who: {"case_id": "x"}}}, [who])
    before = json.dumps([get_active_baseline_db("2030-03"), get_exception_records_db("2030-03", None), get_effective_schedule("2030-03")], sort_keys=True, default=str)
    ask = {"month": "2030-03", "plan": stored.plan, "plan_id": "p1"}
    first, second = W._task(copy.deepcopy(ask)), W._task(copy.deepcopy(ask))
    beside = first.pop("side_by_side")                         # the one part that names students (test_weekly_compare.py)
    assert first["students"] == {"in_week": 2, "complete": 2, "short": 0, "no_dates": 0, "unknown": 0} and first["classes"]["written"] == 4
    assert first["changes"] == {"on_top": 1, "substitutes": 1, "without_class": 0, "aside": {"remove_student": 1}}
    assert (first["plan"], first["last"]) == ("p1", None) and second["last"] == {
        "plan": "p1", "same_plan": True, "before": 8, "now": 8, "new": 0, "gone": 0, "known": 0}
    assert not any(word in json.dumps(first) for word in PERSONS)
    after = json.dumps([get_active_baseline_db("2030-03"), get_exception_records_db("2030-03", None), get_effective_schedule("2030-03")], sort_keys=True, default=str)
    assert after == before, "a trial run saves nothing"
    # Beside the saved month, with its changes: E2 took `who` out on the 12th, the substitute stands only in the new month, E3 in both
    assert beside["saved"]["published"] is False and "built_at" in beside["saved"]
    assert [(s["student"], s["number"], s["old"], s["new"], s["loses"], s["in_week"], s["pairs"]) for s in beside["students"]] == [
        (who, 4, 3, 4, 0, True, {"same": 2, "coach": 1, "only_new": 1}), (other, 4, 4, 4, 0, True, {"same": 3, "coach": 1})]
    assert beside["not_compared"] == {"compensation": {"old": 1, "new": 1}, "extra": {"old": 0, "new": 0}, "left": {"old": 0, "new": 0},
                                      "left_students": 0, "holiday": 0}


def test_a_month_that_was_never_built_is_not_compared(stored):
    """February has no plan: nobody "gains" four classes."""
    r = W._task({"month": "2030-02", "plan": stored.plan, "plan_id": "p1"})
    assert r["refused"] is False and r["students"]["in_week"] == 2 and r["side_by_side"] == {"saved": None}


def test_who_left_keeps_the_classes_before_that_day(stored):
    """They are no longer in the active data, so the task has to ask for them."""
    from app.storage.database import load_master_data_db
    real = load_master_data_db(include_inactive=True)
    gone = [dict(s, status="LEFT", left_date="2030-03-15") if s["student_id"] == stored.ids[0] else s for s in real["students"]]
    with pytest.MonkeyPatch.context() as mp:
        mp.setattr("app.storage.database.load_master_data_db", lambda *a, include_inactive=False, **k: {
            **real, "students": gone if include_inactive else [s for s in gone if s.get("status") != "LEFT"]})
        mp.setattr(stored.main, "ensure_active_data", lambda *a, **k: None)
        mp.setitem(stored.main.ACTIVE_DATA, "students", [s for s in gone if s.get("status") != "LEFT"])
        r = W._task({"month": "2030-03", "plan": stored.plan})
    assert r["students"] == {"in_week": 2, "complete": 2, "short": 0, "no_dates": 0, "unknown": 0} and r["dates"] == {"given": 6, "of": 6}


def test_a_refused_run_is_not_remembered(stored, monkeypatch):
    W._task({"month": "2030-03", "plan": stored.plan, "plan_id": "p1"})
    with monkeypatch.context() as mp:
        mp.setattr(W, "make_checked_month", lambda *a, **k: Checked(None, [Fault("d", "one")]))
        refused = W._task({"month": "2030-03", "plan": stored.plan, "plan_id": "p2"})
        assert refused["refused"] is True and refused["side_by_side"] is None
    assert W._LAST["2030-03"].plan == "p1"
    W._LAST["2030-01"] = W.Last("old", frozenset())
    W._task({"month": "2030-03", "plan": stored.plan, "plan_id": "p3"})
    assert {month: last.plan for month, last in W._LAST.items()} == {"2030-03": "p3"}, "months that are over are forgotten"


def test_the_address_that_starts_it(stored, monkeypatch):
    """The web server's call. What cannot be read is refused at once; the same question twice while the first one waits is one task."""
    import queue
    from app.engine import engine_queue as module
    idle = object.__new__(module.EngineQueueManager)            # a queue without a worker (see test_weekly_search.py)
    idle._tasks, idle._task_queue, idle._current_task = {}, queue.Queue(), None
    monkeypatch.setattr(module, "engine_queue", idle)

    def ask(month="2030-03", plan=None):
        return stored.web.post("/api/v2/weekly-plan/trial", json={"month": month, "plan": plan or stored.plan, "plan_id": "p1"})
    first, again, this_month = ask(), ask(), ask("2030-02")
    assert [r.status_code for r in (first, again, this_month)] == [200, 200, 200], first.text
    assert first.json()["task"]["task_type"] == "weekly_plan_trial" and "payload" not in first.json()["task"]
    other = ask(plan=proposal(one("c1", WED, *stored.ids, start="18:00", code="POD")))
    ids = Counter(r.json()["task"]["task_id"] for r in (first, again, this_month, other))
    assert sorted(ids.values()) == [1, 1, 2]
    for bad in (ask("2030-04"), ask("2030-01"), ask("soon"), ask(plan=proposal()), ask(plan={"version": 2})):
        assert bad.status_code == 400 and "MU0" not in bad.text, bad.text
    assert len(idle._tasks) == 3


def test_the_task_is_registered():
    import app.main  # noqa: F401
    from app.engine.engine_queue import engine_queue
    assert engine_queue._handlers["weekly_plan_trial"] is W._task

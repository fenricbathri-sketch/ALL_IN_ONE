"""
Absolute Weekly Schedule, step L4a: does a change of the fixed week fit? (app/engine_v2/weekly_fit.py and POST /api/v2/weekly-plan/check;
docs/features/17_absolute_weekly_schedule.md, section 17). Made-up people only.

What the database checks itself is tested there (web/scripts/db/weeklyPlanChange.test.ts), what the web server makes of this answer in
web/server/lib/weeklyChangeRoutes.test.ts.
"""
import copy
from datetime import date

import pytest

from app.engine_v2 import weekly_fit as F
from app.engine_v2.rules import RULES
from tests.test_absolute_v3_rules import fresh_db  # noqa: F401
from tests.test_weekly_search import DAYS, document, pupil, teacher, use  # noqa: F401

MON, TUE, WED, THU, SUN = 0, 1, 2, 3, 6
TODAY = date(2027, 1, 2)
# Level 5, Group, Monday to Saturday 5 to 9 PM, unless it says something else
PEOPLE = {"ANNA": pupil(1), "BEN": pupil(7), "CARL": pupil(8), "SIX": pupil(2, level=6), "SIX_TOO": pupil(9, level=6), "FOUR": pupil(6, level=4), "SQUAD": pupil(3, code="L"),
          "NO_MONDAY": pupil(4, days=DAYS[1:6]), "FROM_SIX": pupil(5, window="18:00-21:00")}
ID = {name: p["student_id"] for name, p in PEOPLE.items()}
NAME = {v: k for k, v in ID.items()}
# TRAINER1: Level 5, two classes a day. TRAINER2: Levels 5 and 6, Monday to Wednesday, two in a row, three a week
STAFF = [teacher("TRAINER1", caps=(2,) * 7), teacher("TRAINER2", days=DAYS[:3], levels=("Level 5", "Level 6"), max_in_a_row=2, max_per_week=3)]


def cls(key, weekday, *students, start="17:00", coach="TRAINER1", code="G", minutes=60, kind="regular"):
    """students: names, or (name, weeks) for one who does not come every week."""
    return {"key": key, "kind": kind, "batch_type": code, "weekday": weekday, "start": start, "minutes": minutes, "coach": coach,
            "students": [{"student": ID.get(s, s), "weeks": w} for s, w in (x if isinstance(x, tuple) else (x, 15) for x in students)]}


def game(key, *students, start="11:00"):
    return cls(key, SUN, *students, start=start, coach=None, code=None, kind="tournament")


def said(problems):
    """"COACH_DAILY_CAP c TRAINER1 1 3>2": the rule, the class, who, what it is about, how much and the most allowed."""
    return [" ".join(str(x) for x in (p["rule"], p["class"], NAME.get(p["student"], p["student"]) or p["coach"] or "-", p["value"] or "-",
                                      f"{p['amount']}>{p['facts']['most']}" if "most" in p["facts"] else p["amount"])) for p in problems]


def day(week, before=(), on="2027-01-01"):
    return {"day": on, "week": list(week), "before": list(before)}


@pytest.fixture
def ask(use):  # noqa: F811
    """ask(week, touched, before=[], **settings): what the change adds, in one line each."""
    def go(week, touched, before=(), people=PEOPLE, **settings):
        cfg = use(document(**settings), STAFF)
        return said(F.problems_of([day(week, before)], touched, people.values(), STAFF, cfg, TODAY))
    return go


def test_every_rule_is_either_asked_or_left_out_on_purpose():
    ids = {r.id for r in RULES}
    assert F.LEFT_OUT <= ids and F.ONE_BY_ONE <= ids and F.AT_A_TIME <= ids and F.ON_A_DAY <= ids
    assert sorted(F.ALONE + F.TOGETHER) == sorted(ids - F.LEFT_OUT)


@pytest.mark.parametrize("what, week, expected", [
    ("it fits", [cls("a", TUE, "ANNA")], []),
    ("another level, and the coach does not teach it", [cls("a", TUE, "ANNA", "SIX")], ["LEVEL_MIX a - 5,6 1", "COACH_QUALIFIED a TRAINER1 6 1"]),
    ("another batch type", [cls("a", TUE, "ANNA", "SQUAD")], ["BATCH_TYPE_MATCH a SQUAD - 1"]),
    ("two students who cannot: both are named", [cls("a", MON, "NO_MONDAY", "FROM_SIX", "ANNA")], ["STUDENT_WINDOW a NO_MONDAY 0 17:00 1", "STUDENT_WINDOW a FROM_SIX 0 17:00 1"]),
    ("a day on which the coach does not teach", [cls("a", THU, "ANNA", coach="TRAINER2")], ["COACH_WORKING_HOURS a TRAINER2 3 17:00 1"]),
    ("before opening", [cls("a", TUE, "ANNA", start="07:00")], ["COACH_WORKING_HOURS a TRAINER1 1 07:00 1", "STUDENT_WINDOW a ANNA 1 07:00 1", "SLOT_ALLOWED a ANNA 1 07:00 1"]),
    ("until after closing", [cls("a", TUE, "ANNA", start="20:30")],
     ["COACH_WORKING_HOURS a TRAINER1 1 20:30 1", "STUDENT_WINDOW a ANNA 1 20:30 1", "SLOT_ALLOWED a ANNA 1 20:30 1", "ENDS_BY_CLOSING a - 1 20:30 1"]),
    ("no coach yet: only the students are looked at", [cls("a", MON, "NO_MONDAY", coach=None)], ["STUDENT_WINDOW a NO_MONDAY 0 17:00 1"]),
    ("nobody in it", [cls("a", MON)], []),
])
def test_what_a_new_class_breaks(ask, what, week, expected):
    assert ask(week, ["a"]) == expected


def test_the_limits_of_a_coach_count_the_other_classes(ask):
    day = [cls("a", TUE, "ANNA"), cls("b", TUE, "BEN", start="18:00"), cls("c", TUE, "CARL", start="19:00")]
    assert ask(day, ["c"]) == ["COACH_DAILY_CAP c TRAINER1 1 3>2"]
    assert ask(day, ["a"]) == ["COACH_DAILY_CAP a TRAINER1 1 3>2"], "whichever of them is the new one"
    other_weeks = [day[0], cls("b", TUE, ("BEN", 10), start="18:00"), cls("c", TUE, ("CARL", 5), start="19:00")]
    assert ask(other_weeks, ["c"]) == [], "weeks 1 and 3 beside weeks 2 and 4: never three on one day"
    row = [cls(k, TUE, who, start=at, coach="TRAINER2") for k, who, at in (("a", "ANNA", "17:00"), ("b", "BEN", "18:00"), ("c", "CARL", "19:00"))]
    assert ask(row, ["c"]) == ["COACH_IN_A_ROW c TRAINER2 1 3>2"]
    four = [cls("a", MON, "ANNA", coach="TRAINER2"), cls("b", TUE, "BEN", coach="TRAINER2"), cls("c", WED, "CARL", coach="TRAINER2"), cls("d", WED, "ANNA", start="19:00", coach="TRAINER2")]
    assert ask(four, ["d"]) == ["COACH_WEEKLY_CAP d TRAINER2 - 4>3"]


def test_only_what_the_change_adds(ask):
    with_six = cls("a", TUE, "SIX")                                                  # TRAINER1 does not teach Level 6, and somebody let it pass
    assert ask([cls("a", TUE, "SIX", "SIX_TOO")], ["a"], [with_six]) == [], "one more of the same level: no new problem"
    assert ask([cls("a", WED, "SIX", "NO_MONDAY")], ["a"], [cls("a", TUE, "SIX", "NO_MONDAY")]) == []
    assert ask([cls("a", MON, "NO_MONDAY")], ["a"], [cls("a", TUE, "NO_MONDAY")]) == ["STUDENT_WINDOW a NO_MONDAY 0 17:00 1"], "another day"
    assert ask([cls("a", MON, "NO_MONDAY")], ["a"], [cls("a", MON, ("NO_MONDAY", 5))]) == [], "the same problem in more weeks"
    assert ask([cls("a", MON, ("NO_MONDAY", 1))], ["a"], [cls("a", MON, ("NO_MONDAY", 5))]) == [], "fewer weeks"
    assert ask([cls("a", TUE, "SIX", coach="TRAINER1")], ["a"], [cls("a", TUE, "SIX", coach="TRAINER2")]) == ["COACH_QUALIFIED a TRAINER1 6 1"], "another coach"
    assert ask([cls("a", TUE, "ANNA"), cls("b", MON, "NO_MONDAY")], ["a"]) == [], "a class nobody touched is not judged"


def test_every_day_on_which_the_week_is_another_one(use):  # noqa: F811
    cfg = use(document(), STAFF)

    def found(*days):
        return [(said([p])[0], p["day"]) for p in F.problems_of(days, ["a"], PEOPLE.values(), STAFF, cfg, TODAY)]
    fine, six = cls("a", TUE, "ANNA"), cls("a", TUE, "SIX")
    later, latest = "2027-02-01", "2027-03-01"
    assert found(day([fine]), day([cls("a", MON, "NO_MONDAY")], on=later)) == [("STUDENT_WINDOW a NO_MONDAY 0 17:00 1", later)], "only from February on"
    assert found(day([six]), day([six], on=later)) == [("COACH_QUALIFIED a TRAINER1 6 1", "2027-01-01")], "the same one on both days: once, with the first day"
    three = [fine, cls("b", TUE, "BEN", start="18:00"), cls("c", TUE, "CARL", start="19:00")]
    four = [*three, cls("d", TUE, "FOUR", start="20:00")]
    assert found(day(three), day(four, on=later), day(four, on=latest)) == [("COACH_DAILY_CAP a TRAINER1 1 4>2", later)], "the biggest one, with its first day"
    assert found(day([fine]), day([six], [six], on=later)) == [], "on the later day it was so before"
    with pytest.raises(ValueError):
        found(day([fine]), day([cls("a", TUE, "ZZ_NOBODY")], on=later))
    assert found() == []


def test_one_level_apart_needs_an_ok(ask):
    assert ask([cls("a", TUE, "ANNA", "FOUR", coach=None)], ["a"], mixing="mixed") == ["LEVEL_ONE_APART a - 4,5 1"]
    assert ask([cls("a", TUE, "SIX", "FOUR", coach=None)], ["a"], mixing="mixed") == ["LEVEL_MIX a - 4,6 1"]


def test_a_tournament(ask):
    people = {**PEOPLE, "ANNA": pupil(1, days=DAYS), "BEN": pupil(7, days=DAYS), "SIX": pupil(2, level=6, days=DAYS), "FOUR": pupil(6, level=4, days=DAYS)}
    assert ask([game("t", "ANNA", "BEN", "SIX")], ["t"], people=people, tournaments=True) == [], "Levels 5 and 6 play together"
    assert ask([game("t", "ANNA", "FOUR")], ["t"], people=people, tournaments=True) == ["TOURNAMENT_LEVELS t - 4,5 1"]
    assert ask([game("t", "ANNA", "CARL")], ["t"], people=people, tournaments=True) == [], "the rule book never asks for a student's own times in a tournament"
    assert ask([cls("a", SUN, "ANNA", start="11:00", coach=None)], ["a"], people=people, tournaments=True) == [], "a person may put a regular class on a Sunday; the engine never does"


def test_only_what_is_true_every_week(ask):
    """A break, a later start and times for a few weeks are left to the database and to the single dates (step L4c)."""
    for more in ({"breaks": [{"break_id": "b", "start_date": "2026-12-01", "end_date": "2027-12-31", "status": "active"}]}, {"start_date": "2027-02-20"}):
        assert ask([cls("a", TUE, "ANNA")], ["a"], people={**PEOPLE, "ANNA": pupil(1, **more)}) == []


def test_the_answer_has_codes_and_numbers_only_and_changes_nothing(use):  # noqa: F811
    cfg, people = use(document(), STAFF), copy.deepcopy(list(PEOPLE.values()))
    week = [cls("a", TUE, "ANNA", "SIX")]
    was = copy.deepcopy((people, STAFF, week))
    answer = F.problems_of([day(week)], ["a"], people, STAFF, cfg, TODAY)
    assert answer[1] == {"rule": "COACH_QUALIFIED", "kind": "hard", "override": "with_reason", "class": "a", "student": None, "coach": "TRAINER1", "value": "6", "amount": 1, "facts": {},
                         "day": "2027-01-01"}
    assert "Pupil" not in str(answer)
    assert (people, STAFF, week) == was
    with pytest.raises(ValueError) as e:
        F.problems_of([day([cls("a", TUE, "ANNA", "ZZ_NOBODY")])], ["a"], people, STAFF, cfg, TODAY)
    assert "ZZ_NOBODY" not in str(e.value)
    assert F.problems_of([day([cls("a", TUE, "ANNA", "ZZ_NOBODY"), cls("b", TUE, "BEN", start="18:00")])], ["b"], people, STAFF, cfg, TODAY) == [], "somewhere else in the week"


def test_the_route(fresh_db, use, monkeypatch):  # noqa: F811
    from fastapi.testclient import TestClient

    import app.main as m
    monkeypatch.setenv("MK_FAKE_NOW", "2027-01-02T09:00")
    monkeypatch.setattr(m, "ensure_active_data", lambda *a, **k: None)
    monkeypatch.setattr(m, "ACTIVE_DATA", {**m.ACTIVE_DATA, "students": list(PEOPLE.values()), "coaches": STAFF})
    use(document(), STAFF)
    client = TestClient(m.app)

    def post(week, touched=("a",), before=()):
        return client.post("/api/v2/weekly-plan/check", json={"days": [day(week, before)], "touched": list(touched)})
    r = post([cls("a", TUE, "ANNA", "SIX")])
    assert (r.status_code, said(r.json()["problems"])) == (200, ["LEVEL_MIX a - 5,6 1", "COACH_QUALIFIED a TRAINER1 6 1"])
    assert post([cls("a", TUE, "ANNA")]).json() == {"problems": []}
    assert post([cls("a", TUE, "ZZ_NOBODY")]).status_code == 400
    for wrong in (cls("a", 7, "ANNA"), cls("a", TUE, ("ANNA", 16)), cls("a", TUE, ("ANNA", 0)), cls("a", TUE, "ANNA", kind="other"), cls("a", TUE, "ANNA", minutes=0),
                  cls("a", TUE, "ANNA", start="25:00")):
        assert post([wrong]).status_code == 422

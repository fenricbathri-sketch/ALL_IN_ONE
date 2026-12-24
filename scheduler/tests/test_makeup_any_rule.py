"""
Owner 2026-12-24 (Q133, docs/features/15_class_kind.md §7a): a missed EXTRA tournament owes nothing; an admin arranges a make-up by hand, as an
own class or in a class of another level, and may break a rule with a reason. Q134, the same day: ordinary classes too, always with a
warning first. A reason can't put a person in two places at once, nor a class on a break day. All data is made up.
"""
import pytest

from tests.test_parallel_classes import TUE, api, eff, pupils  # noqa: F401
from tests.test_absolute_v3_rules import fresh_db  # noqa: F401
from tests.test_tournament_coach import with_a_tournament

ONE_A_DAY, TYPES = "One Class Per Student Per Day", "Batch Type Incompatibility"
WHY = {"violated_rules": [{"rule_name": r} for r in (ONE_A_DAY, TYPES, "Level Compatibility")], "reason": "Family trip, agreed with the coach"}


@pytest.fixture
def month(api):  # noqa: F811
    """TRAINER1's Tuesday 6 PM class (Level 3, POD) and an extra tournament at 8 PM the same evening, with the same students."""
    cup = with_a_tournament(api)
    return {"cup": cup, "cls": next(c for c in eff(api) if c["date"] == TUE and not c.get("tournament"))}


def guest(level=3, code="POD", **extra):
    from app.storage.database import save_single_student_db
    p = dict(pupils(1, code=code, first=90, level=level)[0], **extra)
    save_single_student_db(p)
    return p["student_id"]


def owed(sid):
    return {"compensation_for": {sid: {"case_id": "c-1", "kind": "absence", "missed_date": "2030-02-26"}}, "subtype": "compensation"}


def join(cls, sid, **more):
    return {"op": "add_student", "class_id": cls["class_id"], "month": TUE[:7], "date": cls["date"], "student_ids": [sid], **owed(sid), "reason": "Make-up", **more}


def new(sid, start, coach="TRAINER2", date=TUE, **more):
    return {"op": "add_class", "date": date, "start_time": start, "coach": coach, "student_ids": [sid], **owed(sid), "reason": "Make-up", **more}


def save(api, op, dry_run=False):  # noqa: F811
    return api.post("/api/exceptions/apply-many", json={"ops": [op], "tag": {}, "dry_run": dry_run, "user": "Admin"})


def check(api, op):  # noqa: F811
    r = api.post("/api/plans/makeup-check", json={"op": op})
    assert r.status_code == 200, r.text
    return r.json()


def takes_a_reason(api, op, rule):  # noqa: F811
    """The check names the rule; without a reason nothing is saved; with one the class is there, marked as the make-up."""
    said = check(api, op)
    assert (said["blocked"], said["needs_reason"]) == (False, True), said
    assert rule in [v["rule_name"] for v in said["violations"]], said
    assert save(api, op, dry_run=True).status_code in (400, 409)
    r = save(api, {**op, **WHY})
    assert r.status_code == 200, r.text
    sid = op["student_ids"][0]
    booked = next(c for c in eff(api) if c["class_id"] == r.json()["results"][0]["class_id"])
    assert sid in booked["student_ids"] and sid in booked["compensation_for"]
    return booked


def never(api, op):  # noqa: F811
    before = len(eff(api))
    assert check(api, op)["blocked"] is True
    r = save(api, {**op, **WHY})
    assert r.status_code in (400, 409), r.text
    assert len(eff(api)) == before
    return r.json()["detail"]


def test_a_class_of_another_level_takes_the_make_up(api, month):  # noqa: F811
    takes_a_reason(api, join(month["cls"], guest(level=5)), "Level Compatibility")


def test_a_class_of_another_batch_type_takes_the_make_up(api, month):  # noqa: F811
    takes_a_reason(api, join(month["cls"], guest(code="M")), "Batch Type Incompatibility")


def test_a_second_class_that_day_at_another_time(api, month):  # noqa: F811
    sid = month["cls"]["student_ids"][0]
    takes_a_reason(api, new(sid, "04:00 PM"), "One Class Per Student Per Day")
    day = [c for c in eff(api) if c["date"] == TUE and sid in c["student_ids"]]
    assert len(day) == 3, "the regular class, the tournament and the make-up all stand"


def test_an_individual_class_that_breaks_no_rule_needs_no_reason(api, month):  # noqa: F811
    op = new(guest(), "06:00 PM", date="2030-03-06")
    said = check(api, op)
    assert (said["blocked"], said["needs_reason"]) == (False, False), said
    assert save(api, op).status_code == 200


def test_nobody_is_in_two_places_at_one_time(api, month):  # noqa: F811
    sid = month["cls"]["student_ids"][0]
    assert "same time" in never(api, new(sid, "06:30 PM"))


def test_a_coach_with_one_class_at_a_time_never_gets_two(api):  # noqa: F811
    api.setup(one_class_at_a_time=True)
    with_a_tournament(api)
    never(api, new(guest(), "06:30 PM", coach="TRAINER1"))


def test_a_break_day_stays_closed(api, month):  # noqa: F811
    assert "break" in never(api, join(month["cls"], guest(breaks=[{"break_id": "b1", "start_date": "2030-02-20", "status": "active"}]))).lower()


def by_day_planner(cls, sid, **more):
    """The Day planner's own request: a new class at `slot`, or a seat in `cls`."""
    ids = list(cls.get("student_ids") or []) + [sid]
    return {"month": TUE[:7], "date": cls["date"], "time_slot": cls["time_slot"], "coach_name": cls["coach_name"], "class_id": cls.get("class_id"),
            "action_type": "add_student" if cls.get("class_id") else "add", "affected_student_ids": [sid], "student_ids": ids, "before": {},
            "student_level": "Level 3", "batch_type": "POD",
            "after": {} if cls.get("class_id") else {"student_level": "Level 3", "batch_type": "POD", "student_ids": ids}, "subtype": "rule_exception", **more}


def planner(api, what, body):  # noqa: F811
    return api.post(f"/api/schedule/exception/{what}", json=body)


def ordinary(month, kind):
    if kind == "second class":
        return by_day_planner({"date": TUE, "time_slot": "04:00 PM", "coach_name": "TRAINER2"}, month["cls"]["student_ids"][0]), ONE_A_DAY
    return by_day_planner(month["cls"], guest(code="M")), TYPES


@pytest.mark.parametrize("kind", ["second class", "mixed type"])
def test_an_ordinary_class_warns_and_takes_a_reason(api, month, kind):  # noqa: F811
    body, rule = ordinary(month, kind)
    said = [v for v in planner(api, "validate", body).json()["violations"] if v["severity"] == "hard" and not v.get("pre_existing")]
    assert rule in [v["rule_name"] for v in said] and all(v["overridable"] for v in said), said
    assert planner(api, "apply", body).status_code == 400, "never without a reason"
    other = planner(api, "apply", dict(body, violated_rules=[{"rule_name": "Coach Working Window"}], reason="Agreed with the family"))
    assert other.status_code == 400 and rule in other.json()["detail"], "a reason for another rule says nothing about this one"
    r = planner(api, "apply", dict(body, violated_rules=said, reason="Agreed with the family"))
    assert r.status_code == 200, r.text
    sid = body["affected_student_ids"][0]
    assert len([c for c in eff(api) if c["date"] == TUE and sid in c["student_ids"]]) == (3 if kind == "second class" else 1)


def test_an_ordinary_class_at_the_same_time_stays_refused(api, month):  # noqa: F811
    body, _ = ordinary(month, "second class")
    body["time_slot"] = "06:30 PM"
    said = [v for v in planner(api, "validate", body).json()["violations"] if v["rule_name"] == ONE_A_DAY]
    assert said and said[0]["overridable"] is False and "same time" in said[0]["reason"]
    r = planner(api, "apply", dict(body, violated_rules=said, reason="Agreed with the family"))
    assert r.status_code == 400 and "never be overridden" in r.json()["detail"], r.text


def test_moving_an_approved_second_class_onto_the_first_one_is_refused(api, month):  # noqa: F811
    """At 4 PM it stood with a reason; at 6:30 PM the student would be in two places: a new problem, not "already like this"."""
    sid = month["cls"]["student_ids"][0]
    made = takes_a_reason(api, new(sid, "04:00 PM"), ONE_A_DAY)
    move = {"op": "move_class", "month": TUE[:7], "class_id": made["class_id"], "to_date": TUE, "to_start": "06:30 PM", "to_coach": "TRAINER2"}
    r = save(api, {**move, **WHY})
    assert r.status_code in (400, 409) and "same time" in r.json()["detail"], r.text


def test_a_holiday_owes_the_regular_class_and_not_the_extra_tournament(api, month):  # noqa: F811
    plan = api.post("/api/plans/holiday", json={"dates": [TUE]}).json()
    rows = {bool(c["tournament"]): c["students"] for c in plan["classes"]}
    n = len(month["cls"]["student_ids"])
    assert all(s["nothing_owed"] and s["suggestion"] is None for s in rows[True])
    assert not any(s.get("nothing_owed") for s in rows[False])
    assert (plan["summary"]["students"], plan["summary"]["nothing_owed"]) == (2 * n, n)
    assert plan["summary"]["suggested"] + plan["summary"]["no_slot"] == n
    ops = [{"op": "delete_class", "month": TUE[:7], "class_id": c["class_id"], "holiday": {"id": "h1", "name": "Holiday"}} for c in plan["classes"]]
    assert api.post("/api/exceptions/apply-many", json={"ops": ops, "tag": {}, "user": "Admin"}).status_code == 200
    from app.engine.effective_schedule_service import get_effective_schedule
    left = {s["student_id"]: s["holiday_cancelled"] for s in get_effective_schedule(TUE[:7])["student_schedules"]}
    assert [left[s] for s in month["cls"]["student_ids"]] == [1] * n, "only the regular class is owed"


def test_a_build_leaves_the_make_up_for_the_admin(api, month):  # noqa: F811
    from app.engine.clashing_changes import classify_clashing_changes
    takes_a_reason(api, new(month["cls"]["student_ids"][0], "04:00 PM"), "One Class Per Student Per Day")
    aside, left = classify_clashing_changes(TUE[:7])
    assert not aside and len(left) == 1, (aside, left)


def test_a_build_keeps_an_ordinary_class_the_admin_approved(api, month):  # noqa: F811
    from app.engine.clashing_changes import classify_clashing_changes
    body, rule = ordinary(month, "second class")
    assert planner(api, "apply", dict(body, violated_rules=[{"rule_name": rule}], reason="Agreed with the family")).status_code == 200
    aside, left = classify_clashing_changes(TUE[:7])
    assert not aside and [x["reason"] for x in left] == ["approved"], (aside, left)

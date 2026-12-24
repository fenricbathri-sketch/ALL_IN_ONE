"""
Owner 2026-12-21 (docs/PLAN_deletion_quota_attendance_2026-12-21.md): a student only ever gets the month's count.

Seen on the live January: a plan of 12 + 5 earlier Action Center classes on other days = 17. A Build sets those earlier suggested
classes aside; classes added by hand and make-ups stay; whoever is still over is listed in the Action Center (nothing is removed).
A student's own count works at once for this month and the next ones; a month that is over keeps its number.
"""
from datetime import date, timedelta

import pytest

from tests.test_absolute_v3_rules import fresh_db  # noqa: F401
from tests.test_build_sets_aside_clashing_changes import _change, _status
from tests.test_own_monthly_classes import set_own
from tests.test_scratch_academy import build, client, fill  # noqa: F401

MONTH = "2027-01"


def eff(client):  # noqa: F811
    return client.get(f"/api/effective-schedule?month={MONTH}").json()


def row(client, sid):  # noqa: F811
    return next(s for s in eff(client)["student_schedules"] if s["student_id"] == sid)


def full_student(client):  # noqa: F811
    """A student the plan gives the whole count, the coach and level of their classes, and days of the month without a class."""
    e = eff(client)
    s = next(s for s in e["student_schedules"] if s["scheduled_classes"] == s["required_classes"] == 12)
    cls = s["classes"][0]
    taken = {c["date"] for c in s["classes"]}
    first = date(2027, 1, 4)
    free = [d.isoformat() for d in (first + timedelta(days=n) for n in range(27)) if d.isoformat() not in taken]
    return s["student_id"], cls, free


@pytest.fixture
def january(client, monkeypatch):  # noqa: F811
    monkeypatch.setenv("MK_FAKE_NOW", "2026-12-01T09:00:00")
    fill()
    build(client, MONTH)
    return client


def add(cid, day, cls, sids, subtype="normal_assignment", time="08:00 PM", legacy=False, reason=None, **after):
    """An added class as the apply-many route saves it (its change set is kept on the record). legacy=True: a record saved
    some other way, with no change set (SCH-02: older Day planner adds, or records with nothing to tell where they came from)."""
    from app.storage.database import get_exception_records_db, save_exception_record_db
    if not legacy:
        after.setdefault("change_set", {"kind": "bulk"})
    _change(cid, "add", day, time, cls["coach_name"], sids, student_level=cls["student_level"], batch_type=cls["batch_type"], **after)
    rec = next(e for e in get_exception_records_db(MONTH, status="active") if e["id"] == cid)
    save_exception_record_db(dict(rec, subtype=subtype, reason=reason or rec["reason"]))


def test_build_sets_aside_earlier_suggested_classes_above_the_count(january):
    sid, cls, free = full_student(january)
    for n, day in enumerate(free[:5]):
        add(f"EXC_AC{n}", day, cls, [sid])
    add("EXC_HAND", free[5], cls, [sid], subtype="manual")
    add("EXC_HAND2", free[6], cls, [sid], by_hand=True)                      # "Create a class by hand" in the Action Center
    add("EXC_MAKEUP", free[7], cls, [sid], compensation_for={sid: {"missed_date": "2026-12-02"}})
    assert row(january, sid)["scheduled_classes"] == 20

    aside = build(january, MONTH)["changes_set_aside"]
    assert {i["exception_id"] for i in aside["items"]} == {f"EXC_AC{n}" for n in range(5)}
    assert {i["reason"] for i in aside["items"]} == {"over_count"} and all("12" in i["text"] for i in aside["items"])
    assert [_status(x) for x in ("EXC_HAND", "EXC_HAND2", "EXC_MAKEUP")] == ["active"] * 3
    r = row(january, sid)
    assert r["scheduled_classes"] - r["compensation_classes"] == 14, "12 of the plan + the two classes the admin added by hand"


def test_only_as_many_as_are_too_many_the_latest_first(january):
    """The own count is raised to 14: of 5 earlier suggested classes 2 still fit, the 3 latest go."""
    sid, cls, free = full_student(january)
    for n, day in enumerate(free[:5]):
        add(f"EXC_AC{n}", day, cls, [sid])
    set_own(sid, 14)
    got = january.post("/api/schedule/clashing-changes", json={"month": MONTH, "apply": True}).json()
    assert [i["exception_id"] for i in got["items"]] == ["EXC_AC2", "EXC_AC3", "EXC_AC4"]
    assert row(january, sid)["scheduled_classes"] == 14


def test_a_change_shared_with_a_student_who_needs_it_is_left(january):
    sid, cls, free = full_student(january)
    other = next(s["student_id"] for s in eff(january)["student_schedules"] if s["student_id"] != sid and s["student_level"] == cls["student_level"])
    set_own(other, 20)
    add("EXC_BOTH", free[0], cls, [sid, other])
    got = january.post("/api/schedule/clashing-changes", json={"month": MONTH, "apply": True}).json()
    assert got["count"] == 0 and [i["exception_id"] for i in got["left"]] == ["EXC_BOTH"] and _status("EXC_BOTH") == "active"


def test_who_is_over_the_count_is_listed_and_nothing_is_removed(january):
    sid, cls, free = full_student(january)
    set_own(sid, 8)                                                          # lowered below what is booked
    r = row(january, sid)
    assert (r["scheduled_classes"], r["required_classes"]) == (12, 8), "scheduled / new count, nothing deleted"
    board = january.get(f"/api/v2/action-center?month={MONTH}").json()
    card = next(c for s in board["sections"] for c in s["cards"] if c["kind"] == "over_count")
    assert card["student_id"] == sid and "12 of 8" in card["title"] and card["over"] == 4 and card["tick"]
    assert len(card["classes"]) == 12 and card["classes"] == sorted(card["classes"], key=lambda c: c["date"])
    assert row(january, sid)["scheduled_classes"] == 12
    n = lambda: january.get(f"/api/action-center?month={MONTH}&count_only=true").json()["open_problems"]  # noqa: E731
    before = n()
    january.post("/api/action-center/tick", json={"month": MONTH, "title": card["title"], **card["tick"]})
    assert n() == before - 1, "an extra the admin wants can be ticked off"


def test_a_suggested_class_never_goes_above_the_count(january):
    """Two previews opened side by side: the second one is refused when the first already filled the month."""
    sid, cls, free = full_student(january)
    op = {"op": "add_class", "date": free[0], "start_time": "08:00 PM", "coach": cls["coach_name"], "student_ids": [sid],
          "level": cls["student_level"], "batch_type": cls["batch_type"], "subtype": "normal_assignment", "reason": "Action Center: test"}
    post = lambda o: january.post("/api/exceptions/apply-many", json={"ops": o, "tag": {}, "dry_run": True})  # noqa: E731
    bad = post([dict(op, within_count=True)])
    assert bad.status_code == 409 and "12 of 12" in bad.json()["detail"]
    assert post([dict(op, within_count=True), dict(op, within_count=True, date=free[1])]).status_code == 409, "also on the fast path"
    assert post([op]).status_code == 200, "by hand it is allowed (the page warns first)"


def test_a_new_own_count_works_at_once_for_this_month_and_later_not_for_a_past_one(january, monkeypatch):
    sid, _, _ = full_student(january)
    set_own(sid, 15)
    assert row(january, sid)["required_classes"] == 15
    missing = next(r for r in eff(january)["attention_records"] if r["student_id"] == sid)
    assert missing["remaining_classes"] == 3, "the missing classes are shown, not added"
    monkeypatch.setenv("MK_FAKE_NOW", "2027-02-03T09:00:00")
    import app.main as m
    m.ScheduleEventBus.emit_change(MONTH)
    assert row(january, sid)["required_classes"] == 12, "a past month keeps its number"


@pytest.mark.parametrize("start, want", [("2027-01-11", 9), ("2027-01-16", 6), ("2027-01-20", 3), ("2027-01-25", 3), ("2027-01-28", 0), ("2027-01-01", 12)])
def test_joining_late_gives_the_full_weeks_left(start, want):
    """Owner 2026-12-21: 4 weeks a month, count / 4 a week, full weeks only (replaces 'as many as fit', Q5)."""
    from app.engine.student_status import mid_month_fit_quota
    s = {"start_date": start}
    assert mid_month_fit_quota(s, MONTH, 12) == want
    assert mid_month_fit_quota({"start_date": "2027-01-16"}, MONTH, 8) == 4


def test_a_built_month_does_not_shrink_a_late_joiner_twice(january):
    """The Build gives a joiner their share; the live view shows that same number, before and after another Build."""
    from app.storage.database import load_master_data_db, save_single_student_db
    import app.main as m
    sid, _, _ = full_student(january)
    rec = next(s for s in load_master_data_db()["students"] if s["student_id"] == sid)
    save_single_student_db(dict(rec, start_date="2027-01-16"))
    m.ensure_active_data()
    assert row(january, sid)["required_classes"] == 6, "at once, before the next Build"
    build(january, MONTH)
    r = row(january, sid)
    assert (r["required_classes"], r["scheduled_classes"]) == (6, 6)


def test_a_class_added_by_hand_never_repeats_next_month(january, monkeypatch):
    """Owner 2026-12-21: extra classes by hand and make-ups are for this month only."""
    import app.main as m
    sid, cls, free = full_student(january)
    february = lambda: sorted((c["date"], c["time_slot"]) for c in build(january, "2027-02")["scheduled_classes"] if sid in c["student_ids"])  # noqa: E731
    january.post("/api/schedule/month-status", json={"month": MONTH, "status": "Finalized"})
    want = february()
    same_day = [d for d in free if date.fromisoformat(d).weekday() == date.fromisoformat(free[0]).weekday()][:3]
    for n, day in enumerate(same_day):
        add(f"EXC_H{n}", day, cls, [sid], subtype="manual", time="07:30 PM")
    m.ScheduleEventBus.emit_change(MONTH)
    assert len(same_day) == 3 and february() == want


def test_by_hand_the_page_is_told_13_of_12_and_it_is_saved(january):
    """Owner 2026-12-21: adding above the count by hand says "13 of 12" first; then it is an ordinary class that a Build keeps."""
    sid, cls, free = full_student(january)
    ask = {"month": MONTH, "date": free[0], "time_slot": "08:00 PM", "coach_name": cls["coach_name"], "student_level": cls["student_level"],
           "batch_type": cls["batch_type"], "student_ids": [sid], "action_type": "add"}
    over = january.post("/api/schedule/exception/validate", json=ask).json()["over_count"]
    assert [(o["student_id"], o["will_have"], o["of"]) for o in over] == [(sid, 13, 12)]
    assert january.post("/api/schedule/exception/validate", json=dict(ask, action_type="reschedule", class_id=cls["class_id"], student_ids=cls["student_ids"])).json()["over_count"] == []
    op = {"op": "add_class", "date": free[0], "start_time": "08:00 PM", "coach": cls["coach_name"], "student_ids": [sid], "by_hand": True,
          "level": cls["student_level"], "batch_type": cls["batch_type"], "subtype": "normal_assignment", "reason": "One class placed from the Action Center"}
    post = lambda dry: january.post("/api/exceptions/apply-many", json={"ops": [op], "tag": {"kind": "bulk"}, "dry_run": dry})  # noqa: E731
    assert [(o["will_have"], o["of"]) for o in post(True).json()["over_count"]] == [(13, 12)]
    assert post(False).status_code == 200
    build(january, MONTH)
    assert row(january, sid)["scheduled_classes"] == 13


def test_accepting_a_suggestion_never_goes_above_the_count(january):
    """The older Accept path (/api/engine/suggestions/accept) has the same limit: refused at 12 of 12, saved when one is missing."""
    sid, cls, free = full_student(january)
    ask = {"student_id": sid, "month": MONTH, "suggestion_item": {"date": free[0], "start_time": "08:00 PM", "coach_id": cls["coach_name"]}}
    bad = january.post("/api/engine/suggestions/accept", json=ask)
    assert bad.status_code == 409 and "13 of 12" in bad.json()["detail"], bad.text
    assert row(january, sid)["scheduled_classes"] == 12, "nothing was saved"
    set_own(sid, 13)
    ok = january.post("/api/engine/suggestions/accept", json=ask)
    assert ok.status_code == 200, ok.text
    assert row(january, sid)["scheduled_classes"] == 13


def test_a_suggested_class_someone_joined_later_is_left_and_the_joiner_keeps_it(january):
    """SCH-01 (2026-12-23): A's suggested class puts A above the count, but B was added to that class later (by hand,
    a separate record). Setting A's record aside would take B's class away too: it is left, B keeps class, coach and time.
    The inverse (nobody joined) is test_build_sets_aside_earlier_suggested_classes_above_the_count."""
    sid, cls, free = full_student(january)
    day = free[0]
    other = next(s["student_id"] for s in eff(january)["student_schedules"]
                 if s["student_id"] != sid and day not in {c["date"] for c in s["classes"]})
    add("EXC_EXTRA", day, cls, [sid])
    _change("EXC_JOIN", "add_student", day, "08:00 PM", cls["coach_name"], [other], before={"class_id": "CLS_EXC_EXTRA"}, by_hand=True)
    seat = next(c for c in eff(january)["scheduled_classes"] if c["class_id"] == "CLS_EXC_EXTRA")
    assert other in seat["student_ids"]

    got = build(january, MONTH)["changes_set_aside"]
    assert "EXC_EXTRA" not in {i["exception_id"] for i in got["items"]}
    assert {i["exception_id"]: i["reason"] for i in got["left"]}.get("EXC_EXTRA") == "shared"
    kept = next(c for c in eff(january)["scheduled_classes"] if c["class_id"] == "CLS_EXC_EXTRA")
    assert other in kept["student_ids"] and (kept["date"], kept["time_slot"], kept["coach_name"]) == (seat["date"], seat["time_slot"], seat["coach_name"])
    assert _status("EXC_EXTRA") == _status("EXC_JOIN") == "active"


def test_who_added_a_class_is_kept_and_old_records_are_read_from_reliable_evidence_only(january):
    """SCH-02 (2026-12-23): a class added by hand was saved as "normal_assignment" without the by_hand mark before
    2026-12-22, so a missing mark does not prove the engine suggested it. New records keep their origin; an old record is
    read from what the code always saved (the Day planner's own reason, a change set of the Action Center); a record with
    no evidence either way is never set aside: it is listed for the admin to check."""
    sid, cls, free = full_student(january)
    add("EXC_OLD_HAND", free[0], cls, [sid], legacy=True, reason="Created custom scheduled class")     # Day planner, before 12-22
    add("EXC_OLD_HAND2", free[1], cls, [sid], legacy=True, reason="One class placed from the Action Center")
    add("EXC_OLD_AC", free[2], cls, [sid])                                                                # apply-many, change set
    add("EXC_UNKNOWN", free[3], cls, [sid], legacy=True)                                                  # nothing to tell
    add("EXC_NEW_ENGINE", free[4], cls, [sid], origin="engine")
    add("EXC_NEW_HAND", free[5], cls, [sid], origin="by_hand")
    assert row(january, sid)["scheduled_classes"] == 18

    got = build(january, MONTH)["changes_set_aside"]
    assert {i["exception_id"] for i in got["items"]} == {"EXC_OLD_AC", "EXC_NEW_ENGINE"}
    assert {i["exception_id"]: i["reason"] for i in got["left"]} == {"EXC_UNKNOWN": "review"}
    assert [_status(x) for x in ("EXC_OLD_HAND", "EXC_OLD_HAND2", "EXC_UNKNOWN", "EXC_NEW_HAND")] == ["active"] * 4
    again = build(january, MONTH)["changes_set_aside"]
    assert again["count"] == 0 and [i["exception_id"] for i in again["left"]] == ["EXC_UNKNOWN"], "a reload reads it the same way"


def test_origin_of_reads_explicit_marks_before_old_evidence():
    from app.engine.month_count import origin_of, suggested_by_engine
    base = {"action_type": "add", "subtype": "normal_assignment", "reason": "Created custom scheduled class", "after": {}}
    assert origin_of(base) == "by_hand"
    assert origin_of(dict(base, after={"origin": "engine"})) == "engine", "an explicit origin wins over an old reason"
    assert origin_of(dict(base, reason="Accepted suggestion (Tier T1)")) == "engine"
    assert origin_of(dict(base, reason="x", after={"change_set": {}})) == "engine"
    assert origin_of(dict(base, reason="x", after={"change_set": {}, "by_hand": True})) == "by_hand"
    assert origin_of(dict(base, reason="")) == "unknown"
    assert origin_of(dict(base, subtype="repair", reason="")) == "engine"
    assert origin_of(dict(base, subtype="manual", reason="")) == "by_hand"
    assert origin_of(dict(base, after={"compensation_for": {"S": {}}})) == "other"
    assert origin_of(dict(base, action_type="delete")) == "other"
    assert origin_of({"action_type": "add", "subtype": "normal_assignment"}) == "unknown", "missing fields"
    assert suggested_by_engine(dict(base, after={"origin": "engine"})) and not suggested_by_engine(base)


# ─── SCH-03 (full fix 2026-12-23): the preview counts seat by seat, on the month as the earlier changes leave it ───
def _eff(month="2027-01"):
    """A, B: 12 regular classes each (R1..R12); class X has B and A, A on a make-up seat ("C", not counted); Y is B's alone."""
    cls = [{"class_id": f"R{n}", "date": f"{month}-{n + 3:02d}", "student_ids": ["A", "B"]} for n in range(1, 13)]
    cls += [{"class_id": "X", "date": f"{month}-20", "student_ids": ["B", "A"], "compensation_for": {"A": {"case_id": "c1"}}},
            {"class_id": "Y", "date": f"{month}-21", "student_ids": ["B"]}]
    return {"month": month, "scheduled_classes": cls,
            "student_schedules": [{"student_id": "A", "scheduled_classes": 13, "compensation_classes": 1, "required_classes": 12},
                                  {"student_id": "B", "scheduled_classes": 14, "compensation_classes": 0, "required_classes": 14}]}


def test_sch03_removing_a_make_up_seat_frees_nothing_so_a_new_regular_class_is_13_of_12():
    from app.engine.month_count import above_count, engine_above_count, more_classes
    e = _eff()
    ops = [{"op": "remove_student", "class_id": "X", "month": "2027-01", "student_ids": ["A"]},
           {"op": "add_student", "class_id": "Y", "month": "2027-01", "student_ids": ["A"], "within_count": True}]
    assert more_classes(ops, e) == {"A": 1}
    assert above_count(e, more_classes(ops, e)) == [{"student_id": "A", "name": "A", "will_have": 13, "of": 12}]
    assert "make it 13" in engine_above_count(ops, lambda m: e)
    # inverse: removing a regular seat does free one
    ops[0]["class_id"] = "R1"
    assert more_classes(ops, e) == {"A": 0} and engine_above_count(ops, lambda m: e) is None


def test_sch03_whole_class_delete_holiday_tournament_and_sequential_edits():
    from app.engine.month_count import more_classes
    e = _eff()
    assert more_classes([{"op": "delete_class", "class_id": "X", "month": "2027-01"}], e) == {"B": -1}, "A's make-up seat never counted"
    assert more_classes([{"op": "delete_class", "class_id": "R1", "month": "2027-01", "holiday": {"id": "h"}}], e) == {}, \
        "a class a holiday cancels still counts"
    t = {"op": "add_class", "date": "2027-01-24", "student_ids": ["A", "B"], "tournament": {"kind": "manual"}}
    assert more_classes([t], e) == {"A": 1, "B": 1}, "tournaments count inside the monthly count (owner 2026-12-21)"
    assert more_classes([dict(t, compensation_for={"A": {}})], e) == {"B": 1}
    seq = [{"op": "add_student", "class_id": "Y", "month": "2027-01", "student_ids": ["A"]},
           {"op": "remove_student", "class_id": "Y", "month": "2027-01", "student_ids": ["A"]},
           {"op": "add_student", "class_id": "R2", "month": "2027-01", "student_ids": ["A"]},        # already there: nothing
           {"op": "remove_student", "class_id": "Y", "month": "2027-01", "student_ids": ["A"]}]      # not there any more: nothing
    assert more_classes(seq, e) == {"A": 0}
    swap = [{"op": "remove_student", "class_id": "R1", "month": "2027-01", "student_ids": ["B"]},
            {"op": "add_student", "class_id": "Y", "month": "2027-01", "student_ids": ["A"], "compensation_for": {"A": {}}}]
    assert more_classes(swap, e) == {"B": -1}, "a make-up added counts nothing"
    assert more_classes([dict(t, date="2027-02-07")], e) == {}, "another month: nothing here"


def test_sch03_moves_count_in_the_month_they_leave_and_the_month_they_reach():
    from app.engine.month_count import more_classes
    jan, feb = _eff("2027-01"), _eff("2027-02")
    of = {"2027-01": jan, "2027-02": feb}.__getitem__
    within = {"op": "move_student", "student_id": "A", "from_class_id": "R1", "to_class_id": "Y", "month": "2027-01"}
    assert more_classes([within], jan, of) == {"A": 0}, "out of R1, into Y: the same count"
    out = {"op": "move_student", "student_id": "B", "from_class_id": "R1", "to_class_id": "R5", "month": "2027-01", "to_month": "2027-02"}
    assert more_classes([out], jan, of) == {"B": -1} and more_classes([out], feb, of) == {}, "B is already in February's R5"
    out["to_class_id"] = "Y"
    assert more_classes([out], feb, of) == {}, "already in February's Y"
    a_out = dict(out, student_id="A", to_class_id="Y")
    assert more_classes([a_out], jan, of) == {"A": -1} and more_classes([a_out], feb, of) == {"A": 1}
    cmove = {"op": "move_class", "class_id": "X", "month": "2027-01", "to_date": "2027-02-25"}
    assert more_classes([cmove], jan, of) == {"B": -1}, "the make-up seat in X never counted in January"
    assert more_classes([cmove], feb, of) == {"B": 1, "A": 1}, "the moved class is an added class in February (no make-up mark)"
    assert more_classes([dict(cmove, to_date="2027-01-28")], jan, of) == {}, "a move inside the month changes no count"


def test_sch03_apply_many_refuses_an_engine_suggestion_after_a_make_up_seat_is_removed(january):
    """Real route, normal path: A has 12 of 12 and a make-up seat; removing the make-up seat and adding a suggested class is 13."""
    sid, cls, free = full_student(january)
    add("SCH03_C", free[0], cls, [sid], compensation_for={sid: {"case_id": "made-up"}})
    assert row(january, sid)["scheduled_classes"] - row(january, sid)["compensation_classes"] == 12
    c_id = next(c["class_id"] for c in eff(january)["scheduled_classes"] if sid in (c.get("compensation_for") or {}))
    ops = [{"op": "remove_student", "class_id": c_id, "month": MONTH, "student_ids": [sid], "subtype": "manual", "reason": "test"},
           {"op": "add_class", "date": free[1], "start_time": "08:00 PM", "coach": cls["coach_name"], "student_ids": [sid],
            "level": cls["student_level"], "batch_type": cls["batch_type"], "subtype": "normal_assignment", "reason": "Action Center: test",
            "within_count": True}]
    bad = january.post("/api/exceptions/apply-many", json={"ops": ops, "tag": {}, "dry_run": True})
    assert bad.status_code == 409 and "make it 13" in bad.json()["detail"], bad.text
    ok = january.post("/api/exceptions/apply-many", json={"ops": ops[1:] and [dict(ops[1], within_count=False)], "tag": {}, "dry_run": True})
    assert ok.status_code == 200 and ok.json()["over_count"] == [], "by hand it is allowed; no by_hand mark, no preview line"


def test_sch03_a_class_moved_to_another_month_carries_the_roster_the_earlier_changes_left():
    """Gate review 2026-12-23: the moved class arrives as `_build_move` saves it, from the month as the earlier ops leave it."""
    from app.engine.month_count import more_classes
    jan, feb = _eff("2027-01"), _eff("2027-02")
    calls = []
    of = lambda m: (calls.append(m), {"2027-01": jan, "2027-02": feb}[m])[1]  # noqa: E731
    move = {"op": "move_class", "class_id": "Y", "month": "2027-01", "to_date": "2027-02-03"}
    joined = [{"op": "add_student", "class_id": "Y", "month": "2027-01", "student_ids": ["A"]}, move]
    assert more_classes(joined, feb, of) == {"B": 1, "A": 1}, "A joined Y before the move: A arrives in February too"
    left = [{"op": "remove_student", "class_id": "Y", "month": "2027-01", "student_ids": ["B"]}, move]
    assert more_classes(left, feb, of) == {}, "B left Y before the move: nobody arrives"
    assert more_classes(joined, jan, of) == {"A": 0, "B": -1}, "January: A in then out, B out"
    calls.clear()
    more_classes([{"op": "add_class", "date": "2027-03-02", "student_ids": ["A"]}], feb, of)
    assert calls == [], "no move into this month: no other month is read"

"""
MASTER_ENGINEERING_PROMPT.md Part A — data integrity (docs/fixes/PLAN_MASTER_2026-12-13.md).

  Phase 1  one change set = one transaction (records + audit row), reverts are idempotent
Made-up academies only (CLAUDE.md rule 8).
"""
import pytest

from tests.test_absolute_v3_rules import fresh_db  # noqa: F401  (fixture used by h5)
from tests.test_h5_events import MONTH, apply, cls_on, eff, h5, install, stu, weekly  # noqa: F401  (h5 = fixture)


_AUDIT_MARK = {"rowid": 0}


@pytest.fixture(autouse=True)
def _audit_mark(h5):
    """The audit log is append-only (CLAUDE.md rule 6), so the Postgres test database keeps earlier tests' rows:
    each test counts only the rows written after it started (after h5 set up the test database)."""
    from app.storage.database import get_connection, get_db_path
    conn = get_connection(get_db_path())
    try:
        row = conn.execute("SELECT MAX(rowid) AS m FROM audit_logs").fetchone()
        _AUDIT_MARK["rowid"] = (dict(row).get("m") if row else None) or 0
    finally:
        conn.close()
    yield


def _audit_rows(action):
    from app.storage.database import get_connection, get_db_path
    conn = get_connection(get_db_path())
    try:
        return [dict(r) for r in conn.execute("SELECT * FROM audit_logs WHERE action = ? AND rowid > ?",
                                               (action, _AUDIT_MARK["rowid"])).fetchall()]
    finally:
        conn.close()


def _exception(eid):
    from app.storage.database import get_connection, get_db_path
    conn = get_connection(get_db_path())
    try:
        row = conn.execute("SELECT status FROM exception_records WHERE id = ?", (eid,)).fetchone()
        return dict(row) if row else None
    finally:
        conn.close()


def _rec(eid, **extra):
    rec = {"id": eid, "month": MONTH, "date": "2030-03-05", "start_time": "07:00 PM", "coach_id": "COACH ALPHA",
           "class_key": f"2030-03-05_07:00 PM_COACH ALPHA", "action_type": "delete", "affected_student_ids": ["S1"],
           "before": {}, "after": {}, "reason": "test"}
    rec.update(extra)
    return rec


# ── Phase 1: one transaction ──────────────────────────────────────────────────

def test_a_change_set_saves_every_record_and_its_audit_row_or_nothing(h5):
    from app.storage.database import save_exception_records_db
    broken = _rec("EXC_ATOMIC_2")
    del broken["date"]                                   # the second record cannot be written
    with pytest.raises(Exception):
        save_exception_records_db([_rec("EXC_ATOMIC_1"), broken], audit={"action": "ATOMIC_TEST", "month": MONTH})
    assert _exception("EXC_ATOMIC_1") is None, "the first record must not survive a failed change set"
    assert _audit_rows("ATOMIC_TEST") == [], "no audit row for a change set that was not saved"

    save_exception_records_db([_rec("EXC_ATOMIC_1"), _rec("EXC_ATOMIC_2")], audit={"action": "ATOMIC_TEST", "month": MONTH})
    assert _exception("EXC_ATOMIC_1")["status"] == "active" and _exception("EXC_ATOMIC_2")["status"] == "active"
    assert len(_audit_rows("ATOMIC_TEST")) == 1


def test_apply_many_writes_its_audit_row_in_the_same_change(h5):
    students, classes = [stu("S1")], weekly("Tuesday", "07:00 PM", "COACH ALPHA", [stu("S1")])
    install(students, classes)
    c = cls_on(h5, "2030-03-05", "07:00 PM", "COACH ALPHA")
    r = apply(h5, [{"op": "delete_class", "class_id": c["class_id"], "month": MONTH, "date": "2030-03-05", "reason": "test"}])
    assert r.status_code == 200, r.text
    rows = _audit_rows("APPLY_MANY")
    assert len(rows) == 1 and r.json()["exception_ids"][0] in rows[0]["after_json"]


def test_revert_is_idempotent_everywhere(h5):
    from app.storage.database import revert_exception_record_db, save_exception_records_db
    save_exception_records_db([_rec("EXC_R1"), _rec("EXC_R2")])
    assert revert_exception_record_db("EXC_R1") is True
    assert revert_exception_record_db("EXC_R1") is False, "a second revert changes nothing"

    # single revert endpoint: the second call is refused and writes no second audit row
    assert h5.post(f"/api/schedule/exception/EXC_R2/revert?month={MONTH}").status_code == 200
    assert h5.post(f"/api/schedule/exception/EXC_R2/revert?month={MONTH}").status_code == 404
    assert len(_audit_rows("REVERT_EXCEPTION")) == 1

    # revert-many reports what was already reverted
    save_exception_records_db([_rec("EXC_R3")])
    r = h5.post("/api/exceptions/revert-many", json={"exception_ids": ["EXC_R3", "EXC_R1"], "months": [MONTH]})
    assert r.status_code == 200
    assert r.json()["reverted"] == ["EXC_R3"] and r.json()["already_reverted"] == ["EXC_R1"]
    again = h5.post("/api/exceptions/revert-many", json={"exception_ids": ["EXC_R3"], "months": [MONTH]}).json()
    assert again["reverted"] == [] and len(_audit_rows("REVERT_MANY")) == 1, "nothing changed → no audit row"


# ── Phase 2: one student into an existing batch (Part A tests 1 and 2) ─────────

def _move_student(api, sid, src, dst, dry=False):
    return apply(api, [{"op": "move_student", "student_id": sid, "from_class_id": src["class_id"], "to_class_id": dst["class_id"],
                        "month": MONTH, "reason": "Moved into an existing batch"}], dry=dry)


def _count(api, sid):
    return sum(1 for c in eff(api) if sid in c["student_ids"])


def test_part_a_1_a_student_from_an_individual_class_joins_an_existing_batch_untouched(h5):
    a, p, q, r = stu("A"), stu("P"), stu("Q"), stu("R")
    install([a, p, q, r], weekly("Tuesday", "05:00 PM", "COACH ALPHA", [a]) + weekly("Tuesday", "07:00 PM", "COACH BETA", [p, q, r]))
    src = cls_on(h5, "2030-03-12", "05:00 PM", "COACH ALPHA")
    dst = cls_on(h5, "2030-03-12", "07:00 PM", "COACH BETA")
    classes_before, count_before = len(eff(h5)), _count(h5, "A")

    res = _move_student(h5, "A", src, dst)
    assert res.status_code == 200, res.text

    after = eff(h5)
    batch = [c for c in after if c["class_id"] == dst["class_id"]]
    assert len(batch) == 1, "the batch is still there, once"
    b = batch[0]
    assert (b["date"], b["time_slot"], b["coach_name"], b.get("batch_type")) == (dst["date"], dst["time_slot"], dst["coach_name"], dst.get("batch_type"))
    assert sorted(b["student_ids"]) == ["A", "P", "Q", "R"], "appended to the existing roster"
    assert not any(c["class_id"] == src["class_id"] for c in after), "the emptied 5 PM class is cancelled"
    assert not any(c["date"] == "2030-03-12" and c["time_slot"] == "05:00 PM" for c in after), "no class left at 5 PM"
    assert len(after) == classes_before - 1, "no new class was made"
    assert _count(h5, "A") == count_before, "the student keeps the same number of classes"
    # the other weeks are untouched
    assert cls_on(h5, "2030-03-19", "05:00 PM", "COACH ALPHA")["student_ids"] == ["A"]


def test_part_a_2_one_student_of_a_group_joins_a_batch_and_the_group_keeps_the_rest(h5):
    a, b1, b2 = stu("A"), stu("B1"), stu("B2")
    d1, d2, d3, d4 = stu("D1"), stu("D2"), stu("D3"), stu("D4")
    install([a, b1, b2, d1, d2, d3, d4],
            weekly("Tuesday", "05:00 PM", "COACH ALPHA", [a, b1, b2]) + weekly("Tuesday", "07:00 PM", "COACH BETA", [d1, d2, d3, d4]))
    src = cls_on(h5, "2030-03-12", "05:00 PM", "COACH ALPHA")
    dst = cls_on(h5, "2030-03-12", "07:00 PM", "COACH BETA")
    assert _move_student(h5, "A", src, dst).status_code == 200
    s2 = cls_on(h5, "2030-03-12", "05:00 PM", "COACH ALPHA")
    d2_ = cls_on(h5, "2030-03-12", "07:00 PM", "COACH BETA")
    assert s2["class_id"] == src["class_id"] and sorted(s2["student_ids"]) == ["B1", "B2"]
    assert d2_["class_id"] == dst["class_id"] and sorted(d2_["student_ids"]) == ["A", "D1", "D2", "D3", "D4"]
    sched = {x["student_id"]: x for x in h5.get(f"/api/effective-schedule/{MONTH}").json()["student_schedules"]}
    assert sched["A"]["scheduled_classes"] == sched["B1"]["scheduled_classes"], "quota counts stay in step"


def test_move_student_refuses_a_double_enrolment_and_keeps_everything_on_any_failure(h5):
    a, p = stu("A"), stu("P")
    install([a, p], weekly("Tuesday", "05:00 PM", "COACH ALPHA", [a]) + weekly("Tuesday", "07:00 PM", "COACH BETA", [a, p]))
    # A has two classes on the same Tuesday in this made-up month only to prove the double-enrolment guard
    src = cls_on(h5, "2030-03-12", "05:00 PM", "COACH ALPHA")
    dst = cls_on(h5, "2030-03-12", "07:00 PM", "COACH BETA")
    before = eff(h5)
    r = _move_student(h5, "A", src, dst)
    assert r.status_code == 400 and "already in that class" in r.json()["detail"]
    assert eff(h5) == before, "nothing was saved"


def test_reschedule_offers_joining_an_existing_batch_and_its_ops_keep_the_batch(h5):
    a, p, q, r = stu("A"), stu("P"), stu("Q"), stu("R")
    install([a, p, q, r], weekly("Tuesday", "05:00 PM", "COACH ALPHA", [a]) + weekly("Tuesday", "07:00 PM", "COACH BETA", [p, q, r]))
    src = cls_on(h5, "2030-03-12", "05:00 PM", "COACH ALPHA")
    dst = cls_on(h5, "2030-03-12", "07:00 PM", "COACH BETA")
    j = h5.post("/api/v2/reschedule/join", json={"month": MONTH, "class_id": src["class_id"], "class_date": "2030-03-12", "to_date": "2030-03-12"})
    assert j.status_code == 200, j.text
    target = next(c for c in j.json()["classes"] if c["class_id"] == dst["class_id"])
    assert target["ok"] and target["ops"][0]["op"] == "move_student", target
    # the clash card (picking BETA at 7 PM) now offers "join" first
    clash = h5.post("/api/v2/reschedule/clash", json={"month": MONTH, "class_id": src["class_id"], "class_date": "2030-03-12",
                                                      "to_date": "2030-03-12", "to_start": "19:00", "to_coach": "COACH BETA"}).json()
    assert clash["ways"][0]["keep"] == "join"
    assert apply(h5, clash["ways"][0]["ops"]).status_code == 200
    b = cls_on(h5, "2030-03-12", "07:00 PM", "COACH BETA")
    assert b["class_id"] == dst["class_id"] and sorted(b["student_ids"]) == ["A", "P", "Q", "R"]
    assert not any(c["class_id"] == src["class_id"] and c["date"] == "2030-03-12" for c in eff(h5))


# ── Phase 3: deleted classes, restore, undo (Part A tests 3 and 4) ─────────────

def _delete_from_editor(api, c):
    """The ClassEditor's delete (Full Schedule / Day Planner / timetables): one exception record with the class in `before`."""
    r = api.post("/api/schedule/exception/apply", json={
        "month": MONTH, "date": c["date"], "time_slot": c["time_slot"], "coach_name": c["coach_name"], "class_id": c["class_id"],
        "action_type": "delete", "affected_student_ids": c["student_ids"], "before": c, "after": None, "reason": "Deleted by mistake"})
    assert r.status_code == 200, r.text
    return r.json()["exception_id"]


def _sched(api):
    return {x["student_id"]: x for x in api.get(f"/api/effective-schedule/{MONTH}").json()["student_schedules"]}


def _attention_ids(api):
    return {r.get("student_id") for r in api.get(f"/api/effective-schedule/{MONTH}").json().get("attention_records", [])}


def _deleted(api):
    r = api.get(f"/api/deleted-classes?month={MONTH}")
    assert r.status_code == 200, r.text
    return r.json()["classes"]


def _restore(api, eid, **body):
    return api.post(f"/api/deleted-classes/{eid}/restore", json={"month": MONTH, **body})


def test_part_a_3_a_deleted_five_student_batch_is_listed_counted_and_restored_whole(h5):
    five = [stu(f"F{i}") for i in range(1, 6)]
    install(five, weekly("Tuesday", "07:00 PM", "COACH ALPHA", five))
    full = _sched(h5)
    assert all(full[f"F{i}"]["scheduled_classes"] == full[f"F{i}"]["required_classes"] for i in range(1, 6)), "100% to start"
    assert not ({f"F{i}" for i in range(1, 6)} & _attention_ids(h5))
    c = cls_on(h5, "2030-03-12", "07:00 PM", "COACH ALPHA")

    eid = _delete_from_editor(h5, c)
    rows = _deleted(h5)
    assert [r["exception_id"] for r in rows] == [eid]
    assert sorted(rows[0]["student_ids"]) == [f"F{i}" for i in range(1, 6)] and rows[0]["coach_name"] == "COACH ALPHA"
    assert rows[0]["class_id"] == c["class_id"] and rows[0]["restorable"] is True
    assert not any(x["class_id"] == c["class_id"] and x["date"] == "2030-03-12" for x in eff(h5)), "gone from every schedule view"
    after = _sched(h5)
    assert all(after[f"F{i}"]["scheduled_classes"] == full[f"F{i}"]["scheduled_classes"] - 1 for i in range(1, 6))
    assert {f"F{i}" for i in range(1, 6)} <= _attention_ids(h5), "every student is in the Action Center"

    r = _restore(h5, eid)
    assert r.status_code == 200, r.text
    back = cls_on(h5, "2030-03-12", "07:00 PM", "COACH ALPHA")
    assert back["class_id"] == c["class_id"] and sorted(back["student_ids"]) == sorted(c["student_ids"])
    assert _deleted(h5) == [], "no longer listed"
    assert _sched(h5) == full or all(_sched(h5)[f"F{i}"]["scheduled_classes"] == full[f"F{i}"]["scheduled_classes"] for i in range(1, 6))
    assert not ({f"F{i}" for i in range(1, 6)} & _attention_ids(h5)), "cleared from the Action Center by itself"
    # idempotent: a second restore changes nothing
    again = _restore(h5, eid)
    assert again.status_code == 409 and "already restored" in again.json()["detail"]
    assert len([x for x in eff(h5) if x["class_id"] == c["class_id"] and x["date"] == "2030-03-12"]) == 1


def test_part_a_4_an_individual_class_comes_back_through_undo_or_deleted_classes_once(h5):
    a = stu("A", btype="I")
    install([a], weekly("Wednesday", "06:00 PM", "COACH BETA", [a]))
    c = cls_on(h5, "2030-03-13", "06:00 PM", "COACH BETA")
    n = _sched(h5)["A"]["scheduled_classes"]
    # Undo (the revert the toast calls) …
    eid = _delete_from_editor(h5, c)
    assert _sched(h5)["A"]["scheduled_classes"] == n - 1 and "A" in _attention_ids(h5)
    assert h5.post(f"/api/schedule/exception/{eid}/revert?month={MONTH}").status_code == 200
    assert _sched(h5)["A"]["scheduled_classes"] == n and "A" not in _attention_ids(h5) and _deleted(h5) == []
    assert _restore(h5, eid).status_code == 409, "an undone delete cannot be restored a second time"
    # … or Deleted classes
    eid2 = _delete_from_editor(h5, c)
    assert [r["exception_id"] for r in _deleted(h5)] == [eid2]
    assert _restore(h5, eid2).status_code == 200
    assert h5.post(f"/api/schedule/exception/{eid2}/revert?month={MONTH}").status_code == 404, "and Undo after a restore does nothing"
    assert cls_on(h5, "2030-03-13", "06:00 PM", "COACH BETA")["student_ids"] == ["A"] and _sched(h5)["A"]["scheduled_classes"] == n


def test_restore_refuses_a_taken_slot_and_names_students_who_now_clash(h5):
    a, b, x, y = stu("A"), stu("B"), stu("X"), stu("Y")
    install([a, b, x, y], weekly("Thursday", "07:00 PM", "COACH ALPHA", [a, b]) + weekly("Thursday", "05:00 PM", "COACH GAMMA", [x]))
    c = cls_on(h5, "2030-03-14", "07:00 PM", "COACH ALPHA")
    eid = _delete_from_editor(h5, c)
    # A gets another class that day (moved into GAMMA's 5 PM class) → A now clashes; B does not
    other = cls_on(h5, "2030-03-14", "05:00 PM", "COACH GAMMA")
    assert apply(h5, [{"op": "add_student", "class_id": other["class_id"], "month": MONTH, "student_ids": ["A"], "reason": "t"}]).status_code == 200
    r = _restore(h5, eid)
    assert r.status_code == 409 and list(r.json()["conflicts"]["students"]) == ["A"], r.text
    assert not any(x["class_id"] == c["class_id"] and x["date"] == "2030-03-14" for x in eff(h5)), "nothing restored"
    ok = _restore(h5, eid, drop_student_ids=["A"])
    assert ok.status_code == 200, ok.text
    assert cls_on(h5, "2030-03-14", "07:00 PM", "COACH ALPHA")["student_ids"] == ["B"]
    assert sum(1 for x in eff(h5) if x["date"] == "2030-03-14" and "A" in x["student_ids"]) == 1, "A keeps exactly one class"

    # the slot itself taken: a new class for ALPHA at 7 PM → refused, nothing changed
    c2 = cls_on(h5, "2030-03-21", "07:00 PM", "COACH ALPHA")
    eid2 = _delete_from_editor(h5, c2)
    added = apply(h5, [{"op": "add_class", "date": "2030-03-21", "start_time": "07:00 PM", "coach": "COACH ALPHA",
                         "student_ids": ["Y"], "reason": "t"}])
    assert added.status_code == 200, added.text
    before = eff(h5)
    blocked = _restore(h5, eid2)
    assert blocked.status_code == 409 and blocked.json()["conflicts"]["class"], blocked.text
    assert eff(h5) == before and [r["exception_id"] for r in _deleted(h5)] == [eid2], "nothing changed; still listed"
    assert _deleted(h5)[0]["restorable"] is False


def test_deleted_records_restore_runs_once_and_never_invents_a_coach(h5):
    """The other restore list (students, trainers, batches): a second Restore is refused, and a coach without a saved copy
    is not brought back with made-up levels."""
    from app.storage.database import get_deleted_records_db, save_deleted_record_db
    save_deleted_record_db({"record_id": "rec_batch_1", "record_type": "batch", "record_name": "Batch Zeta",
                            "deletion_scope": "archive", "deleted_at": "2030-02-20T10:00:00", "deleted_by": "Test",
                            "data": {"batch_id": "B_ZETA", "batch_name": "Batch Zeta", "student_ids": []}})
    first = h5.post("/api/deleted-records/rec_batch_1/restore")
    assert first.status_code == 200, first.text
    again = h5.post("/api/deleted-records/rec_batch_1/restore")
    assert again.status_code == 409 and "already restored" in again.json()["detail"]

    save_deleted_record_db({"record_id": "rec_coach_1", "record_type": "coach", "record_name": "COACH GHOST",
                            "deletion_scope": "archive", "deleted_at": "2030-02-20T10:00:00", "deleted_by": "Test"})
    r = h5.post("/api/deleted-records/rec_coach_1/restore")
    assert r.status_code == 400
    scope = next(x for x in get_deleted_records_db() if x["record_id"] == "rec_coach_1")["deletion_scope"]
    assert scope == "archive", "a refused restore leaves the record restorable"


def _set_student_status(sid, **fields):
    """What the Clevermate view hands the engine after a soft delete / restore (scheduler.students: past → LEFT)."""
    from app.storage.database import get_connection, get_db_path, save_single_student_db
    import json
    conn = get_connection(get_db_path())
    try:
        rec = json.loads(conn.execute("SELECT data_json FROM students WHERE student_id = ?", (sid,)).fetchone()["data_json"])
    finally:
        conn.close()
    for k, v in fields.items():
        if v is None:
            rec.pop(k, None)
        else:
            rec[k] = v
    save_single_student_db(rec)


def test_part_a_5_a_deleted_student_round_trips_classes_quota_and_action_center(h5):
    """Part A test 5, engine half (the database half is web/scripts/db/studentSoftDelete.test.ts): a deleted student is
    read as Left on the delete day — past classes stay, later ones go, no Action Center entry — and Restore gives back
    exactly the classes, counts and Action Center state of before. Nothing in baselines or exception records changes."""
    from app.storage.database import get_exception_records_db
    d1, d2 = stu("D1"), stu("D2")
    install([d1, d2], weekly("Monday", "06:00 PM", "COACH ALPHA", [d1, d2]))
    before_classes = sorted((c["date"], c["class_id"], tuple(sorted(c["student_ids"]))) for c in eff(h5))
    before_sched = _sched(h5)["D1"]
    before_attention = _attention_ids(h5)
    before_records = len(get_exception_records_db(MONTH, status=None))
    mondays = sorted({c["date"] for c in eff(h5)})
    cut = mondays[2]                                   # deleted on the third Monday

    _set_student_status("D1", status="LEFT", left_date=cut)
    mine = sorted(c["date"] for c in eff(h5) if "D1" in c["student_ids"])
    assert mine == mondays[:2], "classes before the delete day stay as history, later ones drop"
    assert all("D2" in c["student_ids"] for c in eff(h5)), "the classmate keeps every class"
    assert "D1" not in _attention_ids(h5), "a deleted student is not 'missing classes' in the Action Center"
    assert len(get_exception_records_db(MONTH, status=None)) == before_records, "a delete writes no exception record"

    _set_student_status("D1", status="ACTIVE", left_date=None)
    assert sorted((c["date"], c["class_id"], tuple(sorted(c["student_ids"]))) for c in eff(h5)) == before_classes
    after_sched = _sched(h5)["D1"]
    assert (after_sched["scheduled_classes"], after_sched["required_classes"]) == (before_sched["scheduled_classes"], before_sched["required_classes"])
    assert _attention_ids(h5) == before_attention


def test_a_class_whose_every_student_was_deleted_is_gone_after_the_delete_day(h5):
    """Owner 2026-12-20: after every student was deleted, the Schedule pages showed 0 students but still drew the
    month's classes in the charts (class counts per day, per hour). A baseline class whose students all left or were
    deleted is dropped from that day on (its coach is free), exactly as a changed class already was; the classes
    before the delete day stay as history. Restore brings every class back."""
    d1, d2 = stu("D1"), stu("D2")
    install([d1, d2], weekly("Monday", "06:00 PM", "COACH ALPHA", [d1]) + weekly("Tuesday", "06:00 PM", "COACH BETA", [d1, d2]))
    before = sorted((c["date"], c["class_id"]) for c in eff(h5))
    mondays = sorted({c["date"] for c in eff(h5) if c["coach_name"] == "COACH ALPHA"})
    tuesdays = sorted({c["date"] for c in eff(h5) if c["coach_name"] == "COACH BETA"})
    cut = mondays[2]

    _set_student_status("D1", status="LEFT", left_date=cut)
    alpha = sorted(c["date"] for c in eff(h5) if c["coach_name"] == "COACH ALPHA")
    assert alpha == mondays[:2], "D1's own class is gone from the delete day on"
    assert sorted(c["date"] for c in eff(h5) if c["coach_name"] == "COACH BETA") == tuesdays, "D2 keeps the shared class"

    _set_student_status("D2", status="LEFT", left_date=cut)
    after = eff(h5)
    assert all(c["date"] < cut for c in after), "nobody is left in any class after the delete day"
    assert all(c["student_ids"] for c in after), "no class without students is counted or drawn"
    r = h5.get(f"/api/effective-schedule/{MONTH}").json()
    assert r["total_classes"] == len(after)

    _set_student_status("D1", status="ACTIVE", left_date=None)
    _set_student_status("D2", status="ACTIVE", left_date=None)
    assert sorted((c["date"], c["class_id"]) for c in eff(h5)) == before, "restore brings every class back"

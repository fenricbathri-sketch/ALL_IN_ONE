"""
The master batch editor (POST /api/master/batches), full fix 2026-12-23:
  CUST-02  changing a batch's type re-checks the students who stay in it: a student of another type is refused before anything is
           written (an old mismatch is still allowed on an edit that keeps the type, as before; an alias of the same type is no change)
  CUST-03  a student removed from the batch no longer points at it, a renamed batch's students carry the new name, and a student whose
           record points at another batch is left alone. Checked again from storage (a fresh read), not only in memory.
Made-up students only, on the throw-away test database.
"""
from app.storage.database import load_master_batches_db, load_master_data_db, save_single_batch_db
from tests.test_absolute_v3_rules import api, fresh_db, install_absolute, student  # noqa: F401


def _batch(api, **over):
    body = {"batch_id": "BAT_E", "batch_name": "GBN1-07", "batch_type": "G", "level": "Beginner 1", "capacity_max": 8,
            "student_ids": ["E1", "E2"], "remove_from_other_batches": True, **over}
    return api.post("/api/master/batches", json=body)


def _stored_batch(bid="BAT_E"):
    return next(b for b in load_master_batches_db() if b["batch_id"] == bid)


def _stored_student(sid):
    return next(s for s in load_master_data_db()["students"] if s["student_id"] == sid)


def _setup():
    people = [student("E1", "Beginner 1"), student("E2", "Beginner 1"), student("E3", "Beginner 1"), student("I1", "Beginner 1", batch_type="I")]
    install_absolute(people, [])


def test_cust02_a_type_change_rechecks_the_students_who_stay(api):
    _setup()
    assert _batch(api).status_code == 200
    bad = _batch(api, batch_type="I", capacity_max=1, student_ids=["E1"])
    assert bad.status_code == 400 and "E1" in bad.json()["detail"], bad.text
    kept = _stored_batch()
    assert kept["batch_type"] == "G" and kept["student_ids"] == ["E1", "E2"]       # nothing written
    assert _stored_student("E1")["batch_type"] == "G"                              # no silent conversion
    # the same type under another spelling is no change: allowed
    assert _batch(api, batch_type="g").status_code == 200
    # an empty batch may change type
    assert _batch(api, batch_id="BAT_EMPTY", batch_name="GBN1-08", student_ids=[]).status_code == 200
    assert _batch(api, batch_id="BAT_EMPTY", batch_name="GBN1-08", batch_type="I", capacity_max=1, student_ids=[]).status_code == 200
    # removing the mismatched student while changing the type is fine
    assert _batch(api, batch_id="BAT_EMPTY", batch_name="GBN1-08", batch_type="I", capacity_max=1, student_ids=["I1"]).status_code == 200


def test_cust02_an_old_mismatch_still_passes_an_edit_that_keeps_the_type(api):
    _setup()
    save_single_batch_db({"batch_id": "BAT_OLD", "batch_name": "GBN1-09", "batch_type": "G", "level": "Beginner 1",
                          "student_ids": ["E1", "I1"], "students": [], "capacity_max": 8})
    res = _batch(api, batch_id="BAT_OLD", batch_name="GBN1-09", notes="renamed nothing", student_ids=["E1", "I1"])
    assert res.status_code == 200, res.text
    new_one = _batch(api, batch_id="BAT_OLD", batch_name="GBN1-09", student_ids=["E1", "I1", "E2"])
    assert new_one.status_code == 200, new_one.text                              # E2 is a G student: fine


def test_cust03_removed_members_let_go_and_a_rename_reaches_the_students(api):
    _setup()
    assert _batch(api, student_ids=["E1", "E2", "E3"]).status_code == 200
    for sid in ("E1", "E2", "E3"):
        assert _stored_student(sid)["assigned_batch_id"] == "BAT_E"
    # E3 is moved to another batch first: its record then points there
    assert _batch(api, batch_id="BAT_F", batch_name="GBN1-10", student_ids=["E3"]).status_code == 200
    assert _stored_student("E3")["assigned_batch_id"] == "BAT_F"
    # remove E2 and rename the batch in one save
    assert _batch(api, batch_name="GBN1-11", student_ids=["E1"]).status_code == 200
    e1, e2, e3 = (_stored_student(s) for s in ("E1", "E2", "E3"))
    assert (e1["assigned_batch_id"], e1["batch"]) == ("BAT_E", "GBN1-11")          # retained: the new name
    assert not e2.get("assigned_batch_id") and e2.get("batch") != "GBN1-07"       # removed: no longer points here
    assert e3["assigned_batch_id"] == "BAT_F"                                      # another batch's student: untouched
    assert _stored_batch()["student_ids"] == ["E1"]
    # the same save again changes nothing more; an empty roster lets the last one go
    assert _batch(api, batch_name="GBN1-11", student_ids=["E1"]).status_code == 200
    assert _batch(api, batch_name="GBN1-11", student_ids=[]).status_code == 200
    assert not _stored_student("E1").get("assigned_batch_id")


# ── CUST-04 / CUST-05 (full fix 2026-12-23): capacity from the batch type, and a fixed trainer who teaches the level ─────
import pytest  # noqa: E402

from app.storage.database import save_single_coach_db  # noqa: E402


@pytest.fixture
def custom(api):
    """The made-up academy (types SOLO 1-1, P 2-2, POD 3-5, M 4-6, BIG 6-12; levels 1-12; 8 trainers)."""
    import app.main as main
    from app.clevermate_config import build_clevermate_config
    from tests.made_up_academy import coaches, document
    old = main.CURRENT_CONFIG
    staff = coaches()
    main.set_current_config(build_clevermate_config(document(levels={9: {"active": False}}), staff))
    for c in staff:
        save_single_coach_db(c)
    people = [student(f"P{n}", "Level 3", batch_type="POD") for n in range(1, 8)] + [student(f"B{n}", "Level 3", batch_type="BIG") for n in range(1, 3)]
    install_absolute(people, [])
    yield api
    main.set_current_config(old)


def _save(api, **over):
    body = {"batch_id": "BAT_C", "batch_name": "Pod three", "batch_type": "POD", "level": "Level 3", "student_ids": ["P1"], **over}
    return api.post("/api/master/batches", json=body)


def test_cust04_omitted_or_null_capacity_comes_from_the_type(custom):
    r = _save(custom)
    assert r.status_code == 200, r.text                    # before: max defaulted to 8 > 5 and was refused
    assert (_stored_batch("BAT_C")["capacity_min"], _stored_batch("BAT_C")["capacity_max"]) == (3, 5)
    r = _save(custom, batch_id="BAT_BIG", batch_name="Hall one", batch_type="BIG", student_ids=["B1"], capacity_min=None, capacity_max=None)
    assert r.status_code == 200, r.text
    assert (_stored_batch("BAT_BIG")["capacity_min"], _stored_batch("BAT_BIG")["capacity_max"]) == (6, 12)   # before: 1 and 8
    r = _save(custom, batch_id="BAT_SOLO", batch_name="Solo one", batch_type="SOLO", student_ids=[])
    assert r.status_code == 200, r.text
    assert (_stored_batch("BAT_SOLO")["capacity_min"], _stored_batch("BAT_SOLO")["capacity_max"]) == (1, 1)


def test_cust04_explicit_values_are_checked_not_replaced(custom):
    for bad, word in [({"capacity_max": 0}, "Maximum"), ({"capacity_min": 0}, "Minimum"), ({"capacity_min": -2}, "Minimum"),
                      ({"capacity_min": 5, "capacity_max": 4}, "more than"), ({"capacity_max": 6}, "at most 5")]:
        r = _save(custom, **bad)
        assert r.status_code == 400 and word in r.json()["detail"], (bad, r.text)
    assert not any(b["batch_id"] == "BAT_C" for b in load_master_batches_db()), "nothing written"
    assert _save(custom, capacity_min=3, capacity_max=4).status_code == 200
    assert (_stored_batch("BAT_C")["capacity_min"], _stored_batch("BAT_C")["capacity_max"]) == (3, 4)
    full = _save(custom, capacity_max=4, student_ids=["P1", "P2", "P3", "P4", "P5"])
    assert full.status_code == 400 and "do not fit" in full.json()["detail"]
    # a batch below its minimum is allowed (a warning on the page), unlike an invalid setting
    assert _save(custom, capacity_min=3, capacity_max=4, student_ids=["P1"]).status_code == 200
    # enrolment through the members endpoint keeps the saved maximum
    more = custom.post("/api/master/batches/BAT_C/members", json={"add": ["P2", "P3", "P4", "P5"]})
    assert more.status_code == 400, more.text


def test_cust05_the_fixed_trainer_must_teach_the_level_when_either_changes(custom):
    ok = _save(custom, fixed_trainer="TRAINER1")                     # TRAINER1 teaches levels 1-6
    assert ok.status_code == 200, ok.text
    moved = _save(custom, level="Level 8", fixed_trainer="TRAINER1")   # Level 8 is not one of TRAINER1's
    assert moved.status_code == 400 and "TRAINER1" in moved.json()["detail"], moved.text
    assert _stored_batch("BAT_C")["level"] == "Level 3", "nothing written"
    assert _save(custom, level="Level 8", fixed_trainer="Unassigned").status_code == 200
    unknown = _save(custom, fixed_trainer="NOBODY AT ALL", level="Level 8")
    assert unknown.status_code == 400 and "NOBODY AT ALL" in unknown.json()["detail"]
    assert _save(custom, level="Level 8", fixed_trainer="TRAINER2").status_code == 200      # TRAINER2 teaches 4-9
    # the coach is made inactive while the form is open
    import app.main as main
    from tests.made_up_academy import coaches
    gone = next(c for c in coaches() if c["coach_name"] == "TRAINER2")
    save_single_coach_db({**gone, "is_active": False})
    main.ACTIVE_DATA.clear()
    same = _save(custom, fixed_trainer="TRAINER2", level="Level 8", notes="only the notes change")
    assert same.status_code == 200, "an unrelated edit keeps the saved choice (history)"
    assert _stored_batch("BAT_C")["fixed_trainer"] == "TRAINER2"
    picked = _save(custom, fixed_trainer="TRAINER2", level="Level 4")
    assert picked.status_code == 400 and "not an active coach" in picked.json()["detail"], picked.text
    assert _stored_batch("BAT_C")["level"] == "Level 8"


def test_cust05_an_unrelated_edit_keeps_a_historical_trainer_and_a_removed_level_is_refused(custom):
    assert _save(custom, fixed_trainer="TRAINER1").status_code == 200
    import app.main as main
    from tests.made_up_academy import coaches
    t1 = next(c for c in coaches() if c["coach_name"] == "TRAINER1")
    save_single_coach_db({**t1, "levels_handled": ["Level 1"], "qualified_levels_priority": {"Level 1": 1}})
    main.ACTIVE_DATA.clear()
    again = _save(custom, fixed_trainer="TRAINER1", notes="only the notes change")
    assert again.status_code == 200, again.text
    assert _stored_batch("BAT_C")["fixed_trainer"] == "TRAINER1"
    removed = _save(custom, batch_id="BAT_L9", batch_name="Nine", level="Level 9")
    assert removed.status_code == 400 and "Level 9" in removed.json()["detail"], removed.text

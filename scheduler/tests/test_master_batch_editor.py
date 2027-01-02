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


# ── Two people, one batch (2027-01-02): only what the form changed is saved, and the same field changed by somebody else asks first ──
# `seen` = the changed fields and what each was when the form opened. The form always sends all its values, as the page does.

def _page(batch, seen, **over):
    """The body of People → Batches: everything the form shows, and the changed fields by name."""
    keys = ("batch_id", "batch_name", "batch_type", "level", "capacity_min", "capacity_max", "fixed_trainer", "weekly_slots", "student_ids", "notes")
    return {**{k: batch.get(k) for k in keys}, "remove_from_other_batches": True, **over, "seen": {k: batch.get(k) for k in seen}}


def _edit(api, batch, seen, **over):
    return api.post("/api/master/batches", json=_page(batch, seen, **over))


def _asked(res):
    """The values of now that come with the question."""
    assert res.status_code == 409, res.text
    detail = res.json()["detail"]
    assert detail["code"] == "stale" and "Nothing was saved" in detail["message"], detail
    return detail["current"]


def test_two_people_different_fields_are_both_kept_and_the_same_field_asks(custom):
    assert _save(custom, student_ids=["P1", "P2"], notes="old").status_code == 200
    opened = _stored_batch("BAT_C")
    assert _edit(custom, opened, ["notes"], notes="theirs").status_code == 200
    # another field: both stay, although this form still shows the old note
    assert _edit(custom, opened, ["student_ids"], student_ids=["P1", "P2", "P3"]).status_code == 200
    now = _stored_batch("BAT_C")
    assert (now["notes"], now["student_ids"]) == ("theirs", ["P1", "P2", "P3"])
    # the same field: nothing is saved, the value of now comes back
    assert _asked(_edit(custom, opened, ["student_ids"], student_ids=["P1"])) == {"student_ids": ["P1", "P2", "P3"]}
    assert _asked(_edit(custom, opened, ["notes", "student_ids"], notes="mine", student_ids=["P1", "P2", "P3"])) == {"notes": "theirs"}
    assert _stored_batch("BAT_C") == now
    # "Keep mine": compared with the value the form knows now
    assert _edit(custom, {**opened, "student_ids": now["student_ids"]}, ["student_ids"], student_ids=["P1"]).status_code == 200
    assert _stored_batch("BAT_C")["student_ids"] == ["P1"]
    assert not _stored_student("P3").get("assigned_batch_id")


def test_two_people_a_repeated_save_and_another_spelling_are_no_conflict(custom):
    assert _save(custom, student_ids=["P1", "P2"], capacity_min=3, capacity_max=4).status_code == 200
    opened = _stored_batch("BAT_C")
    sizes = ["batch_type", "capacity_min", "capacity_max"]
    change = dict(batch_name="Pod  four ", student_ids=["P2", "P1", "P3"], capacity_min=None, capacity_max=None)   # an empty size = the type's own
    for _ in range(2):                                                          # the second one: the answer of the first was lost
        r = _edit(custom, opened, ["batch_name", "student_ids", *sizes], **change)
        assert r.status_code == 200, r.text
    now = _stored_batch("BAT_C")
    assert (now["batch_name"], now["capacity_min"], now["capacity_max"]) == ("Pod four", 3, 5)
    # the same students in another order, and the type's own size written as a number
    assert _edit(custom, opened, ["student_ids", *sizes], student_ids=["P3", "P2", "P1"], capacity_min=3, capacity_max=5).status_code == 200


def test_two_people_what_belongs_together_is_answered_together(custom):
    assert _save(custom, student_ids=[], capacity_min=3, capacity_max=4).status_code == 200
    opened = _stored_batch("BAT_C")
    sizes = ["batch_type", "capacity_min", "capacity_max"]
    assert _edit(custom, opened, sizes, batch_type="BIG", capacity_min=None, capacity_max=None).status_code == 200
    assert _asked(_edit(custom, opened, sizes, capacity_max=5)) == {"batch_type": "BIG", "capacity_min": 6, "capacity_max": 12}
    # the level and its fixed trainer: one of them changed = both come
    assert _edit(custom, opened, ["level", "fixed_trainer"], level="Level 4").status_code == 200
    assert _asked(_edit(custom, opened, ["level", "fixed_trainer"], level="Level 5")) == {"level": "Level 4", "fixed_trainer": "Unassigned"}


def test_two_people_a_refusal_caused_by_the_other_one_asks_instead(custom):
    assert _save(custom, student_ids=["P1"], capacity_min=1, capacity_max=5).status_code == 200
    opened = _stored_batch("BAT_C")
    assert _edit(custom, opened, ["batch_type", "capacity_min", "capacity_max"], capacity_max=2).status_code == 200
    # this form still shows "at most 5": three students are refused only because of the other person's 2
    three = dict(student_ids=["P1", "P2", "P3"])
    assert _asked(_edit(custom, opened, ["student_ids"], **three)) == {"batch_type": "POD", "capacity_min": 1, "capacity_max": 2}
    assert _stored_batch("BAT_C")["student_ids"] == ["P1"]
    # with the 2 in the form it is an ordinary refusal
    plain = _edit(custom, {**opened, "capacity_max": 2}, ["student_ids"], **three)
    assert plain.status_code == 400 and "do not fit" in plain.json()["detail"]
    # "Keep mine": the 5 goes back in, with the students
    both = _edit(custom, {**opened, "capacity_max": 2}, ["student_ids", "batch_type", "capacity_min", "capacity_max"], capacity_max=5, **three)
    assert both.status_code == 200, both.text
    assert (_stored_batch("BAT_C")["capacity_max"], _stored_batch("BAT_C")["student_ids"]) == (5, ["P1", "P2", "P3"])


def test_two_people_a_student_taken_by_another_batch_is_never_pulled_back(custom):
    assert _save(custom, student_ids=["P1", "P2"]).status_code == 200
    opened = _stored_batch("BAT_C")
    assert _save(custom, batch_id="BAT_D", batch_name="Pod next", student_ids=["P2"], remove_from_other_batches=True).status_code == 200
    assert _stored_batch("BAT_C")["student_ids"] == ["P1"]
    assert _edit(custom, opened, ["notes"], notes="only the note").status_code == 200
    assert (_stored_batch("BAT_C")["student_ids"], _stored_batch("BAT_D")["student_ids"]) == (["P1"], ["P2"])
    assert _stored_student("P2")["assigned_batch_id"] == "BAT_D"
    assert _asked(_edit(custom, opened, ["student_ids"], student_ids=["P1", "P2", "P3"])) == {"student_ids": ["P1"]}


def test_two_people_an_edit_keeps_what_the_form_does_not_show(custom):
    assert _save(custom, student_ids=["P1"], schedule_timings="Mon 6 PM").status_code == 200
    save_single_batch_db({**_stored_batch("BAT_C"), "kept": "yes"})
    assert _edit(custom, _stored_batch("BAT_C"), ["student_ids"], student_ids=[]).status_code == 200
    now = _stored_batch("BAT_C")
    assert (now["schedule_timings"], now["kept"], now["student_ids"], now["students"], now["student_count"]) == ("Mon 6 PM", "yes", [], [], 0)
    assert "seen" not in now and "is_new" not in now
    # a field that is named but not sent was not changed: never replaced by an empty value
    assert _edit(custom, now, ["student_ids"], student_ids=["P1"]).status_code == 200
    r = custom.post("/api/master/batches", json={"batch_id": "BAT_C", "batch_name": "Pod three", "seen": {"student_ids": ["P1"], "notes": ""}})
    assert r.status_code == 200 and _stored_batch("BAT_C")["student_ids"] == ["P1"], r.text


def test_two_people_an_archived_batch_does_not_come_back_by_a_save(custom):
    assert _save(custom).status_code == 200
    opened = _stored_batch("BAT_C")
    assert custom.delete("/api/master/batches/BAT_C?scope=archive").status_code == 200
    gone = _edit(custom, opened, ["notes"], notes="late")
    assert gone.status_code == 409 and "archived meanwhile" in gone.json()["detail"], gone.text
    assert not any(b["batch_id"] == "BAT_C" for b in load_master_batches_db())
    # nor does a new batch take its ID
    taken = _save(custom, is_new=True)
    assert taken.status_code == 409 and "archived" in taken.json()["detail"], taken.text


def test_two_people_a_new_batch_never_takes_the_place_of_another(custom):
    assert _save(custom, is_new=True).status_code == 200
    assert _save(custom, is_new=True).status_code == 200                         # the same Save once more
    other = _save(custom, is_new=True, batch_name="Pod other", student_ids=["P2"])
    assert other.status_code == 409 and "already used by Pod three" in other.json()["detail"], other.text
    assert (_stored_batch("BAT_C")["batch_name"], _stored_batch("BAT_C")["student_ids"]) == ("Pod three", ["P1"])
    assert "is_new" not in _stored_batch("BAT_C")


def test_without_seen_the_whole_batch_is_written_as_before(custom):
    assert _save(custom, student_ids=["P1", "P2"], notes="old", schedule_timings="Mon 6 PM").status_code == 200
    assert _save(custom, student_ids=["P1"]).status_code == 200                  # a window opened before the update
    now = _stored_batch("BAT_C")
    assert (now["student_ids"], now["notes"], now["schedule_timings"]) == (["P1"], "", "")


def test_recent_changes_names_the_batch_as_it_is_saved(custom):
    from app.storage.database import get_activity_db
    assert _save(custom, student_ids=["P1"]).status_code == 200
    opened = _stored_batch("BAT_C")
    assert _edit(custom, opened, ["batch_name"], batch_name="Pod renamed").status_code == 200
    assert _edit(custom, opened, ["notes"], notes="x").status_code == 200        # this form still shows the old name
    newest = get_activity_db(limit=1)[0]
    assert newest["title"] == "Batch saved: Pod renamed" and "typed" not in (newest["detail"] or "")

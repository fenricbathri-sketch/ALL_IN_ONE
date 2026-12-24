"""
Owner 2026-12-20: "some students have two bookings on one day; that is supposed to not happen."

Cause: Build saves a new plan for the month, but the changes made earlier (Action Center "add a class", "add to a class")
stayed switched on, so the live view put them on top of the new plan. Owner's rule: Build sets aside only the earlier
changes that CLASH with the new plan (they give a student a second class that day, or no longer find their class), in one
audited step, from today on; make-ups and every other change stay. The same check runs as a dry-run / apply repair.
"""
from collections import Counter

from tests.test_absolute_v3_rules import fresh_db  # noqa: F401
from tests.test_scratch_academy import build, client, fill  # noqa: F401

MONTH = "2027-01"


def _change(cid, action, date, time, coach, sids, before=None, **after):
    from app.storage.database import save_exception_record_db
    save_exception_record_db({"id": cid, "month": MONTH, "date": date, "start_time": time, "coach_id": coach,
                              "class_key": f"{date}||{time}||{coach}", "action_type": action, "affected_student_ids": sids,
                              "before": dict(before or {}), "after": after, "subtype": "normal_assignment", "reason": "test",
                              "created_by": "t", "status": "active"})


def _status(cid):
    from app.storage.database import get_exception_records_db
    return next(e["status"] for e in get_exception_records_db(MONTH, status=None) if e["id"] == cid)


def _doubles(client):  # noqa: F811
    eff = client.get(f"/api/effective-schedule?month={MONTH}").json()
    days = Counter((sid, c["date"]) for c in eff["scheduled_classes"] for sid in c.get("student_ids", []))
    return {k: n for k, n in days.items() if n > 1}


def _setup(client, monkeypatch):  # noqa: F811
    monkeypatch.setenv("MK_FAKE_NOW", "2026-12-01T09:00:00")
    fill()
    first = build(client, MONTH)
    c = next(c for c in first["scheduled_classes"] if c.get("student_ids") and c.get("date", "") >= f"{MONTH}-05")
    sid, day, coach = c["student_ids"][0], c["date"], c["coach_name"]
    sunday = next(f"{MONTH}-{d:02d}" for d in range(4, 31) if __import__("datetime").date(2027, 1, d).weekday() == 6)
    level, bt = c.get("student_level"), c.get("batch_type")
    # 1. an Action Center fix accepted before the rebuild: a second class for the student on a day the plan already has one
    _change("EXC_DUP", "add", day, "08:00 PM", coach, [sid], student_level=level, batch_type=bt)
    # 2. a make-up on a Sunday (no regular class then): keeps working, must stay
    _change("EXC_SUNDAY", "add", sunday, "10:00 AM", coach, [sid], student_level=level, batch_type=bt,
            compensation_for={sid: {"missed_date": "2026-12-02"}})
    # 3. "add to a class" that no longer finds its class: does nothing, is set aside
    _change("EXC_DEAD", "add_student", day, "07:30 AM", "NOBODY", [sid])
    return sid, day


def test_a_rebuild_sets_aside_earlier_changes_that_clash_with_the_new_plan(client, monkeypatch):  # noqa: F811
    from app.storage.database import get_audit_logs_db
    sid, day = _setup(client, monkeypatch)
    # the audit log is append-only: on the Postgres test database earlier runs' rows stay, so count only this test's rows
    earlier = {a["id"] for a in get_audit_logs_db(MONTH) if a["action"] == "SET_ASIDE_CLASHING_CHANGES"}
    ours = lambda: [a for a in get_audit_logs_db(MONTH) if a["action"] == "SET_ASIDE_CLASHING_CHANGES" and a["id"] not in earlier]
    # a holiday cancel that finds no class (a rebuild leaves holidays out): never set aside, it still counts the class owed
    _change("EXC_HOLIDAY", "delete", day, "07:00 AM", "NOBODY", [], holiday={"id": "h1", "name": "Festival"})
    assert _doubles(client) == {(sid, day): 2}, "before the fix: the old change sits on top of the plan"

    again = build(client, MONTH)
    assert _doubles(client) == {}, "a student never has two classes on one day after Build"
    assert (_status("EXC_DUP"), _status("EXC_DEAD"), _status("EXC_SUNDAY"), _status("EXC_HOLIDAY")) == ("reverted", "reverted", "active", "active")
    aside = again["changes_set_aside"]
    assert aside["count"] == 2 and {i["exception_id"] for i in aside["items"]} == {"EXC_DUP", "EXC_DEAD"}
    assert all(i["text"] for i in aside["items"]), "each one says why, in plain words"
    rows = ours()
    assert len(rows) == 1 and sorted(rows[0]["after"]["changes_set_aside"]) == ["EXC_DEAD", "EXC_DUP"]

    assert build(client, MONTH)["changes_set_aside"]["count"] == 0, "nothing left to set aside: no second audit row"
    assert len(ours()) == 1


def test_the_repair_lists_first_and_changes_only_on_apply(client, monkeypatch):  # noqa: F811
    sid, day = _setup(client, monkeypatch)
    dry = client.post("/api/schedule/clashing-changes", json={"month": MONTH, "apply": False})
    assert dry.status_code == 200, dry.text
    assert dry.json()["count"] == 2 and dry.json()["applied"] is False
    assert _status("EXC_DUP") == "active" and _doubles(client), "a dry run changes nothing"

    done = client.post("/api/schedule/clashing-changes", json={"month": MONTH, "apply": True, "user": "Owner"}).json()
    assert done["count"] == 2 and done["applied"] is True
    assert _doubles(client) == {} and _status("EXC_SUNDAY") == "active"
    assert client.post("/api/schedule/clashing-changes", json={"month": MONTH, "apply": True}).json()["count"] == 0


def test_tournaments_make_ups_and_shared_changes_are_left_for_the_admin(client, monkeypatch):  # noqa: F811
    """Review 2026-12-21: a tournament is not a class (and its record holds every player), a make-up is counted as booked
    by the Holidays / Absences records, and a change shared with a student who does not clash would take that student's
    class away too. Build never sets these aside: it lists them as left (the Action Center shows the clash)."""
    sid, day = _setup(client, monkeypatch)
    eff = client.get(f"/api/effective-schedule?month={MONTH}").json()["scheduled_classes"]
    mine = next(c for c in eff if sid in c.get("student_ids", []) and c["date"] == day and not c.get("exception_id"))
    other = "ZZ_TEST_OTHER"     # a second student in the change with no class that day (the small academy has none free)
    coach, level, bt = mine["coach_name"], mine.get("student_level"), mine.get("batch_type")
    _change("EXC_TOURN", "add", day, "09:00 AM", coach, [sid], tournament={"label": "District open", "kind": "grand"})
    _change("EXC_MAKEUP", "add", day, "09:00 PM", coach, [sid], student_level=level, batch_type=bt,
            compensation_for={sid: {"date": f"{MONTH}-04"}})
    _change("EXC_SHARED", "add", day, "06:30 AM", coach, [sid, other], student_level=level, batch_type=bt)

    res = build(client, MONTH)
    got = res["changes_set_aside"]
    assert {i["exception_id"] for i in got["items"]} == {"EXC_DUP", "EXC_DEAD"}
    assert {i["exception_id"]: i["reason"] for i in got["left"]} == {"EXC_MAKEUP": "make_up", "EXC_SHARED": "shared"}
    assert all("Not set aside" in i["text"] for i in got["left"])
    assert [_status(x) for x in ("EXC_TOURN", "EXC_MAKEUP", "EXC_SHARED")] == ["active"] * 3
    assert [_status(x) for x in ("EXC_DUP", "EXC_DEAD")] == ["reverted"] * 2


def test_past_days_are_history_and_never_touched(client, monkeypatch):  # noqa: F811
    sid, day = _setup(client, monkeypatch)
    monkeypatch.setenv("MK_FAKE_NOW", f"{MONTH}-28T09:00:00")
    r = client.post("/api/schedule/clashing-changes", json={"month": MONTH, "apply": True}).json()
    assert r["count"] == 0 and _status("EXC_DUP") == "active", "a clash before today stays (attendance may be marked)"


# ── SCH-01 (2026-12-23): a change other records depend on is never set aside on its own ─────────────────────────────

def _eff(client):  # noqa: F811
    return client.get(f"/api/effective-schedule?month={MONTH}").json()


def _cls(client, class_id):  # noqa: F811
    return next((c for c in _eff(client)["scheduled_classes"] if c.get("class_id") == class_id), None)


def _free_student(client, day, but):  # noqa: F811
    """A made-up newcomer with no class that day: the small academy teaches everyone on the same weekdays, so the newcomer
    is free only on Tuesdays to Thursdays (the admin puts them in a class on another day by hand)."""
    from app.storage.database import save_single_student_db
    from tests.test_clevermate_profile import DAYS
    from tests.test_scratch_academy import pupil
    level = int(str(_cls(client, "CLS_EXC_DUP").get("student_level") or "Level 1").split()[-1])
    rec = pupil("ZZ900", level, availability={d: ["17:00-21:00"] for d in DAYS[1:4]})
    for d, f in zip(DAYS, ["mon_pref", "tue_pref", "wed_pref", "thu_pref", "fri_pref", "sat_pref", "sun_pref"]):
        rec[f] = "Available" if d in DAYS[1:4] else "Not Available"
    save_single_student_db(rec)
    busy = {s for c in _eff(client)["scheduled_classes"] if c["date"] == day for s in c.get("student_ids", [])}
    assert "ZZ900" not in busy and "ZZ900" != but
    return "ZZ900"


def test_a_class_someone_joined_later_is_left_and_the_joiner_keeps_it(client, monkeypatch):  # noqa: F811
    """SCH-01: A's earlier class clashes with the new plan (A has a plan class that day), but B joined that class later
    through a separate record. Setting A's record aside would take B's class away: it is left for the admin, and B keeps
    the class, its coach and its time. A rebuild after that gives the same answer."""
    sid, day = _setup(client, monkeypatch)
    dup = _cls(client, "CLS_EXC_DUP")
    other = _free_student(client, day, sid)
    _change("EXC_JOIN", "add_student", day, "08:00 PM", dup["coach_name"], [other], before={"class_id": "CLS_EXC_DUP"}, by_hand=True)
    seat = _cls(client, "CLS_EXC_DUP")
    assert other in seat["student_ids"] and sid in seat["student_ids"]

    got = build(client, MONTH)["changes_set_aside"]
    assert {i["exception_id"] for i in got["items"]} == {"EXC_DEAD"}, "only the change that does nothing any more"
    assert {i["exception_id"]: i["reason"] for i in got["left"]} == {"EXC_DUP": "shared"}
    assert _status("EXC_DUP") == _status("EXC_JOIN") == "active"
    kept = _cls(client, "CLS_EXC_DUP")
    assert kept and other in kept["student_ids"], "the student who joined later keeps the class"
    assert (kept["date"], kept["time_slot"], kept["coach_name"]) == (seat["date"], seat["time_slot"], seat["coach_name"])

    again = build(client, MONTH)["changes_set_aside"]
    assert again["count"] == 0 and {i["exception_id"] for i in again["left"]} == {"EXC_DUP"}


def test_the_same_change_with_nobody_joined_is_still_set_aside(client, monkeypatch):  # noqa: F811
    """The inverse of the test above: B joined ANOTHER class that day (two classes on one date), not A's: A's record goes."""
    sid, day = _setup(client, monkeypatch)
    dup = _cls(client, "CLS_EXC_DUP")
    other = _free_student(client, day, sid)
    _change("EXC_ELSE", "add", day, "06:00 AM", dup["coach_name"], [other], by_hand=True,
            student_level=dup.get("student_level"), batch_type=dup.get("batch_type"))
    got = build(client, MONTH)["changes_set_aside"]
    assert {i["exception_id"] for i in got["items"]} == {"EXC_DUP", "EXC_DEAD"}
    assert _status("EXC_ELSE") == "active" and _cls(client, "CLS_EXC_ELSE")["student_ids"] == [other]


def test_a_class_moved_later_is_left_whole(client, monkeypatch):  # noqa: F811
    """SCH-01: A later 'move' of the clashing class names it by its id. Setting the class's record aside alone would leave the
    move to bring it back by itself (the clash stays, and the record says it was set aside): left for the admin."""
    sid, day = _setup(client, monkeypatch)
    dup = _cls(client, "CLS_EXC_DUP")
    coach = dup["coach_name"]
    _change("EXC_MOVE", "move", day, "09:00 PM", coach, [sid],
            before={"class_id": "CLS_EXC_DUP", "date": day, "time_slot": "08:00 PM", "coach_name": coach, "student_ids": [sid]},
            **{"time_slot": "09:00 PM", "coach_name": coach, "student_ids": [sid]})   # same day: the record's date is the day
    assert _cls(client, "CLS_EXC_DUP")["time_slot"] == "09:00 PM"
    got = build(client, MONTH)["changes_set_aside"]
    assert {i["exception_id"]: i["reason"] for i in got["left"]} == {"EXC_DUP": "changed"}
    assert _status("EXC_DUP") == _status("EXC_MOVE") == "active"
    assert _cls(client, "CLS_EXC_DUP")["time_slot"] == "09:00 PM"


def test_a_class_moved_in_from_another_month_is_left(client, monkeypatch):  # noqa: F811
    """SCH-01: a class moved here from another month is an 'add' here and a 'delete' there. Setting the add aside would
    drop the class from both months: left for the admin."""
    sid, day = _setup(client, monkeypatch)
    dup = _cls(client, "CLS_EXC_DUP")
    _change("EXC_MOVED_IN", "add", day, "06:00 AM", dup["coach_name"], [sid], moved_from="2026-12-30",
            student_level=dup.get("student_level"), batch_type=dup.get("batch_type"))
    got = build(client, MONTH)["changes_set_aside"]
    assert {i["exception_id"]: i["reason"] for i in got["left"]}.get("EXC_MOVED_IN") == "moved"
    assert _status("EXC_MOVED_IN") == "active"

"""
Owner 2026-12-15: "even when I use Clear all and give scratch data for students or coaches it should work … everything
should be dynamic." A brand-new academy (made-up people) is typed in from nothing, through the same HTTP API the app uses.
Coaches and levels on purpose carry names the reference academy gives a special meaning (aliases, its coordinator).
"""
import datetime
import json
import re

import pytest
from fastapi.testclient import TestClient

from app.storage.database import clear_all_master_data_db, get_connection, save_single_coach_db, save_single_student_db
from tests.test_absolute_v3_rules import fresh_db  # noqa: F401
from tests.test_clevermate_profile import DAYS, academy, coach

FORBIDDEN = re.compile(
    r"Basic ?\d|Beginner|Intermediate \d|\b(BRYN|ABBY|MABEL|PAXTON|GRIER|VINCE|DEAN|ARLO|SAGE)\b|MKCA|Mighty"
    r"|Master Data|Daily Planner|Monthly Engine|absolute schedule|October|MKS00|qualification_matrix", re.IGNORECASE)

MONTHS = ["2026-10", "2026-12", "2031-03"]  # 2026-10 is the reference academy's protected month: ordinary here


def pupil(code, level, bt="G", **extra):
    rec = {"student_id": code, "student_name": f"Pupil {code}", "student_level": f"Level {level}", "batch_type": bt, "batch": bt,
           "required_classes": 12, "requirement_mode": "fixed", "level_unresolved": False, "batch_type_unresolved": False,
           "availability": {d: ["17:00-21:00"] for d in DAYS[:6]}, "status": "ACTIVE", "clevermate_student_id": f"id-{code}",
           "time_preference": "none", "start_date": None}
    for d, f in zip(DAYS, ["mon_pref", "tue_pref", "wed_pref", "thu_pref", "fri_pref", "sat_pref", "sun_pref"]):
        rec[f] = "Available" if d != "Sunday" else "Not Available"
    rec.update(extra)
    return rec


def set_meta(key, value):
    conn = get_connection()
    conn.execute("INSERT OR REPLACE INTO active_metadata (key, value) VALUES (?, ?)", (key, value))
    conn.commit()
    conn.close()


COACHES = [("DEMI", 1), ("BRYNMOR", 2), ("HOPE", 3), ("GRIERSON", 4)]


def fill(coaches=COACHES):
    for name, lvl in coaches:
        c = coach(name, {f"Level {lvl}": 1})
        c["clevermate_profile_id"] = f"cm-{name}"
        save_single_coach_db(c)
    n = 0
    for _, lvl in coaches:
        for bt in ("G", "G", "L", "I"):
            n += 1
            save_single_student_db(pupil(f"ZZ{n:03d}", lvl, bt))


@pytest.fixture
def client(fresh_db, monkeypatch):  # noqa: F811
    from app.main import app
    set_meta("clevermate_config", json.dumps(academy()))
    return TestClient(app)


def build(client, month):
    y, m = map(int, month.split("-"))
    r = client.post("/api/schedule/run", json={"year": y, "month": m})
    assert r.status_code == 200, r.text
    return r.json()


def coach_names(value):
    """Every coach name anywhere in an answer."""
    found = set()
    if isinstance(value, dict):
        for k, v in value.items():
            if k in ("coach_name", "coach", "coach_id", "trainer", "fixed_trainer") and isinstance(v, str) and v:
                found.add(v.upper())
            else:
                found |= coach_names(v)
    elif isinstance(value, list):
        for v in value:
            found |= coach_names(v)
    return found


def pages(month, schedule_id):
    """The answers behind the pages an Admin opens after a build."""
    return [f"/api/attention/issues?month={month}", f"/api/attention-report/{month}", f"/api/action-center?month={month}",
            f"/api/effective-schedule?month={month}", "/api/config", "/api/engine/settings", "/api/master/coaches",
            "/api/master/students", "/api/master/batches", "/api/master/stats", "/api/master/coaches/priority-matrix",
            "/api/coach-availability", "/api/v2/rules", f"/api/v2/action-center?month={month}", f"/api/v2/capacity?month={month}",
            f"/api/baseline/status?month={month}", f"/api/schedule/latest/active?month={month}", f"/api/schedule/{schedule_id}",
            f"/api/schedule/{schedule_id}/output1", f"/api/schedule/{schedule_id}/output2", f"/api/schedule/{schedule_id}/output3",
            f"/api/schedule/{schedule_id}/output5", f"/api/schedule/{schedule_id}/validate",
            f"/api/engine/suggestions?month={month}&student_id=ZZ001", f"/api/engine/smart-batches?month={month}",
            f"/api/engine/consolidation-advisor?month={month}", "/api/activity",
            f"/api/schedule/{schedule_id}/coach/{COACHES[0][0]}/whatsapp"]


def check_pages(client, month, schedule_id, months=()):
    """Every page answers, names only this academy's coaches, and shows nothing of the reference academy."""
    own = {name for name, _ in COACHES} | {"UNASSIGNED"}
    for path in pages(month, schedule_id):
        r = client.get(path)
        assert r.status_code == 200, f"{path}: {r.status_code} {r.text[:200]}"
        assert coach_names(r.json()) <= own, f"{path} names someone else: {coach_names(r.json()) - own}"
        text = r.text.replace("basic1_isolation", "")  # an internal code; the screens show its sentence instead
        for m in {month, *months}:  # "October 2026" is right when October is the month on the page
            text = text.replace(datetime.datetime.strptime(m, "%Y-%m").strftime("%B %Y"), "")
            text = text.replace("All clear for " + datetime.datetime.strptime(m, "%Y-%m").strftime("%B"), "")
        leaks = {text[max(0, m.start() - 50):m.end() + 40] for m in FORBIDDEN.finditer(text)}
        assert not leaks, f"{path}: {sorted(leaks)[:3]}"


@pytest.mark.parametrize("month", MONTHS)
def test_a_new_academy_builds_any_month_with_its_own_people(client, month, monkeypatch):
    monkeypatch.setenv("MK_FAKE_NOW", f"{month}-01T09:00:00")
    fill()
    built = build(client, month)
    classes = built["scheduled_classes"]
    assert classes and built["status"] == "Draft" and built["unscheduled_records"] == []
    assert {c["coach_name"] for c in classes} == {name for name, _ in COACHES}

    # What the pages show is what was built: same classes, same coaches (2026-10 used to come back empty)
    eff = client.get(f"/api/effective-schedule?month={month}").json()
    key = lambda c: (c["date"], c["time_slot"], c["coach_name"])  # noqa: E731
    assert sorted(map(key, eff["scheduled_classes"])) == sorted(map(key, classes))
    check_pages(client, month, built["schedule_id"])


def test_the_next_month_follows_the_published_one(client, monkeypatch):
    monkeypatch.setenv("MK_FAKE_NOW", "2026-10-01T09:00:00")
    fill()
    build(client, "2026-10")
    r = client.post("/api/schedule/month-status", json={"month": "2026-10", "status": "Finalized"})
    assert r.status_code == 200, r.text
    save_single_student_db(pupil("ZZ900", 3))  # joins after October was published
    built = build(client, "2026-11")
    assert {c["coach_name"] for c in built["scheduled_classes"]} == {name for name, _ in COACHES}
    assert any("ZZ900" in c["student_ids"] for c in built["scheduled_classes"])
    check_pages(client, "2026-11", built["schedule_id"], months=["2026-10"])


def test_clear_all_then_new_people(client, monkeypatch):
    """Clear all, then completely different students and coaches: nothing of the old set comes back, the month builds."""
    monkeypatch.setenv("MK_FAKE_NOW", "2026-12-01T09:00:00")
    old = [("ZARA", 1), ("QUIN", 5)]
    fill(old)
    assert build(client, "2026-12")["scheduled_classes"]

    clear_all_master_data_db()  # leaves the engine's "cleared" flag behind, as a live Clear all does
    y, m = 2026, 12
    r = client.post("/api/schedule/run", json={"year": y, "month": m})
    assert r.status_code == 200 and r.json()["scheduled_classes"] == [], "nothing to place: an empty month, not an error"
    assert client.get("/api/effective-schedule?month=2026-12").json()["scheduled_classes"] == []

    fill()
    built = build(client, "2026-12")
    assert {c["coach_name"] for c in built["scheduled_classes"]} == {name for name, _ in COACHES}
    assert built["unscheduled_records"] == []
    check_pages(client, "2026-12", built["schedule_id"])


def test_coach_names_are_never_rewritten(client):
    """The reference academy's spellings (DEMI was DEAN there) mean nothing elsewhere; an academy's own aliases still work."""
    from app.engine.rule_engine import uploaded_month, get_coach_reference, resolve_coach_canonical_name
    c = coach("DEMI", {"Level 1": 1})
    c["clevermate_profile_id"], c["aliases"] = "cm-DEMI", ["Coach D"]
    save_single_coach_db(c)
    save_single_student_db(pupil("ZZ001", 1))
    assert client.get("/api/master/coaches").status_code == 200  # loads the academy
    for name in ("DEMI", "BRYNMOR", "BRYNMOR K", "GRIERSON", "BRYNDLE", "HOPE"):
        assert resolve_coach_canonical_name(name) == name
    assert resolve_coach_canonical_name("coach d") == "DEMI"
    assert set(get_coach_reference()) == {"DEMI"}  # no coordinator from another academy
    assert uploaded_month() == ""


@pytest.mark.parametrize("auto", [True, False])
def test_no_reminder_for_tournaments_the_engine_builds(client, monkeypatch, auto):
    """"Add them to a Sunday tournament" is only for an academy that plans its tournaments by hand."""
    monkeypatch.setenv("MK_FAKE_NOW", "2026-12-01T09:00:00")
    if auto:
        set_meta("clevermate_config", json.dumps(academy(tournaments_auto_from="2026-12")))
    fill()
    save_single_student_db(pupil("ZZ901", 3, sun_pref="Available", availability={"Sunday": ["09:00-15:00"], "Friday": ["18:00-19:00"]}))
    build(client, "2026-12")
    r = client.get("/api/attention/issues?month=2026-12")
    assert r.status_code == 200
    assert ("add them to a Sunday tournament" in r.text) is (not auto)


def test_engine_settings_follow_the_academy(client):
    """An old saved copy (or a whole configuration sent along) never replaces this academy's class sizes and times."""
    from app import main
    from app.storage.database import load_engine_settings_db, save_engine_settings_db
    fill()
    now = client.get("/api/engine/settings").json()["engine_settings"]
    old = json.loads(json.dumps(now))
    old["capacities"]["G"] = {"min": 1, "max": 99, "name": "Old group"}
    old["tournament_slots"] = {"Sunday": ["10:30 AM"], "Friday": ["07:30 PM"]}
    old["tournament_tiers"]["coordinators"] = ["SOMEONE ELSE"]
    old["new_slot_budget_soft_cap"] = 31
    old["system_config"] = {"coach_priority": {"Level 1": ["SOMEONE ELSE"]}}
    want = dict(now, new_slot_budget_soft_cap=31)

    assert client.post("/api/engine/settings", json=old).json()["engine_settings"] == want
    assert load_engine_settings_db() == want
    save_engine_settings_db(old)  # saved before this fix; the engine restarts
    main.apply_engine_settings(load_engine_settings_db())
    assert client.get("/api/engine/settings").json()["engine_settings"] == want


@pytest.mark.parametrize("broken", ["unreadable", "empty"])
def test_the_live_database_never_falls_back_to_the_reference_academy(fresh_db, monkeypatch, broken):  # noqa: F811
    """On Postgres a configuration that is missing or cannot be read keeps the academy's last one, or fails: the engine
    never goes on with the reference academy's levels and coaches."""
    from app import clevermate_config as cc
    from app.storage import database as db

    def fetch_rows(*_a, **_k):
        if broken == "unreadable":
            raise RuntimeError("connection lost")
        return []

    db.init_db()
    path, connect = db.get_db_path(), db.get_connection
    last = cc.build_clevermate_config(academy(), [], None)
    used = []

    def connect_sqlite(_path=None):  # the test's own SQLite file, while the engine believes it is on Postgres
        with pytest.MonkeyPatch.context() as mp:
            mp.setattr(db, "using_postgres", lambda: False)
            return connect(path)

    with monkeypatch.context() as live:
        live.setattr(db, "using_postgres", lambda: True)
        live.setattr(db, "get_connection", connect_sqlite)
        live.setattr(db._row_cache, "fetch_rows", fetch_rows)
        live.setitem(cc._CACHE, "config", None)
        with pytest.raises(db.AcademyConfigUnavailable):
            cc.apply_clevermate_profile([], None, used.append)
        assert used == []
        live.setitem(cc._CACHE, "config", last)
        assert cc.apply_clevermate_profile([], None, used.append) is last
        assert used == [last]


def test_no_month_is_fixed_and_no_old_schedule_exists_in_the_engine():
    """Owner 2026-12-15: October 2026 is deleted. The engine names no month, ships no schedule file and loads none."""
    import pathlib
    import app
    from app.storage import database as db
    root = pathlib.Path(app.__file__).parent
    for path in root.rglob("*.py"):
        text = path.read_text(encoding="utf-8")
        assert not re.search(r"october|september|[\"']20\d\d-\d\d[\"']|MKS\d|oct_", text, re.IGNORECASE), path
    assert [p.name for p in root.rglob("*") if p.suffix in (".json", ".tsv", ".txt", ".xlsx", ".db", ".csv")] == []
    assert not [n for n in vars(db) if n.startswith("seed_")]


def test_an_excel_import_brings_in_only_the_people_in_the_file(client):
    """The import used to add every coach of the old academy and rewrite names that looked like theirs (DEMI → DEAN)."""
    import io
    import pandas as pd
    from app import main as m
    from app.ingestion.excel_parser import parse_excel_file
    fill()
    m.ensure_active_data()
    book = io.BytesIO()
    with pd.ExcelWriter(book) as w:
        pd.DataFrame([{"Student ID": "ZZ900", "Student Name": "Pupil New", "Student Level": "Level 1", "Batch Type": "G",
                       "Required Classes": 12, "Monday": "18:00-21:00"}]).to_excel(w, sheet_name="Students", index=False)
        pd.DataFrame([{"Coach Name": n, "Levels Handled": "Level 1"} for n in ("Demi", "Grierson")]).to_excel(w, sheet_name="Coaches", index=False)
    students, coaches, _ = parse_excel_file(book.getvalue(), m.CURRENT_CONFIG)
    assert [s.student_id for s in students] == ["ZZ900"]
    assert sorted(c.coach_name for c in coaches) == ["DEMI", "GRIERSON"]


def test_a_monthly_matrix_import_adds_no_coach_of_its_own(client):
    import inspect
    from app.ingestion import excel_parser
    assert not re.search(r"\b(BRYN\w*|ABBY|MABEL|PAXTON|GRIER|VINCE|DEAN|ARLO|SAGE|HOPE)\b", inspect.getsource(excel_parser), re.IGNORECASE)


# The built-in test academy's batch codes (GB1-01, GBN1-01, LEM2-03 …)
OLD_BATCH_CODE = re.compile(r"\b[GLI](B|BN|EM|IM)[12]-\d{2}\b")


def test_a_class_added_by_hand_carries_the_academy_level_and_no_old_code(client, monkeypatch):
    """
    Browser check 2026-12-15: every class added by hand was labelled GBN1-01, whatever its level. It is also the first
    request after a start whose load failed: the coach must not be renamed by the reference academy's aliases.
    """
    from app import main
    monkeypatch.setenv("MK_FAKE_NOW", "2026-12-01T09:00:00")
    monkeypatch.setattr(main, "_ACTIVE_DATA_LOADED_AT", 0.0)
    fill()
    save_single_student_db(pupil("ZZ900", 4))
    r = client.post("/api/schedule/exception/apply", json={
        "month": "2026-12", "date": "2026-12-22", "time_slot": "06:00 PM", "coach_name": "GRIERSON", "action_type": "add",
        "affected_student_ids": ["ZZ900"], "after": {"student_level": "Level 4", "batch_type": "G", "student_ids": ["ZZ900"], "day": "Tuesday"},
        "subtype": "normal_assignment", "reason": "By hand"})
    assert r.status_code == 200, r.text
    body = client.get("/api/effective-schedule/2026-12")
    added = [c for c in body.json()["scheduled_classes"] if "ZZ900" in c["student_ids"]]
    assert [c["batch_name"] for c in added] == ["Level 4"]
    assert not OLD_BATCH_CODE.search(body.text)


def test_a_batch_keeps_the_name_the_academy_typed(client):
    fill()
    body = {"batch_id": "B-1", "batch_name": "G  Level 3 Batch 1", "batch_type": "G", "level": "Level 3", "student_ids": ["ZZ009"]}
    r = client.post("/api/master/batches", json=body)
    assert r.status_code == 200, r.text
    assert r.json()["batch"]["batch_name"] == "G Level 3 Batch 1"
    assert client.post("/api/master/batches", json=dict(body, batch_id="B-2", student_ids=[])).status_code == 400  # name in use
    assert client.post("/api/master/batches", json=dict(body, batch_id="B-3", batch_name=" ", student_ids=[])).status_code == 400


def test_batches_made_for_the_academy_never_mix_levels(client):
    from app.constants.batch_naming import allocate_students_to_subdivisions
    from app.storage.database import load_master_data_db
    fill()
    client.get("/api/master/students")  # loads the academy's configuration
    batches, _ = allocate_students_to_subdivisions(load_master_data_db()["students"] + [pupil("ZZ999", 1, student_level="")])
    level_of = {s["student_id"]: s["student_level"] for s in load_master_data_db()["students"]}
    level_of["ZZ999"] = ""
    for b in batches:
        assert {level_of[sid] for sid in b["student_ids"]} == {b["level"]}, b["batch_name"]
        assert not OLD_BATCH_CODE.search(b["batch_name"])
    assert {b["batch_name"] for b in batches} >= {"GL1-01", "GL2-01", "LL3-01", "IL4-01"}
    assert next(b["capacity_max"] for b in batches if b["batch_type"] == "L") == 4  # this academy's own size, not 3


@pytest.mark.parametrize("free_on_sunday", [True, False])
def test_a_tournament_place_is_asked_only_for_students_free_on_sunday(client, monkeypatch, free_on_sunday):
    monkeypatch.setenv("MK_FAKE_NOW", "2026-12-01T09:00:00")
    set_meta("clevermate_config", json.dumps(academy(tournaments=dict(academy()["tournaments"], mode="manual"))))
    fill()
    extra = {"sun_pref": "Available", "availability": {"Sunday": ["09:00-15:00"], "Friday": ["18:00-19:00"]}} if free_on_sunday \
        else {"availability": {"Friday": ["18:00-19:00"]}}
    save_single_student_db(pupil("ZZ901", 3, start_date="2026-12-17", **extra))
    build(client, "2026-12")
    issues = client.get("/api/attention/issues?month=2026-12").json()["issues"]
    asked = [i for i in issues if i["category"] == "TOURNAMENT_REQUIRED" and i["student_id"] == "ZZ901"]
    assert bool(asked) is free_on_sunday


def test_no_route_answers_before_the_academy_is_loaded(client, monkeypatch):
    from app import main
    monkeypatch.setattr(main, "_ACTIVE_DATA_LOADED_AT", 0.0)
    monkeypatch.setattr(main, "_ensure_active_data_load", lambda: (_ for _ in ()).throw(RuntimeError("database away")))
    assert client.get("/api/v2/rules").status_code == 503
    assert client.get("/api/health").status_code == 200


def test_a_build_with_every_student_deleted_saves_an_empty_month_and_keeps_the_old_plan(client, monkeypatch):
    """Owner 2026-12-20: Build with 0 students clears the month (every page empty, coaches at 0); the plan it replaces
    stays as a saved (Superseded) version that Use can bring back."""
    from app.storage.database import get_connection, get_db_path
    monkeypatch.setenv("MK_FAKE_NOW", "2026-12-01T09:00:00")
    fill()
    assert build(client, "2027-01")["scheduled_classes"]
    conn = get_connection(get_db_path())
    try:
        for row in conn.execute("SELECT student_id, data_json FROM students").fetchall():
            rec = json.loads(row["data_json"])
            rec.update(status="LEFT", left_date="2026-12-01")
            save_single_student_db(rec)
    finally:
        conn.close()
    empty = build(client, "2027-01")
    assert empty["scheduled_classes"] == []
    eff = client.get("/api/effective-schedule?month=2027-01").json()
    assert eff["total_classes"] == 0 and eff["scheduled_classes"] == [] and eff["student_seats"] == 0
    status = client.get("/api/baseline/status?month=2027-01").json()
    kept = [v for v in status.get("versions") or status.get("history") or [] if v.get("status") == "Superseded"]
    assert any((v.get("class_count") or 0) > 0 for v in kept), "the old plan is kept as a saved version"


def test_use_brings_a_saved_plan_back_as_built_and_sets_later_changes_aside(client, monkeypatch):
    """Owner 2026-12-20: Month plans → Versions → Use. After an empty build (every student deleted, then restored), Use
    puts the old plan back as it was built; the month's later changes are set aside (kept as reverted); a published month
    refuses; an unknown version changes nothing."""
    from app.storage.database import get_audit_logs_db, get_db_path, get_exception_records_db, save_exception_record_db
    monkeypatch.setenv("MK_FAKE_NOW", "2026-12-01T09:00:00")
    fill()
    first = build(client, "2027-01")
    n = len(first["scheduled_classes"])
    old = client.get("/api/baseline/status?month=2027-01").json()["active_baseline"]["version"]
    conn = get_connection(get_db_path())
    try:
        rows = [json.loads(r["data_json"]) for r in conn.execute("SELECT data_json FROM students").fetchall()]
    finally:
        conn.close()
    for rec in rows:
        save_single_student_db(dict(rec, status="LEFT", left_date="2026-12-01"))
    assert build(client, "2027-01")["scheduled_classes"] == []
    use = lambda: client.post("/api/baseline/use", json={"month": "2027-01", "version": old})
    r = use()
    assert r.status_code == 409 and "not active now" in " ".join(r.json()["detail"]["differences"]), "strict: not the same students"
    for rec in rows[1:]:
        save_single_student_db(rec)
    r = use()
    assert r.status_code == 409 and rows[0]["student_id"] in " ".join(r.json()["detail"]["differences"]), "one student still missing"
    save_single_student_db(dict(rows[0], student_level="Level 9"))
    assert "Level or batch type changed" in " ".join(use().json()["detail"]["differences"]), "same student, other level"
    save_single_student_db(rows[0])
    extra = coach("COACH EXTRA", {"Level 1": 1})
    save_single_coach_db(extra)
    r = use()
    assert r.status_code == 409 and "not in that version" in " ".join(r.json()["detail"]["differences"]), "strict: not the same coaches"
    save_single_coach_db(dict(extra, status="INACTIVE", is_active=False))
    save_exception_record_db({"id": "EXC_LATER", "month": "2027-01", "date": "2027-01-05", "start_time": "05:00 PM", "coach_id": "X",
                              "class_key": "k", "action_type": "delete_class", "affected_student_ids": [], "before": {}, "after": {},
                              "reason": "later change", "created_by": "t", "status": "active"})
    # review 2026-12-21: a holiday (and a cancelled class, a tournament, a make-up) belongs to pages with their own records: it stays
    save_exception_record_db({"id": "EXC_HOLIDAY", "month": "2027-01", "date": "2027-01-06", "start_time": "05:00 PM", "coach_id": "X",
                              "class_key": "k2", "action_type": "delete", "affected_student_ids": [], "before": {},
                              "after": {"holiday": {"id": "h1", "name": "Festival"}}, "reason": "holiday", "created_by": "t", "status": "active"})
    assert client.post("/api/baseline/use", json={"month": "2027-01", "version": 999}).status_code == 400
    r = client.post("/api/baseline/use", json={"month": "2027-01", "version": old})
    assert r.status_code == 200, r.text
    assert r.json()["changes_set_aside"] == 1 and r.json()["changes_kept"] == 1
    eff = client.get("/api/effective-schedule?month=2027-01").json()
    assert eff["total_classes"] == n, "the old plan is back, class for class"
    status = {e["id"]: e["status"] for e in get_exception_records_db("2027-01", status=None)}
    assert (status["EXC_LATER"], status["EXC_HOLIDAY"]) == ("reverted", "active")
    assert any(a["action"] == "USE_SAVED_BASELINE" for a in get_audit_logs_db("2027-01"))
    st = client.get("/api/baseline/status?month=2027-01").json()
    assert st["active_baseline"]["version"] == old
    assert client.post("/api/schedule/month-status", json={"month": "2027-01", "status": "Finalized"}).status_code == 200
    empty_v = max(v["version"] for v in st.get("versions") or st.get("history") or [])
    assert client.post("/api/baseline/use", json={"month": "2027-01", "version": empty_v}).status_code == 409, "a published month refuses"

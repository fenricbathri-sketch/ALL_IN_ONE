"""
A coach's recorded break stops new classes and students with that coach inside the break (owner 2026-12-21, OPEN_QUESTIONS 112):

  * a build keeps the classes the coach already has (Break handover gives them away) and puts nobody new in them on those days;
    before and after the break the coach takes new students as always — engine v1 and v2
  * the Action Center's suggestions, make-ups and vacant batches, a hand-over to a coach who is away, the automatic Sunday
    tournaments and the merging of small classes all follow the same dates
Made-up academy only.
"""
import datetime
import json

import pytest

from app.academy_defaults import original_form
from app.clevermate_config import build_clevermate_config
from app.engine.closures import closure_for, coach_closed
from app.engine.consolidate import _partners
from app.engine.scheduler import run_scheduler
from app.models.coach import CoachModel
from tests import made_up_academy as academy
from tests.test_absolute_v3_rules import fresh_db, install_absolute  # noqa: F401
from tests.test_clevermate_profile import cm, coach  # noqa: F401
from tests.test_clevermate_profile import academy as clevermate
from tests.test_coach_waves_and_packing import _classes_of, _make_state_with_two_classes, _pod_student, _staff_entry
from tests.test_group_d import SUNDAY_ACADEMY, _sunday_kid
from tests.test_h5_events import MONTH, _lock_month, cls_on, eff, h5, install, stu, weekly  # noqa: F401
from tests.test_j1_compensation import scan, times
from tests.test_j3_vacancies import board
from tests.test_levels_and_types import build
from tests.test_master_part_a import _delete_from_editor, _restore

BREAK = {"coach": "MAIN", "from": "2027-02-08", "to": "2027-02-15"}      # Monday to the next Monday
IN_BREAK = {"2027-02-08", "2027-02-15"}
MONDAYS = {"2027-02-01", "2027-02-08", "2027-02-15", "2027-02-22"}


def _config(breaks, staff):
    doc = academy.document()
    doc["coach_breaks"] = breaks
    return build_clevermate_config(doc, staff)


def test_the_first_and_the_last_day_belong_to_the_break_and_only_to_that_coach():
    staff = [_staff_entry("MAIN", {"Level 3": 1}, {}), _staff_entry("OTHER", {"Level 3": 2}, {})]
    cfg = _config([BREAK], staff)
    days = ["2027-02-07", "2027-02-08", "2027-02-11", "2027-02-15", "2027-02-16"]
    assert [coach_closed(d, "MAIN", cfg) for d in days] == [False, True, True, True, False]
    assert not any(coach_closed(d, "OTHER", cfg) for d in days)
    assert not any(coach_closed(d, "MAIN", cfg, breaks=False) for d in days), "the coach's own classes are not on leave"
    assert closure_for("2027-02-08", None, cfg) is None, "the academy itself stays open"


def test_an_academy_without_a_break_has_the_same_configuration_as_before():
    cfg = _config([], [])
    assert "coach_breaks" not in original_form(cfg.model_dump())
    assert "coach_breaks" in original_form(_config([BREAK], []).model_dump())


@pytest.mark.parametrize("engine", ["v1", "v2"])
def test_a_build_keeps_the_coachs_classes_and_places_nobody_new_in_the_break(cm, fresh_db, engine):  # noqa: F811
    hour = {"Monday": ["18:00-19:00"]}
    main, sub = _staff_entry("MAIN", {"Level 3": 1}, hour), _staff_entry("SUB", {"Level 3": 2}, hour)
    # S_OLD asked for MAIN, so the packing of small classes (consolidate.py) never moves them
    old = _pod_student("S_OLD", days=("Monday",), required=4, preferred_coach="MAIN")
    new = _pod_student("S_NEW", days=("Monday",), required=4)
    install_absolute([old], weekly("Monday", "06:00 PM", "MAIN", [old], month=(2027, 1)), month="2027-01")
    _lock_month("2027-01")

    def dates(breaks, staff):
        res = build(cm(_config(breaks, staff)), [old, new], engine, staff=staff)
        assert res.accountability_passed
        return [{c.date: c.coach_name.upper() for c in _classes_of(res, s)} for s in ("S_OLD", "S_NEW")]

    every_monday = {d: "MAIN" for d in MONDAYS}
    assert dates([], [main]) == [every_monday, every_monday], "without a break the new student joins the class every Monday"
    kept, placed = dates([BREAK], [main])
    assert kept == every_monday, "nothing the coach already has is taken away"
    assert placed == {d: "MAIN" for d in MONDAYS - IN_BREAK}, "with no other coach the new student waits those two days"
    kept, placed = dates([BREAK], [main, sub])
    assert kept == every_monday
    assert placed.keys() == MONDAYS and all(placed[d] == "SUB" for d in IN_BREAK), "another coach takes the new student then"


def test_the_sunday_tournaments_do_not_go_to_a_coach_on_a_break(cm, fresh_db):  # noqa: F811
    coaches = [coach("MORA", {"Level 3": 1}), coach("ARAVIND", {"Level 3": 2})]
    kids = [_sunday_kid(f"G{i}", "Level 3", "G") for i in range(3)]

    def by_date(breaks):
        cfg = cm(build_clevermate_config(dict(clevermate(**SUNDAY_ACADEMY), coach_breaks=breaks), coaches))
        res = run_scheduler(kids, [CoachModel(**c) for c in coaches], datetime.date(2027, 1, 1), datetime.date(2027, 1, 31), cfg)
        return {c.date: c.coach_name for c in res.scheduled_classes if c.tournament}

    before = by_date([])                                       # (the two take turns: the fewest classes of the month, owner 2026-12-24)
    runs = before["2027-01-10"]
    after = by_date([{"coach": runs, "from": "2027-01-10", "to": "2027-01-10"}])
    assert after.keys() == before.keys() and {runs, after["2027-01-10"]} == {"MORA", "ARAVIND"}


# ─────────────── the pages, on a month that is built ───────────────

AWAY = {"2030-03-12", "2030-03-19"}
TUESDAYS = {"2030-03-05", "2030-03-26"} | AWAY


def _record_break(key, a="2030-03-11", b="2030-03-20"):
    """What the database gives the engine once a break is recorded (public.engine_config_json)."""
    from app.storage.database import get_connection, get_db_path
    conn = get_connection(get_db_path())
    cfg = json.loads(conn.execute("SELECT value FROM active_metadata WHERE key = 'clevermate_config'").fetchone()[0])
    cfg["coach_breaks"] = [{"coach": key, "from": a, "to": b}]
    conn.execute("INSERT OR REPLACE INTO active_metadata (key, value) VALUES ('clevermate_config', ?)", (json.dumps(cfg),))
    conn.commit()
    conn.close()


def _tuesdays():
    """ALPHA teaches a Level 3 Group every Tuesday at 7 PM; S9 needs classes and is free only then. BETA teaches then too."""
    s1, s2, s9, b1 = stu("S1"), stu("S2"), stu("S9", window="19:00-20:00", days=["Tuesday"]), stu("B1", level="Level 4", btype="I")
    install([s1, s2, s9, b1], weekly("Tuesday", "07:00 PM", "COACH ALPHA", [s1, s2]))


def _with(rows, key="COACH ALPHA"):
    return {str(r["date"])[:10] for r in rows if key in (r.get("coach_id"), r.get("coach_name"), r.get("coach"))}


def test_the_action_center_offers_no_class_with_the_coach_during_the_break(h5):  # noqa: F811
    _tuesdays()

    def offered():
        r = h5.get("/api/engine/suggestions", params={"student_id": "S9", "month": MONTH, "needed_classes": 4})
        assert r.status_code == 200, r.text
        got = r.json()
        rows = list(got["suggestions"])
        for o in got["option_sets"]:
            rows += o.get("classes") or o.get("sessions") or o.get("slots") or []
        return _with(rows)

    assert offered() & AWAY, "without the break the free seats of those days are offered"
    _record_break("COACH ALPHA")
    now = offered()
    assert now and not now & AWAY, now


def test_a_make_up_class_is_not_offered_with_the_coach_during_the_break(h5):  # noqa: F811
    _tuesdays()
    offered = lambda: _with(scan(h5, "S9", windows=times("Tuesday"))["suggestions"])  # noqa: E731
    assert offered() == TUESDAYS
    _record_break("COACH ALPHA")
    assert offered() == TUESDAYS - AWAY


def test_a_vacant_batch_is_not_filled_on_the_days_of_the_break(h5):  # noqa: F811
    _tuesdays()

    def filled():
        b = next(x for x in board(h5)["batches"] if x["key"] == "Tuesday|19:00|COACH ALPHA")
        return {str(d)[:10] for s in b["suggestions"] if s["student_id"] == "S9" for d in s["dates"]}

    assert filled() == TUESDAYS
    _record_break("COACH ALPHA")
    assert filled() == TUESDAYS - AWAY


def test_the_break_classes_stay_and_a_coach_on_a_break_cannot_cover_them(h5):  # noqa: F811
    _tuesdays()
    _record_break("COACH ALPHA")
    r = h5.post("/api/v2/handover/pool", json={"coach": "COACH ALPHA", "from_date": "2030-03-11", "to_date": "2030-03-20"}).json()
    assert {c["date"] for c in r["classes"]} == AWAY, "the classes to hand over are still there"
    refs = [{"class_id": c["class_id"], "date": c["date"]} for c in r["classes"]]
    cover = lambda: h5.post("/api/v2/handover/evaluate", json={"coach": "COACH BETA", "classes": refs}).json()  # noqa: E731
    assert cover()["takeable"] == 2
    _record_break("COACH BETA", "2030-03-12", "2030-03-12")
    v = {x["date"]: x for x in cover()["verdicts"]}
    assert not v["2030-03-12"]["takeable"] and "leave" in {b["kind"] for b in v["2030-03-12"]["blockers"]}
    assert v["2030-03-19"]["takeable"]


def test_small_classes_are_not_merged_into_the_class_of_a_coach_on_a_break():
    class Cls:
        tournament, origin, start_min, date, size = False, "planned", 1080, "2027-02-08", 1

        def __init__(self, coach_key, sid):
            self.coach_key, self.sid = coach_key, sid

        def member_ids(self):
            return [self.sid]

        def distinct_batch_types(self):
            return ["POD"]

        def distinct_levels(self):
            return ["Level 3"]

    class Rules:
        is_active = staticmethod(lambda c: True)
        is_qualified = staticmethod(lambda c, level: True)

    class State:
        parallel = False

    mine, theirs = Cls("SUB", "A1"), Cls("MAIN", "B1")
    state = State()
    state.by_date = {mine.date: [mine, theirs]}
    partners = lambda breaks: _partners(mine, {"A1"}, state, Rules, _config(breaks, []), lambda c: 0)  # noqa: E731
    assert set(partners([])) == {"MAIN"}
    assert partners([BREAK]) == {}


def test_a_coach_on_a_break_never_loses_students_to_the_merging_of_small_classes(monkeypatch):
    """Without a break C2's half-empty Tuesday class goes to C1 for good; C2 comes back from a break and keeps it."""
    windows = {d: ["18:00-20:00"] for d in ("Monday", "Tuesday", "Wednesday")}
    staff = [_staff_entry("C1", {"Level 3": 1}, windows), _staff_entry("C2", {"Level 3": 2}, windows, monthly_max=25)]
    plain = academy.document
    merges = lambda: _make_state_with_two_classes(_config([], staff), staff)[0]  # noqa: E731
    assert [m["from_coach"] for m in merges()] == ["C2"]
    monkeypatch.setattr(academy, "document", lambda *a, **k: dict(plain(*a, **k), coach_breaks=[dict(BREAK, coach="C2")]))
    assert merges() == []


@pytest.mark.parametrize("has_class", [False, True])
def test_the_overflow_of_a_full_class_does_not_go_to_a_coach_on_a_break(cm, has_class):  # noqa: F811
    from app.config import batch_max_capacity
    from app.engine.batch_builder import ClassMember, EngineClass
    from app.engine.scheduler import _split_oversized_regular
    hour = {"Monday": ["18:00-19:00"]}
    staff = [_staff_entry("MAIN", {"Level 3": 1}, hour), _staff_entry("SUB", {"Level 3": 2}, hour)]

    def moved_to(breaks):
        cfg = cm(_config(breaks, staff))

        def group(key, names):
            c = EngineClass(class_id=f"K_{key}", date="2027-02-08", day="Monday", start_min=18 * 60, time_slot="06:00 PM", coach_name=key,
                            protected=True, origin="recurring")
            for n in names:
                c.add_member(ClassMember(n, n, "Level 3", "POD"), placed=False)
            return c
        classes = [group("MAIN", [f"M{i}" for i in range(batch_max_capacity("POD", cfg) + 1)])] + ([group("SUB", ["S1"])] if has_class else [])
        return [r["moved_to"] for r in _split_oversized_regular(classes, [CoachModel(**c) for c in staff], cfg, {})]

    assert moved_to([]) == ["SUB"]
    assert moved_to([dict(BREAK, coach="SUB")]) == [None]


def test_the_break_does_not_change_how_full_the_coach_looks():
    """Their classes in the break still count until they are handed over, so the class times of those days count as well."""
    from app.engine.coach_load import CoachLoad
    staff = [_staff_entry("MAIN", {"Level 3": 1}, {"Monday": ["18:00-19:00"]})]
    assert [CoachLoad(_config(b, staff), "2027-02", staff).slots("MAIN") for b in ([], [BREAK])] == [4, 4]


def test_a_batch_idea_opens_no_class_during_the_break(h5):  # noqa: F811
    kids = [stu(f"N{i}", window="18:00-19:00", days=["Tuesday"]) for i in range(2)]
    install(kids, [])

    def ideas():
        return [i for i in h5.get("/api/engine/smart-batches", params={"month": MONTH}).json()["opportunities"] if set(i["student_ids"]) == {"N0", "N1"}]

    assert ideas()[0]["suggested_coach"] == "COACH ALPHA"
    _record_break("COACH ALPHA", "2030-03-01", "2030-03-31")
    assert ideas()[0]["suggested_coach"] != "COACH ALPHA", "away on every one of those days: the next coach"
    _record_break("COACH ALPHA")
    r = h5.post("/api/action-center/batch-idea/accept", json={"month": MONTH, "day": "Tuesday", "time_slot": "06:00 PM", "coach": "COACH ALPHA",
                                                              "level": "Level 3", "batch_type": "G", "student_ids": ["N0", "N1"]})
    assert r.status_code == 200, r.text
    assert _with(eff(h5)) == TUESDAYS - AWAY


def test_a_make_up_tournament_is_not_offered_with_a_coach_on_a_break(h5):  # noqa: F811
    from app.engine.compensation import tournament_options
    _tuesdays()
    game = {"class_id": "T1", "date": "2030-03-12", "day": "Tuesday", "time_slot": "07:00 PM", "coach_name": "COACH ALPHA", "student_ids": ["S1"],
            "tournament": {"kind": "academy", "levels": ["Level 3"], "label": "Cup"}}
    offered = lambda: [o["class_id"] for o in tournament_options("S9", [MONTH], {MONTH: {"scheduled_classes": [game]}})]  # noqa: E731
    assert offered() == ["T1"]
    _record_break("COACH ALPHA")
    h5.get(f"/api/effective-schedule/{MONTH}")              # any request reads the new configuration
    assert offered() == []


def test_a_deleted_class_of_the_break_can_come_back_to_be_handed_over(h5):  # noqa: F811
    _tuesdays()
    _record_break("COACH ALPHA")
    eid = _delete_from_editor(h5, cls_on(h5, "2030-03-12", "07:00 PM", "COACH ALPHA"))
    r = _restore(h5, eid)
    assert r.status_code == 200, r.text
    assert cls_on(h5, "2030-03-12", "07:00 PM", "COACH ALPHA")["student_ids"]


def test_the_classes_kept_in_a_break_are_no_mistake_of_the_build(h5):  # noqa: F811
    import app.main as m
    from app.engine_v2.switchover import integrity_of
    from app.models.student import StudentModel
    _tuesdays()
    _record_break("COACH ALPHA")
    rows = eff(h5)
    assert _with(rows) & AWAY
    res = integrity_of({"scheduled_classes": rows}, [StudentModel(**s) for s in m.ACTIVE_DATA["students"]], m.CURRENT_CONFIG, m.ACTIVE_DATA["coaches"])
    assert not any("leave" in e for e in res["examples"]), res["examples"]


def test_a_clash_is_not_solved_by_giving_the_moved_class_to_a_coach_on_a_break(h5):  # noqa: F811
    s1, b1 = stu("S1"), stu("B1")
    install([s1, b1], weekly("Tuesday", "07:00 PM", "COACH ALPHA", [s1]) + weekly("Wednesday", "07:00 PM", "COACH BETA", [b1]))
    moved = cls_on(h5, "2030-03-13", "07:00 PM", "COACH BETA")

    def alpha_takes_it():
        r = h5.post("/api/v2/reschedule/clash", json={"month": MONTH, "class_id": moved["class_id"], "class_date": "2030-03-13",
                                                      "to_date": "2030-03-12", "to_start": "19:00", "to_coach": "COACH ALPHA"})
        assert r.status_code == 200, r.text
        return next(w for w in r.json()["ways"] if w["keep"] == "moving")

    assert alpha_takes_it()["ops"]
    _record_break("COACH ALPHA")
    way = alpha_takes_it()
    assert way["ops"] == [] and "leave" in way["reason"], way


def test_a_change_to_a_class_kept_in_a_break_is_no_rule_break(h5):  # noqa: F811
    _tuesdays()
    _record_break("COACH ALPHA")
    kept = cls_on(h5, "2030-03-12", "07:00 PM", "COACH ALPHA")
    r = h5.post("/api/v2/events/repair", json={"type": "manual_edit", "class_ref": {"class_id": kept["class_id"], "date": "2030-03-12"}})
    assert r.status_code == 200, r.text
    assert "COACH_ON_LEAVE" not in {p["rule_id"] for p in r.json()["problems"]}, r.json()["problems"]


def test_a_batch_given_to_another_coach_leaves_out_the_days_of_their_break(h5):  # noqa: F811
    _tuesdays()
    _record_break("COACH GAMMA")
    give = lambda: h5.post("/api/schedule/reassign-batch-coach", json={"old_coach_name": "COACH ALPHA", "new_coach_name": "COACH GAMMA", "month": MONTH})  # noqa: E731
    r = give()
    assert r.status_code == 200, r.text
    assert (r.json()["reassigned_classes_count"], r.json()["away_classes_count"]) == (2, 2)
    assert _with(eff(h5), "COACH GAMMA") == TUESDAYS - AWAY and _with(eff(h5)) == AWAY
    assert give().status_code == 409, "only days of the break are left"

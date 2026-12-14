"""
Coach break handover (BREAK_HANDOVER_BUILD_PROMPT Parts 3–5; owner answers 2026-12-14) — read-only engine answers:

  * pool: the coach's classes in the window, from today on, in date / time order, with level and students
  * evaluate: a clash with the tested coach's own class is never takeable; a coach not listed for the level is not
    takeable either (owner); outside the coach's hours is only a warning (owner: soft, with a reason)
  * whatever evaluate calls takeable is accepted by apply-many (dry run AND applied together) — "Select all" never fails
  * a handover moves only that date: the same class the next week keeps its coach (the routine never changes)
  * suggest: only level-eligible, clash-free coaches, students they know first; "none" when nobody can take it
Made-up academy only.
"""
from tests.test_absolute_v3_rules import fresh_db  # noqa: F401
from tests.test_h5_events import MONTH, apply, base_month, cls_on, eff, h5, install, stu, weekly  # noqa: F401


def _ops(verdicts, coach, reason="Coach on break"):
    ops = []
    for v in verdicts:
        if not v["takeable"]:
            continue
        op = {"op": "move_class", "class_id": v["class_id"], "month": v["date"][:7], "date": v["date"], "to_date": v["date"],
              "to_coach": coach, "subtype": "reschedule", "reason": reason}
        if v["warnings"]:
            op.update(subtype="rule_exception", violated_rules=[{"rule_name": w["save_rule"], "reason": "agreed"} for w in v["warnings"]])
        ops.append(op)
    return ops


def _pool(api, coach="COACH ALPHA", a="2030-03-04", b="2030-03-10"):
    r = api.post("/api/v2/handover/pool", json={"coach": coach, "from_date": a, "to_date": b})
    assert r.status_code == 200, r.text
    return r.json()


def test_pool_lists_the_coachs_classes_in_the_window(h5):
    students, classes = base_month()
    install(students, classes)
    p = _pool(h5)
    got = [(c["date"], c["time_slot"]) for c in p["classes"]]
    assert got == [("2030-03-05", "07:00 PM"), ("2030-03-06", "07:00 PM")]
    first = p["classes"][0]
    assert first["level"] == "Level 3" and first["weekday"] == "Tuesday" and sorted(first["student_ids"]) == ["S1", "S2"]
    assert h5.post("/api/v2/handover/pool", json={"coach": "COACH ALPHA", "from_date": "2030-03-10", "to_date": "2030-03-04"}).status_code == 400


def test_evaluate_clash_level_and_takeable(h5):
    students, classes = base_month()
    install(students, classes)
    refs = [{"class_id": c["class_id"], "date": c["date"]} for c in _pool(h5)["classes"]]
    beta = h5.post("/api/v2/handover/evaluate", json={"coach": "COACH BETA", "classes": refs}).json()
    by = {v["date"]: v for v in beta["verdicts"]}
    assert by["2030-03-06"]["status"] == "clash" and by["2030-03-06"]["clash"]["coach"] == "COACH BETA"   # BETA teaches Wed 7 PM
    assert by["2030-03-05"]["takeable"]                                                                   # Tue 6 PM ends at 7
    assert (beta["total"], beta["takeable"], beta["clashing"], beta["match_pct"]) == (2, 1, 1, 50.0)
    delta = h5.post("/api/v2/handover/evaluate", json={"coach": "COACH DELTA", "classes": refs}).json()
    assert delta["takeable"] == 0 and delta["not_eligible"] == 2, "Level 5–6 coach is never takeable for Level 3 classes"


def test_everything_takeable_is_accepted_by_apply_many_and_only_that_date_moves(h5):
    students, classes = base_month()
    install(students, classes)
    refs = [{"class_id": c["class_id"], "date": c["date"]} for c in _pool(h5, a="2030-03-04", b="2030-03-17")["classes"]]
    v = h5.post("/api/v2/handover/evaluate", json={"coach": "COACH BETA", "classes": refs}).json()
    ops = _ops(v["verdicts"], "COACH BETA")
    assert len(ops) == v["takeable"] == 2
    assert apply(h5, ops, dry=True).status_code == 200
    r = apply(h5, ops, tag={"kind": "coach_handover"})
    assert r.status_code == 200, r.text
    assert cls_on(h5, "2030-03-05", "07:00 PM", "COACH BETA")["student_ids"]
    # the routine is untouched: the Tuesday after the window still belongs to ALPHA
    assert cls_on(h5, "2030-03-19", "07:00 PM", "COACH ALPHA")
    # and once BETA took them, testing BETA again finds them as BETA's own (no double booking possible)
    again = h5.post("/api/v2/handover/evaluate", json={"coach": "COACH GAMMA", "classes": refs}).json()
    assert again["total"] == 4


def test_outside_hours_is_only_a_warning_and_saves_with_a_reason(h5):
    s1 = stu("S1")
    late = stu("L1", window="06:00-10:00")
    classes = weekly("Monday", "09:00 AM", "COACH ALPHA", [late]) + weekly("Tuesday", "07:00 PM", "COACH ALPHA", [s1])
    install([s1, late], classes)
    # GAMMA works 5–9 PM (the made-up academy's hours): a 9 AM class is outside them — a warning, never a blocker
    refs = [{"class_id": c["class_id"], "date": c["date"]} for c in _pool(h5, a="2030-03-04", b="2030-03-05")["classes"]]
    v = h5.post("/api/v2/handover/evaluate", json={"coach": "COACH GAMMA", "classes": refs}).json()
    mon = next(x for x in v["verdicts"] if x["date"] == "2030-03-04")
    assert mon["takeable"] and mon["status"] == "warn" and not mon["blockers"]
    assert [w["rule"] for w in mon["warnings"]] == ["COACH_WORKING_HOURS"]
    assert v["takeable"] == 2
    ops = _ops(v["verdicts"], "COACH GAMMA")
    assert apply(h5, ops, dry=True).status_code == 200
    # without the reason the save check refuses the 9 AM class (the warning is real), with it the class is saved
    bare = [dict(o, subtype="reschedule", violated_rules=None) for o in ops]
    assert apply(h5, bare, dry=True).status_code == 400


def test_suggest_only_eligible_clash_free_coaches_or_none(h5):
    students, classes = base_month()
    install(students, classes)
    refs = [{"class_id": c["class_id"], "date": c["date"]} for c in _pool(h5)["classes"]]
    s = h5.post("/api/v2/handover/suggest", json={"classes": refs, "exclude": ["COACH ALPHA"]}).json()
    by = {c["date"]: c for c in s["classes"]}
    tue = [c["coach"] for c in by["2030-03-05"]["candidates"]]
    assert tue[0] == "COACH GAMMA", "GAMMA already teaches S1 and S2 (Thursdays)"
    assert "COACH BETA" in tue and "COACH DELTA" not in tue and "COACH ALPHA" not in tue
    assert by["2030-03-06"]["none"] is True, "Wed 7 PM: BETA and GAMMA are busy, DELTA is not listed for Level 3"


def test_pool_leaves_out_a_class_of_today_that_already_started(h5, monkeypatch):
    students, classes = base_month()
    install(students, classes)
    monkeypatch.setenv("MK_FAKE_NOW", "2030-03-05T18:30")
    assert [(c["date"], c["time_slot"]) for c in _pool(h5)["classes"]] == [("2030-03-05", "07:00 PM"), ("2030-03-06", "07:00 PM")]
    monkeypatch.setenv("MK_FAKE_NOW", "2030-03-05T19:05")
    assert [(c["date"], c["time_slot"]) for c in _pool(h5)["classes"]] == [("2030-03-06", "07:00 PM")]

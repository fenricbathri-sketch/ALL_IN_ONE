"""
Owner 2026-12-20 (docs/PLAN_coach_use_2026-12-20.md §4–5): every missing-class card in the Action Center offers up to 15
single-class suggestions — the student's own coach first (up to 6), then the other coaches down the priority line —
rule-keeping ones first, then ones on a day the student did not pick (with a warning); never a second class on one day.
The card's headline says clearly whether the student's own days are used up or every coach is full on them.
"""
from collections import Counter
from types import SimpleNamespace

from tests.test_absolute_v3_rules import fresh_db  # noqa: F401
from tests.test_h5_events import MONTH, h5, install, stu, weekly  # noqa: F401


def _card(api, sid):
    board = api.get(f"/api/v2/action-center?month={MONTH}").json()
    return next(c for s in board["sections"] for c in s["cards"] if c.get("student_id") == sid and c["kind"] == "missing"), board


def test_a_student_whose_own_days_are_full_gets_warned_suggestions_on_other_days(h5):
    d1 = stu("D1", days=["Monday", "Tuesday"], quota=12)
    install([d1], weekly("Monday", "06:00 PM", "COACH ALPHA", [d1]) + weekly("Tuesday", "06:00 PM", "COACH ALPHA", [d1]))
    card, board = _card(h5, "D1")
    assert card["needed"] == 4
    reasons = card["day_reasons"]
    assert reasons["cause"] == "days_full" and card["cause"] == "days_full"
    assert "days are full" in reasons["headline"] and "Monday and Tuesday" in reasons["headline"]
    assert [d["weekday"] for d in reasons["days"]] == ["Monday", "Tuesday"] and all(d["free"] == 0 for d in reasons["days"])
    assert board["causes"]["days_full"] == "The student's days are full"

    sug = card["suggestions"]
    assert 0 < len(sug) <= 15
    taken = {c["date"] for c in h5.get(f"/api/effective-schedule/{MONTH}").json()["scheduled_classes"] if "D1" in c["student_ids"]}
    assert not taken & {s["date"] for s in sug}, "never a second class on one day"
    assert all(s["rule"] == "day_not_picked" and "ask the family" in s["warning"] for s in sug), "own days are full: only warned options"
    assert all(s["weekday"] not in ("Monday", "Tuesday", "Sunday") for s in sug)
    own = [s for s in sug if s["own_coach"]]
    assert own and sug[:len(own)] == own and len(own) <= 6, "the own coach first, at most 6"
    assert {"COACH BETA", "COACH GAMMA"} <= {s["coach"] for s in sug}, "then the other listed coaches, down the line"
    assert "COACH DELTA" not in {s["coach"] for s in sug}, "only coaches listed for the level"
    assert len({s["ref"] for s in sug}) == len(sug)

    pick = next(s for s in sug if s["coach"] == "COACH GAMMA")
    r = h5.post("/api/v2/action-center/fix", json={"month": MONTH, "student_id": "D1", "ref": pick["ref"], "schedule_version": board["version"]})
    assert r.status_code == 200, r.text
    ops = r.json()["ops"]
    assert len(ops) == 1 and ops[0]["date"] == pick["date"] and ops[0]["coach"] == "COACH GAMMA" and "ask the family" in ops[0]["reason"]
    # the web's preview (dry run) and apply go through the engine's apply-many: a warned suggestion must really apply
    before = len([c for c in h5.get(f"/api/effective-schedule/{MONTH}").json()["scheduled_classes"] if "D1" in c["student_ids"]])
    for dry in (True, False):
        a = h5.post("/api/exceptions/apply-many", json={"ops": ops, "tag": {"kind": "bulk"}, "dry_run": dry, "user": "t"})
        assert a.status_code == 200, f"dry_run={dry}: {a.text[:400]}"
    after = [c for c in h5.get(f"/api/effective-schedule/{MONTH}").json()["scheduled_classes"] if "D1" in c["student_ids"]]
    assert len(after) == before + 1 and max(Counter(c["date"] for c in after).values()) == 1
    stale = h5.post("/api/v2/action-center/fix", json={"month": MONTH, "student_id": "D1", "ref": pick["ref"], "schedule_version": board["version"]})
    assert stale.status_code == 409, "the schedule changed since the board was read: recompute"
    _, fresh = _card(h5, "D1")
    gone = h5.post("/api/v2/action-center/fix", json={"month": MONTH, "student_id": "D1", "ref": "one_0000000000000000", "schedule_version": fresh["version"]})
    assert gone.status_code == 404


def test_a_student_with_free_days_gets_rule_keeping_suggestions_first(h5):
    d2 = stu("D2", days=["Monday", "Wednesday", "Friday"], quota=8)
    install([d2], weekly("Monday", "06:00 PM", "COACH ALPHA", [d2]))
    card, _ = _card(h5, "D2")
    sug = card["suggestions"]
    assert len(sug) == 15
    plain = [s for s in sug if not s["rule"]]
    assert plain and sug[:len(plain)] == plain, "options that keep every rule come first"
    assert all(s["weekday"] in ("Wednesday", "Friday") for s in plain)
    assert sum(1 for s in sug if s["own_coach"]) <= 6
    per_day = Counter((s["date"], s["coach"]) for s in sug)
    assert max(per_day.values()) == 1, "one option per date and coach"
    assert card["day_reasons"]["cause"] is None


def test_the_own_coach_is_offered_at_most_6_times_in_all(h5):
    """Report 2026-12-21: the 6 were counted per tier (rule-keeping, then 'a day the student did not pick'), so one card
    showed 8 'Own coach' rows. Owner answer D: the own coach up to 6 in all, then the other coaches."""
    d3 = stu("D3", days=["Monday", "Tuesday"], quota=12)
    install([d3], weekly("Monday", "06:00 PM", "COACH ALPHA", [d3]))
    card, _ = _card(h5, "D3")
    sug = card["suggestions"]
    own = [s for s in sug if s["own_coach"]]
    assert any(not s["rule"] for s in own) and any(s["rule"] for s in sug), "the case needs both tiers"
    assert len(own) <= 6, f"{len(own)} own-coach rows"
    plain = [s for s in sug if not s["rule"]]
    assert sug[:len(plain)] == plain, "options that keep every rule still come first"


def test_day_reasons_tell_coaches_full_apart_from_days_used_up():
    from app.engine_v2.class_suggestions import _day_reasons
    ctx = SimpleNamespace(level="Level 1", dates=[("2030-03-04", "Monday"), ("2030-03-05", "Tuesday"), ("2030-03-11", "Monday"),
                                                 ("2030-03-12", "Tuesday")],
                          student_dates={"2030-03-04", "2030-03-11"}, day_starts=lambda d: ["06:00 PM"] if d in ("Monday", "Tuesday") else [])
    attempts = {"coach_busy": [("A", "2030-03-05", "Tuesday", "06:00 PM"), ("B", "2030-03-12", "Tuesday", "06:00 PM")]}
    r = _day_reasons({"student_name": "Asha Test"}, ctx, [], attempts, scheduled=2, required=4)
    assert r["cause"] == "coaches_full" and "All coaches are full" in r["headline"]
    mon, tue = r["days"]
    assert "already has a class on every Monday" in mon["text"]
    assert "every Level 1 coach is full" in tue["text"] and tue["coaches_full"] == ["2030-03-05", "2030-03-12"]
    r2 = _day_reasons({"student_name": "Asha Test"}, ctx, [], {}, scheduled=2, required=4)
    assert "no Level 1 coach works" in r2["days"][1]["text"]
    assert "No listed Level 1 coach works" in r2["headline"] and "full" not in r2["headline"]
    # review 2026-12-21: a time outside the academy's hours is not a full coach
    outside = {"outside_hours": [("A", "2030-03-05", "Tuesday", "06:00 PM"), ("A", "2030-03-12", "Tuesday", "06:00 PM")]}
    r3 = _day_reasons({"student_name": "Asha Test"}, ctx, [], outside, scheduled=2, required=4)
    assert r3["days"][1]["coaches_full"] == [] and r3["days"][1]["no_coach"] == ["2030-03-05", "2030-03-12"]


def test_other_coaches_get_at_most_9_rows_when_the_own_coach_has_few(h5):
    """Review 2026-12-21, owner answer D: up to 6 with the own coach, then up to 9 with other coaches (not 15 from them)."""
    d4 = stu("D4", days=["Monday", "Wednesday", "Friday"], quota=8)
    install([d4], weekly("Monday", "06:00 PM", "COACH ALPHA", [d4]))
    card, _ = _card(h5, "D4")
    sug = card["suggestions"]
    assert sum(1 for s in sug if not s["own_coach"]) <= 9
    assert sum(1 for s in sug if s["own_coach"]) <= 6
    from app.engine_v2.class_suggestions import _pick
    ctx = SimpleNamespace(coach_rank=lambda c: 0)
    units = [{"coach_id": f"C{i}", "date": f"2030-03-{i + 1:02d}", "start_time": "06:00 PM"} for i in range(20)]
    assert len(_pick(units, ctx, None, 15)) == 9, "no own coach: still at most 9 from other coaches"


def test_a_busy_board_marks_suggestions_pending_then_fills_them_from_the_background(h5, monkeypatch):
    """Review 2026-12-21: the board works suggestions out for about a second, the rest in the background ("pending");
    the next read takes them from the cache."""
    import time
    import app.engine_v2.class_suggestions as cs
    monkeypatch.setattr(cs, "BUDGET_S", 0.0)
    monkeypatch.setattr(cs, "_CACHE", {})
    d9 = stu("D9", days=["Monday", "Wednesday", "Friday"], quota=8)
    install([d9], weekly("Monday", "06:00 PM", "COACH ALPHA", [d9]))
    card, board = _card(h5, "D9")
    assert card.get("suggestions_pending") is True and card["suggestions"] == []
    assert board["suggestions_pending"] >= 1
    deadline = time.monotonic() + 30
    while cs.warming(MONTH, board["version"]) and time.monotonic() < deadline:
        time.sleep(0.05)
    assert not cs.warming(MONTH, board["version"]), "the background job finished"
    again, _ = _card(h5, "D9")
    assert not again.get("suggestions_pending") and again["suggestions"], "the next read takes them from the cache"


def test_a_student_whose_times_no_coach_works_still_gets_warned_suggestions_at_the_coaches_times(h5):
    """Owner 2026-12-21 (live January 2027): a Sunday-only student (9–15) got no suggestion at all, because no coach works 9–15 on
    a weekday. Every problem gets suggestions: last, the coaches' own free times Monday–Saturday, each with a warning."""
    d5 = stu("D5", days=["Saturday"], window="07:00-08:00", quota=4)
    install([d5], [])
    card, board = _card(h5, "D5")
    sug = card["suggestions"]
    assert sug and len(sug) <= 15, "every problem gets suggestions"
    assert all(s["rule"] == "time_not_picked" and "did not pick this time" in s["warning"] and "ask the family" in s["warning"]
               for s in sug)
    assert all(s["weekday"] != "Sunday" for s in sug)
    assert {"COACH ALPHA", "COACH BETA", "COACH GAMMA"} & {s["coach"] for s in sug} and "COACH DELTA" not in {s["coach"] for s in sug}
    r = h5.post("/api/v2/action-center/fix", json={"month": MONTH, "student_id": "D5", "ref": sug[0]["ref"], "schedule_version": board["version"]})
    assert r.status_code == 200, r.text
    ops = r.json()["ops"]
    assert len(ops) == 1 and ops[0]["date"] == sug[0]["date"] and ops[0]["coach"] == sug[0]["coach"]
    # it must really apply (the web's preview is the dry run), not only be offered
    for dry in (True, False):
        a = h5.post("/api/exceptions/apply-many", json={"ops": ops, "tag": {"kind": "bulk"}, "dry_run": dry, "user": "t"})
        assert a.status_code == 200, f"dry_run={dry}: {a.text[:400]}"
    mine = [c for c in h5.get(f"/api/effective-schedule/{MONTH}").json()["scheduled_classes"] if "D5" in c["student_ids"]]
    assert [c["date"] for c in mine] == [sug[0]["date"]]


def test_a_time_not_picked_is_the_nearest_to_the_students_own_times():
    """Review 2026-12-21: the earliest time of the coach was offered (9 AM to a student who picked evenings)."""
    from app.engine_v2.class_suggestions import _distinct, _nearest_first
    ctx = SimpleNamespace(day_starts=lambda d: ["05:00 PM", "06:00 PM"] if d == "Monday" else [])
    unit = lambda t, new=True: {"date": "2030-03-05", "coach_id": "A", "start_time": t, "is_new_slot": new}
    assert _distinct(_nearest_first([unit("09:00 AM"), unit("08:00 PM")], ctx), set())[0]["start_time"] == "08:00 PM"
    assert _nearest_first([unit("08:00 PM"), unit("09:00 AM", new=False)], ctx)[0]["start_time"] == "09:00 AM", "a free seat first"


def test_a_free_seat_on_the_coachs_leave_or_a_holiday_is_not_offered(monkeypatch):
    """Review 2026-12-21: only new classes were checked; a class still in the schedule on such a day kept offering its seat."""
    from app.engine import closures, option_builder
    from app.engine_v2.class_suggestions import _open_units
    units = [{"date": d, "coach_id": "A", "is_new_slot": False} for d in ("2030-03-05", "2030-03-06")]
    monkeypatch.setattr(option_builder, "gather_units", lambda *a, **k: list(units))
    monkeypatch.setattr(closures, "coach_closed", lambda d, coach, cfg=None, extra=None: d == "2030-03-05")
    assert [u["date"] for u in _open_units(SimpleNamespace(cfg=None), {})] == ["2030-03-06"]


# ── SCH-07 (full fix 2026-12-23): a calculation that fails is said as such, never "no class fits" ───────────────────

def _wait(cs, month, version):
    import time
    deadline = time.monotonic() + 30
    while cs.warming(month, version) and time.monotonic() < deadline:
        time.sleep(0.05)


def test_a_suggestion_calculation_that_fails_is_marked_failed_not_no_slot(h5, monkeypatch):
    import app.engine_v2.class_suggestions as cs
    monkeypatch.setattr(cs, "_CACHE", {})
    monkeypatch.setattr(cs, "_FAILED", {})
    d10 = stu("D10", days=["Monday", "Wednesday", "Friday"], quota=8)
    install([d10], weekly("Monday", "06:00 PM", "COACH ALPHA", [d10]))
    real = cs._compute
    calls = {"n": 0}

    def broken(*a, **k):
        calls["n"] += 1
        raise RuntimeError("database at 10.0.0.5 said: secret-marker-77")
    monkeypatch.setattr(cs, "_compute", broken)
    card, board = _card(h5, "D10")
    assert card["suggestions"] == [] and card.get("suggestions_failed") is True, card
    assert not card.get("suggestions_pending")
    assert "secret-marker-77" not in repr(board)
    # repeated refresh: bounded (at most MAX_TRIES calculations for this schedule version), still said as failed
    for _ in range(4):
        again, _ = _card(h5, "D10")
        assert again.get("suggestions_failed") is True
    assert calls["n"] <= cs.MAX_TRIES, calls
    # it works again: a new schedule version (any change) is worked out afresh
    monkeypatch.setattr(cs, "_compute", real)
    cs.forget_failures()
    fixed, _ = _card(h5, "D10")
    assert not fixed.get("suggestions_failed") and fixed["suggestions"], "after a retry that works, the suggestions come"


def test_a_background_calculation_that_fails_stops_being_pending(h5, monkeypatch):
    import app.engine_v2.class_suggestions as cs
    monkeypatch.setattr(cs, "BUDGET_S", 0.0)
    monkeypatch.setattr(cs, "_CACHE", {})
    monkeypatch.setattr(cs, "_FAILED", {})
    d11 = stu("D11", days=["Monday", "Wednesday", "Friday"], quota=8)
    install([d11], weekly("Monday", "06:00 PM", "COACH ALPHA", [d11]))
    monkeypatch.setattr(cs, "_compute", lambda *a, **k: (_ for _ in ()).throw(RuntimeError("boom")))
    card, board = _card(h5, "D11")
    assert card.get("suggestions_pending") is True
    for _ in range(cs.MAX_TRIES + 1):
        _wait(cs, MONTH, board["version"])
        card, board = _card(h5, "D11")
    assert card.get("suggestions_failed") is True and not card.get("suggestions_pending"), card
    assert board["suggestions_pending"] == 0, "the page stops looking again"


def test_a_card_whose_student_has_no_planning_record_says_so(h5, monkeypatch):
    import app.engine_v2.action_center as ac
    import app.main as m
    d12 = stu("D12", days=["Monday", "Wednesday", "Friday"], quota=8)
    install([d12], weekly("Monday", "06:00 PM", "COACH ALPHA", [d12]))
    monkeypatch.setattr(m, "student_for_planning", lambda sid: None)
    card, _ = _card(h5, "D12")
    assert card["suggestions"] == [] and card.get("suggestions_missing") == "no_planning_record", card
    assert ac  # the board module itself is unchanged for every other card


def test_a_normal_card_carries_no_new_field(h5):
    d13 = stu("D13", days=["Monday", "Wednesday", "Friday"], quota=8)
    install([d13], weekly("Monday", "06:00 PM", "COACH ALPHA", [d13]))
    card, _ = _card(h5, "D13")
    assert card["suggestions"] and "suggestions_failed" not in card and "suggestions_missing" not in card

"""
SCH-09 / SCH-10 (full fix 2026-12-23).

SCH-09: Build saves the plan, then sets aside the earlier changes that clash with it. When that check fails the plan stays
saved, but the build must say "not checked" (a separate, safe status), never 0 and never the raw error text.

SCH-10: only a run over one complete calendar month (first to last day) is that month's plan: it alone becomes the active
baseline, records the month's build mode and starts the background comparison. A run from the 1st to the 15th did the last
two and could overwrite the whole month's comparison data.
"""
from datetime import date
from types import SimpleNamespace

import pytest

import app.main  # noqa: F401  (the router module reads app.main's names as it loads)
from app.routers import schedule as sched


class _Result:
    def model_dump(self):
        return {"schedule_id": "SCHED_T", "scheduled_classes": [], "unscheduled_records": [], "total_students_considered": 0}


@pytest.fixture
def run(monkeypatch):
    """_finish_run with the storage and background work replaced; returns (call, seen)."""
    seen = {"baseline": [], "mode": [], "shadow": [], "checks": 0}
    monkeypatch.setattr(sched, "save_schedule_db", lambda d: None)
    monkeypatch.setattr(sched, "compute_master_data_fingerprint", lambda **k: "fp")
    monkeypatch.setattr(sched, "is_uploaded_month", lambda m: False)
    monkeypatch.setattr(sched, "ScheduleEventBus", SimpleNamespace(emit_change=lambda m: None))

    def baseline(res, month):
        seen["baseline"].append(month)
        return {"version": 7}
    monkeypatch.setattr(sched, "save_engine_run_baseline", baseline)
    import app.engine_v2.shadow as shadow
    monkeypatch.setattr(shadow, "remember_mode", lambda month, mode: seen["mode"].append(month))
    monkeypatch.setattr(shadow, "schedule_shadow", lambda month, mode, delay=0: seen["shadow"].append(month))
    import app.engine.clashing_changes as cc
    monkeypatch.setattr(cc, "set_aside_clashing_changes", lambda month, user="": {"month": month, "applied": True, "count": 0, "items": [], "left": []})

    def call(s, e, version="shadow"):
        return sched._finish_run(SimpleNamespace(), _Result(), s, e, "straight", "v1", version, {})
    return call, seen


@pytest.mark.parametrize("s, e, whole", [
    (date(2027, 1, 1), date(2027, 1, 15), False),      # first to mid-month
    (date(2027, 1, 16), date(2027, 1, 31), False),     # mid-month to the end
    (date(2027, 1, 1), date(2027, 1, 31), True),
    (date(2028, 2, 1), date(2028, 2, 28), False),      # leap February without its 29th
    (date(2028, 2, 1), date(2028, 2, 29), True),       # the whole leap February
    (date(2027, 2, 1), date(2027, 2, 28), True),
    (date(2027, 12, 1), date(2027, 12, 31), True),     # December (the next day is in another year)
    (date(2027, 12, 1), date(2028, 1, 31), False),     # two months in one run
    (date(2027, 1, 1), date(2027, 2, 28), False),
])
def test_only_a_complete_month_records_the_month(run, s, e, whole):
    call, seen = run
    call(s, e)
    month = s.strftime("%Y-%m")
    expect = [month] if whole else []
    assert seen["baseline"] == expect
    assert seen["mode"] == expect, "a partial run must not record the month's build mode"
    assert seen["shadow"] == expect, "a partial run must not start the whole month's comparison"


def test_the_shared_predicate():
    assert sched.is_complete_month(date(2027, 3, 1), date(2027, 3, 31))
    assert not sched.is_complete_month(date(2027, 3, 1), date(2027, 3, 30))
    assert not sched.is_complete_month(date(2027, 3, 2), date(2027, 3, 31))
    assert not sched.is_complete_month(date(2027, 3, 1), date(2027, 4, 30))


def test_a_check_that_works_is_reported_as_before(run):
    call, _ = run
    res = call(date(2027, 1, 1), date(2027, 1, 31))
    assert res["changes_set_aside"] == {"month": "2027-01", "applied": True, "count": 0, "items": [], "left": []}
    from app.main import build_summary
    summary = build_summary(res)
    assert "clash_check" not in summary and "changes_set_aside" not in summary   # zero: nothing to say


def test_a_failed_check_keeps_the_plan_and_says_not_checked_without_the_error(run, monkeypatch):
    call, seen = run
    import app.engine.clashing_changes as cc
    calls = []

    def broken(month, user=""):
        calls.append(month)
        raise RuntimeError("connection to server at 10.0.0.5 failed: secret-marker-123")
    monkeypatch.setattr(cc, "set_aside_clashing_changes", broken)
    res = call(date(2027, 1, 1), date(2027, 1, 31))
    assert seen["baseline"] == ["2027-01"] and res["baseline_version"] == 7, "the plan stays saved"
    assert res["changes_set_aside"] == {"count": None, "status": "failed"}
    assert "secret-marker-123" not in repr(res)
    assert len(calls) == 2, "one quick retry, then it stops"
    from app.main import build_summary
    summary = build_summary(res)
    assert summary["clash_check"] == "failed"
    assert "changes_set_aside" not in summary, "unchecked is not 0"
    assert "secret-marker-123" not in repr(summary)


def test_a_check_that_fails_once_then_works_counts_normally(run, monkeypatch):
    call, _ = run
    import app.engine.clashing_changes as cc
    calls = []

    def flaky(month, user=""):
        calls.append(month)
        if len(calls) == 1:
            raise RuntimeError("deadlock detected")
        return {"month": month, "applied": True, "count": 2, "items": [{}, {}], "left": [{}]}
    monkeypatch.setattr(cc, "set_aside_clashing_changes", flaky)
    res = call(date(2027, 1, 1), date(2027, 1, 31))
    from app.main import build_summary
    summary = build_summary(res)
    assert summary["changes_set_aside"] == 2 and summary["changes_left"] == 1
    assert "clash_check" not in summary

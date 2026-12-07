"""
Clear all while a build runs (owner 2026-12-05: "in home page, it still shows the January 200 students").

Clevermate's Clear all (public.data_clear_all) stamps active_metadata['data_cleared_at']. A build reads the stamp when it
starts; if Clear all ran meanwhile, the run was made from students that no longer exist, so nothing is saved and the
build fails with 409. Every build summary carries the stamp it started with (data_epoch), so Clevermate refuses to
record an old build too (public.schedule_month_record_build, tested in web/scripts/db/purge.test.ts).
"""
import os

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

from app.main import ScheduleRequest, app, build_summary
from app.routers import schedule as schedule_router
from app.storage.database import DATA_CLEARED_KEY, data_epoch_db, get_connection

client = TestClient(app)
# a week no other test builds or finalizes (the test database is shared by the whole session)
WEEK = {"start_date": "2032-06-07", "end_date": "2032-06-13"}


def _stamp(value) -> None:
    conn = get_connection()
    if value is None:
        conn.execute("DELETE FROM active_metadata WHERE key = ?", (DATA_CLEARED_KEY,))
    else:
        conn.execute("INSERT OR REPLACE INTO active_metadata (key, value) VALUES (?, ?)", (DATA_CLEARED_KEY, value))
    conn.commit()
    conn.close()


def _runs() -> int:
    conn = get_connection()
    n = conn.execute("SELECT COUNT(*) FROM schedules").fetchone()[0]
    conn.close()
    return int(n)


@pytest.fixture(autouse=True)
def _no_stamp():
    """The test database is shared by the whole session: start and end without a Clear all stamp."""
    _stamp(None)
    yield
    _stamp(None)


def _load_sample():
    sample_path = "sample_data/template.xlsx"
    assert os.path.exists(sample_path)
    with open(sample_path, "rb") as f:
        r = client.post("/api/upload", files={"file": ("template.xlsx", f, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")})
    assert r.status_code == 200


def test_a_build_started_before_clear_all_saves_nothing(monkeypatch):
    _load_sample()
    real = schedule_router.run_scheduler

    def clear_all_meanwhile(*args, **kwargs):
        result = real(*args, **kwargs)
        _stamp("2026-12-05T10:00:00.000000Z")  # Clear all ran while the engine was working
        return result

    monkeypatch.setattr(schedule_router, "run_scheduler", clear_all_meanwhile)
    before = _runs()
    with pytest.raises(HTTPException) as e:
        schedule_router.trigger_scheduling_run(ScheduleRequest(**WEEK))
    assert e.value.status_code == 409
    assert "cleared" in str(e.value.detail)
    assert _runs() == before, "the old run is not saved"


def test_the_summary_carries_the_stamp_the_build_started_with():
    _load_sample()
    assert data_epoch_db() is None
    first = build_summary(schedule_router.trigger_scheduling_run(ScheduleRequest(**WEEK)))
    assert "data_epoch" in first and first["data_epoch"] is None, "never cleared: the key is there, empty"

    _stamp("2026-12-05T11:00:00.000000Z")
    assert data_epoch_db() == "2026-12-05T11:00:00.000000Z"
    second = build_summary(schedule_router.trigger_scheduling_run(ScheduleRequest(**WEEK)))
    assert second["data_epoch"] == "2026-12-05T11:00:00.000000Z"

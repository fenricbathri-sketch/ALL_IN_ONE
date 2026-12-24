"""
The SQLite -> Postgres translation used when the engine runs on the Clevermate database (SCHEDULER_DB_URL).
Pure unit tests; the round trip against real Postgres runs the whole suite in Postgres mode
(SCHEDULER_TEST_PG_URL, see tests/conftest.py).
"""
import pytest

from app.storage.pg_compat import CompatRow, _replace_placeholders, translate


def test_the_connections_carry_the_commit_the_engine_was_built_from(monkeypatch):
    from app.storage.pg_compat import connection_name
    for key in ("RAILWAY_GIT_COMMIT_SHA", "RENDER_GIT_COMMIT"):
        monkeypatch.delenv(key, raising=False)
    assert connection_name() == "clevermate-scheduler"
    monkeypatch.setenv("RAILWAY_GIT_COMMIT_SHA", "ABCDEF0123456789")
    assert connection_name() == "clevermate-scheduler abcdef0"


def test_ddl_and_pragmas_are_no_ops():
    assert translate("CREATE TABLE IF NOT EXISTS x (a TEXT)") == (None, False)
    assert translate("  create index if not exists i on x(a)") == (None, False)
    assert translate("PRAGMA journal_mode=WAL") == (None, False)


def test_insert_or_replace_becomes_upsert_on_the_primary_key():
    sql, wants = translate("INSERT OR REPLACE INTO active_metadata (key, value) VALUES ('k', ?)")
    assert sql == "INSERT INTO active_metadata (key, value) VALUES ('k', ?) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value"
    assert wants is False


def test_insert_or_replace_into_views_lets_the_trigger_upsert():
    sql, _ = translate("INSERT OR REPLACE INTO students (student_id, student_name) VALUES (?, ?)")
    assert sql == "INSERT INTO students (student_id, student_name) VALUES (?, ?)"


def test_insert_or_ignore():
    sql, _ = translate("INSERT OR IGNORE INTO batches (batch_id, batch_name) VALUES (?, ?)")
    assert sql.endswith("ON CONFLICT DO NOTHING")


def test_unknown_table_for_replace_fails_loudly():
    with pytest.raises(ValueError):
        translate("INSERT OR REPLACE INTO mystery (a) VALUES (?)")


def test_serial_tables_return_their_id():
    sql, wants = translate("INSERT INTO activity_log (created_at, month) VALUES (?, ?)")
    assert sql.endswith("RETURNING id") and wants is True


def test_user_column_is_quoted_for_audit_logs():
    sql, _ = translate("INSERT INTO audit_logs (id, timestamp, user, action) VALUES (?, ?, ?, ?)")
    assert '"user"' in sql and "timestamp" in sql


def test_placeholders_and_percent_signs():
    assert _replace_placeholders("SELECT * FROM t WHERE a = ? AND b LIKE '%?%' AND c = ?") == \
        "SELECT * FROM t WHERE a = %s AND b LIKE '%%?%%' AND c = %s"
    assert _replace_placeholders("SELECT 5 % 2 WHERE x = ?") == "SELECT 5 %% 2 WHERE x = %s"


def test_rows_behave_like_sqlite_rows():
    r = CompatRow(["a", "Student_Name"], [1, "X"])
    assert r[0] == 1 and r["a"] == 1 and r["student_name"] == "X"
    assert dict(zip(r.keys(), r)) == {"a": 1, "Student_Name": "X"}
    assert dict(r) == {"a": 1, "Student_Name": "X"} if hasattr(r, "keys") else True


# --- Idle connections are closed so a sleeping host can sleep (docs/perf/BASELINE_2026-12-14.md, A4) ---------------

import time

from app.storage import pg_compat


class _FakeRaw:
    """Stands in for a psycopg connection: the pool only uses closed / autocommit / close() / rollback()."""

    def __init__(self):
        self.closed = False
        self.autocommit = True

    def close(self):
        self.closed = True

    def rollback(self):
        pass


class _Clock:
    def __init__(self):
        self.now = 1000.0

    def __call__(self):
        return self.now


def _pool(monkeypatch, idle_close, *, real_timer=False):
    made = []

    def new(self):
        raw = _FakeRaw()
        made.append(raw)
        return raw

    monkeypatch.setattr(pg_compat._Pool, "_new", new)
    pool = pg_compat._Pool("postgresql://not-used", idle_close=idle_close)
    delays = []
    if not real_timer:
        clock = _Clock()
        monkeypatch.setattr(pg_compat, "_monotonic", clock)
        monkeypatch.setattr(pool, "_schedule_idle_close", lambda delay: delays.append(delay) if pool.idle_close else None)
        return pool, made, clock, delays
    return pool, made, None, delays


def test_idle_close_setting(monkeypatch):
    monkeypatch.delenv("SCHEDULER_DB_IDLE_CLOSE_SECONDS", raising=False)
    assert pg_compat.idle_close_seconds() == 120.0
    for raw, want in (("30", 30.0), ("0", 0.0), ("-5", 0.0), ("not a number", 120.0), ("  ", 120.0)):
        monkeypatch.setenv("SCHEDULER_DB_IDLE_CLOSE_SECONDS", raw)
        assert pg_compat.idle_close_seconds() == want


def test_a_fresh_connection_is_reused(monkeypatch):
    pool, made, clock, delays = _pool(monkeypatch, 120)
    a = pool.acquire()
    pool.release(a)
    clock.now += 119
    assert pool.acquire() is a
    assert len(made) == 1 and not a.closed
    assert delays == [120]  # putting a connection back arms the idle timer


def test_the_timer_closes_idle_connections_and_empties_the_pool(monkeypatch):
    pool, made, clock, delays = _pool(monkeypatch, 120)
    a, b = pool.acquire(), pool.acquire()
    pool.release(a)
    pool.release(b)
    clock.now += 120
    delays.clear()
    pool._close_idle()
    assert a.closed and b.closed
    assert pool.idle_count() == 0
    assert delays == []  # nothing left, so nothing keeps running


def test_the_timer_keeps_recently_used_connections_and_re_arms(monkeypatch):
    pool, made, clock, delays = _pool(monkeypatch, 120)
    a, b = pool.acquire(), pool.acquire()
    pool.release(a)          # put back at t
    clock.now += 100
    pool.release(b)          # put back at t + 100
    clock.now += 20          # t + 120: a is idle 120 s, b only 20 s
    delays.clear()
    pool._close_idle()
    assert a.closed and not b.closed
    assert pool.idle_count() == 1
    assert delays == [100]   # b expires 100 s from now
    assert pool.acquire() is b


def test_acquire_never_hands_out_a_stale_connection(monkeypatch):
    pool, made, clock, _ = _pool(monkeypatch, 120)
    a = pool.acquire()
    pool.release(a)
    clock.now += 121         # the timer has not run (late, or the thread was busy)
    c = pool.acquire()
    assert c is not a and a.closed
    assert len(made) == 2


def test_lifo_order_survives_the_timer(monkeypatch):
    pool, made, clock, _ = _pool(monkeypatch, 120)
    a, b, c = pool.acquire(), pool.acquire(), pool.acquire()
    for raw in (a, b, c):
        pool.release(raw)
        clock.now += 1
    pool._close_idle()       # nothing is old enough to close
    assert pool.acquire() is c  # the most recently used still comes out first
    assert pool.acquire() is b


def test_zero_keeps_connections_open_forever(monkeypatch):
    pool, made, clock, delays = _pool(monkeypatch, 0)
    a = pool.acquire()
    pool.release(a)
    clock.now += 10 ** 6
    assert pool.acquire() is a and not a.closed
    assert delays == []


def test_a_full_pool_still_closes_the_extra_connection(monkeypatch):
    pool, made, clock, _ = _pool(monkeypatch, 120)
    raws = [pool.acquire() for _ in range(pool.size + 1)]
    for raw in raws:
        pool.release(raw)
    assert raws[-1].closed
    assert pool.idle_count() == pool.size


def test_the_real_timer_closes_idle_connections(monkeypatch):
    pool, made, _, _ = _pool(monkeypatch, 0.2, real_timer=True)
    a, b = pool.acquire(), pool.acquire()
    pool.release(a)
    pool.release(b)
    deadline = time.monotonic() + 5
    while time.monotonic() < deadline and not (a.closed and b.closed):
        time.sleep(0.02)
    assert a.closed and b.closed
    assert pool.idle_count() == 0
    deadline = time.monotonic() + 2
    while time.monotonic() < deadline and pool._timer is not None:
        time.sleep(0.02)
    assert pool._timer is None  # no thread left behind

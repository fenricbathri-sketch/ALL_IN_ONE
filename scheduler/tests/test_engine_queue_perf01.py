"""PERF-01 (full fix 2026-12-23): the engine queue on one worker: duplicates merge only while queued and only within one scope,
a failed task says so, and a task unknown after a restart is reported as unknown (the web answers "Build again", never a guess)."""
import threading
import time

from app.engine.engine_queue import EngineQueueManager


def _wait(task, timeout=10.0):
    t0 = time.time()
    while task.status in ("queued", "running") and time.time() - t0 < timeout:
        time.sleep(0.02)
    return task.status


def test_duplicates_merge_while_queued_and_only_within_one_scope():
    q = EngineQueueManager()
    gate, ran = threading.Event(), []
    q.register_handler("perf01_block", lambda p: (gate.wait(5), {"ok": True})[1], emits_change=False)
    q.register_handler("perf01_build", lambda p: (ran.append(dict(p)), {"ok": True})[1], emits_change=False)
    blocker = q.enqueue_task("perf01_block", {"month": "2030-03"})
    t0 = time.time()
    while blocker.status == "queued" and time.time() - t0 < 5:
        time.sleep(0.02)
    a = q.enqueue_task("perf01_build", {"month": "2030-03", "level_mixing": "straight"})
    b = q.enqueue_task("perf01_build", {"month": "2030-03", "level_mixing": "mixed"})
    other = q.enqueue_task("perf01_build", {"month": "2030-03", "scope": "what_if"})
    later = q.enqueue_task("perf01_build", {"month": "2030-04"})
    assert a is b and a.payload["level_mixing"] == "mixed", "the newest wish wins, one build"
    assert other is not a and later is not a
    gate.set()
    assert [_wait(t) for t in (a, other, later)] == ["completed"] * 3
    assert len(ran) == 3, "one run per scope and month, in order on the one worker"
    again = q.enqueue_task("perf01_build", {"month": "2030-03"})
    assert again is not a, "a finished task is never merged into: a new build is a new task"
    assert _wait(again) == "completed"


def test_a_failed_task_says_so_and_an_unknown_one_is_unknown():
    q = EngineQueueManager()
    q.register_handler("perf01_fail", lambda p: (_ for _ in ()).throw(RuntimeError("boom")), emits_change=False)
    t = q.enqueue_task("perf01_fail", {"month": "2030-03"})
    assert _wait(t) == "failed" and "boom" in (t.error or "")
    assert q.get_task("not-a-task-id") is None   # after a restart every id is unknown: the web route turns this into 404 "Build again"

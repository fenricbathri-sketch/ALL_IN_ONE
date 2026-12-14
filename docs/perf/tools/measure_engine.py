"""
Phase 0 (OPTIMIZATION_PROMPT.md) — engine measurement rig. Read-only toward everything real.

Builds a SYNTHETIC academy (bench.egress_h1b.build_academy: "Student 1", "COACH01", no real data) in a throw-away
SQLite file, then in a FRESH process measures, for every heavy engine endpoint:
  cold first call (ms), warm p50 / p95 over N calls, answer size raw / gzip-6 / brotli-5, DB round trips and bytes,
  process RSS after the call; the start-up warm-up's cost; every in-process cache's size; and writes the answers as
  golden JSON (sorted keys) + sha256, so later phases can prove "identical".

    cd scheduler
    python ../docs/perf/tools/measure_engine.py build   --out <dir> [--students 200 --coaches 10 --seed 5]
    python ../docs/perf/tools/measure_engine.py measure --out <dir> [--runs 20]
    python ../docs/perf/tools/measure_engine.py warmup  --out <dir>

Never points at scheduler/data/chess_scheduler.db or legacy/ (bench._common refuses them); SCHEDULER_DB_URL is removed.
"""
import argparse
import gc
import gzip
import hashlib
import json
import os
import pickle
import re
import shutil
import statistics
import sys
import tempfile
import time

HERE = os.path.dirname(os.path.abspath(__file__))
SCHEDULER_DIR = os.path.abspath(os.path.join(HERE, "..", "..", "..", "scheduler"))
sys.path.insert(0, SCHEDULER_DIR)
os.chdir(SCHEDULER_DIR)


def rss_mb() -> float:
    import psutil
    return round(psutil.Process().memory_info().rss / 1e6, 1)


def sizeof(obj) -> int:
    try:
        return len(pickle.dumps(obj, protocol=pickle.HIGHEST_PROTOCOL))
    except Exception:
        return -1


def built_db(out: str) -> str:
    return os.path.join(out, "academy.db")


def cmd_build(a):
    os.makedirs(a.out, exist_ok=True)
    from bench.egress_h1b import build_academy
    t0 = time.perf_counter()
    times = build_academy(built_db(a.out), a.students, a.coaches, a.seed)
    meta = {"students": a.students, "coaches": a.coaches, "seed": a.seed, "build": times,
            "seconds": round(time.perf_counter() - t0, 1), "peak_rss_mb": rss_mb()}
    with open(os.path.join(a.out, "build.json"), "w") as f:
        json.dump(meta, f, indent=2)
    print(json.dumps(meta))


def fresh_copy(out: str) -> str:
    d = tempfile.mkdtemp(prefix="clevermate_perf_")
    p = os.path.join(d, "run.db")
    shutil.copyfile(built_db(out), p)
    return p


def endpoints(client, cur, nxt):
    """(label, method, url, json body) — what the screens call, as production's logs show."""
    eps = []
    for mo in (cur, nxt):
        eps += [
            (f"effective_schedule_{mo}", "GET", f"/api/effective-schedule?month={mo}", None),
            (f"latest_active_{mo}", "GET", f"/api/schedule/latest/active?month={mo}", None),
            (f"attention_issues_{mo}", "GET", f"/api/attention/issues?month={mo}", None),
            (f"action_center_compute0_{mo}", "GET", f"/api/action-center?month={mo}&compute=0", None),
            (f"action_center_{mo}", "GET", f"/api/action-center?month={mo}", None),
            (f"v2_action_center_{mo}", "GET", f"/api/v2/action-center?month={mo}", None),
            (f"v2_capacity_{mo}", "GET", f"/api/v2/capacity?month={mo}", None),
        ]
    eps += [
        ("master_students", "GET", "/api/master/students", None),
        ("master_batches", "GET", "/api/master/batches", None),
        ("master_coaches", "GET", "/api/master/coaches", None),
        ("master_stats", "GET", "/api/master/stats", None),
        ("engine_settings", "GET", "/api/engine/settings", None),
        ("config", "GET", "/api/config", None),
        ("v2_vacant_board", "POST", "/api/v2/vacant-batches/board", {"month": nxt}),
        ("v2_waiting_board", "POST", "/api/v2/waiting/board", {"month": nxt}),
        ("v2_reoptimise_board", "POST", "/api/v2/reoptimise/board", {"month": nxt}),
    ]
    return eps


def call(client, method, url, body):
    t0 = time.perf_counter()
    r = client.get(url) if method == "GET" else client.post(url, json=body)
    ms = (time.perf_counter() - t0) * 1000
    return r, ms


VOLATILE = re.compile(r"(^|_)(seconds|secs|ms|elapsed|duration|took|generated_at|computed_at|created_at|updated_at|timestamp|started_at|completed_at|run_id|task_id)$", re.I)


def strip_volatile(obj):
    """Timing and clock fields change on every run; everything else must be identical."""
    if isinstance(obj, dict):
        return {k: ("<volatile>" if VOLATILE.search(str(k)) else strip_volatile(v)) for k, v in obj.items()}
    if isinstance(obj, list):
        return [strip_volatile(v) for v in obj]
    return obj


def canon(content: bytes):
    try:
        obj = strip_volatile(json.loads(content))
        return json.dumps(obj, sort_keys=True, separators=(",", ":")).encode()
    except Exception:
        return content


def brotli_len(raw: bytes) -> int:
    try:
        import brotli
        return len(brotli.compress(raw, quality=5))
    except Exception:
        return -1


def cache_table():
    from app.storage import row_cache
    from app.engine import plan_cache, effective_schedule_service as ess, time_utils, rule_engine, coach_availability_service as cas
    from app import clevermate_config
    rows = {}
    rows["row_cache"] = {"stats": row_cache.stats()}
    rows["plan_cache"] = {"entries": len(plan_cache._CACHE), "stats": plan_cache.stats(), "bytes": sizeof(dict(plan_cache._CACHE))}
    for name in ("_EFFECTIVE_CACHE", "_DRY_RUN_CACHE", "_JSON_CACHE"):
        c = getattr(ess, name)
        rows[f"effective_schedule_service.{name}"] = {"entries": len(c), "bytes": sizeof(c)}
    rows["time_utils._PARSE_CACHE"] = {"entries": len(time_utils._PARSE_CACHE), "bytes": sizeof(time_utils._PARSE_CACHE)}
    rows["rule_engine._PARSE_CACHE"] = {"entries": len(rule_engine._PARSE_CACHE), "bytes": sizeof(rule_engine._PARSE_CACHE)}
    rows["rule_engine._RESOLVE_CACHE"] = {"entries": len(rule_engine._RESOLVE_CACHE), "bytes": sizeof(rule_engine._RESOLVE_CACHE)}
    rows["clevermate_config._CACHE"] = {"bytes": sizeof(clevermate_config._CACHE)}
    rows["coach_availability_service._DERIVED_CACHE"] = {"bytes": sizeof(cas._DERIVED_CACHE)}
    rows["coach_availability_service._UNIFIED_CACHE"] = {"bytes": sizeof(cas._UNIFIED_CACHE)}
    try:
        from app.engine_v2 import action_center as v2ac, vacancies
        rows["engine_v2.action_center._GLOBAL"] = {"entries": len(v2ac._GLOBAL), "bytes": sizeof(v2ac._GLOBAL)}
        rows["engine_v2.vacancies._BOARD_CACHE"] = {"entries": len(vacancies._BOARD_CACHE), "bytes": sizeof(dict(vacancies._BOARD_CACHE))}
    except Exception as e:
        rows["engine_v2"] = {"error": str(e)}
    mods = sorted(m for m in ("pandas", "numpy", "ortools", "openpyxl") if m in sys.modules)
    rows["heavy_modules_loaded"] = mods
    return rows


def cmd_measure(a):
    from bench._common import prepare_env
    from bench.egress_h1b import NOW, CUR, NXT
    path = fresh_copy(a.out)
    prepare_env(path, NOW)
    steps = [{"step": "python started", "rss_mb": rss_mb()}]
    t0 = time.perf_counter()
    from app import main as m
    steps.append({"step": "import app.main", "rss_mb": rss_mb(), "ms": round((time.perf_counter() - t0) * 1000)})
    t0 = time.perf_counter()
    m.startup_event()
    steps.append({"step": "startup_event (warm-up off)", "rss_mb": rss_mb(), "ms": round((time.perf_counter() - t0) * 1000)})
    from fastapi.testclient import TestClient
    client = TestClient(m.app)
    golden_dir = os.path.join(a.out, "golden")
    os.makedirs(golden_dir, exist_ok=True)
    results = []
    for label, method, url, body in endpoints(client, CUR, NXT):
        r, cold = call(client, method, url, body)
        raw = r.content
        warm = []
        for _ in range(a.runs):
            _, ms = call(client, method, url, body)
            warm.append(ms)
        warm.sort()
        c = canon(raw)
        with open(os.path.join(golden_dir, f"{label}.json"), "wb") as f:
            f.write(c)
        results.append({
            "label": label, "method": method, "url": url.split("?")[0], "status": r.status_code,
            "cold_ms": round(cold, 1), "warm_p50_ms": round(statistics.median(warm), 1),
            "warm_p95_ms": round(warm[max(0, int(len(warm) * 0.95) - 1)], 1),
            "raw_kb": round(len(raw) / 1024, 1), "gzip6_kb": round(len(gzip.compress(raw, 6)) / 1024, 1),
            "brotli5_kb": round(brotli_len(raw) / 1024, 1) if brotli_len(raw) >= 0 else None,
            "db_round_trips": r.headers.get("X-DB-Round-Trips"), "db_kb_read": round(int(r.headers.get("X-DB-Bytes-Read", 0) or 0) / 1024, 1),
            "sha256": hashlib.sha256(c).hexdigest()[:16], "rss_after_mb": rss_mb(),
        })
        print(json.dumps(results[-1]), flush=True)
    caches = cache_table()
    steps.append({"step": "after all endpoints", "rss_mb": rss_mb()})
    gc.collect()
    steps.append({"step": "after gc.collect()", "rss_mb": rss_mb()})
    out = {"now": NOW, "months": [CUR, NXT], "runs": a.runs, "steps": steps, "endpoints": results, "caches": caches}
    with open(os.path.join(a.out, "measure.json"), "w") as f:
        json.dump(out, f, indent=2)
    print(json.dumps({"steps": steps, "caches": caches}, indent=2))


def cmd_warmup(a):
    """What main._warm_start does on every start (and, with Serverless, on every wake), run inline and measured."""
    from bench._common import prepare_env
    from bench.egress_h1b import NOW
    path = fresh_copy(a.out)
    prepare_env(path, NOW)
    from app import main as m
    m.startup_event()
    from app.engine.effective_schedule_service import get_effective_schedule
    from app.action_center import compute_all_plans
    from app.storage import pg_compat
    import psutil
    from datetime import timedelta
    from app.engine import clock
    proc = psutil.Process()
    r0, c0 = rss_mb(), proc.cpu_times()
    tok = pg_compat.start_round_trip_count()
    t0 = time.perf_counter()
    today = clock.today()
    months = [today.strftime("%Y-%m"), (today.replace(day=1) + timedelta(days=32)).strftime("%Y-%m")]
    for mo in months:
        get_effective_schedule(mo)
    t1 = time.perf_counter()
    plans = {mo: compute_all_plans(mo) for mo in months}
    t2 = time.perf_counter()
    cnt = pg_compat.current_counter()
    pg_compat.stop_round_trip_count(tok)
    c1 = proc.cpu_times()
    out = {"months": months, "effective_schedules_s": round(t1 - t0, 2), "all_plans_s": round(t2 - t1, 2), "plans": plans,
           "cpu_s": round((c1.user + c1.system) - (c0.user + c0.system), 2), "rss_before_mb": r0, "rss_after_mb": rss_mb(),
           "db_round_trips": getattr(cnt, "n", None), "db_kb_read": round(getattr(cnt, "bytes_in", 0) / 1024, 1),
           "caches": cache_table()}
    with open(os.path.join(a.out, "warmup.json"), "w") as f:
        json.dump(out, f, indent=2, default=str)
    print(json.dumps(out, indent=2, default=str))


def cmd_golden(a):
    """
    Golden outputs only (no timing): every endpoint once, plus the Break handover pool / tester / suggestions for the
    first teaching coach over the first week of next month. Writes <out>/<golden-dir>/<label>.json and a manifest of
    sha256 hashes. Compare two manifests to prove "identical".
    """
    from bench._common import prepare_env
    from bench.egress_h1b import NOW, CUR, NXT
    path = fresh_copy(a.out)
    prepare_env(path, NOW)
    from app import main as m
    m.startup_event()
    from fastapi.testclient import TestClient
    client = TestClient(m.app)
    gdir = os.path.join(a.out, a.golden_dir)
    os.makedirs(gdir, exist_ok=True)
    eps = endpoints(client, CUR, NXT)
    coaches = client.get("/api/master/coaches").json()
    rows = coaches if isinstance(coaches, list) else (coaches.get("coaches") or [])
    names = sorted(str(c.get("coach_name")) for c in rows if c.get("coach_name") and (c.get("levels_handled") or c.get("qualified_levels")))
    if names:
        coach, other = names[0], names[1] if len(names) > 1 else names[0]
        week = {"coach": coach, "from_date": f"{NXT}-01", "to_date": f"{NXT}-07"}
        r = client.post("/api/v2/handover/pool", json=week)
        pool = r.json() if r.status_code == 200 else {}
        cls = pool.get("classes") or pool.get("pool") or []
        refs = [{"class_id": c.get("class_id"), "date": c.get("date")} for c in cls[:5] if isinstance(c, dict)]
        eps += [("handover_pool", "POST", "/api/v2/handover/pool", week),
                ("handover_evaluate", "POST", "/api/v2/handover/evaluate", {"coach": other, "classes": refs}),
                ("handover_suggest", "POST", "/api/v2/handover/suggest", {"classes": refs, "exclude": [coach]})]
    manifest = {}
    for label, method, url, body in eps:
        r, _ = call(client, method, url, body)
        c = canon(r.content)
        with open(os.path.join(gdir, f"{label}.json"), "wb") as f:
            f.write(c)
        manifest[label] = {"status": r.status_code, "bytes": len(c), "sha256": hashlib.sha256(c).hexdigest()}
    with open(os.path.join(gdir, "MANIFEST.json"), "w") as f:
        json.dump(manifest, f, indent=1, sort_keys=True)
    print(json.dumps(manifest, indent=1, sort_keys=True))


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("cmd", choices=["build", "measure", "warmup", "golden"])
    p.add_argument("--golden-dir", default="golden")
    p.add_argument("--out", required=True)
    p.add_argument("--students", type=int, default=200)
    p.add_argument("--coaches", type=int, default=10)
    p.add_argument("--seed", type=int, default=5)
    p.add_argument("--runs", type=int, default=20)
    a = p.parse_args()
    {"build": cmd_build, "measure": cmd_measure, "warmup": cmd_warmup, "golden": cmd_golden}[a.cmd](a)

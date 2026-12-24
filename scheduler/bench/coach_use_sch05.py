"""
SCH-05 (full fix 2026-12-23): does a coach stay idle while students go short, and why? Repeatable scenarios on a made-up academy
(a temp database, bench_v1.synthetic_academy, never the live data), March 2030, every student new, built by Engine v1 and Engine v2.

    python -m bench.coach_use_sch05 [--students 80] [--coaches 6] [--seed 7] [--out bench/coach_use_sch05.json]

Scenarios (the coaches of the base academy, changed one way each):
  base         as made
  equal        every coach the same levels, priority, hours, daily limits and monthly maximum (tied ranks)
  scarce       the top level taught by one coach on one day only, a quarter of the students on that level
  capacities   the first coach 6 classes a day, the last coach 1
  zero_hour    the last coach has no hours at all
  priority     every coach's level priorities turned round (1 <-> 3)
Measured per coach: class times in the month (the denominator of the waves, CoachLoad.slots), the first-share target (v2) and the
old first wave (v1), classes given, use %. Per build: classes needed / placed, students short, students with no class, seconds, and
"could an idle coach have served them": short students for whom a coach below 100 % teaches their level on a day the student is free
(day overlap only, not the minute or the batch: a "maybe", not a proof).
"""
import argparse
import copy
import json
import os
import tempfile
import time
from collections import Counter
from datetime import date

WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
DAY_MAX = ["mon_max", "tue_max", "wed_max", "thu_max", "fri_max", "sat_max", "sun_max"]


def scenarios(students, coaches, levels):
    out = {"base": (students, coaches)}
    c0 = coaches[0]
    eq = [dict(copy.deepcopy(c0), coach_name=c["coach_name"], clevermate_profile_id=c["clevermate_profile_id"],
               qualified_levels_priority={lvl: 1 for lvl in levels}, levels_handled=list(levels)) for c in coaches]
    out["equal"] = (students, eq)
    top = levels[-1]
    sc = copy.deepcopy(coaches)
    for i, c in enumerate(sc):
        c["qualified_levels_priority"].pop(top, None)
        c["levels_handled"] = [x for x in c["levels_handled"] if x != top]
    sc[0]["qualified_levels_priority"][top] = 1
    sc[0]["levels_handled"].append(top)
    sc[0]["availability"] = {"Saturday": sc[0]["availability"].get("Saturday") or ["10:00-13:00"]}
    sc[0].update({k: 0 for k in DAY_MAX}, sat_max=3)
    st = copy.deepcopy(students)
    for s in st[::4]:
        s["student_level"] = top
    out["scarce"] = (st, sc)
    cap = copy.deepcopy(coaches)
    cap[0].update({k: (6 if cap[0]["availability"].get(d) else 0) for k, d in zip(DAY_MAX, WEEKDAYS)}, monthly_capacity_max=200)
    cap[-1].update({k: (1 if cap[-1]["availability"].get(d) else 0) for k, d in zip(DAY_MAX, WEEKDAYS)})
    out["capacities"] = (students, cap)
    zh = copy.deepcopy(coaches)
    zh[-1].update({k: 0 for k in DAY_MAX}, availability={})
    out["zero_hour"] = (students, zh)
    pr = copy.deepcopy(coaches)
    for c in pr:
        c["qualified_levels_priority"] = {lvl: 4 - p for lvl, p in c["qualified_levels_priority"].items()}
    out["priority"] = (students, pr)
    return out


def measure(res, students, coaches, cfg, secs, month):
    from app.engine.coach_load import CoachLoad
    classes = res.get("scheduled_classes") or []
    sessions = Counter()
    seen = set()
    for c in classes:
        key = (c.get("date"), c.get("time_slot") or c.get("start_time"), c.get("coach_name"))
        if key not in seen:
            seen.add(key)
            sessions[c.get("coach_name")] += 1
    per = Counter(sid for c in classes for sid in c.get("student_ids") or [])
    short = {u["student_id"]: int(u.get("remaining_classes") or 0) for u in res.get("unscheduled_records") or [] if int(u.get("remaining_classes") or 0) > 0}
    load = CoachLoad(cfg, month, coaches)
    rows = []
    for c in coaches:
        n = c["coach_name"]
        slots = load.slots(n)
        rows.append({"coach": n, "class_times": slots, "first_share": load.first_classes(n, True), "first_old": load.first_classes(n, False),
                     "classes": sessions.get(n, 0), "use_pct": round(100 * sessions.get(n, 0) / slots) if slots else None})
    idle = [r["coach"] for r in rows if r["class_times"] and r["classes"] < r["class_times"]]
    by = {c["coach_name"]: c for c in coaches}
    maybe = 0
    for s in students:
        if s["student_id"] not in short:
            continue
        days = {d for d, w in (s.get("availability") or {}).items() if w}
        if any(s["student_level"] in by[n]["levels_handled"] and days & {d for d, w in (by[n].get("availability") or {}).items() if w} for n in idle):
            maybe += 1
    needed = sum(per[s["student_id"]] + short.get(s["student_id"], 0) for s in students)
    return {"needed": needed, "placed": sum(per.values()), "short_students": len(short), "short_classes": sum(short.values()),
            "zero_class_students": sum(1 for s in students if per[s["student_id"]] == 0), "maybe_served_by_idle_coach": maybe,
            "seconds": round(secs, 1), "coaches": rows}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--students", type=int, default=80)
    ap.add_argument("--coaches", type=int, default=6)
    ap.add_argument("--seed", type=int, default=7)
    ap.add_argument("--only", default="")
    ap.add_argument("--out", default="")
    args = ap.parse_args()
    tmp = tempfile.mkdtemp(prefix="sch05_")
    os.environ["CHESS_DB_PATH"] = os.path.join(tmp, "bench.db")
    os.environ["MK_FAKE_NOW"] = "2030-02-25T09:00"
    os.environ["MK_BACKGROUND_PLANS"] = "0"
    from bench.bench_v1 import _template_config, synthetic_academy
    from app.clevermate_config import build_clevermate_config
    from app.engine.scheduler import run_scheduler
    from app.models.coach import CoachModel
    from app.models.student import StudentModel
    from app.storage.database import get_connection, init_db
    init_db(os.environ["CHESS_DB_PATH"])
    cm = _template_config(None)
    cm["tournaments"] = {"mode": "manual"}
    students, coaches = synthetic_academy(args.students, args.coaches, cm, seed=args.seed)
    conn = get_connection(os.environ["CHESS_DB_PATH"])
    conn.execute("INSERT OR REPLACE INTO active_metadata (key, value) VALUES ('clevermate_config', ?)", (json.dumps(cm),))
    conn.commit()
    conn.close()
    import app.main as m
    levels = [f"Level {l['number']}" for l in sorted(cm.get("levels", []), key=lambda l: l["number"]) if l.get("active", True)]
    out = {"students": args.students, "coaches": args.coaches, "seed": args.seed, "month": "2030-03", "scenarios": {}}
    for name, (st, co) in scenarios(students, coaches, levels).items():
        if args.only and name not in args.only.split(","):
            continue
        cfg = build_clevermate_config(cm, co)
        m.set_current_config(cfg)
        row = {}
        for engine in ("v1", "v2"):
            t = time.perf_counter()
            res = run_scheduler([StudentModel(**s) for s in st], [CoachModel(**c) for c in co], date(2030, 3, 1), date(2030, 3, 31), cfg,
                                engine=engine, collector={}).model_dump()
            row[engine] = measure(res, st, co, cfg, time.perf_counter() - t, "2030-03")
        out["scenarios"][name] = row
        print(name, {e: {k: v for k, v in r.items() if k != "coaches"} for e, r in row.items()}, flush=True)
    if args.out:
        with open(args.out, "w", encoding="utf-8") as f:
            json.dump(out, f, indent=1)


if __name__ == "__main__":
    main()

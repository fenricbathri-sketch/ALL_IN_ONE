"""
Schedule quality: are all coaches used, does every student keep one coach, are the batches full, is anybody short while a
coach still has a free hour? One month build on a THROW-AWAY copy, measured the same way before and after a change.

    python -m bench.schedule_quality --make growth --out <outside the repo>/growth.db
    python -m bench.schedule_quality --make busy   --out <outside the repo>/busy.db
    python -m bench.schedule_quality --db <copy.db> --month 2027-02 [--engine v1|v2] [--json out.json]

--make writes a made-up academy (COACH01…, SYN00001…; no real data):
  growth  a published month whose batches have become half empty (many students left since), then 4 new coaches at the END of
          every list they are on, and 20 new students — the state a running academy is in
  busy    nothing published, more demand than the first coaches of the lists can take, 2 new coaches at the end of the lists
--db also takes a copy made by bench.data_copy (the owner's own data, read-only on the source). Coaches are printed as numbers
unless --names is given. Nothing is written to the copy: the build runs on a copy of it.

Every number is worked out here, from the classes and the coaches' records, and not with the engine's own functions: the tool
also checks the engine's figures.
"""
import argparse
import datetime
import json
import math
import os
import random
import sqlite3
import sys
import tempfile
import time
from collections import Counter, defaultdict
from typing import Any, Dict, List, Optional, Set, Tuple

from bench._common import prepare_env, refuse_unsafe, throwaway_copy
from bench.bench_v1 import _template_config, month_bounds, synthetic_academy

DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
CAP_KEYS = {d: f"{d[:3].lower()}_max" for d in DAYS}
BEFORE, NOW = "2026-12-21T09:00", "2027-01-20T09:00"
# the owner's rule (2026-12-20): one main coach, ONE cover coach; at most the batch type's cover_max_classes (coach_load.py)


# ─────────────────────────────────────────────────────────────────────────────
# The made-up academies
# ─────────────────────────────────────────────────────────────────────────────

def _ranked(coaches: List[Dict[str, Any]], rng: random.Random, last: Set[str]) -> None:
    """Every level's list gets unique places 1, 2, 3, …; the coaches in `last` (the new ones) come after all others."""
    levels = sorted({lvl for c in coaches for lvl in c["qualified_levels_priority"]}, key=lambda x: int(x.split()[1]))
    for lvl in levels:
        mine = [c for c in coaches if lvl in c["qualified_levels_priority"]]
        old = [c for c in mine if c["coach_name"] not in last]
        rng.shuffle(old)
        for place, c in enumerate(old + [c for c in mine if c["coach_name"] in last], 1):
            c["qualified_levels_priority"][lvl] = place


def _new_coach(i: int, levels: List[str]) -> Dict[str, Any]:
    """A coach who was just added: every level they teach, working hours Monday to Saturday and the standard limits."""
    c = {"coach_name": f"NEWCOACH{i:02d}", "clevermate_profile_id": f"syn-new-{i:02d}", "is_active": True, "qualified_levels_priority": {lvl: 99 for lvl in levels},
         "levels_handled": list(levels), "availability": {d: ["17:00-21:00"] for d in DAYS[:6]}, "preferred_availability": {},
         "monthly_capacity_min": 0, "monthly_capacity_max": 100, "sun_max": 0}
    c.update({CAP_KEYS[d]: 4 for d in DAYS[:6]})
    return c


def make(kind: str, out: str) -> None:
    path = os.path.join(tempfile.mkdtemp(prefix="quality_"), "make.db")
    prepare_env(path, BEFORE)
    from app.storage.database import get_connection, init_db, save_single_coach_db, save_single_student_db
    init_db(path)
    cm = _template_config(None)
    cm["tournaments"] = {"mode": "manual"}
    rng = random.Random(7)
    if kind == "growth":
        students, coaches = synthetic_academy(170, 26, cm, seed=3)
        stay, joining, fresh = students[:150], students[150:], 4
    else:
        students, coaches = synthetic_academy(130, 12, cm, seed=5)
        stay, joining, fresh = students, [], 2
    names = [f"Level {n}" for n in range(1, 11)]
    new = [_new_coach(i + 1, names[(i * 3) % 6:(i * 3) % 6 + 5]) for i in range(fresh)]
    _ranked(coaches, rng, set())
    conn = get_connection(path)
    conn.execute("INSERT OR REPLACE INTO active_metadata (key, value) VALUES ('clevermate_config', ?)", (json.dumps(cm),))
    conn.commit()
    conn.close()
    for c in coaches if kind == "growth" else []:
        save_single_coach_db(c)
    if kind == "growth":
        for s in stay:
            save_single_student_db(s)
        from fastapi.testclient import TestClient
        from app import main as m
        web = TestClient(m.app)
        r = web.post("/api/schedule/run", json={"year": 2027, "month": 1, "engine": "v1"})
        r.raise_for_status()
        web.post("/api/schedule/month-status", json={"month": "2027-01", "status": "Finalized"}).raise_for_status()
        left = {s["student_id"] for s in stay if rng.random() < 0.45}
        conn = get_connection(path)
        conn.executemany("DELETE FROM students WHERE student_id = ?", [(x,) for x in sorted(left)])
        conn.commit()
        conn.close()
        stay = [s for s in stay if s["student_id"] not in left]
    everyone = coaches + new
    _ranked(everyone, random.Random(7), {c["coach_name"] for c in new})
    for c in everyone:
        save_single_coach_db(c)
    for s in joining if kind == "growth" else stay:
        save_single_student_db(s)
    src = sqlite3.connect(path)
    if os.path.exists(out):
        os.remove(out)
    dst = sqlite3.connect(out)
    src.backup(dst)
    dst.close()
    src.close()
    print(f"{kind}: {len(everyone)} coaches ({len(new)} new), {len(stay) + (len(joining) if kind == 'growth' else 0)} students → {out}")


# ─────────────────────────────────────────────────────────────────────────────
# Measuring
# ─────────────────────────────────────────────────────────────────────────────

def _mins(text: str) -> Optional[int]:
    from app.engine.time_utils import parse_time_to_minutes
    return parse_time_to_minutes(str(text or "").replace("–", "-").split("-")[0].strip())


def _windows(values: Any) -> List[Tuple[int, int]]:
    out = []
    for w in values or []:
        a, b = [x.strip() for x in str(w).replace("–", "-").split("-")[:2]]
        out.append((_mins(a), _mins(b)))
    return [(a, b) for a, b in out if a is not None and b is not None]


class Month:
    """The coaches' room in one month, from their own records (hours, daily / weekly limits, leave, the academy's start times)."""

    def __init__(self, coaches: List[Dict[str, Any]], cfg: Any, first: datetime.date, last: datetime.date):
        self.cfg, self.duration = cfg, int(cfg.class_duration_minutes or 60)
        self.coaches = {str(c["coach_name"]).strip().upper(): c for c in coaches}
        self.dates = [first + datetime.timedelta(days=i) for i in range((last - first).days + 1)]
        if getattr(cfg, "regular_classes_on_sunday", None) is not True:
            self.dates = [d for d in self.dates if d.weekday() != 6]
        from app.engine.time_utils import get_slot_rules
        self.starts = {d: sorted({_mins(r.start) for r in get_slot_rules(d, cfg)} - {None}) for d in DAYS}

    def open(self, coach: str, d: datetime.date) -> List[int]:
        """The start times inside the coach's hours on that date (none on a closed day or leave)."""
        from app.engine.closures import coach_closed, declared_holiday
        day, iso = DAYS[d.weekday()], d.isoformat()
        c = self.coaches.get(coach) or {}
        if not self.cap(coach, d) or coach_closed(iso, coach, self.cfg) or declared_holiday(iso, self.cfg):
            return []
        wins = _windows((c.get("availability") or {}).get(day))
        return [t for t in self.starts[day] if any(a <= t and t + self.duration <= b for a, b in wins)]

    def cap(self, coach: str, d: datetime.date) -> int:
        return int((self.coaches.get(coach) or {}).get(CAP_KEYS[DAYS[d.weekday()]]) or 0)

    def slots(self, coach: str) -> int:
        """The most classes the coach can teach in the month, one at a time, inside hours and limits."""
        per_week: Dict[Tuple[int, int], int] = defaultdict(int)
        for d in self.dates:
            n, free_from = 0, -1
            for t in self.open(coach, d):
                if t >= free_from:
                    n, free_from = n + 1, t + self.duration
            per_week[d.isocalendar()[:2]] += min(n, self.cap(coach, d))
        week_max = (self.coaches.get(coach) or {}).get("max_per_week")
        total = sum(min(n, week_max) if week_max else n for n in per_week.values())
        most = (self.coaches.get(coach) or {}).get("monthly_capacity_max")
        return min(total, int(most)) if most else total


def measure(res: Dict[str, Any], students: List[Dict[str, Any]], coaches: List[Dict[str, Any]], cfg: Any, first: datetime.date, last: datetime.date,
            before: List[Dict[str, Any]], seconds: float, names: bool) -> Dict[str, Any]:
    from app.config import batch_max_capacity, batch_type_config, level_number, normalize_batch_type
    from app.engine.coach_load import COVER_COACHES, cover_limit
    from app.engine.suggestion_engine import student_day_starts
    month = Month(coaches, cfg, first, last)
    people = {s["student_id"]: s for s in students}
    classes = [c for c in res["scheduled_classes"] if not (c.get("tournament") or c.get("is_tournament"))]
    every = res["scheduled_classes"]
    lists = {lvl: [str(x).upper() for x in v] for lvl, v in cfg.coach_priority.items()}
    key = lambda c: str(c["coach_name"]).strip().upper()
    out: Dict[str, Any] = {"seconds": round(seconds, 1), "classes": len(classes), "students": len(students)}

    # ── coaches ──
    load = Counter(key(c) for c in classes)
    listed = sorted({x for v in lists.values() for x in v if x in month.coaches})
    slots = {c: month.slots(c) for c in listed}
    usable = [c for c in listed if slots[c] > 0]
    taught_before = {key(c) for c in before}
    new = [c for c in usable if c not in taught_before] if before else [c for c in usable if c.startswith("NEW")]
    util = {c: round(100.0 * load[c] / slots[c], 1) for c in usable}
    label = {c: (c if names or c.startswith(("NEW", "COACH")) else f"coach {i + 1}") for i, c in enumerate(listed)}
    out["coaches"] = {"usable": len(usable), "idle": sum(1 for c in usable if not load[c]), "new": len(new), "new_with_classes": sum(1 for c in new if load[c]),
                      "new_classes": {label[c]: load[c] for c in new}, "slots": sum(slots[c] for c in usable), "assigned": sum(load[c] for c in usable),
                      "utilisation": round(100.0 * sum(load[c] for c in usable) / max(1, sum(slots[c] for c in usable)), 1),
                      "bands": {"0": sum(1 for c in usable if not load[c]), "<50": sum(1 for v in util.values() if 0 < v < 50), "50-80": sum(1 for v in util.values() if 50 <= v < 80),
                                "80-90": sum(1 for v in util.values() if 80 <= v < 90), "90-100": sum(1 for v in util.values() if v >= 90)},
                      "highest": max(util.values(), default=0), "per_coach": {label[c]: [load[c], slots[c], util[c]] for c in usable}}

    # ── batches: classes several students share ──
    shared = [(c, batch_max_capacity(normalize_batch_type(c["batch_type"]), cfg)) for c in classes if batch_max_capacity(normalize_batch_type(c["batch_type"]), cfg) > 1]
    seats, taken = sum(cap for _, cap in shared), sum(len(c["student_ids"]) for c, _ in shared)
    low = lambda c: (batch_type_config(normalize_batch_type(c["batch_type"]), cfg).min_capacity or 1)
    same_time: Dict[Tuple, List[int]] = defaultdict(list)
    for c, cap in shared:
        same_time[(c["date"], c["time_slot"], normalize_batch_type(c["batch_type"]), c["student_level"])].append(len(c["student_ids"]))
    cap_of = lambda k: batch_max_capacity(k[2], cfg)
    out["batches"] = {"classes": len(shared), "with_free_seats": sum(1 for c, cap in shared if len(c["student_ids"]) < cap), "fill": round(100.0 * taken / max(1, seats), 1),
                      "free_seats": seats - taken, "one_student": sum(1 for c, _ in shared if len(c["student_ids"]) == 1), "under_minimum": sum(1 for c, _ in shared if len(c["student_ids"]) < low(c)),
                      "needless": sum(len(v) - math.ceil(sum(v) / cap_of(k)) for k, v in same_time.items())}

    # ── students: one coach, monthly count ──
    with_coach: Dict[str, Counter] = defaultdict(Counter)
    per_student: Counter = Counter()
    for c in every:
        for sid in c["student_ids"]:
            per_student[sid] += 1
    for c in classes:
        for sid in c["student_ids"]:
            with_coach[sid][key(c)] += 1
    one = cover = scattered = 0
    for sid, n in with_coach.items():
        rest = sum(n.values()) - n.most_common(1)[0][1]
        if len(n) == 1:
            one += 1
        elif len(n) - 1 <= COVER_COACHES and rest < n.most_common(1)[0][1] and \
                (cover_limit(people.get(sid, {}).get("batch_type"), cfg) is None or rest <= cover_limit(people.get(sid, {}).get("batch_type"), cfg)):
            cover += 1
        else:
            scattered += 1
    total = max(1, one + cover + scattered)
    known = {sid: s for sid, s in people.items() if level_number(s.get("student_level"), cfg) is not None}
    need = {sid: int(s.get("required_classes") or 0) for sid, s in known.items()}
    got = {sid: min(per_student[sid], need[sid]) for sid in known}
    out["one_coach"] = {"only": one, "main_and_cover": cover, "scattered": scattered, "percent": round(100.0 * (one + cover) / total, 1), "percent_only": round(100.0 * one / total, 1)}
    out["quota"] = {"needed": sum(need.values()), "given": sum(got.values()), "percent": round(100.0 * sum(got.values()) / max(1, sum(need.values())), 1),
                    "complete": sum(1 for s in known if got[s] >= need[s]), "short": sum(1 for s in known if got[s] < need[s]), "with_none": sum(1 for s in known if need[s] and not got[s])}

    # ── is anybody short while a coach has a free, matching hour? (each short student on their own, main coach or not) ──
    busy: Dict[Tuple[str, str], List[int]] = defaultdict(list)
    for c in every:
        busy[(key(c), c["date"])].append(_mins(c["time_slot"]))
    own_dates = defaultdict(set)
    for c in every:
        for sid in c["student_ids"]:
            own_dates[sid].add(c["date"])

    def free(coach: str, d: datetime.date) -> List[int]:
        there = busy[(coach, d.isoformat())]
        return [] if len(there) >= month.cap(coach, d) else [t for t in month.open(coach, d) if all(abs(t - x) >= month.duration for x in there)]

    avoidable, who = 0, 0
    for sid in known:
        missing = need[sid] - got[sid]
        if missing <= 0:
            continue
        s, level = known[sid], known[sid]["student_level"]
        possible: Counter = Counter()
        dates = 0
        for d in month.dates:
            if d.isoformat() in own_dates[sid] or (str(s.get("start_date") or "")[:10] > d.isoformat()):
                continue
            starts = {_mins(t) for t in student_day_starts(s, DAYS[d.weekday()], cfg)}
            able = [c for c in lists.get(level, []) if c in month.coaches and starts & set(free(c, d))]
            dates += bool(able)
            possible.update(able)
        if dates:
            avoidable += min(missing, dates)
            who += 1
    out["gaps"] = {"classes_short": sum(need[s] - got[s] for s in known), "free_hour_left": avoidable, "students": who}

    # ── the hard rules ──
    bad: Counter = Counter()
    seen_s, seen_c = Counter(), defaultdict(list)
    for c in every:
        tour = bool(c.get("tournament"))
        for sid in c["student_ids"]:
            seen_s[(sid, c["date"])] += 1
        seen_c[(key(c), c["date"])].append(_mins(c["time_slot"]))
        if tour:
            continue
        d = datetime.date.fromisoformat(c["date"])
        if len(c["student_ids"]) > batch_max_capacity(normalize_batch_type(c["batch_type"]), cfg):
            bad["over the batch size"] += 1
        if _mins(c["time_slot"]) not in month.open(key(c), d):
            bad["outside the coach's hours"] += 1
        for sid in c["student_ids"]:
            s = people.get(sid)
            if s is None:
                continue
            if key(c) not in lists.get(s["student_level"], []):
                bad["coach not listed for the level"] += 1
            if normalize_batch_type(s["batch_type"]) != normalize_batch_type(c["batch_type"]):
                bad["wrong batch type"] += 1
            if _mins(c["time_slot"]) not in {_mins(t) for t in student_day_starts(s, DAYS[d.weekday()], cfg)}:
                bad["outside the student's times"] += 1
    bad["student twice on a date"] += sum(n - 1 for n in seen_s.values() if n > 1)
    for (coach, iso), ts in seen_c.items():
        ts.sort()
        bad["coach in two classes"] += sum(1 for a, b in zip(ts, ts[1:]) if b - a < month.duration)
        if coach in month.coaches and len(ts) > month.cap(coach, datetime.date.fromisoformat(iso)):
            bad["over the coach's daily limit"] += 1
    out["hard_rules"] = {k: v for k, v in sorted(bad.items()) if v}

    # ── students who were in the published month: did their weekday and time stay? ──
    if before:
        usual: Dict[str, Counter] = defaultdict(Counter)
        home: Dict[str, Counter] = defaultdict(Counter)
        for c in before:
            for sid in c["student_ids"]:
                usual[sid][(c["day"], c["time_slot"])] += 1
                home[sid][key(c)] += 1
        kept = moved = coach_kept = 0
        for sid in people:
            routine = {k for k, n in usual.get(sid, {}).items() if n >= 2}
            if not routine:
                continue
            now = {(c["day"], c["time_slot"]) for c in classes if sid in c["student_ids"]}
            kept += routine <= now
            moved += not routine <= now
            coach_kept += bool(with_coach.get(sid)) and with_coach[sid].most_common(1)[0][0] == home[sid].most_common(1)[0][0]
        out["students_of_last_month"] = {"same_days_and_times": kept, "a_time_is_gone": moved, "same_main_coach": coach_kept}
    return out


def run(db: str, month: str, engine: str, names: bool) -> Dict[str, Any]:
    path = throwaway_copy(refuse_unsafe(db))
    prepare_env(path, NOW if month == "2027-02" else BEFORE)
    from app import main as m
    m.startup_event()
    from app.engine.scheduler import load_absolute_source
    from app.main import ScheduleRequest
    from app.routers.schedule import trigger_scheduling_run
    first, last = month_bounds(month)
    source = load_absolute_source(month)
    before = [c for c in source.get("classes", []) if str(source.get("month") or "") < month]
    t0 = time.perf_counter()
    res = trigger_scheduling_run(ScheduleRequest(year=first.year, month=first.month, engine=engine))
    seconds = time.perf_counter() - t0
    if res.get("protected"):
        sys.exit(f"{month} is published, so it is never built again; pass the month after it.")
    from bench.bench_v1 import build_students
    students = build_students(m, first, last)
    out = measure(res, students, m.ACTIVE_DATA["coaches"], m.CURRENT_CONFIG, first, last, before, seconds, names)
    return {"month": month, "engine": engine, **out}


def table(r: Dict[str, Any]) -> str:
    c, b, o, q, g = r["coaches"], r["batches"], r["one_coach"], r["quota"], r["gaps"]
    rows = [("New coaches with classes", f"{c['new_with_classes']} of {c['new']} {list(c['new_classes'].values())}"),
            ("Coaches with no class", f"{c['idle']} of {c['usable']}"),
            ("Utilisation, all coaches", f"{c['utilisation']} % ({c['assigned']} of {c['slots']} class times)"),
            ("Coaches at 0 / under 50 / 50-80 / 80-90 / from 90 %", " / ".join(str(v) for v in c["bands"].values())),
            ("Shared classes; with free seats; average fill", f"{b['classes']}; {b['with_free_seats']}; {b['fill']} %"),
            ("Classes with one student; under the minimum", f"{b['one_student']}; {b['under_minimum']}"),
            ("Classes a merge at the same time would save", str(b["needless"])),
            ("Students with one coach only", f"{o['percent_only']} % ({o['only']})"),
            ("… one coach, or main coach + 1-3 cover classes", f"{o['percent']} % (scattered: {o['scattered']})"),
            ("Monthly count given", f"{q['percent']} % ({q['given']} of {q['needed']}; {q['short']} students short, {q['with_none']} with none)"),
            ("Classes short although a matching coach hour is free", f"{g['free_hour_left']} ({g['students']} students)"),
            ("Hard rules broken", json.dumps(r["hard_rules"]) if r["hard_rules"] else "none"), ("Seconds", str(r["seconds"]))]
    if "students_of_last_month" in r:
        rows.insert(-2, ("Last month's students: times kept / a time gone / same main coach", " / ".join(str(v) for v in r["students_of_last_month"].values())))
    return "\n".join(f"  {k:68s} {v}" for k, v in rows)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--make", choices=["growth", "busy"])
    ap.add_argument("--out")
    ap.add_argument("--db")
    ap.add_argument("--month", default="2027-02")
    ap.add_argument("--engine", default="v2", choices=["v1", "v2"])
    ap.add_argument("--json")
    ap.add_argument("--names", action="store_true")
    a = ap.parse_args()
    if a.make:
        if not a.out:
            sys.exit("--make needs --out <file outside the repo>.")
        return make(a.make, os.path.abspath(a.out))
    if not a.db:
        sys.exit("Give --db <copy.db> (or --make first).")
    r = run(a.db, a.month, a.engine, a.names)
    print(f"{os.path.basename(a.db)} · {a.month} · engine {a.engine}")
    print(table(r))
    if a.json:
        with open(a.json, "w", encoding="utf-8") as f:
            json.dump(r, f, indent=1)


if __name__ == "__main__":
    main()

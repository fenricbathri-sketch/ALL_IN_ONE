"""
Absolute Weekly Schedule, step L2d: how many students of a made-up, very busy academy get a complete fixed week?

    python -m bench.schedule_quality --make busy --out <outside the repo>/busy.db      (a run of its own, first)
    python -m bench.weekly_week --db <outside the repo>/busy.db [--json out.json] [--seconds 10]

The academy is `busy` of bench/schedule_quality.py (130 students, 14 coaches, made-up people), the one the plan file measured in
section 3.9. The search (app/engine_v2/weekly_search.py) runs on copies: no database is written, nothing of the file is changed.

Three monthly numbers, each with two limits for a second coach:
  12  three weekday times, because this academy has no Sundays of its own      (3.9: 89 complete with one coach, 107 with a second)
  8   two weekday times                                                        (3.9: 123 and 124)
  10  two whole times and one of two weeks: only here the limit can act
For 12 and 8 both limits must give the same numbers: what is missing there is always a whole weekly time, and that is never more than a
proposal. This is no mistake.

Every number is counted here from the answer (the weeks of all places), not taken from the search's own score.
"""
import argparse
import datetime
import json
import os
from collections import Counter
from typing import Any, Dict, List

from bench._common import prepare_env, refuse_unsafe, throwaway_copy
from bench.schedule_quality import BEFORE

LIMITS = {"I": 1, "L": 2, "G": 3}            # Bathri, 2026-12-30: Individual 1, Squad 2, Group 3 classes a month with a second coach
EXPECTED = {12: (89, 107), 8: (123, 124)}    # plan file, section 3.9
MOST_SECONDS = 60


def weeks(places: List[Dict[str, Any]]) -> int:
    return sum(bin(p["weeks"]).count("1") for p in places)


def count(plan: Dict[str, Any], need: Dict[str, int]) -> Dict[str, Any]:
    """From the answer alone: who has the whole monthly number, who would have it with the proposed second coach, and why the rest not."""
    got: Counter = Counter()
    coaches: Dict[str, set] = {sid: set() for sid in need}
    for c in plan["classes"]:
        for p in c["students"]:
            got[p["student"]] += weeks([p])
            if c["kind"] == "regular":
                coaches[p["student"]].add(c["coach"])
    complete = {sid for sid, n in need.items() if n and got[sid] == n}
    short = {s["student"]: s for s in plan["short"]}
    helped = {sid for sid, s in short.items() if s["second_coach"] and got[sid] + weeks(s["second_coach"]) == need[sid]}
    regular = [c for c in plan["classes"] if c["kind"] == "regular"]
    return {
        "covered": len(complete), "covered_with_second_coach": len(complete | helped),
        "covered_by_one_coach": sum(1 for sid in complete if len(coaches[sid]) == 1),
        "short": len(short), "reasons": dict(sorted(Counter(s["reason"] for s in short.values()).items())),
        "reasons_without_proposal": dict(sorted(Counter(s["reason"] for sid, s in short.items() if sid not in helped).items())),
        "above_the_number": sum(1 for sid, n in need.items() if got[sid] > n),
        "said_wrong": sum(1 for sid in need if (sid in complete) == (sid in short)),
        "classes_week": len(regular), "classes_month": sum(bin(_union(c)).count("1") for c in regular),
    }


def _union(c: Dict[str, Any]) -> int:
    out = 0
    for p in c["students"]:
        out |= p["weeks"]
    return out


def run(db: str, seconds: float = None) -> List[Dict[str, Any]]:
    path = throwaway_copy(refuse_unsafe(db))
    prepare_env(path, BEFORE)                # before any import of app
    from app import main as m
    m.startup_event()
    from app.engine.coach_load import cover_limit
    from app.engine_v2.weekly_search import search
    from app.models.coach import CoachModel
    records, coaches = list(m.ACTIVE_DATA["students"]), list(m.ACTIVE_DATA["coaches"])
    today = datetime.date.fromisoformat(BEFORE[:10])
    out = []
    for number in (12, 8, 10):
        for name in ("academy", "1 / 2 / 3"):
            config = m.CURRENT_CONFIG.model_copy(deep=True)
            if name != "academy":
                for code, most in LIMITS.items():
                    config.batch_types[code].cover_max_classes = most
            people = [dict(json.loads(json.dumps(r, default=str)), required_classes=number) for r in records]
            found = search(people, [CoachModel(**c) for c in coaches], config, today, time_limit=seconds)
            need = {r["student_id"]: r["required_classes"] for r in people}
            out.append({"number": number, "limit": name, "limits": {code: cover_limit(code, config) for code in LIMITS}, "students": len(people),
                        "coaches": len(coaches), "classes_needed": sum(need.values()), **count(found.plan, need), **{f"search_{k}": v for k, v in found.info.items()}})
    return out


def verdict(rows: List[Dict[str, Any]]) -> List[str]:
    """What has to be true (OK / NOT OK), and the numbers beside those of the plan file (a result, never something to repair here)."""
    lines = []
    for r in rows:
        where = f"{r['number']} classes, limit {r['limit']}"
        hard = {"nobody above the monthly number": r["above_the_number"] == 0, "short and complete told apart": r["said_wrong"] == 0,
                "nothing taken out by the last check": r["search_removed_by_check"] == 0, f"under {MOST_SECONDS} seconds": r["search_seconds"] < MOST_SECONDS,
                "the monthly number was used": r["classes_needed"] == r["number"] * r["students"]}
        lines += [f"  {'OK    ' if fine else 'NOT OK'}  {where}: {what}" for what, fine in hard.items()]
        if r["number"] in EXPECTED:
            one, two = EXPECTED[r["number"]]
            lines.append(f"  RESULT  {where}: {r['covered']} complete (plan file {one}), {r['covered_with_second_coach']} with a second coach (plan file {two})")
    for number in EXPECTED:
        same = {(r["covered"], r["covered_with_second_coach"]) for r in rows if r["number"] == number}
        lines.append(f"  {'OK    ' if len(same) == 1 else 'LOOK  '}  {number} classes: both limits give the same numbers")
    return lines


def table(rows: List[Dict[str, Any]]) -> str:
    out = []
    for r in rows:
        out.append(f"\n{r['number']} classes a month · limit for a second coach: {r['limit']} {r['limits']} (None = no limit)")
        for name, key in (("Students, coaches", None), ("Classes needed (all students together)", "classes_needed"), ("Complete", "covered"), ("… of them with one coach only", "covered_by_one_coach"),
                          ("Complete when the proposals are accepted", "covered_with_second_coach"), ("Short", "short"), ("Why short", "reasons"),
                          ("Why short, without a proposal", "reasons_without_proposal"), ("Weekly classes / classes a month", None),
                          ("Students whose number is no multiple of 4", "search_half_times"), ("Second coach for a part, by itself", "search_second_coach_parts"),
                          ("Taken out by the last check", "search_removed_by_check"), ("Solver", "search_solver_status"), ("Same answer every time", "search_deterministic"),
                          ("Seconds", "search_seconds")):
            value = r[key] if key else (f"{r['students']}, {r['coaches']}" if name.startswith("Students,") else f"{r['classes_week']} / {r['classes_month']}")
            out.append(f"  {name:44s} {value}")
    return "\n".join(out)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--db", required=True, help="the file made by: python -m bench.schedule_quality --make busy --out <file>")
    ap.add_argument("--json")
    ap.add_argument("--seconds", type=float, default=None, help="time limit of one solver run (standard: the academy's own, 10)")
    a = ap.parse_args()
    rows = run(a.db, a.seconds)
    print(f"{os.path.basename(a.db)} · fixed weekly times only")
    print(table(rows))
    print("\nCheck")
    print("\n".join(verdict(rows)))
    if a.json:
        with open(a.json, "w", encoding="utf-8") as f:
            json.dump(rows, f, indent=1)


if __name__ == "__main__":
    main()

"""
Absolute Weekly Schedule, step L3e g): a trial run (app/engine_v2/weekly_trial.py) of the REAL data, and how much two trial runs of one month
differ. Only from this can the limits of its warnings (MUCH_LEFT_OUT, MUCH_DIFFERENT) be judged.

    python -m bench.schedule_quality --make busy --out <outside the repo>/busy.db        (rehearsal, made-up people)
    python -m bench.weekly_trial_demo --db <outside the repo>/busy.db --today 2027-01-15
    python -m bench.weekly_trial_demo --env-file ../web/.env                             (the real data)

The source is read once, as in bench/weekly_demo.py: READ ONLY transactions, a temporary copy, deleted at the end. Everything else is
worked out on that copy, in one process, for this month and the next one:
  first            the search and its trial run
  again            the same data searched again: what the solver alone changes
  one_day_less     one student can no longer come on one weekday of theirs
  one_leaves       that student is gone
  coach_stops      the coach with the most classes is gone
Each of them is compared with `first`, never with the one before it.

Printed are numbers only: no name, no student ID, no coach. An error is printed as its type and its place, without its text.
"""
import argparse
import contextlib
import copy
import datetime
import io
import json
import logging
import os
import shutil
import subprocess
import sys
import tempfile
import traceback
from collections import Counter
from typing import Any, Dict, List, Optional, Tuple

from bench._common import SCHEDULER_DIR, prepare_env, throwaway_copy
from bench.data_copy import _url
from bench.weekly_demo import TABLES, must, source_counts

DAYS = ("Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday")


def without_day(records: List[Dict[str, Any]], student: str, weekday: int) -> List[Dict[str, Any]]:
    out = copy.deepcopy(records)
    record = next(r for r in out if str(r["student_id"]) == student)
    record[f"{DAYS[weekday][:3].lower()}_pref"] = "Not Available"
    if isinstance(record.get("availability"), dict):
        record["availability"] = {d: v for d, v in record["availability"].items() if d != DAYS[weekday]}
    return out


def numbers_of(trial: Dict[str, Any]) -> Dict[str, Any]:
    """The answer of the task without everything that names somebody."""
    beside = trial.pop("side_by_side", None)
    out = dict(trial)
    out.pop("plan", None)
    if not beside or not beside.get("saved"):
        return {**out, "side_by_side": None if beside is None else "no saved month"}
    people = beside["students"]
    why: Counter = Counter()
    for s in people:
        why.update(s["why"])
    out["side_by_side"] = {
        "saved": beside["saved"], "totals": beside["totals"], "pairs": beside["pairs"], "not_compared": beside["not_compared"], "old_rules": beside["old_rules"],
        "students": len(people), "not_in_the_week": sum(1 for s in people if not s["in_week"]),
        "lose_this_many": {str(k): v for k, v in sorted(Counter(s["loses"] for s in people if s["loses"]).items())},
        "gain": sum(1 for s in people if s["new"] > s["old"]),
        "nothing_different": sum(1 for s in people if set(s["pairs"]) <= {"same"}),
        "dates_without_a_class": dict(sorted(why.items())),
    }
    return out


def measure(path: str, today: str, src: Optional[Dict[str, Any]]) -> Dict[str, Any]:
    prepare_env(path, today)                      # before any import of app
    from app import main as m
    from app.engine.reference_scheduler import load_absolute_source
    from app.engine_rules import rules_of
    from app.engine_v2 import weekly_search as S, weekly_trial as W
    from app.models.coach import CoachModel
    from app.storage.database import get_exception_records_db, list_active_baselines_db, list_locked_months_db, load_clevermate_config_db, load_master_data_db

    m.ensure_active_data()
    document, config = load_clevermate_config_db() or {}, m.CURRENT_CONFIG
    records, coaches = m.ACTIVE_DATA["students"], m.ACTIVE_DATA["coaches"]
    must(getattr(config, "profile", "") == "clevermate", "the academy's configuration is missing")
    everybody = load_master_data_db(include_inactive=True)["students"]
    if src:
        must(bool(rules_of(document)), "the academy's rules are missing")
        must(len(coaches) == src["rows_coaches"], "the coaches do not agree")
        must(len(records) == src["current"] - src["without_code"], "the students do not agree")
        must(len(everybody) == src["rows_students"], "the students who left do not agree")
    must(len(config.closures or []) == len(document.get("closures") or []), "the holidays and leaves do not agree")

    day = datetime.date.fromisoformat(today)
    months = [today[:7], S.next_month(day)]
    built = [b["month"] for b in list_active_baselines_db()]
    inputs = {
        "today": today, "students": len(records), "left": len(everybody) - len(records), "coaches": len(coaches), "saved_months": sorted(set(built)),
        "published_months": list_locked_months_db(),
        "holidays": {x: sum(1 for c in config.closures if c["date"][:7] == x and c["scope"] == "academy") for x in months},
        "days_of_leave": {x: sum(1 for c in config.closures if c["date"][:7] == x and c["scope"] == "coaches") for x in months},
        "coach_breaks": len(config.coach_breaks or []), "students_with_a_break": sum(1 for r in records if r.get("breaks")),
        "one_time_changes": {x: dict(Counter(str(r["action_type"]) for r in get_exception_records_db(x, "active"))) for x in months},
    }

    def searched(people: List[Dict[str, Any]], teachers: List[Dict[str, Any]]) -> Tuple[Dict[str, Any], Dict[str, Any]]:
        found = S.search(people, [CoachModel(**c) for c in teachers], config, day, source=load_absolute_source())
        plan, info = found.plan, found.info
        return plan, {"classes_week": len(plan["classes"]), "short": len(plan["short"]), "why_short": dict(Counter(s["reason"] for s in plan["short"])),
                      "solver": info["solver_status"], "seconds": info["seconds"]}

    plan, about = searched(records, coaches)
    regular = [c for c in plan["classes"] if c["kind"] == "regular"]
    must(bool(regular), "the search found no class")
    short = {s["student"] for s in plan["short"]}
    places = Counter(p["student"] for c in regular for p in c["students"] if p["student"] not in short)
    must(bool(places), "nobody has a complete week")
    one = min(places, key=lambda sid: (-places[sid], sid))
    weekday = min(c["weekday"] for c in regular if any(p["student"] == one for p in c["students"]))
    work = Counter(c["coach"] for c in regular)
    busiest = min(work, key=lambda name: (-work[name], name))

    def key(name: Any) -> str:
        return str(name or "").strip().upper()
    fewer = [c for c in coaches if key(c["coach_name"]) != key(busiest)]
    must(len(fewer) == len(coaches) - 1, "the busiest coach was not found")

    cases = [("first", plan, about)]
    for name, people, teachers in (("again", records, coaches),
                                   ("one_day_less", without_day(records, one, weekday), coaches),
                                   ("one_leaves", [r for r in records if str(r["student_id"]) != one], coaches),
                                   ("coach_stops", records, fewer)):
        cases.append((name, *searched(people, teachers)))

    runs: Dict[str, Any] = {}
    firsts: Dict[str, Any] = {}
    for name, this, said in cases:
        runs[name] = {"search": said}
        for month in months:
            if month in firsts:
                W._LAST[month] = firsts[month]    # always compared with the first one
            report = numbers_of(W._task({"month": month, "plan": this, "plan_id": name}))
            if name == "first":
                if month in W._LAST:
                    firsts[month] = W._LAST[month]
                runs[name][month] = report
            else:                                 # the saved month is the same: only what the warnings are made of
                runs[name][month] = {k: report.get(k) for k in ("refused", "faults", "students", "dates", "left_out", "last", "warnings")}
    return {"inputs": inputs, "limits": {"MUCH_LEFT_OUT": W.MUCH_LEFT_OUT, "MUCH_DIFFERENT": W.MUCH_DIFFERENT}, "runs": runs}


def quietly(path: str, today: str, src: Optional[Dict[str, Any]]) -> Dict[str, Any]:
    """The program itself may write names into its log: nothing of it gets out."""
    logging.disable(logging.CRITICAL)
    try:
        with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
            return measure(path, today, src)
    except Exception as exc:
        at = traceback.extract_tb(exc.__traceback__)[-1]
        sys.exit(f"STOP: {type(exc).__name__} in {os.path.basename(at.filename)}:{at.lineno}")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--env-file", default=None)
    ap.add_argument("--url", default=None)
    ap.add_argument("--db", default=None, help="a made-up academy instead of the real data (bench/schedule_quality.py --make)")
    ap.add_argument("--today", default=None, help="only with --db")
    a = ap.parse_args()
    if a.db:
        must(bool(a.today), "--db needs --today")
        print(json.dumps(quietly(throwaway_copy(a.db), a.today, None), indent=1))
        return
    url = _url(a)
    folder = tempfile.mkdtemp(prefix="clevermate_weekly_trial_")
    try:
        path = os.path.join(folder, "copy.db")
        # The address goes through the environment: an argument could be read in the list of programs
        done = subprocess.run([sys.executable, "-m", "bench.data_copy", "--out", path, "--tables", TABLES], cwd=SCHEDULER_DIR,
                              env={**os.environ, "BENCH_SOURCE_DB_URL": url, "PYTHONUTF8": "1"}, capture_output=True, text=True, encoding="utf-8")
        must(done.returncode == 0, "the copy failed")
        src = source_counts(url)
        print(json.dumps(quietly(path, src["today"], src), indent=1))
    finally:
        shutil.rmtree(folder, ignore_errors=True)
        must(not os.path.exists(folder), f"the copy could not be deleted, delete it by hand: {folder}")


if __name__ == "__main__":
    main()

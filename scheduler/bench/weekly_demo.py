"""
Absolute Weekly Schedule, step L2h: how many students of the REAL data get a complete fixed week, and how many need a half time?

    python -m bench.weekly_demo --env-file ../web/.env

Read-only on the source: one READ ONLY transaction copies the engine's data into a temporary file (bench/data_copy.py) and a second one
counts students and coaches. The search then runs on that copy, on the same way as in the app (weekly_search._task), so the program
need not be live. The copy is deleted at the end. Printed are numbers only: no name, no student ID, no address of the database.

Without the academy's configuration the engine would quietly take the reference academy, and a believable but wrong number would come out.
So it stops when the configuration, its rules, or the number of students, coaches, levels or batch types do not agree with the source.
"""
import argparse
import datetime
import json
import os
import shutil
import subprocess
import sys
import tempfile
from collections import Counter

from bench._common import SCHEDULER_DIR, prepare_env
from bench.data_copy import _url
from bench.weekly_week import count

TABLES = "students,coaches,batches,active_metadata,schedules,absolute_baselines,exception_records,assignments_layer"

SOURCE = """
select (select count(*) from scheduler.students) as rows_students,
       (select count(*) from scheduler.coaches) as rows_coaches,
       (select count(*) from public.students where status = 'current') as current,
       (select count(*) from public.students where status = 'current' and coalesce(student_code, '') = '') as without_code,
       (select count(*) from public.students s where s.status = 'current' and public.student_on_break(s.id, public.ist_today())) as on_break,
       (select count(*) from public.schedule_months where state = 'locked') as published,
       public.ist_today()::text as today
"""


def source_counts(url: str) -> dict:
    import psycopg
    from psycopg.rows import dict_row
    try:
        con = psycopg.connect(url, row_factory=dict_row)
    except Exception as exc:                      # never print the connection string
        sys.exit(f"Could not connect to the source database ({type(exc).__name__}).")
    con.read_only = True
    try:
        return dict(con.execute(SOURCE).fetchone())
    finally:
        con.rollback()
        con.close()


def must(fine: bool, what: str) -> None:
    if not fine:
        sys.exit(f"STOP, the numbers would be wrong: {what}")


def measure(path: str, src: dict) -> dict:
    prepare_env(path, src["today"])               # before any import of app
    from app import main as m
    from app.config import official_levels
    from app.engine.reference_scheduler import load_absolute_source
    from app.engine_rules import rules_of
    from app.engine_v2.weekly_search import _task, weekly_students
    from app.storage.database import load_clevermate_config_db

    m.ensure_active_data()
    document, config = load_clevermate_config_db() or {}, m.CURRENT_CONFIG
    records = m.ACTIVE_DATA["students"]
    must(getattr(config, "profile", "") == "clevermate" and bool(rules_of(document)), "the academy's configuration or its rules are missing")
    must(len(official_levels(config)) == sum(1 for v in document["levels"] if v.get("active", True)), "the levels do not agree")
    must(len(config.batch_types) == sum(1 for b in document["batch_types"] if b.get("active", True)), "the batch types do not agree")
    must(len(m.ACTIVE_DATA["coaches"]) == src["rows_coaches"], "the coaches do not agree")
    people = weekly_students(records, datetime.date.fromisoformat(src["today"]))
    # The engine sees everybody with a student code; somebody on a break, or who starts later than next month, is not in the week
    must(len(records) == src["current"] - src["without_code"],
         f"the engine has {len(records)} students, the app {src['current']}, {src['without_code']} of them without a code")

    found = _task({})                             # exactly what the app would get
    plan, info = found["plan"], found["info"]
    need = {s.student_id: int(s.required_classes or 0) for s in people}
    got = count(plan, need)
    must(info["students"] == len(people), "the search had other students")
    return {
        "date": src["today"], "students_now": src["current"], "without_a_student_code": src["without_code"], "on_a_break": src["on_break"],
        "in_the_week": len(people), "active_coaches": src["rows_coaches"], "published_months": src["published"],
        "last_published_month_used": load_absolute_source().get("month"),
        "monthly_numbers": {str(k): v for k, v in sorted(Counter(need.values()).items())},
        "complete_fixed_week": got["covered"], "of_them_with_one_coach": got["covered_by_one_coach"],
        "complete_with_a_proposed_second_coach": got["covered_with_second_coach"],
        "need_a_half_time": info["half_times"], "short": got["short"], "why_short": got["reasons"],
        "weekly_classes": got["classes_week"], "classes_a_month": got["classes_month"], "tournaments": info["tournaments"],
        "above_their_number": got["above_the_number"], "said_wrong": got["said_wrong"], "taken_out_by_the_check": info["removed_by_check"],
        "solver": info["solver_status"], "same_answer_every_time": info["deterministic"], "seconds": info["seconds"],
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--env-file", default=None)
    ap.add_argument("--url", default=None)
    a = ap.parse_args()
    url = _url(a)
    folder = tempfile.mkdtemp(prefix="clevermate_weekly_demo_")
    try:
        path = os.path.join(folder, "copy.db")
        # The address goes through the environment: an argument could be read in the list of programs
        done = subprocess.run([sys.executable, "-m", "bench.data_copy", "--out", path, "--tables", TABLES], cwd=SCHEDULER_DIR,
                              env={**os.environ, "BENCH_SOURCE_DB_URL": url, "PYTHONUTF8": "1"}, capture_output=True, text=True, encoding="utf-8")
        must(done.returncode == 0, f"the copy failed: {(done.stderr or done.stdout).strip().splitlines()[-1:]}")
        print(json.dumps(measure(path, source_counts(url)), indent=1))
    finally:
        shutil.rmtree(folder, ignore_errors=True)
        must(not os.path.exists(folder), f"the copy could not be deleted, delete it by hand: {folder}")


if __name__ == "__main__":
    main()

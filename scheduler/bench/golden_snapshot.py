"""
Golden snapshot (dynamic academy configuration, step 0): proves that a change to the engine changes NOTHING for an
academy with the Clevermate standard configuration. The KPI gate compares totals with tournaments switched off; this
compares every class (date, time, coach, students), every Action Center item, every plan, every export and every other
answer of the engine, with tournaments automatic, as the live academy runs.

    python -m bench.golden_snapshot                       check against bench/golden/snapshot.json.gz (exit 1 on any difference)
    python -m bench.golden_snapshot --only build_v1,api   some cases
    python -m bench.golden_snapshot --config before       only the configuration as it was before the work (default: both)
    python -m bench.golden_snapshot --out full.json       also write the full answers (to compare two versions by hand)
    python -m bench.golden_snapshot --record --reason "…" record again: only for a change the owner approved, never to
                                                          hide a difference (docs/DECISIONS.md gets the same reason)

Settings the engine got after the recording (app/academy_defaults.ADDED_SETTINGS) are taken out of its configuration before
comparing, but only while they have their standard value, and nothing is taken out of the recording (a test checks that).

What it runs on (bench/golden/):
  config_before.json    the configuration the migrations gave the engine on 2026-12-16, before the work (never changes:
                        the engine must keep accepting it, so the database can be updated before the engine)
  config_current.json   the configuration the migrations give it now (web: npm run db:engine-config; a database test
                        fails when this file is out of date)
  academies.json        made-up students and coaches in the shape the database gives the engine. No real data.
  snapshot.json.gz      the recorded answers

Each case runs in its own process on an empty throw-away SQLite database, with the clock pinned. Volatile values
(generated IDs, time stamps, seconds) are masked. v1 is plain Python and must match everywhere. v2 and the fixes use
the CP-SAT solver, which is exact on the platform the snapshot was recorded on: on another platform only the v1 cases
are judged (the KPI gate judges v2 there).
"""
import argparse
import gzip
import hashlib
import io
import json
import os
import platform
import re
import subprocess
import sys
import tempfile
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime
from typing import Any, Callable, Dict, List, Optional, Tuple

from bench._common import SCHEDULER_DIR, prepare_env

HERE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "golden")
SNAPSHOT = os.path.join(HERE, "snapshot.json.gz")
ACADEMIES = os.path.join(HERE, "academies.json")
CONFIGS = {"before": os.path.join(HERE, "config_before.json"), "current": os.path.join(HERE, "config_current.json")}


def seeded(config: Dict[str, Any]) -> Dict[str, Any]:
    """
    config_before.json predates settings whose Clevermate value a migration seeds once and that differs from the value a missing
    setting gets: give them as that migration does (only where the document has none), so the "before" check still proves the
    engine accepts the old document. cover_max_classes: 20261231239000 (owner 2026-12-20; Individual none, Squad 2, Group 3).

    Class kind: 20261231250000 (owner 2026-12-23) OVERWRITES values the document already has, so this does too, exactly as the
    migration does: Levels 3–10 play the Sunday tournaments in pairs (group n - (n + 1) % 2: 3&4 → 3, 5&6 → 5, 7&8 → 7,
    9&10 → 9), every other level plays none, and the tournaments have no player cap and no most-a-month limit.
    """
    from app.academy_defaults import STANDARD
    cover = {b["code"]: b["cover_max_classes"] for b in STANDARD["batch_types"]}
    for b in config.get("batch_types") or []:
        b.setdefault("cover_max_classes", cover.get(b["code"]))
    for lv in config.get("levels") or []:
        n = lv["number"]
        lv["tournament_day"], lv["tournament_group"] = ("sunday", n - (n + 1) % 2) if 3 <= n <= 10 else ("none", None)
    config["tournaments"]["max_size"] = None
    if "per_student_per_month" in config["tournaments"]:
        config["tournaments"]["per_student_per_month"] = None
    return config

DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
PUBLISHED, OPEN_MONTH = "2027-01", "2027-02"
BEFORE_PUBLISHING, NOW = "2026-12-21T09:00", "2027-01-12T10:30"

# Values that change from run to run (never a schedule fact)
VOLATILE_KEYS = {
    "version", "created_at", "updated_at", "applied_at", "timestamp", "compute_seconds", "seconds", "started", "run_at",
    "schedule_id", "baseline_version", "recorded_on", "generated_at", "uploaded_at", "at", "seconds_dated", "started_at",
    "completed_at", "execution_duration_sec", "task_id", "schedule_version", "updated_version", "master_data_fingerprint",
    "since", "bytes_read", "bytes_written", "round_trips", "deleted_at", "compared_at", "seconds_context", "upload_timestamp",
    "last_upload_timestamp", "changed_at", "undone_at", "moved_at", "data_cleared_at", "backup",
}
ID_PATTERNS = [
    (re.compile(r"EXC_(?:[A-Z]+_)?[0-9A-F]{8}"), "EXC_*"), (re.compile(r"BRK_[0-9A-F]{8}"), "BRK_*"),
    (re.compile(r"SCH(?:ED)?_[0-9A-Z]{6,}"), "SCH_*"), (re.compile(r"TASK_[0-9A-F]{8}"), "TASK_*"),
    (re.compile(r"DONE_[0-9A-Fa-f]{6,}"), "DONE_*"), (re.compile(r"DEL_[0-9A-Fa-f]{6,}"), "DEL_*"),
    (re.compile(r"AUD(?:IT)?_[0-9A-Fa-f]{6,}"), "AUD_*"), (re.compile(r"CLS_[0-9A-F]{6}(?![0-9A-Za-z-])"), "CLS_*"),
    (re.compile(r"(DEL_(?:STU|COACH|BATCH)_\S+)_[0-9a-f]{6}\b"), r"\1_*"), (re.compile(r"DTSTAMP:[0-9TZ]+"), "DTSTAMP:*"),
    (re.compile(r"Run time [0-9.]+ s against [0-9.]+ s"), "Run time * s against * s"),
]
# Answers that are totals of this process, a live stream or the pages' files: nothing to compare
NOT_COMPARED = {("GET", "/"), ("GET", "/{full_path}"), ("GET", "/api/events/stream"), ("GET", "/api/system/egress"),
                # new 2026-12-21, after the recording; tests/test_ticks.py
                ("POST", "/api/action-center/tick"), ("POST", "/api/action-center/untick"),
                # new 2026-12-30 and 2027-01-01, each starts a queued task; tests/test_weekly_search.py, test_weekly_trial.py
                ("POST", "/api/v2/weekly-plan/search"), ("POST", "/api/v2/weekly-plan/trial")}


# What the engine's answers have since the recording, whatever the value: the version of the configuration a month was built
# with; the tick box of the Action Center's cards, the number of open problems and why a vacant batch is empty (2026-12-21)
NEW_ANSWER_KEYS = {"config_version", "tick", "ticked", "open_problems", "nobody"}


def as_recorded(obj: Any) -> Any:
    """An answer as it would have been when the snapshot was recorded (see above)."""
    if isinstance(obj, dict):
        if "batch_types" in obj and "tournament_rules" in obj:   # the engine's whole configuration (three answers have it)
            from app.academy_defaults import original_form
            obj = original_form(obj)
        return {k: as_recorded(v) for k, v in obj.items() if k not in NEW_ANSWER_KEYS}
    if isinstance(obj, list):
        return [as_recorded(v) for v in obj]
    return obj


def mask(obj: Any) -> Any:
    if isinstance(obj, dict):
        return {str(k): ("*" if k in VOLATILE_KEYS else mask(v)) for k, v in obj.items()}
    if isinstance(obj, (list, tuple)):
        return [mask(v) for v in obj]
    if isinstance(obj, str):
        for pat, rep in ID_PATTERNS:
            obj = pat.sub(rep, obj)
    return obj


# ─────────────────────────────────────────────────────────────────────────────
# The made-up academies (written once to academies.json; kept as data so no later code change can alter them)
# ─────────────────────────────────────────────────────────────────────────────

def _coach(i: int, levels: Dict[str, int], general: Dict[str, List[str]], caps: Dict[str, int], **extra) -> Dict[str, Any]:
    """A coach as the view scheduler.coaches gives it (data_json)."""
    morning = extra.pop("morning", {})
    merged = {d: sorted(morning.get(d, []) + general.get(d, [])) for d in DAYS if morning.get(d) or general.get(d)}
    c = {"coach_name": f"COACH{i:02d}", "levels_handled": sorted(levels, key=lambda x: int(x.split()[1])),
         "qualified_levels_priority": levels, "default_tier": 1, "monthly_capacity_min": 0, "monthly_capacity_max": 100,
         "availability": merged, "general_availability": general, "preferred_availability": {}, "morning_availability": morning,
         "preferred_timings": "No Preference", "sunday_pref": "Available" if general.get("Sunday") else "Not Available",
         "aliases": [], "is_flex": False, "tournament_role": "Regular + Tournament", "special_comments": "", "is_active": True,
         "clevermate_profile_id": f"00000000-0000-4000-8000-{i:012d}", "is_demo": False, "max_in_a_row": None, "max_per_week": None}
    for d in DAYS:
        c[f"{d[:3].lower()}_max"] = caps.get(d, 4) if merged.get(d) else 0
    c["sunday_max_classes"] = c["sun_max"]
    c.update(extra)
    return c


def _student(i: int, level: int, btype: str, windows: Dict[str, List[str]], **extra) -> Dict[str, Any]:
    """A student as the view scheduler.students gives it (data_json)."""
    s = {"student_id": f"GS{i:04d}", "student_name": f"Student {i}", "student_level": f"Level {level}", "batch_type": btype,
         "batch": btype, "assigned_batch_id": None, "required_classes": 12, "requirement_mode": "fixed", "level_unresolved": False,
         "batch_type_unresolved": False, "preferred_coach": None, "standing_exceptions": [], "linked_student_id": None,
         "start_date": None, "is_morning_available": False, "time_preference": "none", "region_timezone": "IST",
         "replan_from": None, "clevermate_student_id": f"00000000-0000-4000-9000-{i:012d}", "is_demo": False,
         "schedule_prefs": None, "status": "ACTIVE", "availability": windows}
    for d in DAYS:
        s[f"{d[:3].lower()}_pref"] = "Available" if windows.get(d) else "Not Available"
    s.update(extra)
    return s


def _academy(seed: int, n_students: int, n_coaches: int, morning: bool = False, rich: bool = False) -> Dict[str, Any]:
    import random
    rng = random.Random(seed)
    coaches, students = [], []
    for i in range(1, n_coaches + 1):
        low = 1 + (i * 3) % 8
        span = rng.choice([3, 4, 5])
        levels = {f"Level {lv}": 1 + (i + lv) % 3 for lv in range(low, min(10, low + span - 1) + 1)}
        if i <= 2:                                           # every level has at least one coach
            levels.update({f"Level {lv}": 2 for lv in range(1 + 5 * (i - 1), 6 + 5 * (i - 1)) if f"Level {lv}" not in levels})
        general = {}
        for d in DAYS[:6]:
            if rng.random() < 0.12:
                continue
            general[d] = [rng.choice(["17:00-21:00", "17:00-21:00", "18:00-21:00", "17:00-20:00"])]
        if rng.random() < 0.7:
            general["Sunday"] = [rng.choice(["09:00-12:00", "09:00-15:00", "10:00-13:00"])]
        extra: Dict[str, Any] = {"monthly_capacity_max": rng.choice([60, 80, 100, 120]), "monthly_capacity_min": rng.choice([0, 0, 20, 30])}
        if rng.random() < 0.4:
            extra["preferred_availability"] = {d: ["18:00-20:00"] for d in sorted(general)[:3]}
        if morning and i <= 2:
            extra["morning"] = {d: ["06:00-08:00"] for d in DAYS[:6]}
        if rich and i == 3:
            extra.update(max_in_a_row=3, max_per_week=18)
        coaches.append(_coach(i, levels, general, {d: rng.choice([3, 4, 4, 5]) for d in DAYS}, **extra))
    for i in range(1, n_students + 1):
        kind = rng.random()
        window = "17:00-21:00" if kind < 0.35 else "18:00-21:00" if kind < 0.7 else "19:00-20:00" if kind < 0.85 else "17:00-20:00"
        days = sorted(rng.sample(DAYS[:6], rng.choice([3, 4, 5, 6])), key=DAYS.index)
        windows = {d: [window] for d in days}
        if rng.random() < 0.45:
            windows["Sunday"] = [rng.choice(["09:00-12:00", "09:00-15:00", "10:00-12:00"])]
        extra = {}
        if morning and i % 6 == 0:
            extra.update(is_morning_available=True, time_preference="morning")
            windows = {d: ["06:00-08:00"] for d in days}
        elif rng.random() < 0.2:
            extra["time_preference"] = rng.choice(["evening", "night"])
        if rng.random() < 0.12:
            extra["preferred_coach"] = f"COACH{rng.randrange(1, n_coaches + 1):02d}"
        level, btype = rng.randrange(1, 11), rng.choices(["G", "L", "I"], [47, 27, 26])[0]
        if rich:
            pick = i % 12
            if pick == 1:
                extra["schedule_prefs"] = _prefs(["19:00"], "strict", "confirmed")
            elif pick == 3:
                extra["schedule_prefs"] = _prefs(["18:00", "19:00"], "ranked", "confirmed", preferred_days=days[:2])
            elif pick == 5:
                extra["schedule_prefs"] = _prefs(["17:00", "18:00", "20:00"], "flexible", "confirmed", avoid_back_to_back=True)
            elif pick == 7:
                extra["schedule_prefs"] = _prefs(["20:00"], "ranked", "inferred")
                extra["rating"] = 800 + 10 * i
            if i == 8:
                extra["standing_exceptions"] = ["Saturday 09:00 PM"]
            if i == 14:
                extra["start_date"] = "2027-02-10"
            if i == 15:
                extra["breaks"] = [{"id": "BRK_0000000A", "start_date": "2027-02-01", "end_date": "2027-02-14", "status": "scheduled",
                                    "note": "", "created_at": "2027-01-02"}]
            if i == 16:
                extra["level_unresolved"] = True
        students.append(_student(i, level, btype, windows, **extra))
    return {"students": students, "coaches": coaches}


def _prefs(starts: List[str], strictness: str, source: str, **more) -> Dict[str, Any]:
    return {"ranked_starts": starts, "strictness": strictness, "preferred_days": more.get("preferred_days", []),
            "avoid_back_to_back": more.get("avoid_back_to_back", False), "keep_routine": True, "temporary_overrides": [],
            "source": source, "source_note": ""}


def make_academies() -> Dict[str, Any]:
    return {"main": _academy(11, 90, 8), "morning": _academy(5, 54, 6, morning=True), "small": _academy(23, 54, 6),
            "rich": _academy(37, 48, 6, rich=True)}


# ─────────────────────────────────────────────────────────────────────────────
# Cases: whole month builds
# ─────────────────────────────────────────────────────────────────────────────

def _class_line(c: Dict[str, Any]) -> str:
    t = c.get("tournament") or {}
    tour = f"|T:{t.get('kind')}:{t.get('label')}:{','.join(t.get('levels') or [])}:{t.get('duration_minutes')}" if t else ""
    warn = ("|W:" + " / ".join(c.get("warnings") or [])) if c.get("warnings") else ""
    return (f"{c['date']}|{c['day']}|{c['time_slot']}|{c['coach_name']}|{c['batch_type']}|{c['student_level']}|{c.get('batch_name')}|"
            f"{','.join(c['student_ids'])}{tour}{warn}")


def changed(cm: Dict[str, Any], change: Optional[Callable[[Dict[str, Any]], None]]) -> Dict[str, Any]:
    """The configuration with the change. The changes below are written as hours and morning; a document with opening windows
    gets them there too, as the database does for a page that does not know windows."""
    if change:
        change(cm)
        if "windows" in cm:
            from app.clevermate_config import windows_from_hours
            cm["windows"] = windows_from_hours(cm["hours"], cm["morning"])
    return cm


def build_case(academy: str, month: Tuple[int, int], change: Optional[Callable[[Dict[str, Any]], None]] = None):
    """Every class of one month built by one engine, and every student left short with the reason."""
    def run(config: Dict[str, Any], engine: str) -> Dict[str, Any]:
        import calendar
        from datetime import date
        prepare_env(os.path.join(tempfile.mkdtemp(prefix="golden_"), "golden.db"), BEFORE_PUBLISHING)
        from app.storage.database import init_db
        init_db(os.environ["CHESS_DB_PATH"])
        import app.main as m
        from app.clevermate_config import build_clevermate_config
        from app.engine.scheduler import run_scheduler
        from app.models.coach import CoachModel
        from app.models.student import StudentModel
        cm = changed(json.loads(json.dumps(config)), change)
        data = json.load(open(ACADEMIES, encoding="utf-8"))[academy]
        cfg = build_clevermate_config(cm, data["coaches"])
        m.set_current_config(cfg)
        y, mo = month
        collector: Dict[str, Any] = {}
        res = run_scheduler([StudentModel(**s) for s in data["students"]], [CoachModel(**c) for c in data["coaches"]],
                            date(y, mo, 1), date(y, mo, calendar.monthrange(y, mo)[1]), cfg, engine=engine, collector=collector).model_dump()
        classes = [_class_line(c) for c in res["scheduled_classes"]]
        out = {
            "classes": classes,
            "short": [f"{u['student_id']}|{u['required_classes']}|{u['scheduled_classes']}|{u['remaining_classes']}|{u['failure_reason']}|"
                      f"{u['preferred_days']}|{u['preferred_time']}|{u.get('details')}" for u in res["unscheduled_records"]],
            "coach_schedule": [f"{s['date']}|{s['day']}|{s['time_slot']}|{','.join(s['coaches'])}" for s in res["coach_schedule"]],
            "totals": {k: res[k] for k in ("total_students_considered", "successfully_scheduled_students", "unscheduled_students_count",
                                           "accountability_passed")},
        }
        # The wall-clock safety net (cpsat.py), not the solver's own limit, ended a pass: a busy computer, never a schedule fact.
        # Said only then, so a normal answer is unchanged; --record refuses it and a check names it (2026-12-24: such an answer,
        # 401 classes instead of 388 for "mixed", was recorded once because a build answer did not say so)
        clocked = [i.get("month") for i in collector.get("v2") or [] if i.get("deterministic") is False]
        if clocked:
            out["solver"] = {"deterministic": False, "months": clocked}
        return out
    return run


def _morning_on(cm: Dict[str, Any]) -> None:
    cm["morning"]["enabled"] = True


def _mixed(cm: Dict[str, Any]) -> None:
    cm["scheduling"]["level_mixing"] = "mixed"


def _groups_and_staff(cm: Dict[str, Any]) -> None:
    """Every other setting the Settings page offers today, at a value that is not the default."""
    for lv in cm["levels"]:
        if lv["number"] in (3, 4, 5):
            lv["tournament_group"] = "A"
        elif lv["number"] in (6, 7):
            lv["tournament_group"] = "B"
    cm["tournaments"].update(coordinator_min_per_sunday=1, coordinator_max_per_sunday=2)
    cm["coordinator_key"] = "COACH02"
    cm["tournament_excluded_keys"], cm["tournament_lowest_keys"] = ["COACH04"], ["COACH05"]
    cm["closures"] = [{"date": "2027-02-11", "scope": "academy", "coaches": [], "holiday_id": "h1", "name": "Founders day"},
                      {"date": "2027-02-17", "scope": "coaches", "coaches": ["COACH01", "COACH03"], "holiday_id": "h2", "name": "Coach leave"}]
    cm["levels"][1]["active"] = False


def _usual_weekdays(cm: Dict[str, Any]) -> None:
    cm["scheduling"]["quota_mode"] = "usual_weekdays"
    cm["hours"][5].update(opens="09:00", closes="18:00")
    cm["hours"][2]["is_open"] = False


BUILDS = {
    "main": build_case("main", (2027, 1)),
    "morning": build_case("morning", (2027, 1), _morning_on),
    "mixed": build_case("small", (2027, 2), _mixed),
    "groups": build_case("small", (2027, 2), _groups_and_staff),
    "weekdays": build_case("small", (2027, 3), _usual_weekdays),
}


def all_builds(engine: str, names: List[str]):
    def run(config: Dict[str, Any]) -> Dict[str, Any]:
        out = {}
        for name in names:
            for part, value in BUILDS[name](config, engine).items():
                out[f"{name}/{part}"] = value
        return out
    return run


# ─────────────────────────────────────────────────────────────────────────────
# Cases: the engine's answers (every endpoint), on one month published and the next one built
# ─────────────────────────────────────────────────────────────────────────────

class Api:
    """Calls the engine as the web server does and keeps every answer under a label."""

    def __init__(self, config: Dict[str, Any], engine: str):
        prepare_env(os.path.join(tempfile.mkdtemp(prefix="golden_"), "golden.db"), BEFORE_PUBLISHING)
        from app.storage.database import get_connection, init_db, save_single_coach_db, save_single_student_db
        init_db(os.environ["CHESS_DB_PATH"])
        cm = json.loads(json.dumps(config))
        cm["closures"] = [{"date": "2027-02-11", "scope": "academy", "coaches": [], "holiday_id": "h1", "name": "Founders day"},
                          {"date": "2027-02-17", "scope": "coaches", "coaches": ["COACH01"], "holiday_id": "h2", "name": "Coach leave"}]
        self.cm = cm
        self.set_config()
        self.data = json.load(open(ACADEMIES, encoding="utf-8"))["rich"]
        for c in self.data["coaches"]:
            save_single_coach_db(dict(c))
        for s in self.data["students"]:
            save_single_student_db(dict(s))
        conn = get_connection(os.environ["CHESS_DB_PATH"])
        conn.close()
        from app import main as m
        from fastapi.testclient import TestClient
        _hold_the_real_day()
        _no_time_budget()
        self.m, self.c, self.engine = m, TestClient(m.app), engine
        self.out: Dict[str, Any] = {}
        self.called = set()

    def set_config(self) -> None:
        from app.storage.database import get_connection
        conn = get_connection(os.environ["CHESS_DB_PATH"])
        conn.execute("INSERT OR REPLACE INTO active_metadata (key, value) VALUES ('clevermate_config', ?)", (json.dumps(self.cm),))
        conn.commit()
        conn.close()

    def call(self, label: str, method: str, url: str, body: Any = None, route: Optional[str] = None, **kw) -> Any:
        if label in self.out:
            raise RuntimeError(f"the label {label} is used twice")
        r = self.c.request(method, url, json=body, **kw) if body is not None else self.c.request(method, url, **kw)
        self.called.add((method, route or url.split("?")[0]))
        ctype = r.headers.get("content-type", "")
        if "spreadsheet" in ctype or r.content[:2] == b"PK":
            answer: Any = workbook_cells(r.content)
        elif "json" in ctype:
            answer = r.json()
        else:
            answer = r.text.splitlines()
        self.out[label] = {"status": r.status_code, "body": mask(answer)}
        return r

    def get(self, label: str, url: str, route: Optional[str] = None) -> Any:
        return self.call(label, "GET", url, route=route)

    def post(self, label: str, url: str, body: Any = None, route: Optional[str] = None, **kw) -> Any:
        return self.call(label, "POST", url, body, route=route, **kw)

    def task(self, label: str, url: str, body: Any) -> None:
        """A queued calculation: waits for it and keeps its result."""
        r = self.c.post(url, json=body)
        self.called.add(("POST", url.split("?")[0]))
        if r.status_code != 200:
            self.out[label] = {"status": r.status_code, "body": mask(r.json())}
            return
        task_id = r.json()["task"]["task_id"]
        for _ in range(2400):
            t = self.c.get(f"/api/engine/tasks/{task_id}").json()["task"]
            if t["status"] in ("completed", "failed"):
                break
            time.sleep(0.1)
        self.called.add(("GET", "/api/engine/tasks/{task_id}"))
        self.out[label] = {"status": t["status"], "body": mask({"result": t["result"], "error": t["error"]})}

    def board(self, label: str, month: str) -> Any:
        """The Action Center, read when its plan for everyone who is short (worked out in the background) is ready."""
        url = f"/api/v2/action-center?month={month}&compute=true"
        for _ in range(600):
            if self.c.get(url).json()["together"]["status"] not in ("queued", "running"):
                return self.get(label, url)
            time.sleep(0.1)
        raise RuntimeError(f"{label}: the plan for everyone never became ready")

    # ── picking people and classes (always the same ones: by date, time, coach) ──
    def classes(self, month: str, after: str = "") -> List[Dict[str, Any]]:
        got = self.m.get_effective_schedule(month).get("scheduled_classes", [])
        return sorted((c for c in got if str(c.get("date")) > after), key=lambda c: (c["date"], c["time_slot"], c["coach_name"], c["class_id"]))

    def short(self, month: str) -> List[str]:
        recs = self.m.get_effective_schedule(month).get("attention_records", [])
        return sorted({r["student_id"] for r in recs if int(r.get("remaining_classes") or 0) > 0})


def workbook_cells(content: bytes) -> List[str]:
    """Every cell of a workbook as text: sheet, place, value and fill colour (a changed colour is a changed export)."""
    import openpyxl
    wb = openpyxl.load_workbook(io.BytesIO(content))
    out = []
    for ws in wb.worksheets:
        out.append(f"[{ws.title}] {ws.dimensions} merged={sorted(str(r) for r in ws.merged_cells.ranges)}")
        for row in ws.iter_rows():
            for cell in row:
                fill = cell.fill.fgColor.rgb if cell.fill is not None and cell.fill.fill_type else None
                if cell.value is not None or fill:
                    out.append(f"{ws.title}!{cell.coordinate}={cell.value!r}{f' fill={fill}' if fill else ''}")
    return out


def api_reads(a: Api, tag: str, full: bool = True) -> None:
    """The answers every page is made of, for the published and the open month."""
    for mo in (PUBLISHED, OPEN_MONTH):
        a.get(f"{tag}/effective/{mo}", f"/api/effective-schedule/{mo}", "/api/effective-schedule/{month}")
        a.get(f"{tag}/action_center/{mo}", f"/api/action-center?month={mo}&compute=true")
        a.board(f"{tag}/action_center_v2/{mo}", mo)
        a.get(f"{tag}/attention_issues/{mo}", f"/api/attention/issues?month={mo}")
        a.get(f"{tag}/validate/{mo}", f"/api/schedule/active/validate?month={mo}", "/api/schedule/{schedule_id}/validate")
        if not full:
            continue
        a.get(f"{tag}/attention_count/{mo}", f"/api/attention/issues?month={mo}&count_only=true")
        a.get(f"{tag}/attention_report/{mo}", f"/api/attention-report/{mo}", "/api/attention-report/{month}")
        a.get(f"{tag}/latest/{mo}", f"/api/schedule/latest/active?month={mo}")
        a.get(f"{tag}/exceptions/{mo}", f"/api/schedule/exceptions?month={mo}")
        a.get(f"{tag}/deleted_classes/{mo}", f"/api/deleted-classes?month={mo}")
        a.get(f"{tag}/capacity/{mo}", f"/api/v2/capacity?month={mo}")
        a.get(f"{tag}/coach_availability/{mo}", f"/api/coach-availability?month={mo}")
        a.get(f"{tag}/smart_batches/{mo}", f"/api/engine/smart-batches?month={mo}")
        a.get(f"{tag}/consolidation/{mo}", f"/api/engine/consolidation-advisor?month={mo}")
        a.get(f"{tag}/baseline_status/{mo}", f"/api/baseline/status?month={mo}")
        a.get(f"{tag}/actual_completed/{mo}", f"/api/baseline/actual-completed?month={mo}")
        a.get(f"{tag}/activity/{mo}", f"/api/activity?month={mo}")
        a.get(f"{tag}/audit/{mo}", f"/api/audit-logs?month={mo}")
        a.get(f"{tag}/shadow/{mo}", f"/api/v2/shadow/{mo}", "/api/v2/shadow/{month}")
        for n in (1, 2, 3, 5):
            a.get(f"{tag}/output{n}/{mo}", f"/api/schedule/active/output{n}?month={mo}", f"/api/schedule/{{schedule_id}}/output{n}")
    for name, url in (("students", "students"), ("coaches", "coaches"), ("batches", "batches"), ("matrix", "coaches/priority-matrix"),
                      ("left", "students-left"), ("stats", "stats"), ("data", "data")):
        a.get(f"{tag}/master_{name}", f"/api/master/{url}")
    a.get(f"{tag}/deleted_records", "/api/deleted-records")


def api_plans(a: Api) -> None:
    """Every plan and preview an Admin can open; nothing is saved by any of them."""
    today = NOW[:10]
    upcoming = a.classes(OPEN_MONTH, today)
    regular = [c for c in upcoming if not c.get("tournament") and not c.get("is_tournament")]
    pub = [c for c in a.classes(PUBLISHED, today) if not c.get("tournament") and not c.get("is_tournament")]
    tour = [c for c in upcoming if c.get("tournament") or c.get("is_tournament")]
    people = {s["student_id"]: s for s in a.m.ACTIVE_DATA["students"]}
    by_type = {t: next((sid for c in regular for sid in c["student_ids"] if people.get(sid, {}).get("batch_type") == t), None) for t in "GLI"}
    short = a.short(OPEN_MONTH)
    coaches = sorted(c["coach_name"] for c in a.m.ACTIVE_DATA["coaches"])

    for mo in (None, PUBLISHED, OPEN_MONTH):                # the routes also answer without a month (the current one)
        q = f"?month={mo}" if mo else ""
        a.get(f"plans/effective_query/{mo}", f"/api/effective-schedule{q}")
        a.get(f"plans/excel/{mo}", f"/api/schedule/active/export-monthly-excel{q}", "/api/schedule/{schedule_id}/export-monthly-excel")
        a.get(f"plans/template/{mo}", f"/api/baseline/template{q}")
        a.get(f"plans/export_active/{mo}", f"/api/baseline/export-active{q}")
        a.get(f"plans/schedule_by_id/{mo}", f"/api/schedule/active{q}", "/api/schedule/{schedule_id}")
    for co in coaches[:3]:
        for mo in (PUBLISHED, OPEN_MONTH):
            a.get(f"plans/coach_week/{co}/{mo}", f"/api/action-center/coach/{co}/week?month={mo}", "/api/action-center/coach/{coach}/week")
            base = "/api/schedule/{schedule_id}/coach/{coach_name}/"
            a.get(f"plans/coach_excel/{co}/{mo}", f"/api/schedule/active/coach/{co}/export-excel?month={mo}", base + "export-excel")
            a.get(f"plans/coach_ics/{co}/{mo}", f"/api/schedule/active/coach/{co}/export-ics?month={mo}", base + "export-ics")
            a.get(f"plans/coach_whatsapp/{co}/{mo}", f"/api/schedule/active/coach/{co}/whatsapp?month={mo}", base + "whatsapp")
        a.get(f"plans/coach_free/{co}", f"/api/coach-availability?month={OPEN_MONTH}&coach_name={co}&day=Tuesday&level=Level 4")
    watched = sorted({x for x in by_type.values() if x} | set(short[:6]))
    for sid in watched:
        a.get(f"plans/student_week/{sid}", f"/api/action-center/student/{sid}/week?month={OPEN_MONTH}", "/api/action-center/student/{student_id}/week")
        a.get(f"plans/student_ics/{sid}", f"/api/schedule/active/student/{sid}/export-ics?month={PUBLISHED}",
              "/api/schedule/{schedule_id}/student/{student_id}/export-ics")
    for sid in short[:8]:
        a.get(f"plans/suggestions/{sid}", f"/api/engine/suggestions?student_id={sid}&needed_classes=3&month={OPEN_MONTH}")
        a.post(f"plans/smallest/{sid}", "/api/v2/explain/smallest", {"month": OPEN_MONTH, "student_id": sid})

    # Converting, new times, a routine, owed classes
    for frm, to in (("G", "S"), ("L", "I"), ("I", "G")):
        sid = by_type.get(frm)
        if not sid:
            continue
        a.post(f"plans/replan/{frm}", "/api/plans/student-replan", {"student_id": sid, "month": OPEN_MONTH, "release_own": True, "from_date": "2027-02-01"})
        a.post(f"plans/replan_as/{frm}-{to}", "/api/plans/student-replan", {"student_id": sid, "month": OPEN_MONTH, "release_own": True,
               "from_date": "2027-02-08", "overrides": {"batch_type": to}})
        a.post(f"plans/convert_dry/{frm}", "/api/master/student/convert-batch", {"student_id": sid, "new_batch_type": {"S": "L"}.get(to, to),
               "month": OPEN_MONTH, "effective_date": "2027-02-08", "dry_run": True})
        own = next(c for c in regular if sid in c["student_ids"])
        a.post(f"plans/compensation/{frm}", "/api/plans/compensation", {"student_id": sid, "month": OPEN_MONTH, "allow_next_month": False,
               "missed": {"date": own["date"], "time_slot": own["time_slot"], "coach": own["coach_name"]}})
        a.post(f"plans/comp_context/{frm}", "/api/plans/compensation-request/context", {"student_id": sid, "month": OPEN_MONTH})
        week = {"Tuesday": [{"start": "17:00", "end": "21:00"}], "Thursday": [{"start": "18:00", "end": "21:00"}], "Saturday": [{"start": "17:00", "end": "20:00"}]}
        for label, override, times in (("week", False, week), ("sunday", True, {**week, "Sunday": [{"start": "09:00", "end": "12:00"}]}),
                                       ("sunday_refused", False, {"Sunday": [{"start": "09:00", "end": "12:00"}]})):
            a.post(f"plans/comp_scan/{frm}/{label}", "/api/plans/compensation-request", {"student_id": sid, "month": OPEN_MONTH, "count": 2, "sunday_override": override, "windows": times})
        a.post(f"plans/comp_classes/{frm}", "/api/plans/compensation-request/classes", {"student_id": sid, "request_id": "none", "months": [OPEN_MONTH]})

    # Holidays and tournaments
    a.post("plans/holiday_academy", "/api/plans/holiday", {"dates": ["2027-02-16", "2027-02-21"], "name": "Closed"})
    a.post("plans/holiday_coach", "/api/plans/holiday", {"dates": ["2027-02-16", "2027-02-18"], "scope": "coaches", "coaches": coaches[:1], "name": "Leave"})
    a.post("plans/tournament_sunday", "/api/plans/tournament", {"date": "2027-02-14", "levels": ["Level 3", "Level 4"], "start_time": "10:00",
           "coaches": coaches[:1], "add_without_class": True, "label": "Sunday tournament"})
    a.post("plans/tournament_grand", "/api/plans/tournament", {"date": "2027-02-20", "groups": [[f"Level {n}" for n in (3, 4, 5, 6)], [f"Level {n}" for n in (7, 8, 9, 10)]],
           "start_time": "19:00", "duration_minutes": 90, "coaches": coaches[:2], "kind": "grand"})
    a.post("plans/tournament_weekday", "/api/plans/tournament", {"date": "2027-02-17", "levels": ["Level 5"], "start_time": "18:00", "batch_types": ["G"]})

    # One class: edits, checks, whole-class reschedule, joining another class
    cls = next(c for c in regular if len(c["student_ids"]) >= 2 and c["date"] >= "2027-02-08")
    other = next(c for c in regular if c["date"] == cls["date"] and c["class_id"] != cls["class_id"])
    for kind, change in (("coach", {"coach_name": coaches[-1]}), ("time", {"time_slot": "05:00 PM"}), ("early", {"time_slot": "06:00 AM"}),
                         ("clash", {"coach_name": other["coach_name"], "time_slot": other["time_slot"]}),
                         ("sunday", {"date": "2027-02-14", "time_slot": "09:00 AM"}), ("late", {"time_slot": "09:00 PM"})):
        body = {"month": OPEN_MONTH, "date": cls["date"], "time_slot": cls["time_slot"], "coach_name": cls["coach_name"], "class_id": cls["class_id"],
                "student_level": cls["student_level"], "batch_type": cls["batch_type"], "student_ids": cls["student_ids"], "action_type": "edit", **change}
        a.post(f"plans/validate/{kind}", "/api/schedule/exception/validate", body)
        a.post(f"plans/rules_check/{kind}", "/api/v2/rules/check", {k: body[k] for k in ("month", "date", "time_slot", "coach_name", "student_ids", "batch_type", "class_id")})
    for d in ("2027-02-13", "2027-02-14"):
        a.post(f"plans/reschedule/{d}", "/api/v2/reschedule/options", {"month": OPEN_MONTH, "class_id": cls["class_id"], "class_date": cls["date"], "to_date": d, "days": 14})
        a.post(f"plans/join/{d}", "/api/v2/reschedule/join", {"month": OPEN_MONTH, "class_id": cls["class_id"], "class_date": cls["date"], "to_date": d,
               "student_ids": cls["student_ids"][:1]})
    for co in coaches[:3]:
        pick = {"month": OPEN_MONTH, "class_id": cls["class_id"], "class_date": cls["date"], "to_date": "2027-02-13", "to_start": "06:00 PM", "to_coach": co}
        a.post(f"plans/reschedule_check/{co}", "/api/v2/reschedule/check", pick)
        a.post(f"plans/reschedule_clash/{co}", "/api/v2/reschedule/clash", pick)

    # Coach handover, vacant batches, waiting lists, re-optimising, events
    a.post("plans/handover_pool", "/api/v2/handover/pool", {"coach": coaches[0], "from_date": "2027-02-01", "to_date": "2027-02-28"})
    mine = [{"class_id": c["class_id"], "date": c["date"]} for c in upcoming if c["coach_name"] == coaches[0]][:12]
    a.post("plans/handover_suggest", "/api/v2/handover/suggest", {"classes": mine, "exclude": [coaches[0]]})
    for co in coaches[1:4]:
        a.post(f"plans/handover_evaluate/{co}", "/api/v2/handover/evaluate", {"coach": co, "classes": mine})
    board = a.post("plans/vacant_board", "/api/v2/vacant-batches/board", {"month": OPEN_MONTH}).json()
    vacant = lambda key, sid, mode: {"month": OPEN_MONTH, "batch_key": key, "student_id": sid, "mode": mode, "acknowledge_times": mode == "override",
                                     "allow_level_apart": mode == "override"}
    row = next(b for b in board["batches"] if b["suggestions"])
    a.post("plans/vacant_plan/suggested", "/api/v2/vacant-batches/plan", vacant(row["key"], row["suggestions"][0]["student_id"], "suggested"))
    chosen = {s["student_id"] for b in board["batches"] for s in b["suggestions"]}
    by_hand = next(body for b in board["batches"] for sid in sorted(set(people) - chosen) if people[sid]["batch_type"] == b["batch_type"]
                   for body in [vacant(b["key"], sid, "override")] if a.c.post("/api/v2/vacant-batches/plan", json=body).status_code == 200)
    a.post("plans/vacant_plan/override", "/api/v2/vacant-batches/plan", by_hand)
    a.post("plans/vacant_plan/wrong_type", "/api/v2/vacant-batches/plan", vacant(row["key"], by_type["I"], "override"))
    a.post("plans/waiting_board", "/api/v2/waiting/board", {"month": OPEN_MONTH})
    a.post("plans/reoptimise", "/api/v2/reoptimise/board", {"month": OPEN_MONTH})
    a.post("plans/infer", "/api/v2/prefs/infer", {"month": PUBLISHED})
    for kind, extra in (("break_started", {"student_id": by_type["G"], "from_date": "2027-02-08", "to_date": "2027-02-20"}),
                        ("student_left", {"student_id": by_type["L"] or by_type["G"], "from_date": "2027-02-08"}),
                        ("student_added", {"student_id": short[0], "from_date": "2027-02-01"}),
                        ("break_resumed", {"student_id": by_type["I"] or by_type["G"], "from_date": "2027-02-15"}),
                        ("level_changed", {"student_id": by_type["G"], "from_date": "2027-02-08"}),
                        ("coach_absent", {"coach": coaches[1], "from_date": "2027-02-08", "to_date": "2027-02-12"}),
                        ("coach_removed", {"coach": coaches[2], "from_date": "2027-02-15"}),
                        ("coach_added", {"coach": coaches[3], "from_date": "2027-02-08"}),
                        ("manual_edit", {"class_ref": {"class_id": cls["class_id"], "date": cls["date"]}}),
                        ("absence", {"student_id": by_type["G"]})):
        a.post(f"plans/repair/{kind}", "/api/v2/events/repair", {"type": kind, "month": OPEN_MONTH, **extra})

    # Action Center v2: the fixes by reference
    ac = a.c.get(f"/api/v2/action-center?month={OPEN_MONTH}&compute=true").json()
    found = []

    def refs(node, sid=None):
        if isinstance(node, dict):
            sid = node.get("student_id") or sid
            if node.get("ref") and sid:
                found.append((sid, str(node["ref"])))
            for v in node.values():
                refs(v, sid)
        elif isinstance(node, list):
            for v in node:
                refs(v, sid)
    refs(ac)
    for sid, ref in list(dict.fromkeys(found))[:12]:
        a.post(f"plans/fix/{sid}/{ref}", "/api/v2/action-center/fix", {"month": OPEN_MONTH, "student_id": sid, "ref": ref})
    a.post("plans/fix_all", "/api/v2/action-center/fix-all", {"month": OPEN_MONTH})

    # Settings the engine shows, rules, policy, learning
    a.get("plans/config", "/api/config")
    a.get("plans/engine_settings", "/api/engine/settings")
    a.get("plans/rules", "/api/v2/rules")
    a.get("plans/policy", "/api/v2/policy/defaults")
    a.post("plans/policy_ok", "/api/v2/policy/validate", {"policy": {"golden_days": ["Monday", "Friday"]}})
    a.post("plans/policy_bad", "/api/v2/policy/validate", {"policy": {"golden_start": "25:99"}})
    a.get("plans/learning", "/api/v2/learning")
    a.get("plans/summary", "/api/data/summary")
    a.get("plans/health", "/api/health")
    a.get("plans/health_short", "/health")
    a.get("plans/task_status", "/api/engine/tasks/status")
    a.get("plans/template_master", "/api/download-template")
    a.get("plans/not_a_month", "/api/v2/capacity?month=2027-13")
    if tour:
        t = tour[0]
        a.post("plans/rules_check/tournament", "/api/v2/rules/check", {"month": OPEN_MONTH, "date": t["date"], "time_slot": t["time_slot"], "coach_name": t["coach_name"],
               "student_ids": t["student_ids"], "class_id": t["class_id"], "is_tournament": True})


def api_writes(a: Api) -> None:
    """Every kind of change, each followed by what the pages then show (the ones that work and some the rules refuse)."""
    today = NOW[:10]
    people = {s["student_id"]: s for s in a.m.ACTIVE_DATA["students"]}
    coaches = sorted(c["coach_name"] for c in a.m.ACTIVE_DATA["coaches"])
    STARTS = ["05:00 PM", "06:00 PM", "07:00 PM", "08:00 PM"]

    def regular(mo=OPEN_MONTH):
        return [c for c in a.classes(mo, today) if not c.get("tournament") and not c.get("is_tournament")]

    def days_of(sid):
        return {c["date"] for c in a.classes(OPEN_MONTH) if sid in c["student_ids"]}

    def works(ops_list):
        """The first change the rules accept (tried without saving)."""
        last, n = "nothing to try", 0
        for n, ops in enumerate(ops_list, 1):
            r = a.c.post("/api/exceptions/apply-many", json={"ops": ops, "dry_run": True, "tag": {"kind": "golden"}})
            if r.status_code == 200:
                return ops
            last = r.text
        raise RuntimeError(f"no change of this kind is accepted ({n} tried): the recording would prove nothing. {last[:300]}")

    def many(label, ops, kind="golden", **kw):
        return a.post(label, "/api/exceptions/apply-many", {"ops": ops, "tag": {"kind": kind, "change_set_id": label}, **kw})

    in_classes = list(dict.fromkeys(sid for c in regular() for sid in c["student_ids"]))
    pick = lambda t, skip=(): next(s for s in in_classes if people.get(s, {}).get("batch_type") == t and s not in skip and not people[s].get("breaks"))
    g1, l1, i1 = pick("G"), pick("L"), pick("I")
    g2 = pick("G", (g1,))

    a.post("write/break", f"/api/master/students/{l1}/break", {"start_date": "2027-02-08", "end_date": "2027-02-20", "note": "golden"}, "/api/master/students/{student_id}/break")
    brk = next(s for s in a.c.get("/api/master/data").json()["students"] if s["student_id"] == l1)["breaks"][-1]
    bid = brk.get("id") or brk.get("break_id")
    a.post("write/break_extend", f"/api/master/students/{l1}/break/{bid}/extend", {"end_date": "2027-02-24"}, "/api/master/students/{student_id}/break/{break_id}/extend")
    a.post("write/break_resume", f"/api/master/students/{l1}/break/{bid}/resume", {"return_date": "2027-02-15"}, "/api/master/students/{student_id}/break/{break_id}/resume")
    a.post("write/break_cancel", f"/api/master/students/{l1}/break/{bid}/cancel", None, "/api/master/students/{student_id}/break/{break_id}/cancel")
    a.post("write/review", f"/api/master/students/{g2}/review", {"note": "check level"}, "/api/master/students/{student_id}/review")
    a.post("write/review_resolve", f"/api/master/students/{g2}/review/resolve", None, "/api/master/students/{student_id}/review/resolve")
    a.post("write/leave", f"/api/master/students/{i1}/leave", {"left_date": "2027-02-06", "reason": "golden"}, "/api/master/students/{student_id}/leave")
    api_reads(a, "after_leave", full=False)
    a.post("write/reactivate", f"/api/master/students/{i1}/reactivate", None, "/api/master/students/{student_id}/reactivate")
    a.post("write/convert", "/api/master/student/convert-batch", {"student_id": g1, "new_batch_type": "L", "month": OPEN_MONTH, "effective_date": "2027-02-08"})
    a.post("write/level", "/api/master/student/change-level", {"student_id": g2, "new_level": "Level 6", "reason": "golden", "month": OPEN_MONTH})
    api_reads(a, "after_convert", full=False)

    # Class changes: each way the pages save one
    people = {s["student_id"]: s for s in a.m.ACTIVE_DATA["students"]}
    short = a.short(OPEN_MONTH)
    late = [c for c in regular() if c["date"] >= "2027-02-15"]
    add = works([{"op": "add_student", "class_id": c["class_id"], "month": OPEN_MONTH, "date": c["date"], "student_ids": [sid]}]
                for c in late if c["batch_type"] in ("G", "L") for sid in short
                if people[sid]["batch_type"] == c["batch_type"] and people[sid]["student_level"] == c["student_level"] and c["date"] not in days_of(sid))
    many("write/many_dry", add, dry_run=True)
    added = many("write/many_add", add).json()
    several = next(c for c in regular() if len(c["student_ids"]) >= 2 and c["date"] >= "2027-02-15" and c["class_id"] != add[0]["class_id"])
    many("write/many_remove", [{"op": "remove_student", "class_id": several["class_id"], "month": OPEN_MONTH, "date": several["date"], "student_ids": several["student_ids"][:1]}])
    used = {add[0]["class_id"], several["class_id"]}
    move = works([{"op": "move_class", "class_id": c["class_id"], "month": OPEN_MONTH, "date": c["date"], "to_start": st, "to_coach": co, "reason": "golden"}]
                 for c in regular() if c["date"] >= "2027-02-15" and c["class_id"] not in used for co in coaches for st in STARTS
                 if (st, co) != (c["time_slot"], c["coach_name"]))
    many("write/many_move", move)
    used.add(move[0]["class_id"])
    two = works([{"op": "move_student", "student_id": sid, "from_class_id": c["class_id"], "to_class_id": d["class_id"], "month": OPEN_MONTH, "reason": "golden"}]
                for c in regular() if c["date"] >= "2027-02-15" and c["class_id"] not in used for sid in c["student_ids"]
                for d in regular() if d["class_id"] not in used and d["class_id"] != c["class_id"] and d["batch_type"] == c["batch_type"] == "G"
                and d["student_level"] == c["student_level"] and (d["date"] == c["date"] or d["date"] not in days_of(sid)))
    many("write/many_move_student", two)
    used |= {two[0]["from_class_id"], two[0]["to_class_id"]}
    gone = next(c for c in regular() if c["class_id"] not in used and c["date"] >= "2027-02-22")
    deleted = many("write/many_delete", [{"op": "delete_class", "class_id": gone["class_id"], "month": OPEN_MONTH, "date": gone["date"], "cancel_reason": "admin"}], kind="class_delete").json()
    a.get("write/deleted_list", f"/api/deleted-classes?month={OPEN_MONTH}")
    weekdays = [f"2027-02-{d:02d}" for d in range(15, 28)]
    many("write/many_new", works([{"op": "add_class", "date": d, "start_time": st, "coach": co, "student_ids": [sid], "subtype": "manual", "reason": "golden"}]
                                 for sid in a.short(OPEN_MONTH) for d in weekdays if d not in days_of(sid) for co in coaches for st in STARTS))
    free_on = lambda d, lv: [s for s in sorted(people) if people[s]["student_level"] == lv and d not in days_of(s)][:3]
    many("write/many_tournament", works([{"op": "add_class", "date": d, "start_time": st, "coach": co, "student_ids": free_on(d, f"Level {lv}"),
                                          "tournament": {"kind": "manual", "label": "Golden cup", "levels": [f"Level {lv}"], "duration_minutes": 60},
                                          "violated_rules": ["checked"], "reason": "golden"}]
                                        for d in ["2027-02-21", "2027-02-28"] + weekdays for lv in range(3, 11) if len(free_on(d, f"Level {lv}")) >= 2
                                        for co in coaches for st in ["09:00 AM", "10:00 AM"] + STARTS))
    many("write/refused_twice", [{"op": "add_student", "class_id": several["class_id"], "month": OPEN_MONTH, "date": several["date"], "student_ids": several["student_ids"][1:2]}])
    other_type = next(s for s in a.short(OPEN_MONTH) if people[s]["batch_type"] != several["batch_type"])
    many("write/refused_type", [{"op": "add_student", "class_id": several["class_id"], "month": OPEN_MONTH, "date": several["date"], "student_ids": [other_type]}])
    busy = next(c for c in regular() if c["date"] >= "2027-02-15")
    free_then = next(s for s in a.short(OPEN_MONTH) if busy["date"] not in days_of(s))
    many("write/refused_coach_busy", [{"op": "add_class", "date": busy["date"], "start_time": busy["time_slot"], "coach": busy["coach_name"], "student_ids": [free_then], "reason": "golden"}])
    many("write/refused_past", [{"op": "add_class", "date": "2027-01-05", "start_time": "06:00 PM", "coach": coaches[0], "student_ids": [free_then]}])
    api_reads(a, "after_changes", full=False)
    a.post("write/revert_many", "/api/exceptions/revert-many", {"exception_ids": added["exception_ids"], "months": [OPEN_MONTH]})
    a.post("write/restore_class", f"/api/deleted-classes/{deleted['exception_ids'][0]}/restore", {"month": OPEN_MONTH}, "/api/deleted-classes/{exception_id}/restore")

    # The older single-change routes
    c0 = next(c for c in regular() if c["date"] >= "2027-02-20" and len(c["student_ids"]) >= 2)
    body = {"month": OPEN_MONTH, "date": c0["date"], "time_slot": c0["time_slot"], "coach_name": c0["coach_name"], "class_id": c0["class_id"], "action_type": "remove_student",
            "affected_student_ids": c0["student_ids"][:1], "before": {"student_ids": c0["student_ids"]}, "after": {"student_ids": c0["student_ids"][1:]},
            "subtype": "manual", "reason": "golden"}
    r = a.post("write/exception_apply", "/api/schedule/exception/apply", body).json()
    exc = r.get("exception_id") or (r.get("record") or {}).get("id") or "none"
    a.post("write/exception_revert", f"/api/schedule/exception/{exc}/revert?month={OPEN_MONTH}", None, "/api/schedule/exception/{exception_id}/revert")
    sched = a.c.get(f"/api/schedule/latest/active?month={OPEN_MONTH}").json()["schedule_id"]
    level_of = {s: people[s]["student_level"] for s in people}
    teaches = {c["coach_name"]: set(c["qualified_levels_priority"]) for c in a.m.ACTIVE_DATA["coaches"]}
    at = lambda: {(c["coach_name"], c["date"], c["time_slot"]) for c in a.classes(OPEN_MONTH)}
    taken = at()
    change = next({"class_id": c["class_id"], "coach_name": co, "date": c["date"], "time_slot": c["time_slot"], "student_ids": c["student_ids"]}
                  for c in regular() if c["date"] >= "2027-02-18" for co in coaches
                  if co != c["coach_name"] and (co, c["date"], c["time_slot"]) not in taken and {level_of[s] for s in c["student_ids"]} <= teaches[co])
    a.post("write/validate_override", f"/api/schedule/{sched}/validate-override", change, "/api/schedule/{schedule_id}/validate-override")
    a.post("write/manual_edit", f"/api/schedule/{sched}/manual-edit", change, "/api/schedule/{schedule_id}/manual-edit")
    wrong = dict(change, coach_name=next(co for co in coaches if not {level_of[s] for s in change["student_ids"]} <= teaches[co]))
    a.post("write/manual_edit_refused", f"/api/schedule/{sched}/manual-edit", wrong, "/api/schedule/{schedule_id}/manual-edit")
    join = next(({"student_id": s, "class_id": c["class_id"]} for c in regular() if c["batch_type"] in ("G", "L") and c["date"] >= "2027-02-15" for s in a.short(OPEN_MONTH)
                 if people[s]["batch_type"] == c["batch_type"] and level_of[s] == c["student_level"] and c["date"] not in days_of(s)
                 and people[s].get(f"{c['day'][:3].lower()}_pref") == "Available"), None)
    if join:
        a.post("write/assign", f"/api/schedule/{sched}/assign-student", join, "/api/schedule/{schedule_id}/assign-student")
    a.post("write/assign_refused", f"/api/schedule/{sched}/assign-student", {"student_id": other_type, "class_id": several["class_id"]}, "/api/schedule/{schedule_id}/assign-student")

    def new_class(sid):
        from datetime import date as _d
        taken = at()
        for d in weekdays:
            day = DAYS[_d.fromisoformat(d).weekday()]
            for window in (people[sid].get("availability") or {}).get(day, []):
                for st, hh in zip(STARTS, ("17:00", "18:00", "19:00", "20:00")):
                    if d in days_of(sid) or not (window.split("-")[0] <= hh < window.split("-")[1]):
                        continue
                    for co in coaches:
                        if level_of[sid] in teaches[co] and (co, d, st) not in taken:
                            yield {"coach_name": co, "date": d, "time_slot": st, "batch_type": people[sid]["batch_type"]}

    def first_new(label, path, make):
        """Tries the free places in order until one is saved (each refusal saves nothing)."""
        for sid in a.short(OPEN_MONTH):
            for place in new_class(sid):
                r = a.c.post(f"/api/schedule/{sched}/{path}", json=make(sid, place))
                if r.status_code == 200:
                    a.called.add(("POST", f"/api/schedule/{{schedule_id}}/{path}"))
                    a.out[label] = {"status": 200, "body": mask({"student": sid, "place": place, "answer": {k: v for k, v in r.json().items() if k != "schedule"}})}
                    return
        raise RuntimeError(f"{label}: no free place was accepted")

    first_new("write/class_for_student", "create-class-for-student", lambda sid, place: {"student_id": sid, **place})
    first_new("write/class_general", "classes", lambda sid, place: {"student_ids": [sid], **place})
    c1 = next(c for c in regular() if c["date"] >= "2027-02-23" and c["class_id"] not in used)
    a.call("write/class_delete", "DELETE", f"/api/schedule/{sched}/class/{c1['class_id']}", route="/api/schedule/{schedule_id}/class/{class_id}")
    by_batch: Dict[Tuple[str, str], set] = {}
    for c in a.classes(OPEN_MONTH):
        by_batch.setdefault((c["coach_name"], c["day"]), set()).update(level_of[s] for s in c["student_ids"] if s in level_of)
    old, day, new = next((co, d, n) for (co, d), levels in sorted(by_batch.items()) for n in coaches if n != co and levels <= teaches[n])
    a.post("write/reassign_coach", "/api/schedule/reassign-batch-coach", {"old_coach_name": old, "new_coach_name": new, "month": OPEN_MONTH, "day": day})

    # The Action Center's own buttons
    items = a.c.get(f"/api/action-center?month={OPEN_MONTH}&compute=true").json().get("items", [])
    plans = []
    for sid in a.short(OPEN_MONTH):
        sets = a.c.get(f"/api/engine/suggestions?student_id={sid}&needed_classes=2&month={OPEN_MONTH}").json()
        best = next((o for o in sets.get("option_sets", []) if o.get("items")), None)
        if best:
            plans.append({"month": OPEN_MONTH, "student_id": sid, "items": best["items"]})
    if len(plans) < 2:
        raise RuntimeError("the Action Center has no two plans to accept: the recording would prove nothing")
    a.post("write/ac_preview", "/api/action-center/preview", plans[0])
    done = a.post("write/ac_accept", "/api/action-center/accept", plans[0]).json()
    a.post("write/ac_undo", "/api/action-center/undo", {"month": OPEN_MONTH, "done_id": done.get("done_id")})
    a.post("write/ac_bulk", "/api/action-center/accept-bulk", {"month": OPEN_MONTH, "accepts": plans[:1]})
    a.post("write/suggestion_accept", "/api/engine/suggestions/accept", {"student_id": plans[1]["student_id"], "month": OPEN_MONTH, "suggestion_item": plans[1]["items"][0]})
    for n, idea in enumerate(a.c.get(f"/api/engine/smart-batches?month={OPEN_MONTH}").json().get("opportunities", [])[:3]):
        a.post(f"write/batch_idea/{n}", "/api/action-center/batch-idea/accept", {"month": OPEN_MONTH, "day": idea["day"], "time_slot": idea["time_slot"], "coach": idea["suggested_coach"],
               "level": idea["level"], "batch_type": idea["batch_type"], "student_ids": idea["student_ids"]})
    if items:
        a.post("write/ac_snooze", "/api/action-center/snooze", {"month": OPEN_MONTH, "item_id": items[0]["id"]})
        a.post("write/ac_resolve", "/api/action-center/resolve", {"month": OPEN_MONTH, "item_id": items[-1]["id"]})
    issues = a.c.get(f"/api/attention/issues?month={OPEN_MONTH}").json().get("issues", [])
    a.post("write/issue_resolve", f"/api/attention/issues/{issues[0]['id'] if issues else 'none'}/resolve", {"month": OPEN_MONTH}, "/api/attention/issues/{issue_id}/resolve")
    a.post("write/refused", "/api/activity/refused", {"month": OPEN_MONTH, "title": "Golden", "detail": "refused"})
    api_reads(a, "after_old_routes", full=False)


def api_master_data(a: Api) -> None:
    """Students, coaches, batches, priorities, uploads, deleting: the engine's own master-data routes."""
    names = lambda: [s["student_id"] for s in a.c.get("/api/master/data").json()["students"]]
    a.post("master/student_new", "/api/master/students", {"student_id": "GS9001", "student_name": "Student 9001", "student_level": "Level 4", "batch_type": "L"})
    a.post("master/student_unknown_level", "/api/master/students", {"student_id": "GS9002", "student_name": "Student 9002", "student_level": "Level 44", "batch_type": "G"})
    a.post("master/coach_new", "/api/master/coaches", {"coach_name": "COACH77", "levels_handled": ["Level 4", "Level 5"], "qualified_levels_priority": {"Level 4": 1}})
    a.post("master/priority_add", "/api/master/coaches/priority/add", {"level": "Level 6", "coach_name": "COACH77"})
    a.post("master/priority_set", "/api/master/coaches/priority", {"level": "Level 4", "coach_name": "COACH77", "new_priority": 2})
    a.post("master/priority_move", "/api/master/coaches/priority/move", {"level": "Level 4", "coach_name": "COACH77", "direction": "up"})
    a.call("master/priority_delete", "DELETE", "/api/master/coaches/priority?level=Level 6&coach_name=COACH77")
    members = [s["student_id"] for s in a.data["students"] if s["batch_type"] == "G"][:9]
    squad = [s["student_id"] for s in a.data["students"] if s["batch_type"] == "L"][:4]
    a.post("master/batch_group", "/api/master/batches", {"batch_id": "GB1", "batch_name": "G Golden 1", "batch_type": "G", "level": "Level 4", "student_ids": members[:3]})
    a.post("master/batch_squad", "/api/master/batches", {"batch_id": "LB1", "batch_name": "L Golden 1", "batch_type": "L", "level": "Level 4", "capacity_max": 4, "student_ids": squad[:2]})
    a.post("master/batch_too_big", "/api/master/batches", {"batch_id": "LB9", "batch_name": "L Golden 9", "batch_type": "L", "level": "Level 4", "student_ids": []})
    a.post("master/batch_one", "/api/master/batches", {"batch_id": "IB1", "batch_name": "I Golden 1", "batch_type": "I", "level": "Level 4", "capacity_max": 1, "student_ids": []})
    a.post("master/batch_members", "/api/master/batches/GB1/members", {"add": members[3:9], "remove": members[:1]}, "/api/master/batches/{batch_id}/members")
    a.post("master/batch_wrong_type", "/api/master/batches/GB1/members", {"add": squad[:1], "remove": []}, "/api/master/batches/{batch_id}/members")
    a.post("master/batch_full", "/api/master/batches/LB1/members", {"add": squad[2:] + members[:1], "remove": []}, "/api/master/batches/{batch_id}/members")
    api_reads(a, "after_master", full=False)
    a.get("master/batches", "/api/master/batches")
    a.call("master/batch_delete", "DELETE", "/api/master/batches/IB1", route="/api/master/batches/{batch_id}")
    a.call("master/coach_delete", "DELETE", "/api/master/coaches/COACH77", route="/api/master/coaches/{coach_name}")
    a.call("master/student_delete", "DELETE", "/api/master/students/GS9001", route="/api/master/students/{student_id}")
    rec = (a.c.get("/api/deleted-records").json().get("records") or [{}])[0]
    rid = rec.get("record_id") or rec.get("id") or "none"
    a.post("master/deleted_scope", f"/api/deleted-records/{rid}/scope", {"new_scope": "remove_from_schedule"}, "/api/deleted-records/{record_id}/scope")
    a.post("master/deleted_restore", f"/api/deleted-records/{rid}/restore", None, "/api/deleted-records/{record_id}/restore")
    a.post("master/deleted_add", "/api/deleted-records", {"record_type": "coach", "record_name": "COACH78"})
    a.call("master/deleted_permanent", "DELETE", f"/api/deleted-records/{rid}/permanent", route="/api/deleted-records/{record_id}/permanent")

    # A month's schedule as a file, and back in as an uploaded plan of a later month
    export = a.c.get(f"/api/baseline/export-active?month={PUBLISHED}").content
    a.called.add(("POST", "/api/baseline/upload"))
    a.post("master/upload_wrong_month", "/api/baseline/upload", data={"month": "2027-04"}, files={"file": ("golden.xlsx", export, "application/octet-stream")})
    r = a.post("master/upload_plan", "/api/baseline/upload", data={"month": PUBLISHED}, files={"file": ("golden.xlsx", export, "application/octet-stream")}).json()
    a.post("master/activate", "/api/baseline/activate", {"month": PUBLISHED, "version": r["draft_baseline"]["version"]})
    api_reads(a, "after_upload", full=False)
    a.post("master/upload_again", "/api/baseline/upload", data={"month": PUBLISHED}, files={"file": ("golden.xlsx", export, "application/octet-stream")})
    a.post("master/upload_discard", "/api/baseline/discard", {"month": PUBLISHED})
    a.post("master/activate_missing", "/api/baseline/activate", {"month": "2027-04", "version": 99})
    a.post("master/next_month", "/api/baseline/generate-next-month", {"month": "2027-03", "source_month": OPEN_MONTH})
    a.post("master/promote", "/api/baseline/promote-effective", {"month": OPEN_MONTH})
    template = a.c.get("/api/download-template").content
    a.post("master/upload_master", "/api/upload", files={"file": ("golden.xlsx", template, "application/octet-stream")})
    a.get("master/after_upload", "/api/master/data")

    a.post("master/settings_save", "/api/engine/settings", {"objective_weights": {"fairness": 2}})
    cfg = a.c.get("/api/config").json()
    a.post("master/config_save", "/api/config", cfg)
    a.post("master/task", "/api/engine/tasks/enqueue", {"task_type": "nothing", "payload": {"month": OPEN_MONTH}})
    a.post("master/forget", "/api/master/forget", {"student_ids": names()[:1], "coach_names": []})
    a.post("master/status_draft", "/api/schedule/month-status", {"month": OPEN_MONTH, "status": "Draft"})
    sched = a.c.get(f"/api/schedule/latest/active?month={OPEN_MONTH}").json()["schedule_id"]
    a.post("master/status_one", f"/api/schedule/{sched}/status", {"status": "Finalized"}, "/api/schedule/{schedule_id}/status")
    a.post("master/build_locked", "/api/schedule/generate", {"year": 2027, "month": 2})
    a.call("master/clear_old", "DELETE", "/api/master/all")
    a.post("master/clear", "/api/master/clear-all", None)
    a.get("master/after_clear", "/api/master/data")


def open_academy(a: Api) -> None:
    """The academy as an Admin would have it: January built and published, February built, people on the waiting list."""
    from app.engine_v2 import waiting as W
    a.m.startup_event()
    a.post("setup/build_published", "/api/schedule/run", {"year": 2027, "month": 1, "engine": a.engine})
    a.board("setup/action_center_before", PUBLISHED)
    a.post("setup/publish", "/api/schedule/month-status", {"month": PUBLISHED, "status": "Finalized"})
    os.environ["MK_FAKE_NOW"] = NOW
    a.post("setup/build_open", "/api/schedule/run", {"year": 2027, "month": 2, "engine": a.engine})
    W.sqlite_clear()
    for n, s in enumerate([s for s in a.data["students"] if s["batch_type"] == "G"][:6]):
        W.sqlite_add_waiting({"entry_id": f"w{n}", "student_id": s["student_id"], "weekday": ["Tuesday", "Thursday"][n % 2], "start": "19:00",
                              "level": s["student_level"], "batch_type": "G", "requested_at": f"2027-01-0{n + 1}T09:00:00", "status": "waiting",
                              "change_set_id": None, "note": ""})


def api_case(engine: str, parts: List[Callable[[Api], None]]):
    def run(config: Dict[str, Any]) -> Dict[str, Any]:
        a = Api(config, engine)
        open_academy(a)
        for part in parts:
            part(a)
        a.out["_called"] = sorted(f"{m} {p}" for m, p in a.called)
        return a.out
    return run


def planning(a: Api) -> None:
    """The long calculations (queued on the server): what-if, hiring, months ahead, forecast, sandbox, comparing the engines."""
    co = sorted(c["coach_name"] for c in a.m.ACTIVE_DATA["coaches"])
    for label, lever in (("open_hours", {"type": "open_hours", "coach": co[1], "weekday": "Sunday", "window": "09:00-12:00", "daily_cap": 2}),
                         ("raise_cap", {"type": "raise_cap", "coach": co[0], "weekday": "Monday", "cap": 6}), ("level_apart", {"type": "level_apart"}),
                         ("add_coach", {"type": "add_coach", "levels": ["Level 4", "Level 5"]}), ("release_golden", {"type": "release_golden"})):
        a.task(f"planning/whatif/{label}", "/api/v2/planning/whatif", {"month": OPEN_MONTH, "lever": lever})
    a.task("planning/hiring", "/api/v2/planning/hiring", {"month": OPEN_MONTH, "max_coaches": 2})
    a.task("planning/horizon", "/api/v2/planning/horizon", {"month": OPEN_MONTH, "months": 2})
    a.task("planning/forecast", "/api/v2/planning/forecast", {"month": OPEN_MONTH, "months": 1})
    a.task("planning/sandbox", "/api/v2/planning/sandbox", {"month": OPEN_MONTH, "changes": [{"type": "coach_away", "coach": co[2]}, {"type": "raise_cap", "coach": co[0],
           "weekday": "Tuesday", "cap": 6}]})
    a.task("planning/shadow", "/api/engine/tasks/enqueue", {"task_type": "shadow_run", "payload": {"month": OPEN_MONTH, "trigger": "compare"}})
    runs = a.get("planning/shadow_list", f"/api/v2/shadow/{OPEN_MONTH}", "/api/v2/shadow/{month}").json().get("runs") or []
    a.get("planning/shadow_run", f"/api/v2/shadow/{OPEN_MONTH}/runs/{runs[0].get('run_id') or runs[0].get('id') if runs else 0}", "/api/v2/shadow/{month}/runs/{run_id}")
    a.get("planning/switchover", f"/api/v2/switchover?months={OPEN_MONTH}")


CASES: Dict[str, Callable[[Dict[str, Any]], Dict[str, Any]]] = {
    "build_v1": all_builds("v1", list(BUILDS)),
    "build_v2_main": all_builds("v2", ["main"]),
    "build_v2_other": all_builds("v2", ["morning", "mixed"]),
    "build_v2_more": all_builds("v2", ["groups", "weekdays"]),
    "api": api_case("v1", [lambda a: api_reads(a, "start"), api_plans]),
    "api_writes": api_case("v1", [api_writes]),
    "api_master": api_case("v1", [api_master_data]),
    "api_v2": api_case("v2", [lambda a: api_reads(a, "start"), planning]),
}
PLAIN_PYTHON = ("build_v1",)   # no solver: must match on every platform


# ─────────────────────────────────────────────────────────────────────────────
# Comparing, recording, the command line
# ─────────────────────────────────────────────────────────────────────────────

def digest(value: Any) -> str:
    return hashlib.sha256(json.dumps(value, sort_keys=True, ensure_ascii=False, default=str).encode("utf-8")).hexdigest()[:20]


def diff(a: Any, b: Any, path: str, out: List[str], limit: int = 400) -> None:
    if len(out) >= limit:
        return
    if type(a) is not type(b) and not (isinstance(a, (int, float)) and isinstance(b, (int, float)) and not isinstance(a, bool) and not isinstance(b, bool)):
        out.append(f"{path}: {str(a)[:160]} -> {str(b)[:160]}")
    elif isinstance(a, dict):
        for k in sorted(set(a) | set(b)):
            if k not in a:
                out.append(f"{path}.{k}: (missing) -> {str(b[k])[:160]}")
            elif k not in b:
                out.append(f"{path}.{k}: {str(a[k])[:160]} -> (missing)")
            else:
                diff(a[k], b[k], f"{path}.{k}", out, limit)
    elif isinstance(a, list):
        if len(a) != len(b):
            out.append(f"{path}: {len(a)} entries -> {len(b)}")
        for i, (x, y) in enumerate(zip(a, b)):
            diff(x, y, f"{path}[{i}]", out, limit)
    elif a != b:
        out.append(f"{path}: {str(a)[:160]} -> {str(b)[:160]}")


def here() -> Dict[str, str]:
    import importlib.metadata as md
    return {"system": platform.system(), "machine": platform.machine(), "ortools": md.version("ortools")}


def run_child(case: str, config: str) -> Tuple[str, str, Dict[str, Any], float]:
    """One case in its own process. Its answers come back through a file (they are a few MB)."""
    t0 = time.perf_counter()
    with tempfile.TemporaryDirectory(prefix="golden_out_") as d:
        path = os.path.join(d, "answers.json")
        env = {k: v for k, v in os.environ.items() if not k.startswith(("SCHEDULER_", "MK_", "CHESS_"))}
        p = subprocess.run([sys.executable, "-m", "bench.golden_snapshot", "--case", case, "--config", config, "--out", path], cwd=SCHEDULER_DIR,
                           env=env, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=1800)
        if p.returncode != 0 or not os.path.exists(path):
            raise RuntimeError(f"{case} ({config}) failed:\n{(p.stderr or p.stdout)[-3000:]}")
        with open(path, encoding="utf-8") as f:
            return case, config, json.load(f), time.perf_counter() - t0


def run_all(cases: List[str], configs: List[str], workers: int) -> Dict[str, Dict[str, Dict[str, Any]]]:
    jobs = [(c, k) for k in configs for c in cases]
    out: Dict[str, Dict[str, Dict[str, Any]]] = {k: {} for k in configs}
    with ThreadPoolExecutor(max_workers=workers) as pool:
        for case, config, answers, secs in pool.map(lambda j: run_child(*j), jobs):
            out[config][case] = answers
            print(f"  {config:8s} {case:16s} {len(answers):4d} answers  {secs:5.1f} s", flush=True)
    # A case the clock stopped (the other cases kept the computer busy) runs once more, alone
    for config, by_case in out.items():
        for case in [c for c, labels in by_case.items() if clocked_labels(labels)]:
            print(f"  {config:8s} {case:16s} the clock stopped the solver: running it again alone", flush=True)
            _, _, by_case[case], secs = run_child(case, config)
            print(f"  {config:8s} {case:16s} {len(by_case[case]):4d} answers  {secs:5.1f} s"
                  + ("  (stopped by the clock again)" if clocked_labels(by_case[case]) else ""), flush=True)
    return out


def pack(answers: Dict[str, Dict[str, Any]]) -> Dict[str, Any]:
    """The same answer is kept once (many answers repeat after a change that does not touch them)."""
    store: Dict[str, Any] = {}
    index: Dict[str, Dict[str, str]] = {}
    for case, labels in answers.items():
        index[case] = {}
        for label, value in labels.items():
            d = digest(value)
            store.setdefault(d, value)
            index[case][label] = d
    return {"index": index, "answers": store}


def _hold_the_real_day() -> None:
    """Two answers name the computer's real day instead of the pinned clock's (a break's applied_on, the day completed classes are
    counted to). They get the day of the recording, so the snapshot is the same on every later day. real_now() keeps its time of day
    but takes that date, so real_today() (which reads real_now()) and the done list's "at" stamps agree, as they did when recorded."""
    from app.engine import clock
    day = date.fromisoformat(os.environ["GOLDEN_DAY"])          # (main() gives it to every case)
    real_now = clock.real_now
    clock.real_now = lambda: datetime.combine(day, real_now().time())


def _no_time_budget() -> None:
    """The Action Center works its suggestions out for about a second and leaves the rest to a background thread ("pending"). Here
    every card is worked out inside the read, so a slow computer gives the same answers as a fast one."""
    from app.engine_v2 import class_suggestions
    class_suggestions.BUDGET_S = 1e9


def load_snapshot() -> Dict[str, Any]:
    with gzip.open(SNAPSHOT, "rt", encoding="utf-8") as f:
        return json.load(f)


CLOCK_STOP = '"deterministic": false'     # what a solver answer says when the wall clock, not its own limit, ended a pass


def clocked_labels(labels: Dict[str, Any]) -> List[str]:
    """The answers of one case that a busy computer decided (see build_case and cpsat.py)."""
    return [label for label, v in labels.items() if CLOCK_STOP in json.dumps(v, default=str)]


def compare(snapshot: Dict[str, Any], answers: Dict[str, Dict[str, Any]]) -> Dict[str, List[str]]:
    """{"case/label": [what differs]} (empty = identical)."""
    found: Dict[str, List[str]] = {}
    for case, labels in as_recorded(answers).items():
        before = snapshot["index"].get(case) or {}
        if clocked_labels(labels):
            found[f"{case}/(solver)"] = ["the solver was stopped by the clock, not by its own limit (a busy computer): this case's "
                                         "answers cannot be judged; run the check again when the computer is quieter"]
        for label in sorted(set(before) | set(labels)):
            if label not in before:
                found[f"{case}/{label}"] = ["this answer was not recorded"]
            elif label not in labels:
                found[f"{case}/{label}"] = ["this answer is missing now"]
            elif digest(labels[label]) != before[label]:
                lines: List[str] = []
                diff(snapshot["answers"][before[label]], json.loads(json.dumps(labels[label], default=str)), "", lines)
                found[f"{case}/{label}"] = lines or ["(only the order of keys or a number's type differs)"]
    return found


def uncalled(answers: Dict[str, Dict[str, Any]]) -> List[str]:
    """Endpoints of the engine that no case called (the snapshot must cover all of them)."""
    prepare_env(os.path.join(tempfile.mkdtemp(prefix="golden_"), "routes.db"), NOW)
    from app import main as m
    every = {(method.upper(), path) for path, ops in m.app.openapi()["paths"].items() for method in ops}
    called = {tuple(x.split(" ", 1)) for labels in answers.values() for x in labels.get("_called", [])}
    return sorted(f"{a} {b}" for a, b in every - called - NOT_COMPARED)


def main() -> None:
    ap = argparse.ArgumentParser(description="Compare every answer of the engine with the recorded ones.")
    ap.add_argument("--record", action="store_true")
    ap.add_argument("--reason", default="")
    ap.add_argument("--only", default="", help="cases, separated by commas")
    ap.add_argument("--config", default="both", choices=["both", *CONFIGS])
    ap.add_argument("--out", default=None, help="also write the full answers here")
    ap.add_argument("--show", type=int, default=40)
    ap.add_argument("--workers", type=int, default=max(1, min(4, (os.cpu_count() or 2) // 2)))
    ap.add_argument("--make-academies", action="store_true", help="write academies.json (done once; the snapshot depends on it)")
    ap.add_argument("--case", default=None, help=argparse.SUPPRESS)
    args = ap.parse_args()
    if args.make_academies:
        if os.path.exists(ACADEMIES):
            sys.exit("academies.json exists: the recorded answers belong to it. Delete it first if you really want new ones.")
        with open(ACADEMIES, "w", encoding="utf-8", newline="\n") as f:
            people = make_academies()
            f.write("{\n" + ",\n".join(
                f' "{name}": {{\n' + ",\n".join(f'  "{k}": [\n   ' + ",\n   ".join(json.dumps(x) for x in v) + "\n  ]" for k, v in a.items()) + "\n }"
                for name, a in people.items()) + "\n}\n")
        print(f"Wrote {ACADEMIES}")
        return
    if args.case:                                            # a child: one case, answers to --out
        with open(CONFIGS[args.config], encoding="utf-8") as f:
            config = json.load(f)
        if args.config == "before":
            config = seeded(config)
        answers = CASES[args.case](config)
        with open(args.out, "w", encoding="utf-8") as f:
            json.dump(answers, f, ensure_ascii=False, default=str)
        return

    cases = [c.strip() for c in args.only.split(",") if c.strip()] or list(CASES)
    unknown = [c for c in cases if c not in CASES]
    if unknown:
        sys.exit(f"No such case: {', '.join(unknown)}. Choose from {', '.join(CASES)}.")
    if args.record:
        if not args.reason.strip() or args.only:
            sys.exit('Recording needs --reason "…" (an approved change) and every case.')
        os.environ["GOLDEN_DAY"] = recorded_on = time.strftime("%Y-%m-%d")
        answers = run_all(cases, ["current"], args.workers)["current"]
        # A solver pass the clock ended (cpsat.py safety stop: a busy computer) gives an answer no quiet run repeats; never record
        # one (2026-12-23: two recordings made so failed the checks after them; builds say it since 2026-12-24, see build_case)
        clocked = [f"{c}/{label}" for c, labels in answers.items() for label in clocked_labels(labels)]
        if clocked:
            sys.exit("Not recorded: the solver was stopped by the clock, not by its own limit, in " + ", ".join(clocked[:10])
                     + ". Record again when the computer is not busy.")
        missing = uncalled(answers)
        if missing:
            print("Endpoints no case calls:", ", ".join(missing))
        body = {"recorded_on": recorded_on, "reason": args.reason.strip(), "where": here(), **pack(as_recorded(answers))}
        with open(SNAPSHOT, "wb") as raw, gzip.GzipFile(fileobj=raw, mode="wb", mtime=0, compresslevel=9) as f:
            f.write(json.dumps(body, sort_keys=True, ensure_ascii=False).encode("utf-8"))
        print(f"Recorded {sum(len(v) for v in answers.values())} answers ({len(body['answers'])} different) -> {SNAPSHOT} "
              f"({os.path.getsize(SNAPSHOT) // 1024} KB)")
        return

    snapshot = load_snapshot()
    os.environ["GOLDEN_DAY"] = snapshot["recorded_on"]
    same_place = snapshot["where"] == here()
    configs = list(CONFIGS) if args.config == "both" else [args.config]
    answers = run_all(cases, configs, args.workers)
    if args.out:
        with open(args.out, "w", encoding="utf-8") as f:
            json.dump(answers, f, ensure_ascii=False, default=str)
    failed = False
    for config in configs:
        found = compare(snapshot, answers[config])
        judged = {k: v for k, v in found.items() if same_place or k.split("/")[0] in PLAIN_PYTHON}
        total = sum(len(v) for v in answers[config].values())
        print(f"{config}: {total - len(found)} of {total} answers identical" + ("" if same_place else f" (recorded on {snapshot['where']}: only v1 is judged)"))
        for key, lines in list(judged.items())[:args.show]:
            print(f"  {key}")
            for ln in lines[:6]:
                print(f"     {ln}")
        failed = failed or bool(judged)
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()

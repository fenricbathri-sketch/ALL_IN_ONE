"""
The golden snapshot (bench/golden_snapshot.py): every class, plan, export and other answer of the engine for the Clevermate
standard configuration is exactly the recorded one. Each case runs in its own process on a throw-away SQLite database.
  * where the snapshot was recorded (same system and solver version): every case, about 50 seconds
  * anywhere else: the engine v1 builds, which use no solver (the KPI gate judges v2 there)
A difference here means an academy on the standard would get another schedule. Record again only for a change the owner
approved: python -m bench.golden_snapshot --record --reason "…". Made-up academies only.
"""
import json
import os
import subprocess
import sys

import pytest

from bench import golden_snapshot as golden
from bench._common import SCHEDULER_DIR

on_postgres = pytest.mark.skipif(bool(os.environ.get("SCHEDULER_TEST_PG_URL")), reason="runs on its own SQLite databases")
PLAIN = ["--only", ",".join(golden.PLAIN_PYTHON)]


def check(*args: str) -> None:
    p = subprocess.run([sys.executable, "-m", "bench.golden_snapshot", *args], cwd=SCHEDULER_DIR, capture_output=True, text=True,
                       encoding="utf-8", errors="replace", env={**os.environ, "PYTHONIOENCODING": "utf-8"}, timeout=1800)
    assert p.returncode == 0, f"the engine's answers changed:\n{p.stdout[-6000:]}\n{p.stderr[-2000:]}"


def test_a_difference_is_found():
    old = {"case": {"a": {"status": 200, "body": ["x", 1]}, "gone": 1}}
    snap = golden.pack(old)
    assert golden.compare(snap, old) == {}
    found = golden.compare(snap, {"case": {"a": {"status": 200, "body": ["x", 2]}, "new": 1}})
    assert found == {"case/a": [".body[1]: 1 -> 2"], "case/gone": ["this answer is missing now"], "case/new": ["this answer was not recorded"]}


def test_the_configuration_from_before_is_untouched():
    with open(golden.CONFIGS["before"], encoding="utf-8") as f:
        assert golden.digest(json.load(f)) == "be74f3ea028072621ea8", \
            "config_before.json is the configuration of 2026-12-16: the engine must keep accepting it, so it never changes"


@on_postgres
def test_every_answer_is_the_recorded_one():
    check("--config", "current", *([] if golden.load_snapshot()["where"] == golden.here() else PLAIN))


@on_postgres
def test_the_configuration_from_before_still_gives_the_same_month():
    check("--config", "before", *PLAIN)

"""
Group H, H9 upgrade 11: the KPI regression gate (07 §6 item 11). CI runs this file with the rest of the suite, so a change that
makes the schedules worse than the last accepted benchmark (bench/kpi_baseline.json) fails the build, naming the numbers.
  * the gate itself: a drop is caught (v1 exactly; v2 beyond a 1 % / 1-student margin), a rule broken or a coach over a limit
    always fails. CI requires a deterministic result. Local safety stops are inconclusive.
  * the three scenarios against the accepted benchmark (≈ 1.5 min in all)
To accept better numbers: python -m bench.kpi_gate --update --reason "…" (and commit the file with the change that earned them).
Made-up academies only.
"""
import json
import os
from pathlib import Path
import subprocess
import sys

import pytest

from bench.kpi_gate import SCENARIOS, compare, load_baseline, run


def test_the_gate_catches_a_drop():
    base = {"classes_placed": 900, "classes_needed": 1000, "students_fully_placed": 60, "students_with_0": 8,
            "one_student_group_squad_classes": 100, "classes_under_minimum": 300, "hard_rule_findings": 0,
            "coach_days_over_in_a_row": 0, "coach_weeks_over_week_max": 0}
    ok = dict(base, deterministic=True)
    assert compare("v1", ok, base) == ("pass", [])
    assert compare("v1", dict(ok, classes_placed=901), base)[0] == "pass", "better is fine"
    verdict, why = compare("v1", dict(ok, classes_placed=899), base)
    assert verdict == "fail" and why == ["classes_placed: 900 -> 899"], "v1 is exact"
    assert compare("v2", dict(ok, classes_placed=891), base)[0] == "pass", "v2: within 1 % of the classes needed"
    assert compare("v2", dict(ok, classes_placed=889), base)[0] == "fail"
    assert compare("v2", dict(ok, students_with_0=10), base)[0] == "fail", "two more students with no class"
    assert compare("v2", dict(ok, hard_rule_findings=1, classes_placed=999), base) == ("fail", ["hard_rule_findings: 1 (must be 0)"])
    assert compare("v2_coach_limits", dict(ok, coach_days_over_in_a_row=1), base)[0] == "fail"
    assert compare("v2", dict(ok, classes_placed=100, deterministic=False), base)[0] == "cant_judge"


def test_the_baseline_covers_every_scenario():
    base = load_baseline()
    assert set(base["numbers"]) == set(SCENARIOS) and base["reason"] and base["accepted_on"]
    for name, nums in base["numbers"].items():
        assert all(nums[k] == 0 for k in ("hard_rule_findings", "coach_days_over_in_a_row", "coach_weeks_over_week_max")), name


def _native_reference(directory, name, tmp_path):
    """Run the accepted engine in a separate interpreter with the candidate's
    Python, OR-Tools, seed and worker count, using only a fresh SQLite file.
    """
    root = Path(directory).resolve(strict=True)
    accepted = json.loads((root / "bench/kpi_baseline.json").read_text(encoding="utf-8"))
    assert accepted == load_baseline(), "Pin the reference revision to the accepted benchmark"
    out = tmp_path / "reference.json"
    env = dict(os.environ, CHESS_DB_PATH=str(tmp_path / "reference.db"), MK_BACKGROUND_PLANS="0")
    for key in ("SCHEDULER_DB_URL", "SCHEDULER_TEST_PG_URL", "PYTHONPATH"):
        env.pop(key, None)
    subprocess.run([sys.executable, "-c", """
import json, os, sys
from pathlib import Path
from app.storage.database import init_db
init_db(os.environ["CHESS_DB_PATH"])
import app.main
from bench.kpi_gate import run
Path(sys.argv[2]).write_text(json.dumps(run(sys.argv[1])), encoding="utf-8")
""", name, str(out)], cwd=root, env=env, check=True, timeout=600)
    result = json.loads(out.read_text(encoding="utf-8"))
    assert result["deterministic"], f"{name}: reference hit the wall-clock safety limit"
    return result


@pytest.mark.parametrize("name", sorted(SCENARIOS))
def test_no_drop_below_the_accepted_benchmark(name, fresh_db, monkeypatch, tmp_path):
    monkeypatch.setenv("MK_FAKE_NOW", "2030-02-25T09:00")       # as `python -m bench.kpi_gate`
    now = run(name)
    base = load_baseline()["numbers"][name]
    source = "bench/kpi_baseline.json"
    reference = os.environ.get("KPI_REFERENCE_DIR")
    if reference and SCENARIOS[name]["engine"] == "v2":
        # The Windows job still enforces the recorded absolute targets.
        # Linux must also match the accepted engine on its native solver.
        base = _native_reference(reference, name, tmp_path)
        source = "accepted engine on this runner"
    print(f"{name}: {source}={base}, candidate={now}")
    assert now["classes_needed"] == base["classes_needed"], "benchmark demand changed"
    verdict, why = compare(name, now, base)
    if verdict == "cant_judge" and not os.environ.get("KPI_REQUIRE_DETERMINISTIC"):
        pytest.skip(f"{name}: {why[0]}")
    assert verdict == "pass", f"{name} vs {source}: {'; '.join(why)}"


from tests.test_absolute_v3_rules import fresh_db  # noqa: E402,F401

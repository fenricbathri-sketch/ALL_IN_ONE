"""Every template of the setup wizard (web/shared/academyTemplates) builds a whole month with both engines; made-up people only."""
import json
from collections import Counter
from pathlib import Path

import pytest

from app.clevermate_config import build_clevermate_config
from bench import golden_snapshot as golden
from tests import made_up_academy as academy
from tests.test_clevermate_profile import DAYS, cm, coach  # noqa: F401
from tests.test_levels_and_types import build
from tests.test_parallel_classes import at_once
from app.engine.rule_engine import parse_time_to_minutes

FOLDER = Path(__file__).resolve().parents[2] / "web" / "shared" / "academyTemplates"
TEMPLATES = sorted(p.stem for p in FOLDER.glob("*.json"))


def document(name):
    """The engine's configuration after the setup: the template's settings, and the standard's engine rules where it has none."""
    with open(golden.CONFIGS["current"], encoding="utf-8") as f:
        now = json.load(f)
    template = json.loads((FOLDER / f"{name}.json").read_text(encoding="utf-8"))
    return {**now, **template, "engine_rules": {**now["engine_rules"], **template["engine_rules"]}}


def test_there_are_six_templates():
    assert len(TEMPLATES) == 6


@pytest.mark.parametrize("engine", ["v1", "v2"])
@pytest.mark.parametrize("name", TEMPLATES)
def test_a_template_builds_a_month(name, engine, cm):  # noqa: F811
    doc = document(name)
    open_hours = {DAYS[h["weekday"]]: [f'{h["opens"]}-{h["closes"]}'] for h in doc["hours"] if h["is_open"]}
    levels = [x["number"] for x in doc["levels"]]
    quota = doc["scheduling"]["monthly_quota"]
    sizes = {b["code"]: b for b in doc["batch_types"]}
    staff = [coach(f"TRAINER{n}", {f"Level {x}": 1 for x in levels}, general=open_hours, caps=(6,) * 7, monthly_max=200) for n in range(4)]
    people = [(level, code) for code, b in sizes.items() for level in levels[:4] for _ in range(b["min_size"])]
    people = [academy.pupil(n, level, code, list(open_hours), availability=open_hours, required_classes=quota) for n, (level, code) in enumerate(people, 1)]
    res = build(cm(build_clevermate_config(doc, staff)), people, engine, staff=staff)
    assert res.accountability_passed
    got = Counter(sid for c in res.scheduled_classes for sid in c.student_ids)
    assert got == {p["student_id"]: quota for p in people}
    codes = {b["engine_code"]: b for b in doc["batch_types"]}
    regular = [c for c in res.scheduled_classes if c.batch_type in codes and not c.tournament]      # (a tournament has its own size)
    assert regular and all(len(c.student_ids) <= codes[c.batch_type]["max_size"] for c in regular)
    # Part 9: the rules of the template hold in the month it builds (both engines)
    most_a_day = doc["scheduling"].get("max_classes_per_student_per_day") or 1
    a_day = Counter((sid, c.date) for c in regular for sid in c.student_ids)
    assert max(a_day.values()) <= most_a_day, "a student over the classes a day"
    hours = {DAYS[h["weekday"]]: (parse_time_to_minutes(h["opens"]), parse_time_to_minutes(h["closes"])) for h in doc["hours"] if h["is_open"]}
    outside = [(c.day, c.time_slot) for c in regular if c.day not in hours
               or not hours[c.day][0] <= parse_time_to_minutes(c.time_slot.split("–")[0].split("-")[0].strip()) < hours[c.day][1]]
    assert not outside, f"classes outside the opening hours: {outside[:5]}"
    rules = doc["coach_rules"]
    at_one_time = 1 if rules["one_class_at_a_time"] else rules["max_parallel_classes"]
    assert max(len(v) for v in at_once(regular).values()) <= at_one_time, "a coach over the classes at one time"
    played = [c for c in res.scheduled_classes if c.tournament]
    assert all(c.day == "Sunday" for c in played), "a tournament on another day than Sunday"
    if not (doc["tournaments"]["enabled"] and doc["tournaments"]["sunday_enabled"]):
        assert not played, "a tournament while the template has none"

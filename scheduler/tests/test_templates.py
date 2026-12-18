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

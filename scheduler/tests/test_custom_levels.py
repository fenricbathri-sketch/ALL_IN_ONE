"""
Customizable levels (docs/LEVELS_CUSTOMIZABLE_PLAN_2026-12-22.md, checklist point 4): a level removed in Settings is left out by the
engine and its neighbours never become neighbours; a coach rule that still names a level the academy deleted breaks nothing; the
demand forecast gives a removed level no share of the expected new students. The golden snapshot proves nothing changed while all of
Clevermate's levels are in use. Made-up academies only.
"""
from datetime import date

import pytest

from app.clevermate_config import build_clevermate_config
from app.config import level_compatibility
from tests.made_up_academy import coaches, document, pupils
from tests.test_clevermate_profile import cm  # noqa: F401  (an own database, and the old configuration back afterwards)
from tests.test_levels_and_types import build

TODAY = date(2030, 2, 25)          # the last full month is January 2030
MONTH = "2030-03"


def test_a_removed_middle_level_is_left_out_and_its_neighbours_stay_apart():
    # the made-up academy climbs 1, 2, 12, 3, …: Level 2 removed keeps its place, so Levels 1 and 12 never become neighbours
    cfg = build_clevermate_config(document(levels={2: {"active": False}}, level_mixing="mixed"), [])
    assert "Level 2" not in cfg.student_levels
    assert cfg.student_levels[:3] == ["Level 1", "Level 12", "Level 3"]
    assert level_compatibility("Level 1", "Level 12", cfg) == "incompatible"
    assert level_compatibility("Level 12", "Level 3", cfg) == "adjacent"


@pytest.mark.parametrize("engine", ["v1", "v2"])
def test_a_month_without_the_removed_level_and_a_coach_naming_a_deleted_one(cm, engine):  # noqa: F811
    people = [p for p in pupils() if p["student_level"] != "Level 2"]
    staff = coaches()
    staff[0]["levels_handled"].append("Level 13")                 # deleted in Settings: in no list of the academy any more
    staff[0]["qualified_levels_priority"]["Level 13"] = 1
    cfg = cm(build_clevermate_config(document(levels={2: {"active": False}}, level_mixing="mixed"), staff))
    res = build(cfg, people, engine, staff=staff)
    level_of = {p["student_id"]: p["student_level"] for p in people}
    regular = [c for c in res.scheduled_classes if not c.tournament]
    assert regular, "the month is built"
    assert not [c for c in regular if c.student_level in ("Level 2", "Level 13")]
    for c in regular:
        assert not {"Level 1", "Level 12"} <= {level_of[s] for s in c.student_ids}, c


def _joins(levels, months=12, first="2029-01"):
    """Two made-up joiners a month, one per level in `levels` in turn."""
    from app.engine_v2.forecast import shift_month
    out = []
    for i in range(months):
        m = shift_month(first, i)
        for k in range(2):
            out.append({"student_id": f"CL{m.replace('-', '')}{k}", "level": levels[(i * 2 + k) % len(levels)], "batch_type": "I",
                        "joined": date.fromisoformat(f"{m}-{k + 1:02d}"), "left": None})
    return out


def test_the_forecast_gives_a_removed_level_no_share():
    from app.engine_v2.forecast import expected_new_students, forecast
    hist = _joins(["Level 1", "Level 2"])
    both = forecast(MONTH, hist, today=TODAY)
    assert [r["level"] for r in both["per_month"][0]["by_level"]] == ["Level 1", "Level 2"]
    only = forecast(MONTH, hist, today=TODAY, levels_in_use={1})
    for row in only["per_month"]:
        assert [r["level"] for r in row["by_level"]] == ["Level 1"]
        assert row["by_level"][0]["joins"] == pytest.approx(row["joins"]), "the expected joins all go to the levels in use"
    assert all(set(m) == {"Level 1"} for m in expected_new_students(only))
    assert forecast(MONTH, hist, today=TODAY, levels_in_use=None)["per_month"] == both["per_month"], "None = every level, as before"

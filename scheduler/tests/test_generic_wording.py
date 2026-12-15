"""
Owner 2026-12-15: what the engine says must be general. No level, coach or screen names of the reference academy and no
product name, because this engine is synced into another project. The rule itself comes from the academy's settings:
Levels 1 and 2 never share a class with any other level (not even with each other).
"""
import re

import pytest

from app.clevermate_config import build_clevermate_config
from app.config import are_levels_compatible, level_compatibility
from app.engine.reason_text import CATEGORY_TEXT, REJECTION_TEXT
from app.engine.rule_engine import check_regular_level_compatibility
from app.outputs.attention_issues import CATEGORY_GUIDANCE

from tests.test_clevermate_profile import academy

# Names that belong to the reference academy, its old screens, or a product
FORBIDDEN = re.compile(
    r"Basic ?\d|Beginner|Intermediate|Advanced|\b(HOPE|BRYN|ABBY|MABEL|PAXTON|GRIER|VINCE)\b|Clevermate|MKCA|Mighty"
    r"|Master Data Hub|Daily Planner|Monthly Engine|Unresolved Attention|October|9:00 PM",
    re.IGNORECASE,
)


def _texts():
    for k, v in REJECTION_TEXT.items():
        yield f"REJECTION_TEXT[{k}]", v
    for k, v in CATEGORY_TEXT.items():
        yield f"CATEGORY_TEXT[{k}]", v
    for k, (impact, action) in CATEGORY_GUIDANCE.items():
        yield f"CATEGORY_GUIDANCE[{k}].impact", impact
        yield f"CATEGORY_GUIDANCE[{k}].action", action


@pytest.mark.parametrize("where,text", list(_texts()))
def test_engine_texts_name_no_reference_academy_or_product(where, text):
    assert not FORBIDDEN.search(text), f"{where}: {text!r}"


def test_the_single_class_reason_for_a_kept_apart_level_is_general():
    assert REJECTION_TEXT["basic1_isolation"] == "This level never shares a class with another level"


@pytest.fixture
def cfg():
    return build_clevermate_config(academy(scheduling={"monthly_quota": 12, "quota_mode": "fixed",
                                                       "level_mixing": "mixed", "pattern_source": "latest_published"}), [])


def test_levels_1_and_2_mix_with_nobody_even_in_mixed_mode(cfg):
    assert cfg.isolated_levels == ["Level 1", "Level 2"]
    assert level_compatibility("Level 1", "Level 2", cfg) == "incompatible"
    assert level_compatibility("Level 2", "Level 3", cfg) == "incompatible"
    assert level_compatibility("Level 1", "Level 1", cfg) == "exact"
    assert not are_levels_compatible(["Level 1", "Level 2"], allow_adjacent=True, config=cfg)
    assert level_compatibility("Level 3", "Level 4", cfg) == "adjacent"  # the other levels may still mix one step apart


def test_the_hard_level_message_names_only_the_academy_level(cfg):
    ok, msg, severity = check_regular_level_compatibility(["Level 1", "Level 2"], cfg)
    assert not ok and severity == "hard"
    assert "Level 1" in msg and not FORBIDDEN.search(msg)

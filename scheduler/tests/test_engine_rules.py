"""
The engine rules (build step 4c, docs/features/14_dynamic_academy_config.md §2.8): the standard is what the code did before, a
changed rule reaches the engine, and an academy from before there were rules keeps its old stores.
"""
import copy
import json
import os

import pytest

from app.academy_defaults import ENGINE_RULES
from app.clevermate_config import build_clevermate_config, refresh_engine_settings
from app.engine.objective import DEFAULT_WEIGHTS, get_weights
from app.engine.suggestion_engine import ENGINE_SETTINGS
from app.engine_rules import policy_fields, rules_of, score_weights
from app.engine_v2 import golden as G
from app.engine_v2.api import load_policy
from app.engine_v2.prefs.models import EnginePolicy
from app.engine_v2.solver.model import costs_from_policy
from app.storage.database import set_metadata_json_db, using_postgres
from tests import made_up_academy as academy
from tests.test_absolute_v3_rules import fresh_db  # noqa: F401
from tests.test_dynamic_config import TEMPLATE, fingerprint  # noqa: F401


@pytest.mark.skipif(not os.path.exists(TEMPLATE), reason="the engine alone, without web/")
def test_the_standard_is_the_template():
    with open(TEMPLATE, encoding="utf-8") as f:
        assert json.load(f)["engine_rules"] == ENGINE_RULES


def test_the_standard_changes_nothing():
    """The rules at their standard give the policy, costs and weights the engine has without any rules."""
    plain, ruled = EnginePolicy(), EnginePolicy(**policy_fields(rules_of({"engine_rules": dict(ENGINE_RULES)})))
    assert ruled == plain and ruled.costs == {}
    assert costs_from_policy(plain) == {k[5:]: v for k, v in ENGINE_RULES.items() if k.startswith("cost_")}
    assert score_weights(ENGINE_RULES) == DEFAULT_WEIGHTS
    known = set(EnginePolicy.model_fields) | {"premium_" + k for k in plain.premiums}
    assert [k for k in ENGINE_RULES if k not in known and not k.startswith(("cost_", "score_"))] == [], "a rule nothing reads"
    for k, v in ENGINE_RULES.items():
        if k in EnginePolicy.model_fields:
            assert getattr(plain, k) == v, k


def test_changed_rules_reach_the_engine():
    rules = rules_of({"engine_rules": {"cost_join": -75, "premium_flexible_normal": 70, "order_cost_other": 55, "limit_joint_students": 5, "gone": 1, "months_ahead": None}})
    policy = EnginePolicy(**policy_fields(rules))
    assert costs_from_policy(policy) == {**costs_from_policy(EnginePolicy()), "join": -75}
    assert G.base_premium("flexible", policy) == 70 and policy.limit_joint_students == 5 and policy.months_ahead == 3
    parts = G.time_parts("flexible", [], 0, 17 * 60, "Monday", policy, {}, {}, G.flexible_order(policy), [])
    assert parts == {"time_choice": 55}
    shown = policy.model_dump()
    assert "costs" not in shown and not [k for k in shown if k.startswith(("limit_", "order_cost"))], "the policy page does not know them"


def document(**rules):
    doc = {k: v for k, v in academy.document().items() if k != "engine_rules"}      # (none: a document from before there were rules)
    return {**doc, "engine_rules": rules} if rules else doc


def test_the_scoring_weights_follow_the_academy():
    before = copy.deepcopy(ENGINE_SETTINGS)         # (the refresh writes class sizes and tournament settings too)
    try:
        refresh_engine_settings(build_clevermate_config(document(score_same_coach=99), academy.coaches()))
        assert get_weights(ENGINE_SETTINGS) == {**DEFAULT_WEIGHTS, "same_coach": 99.0}
        ENGINE_SETTINGS["objective_weights"]["same_coach"] = 7.0
        refresh_engine_settings(build_clevermate_config(document(), academy.coaches()))
        assert get_weights(ENGINE_SETTINGS)["same_coach"] == 7.0, "no rules yet: the engine's own saved settings stay"
    finally:
        ENGINE_SETTINGS.clear()
        ENGINE_SETTINGS.update(before)


@pytest.mark.skipif(using_postgres(), reason="Postgres: the stores are written by the web (web/scripts/db/engineRules.test.ts)")
def test_the_policy_comes_from_the_rules_and_before_them_from_the_old_store(fresh_db):  # noqa: F811
    set_metadata_json_db("engine_policy", {"engine_version": "shadow", "churn_moves_per_month": 9})
    set_metadata_json_db("clevermate_config", document())
    assert (load_policy().engine_version, load_policy().churn_moves_per_month) == ("shadow", 9)
    set_metadata_json_db("clevermate_config", document(churn_moves_per_month=5))
    assert (load_policy().engine_version, load_policy().churn_moves_per_month) == ("shadow", 5)


def test_only_the_switch_for_closed_days_is_part_of_a_built_month(fingerprint):  # noqa: F811
    """Weights and golden hour never made a built month "out of date"; the switch changes how many classes there are."""
    of = lambda doc: fingerprint(build_clevermate_config(doc, academy.coaches()))
    standard = of(document())
    assert of(document(churn_moves_per_month=5, cost_join=-75, golden_enabled=False)) == standard
    doc = document()
    doc["scheduling"]["move_classes_of_closed_days"] = False
    assert of(doc) != standard

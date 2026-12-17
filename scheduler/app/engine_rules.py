"""
The academy's engine rules (docs/features/14_dynamic_academy_config.md §2.8): golden hour, moves, costs, weights and limits.

They are a topic of the academy's configuration: {key: value}. A rule the configuration does not have has its standard value
(academy_defaults.ENGINE_RULES). The engine reads them in two places: load_policy() gives them as the EnginePolicy of engine
v2, and the suggestions' scoring weights (score_…) go into the engine settings (clevermate_config.refresh_engine_settings).
They are not part of a build's fingerprint, as before: a changed rule does not turn built months "out of date".
"""
from typing import Any, Dict, Optional

from app.academy_defaults import ENGINE_RULES


def rules_of(cm: Optional[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    """Every rule of this configuration document, or None for one from before there were rules (the old stores count then)."""
    saved = (cm or {}).get("engine_rules")
    if not isinstance(saved, dict) or not saved:
        return None
    return {**ENGINE_RULES, **{k: v for k, v in saved.items() if k in ENGINE_RULES and v is not None}}


def _part(rules: Dict[str, Any], prefix: str) -> Dict[str, Any]:
    return {k[len(prefix):]: v for k, v in rules.items() if k.startswith(prefix)}


def score_weights(rules: Dict[str, Any]) -> Dict[str, float]:
    """The weights of app.engine.objective."""
    return {k: float(v) for k, v in _part(rules, "score_").items()}


def policy_fields(rules: Dict[str, Any]) -> Dict[str, Any]:
    """The rules as EnginePolicy has them. Costs: only those that are not standard (engine_v2.solver.model has the standard)."""
    out = {k: v for k, v in rules.items() if not k.startswith(("cost_", "score_", "premium_"))}
    out["premiums"] = _part(rules, "premium_")
    out["costs"] = {k: int(v) for k, v in _part(rules, "cost_").items() if v != ENGINE_RULES["cost_" + k]}
    return out

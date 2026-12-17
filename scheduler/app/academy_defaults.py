"""
The Clevermate standard, as far as the engine uses it: what a setting means when the academy's configuration does not have it.

The only file of the engine with such values. They are the ones of the template web/shared/academyTemplates/
clevermate_standard.json; the engine is deployed on its own and cannot read that file, so tests/test_dynamic_config.py compares
the two. Every setting is explained in docs/features/14_dynamic_academy_config.md. Levels have no standard: an academy without
levels has none.
"""
import copy
from typing import Any, Dict, List

# A batch type's own rules: the same for every type of the standard (None = the academy's value)
BATCH_TYPE_RULES: Dict[str, Any] = {
    "monthly_quota": None, "class_minutes": None, "level_mixing": None, "can_run_parallel": False,
    "distribution_weight": 1, "fill_order": "fill_existing_first", "under_size_policy": "flag",
}

STANDARD: Dict[str, Any] = {
    "class_minutes": 60,
    "slot_step_minutes": 60,
    "batch_types": [
        {"code": "I", "name": "Individual", "engine_code": "I", "min_size": 1, "max_size": 1, **BATCH_TYPE_RULES},
        {"code": "S", "name": "Squad", "engine_code": "L", "min_size": 4, "max_size": 4, **BATCH_TYPE_RULES},
        {"code": "G", "name": "Group", "engine_code": "G", "min_size": 7, "max_size": 8, **BATCH_TYPE_RULES},
    ],
    "hours": [{"weekday": d, "is_open": True, "opens": "17:00", "closes": "21:00"} for d in range(6)]
    + [{"weekday": 6, "is_open": True, "opens": "09:00", "closes": "15:00"}],
    "morning": {"enabled": False, "days": [0, 1, 2, 3, 4, 5], "opens": "06:00", "closes": "08:00"},
    "coach_rules": {"one_class_at_a_time": True, "max_parallel_classes": 2, "max_students_at_once": None, "parallel_same_level_only": True},
    "tournaments": {
        "enabled": True, "sunday_enabled": True, "mode": "automatic", "sunday_slots": ["09:00", "10:00", "11:00"],
        "min_size": 2, "max_size": 20, "batch_types": ["I", "S", "G"], "per_student_per_month": None,
        "coordinator_min_per_sunday": 2, "coordinator_max_per_sunday": 3,
    },
    "scheduling": {
        "monthly_quota": 12, "quota_mode": "fixed", "level_mixing": "straight", "max_classes_per_student_per_day": 1,
        "regular_classes_on_sunday": None,
    },
    "timetable": {"style": "build", "new_students_policy": "engine_places"},
}


def with_standard(cm: Dict[str, Any]) -> Dict[str, Any]:
    """
    The academy's configuration with every setting it does not have (or has empty where it can't be empty) at its standard
    value. A list is never made longer: a level, batch type or weekday that is not there stays away.
    """
    def fill(have: Any, standard: Dict[str, Any]) -> Dict[str, Any]:
        return {**standard, **{k: v for k, v in (have or {}).items() if v is not None or standard.get(k) is None}}

    out = dict(cm)
    for topic, standard in STANDARD.items():
        if isinstance(standard, dict):
            out[topic] = fill(cm.get(topic), standard)
        elif not isinstance(standard, list) and cm.get(topic) is None:
            out[topic] = standard
    out["batch_types"] = [fill(b, BATCH_TYPE_RULES) for b in cm.get("batch_types") or []]
    return copy.deepcopy(out)


# ─────────────────────────────────────────────────────────────────────────────
# Settings the engine's configuration (app.config.SystemConfig) got after months had been built
# ─────────────────────────────────────────────────────────────────────────────

# Where the setting is in SystemConfig ("*" = every entry) → the value with which the engine does what it did without it
ADDED_SETTINGS: Dict[str, Any] = {
    "coach_rules": STANDARD["coach_rules"],
    "coach_parallel": {},
    "timetable": STANDARD["timetable"],
    "max_classes_per_student_per_day": STANDARD["scheduling"]["max_classes_per_student_per_day"],
    "regular_classes_on_sunday": STANDARD["scheduling"]["regular_classes_on_sunday"],
    **{f"batch_types.*.{k}": v for k, v in BATCH_TYPE_RULES.items()},
    "hidden_batch_types": {},
    "open_ranges": {},
    # the start times too: as themselves and as the parameters of their rule
    **{f"{place}weekday_slot_table.*.*.{k}": [] for place in ("", "rules_registry.*.params.") for k in ("batch_types", "levels")},
    # the tournament rules are in the configuration twice: as themselves and as the parameters of their rule
    **{f"{place}.{k}": STANDARD["tournaments"][k]
       for place in ("tournament_rules", "rules_registry.*.params") for k in ("enabled", "sunday_enabled", "per_student_per_month")},
}


def original_form(config: Any) -> Any:
    """
    The engine's configuration without every added setting that still has its standard value, so it looks as it did before
    the setting existed. A changed setting stays in. Used where two versions of the engine are compared:
      * the fingerprint of a build: an update of the engine alone must not turn built months "out of date"
      * the golden snapshot (bench/golden_snapshot.py), recorded before the settings existed
    """
    out = copy.deepcopy(config)
    for path, standard in ADDED_SETTINGS.items():
        _take_out(out, path.split("."), standard)
    return out


def _take_out(node: Any, path: List[str], standard: Any) -> None:
    key, rest = path[0], path[1:]
    if key == "*":
        for child in node.values() if isinstance(node, dict) else node if isinstance(node, list) else ():
            _take_out(child, rest, standard)
    elif not isinstance(node, dict) or key not in node:
        return
    elif rest:
        _take_out(node[key], rest, standard)
    elif isinstance(standard, dict) and isinstance(node[key], dict):        # a whole new topic: setting by setting
        node[key] = {k: v for k, v in node[key].items() if k not in standard or v != standard[k]}
        if not node[key]:
            del node[key]
    elif node[key] == standard:
        del node[key]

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
    # the most classes ONE second coach may give a student in a month; None = no limit (coach_load.cover_limit, owner 2026-12-20)
    "cover_max_classes": None,
}

STANDARD: Dict[str, Any] = {
    "class_minutes": 60,
    "slot_step_minutes": 60,
    "batch_types": [
        {"code": "I", "name": "Individual", "engine_code": "I", "min_size": 1, "max_size": 1, **BATCH_TYPE_RULES},
        {"code": "S", "name": "Squad", "engine_code": "L", "min_size": 4, "max_size": 4, **BATCH_TYPE_RULES, "cover_max_classes": 2},
        {"code": "G", "name": "Group", "engine_code": "G", "min_size": 7, "max_size": 8, **BATCH_TYPE_RULES, "cover_max_classes": 3},
    ],
    "hours": [{"weekday": d, "is_open": True, "opens": "17:00", "closes": "21:00"} for d in range(6)]
    + [{"weekday": 6, "is_open": True, "opens": "09:00", "closes": "15:00"}],
    "morning": {"enabled": False, "days": [0, 1, 2, 3, 4, 5], "opens": "06:00", "closes": "08:00"},
    "coach_rules": {"one_class_at_a_time": True, "max_parallel_classes": 2, "max_students_at_once": None, "parallel_same_level_only": True},
    "tournaments": {
        "enabled": True, "sunday_enabled": True, "mode": "automatic", "sunday_slots": ["09:00", "10:00", "11:00"],
        "min_size": 2, "max_size": None, "batch_types": ["I", "S", "G"], "per_student_per_month": None,
        "coordinator_min_per_sunday": 2, "coordinator_max_per_sunday": 3,
    },
    "scheduling": {
        "monthly_quota": 12, "quota_mode": "fixed", "level_mixing": "straight", "max_classes_per_student_per_day": 1,
        "regular_classes_on_sunday": None, "move_classes_of_closed_days": True,
    },
    "timetable": {"style": "build", "new_students_policy": "engine_places"},
}


# The engine rules of the standard (docs/features/14 §2.8). Their names, meanings and limits are in the database (academy_engine_rules).
ENGINE_RULES: Dict[str, Any] = {
    # golden_hour
    "golden_enabled": True,
    "golden_slots": {"Monday": ["19:00"], "Tuesday": ["19:00"], "Wednesday": ["19:00"], "Thursday": ["19:00"], "Friday": ["19:00"], "Saturday": ["19:00"]},
    "flexible_order": ["18:00", "20:00", "19:00"], "flexible_order_auto": False, "order_cost_2nd": 10, "order_cost_3rd": 25,
    "order_cost_other": 40, "protection_strength": "normal", "premium_strict": 0, "premium_prefers_golden": 30,
    "premium_flexible_strong": 200, "premium_flexible_normal": 100, "pressure_quiet_days": 60, "pressure_quiet_factor": 0.5,
    "pressure_waiting_factor": 1.5, "held_seats_per_golden_group_batch": 1, "release_days_before": 7,
    "release_if_batch_below": 4, "release_mode_weekdays": [], "release_mode_months": [],
    # moves
    "churn_moves_per_month": 3, "churn_months_per_student": 3, "break_hold_days": 0, "makeup_policy": "within_month",
    # months
    "fair_across_months": False, "fair_months_back": 2, "owed_classes_cap": 8, "months_ahead": 3,
    # plan_costs
    "cost_rank_1st": 0, "cost_rank_2nd": 10, "cost_rank_3rd": 25, "cost_rank_other": 40, "cost_join": -60,
    "cost_new_class": 60, "cost_one_student_class": 40, "cost_group_under_min": 20, "cost_one_level_apart": 120,
    "cost_not_wished_coach": 15, "cost_coach_rank_step": 3, "cost_coach_preferred_miss": 8, "cost_above_monthly_target": 2,
    "cost_pref_miss": 6, "cost_preferred_day_miss": 5, "cost_two_days_in_a_row": 4, "cost_extra_weekly_slot": 12,
    "cost_routine_continuity": -15, "cost_no_backup": 0, "cost_golden_share": 0, "cost_weekend_share": 0, "cost_idle_hour": 0,
    # suggestions
    "score_classes_covered": 1000, "score_joins_batch": 60, "score_new_class": -60, "score_solo_new_class": -40,
    "score_level_apart": -120, "score_one_off_class": -150, "score_one_off_hours": -5, "score_same_coach": 15,
    "score_same_routine": 10, "score_extra_weekly_slot": -12, "score_extra_coach": -25, "score_preference": 6,
    "score_coach_priority": -3, "score_coach_load": -2, "score_finish_day": -0.5,
    # limits
    "limit_build_seconds": 10, "limit_joint_students": 40, "limit_joint_seconds": 6, "limit_what_if_students": 40,
    "limit_what_if_seconds": 4, "limit_repair_seconds": 0.8, "limit_repair_students": 6, "limit_change_trials": 10,
    "limit_change_seconds": 2,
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
    "week_starts_on": 0,
    "max_classes_per_student_per_day": STANDARD["scheduling"]["max_classes_per_student_per_day"],
    "regular_classes_on_sunday": STANDARD["scheduling"]["regular_classes_on_sunday"],
    "move_classes_of_closed_days": STANDARD["scheduling"]["move_classes_of_closed_days"],
    **{f"batch_types.*.{k}": v for k, v in BATCH_TYPE_RULES.items()},
    "hidden_batch_types": {},
    "open_ranges": {},
    "coach_breaks": [],
    # the coaches' limits and the start times: as themselves and as the parameters of their rule
    **{f"{place}coach_schedule_limits.*.last_resort_levels": [] for place in ("", "rules_registry.*.params.")},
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

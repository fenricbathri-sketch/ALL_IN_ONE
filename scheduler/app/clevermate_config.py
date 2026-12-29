"""
Clevermate configuration profile for the scheduling engine.

The engine keeps every engine rule; only the academy it runs for changes. the reference academy (named levels, coaches,
coordinator, the approved Saturday exception, the 6 AM – 10 PM slot table) stays as the "reference" profile, used
by the existing test-suite. In production the database provides Clevermate's Academy Configuration
(`scheduler.clevermate_config`, built by public.engine_config_json()) and the coach accounts (`scheduler.coaches`);
this module turns them into the engine's SystemConfig:

  * any number of levels "Level 1", "Level 2", … (stable keys; names live in the curriculum), isolated levels, engine mode
  * any number of batch types with the academy's sizes; the engine keeps its own code per type (Squad = "L"), hidden types
    only so older classes keep their name and size
  * the slot table generated from the academy's opening windows (permission-only ones for Morning students)
  * coach qualification / priority, windows, daily and monthly limits, preferred timing from the coach accounts
  * tournament rules (each level its own Sunday tournament), coordinator / exclusions from settings (empty by default)
  * the quota mode (fixed 12) and the pattern source (the latest locked month)
  * the rules of docs/features/14_dynamic_academy_config.md: coach rules, timetable style, tournament switches, the rules
    of each batch type; a setting the configuration does not have = the Clevermate standard (app/academy_defaults.py)
"""
import hashlib
import json
from typing import Any, Dict, List, Optional, Tuple

from app.academy_defaults import BATCH_TYPE_RULES, STANDARD, with_standard
from app.engine import clock
from app.engine_rules import rules_of, score_weights
from app.outputs import level_names
from app.config import (
    CONFIG_SCHEMA_VERSION, BatchConfig, CoachDayWindow, CoachParallel, CoachRules, CoachScheduleLimits, SlotRule, SundayConfig, SystemConfig,
    TimetableRules, TournamentConfig, TournamentGroup, WEEKDAY_NAMES, canonical_coach_name, get_default_rules_registry
)

MORNING_NOTE = "morning"



# Class kind (owner 2026-12-23, docs/features/15 rule 3): an empty "most players" setting means a tournament has no cap. The
# engine reads it as this very large number, so every size check and split keeps working unchanged
TOURNAMENT_NO_CAP = 100_000

def _minutes(hhmm: Optional[str]) -> Optional[int]:
    if not hhmm:
        return None
    h, m = str(hhmm).split(":")[:2]
    return int(h) * 60 + int(m)


def _clock(minutes: int) -> str:
    """Engine time format: 1080 -> '06:00 PM'."""
    h, m = divmod(minutes, 60)
    suffix = "AM" if h < 12 else "PM"
    return f"{(h % 12) or 12:02d}:{m:02d} {suffix}"


def _label(start: int, duration: int) -> str:
    return f"{_clock(start)} – {_clock(start + duration)}"


def _starts(opens: int, closes: int, duration: int, step: int) -> List[int]:
    out, t = [], opens
    while t + duration <= closes:
        out.append(t)
        t += step
    return out


def windows_from_hours(hours: List[Dict[str, Any]], morning: Dict[str, Any]) -> List[Dict[str, Any]]:
    """The opening windows of a configuration from before there were windows: its hours and its morning."""
    plain = {"class_minutes": None, "slot_step_minutes": None, "batch_types": [], "levels": [], "active": True}
    out = [{"weekday": int(h["weekday"]), "name": "Open", "opens": h["opens"], "closes": h["closes"], "kind": "standard", **plain}
           for h in hours if h.get("is_open") and h.get("opens") and h.get("closes")]
    if morning["enabled"] and morning["opens"] and morning["closes"]:
        out += [{"weekday": int(d), "name": "Morning", "opens": morning["opens"], "closes": morning["closes"], "kind": "permission_only", **plain}
                for d in morning["days"]]
    return out


def _joined(windows: List[Dict[str, Any]]) -> List[List[int]]:
    """The times the windows cover; windows that follow each other without a break are one."""
    out: List[List[int]] = []
    for a, b in sorted((_minutes(w["opens"]), _minutes(w["closes"])) for w in windows):
        if out and a <= out[-1][1]:
            out[-1][1] = max(out[-1][1], b)
        else:
            out.append([a, b])
    return out


def _hhmm(minutes: int) -> str:
    return f"{minutes // 60:02d}:{minutes % 60:02d}"


def engine_code(batch_type: Dict[str, Any]) -> str:
    """The engine's code of one of the academy's batch types. It never changes, so classes already stored stay right."""
    standard = {b["code"]: b["engine_code"] for b in STANDARD["batch_types"]}
    return batch_type.get("engine_code") or standard.get(batch_type["code"], batch_type["code"])


def build_clevermate_config(cm: Dict[str, Any], coaches: List[Dict[str, Any]], base: Optional[SystemConfig] = None) -> SystemConfig:
    """The engine configuration for Clevermate's academy. `base` keeps the admin's rule switches (enabled / hard / soft)."""
    cm = with_standard(cm)
    duration = int(cm["class_minutes"])
    step = int(cm["slot_step_minutes"])

    # A level's place in the academy's order says which levels are neighbours. A hidden level keeps its place, so hiding Level 2
    # never makes Levels 1 and 3 neighbours. While the order is 1, 2, 3, … the place is the level's number.
    in_order = sorted(cm.get("levels", []), key=lambda l: (l.get("sort_order") or l["number"], l["number"]))
    by_number = [l["number"] for l in in_order] == sorted(l["number"] for l in in_order)
    level_groups = {f"Level {l['number']}": int(l["number"]) if by_number else place for place, l in enumerate(in_order, 1) if l.get("active", True)}
    levels = [l for l in in_order if l.get("active", True)]
    names = list(level_groups)
    isolated = [f"Level {l['number']}" for l in levels if l.get("isolated")]

    # Batch types, under the engine's code for them
    batch_types: Dict[str, BatchConfig] = {}
    hidden_types: Dict[str, BatchConfig] = {}
    labels: Dict[str, str] = {}
    spellings: Dict[str, str] = {}
    codes: Dict[str, str] = {}              # the academy's code -> the engine's
    # One number for the whole academy: the batch types' numbers are kept in Settings and not used (missing = a database without the choice)
    one_number = cm["scheduling"].get("quota_scope") == "academy"
    for b in cm["batch_types"] or STANDARD["batch_types"]:
        if one_number:
            b = {**b, "monthly_quota": None}
        code = codes[b["code"]] = engine_code(b)
        (batch_types if b.get("active", True) else hidden_types)[code] = BatchConfig(
            symbol=code, name=b["name"], min_capacity=int(b["min_size"]), max_capacity=int(b["max_size"]), **{k: b[k] for k in BATCH_TYPE_RULES})
        labels[code] = b["name"]
        spellings.update({word: code for word in (b["code"], *(b.get("aliases") or []))})

    # Opening windows → slot table (the starts of a permission-only window are for Morning students and standing exceptions)
    windows = cm.get("windows")
    if windows is None:
        windows = windows_from_hours(cm.get("hours") or [], cm["morning"])
    in_use: Dict[int, List[Dict[str, Any]]] = {wd: [] for wd in range(7)}
    for w in sorted(windows, key=lambda w: _minutes(w["opens"])):
        if w.get("active", True):
            in_use[int(w["weekday"])].append(w)
    standard = {wd: [w for w in ws if w["kind"] == "standard"] for wd, ws in in_use.items()}
    slot_table: Dict[str, List[SlotRule]] = {}
    latest_end: Dict[str, str] = {}
    open_ranges: Dict[str, List[List[str]]] = {}
    weekday_labels: List[str] = []
    sunday_labels: List[str] = []
    for wd, day in enumerate(WEEKDAY_NAMES):
        rules: List[SlotRule] = []
        for w in in_use[wd]:
            only = {"batch_types": [codes.get(b, b) for b in w.get("batch_types") or []], "levels": [f"Level {n}" for n in w.get("levels") or []]}
            rules += [SlotRule(start=_clock(t), standard=w["kind"] == "standard", note="" if w["kind"] == "standard" else MORNING_NOTE, **only)
                      for t in _starts(_minutes(w["opens"]), _minutes(w["closes"]), duration, int(w.get("slot_step_minutes") or step))]
        latest_end[day] = max((w["closes"] for w in in_use[wd]), default="00:00")
        # (a morning window before the usual hours is not a break: its starts are permission-only anyway)
        first = min((w["opens"] for w in standard[wd]), default="")
        if len(_joined([w for w in in_use[wd] if w["opens"] >= first])) > 1:
            open_ranges[day] = [[_hhmm(a), _hhmm(b)] for a, b in _joined(in_use[wd])]
        slot_table[day] = rules
        target = sunday_labels if day == "Sunday" else weekday_labels
        for r in rules:
            lab = _label(_minutes_from_clock(r.start), duration)
            if lab not in target:
                target.append(lab)
    sat = [_label(_minutes_from_clock(r.start), duration) for r in slot_table.get("Saturday", []) if r.standard]
    usual_sunday = STANDARD["hours"][6]          # (a closed Sunday has no hours)
    sunday_opens = min((w["opens"] for w in standard[6]), default=usual_sunday["opens"])
    sunday_closes = max((w["closes"] for w in standard[6]), default=usual_sunday["closes"])

    # Coaches: qualification / priority, windows, limits, preferred timing (accounts only; name-only Excel trainers
    # keep their master-data limits)
    priority: Dict[str, List[Tuple[int, str]]] = {n: [] for n in names}
    limits: Dict[str, CoachScheduleLimits] = {}
    own_parallel: Dict[str, CoachParallel] = {}
    aliases: Dict[str, str] = {}
    for c in coaches:
        key = str(c.get("coach_name") or "").strip().upper()
        if not key:
            continue
        for lvl, rank in (c.get("qualified_levels_priority") or {}).items():
            if lvl in priority:
                priority[lvl].append(((0, int(rank)) if rank else (1, 0), key))  # unranked entries go last, by id
        for a in c.get("aliases") or []:
            if str(a).strip():
                aliases[str(a).strip().upper()] = key
        if not c.get("clevermate_profile_id"):
            continue
        avail = c.get("availability") or {}
        caps = {"Monday": c.get("mon_max"), "Tuesday": c.get("tue_max"), "Wednesday": c.get("wed_max"), "Thursday": c.get("thu_max"),
                "Friday": c.get("fri_max"), "Saturday": c.get("sat_max"), "Sunday": c.get("sun_max")}
        days = {}
        for day in WEEKDAY_NAMES:
            wins = [str(w).replace("–", "-") for w in (avail.get(day) or [])]
            days[day] = CoachDayWindow(windows=wins, daily_cap=int(caps.get(day) or 0) if wins else 0)
        own = CoachParallel(mode=c.get("parallel_mode") or "academy_default", max_parallel_classes=c.get("max_parallel_classes"),
                            max_students_at_once=c.get("max_students_at_once"))
        if own != CoachParallel():
            own_parallel[key] = own
        min_c = int(c.get("monthly_capacity_min") or 0)
        max_c = c.get("monthly_capacity_max")
        limits[key] = CoachScheduleLimits(
            monthly_min=min_c or None,
            monthly_max=int(max_c) if max_c is not None else None,
            days=days,
            preferred_windows={d: [str(w).replace("–", "-") for w in ws] for d, ws in (c.get("preferred_availability") or {}).items() if ws},
            last_resort_levels=sorted(lvl for lvl in (c.get("qualified_levels_priority") or {})
                                      if ((c.get("level_tiers") or {}).get(lvl) or c.get("default_tier")) == "LAST_RESORT"),
        )
    coach_priority = {lvl: [k for _, k in sorted(entries)] for lvl, entries in priority.items()}
    teaching = {k for ks in coach_priority.values() for k in ks}

    # Tournaments: each eligible level its own group unless the academy grouped levels
    t = cm["tournaments"]
    groups: Dict[str, List[str]] = {}
    for l in levels:
        if l.get("tournament_day") == "sunday":
            gid = f"T{l.get('tournament_group') or l['number']}"
            groups.setdefault(gid, []).append(f"Level {l['number']}")
    coordinator = (cm.get("coordinator_key") or "").strip().upper()
    excluded = [str(k).upper() for k in cm.get("tournament_excluded_keys") or []]
    lowest = [str(k).upper() for k in cm.get("tournament_lowest_keys") or []]
    tournament_only = [str(k).upper() for k in cm.get("tournament_only_keys") or []]
    tournament_rules = TournamentConfig(
        enabled=t["enabled"],
        sunday_enabled=t["sunday_enabled"],
        per_student_per_month=t["per_student_per_month"],
        eligible_levels=[f"Level {l['number']}" for l in levels if l.get("tournament_day") == "sunday"],
        eligible_batch_types=[codes.get(b, b) for b in t["batch_types"]],
        groups=[TournamentGroup(group_id=g, levels=v) for g, v in groups.items()],
        sunday_slots=[_clock(_minutes(x)) for x in t["sunday_slots"]],
        hard_cutoff=sunday_closes,
        min_size=int(t["min_size"]),
        max_size=int(t["max_size"]) if t.get("max_size") is not None else TOURNAMENT_NO_CAP,
        friday_levels=[f"Level {l['number']}" for l in levels if l.get("tournament_day") == "friday"],
        primary_coordinator=coordinator,
        primary_coordinator_min_per_sunday=int(t["coordinator_min_per_sunday"]),
        primary_coordinator_max_per_sunday=int(t["coordinator_max_per_sunday"]),
        level_coordinators={},
        lowest_priority_coaches=lowest,
        excluded_coaches=excluded,
    )
    non_teaching = list(tournament_only) + ([coordinator] if coordinator and coordinator not in teaching else [])

    sch = cm["scheduling"]
    # Holidays and coach leave (Group D): dates the engine never plans a class on (whole academy or some coaches)
    closures = []
    for x in cm.get("closures") or []:
        if not x or not x.get("date"):
            continue
        closures.append({"date": str(x["date"])[:10], "scope": "coaches" if x.get("scope") == "coaches" else "academy",
                         "coaches": [str(k).strip().upper() for k in (x.get("coaches") or []) if str(k).strip()],
                         "holiday_id": x.get("holiday_id"), "name": x.get("name") or "Holiday"})
    coach_breaks = [{"coach": str(b["coach"]).strip().upper(), "from": str(b["from"])[:10], "to": str(b["to"])[:10]}
                    for b in cm.get("coach_breaks") or [] if b and b.get("coach") and b.get("from") and b.get("to")]
    auto_from = str(cm.get("tournaments_auto_from") or t.get("auto_from") or "")[:7] or None
    cfg = SystemConfig(
        profile="clevermate",
        config_schema_version=CONFIG_SCHEMA_VERSION,
        config_version=cm.get("version"),
        engine_rules=rules_of(cm) or {},
        coach_rules=CoachRules(**cm["coach_rules"]),
        coach_parallel=own_parallel,
        timetable=TimetableRules(**cm["timetable"]),
        week_starts_on=int((cm.get("basics") or {}).get("week_starts_on") or 0),
        max_classes_per_student_per_day=sch["max_classes_per_student_per_day"],
        regular_classes_on_sunday=sch["regular_classes_on_sunday"],
        move_classes_of_closed_days=bool(sch["move_classes_of_closed_days"]),
        student_levels=names,
        level_groups=level_groups,
        isolated_levels=isolated,
        level_mixing=sch["level_mixing"],
        non_teaching_staff=non_teaching,
        coach_name_aliases=aliases,
        quota_mode="dynamic" if sch["quota_mode"] == "usual_weekdays" else "fixed",
        pattern_source="latest_locked",
        batch_type_labels=labels,
        hidden_batch_types=hidden_types,
        batch_type_words=spellings,
        short_by_wording=True,
        coach_priority=coach_priority,
        batch_types=batch_types,
        weekday_slots=weekday_labels,
        sunday_slots=sunday_labels,
        saturday_peak_slots=sat,
        sunday_rules=SundayConfig(
            start_time=sunday_opens,
            max_end_time=sunday_closes,
            excluded_tournament_coaches=excluded,
            excluded_tournament_levels=[f"Level {l['number']}" for l in levels if l.get("tournament_day") != "sunday"],
        ),
        weekday_slot_table=slot_table,
        discontinued_slots={},
        latest_class_end=latest_end,
        open_ranges=open_ranges,
        class_duration_minutes=duration,
        approved_slot_exceptions=[],
        coach_schedule_limits=limits,
        absolute_schedule_derived_coaches=[],
        tournament_rules=tournament_rules,
        closures=closures,
        coach_breaks=coach_breaks,
        tournament_mode="manual" if t["mode"] == "manual" else "automatic",
        tournaments_auto_from=auto_from,
        rules_registry=_registry(base),
    )
    cfg.sync_to_rules_registry()
    _describe_rules(cfg, cm, standard)
    return cfg


def _minutes_from_clock(text: str) -> int:
    from app.engine.time_utils import parse_time_to_minutes
    return parse_time_to_minutes(text) or 0


def _registry(base: Optional[SystemConfig]):
    """The default rules, keeping the admin's switches (enabled, hard / soft, priority) from the saved config."""
    rules = get_default_rules_registry()
    saved = {r.rule_id: r for r in (base.rules_registry if base is not None else [])}
    for r in rules:
        if r.rule_id in saved:
            r.enabled = saved[r.rule_id].enabled
            r.constraint_type = saved[r.rule_id].constraint_type
            r.priority = saved[r.rule_id].priority
    known = {r.rule_id for r in rules}
    rules += [r.model_copy(deep=True) for rid, r in saved.items() if rid not in known]
    return rules


def _describe_rules(cfg: SystemConfig, cm: Dict[str, Any], windows: Dict[int, List[Dict[str, Any]]]):
    """Rule texts that describe THIS academy (the reference academy's texts name its people and levels)."""
    types = list(cfg.batch_types.values())[::-1]            # (an academy lists its smallest classes first)
    shared = [b for b in types if b.max_capacity > 1]
    sizes = ", ".join(f"{b.name} {b.min_capacity}–{b.max_capacity}" if b in shared else f"{b.name} 1" for b in types)
    most = ", ".join(f"{b.name} max {b.max_capacity}" if b in shared else f"{b.name} 1" for b in types)
    example = min(shared, key=lambda b: b.max_capacity, default=None)
    under = "fewer than the minimum is allowed and flagged" + (f" (\"{example.name} short by 1\")" if example else "")
    policy = {"block": "{} classes under their minimum are never started by the engine", "allow": "{} classes under their minimum are fine and not flagged"}
    exceptions = "".join(f" {text.format(' and '.join(names))}." for p, text in policy.items()
                         if (names := [b.name for b in shared if b.under_size_policy == p]))
    own_quota = ", ".join(f"{b.name} {b.monthly_quota}" for b in types if b.monthly_quota)
    quota = cm["scheduling"]["monthly_quota"]
    hrs = lambda wd: " and ".join(f"{_hhmm(a)}–{_hhmm(b)}" for a, b in _joined(windows[wd])) or "closed"
    texts = {
        "RULE_BATCH_CAPACITY": f"Students per class by batch type: {sizes}. Over the maximum is never allowed.",
        "RULE_SUNDAY_TOURNAMENT": f"Sunday classes run {hrs(6)}. Tournaments only for the levels marked in Academy Configuration.",
        "RULE_COACH_PRIORITY": "Each level is taught only by the coaches listed for it (Coaches), tried in that order.",
        "RULE_OPERATING_TIME_SLOTS": f"Classes start inside the academy hours (Monday {hrs(0)}, Sunday {hrs(6)}, as configured per day) "
                                     f"and end by closing time. Morning starts only for students who prefer Morning.",
        "RULE_STUDENT_MONTHLY_QUOTA": f"Every student gets {quota} classes a month (tournaments included), spread evenly over the weeks."
                                      + (f" Own number: {own_quota}." if own_quota else ""),
        "RULE_BATCH_CAPACITY_POOLS": f"{most} are hard limits; {under}.{exceptions}",
        "RULE_SLOT_PERMISSION_GATE": "New placements use only the academy's start times. Morning starts are permission-only: given to students "
                                     "whose time preference is Morning (or a standing exception). Classes never end after closing time.",
        "RULE_COACH_WINDOWS_CAPS": "New placements respect each coach's availability windows (preferred timing first), daily class limit and "
                                   "monthly minimum / maximum.",
        "RULE_TOURNAMENT_SYSTEM": "Each eligible level plays its own Sunday tournament "
                                  f"({', '.join(cfg.tournament_rules.sunday_slots) or 'no times set'}), "
                                  + (f"{cfg.tournament_rules.min_size} or more players, run by the coach with the fewest classes of the month."
                                     if cfg.tournament_rules.max_size >= TOURNAMENT_NO_CAP
                                     # (with a player limit the old words stay: they are part of the fingerprint, docs/features/15 §7)
                                     else f"{cfg.tournament_rules.min_size}–{cfg.tournament_rules.max_size} players, run by that level's coach"
                                     + (f"; coordinator {cfg.tournament_rules.primary_coordinator} first" if cfg.tournament_rules.primary_coordinator else "") + "."),
    }
    for r in cfg.rules_registry:
        if r.rule_id in texts:
            r.description = texts[r.rule_id]


# ─────────────────────────────────────────────────────────────────────────────
# Applying the profile (called from main.ensure_active_data on every request; cached)
# ─────────────────────────────────────────────────────────────────────────────

_CACHE: Dict[str, Any] = {"key": None, "config": None}


def clevermate_profile_active() -> bool:
    from app.config import active_config
    return getattr(active_config(), "profile", "") == "clevermate"


def apply_clevermate_profile(coaches: List[Dict[str, Any]], base: Optional[SystemConfig], set_config) -> Optional[SystemConfig]:
    """
    Builds (or reuses) the Clevermate configuration when the database provides one and makes it the active config.
    Returns it, or None when there is no Clevermate configuration (the reference profile stays).
    When the configuration cannot be read for a moment, the academy's last one stays active; with none yet the request
    fails (try again) rather than run on another academy's rules.
    """
    from app.storage.database import AcademyConfigUnavailable, load_clevermate_config_db
    try:
        raw = load_clevermate_config_db()
    except AcademyConfigUnavailable:
        if _CACHE["config"] is None:
            raise
        set_config(_CACHE["config"])
        return _CACHE["config"]
    if not raw:
        return None
    clock.set_zone((raw.get("basics") or {}).get("timezone"))
    level_names.set_from(raw)
    key = hashlib.sha256((json.dumps(raw, sort_keys=True) + json.dumps(coaches, sort_keys=True, default=str)
                          + json.dumps([(r.rule_id, r.enabled, r.constraint_type) for r in (base.rules_registry if base else [])])).encode()).hexdigest()
    if _CACHE["key"] != key:
        _CACHE["config"] = build_clevermate_config(raw, coaches, base)
        _CACHE["key"] = key
        refresh_engine_settings(_CACHE["config"])
    set_config(_CACHE["config"])
    return _CACHE["config"]


def refresh_engine_settings(cfg: SystemConfig):
    """The engine settings follow the academy: class sizes, tournament times and the scoring weights of its engine rules."""
    from app.engine.objective import weight_labels
    from app.engine.suggestion_engine import ENGINE_SETTINGS
    ENGINE_SETTINGS["objective_labels"] = weight_labels(cfg)
    if cfg.engine_rules:
        ENGINE_SETTINGS["objective_weights"].update(score_weights(cfg.engine_rules))
    rules = cfg.tournament_rules
    ENGINE_SETTINGS["capacities"] = {
        **{code: {"min": b.min_capacity, "max": b.max_capacity, "name": b.name} for code, b in cfg.batch_types.items()},
        "Tournament": {"min": rules.min_size, "max": rules.max_size},
    }
    ENGINE_SETTINGS["tournament_slots"] = {"Sunday": list(rules.sunday_slots)}
    ENGINE_SETTINGS["tournament_tiers"] = {
        "coordinators": [rules.primary_coordinator] if rules.primary_coordinator else [],
        "fallback": "The level's own coach first, then the other coaches qualified for the level, in priority order",
        "lowest": list(rules.lowest_priority_coaches),
        "excluded": list(rules.excluded_coaches),
    }

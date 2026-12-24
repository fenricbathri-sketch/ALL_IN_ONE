import copy
from typing import Dict, Any, List, Tuple, Optional
from datetime import datetime
from fastapi import HTTPException

from app.models.student import StudentModel
from app.models.coach import CoachModel
from app.config import (
    class_words, batch_type_label, batch_type_names,
    SystemConfig, DEFAULT_CONFIG, canonical_coach_name, is_non_teaching_staff, normalize_batch_type,
    batch_max_capacity, are_levels_compatible, level_number, is_reference_academy
)
from app.engine.coach_capacity import busy_of_row, clash, parallel_on
from app.engine.time_utils import (
    parse_slot_range, parse_time_to_minutes, check_student_start_slot, ends_within_operating_hours,
    is_approved_slot_exception, generate_date_range
)
from app.engine.month_count import extra_seat
from app.engine.reason_text import join_words
from app.engine.timetable_style import locked as timetable_locked
from app.utils.time_utils import parse_time_slot_sort_key


def _class_identity(cls: Dict[str, Any]) -> Tuple[str, Optional[int], str]:
    """(date, start minutes, canonical coach) — the same class whatever its id or time format."""
    return (str(cls.get("date", ""))[:10], parse_time_to_minutes(cls.get("time_slot", "") or ""), canonical_coach_name(cls.get("coach_name")))

def _class_label(cls: Dict[str, Any]) -> str:
    return f"{cls.get('date', '')} {cls.get('time_slot', '')} with {cls.get('coach_name', '')}"

def _historical_flags(classes: List[Dict[str, Any]]) -> List[bool]:
    """
    True for each class that comes unchanged from the protected schedule: the absolute / finalized baseline of
    its month, or an existing student's recurring class projected from it. Those are reported, never rejected.
    A class counts as unchanged when its date, start and coach match and it has no student the protected class
    does not have.
    """
    from app.engine.reference_scheduler import load_absolute_source, get_historical_class_index
    months = sorted({str(c.get("date", ""))[:7] for c in classes if c.get("date")})
    if not months:
        return [False] * len(classes)
    try:
        source = load_absolute_source()
        indexes = {m: get_historical_class_index(m, source) for m in months}
    except Exception as e:
        print(f"[VALIDATOR] Could not load the protected schedule: {e}")
        return [False] * len(classes)
    flags = []
    for cls in classes:
        protected_ids = indexes.get(str(cls.get("date", ""))[:7], {}).get(_class_identity(cls))
        flags.append(protected_ids is not None and set(cls.get("student_ids", [])) <= protected_ids)
    return flags

def _recurring_allowance(student_ids: List[str], start_date_str: str, end_date_str: str) -> Dict[str, int]:
    """Classes an existing student's recurring pattern gives in the schedule's date range (dynamic quota)."""
    from app.engine.reference_scheduler import load_absolute_source, derive_recurring_patterns, recurring_dates
    try:
        s_date = datetime.strptime(start_date_str[:10], "%Y-%m-%d").date()
        e_date = datetime.strptime(end_date_str[:10], "%Y-%m-%d").date()
        src = load_absolute_source(start_date_str[:7])   # with the month's permanent routine changes, like the build
        patterns, _ = derive_recurring_patterns(src.get("classes", []), src.get("routine_overrides"))
    except Exception:
        return {}
    from app.engine.closures import counted_dates
    dates = counted_dates(generate_date_range(s_date, e_date))
    return {sid: len(recurring_dates(patterns[sid].keys(), dates)) for sid in student_ids if sid in patterns}

def _is_protected_range(start_date_str: str, end_date_str: str) -> bool:
    from app.engine.reference_scheduler import get_protected_month_source
    if not start_date_str or not end_date_str or start_date_str[:7] != end_date_str[:7]:
        return False
    try:
        return get_protected_month_source(start_date_str[:7]) is not None
    except Exception:
        return False

def _stand_together(a: Dict[str, Any], b: Dict[str, Any], config: SystemConfig) -> bool:
    """
    A regular class and a tournament of one student on one day, not at the same time (class kind, owner 2026-12-23): the rule
    book's own test. Only a class that carries "tournament" counts as one here; the reference academy's Sundays never do.
    """
    if not (a.get("tournament") or b.get("tournament")):
        return False
    from app.engine.rule_engine import _extra_pair
    minutes = int((a.get("tournament") or {}).get("duration_minutes") or config.class_duration_minutes or 60)
    return _extra_pair(bool(a.get("tournament") or a.get("is_tournament")), _class_identity(a)[1], minutes, b, config)

def _made_by_admin(cls: Dict[str, Any]) -> bool:
    """A tournament the academy made itself (by hand, manual, grand), not the engine's Sunday one: the rule book's own split."""
    t = cls.get("tournament") or {}
    return bool(t) and t.get("kind") != "sunday"

def _tournament_outsiders(tournament: Dict[str, Any], levels: List[str], config: SystemConfig) -> List[str]:
    """The levels of a tournament's players that are not its own (without levels of its own: not in one group of the academy)."""
    own = {str(l) for l in tournament.get("levels") or []}
    if own:
        return [l for l in levels if l not in own]
    return [] if len(levels) < 2 or any(set(levels) <= set(g.levels) for g in config.tournament_rules.groups) else list(levels)

# A finding of a tournament -> the rules of the rule book an admin may save against with a reason (by the start of their names)
_SAVED_AGAINST = {"level_mix": ("Tournament Across Levels", "Tournament Ineligibility", "Strict Tournament Grouping"),
                  "capacity": ("Tournament Maximum Capacity",), "hours": ("Academy Operating Hours",),
                  # (Break handover: a coach who is not at work then, or at their most classes of the day, was chosen with a reason)
                  "coach_window": ("Coach Working Window",), "coach_daily_cap": ("Coach Working Window", "Coach Daily Class Limit")}

def _by_the_excel(cls: Dict[str, Any]) -> bool:
    """A Sunday tournament with the coach and time the academy's own Excel names: the academy decided this (owner 2026-12-24: it is followed)."""
    mark = (cls.get("tournament") or {}).get("excel") or {}
    return (bool(mark.get("coach")) and canonical_coach_name(mark["coach"]) == canonical_coach_name(cls.get("coach_name"))
            and _start_of(mark) == _start_of(cls) and cls.get("day") == "Sunday")

def _start_of(cls: Dict[str, Any]) -> Optional[int]:
    return parse_time_to_minutes(str(cls.get("time_slot") or "").split("-")[0].strip())

def _said_for(rule: str, allowed: Dict[str, Any], cls: Dict[str, Any]) -> bool:
    """A reason about a coach's hours or most classes was given for that coach, day and start: not for who or when it became later."""
    if rule not in ("coach_window", "coach_daily_cap") or "coach" not in allowed:
        return True
    return (canonical_coach_name(allowed["coach"]) == canonical_coach_name(cls.get("coach_name")) and allowed.get("date") == cls.get("date")
            and (rule == "coach_daily_cap" or _start_of(allowed) == _start_of(cls)))

def _saved_reason(rule: str, cls: Dict[str, Any], about: Optional[List[str]] = None) -> Optional[str]:
    """
    Why an admin allowed this on a tournament, or None (owner 2026-12-24: such an exception is for that day only, so it is information
    and not a violation). about: the students it is about; every one of them needs a saved reason.
    """
    if not cls.get("tournament"):
        return None
    saved = [a for a in cls.get("allowed_rules") or [] if str(a.get("reason") or "").strip()
             and str(a.get("rule_name") or "").startswith(_SAVED_AGAINST.get(rule, ("\0",))) and _said_for(rule, a, cls)]
    if about is not None and not set(about) <= {sid for a in saved for sid in a.get("student_ids") or []}:
        return None
    return "; ".join(dict.fromkeys(str(a["reason"]).strip() for a in saved)) or None

def collect_schedule_findings(
    schedule_dict: Dict[str, Any],
    students: List[Dict[str, Any]],
    coaches: List[Dict[str, Any]],
    config: SystemConfig
) -> List[Dict[str, Any]]:
    """
    Every hard-rule finding of the schedule state, in check order. Each finding is
    {rule, key, value, message, class_indexes, historical, information}: key identifies the problem across edits, value
    measures it (an edit that raises the value makes it worse), historical is True when every class involved
    comes unchanged from the protected (absolute / finalized) schedule, information when an admin allowed it on this
    tournament with a reason (_saved_reason).
    """
    findings: List[Dict[str, Any]] = []
    classes = schedule_dict.get("scheduled_classes", [])
    start_date_str = schedule_dict.get("start_date", "")
    end_date_str = schedule_dict.get("end_date", "")

    student_data_map = {s["student_id"]: s for s in students}
    student_model_map = {}
    for s in students:
        try:
            student_model_map[s["student_id"]] = StudentModel(**s)
        except Exception:
            continue
    coach_model_map: Dict[str, CoachModel] = {}
    for c in coaches:
        try:
            c_obj = CoachModel(**c)
        except Exception:
            continue
        coach_model_map.setdefault(c_obj.canonical_name(), c_obj)
        for alias in c_obj.aliases or []:
            coach_model_map.setdefault(canonical_coach_name(alias), c_obj)
    # Reference academy: spellings of the same coach used in its older schedules
    if is_reference_academy(config):
        for alias, canon in (("BRYNMOR K TRAINER", "BRYN"), ("BRYNMOR K", "BRYN"), ("GRIERSON", "GRIER"), ("DEMI", "DEAN")):
            if canon in coach_model_map:
                coach_model_map.setdefault(alias, coach_model_map[canon])

    historical = _historical_flags(classes)
    duration = config.class_duration_minutes or 60

    def add(rule, key, message, class_indexes, value=1, about=None, most=None):
        """most (coach_daily_cap): a finding about the whole day of a coach. One allowed tournament excuses itself, not the rest of the day."""
        why = {i: _saved_reason(rule, classes[i], about) for i in class_indexes}
        allowed = next((w for w in why.values() if w), None)
        if allowed and most is not None and sum(1 for w in why.values() if not w) > most:
            allowed = None
        if allowed:
            message = f"{message} An admin allowed it, for this day only: {allowed}"
        elif rule in ("coach_window", "coach_daily_cap") and class_indexes and all(why[i] or _by_the_excel(classes[i]) for i in class_indexes):
            allowed, message = "Excel", f"{message} The academy's own Excel says so."
        findings.append({
            "rule": rule,
            "key": (rule,) + tuple(key),
            "value": value,
            "message": message,
            "class_indexes": list(class_indexes),
            "historical": bool(class_indexes) and all(historical[i] for i in class_indexes),
            "information": bool(allowed)
        })

    def student_name(sid: str) -> str:
        return student_model_map[sid].student_name if sid in student_model_map else sid

    # 1. Student daily uniqueness: one class a day; a regular class and a tournament stand together (_stand_together)
    student_date_classes: Dict[Tuple[str, str], List[int]] = {}
    for idx, cls in enumerate(classes):
        for sid in cls.get("student_ids", []):
            student_date_classes.setdefault((sid, cls.get("date", "")), []).append(idx)
    for (sid, cls_date), idxs in student_date_classes.items():
        if len(idxs) > 1:
            in_conflict = {i for n, a in enumerate(idxs) for b in idxs[n + 1:]
                           if not _stand_together(classes[a], classes[b], config) for i in (a, b)}
            idxs = [i for i in idxs if i in in_conflict]
        if len(idxs) > 1:
            add("daily", (sid, cls_date),
                f"Student Daily Conflict: {student_name(sid)} ({sid}) is already scheduled for another class on {cls_date}.",
                idxs, len(idxs))

    # 2. Student quota cap: scheduled <= monthly count. Protected months are kept as uploaded; an existing
    # student's month count is the larger of required_classes and their recurring pattern's dates. An extra tournament
    # never uses a class of the month (month_count.extra_seat).
    if not _is_protected_range(start_date_str, end_date_str):
        student_classes: Dict[str, List[int]] = {}
        for idx, cls in enumerate(classes):
            for sid in cls.get("student_ids", []):
                if not extra_seat(cls, sid):
                    student_classes.setdefault(sid, []).append(idx)
        # Follow my timetable: the timetable is the count, and the Sunday tournaments come on top of it
        tournaments_extra = timetable_locked(config) and getattr(config, "quota_mode", "dynamic") != "fixed"
        allowance = _recurring_allowance(list(student_classes.keys()), start_date_str, end_date_str)
        for sid, idxs in student_classes.items():
            s_obj = student_model_map.get(sid)
            if not s_obj:
                continue
            allowed = max(s_obj.required_classes, allowance.get(sid, 0))
            if tournaments_extra:
                allowed += sum(1 for i in idxs if classes[i].get("tournament") or classes[i].get("is_tournament"))
            if len(idxs) > allowed:
                add("quota", (sid,),
                    f"Student Quota Exceeded: {s_obj.student_name} ({sid}) assigned {len(idxs)} classes, exceeding monthly required quota of {allowed}.",
                    idxs, len(idxs))

    for idx, cls in enumerate(classes):
        identity = _class_identity(cls)
        day_name = cls.get("day", "")
        label = _class_label(cls)
        member_ids = list(cls.get("student_ids", []))
        size = len(member_ids)

        # 3. Student availability compliance (not of a tournament an admin made: they chose the day and who plays)
        for sid in [] if _made_by_admin(cls) else member_ids:
            s_obj = student_model_map.get(sid)
            if s_obj and not s_obj.is_available_on_day(day_name):
                add("availability", (sid,) + identity,
                    f"Student Availability Violation: {s_obj.student_name} ({sid}) is marked 'Not Available' on {day_name}.", [idx])

        # 4. Coach existence, coordinators and strict qualification (config.coach_priority)
        c_name = (cls.get("coach_name") or "").strip()
        c_key = canonical_coach_name(c_name)
        c_obj = coach_model_map.get(c_key)
        if is_non_teaching_staff(c_key):
            if not cls.get("tournament"):            # tournaments are what a coordinator runs
                add("coordinator", identity,
                    f"Coordinator Assignment Violation: '{c_name}' is a coordinator and is never assigned regular classes ({label}).",
                    [idx], size)
        elif not c_obj and c_name and c_name != "Unassigned":
            add("unknown_coach", identity,
                f"Unknown Trainer: '{c_name}' is not in the master coach list ({label}).", [idx], size)
        elif c_obj and not cls.get("tournament"):    # any coach may run a tournament, whatever level they teach (owner 2026-12-24)
            # A MIXED class has no single level, so check the level of every student in it
            level_counts: Dict[str, int] = {}
            for sid in member_ids:
                if sid in student_model_map:
                    lvl = student_model_map[sid].student_level
                    level_counts[lvl] = level_counts.get(lvl, 0) + 1
            if not level_counts and cls.get("student_level") and cls.get("student_level") != "MIXED":
                level_counts[cls["student_level"]] = 0
            for check_lvl in sorted(level_counts):
                if not c_obj.can_handle_level(check_lvl, config):
                    add("qualification", identity + (check_lvl,),
                        f"Coach Qualification Violation: '{c_name}' is not qualified to teach {check_lvl} ({label}).",
                        [idx], level_counts[check_lvl])

        # 6. Strict batch type: only students of the class's own type. A tournament the engine built (Clevermate: the class
        #    carries "tournament") may hold every batch type the academy lets play, up to the tournament size (R2c); of one an
        #    admin made, the admin chose the batch types (as the rule book)
        member_types = {normalize_batch_type(student_model_map[sid].batch_type) for sid in member_ids if sid in student_model_map}
        member_types.discard("")
        built_tournament = bool(cls.get("tournament"))
        if built_tournament:
            t_rules = config.tournament_rules
            allowed_types = {normalize_batch_type(b) for b in (t_rules.eligible_batch_types or [])}
            if allowed_types and not member_types <= allowed_types and not _made_by_admin(cls):
                add("batch_type", identity,
                    f"Batch Type Violation: tournament on {label} has {', '.join(batch_type_label(t, config) for t in sorted(member_types - allowed_types))} "
                    f"students, who don't play tournaments.", [idx], size)
            if t_rules.max_size and size > t_rules.max_size:
                add("capacity", identity,
                    f"Batch Capacity Violation: tournament on {label} has {size} players; a tournament holds at most {t_rules.max_size}.",
                    [idx], size)
        elif len(member_types) > 1:
            add("batch_type", identity,
                f"Batch Type Violation: class on {label} mixes {', '.join(batch_type_label(t, config) for t in sorted(member_types))} students. "
                f"{join_words(batch_type_names(config))} students never share a class.", [idx], size)

        # 7. Capacity: the batch type's most students (its minimum is only a recommendation)
        class_type = next(iter(member_types)) if len(member_types) == 1 else normalize_batch_type(cls.get("batch_type"))
        if class_type and not built_tournament:
            max_cap = batch_max_capacity(class_type, config)
            if max_cap and size > max_cap:
                add("capacity", identity,
                    class_words(f"Batch Capacity Violation: class on {label} has {size} students; a {batch_type_label(class_type, config)} class holds at most {max_cap}."),
                    [idx], size)

        # 8. Level compatibility: the batch type's rule (normally at most one level apart), an isolated level never mixes.
        #    A tournament holds its own levels instead (class kind: the Sunday pairs, a grand or hand-made tournament)
        member_levels = sorted({student_model_map[sid].student_level for sid in member_ids
                                if sid in student_model_map and level_number(student_model_map[sid].student_level, config) is not None})
        if built_tournament:
            outside = _tournament_outsiders(cls["tournament"], member_levels, config)
            if outside:
                own = cls["tournament"].get("levels")
                add("level_mix", identity,
                    f"Level Mix Violation: tournament on {label} " + (f"is for {', '.join(own)} and also has {', '.join(outside)} students."
                    if own else f"has {', '.join(member_levels)} students, who are not in one tournament group."),
                    [idx], size, about=[sid for sid in member_ids if sid in student_model_map and student_model_map[sid].student_level in outside])
        elif len(member_levels) > 1 and not are_levels_compatible(member_levels, allow_adjacent=True, config=config, batch_type=class_type):
            add("level_mix", identity,
                f"Level Mix Violation: class on {label} mixes {', '.join(member_levels)}. Levels may be at most one step apart, and a kept-apart level never mixes.",
                [idx], size)

        # 9. Slot rules: operating hours (9 PM, Sunday 3 PM), discontinued and permission-only slots
        start_min = identity[1]
        if start_min is not None and day_name:
            approved = any(is_approved_slot_exception(sid, day_name, cls.get("time_slot", ""), config) for sid in member_ids)
            if not approved and not ends_within_operating_hours(day_name, cls.get("time_slot", ""), config):
                add("hours", identity,
                    f"Operating Hours Violation: class on {label} ends after the academy's closing time for that day.",
                    [idx], size)
            for sid in [] if _made_by_admin(cls) else member_ids:      # the admin chose the time of their tournament
                s_data = student_data_map.get(sid)
                if s_data is None:
                    continue
                ok, reason = check_student_start_slot(s_data, day_name, cls.get("time_slot", ""), config)
                if not ok:
                    add("slot", (sid,) + identity,
                        f"Slot Rule Violation: {student_name(sid)} ({sid}) on {label}: {reason}.", [idx])

    # 5. Coach overlap: one coach, one class at a time (60-minute classes, half-hour starts)
    coach_day: Dict[Tuple[str, str], List[int]] = {}
    for idx, cls in enumerate(classes):
        c_key = canonical_coach_name(cls.get("coach_name"))
        if c_key and c_key != "UNASSIGNED" and _class_identity(cls)[1] is not None:
            coach_day.setdefault((c_key, cls.get("date", "")), []).append(idx)
    for (c_key, c_date), idxs in coach_day.items():
        ordered = sorted(idxs, key=lambda i: _class_identity(classes[i])[1])
        if parallel_on(config):
            known = {sid: s.student_level for sid, s in student_model_map.items()}
            rows = {i: busy_of_row({**classes[i], "class_id": i, "start_min": _class_identity(classes[i])[1]}, duration, known) for i in ordered}
        for pos, i in enumerate(ordered):
            for j in ordered[pos + 1:]:
                a, b = _class_identity(classes[i])[1], _class_identity(classes[j])[1]
                if b >= a + duration:
                    break
                if parallel_on(config):      # several classes at once: each one against the earlier classes of that day
                    found = clash(c_key, rows[j], [rows[k] for k in ordered[:ordered.index(j)]], config)
                    if not found or found.other is not rows[i]:
                        continue
                c_name = classes[i].get("coach_name", c_key)
                if a == b:
                    msg = f"Trainer Overlap Conflict: Coach '{c_name}' is assigned multiple classes at {classes[j].get('time_slot')} on {c_date}."
                else:
                    msg = f"Trainer Overlap Conflict: Coach '{c_name}' has overlapping classes at {classes[i].get('time_slot')} and {classes[j].get('time_slot')} on {c_date}."
                add("overlap", (c_key, c_date, a, b), msg, [i, j])

    # 11. Coach working windows and daily caps from the coach table (spec §5). Coaches without a table
    # entry (GRIER, MABEL, SAGE: hours taken from the uploaded schedule) are not checked here, nor are the tournaments
    # an admin made: they chose the day, time and coach (as the rule book).
    from app.engine.time_utils import coach_window_allows, coach_daily_cap
    for idx, cls in enumerate(classes):
        c_key = canonical_coach_name(cls.get("coach_name"))
        if not c_key or c_key == "UNASSIGNED" or is_non_teaching_staff(c_key) or _class_identity(cls)[1] is None:
            continue
        if _made_by_admin(cls):
            continue
        day_name, time_slot = cls.get("day", ""), cls.get("time_slot", "")
        if coach_window_allows(c_key, day_name, time_slot, config) is False:
            add("coach_window", _class_identity(cls),
                f"Coach Availability Violation: {cls.get('coach_name')} does not work at {time_slot} on {day_name} ({_class_label(cls)}).",
                [idx])
    for (c_key, c_date), idxs in coach_day.items():
        if is_non_teaching_staff(c_key):
            continue
        idxs = [i for i in idxs if not _made_by_admin(classes[i])]
        cap = coach_daily_cap(c_key, classes[idxs[0]].get("day", ""), config) if idxs else None
        if cap is not None and len(idxs) > cap:
            add("coach_daily_cap", (c_key, c_date),
                f"Coach Daily Cap Violation: {c_key} has {len(idxs)} classes on {c_date} (max {cap} that day).",
                idxs, len(idxs), most=cap)
    # A coach's monthly number is a target, not a limit: it is shown as "Above Target" (information) on the
    # workload page and is never a violation here.

    # 10. Date within requested range
    if start_date_str and end_date_str:
        for idx, cls in enumerate(classes):
            c_date = cls.get("date", "")
            if c_date and (c_date < start_date_str or c_date > end_date_str):
                add("range", _class_identity(cls),
                    f"Out of Range: Class date {c_date} is outside the scheduled period {start_date_str} to {end_date_str}.", [idx])

    return findings

def validate_schedule_state_detailed(
    schedule_dict: Dict[str, Any],
    students: List[Dict[str, Any]],
    coaches: List[Dict[str, Any]],
    config: SystemConfig
) -> Dict[str, Any]:
    """
    {"is_valid", "violations" (blocking messages), "historical" (messages for classes kept unchanged from the
    protected schedule: reported, never rejected), "information" (what an admin allowed on one day with a reason), "findings"}.
    """
    findings = collect_schedule_findings(schedule_dict, students, coaches, config)
    blocking = [f["message"] for f in findings if not f["historical"] and not f["information"]]
    return {
        "is_valid": not blocking,
        "violations": blocking,
        "historical": [f["message"] for f in findings if f["historical"] and not f["information"]],
        "information": [f["message"] for f in findings if f["information"]],
        "findings": findings
    }

def validate_schedule_state(
    schedule_dict: Dict[str, Any],
    students: List[Dict[str, Any]],
    coaches: List[Dict[str, Any]],
    config: SystemConfig,
    historical_out: Optional[List[str]] = None,
    information_out: Optional[List[str]] = None
) -> Tuple[bool, List[str]]:
    """
    Authoritative server-side validator for the entire schedule state.
    Enforces all hard constraints specified in scheduling BRD and the admin's engine spec:
    1. Student daily uniqueness: at most 1 class per calendar day per student (plus a tournament at another time).
    2. Student quota cap: scheduled classes <= monthly count (required_classes, or the recurring pattern's dates);
       extra tournaments are not counted.
    3. Student availability: no student scheduled on an unavailable day.
    4. Coach existence & qualification: coach must exist in master coaches and be qualified (config.coach_priority)
       for every level taught; the coordinator (HOPE) is never assigned regular classes. Any coach may run a tournament.
    5. Coach overlap: one coach never has two overlapping classes (60-minute classes).
    6. Batch type: G with G, L with L, I with I only.
    7. Batch capacity: Group max 8 (min 4 is a soft recommendation), Limited max 3, Individual exactly 1.
    8. Level compatibility: at most one level apart; Basic 1 never mixes. A tournament holds its own levels.
    9. Slot rules: classes end by 9:00 PM (Sunday 3:00 PM); discontinued slots never; permission-only slots only
       for students who explicitly requested them (the approved Saturday 9 PM record excepted).
    10. Date range: class date must be inside the schedule date range.
    Classes kept unchanged from the protected (absolute / finalized) schedule are reported through
    historical_out, never rejected; what an admin allowed on one tournament with a reason, through information_out.
    Returns (is_valid, blocking violations).
    """
    detail = validate_schedule_state_detailed(schedule_dict, students, coaches, config)
    if historical_out is not None:
        historical_out.extend(detail["historical"])
    if information_out is not None:
        information_out.extend(detail["information"])
    return (detail["is_valid"], detail["violations"])

def recompute_schedule_outputs(
    schedule_dict: Dict[str, Any],
    students: List[Dict[str, Any]],
    coaches: List[Dict[str, Any]],
    config: SystemConfig
):
    """
    Atomically recalculates Output 1 (Coach Communication Schedule) and Output 3 (Accountability / Attention Report)
    after any valid manual modification.
    Strictly guarantees invariants:
    - scheduled_classes + remaining_classes == required_classes for 100% of students.
    - total_students_considered == successfully_scheduled_students + unscheduled_students_count.
    """
    classes = schedule_dict.get("scheduled_classes", [])

    # Sort classes chronologically
    classes.sort(key=lambda c: (parse_time_slot_sort_key(c.get("date", ""), c.get("time_slot", "")), c.get("coach_name", "")))
    schedule_dict["scheduled_classes"] = classes

    # 1. Recalculate Output 1: Coach Communication Slots
    coach_schedule_map = {}
    for s_cls in classes:
        c_name = s_cls.get("coach_name")
        if c_name and c_name != "Unassigned":
            key = f"{s_cls['date']}||{s_cls['day']}||{s_cls['time_slot']}"
            if key not in coach_schedule_map:
                coach_schedule_map[key] = []
            if c_name not in coach_schedule_map[key]:
                coach_schedule_map[key].append(c_name)

    updated_coach_slots = []
    sorted_items = sorted(coach_schedule_map.items(), key=lambda x: parse_time_slot_sort_key(x[0].split("||")[0], x[0].split("||")[2]))
    for k, coaches_list in sorted_items:
        dt, dy, ts = k.split("||")
        updated_coach_slots.append({
            "date": dt,
            "day": dy,
            "time_slot": ts,
            "coaches": coaches_list
        })
    schedule_dict["coach_schedule"] = updated_coach_slots

    # 2. Recalculate Output 3: Student Accountability Report
    sch_counts = {s["student_id"]: 0 for s in students}
    sch_name_counts = {s["student_name"].strip().lower(): 0 for s in students}
    for cls in classes:
        for sid in cls.get("student_ids", []):
            sch_counts[sid] = sch_counts.get(sid, 0) + 1
        for sname in cls.get("student_names", []):
            clean_n = sname.strip().lower()
            sch_name_counts[clean_n] = sch_name_counts.get(clean_n, 0) + 1

    unscheduled_records = []
    fully_scheduled_count = 0
    unscheduled_count = 0

    existing_reasons = {r["student_id"]: r.get("failure_reason") for r in schedule_dict.get("unscheduled_records", [])}

    # In a generated month an existing student's month count is their recurring pattern's dates (dynamic quota)
    s_str, e_str = schedule_dict.get("start_date", ""), schedule_dict.get("end_date", "")
    recurring_quota = {}
    if s_str and e_str and not _is_protected_range(s_str, e_str):
        recurring_quota = _recurring_allowance([s["student_id"] for s in students], s_str, e_str)

    for s in students:
        s_id = s["student_id"]
        req = recurring_quota.get(s_id, s.get("required_classes", 8))
        sch = sch_counts.get(s_id, 0)
        if sch == 0 and s["student_name"].strip().lower() in sch_name_counts:
            sch = sch_name_counts[s["student_name"].strip().lower()]
        rem = max(0, req - sch)

        if rem > 0:
            unscheduled_count += 1
            reason = existing_reasons.get(s_id)
            if not reason or "Manual removal" in reason:
                if sch > 0:
                    reason = f"Partially scheduled ({sch}/{req} classes). Needs {rem} additional class session(s)."
                else:
                    reason = "Unscheduled. Needs class assignment."

            pref_days = [
                f"{d}: {s.get(f'{d[:3].lower()}_pref', 'No Preference')}"
                for d in ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
                if s.get(f"{d[:3].lower()}_pref") != "Not Available"
            ]

            unscheduled_records.append({
                "student_id": s_id,
                "student_name": s["student_name"],
                "student_level": s["student_level"],
                "batch_type": s["batch_type"],
                "preferred_days": ", ".join(pref_days) if pref_days else "Flexible",
                "preferred_time": s.get("mon_pref") or "Flexible",
                "required_classes": req,
                "scheduled_classes": sch,
                "remaining_classes": rem,
                "failure_reason": reason,
                "details": f"Needs {rem} more class(es) to complete monthly requirement"
            })
        else:
            fully_scheduled_count += 1

    schedule_dict["unscheduled_records"] = unscheduled_records
    schedule_dict["unscheduled_students_count"] = unscheduled_count
    schedule_dict["successfully_scheduled_students"] = fully_scheduled_count
    schedule_dict["total_students_considered"] = len(students)
    schedule_dict["accountability_passed"] = (len(students) == fully_scheduled_count + unscheduled_count)


def execute_transactional_mutation(
    original_schedule: Dict[str, Any],
    students: List[Dict[str, Any]],
    coaches: List[Dict[str, Any]],
    config: SystemConfig,
    mutation_fn
) -> Dict[str, Any]:
    """
    Applies the proposed mutation to a temporary schedule state first,
    runs authoritative validation on the complete resulting state,
    recomputes outputs, and returns the valid mutated state.
    Raises HTTPException(status_code=400, detail=...) if the mutation introduces or worsens a hard constraint
    violation (a new or edited class breaking a rule), ensuring no partial or invalid state is ever saved.
    Problems already present before the edit (e.g. historical ones kept from the uploaded schedule) are
    reported by the validator but do not block an unrelated edit.
    """
    before = {f["key"]: f["value"] for f in collect_schedule_findings(original_schedule, students, coaches, config)}

    temp_schedule = copy.deepcopy(original_schedule)
    mutation_fn(temp_schedule)

    after = collect_schedule_findings(temp_schedule, students, coaches, config)
    blocking = [
        f for f in after
        if not f["historical"] and not f["information"] and (f["key"] not in before or f["value"] > before[f["key"]])
    ]
    if blocking:
        raise HTTPException(
            status_code=400,
            detail=f"Hard constraint violation: {blocking[0]['message']}"
        )

    recompute_schedule_outputs(temp_schedule, students, coaches, config)
    return temp_schedule

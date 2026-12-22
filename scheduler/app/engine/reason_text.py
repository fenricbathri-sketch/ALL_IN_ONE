"""
Plain-words text for every internal code the scheduling engine uses, so the admin never sees a raw code.
Codes stay in API responses (in "details" folds); these sentences are what the page shows.
"""
from typing import Any, Dict, Iterable, List, Optional, Tuple

# Why a class could not be offered (rejection codes from the feasibility checks)
REJECTION_TEXT: Dict[str, str] = {
    "tournament_rule": "Tournament classes are planned separately",
    "sunday_tournament_student": "Sunday is their tournament day",
    "no_regular_classes": "The academy has no regular classes that day",
    "batch_type_mismatch": "Different batch type (batch types never mix)",
    "individual_alone": "{one_on_one} students always have their own class",
    "level_mismatch": "Class is 2 or more levels away",
    "basic1_isolation": "This level never shares a class with another level",
    "level_unknown": "Level not set",
    "batch_type_unknown": "Batch type not set",
    "full": "Class is full",
    "class_already_that_day": "Already has a class that day",
    "student_unavailable": "Student is not free then",
    "slot_not_permitted": "Permission-only time (needs your OK)",
    "outside_hours": "Outside academy hours",
    "coordinator_never_teaches": "This coach runs tournaments only",
    "coach_not_qualified": "Coach doesn't teach this level",
    "coach_inactive": "Coach is inactive",
    "coach_not_registered": "Coach is not on the coach list",
    "coach_unavailable": "Coach already has a class then",
    "coach_window_or_cap": "Coach is not working then / full that day",
    "DATE_NOT_AVAILABLE": "Date has passed, is before the start date, or is on a break",
    "no_dates_left": "No class days left this month",
    "holiday": "A declared holiday or the coach's leave that day",
    "seat_free_that_day": "A batch has a free seat that day, so no new class is opened",
    "class_too_small": "This batch type starts no class under its smallest size",
}

# Attention issue categories (app/outputs/attention_issues.py) as short titles
CATEGORY_TEXT: Dict[str, str] = {
    "NO_CLASSES": "No classes this month",
    "UNPLACED_STUDENT": "Missing classes",
    "NO_VALID_SLOT": "No free class at their times",
    "QUOTA_NOT_GIVEN": "Monthly classes not set",
    "LEVEL_UNKNOWN": "Level not set",
    "BATCH_TYPE_UNKNOWN": "Batch type not set",
    "BATCH_TYPE_MISMATCH": "In a batch of a different type",
    "TOURNAMENT_REQUIRED": "Needs a tournament place",
    "COACH_INACTIVE": "Coach removed — classes need a new coach",
    "COACH_UNAVAILABLE": "Coach is off that day but has classes",
    "COORDINATOR_TEACHING": "Tournament-only coach on a regular class",
    "OVER_CAPACITY": "Class is over capacity",
    "FREE_TIMES_MISSING": "Free times missing",
    "COACH_OVERLAP": "Coach booked twice at once",
    "STUDENT_DOUBLE_BOOKED": "Two classes on one day",
    "ENDS_AFTER_HOURS": "Class ends after closing time",
    "TOURNAMENT_COACH": "Coach can't run tournaments",
    "TOURNAMENT_INELIGIBLE": "Student not eligible for this tournament",
    "BATCH_TYPE_MIXED": "Batch types mixed in one class",
    "LEVEL_GAP": "Levels 2+ apart in one class",
    "BASIC1_MIXED": "A kept-apart level shares a class",
    "COACH_NOT_QUALIFIED": "Coach not listed for this level",
    "ONE_OFF_CLASS": "One-off class",
    "COACH_NOT_SET_UP": "Coach has no levels or hours yet",
    "COACH_OVER_MONTHLY_MAX": "Coach above their monthly number",
    "INACTIVE_STUDENT_SCHEDULED": "Archived student still has classes",
    "STALE_BASELINE": "Month built from old data",
    "BREAK_RESUME_DUE": "Break ending — confirm return",
    "ON_BREAK": "On a break",
    "BASELINE_EXCEPTION": "Note from the uploaded schedule",
}


def type_words(text: str, config: Optional[Any] = None) -> str:
    """
    A sentence of a fixed table with the academy's own batch types in it (the Clevermate standard in brackets):
    {main} (Group), {one_on_one} (Individual), {shared} (Group/Squad), {shared_types} (Group / Squad),
    {types_and} / {types_or} (Individual, Squad and / or Group); {week} the academy's week (Monday to Sunday).
    """
    if "{" not in text:
        return text
    from app.config import WEEKDAY_NAMES, active_config, batch_type_label, batch_type_rank, class_words, is_one_on_one, main_batch_type
    from app.engine import weeks
    cfg = config or active_config()
    codes = sorted(cfg.batch_types, key=lambda c: batch_type_rank(c, cfg))
    shared, names = [c for c in codes if not is_one_on_one(c, cfg)], [batch_type_label(c, cfg) for c in reversed(codes)]
    return class_words(text.format(
                       main=batch_type_label(main_batch_type(cfg), cfg),
                       one_on_one=" / ".join(batch_type_label(c, cfg) for c in codes if c not in shared) or "One-on-one",
                       shared="/".join(batch_type_label(c, cfg) for c in shared), shared_types=" / ".join(batch_type_label(c, cfg) for c in shared),
                       types_and=join_words(names), types_or=join_words(names, "or"),
                       week=f"{WEEKDAY_NAMES[weeks.starts_on(cfg)]} to {weeks.last_weekday(cfg)}"))


def rejection_text(code: str) -> str:
    return type_words(REJECTION_TEXT.get(code, code.replace("_", " ").capitalize()))


def category_text(category: str) -> str:
    return CATEGORY_TEXT.get(category, category.replace("_", " ").capitalize())


def batch_type_word(bt: str) -> str:
    """The academy's own name for a batch type (settings), e.g. L -> "Squad"; T is "Tournament" unless the academy has a type T."""
    from app.config import batch_type_label, normalize_batch_type
    if str(bt or "").upper() == "T" and not normalize_batch_type(bt):
        return "Tournament"
    return batch_type_label(bt)


def class_too_small_text(bt: str, config: Optional[Any] = None) -> str:
    """Why no class was opened for a student whose batch type starts none under its minimum (under_size_policy 'block')."""
    from app.config import batch_type_config, batch_type_label, class_words
    return class_words(f"A new {batch_type_label(bt, config)} class starts only with {batch_type_config(bt, config).min_capacity} or more students, "
                       f"and not enough of them can come at the same time.")


def explain_rejections(counts: Dict[str, int], top: int = 0) -> List[Dict[str, object]]:
    """[{"code", "text", "count"}] most frequent first (ties by code), for the 'Details' fold; top=0 keeps all."""
    rows = sorted(((c, n) for c, n in (counts or {}).items() if n), key=lambda kv: (-kv[1], kv[0]))
    if top:
        rows = rows[:top]
    return [{"code": c, "text": rejection_text(c), "count": n} for c, n in rows]


def join_words(items: Iterable[str], last: str = "and") -> str:
    items = [i for i in items if i]
    if len(items) <= 1:
        return "".join(items)
    return f"{', '.join(items[:-1])} {last} {items[-1]}"


def short_day(day: str) -> str:
    return (day or "")[:3]


def weekly_pattern_text(slots: Iterable[Tuple[str, str]]) -> str:
    """[('Tuesday','06:00 PM'), ('Thursday','06:00 PM')] -> 'Tue & Thu, 6 PM'; mixed times listed per day."""
    order = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
    slots = sorted(set(slots), key=lambda s: (order.index(s[0]) if s[0] in order else 9, s[1]))
    if not slots:
        return ""
    times = {t for _, t in slots}
    if len(slots) == 1:
        return f"{short_day(slots[0][0])} {friendly_time(slots[0][1])}"
    if len(times) == 1:
        return f"{' & '.join(short_day(d) for d, _ in slots)}, {friendly_time(next(iter(times)))}"
    return ", ".join(f"{short_day(d)} {friendly_time(t)}" for d, t in slots)


def friendly_time(start: str) -> str:
    """'06:00 PM' -> '6:00 PM', '04:30 PM' -> '4:30 PM' (12-hour, always with minutes)."""
    s = str(start or "").strip()
    if not s:
        return s
    try:
        hm, ampm = s.split(" ")[:2]
        h, m = hm.split(":")
        return f"{int(h)}:{int(m):02d} {ampm.upper()}"
    except ValueError:
        return s


def ordinal(n: int) -> str:
    """1 -> '1st', 2 -> '2nd', 3 -> '3rd', 11 -> '11th', 22 -> '22nd'."""
    suffix = "th" if 11 <= n % 100 <= 13 else {1: "st", 2: "nd", 3: "rd"}.get(n % 10, "th")
    return f"{n}{suffix}"


def friendly_date(d_str: str) -> str:
    """'2026-11-02' -> '2nd Nov'."""
    from datetime import date
    try:
        d = date.fromisoformat(str(d_str)[:10])
    except ValueError:
        return str(d_str)
    return f"{ordinal(d.day)} {d.strftime('%b')}"


def friendly_when(d_str: str, start: str) -> str:
    """'2026-11-02', '07:00 PM' -> '2nd Nov – 7:00 PM' (date first, then the time)."""
    t = friendly_time(start)
    return f"{friendly_date(d_str)} – {t}" if t else friendly_date(d_str)


COACH_NEEDED = "Coach needed"      # a class whose coach was deleted or made inactive (owner 2026-12-21): in every schedule and download


def say_coach_needed(classes):
    """The classes for a download: one whose coach left says "Coach needed" where the coach's name stands."""
    return [dict(c, coach_name=COACH_NEEDED) if c.get("pending_coach_reassignment") else c for c in classes]


def coach_label(name: str) -> str:
    """Coach name with the designation: 'VINCE' -> 'COACH VINCE'; the coordinator is 'COORDINATOR HOPE'."""
    from app.config import canonical_coach_name, is_non_teaching_staff
    canon = canonical_coach_name(name)
    if not canon:
        return ""
    return f"{'COORDINATOR' if is_non_teaching_staff(canon) else 'COACH'} {canon}"

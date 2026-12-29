"""
The month's count of a student (owner 2026-12-21): the engine never gives a student more classes than their count; an admin may.

What counts: every class of the month, tournaments included, and the ones a holiday cancelled; a make-up ("C") does not (it
replaces a missed class). Read from the effective schedule's `student_schedules`, so every page has the same number.
"""
from typing import Any, Callable, Dict, List, Optional

SUGGESTED_SUBTYPES = ("normal_assignment", "repair")     # classes the engine proposed (Action Center, repairs); by hand = "manual", …
OWN = "own_monthly_classes"


def extra_seat(cls: Dict[str, Any], sid: str) -> bool:
    """A seat in an extra tournament (class kind, owner 2026-12-23): it never uses a class of the month. A make-up seat stays a make-up."""
    return bool((cls.get("tournament") or {}).get("extra")) and sid not in (cls.get("compensation_for") or {})


def counted(row: Dict[str, Any]) -> int:
    """The classes of the month that use the student's count: not make-ups, not extra tournaments (class kind, 2026-12-23)."""
    return (int(row.get("scheduled_classes") or 0) - int(row.get("compensation_classes") or 0) - int(row.get("extra_classes") or 0)
            + int(row.get("holiday_cancelled") or 0))


def counts_of(eff: Dict[str, Any]) -> Dict[str, Dict[str, Any]]:
    """{student_id: {"have", "of", "name"}} for the month."""
    return {s["student_id"]: {"have": counted(s), "of": int(s.get("required_classes") or 0), "name": s.get("student_name") or s["student_id"]}
            for s in eff.get("student_schedules") or []}


# SCH-02 (2026-12-23): who added a class. From 2026-12-23 every new record keeps `after.origin` ("engine", "by_hand",
# "manual"); before 2026-12-22 a class added by hand was saved as "normal_assignment" without `by_hand`, so a missing
# mark proves nothing. Old records are read only from what the code always saved: the fixed reasons of the hand-made
# paths below, and the change set the apply-many route keeps on each record (Action Center, Fix all, repairs). Anything
# else is "unknown": never set aside as one too many, listed for the admin to check. Nothing is ever re-written.
MANUAL_REASONS = ("Assigned student ", "Created class for student ", "Created custom scheduled class", "New class added by hand",
                  "One class placed from the Action Center")
ENGINE_REASONS = ("Accepted suggestion (Tier", "Accepted new slot suggestion", "New batch idea accepted", "placed by the engine",
                  "Action Center: fix all", "Waiting list:")


def origin_of(change: Dict[str, Any]) -> str:
    """'engine' (suggested by the engine, accepted by the admin), 'by_hand', 'unknown' (an old record with no evidence) or
    'other' (not an added class or seat, a make-up, a tournament, a permanent time)."""
    after = change.get("after") if isinstance(change.get("after"), dict) else {}
    if change.get("action_type") not in ("add", "add_student") or any(after.get(k) for k in ("compensation_for", "tournament", "permanent")):
        return "other"
    if after.get("by_hand"):
        return "by_hand"
    if after.get("origin"):
        return "engine" if after["origin"] == "engine" else "by_hand"
    if change.get("subtype") not in SUGGESTED_SUBTYPES:
        return "by_hand"
    reason = str(change.get("reason") or "")
    if reason.startswith(MANUAL_REASONS):
        return "by_hand"
    if "change_set" in after or change.get("subtype") == "repair" or any(r in reason for r in ENGINE_REASONS):
        return "engine"
    return "unknown"


def suggested_by_engine(change: Dict[str, Any]) -> bool:
    """A class the engine proposed and the admin accepted (not one added by hand, a make-up, a tournament or a permanent time)."""
    return origin_of(change) == "engine"


def above_count(eff: Dict[str, Any], more: Dict[str, int]) -> List[Dict[str, Any]]:
    """Who gets above their count with `more` classes each: [{"student_id", "name", "will_have", "of"}]. More than nobody: []."""
    counts = counts_of(eff)
    return [{"student_id": sid, "name": counts[sid]["name"], "will_have": counts[sid]["have"] + n, "of": counts[sid]["of"]}
            for sid, n in more.items() if n > 0 and sid in counts and counts[sid]["have"] + n > counts[sid]["of"]]


def more_classes(ops: List[Dict[str, Any]], eff: Dict[str, Any],
                 schedule_of: Optional[Callable[[str], Dict[str, Any]]] = None) -> Dict[str, int]:
    """
    How many classes more (or fewer) these apply-many ops give each student in the month of `eff`.

    SCH-03 (2026-12-23): seat by seat, on the month as the earlier ops leave it, the way `counted` reads the effective schedule:
    a make-up seat ("C", `compensation_for`) never counted, so adding or removing one changes nothing; a class a holiday cancels
    still counts; a tournament counts like any class (owner 2026-12-21); a student already in the class gains nothing and one no
    longer in it loses nothing; a move counts in the month it leaves and in the month it reaches (a class moved to another month
    is an added class there, its make-up marks not carried, as `_build_move` saves it). `schedule_of` finds the class a move
    brings in from another month; without it such a move counts nothing here.
    """
    month = eff.get("month")

    def roster_map(e: Dict[str, Any]) -> Dict[Any, Dict[str, Any]]:
        return {c.get("class_id"): {"ids": [str(x) for x in c.get("student_ids") or []],
                                    "comp": {str(k) for k in (c.get("compensation_for") or {})}}
                for c in e.get("scheduled_classes") or []}

    def to_month_of(op: Dict[str, Any]) -> str:
        op_month = str(op.get("month") or op.get("date") or "")[:7]
        if op.get("op") == "move_class":
            return str(op.get("to_date") or "")[:7] or op_month
        return str(op.get("to_month") or op_month) if op.get("op") == "move_student" else op_month

    # Months a move brings a class or a seat in from: projected too, op by op (gate review 2026-12-23: the moved class arrives
    # with the roster the earlier ops leave it, as `_build_move` builds it from `prior`). No such move: no other month is read.
    sources = {str(op.get("month") or op.get("date") or "")[:7] for op in ops
               if op.get("op") in ("move_class", "move_student") and to_month_of(op) == month
               and str(op.get("month") or op.get("date") or "")[:7] != month}
    states: Dict[str, Dict[Any, Dict[str, Any]]] = {month: roster_map(eff)}
    for m in sources:
        try:
            states[m] = roster_map(schedule_of(m)) if schedule_of else {}
        except Exception:
            states[m] = {}
    out: Dict[str, int] = {}

    def step(m: str, sid: str, n: int) -> None:
        if m == month:
            out[sid] = out.get(sid, 0) + n

    def join(m: str, cid: Any, sids: List[str], comp: set) -> None:
        if m not in states:
            return
        r = states[m].setdefault(cid, {"ids": [], "comp": set()})
        for s in sids:
            if s in r["ids"]:
                continue
            r["ids"].append(s)
            if s in comp:
                r["comp"].add(s)
            else:
                step(m, s, 1)

    def leave(m: str, cid: Any, sids: Optional[List[str]] = None) -> List[str]:
        r = states.get(m, {}).get(cid)
        if not r:
            return []
        gone = [s for s in (list(r["ids"]) if sids is None else sids) if s in r["ids"]]
        for s in gone:
            if s not in r["comp"]:
                step(m, s, -1)
            r["ids"].remove(s)
            r["comp"].discard(s)
        return gone

    for op in ops:
        kind = op.get("op")
        op_month = str(op.get("month") or op.get("date") or "")[:7]
        sids = [str(x) for x in op.get("student_ids") or []]
        comp = {str(k) for k in (op.get("compensation_for") or {})}
        if kind == "add_class":
            join(str(op.get("date") or op_month)[:7], ("new", id(op)), sids, comp)
        elif kind == "add_student":
            join(op_month, op.get("class_id"), sids, comp)
        elif kind == "remove_student":
            leave(op_month, op.get("class_id"), sids)
        elif kind == "delete_class":
            if op.get("holiday"):
                states.get(op_month, {}).pop(op.get("class_id"), None)    # cancelled by a holiday: its classes still count
            else:
                leave(op_month, op.get("class_id"))
        elif kind == "move_class":
            to_month = to_month_of(op)
            if to_month != op_month:                                  # same month: the class keeps its seats
                moved = leave(op_month, op.get("class_id"))
                join(to_month, ("moved", id(op)), moved, set())       # an added class there, no make-up marks
        elif kind == "move_student":
            sid = str(op.get("student_id") or "")
            leave(op_month, op.get("from_class_id"), [sid])
            join(to_month_of(op), op.get("to_class_id"), [sid], set())  # saved as a plain add_student (`_build_move_student`)
    return out


def engine_above_count(ops: List[Dict[str, Any]], schedule_of: Callable[[str], Dict[str, Any]]) -> Optional[str]:
    """Classes the engine suggests ("within_count") never take a student above the count: the sentence when they would."""
    if not any(op.get("within_count") for op in ops):
        return None
    for month in sorted({str(op.get("month") or op.get("date") or "")[:7] for op in ops if op.get("within_count")}):
        eff = schedule_of(month)
        for c in above_count(eff, more_classes(ops, eff, schedule_of)):
            return (f"{c['name']} has {counts_of(eff)[c['student_id']]['have']} of {c['of']} classes this month: these suggested classes would "
                    f"make it {c['will_have']}. Nothing was saved. Refresh the Action Center; an extra class can be added by hand.")
    return None


def by_hand_above_count(ops: List[Dict[str, Any]], schedule_of: Callable[[str], Dict[str, Any]]) -> List[Dict[str, Any]]:
    """The preview of classes placed by hand ("by_hand"): who gets above their count. Nothing is refused, the page says so first."""
    months = sorted({str(op.get("month") or op.get("date") or "")[:7] for op in ops if op.get("by_hand")})
    return [c for month in months for eff in [schedule_of(month)] for c in above_count(eff, more_classes(ops, eff, schedule_of))]


def above_by_hand(eff: Dict[str, Any], class_id: Optional[str], student_ids: List[str]) -> List[Dict[str, Any]]:
    """
    A class the admin adds or fills by hand is allowed above the count (owner 2026-12-21), the page only says so first
    ("13 of 12"): who gets above it when this class has these students. Those already in the class get nothing more.
    """
    there = next((c.get("student_ids") or [] for c in eff.get("scheduled_classes") or [] if class_id and c.get("class_id") == class_id), [])
    return above_count(eff, {sid: 1 for sid in student_ids if sid not in there})


def type_counts(config: Any) -> Dict[str, Optional[int]]:
    """{engine code: its own monthly number}; {} unless the academy has a fixed number for each batch type."""
    if getattr(config, "quota_mode", "dynamic") != "fixed":
        return {}
    types = {**(getattr(config, "hidden_batch_types", None) or {}), **(getattr(config, "batch_types", None) or {})}
    return {code: b.monthly_quota for code, b in types.items() if b.monthly_quota}


def built_number(student: Dict[str, Any], built: Dict[str, Any], month: str, this_month: str,
                 per_type: Optional[Dict[str, Optional[int]]] = None) -> Optional[int]:
    """
    The count a build gave this student for `month`, or None when the student's own details decide now: from this month on a new
    own count (or none any more) and a new start date work at once (owner 2026-12-21), and so does another batch type with another
    number (`type_counts`); a month that is over keeps its number.
    """
    number = built.get("dynamic_quota")
    if number is None or month < this_month:
        return number
    if student.get(OWN) != built.get(OWN):
        return None
    if per_type and not student.get(OWN) and per_type.get(student.get("batch_type")) != per_type.get(built.get("batch_type")):
        return None
    if str(student.get("start_date") or "")[:10] != str(built.get("start_date") or "")[:10]:
        started = [str(x.get("start_date") or "")[:7] for x in (student, built)]
        return None if month in started else number
    return number


def over_count(eff: Dict[str, Any], today: str) -> List[Dict[str, Any]]:
    """Students with more classes than their count, with their upcoming classes (the admin picks which go), for the Action Center."""
    out = []
    for s in eff.get("student_schedules") or []:
        have, of = counted(s), int(s.get("required_classes") or 0)
        ahead = [c for c in s.get("classes") or [] if str(c.get("date")) >= today and s["student_id"] not in (c.get("compensation_for") or {})]
        if have > of and ahead:
            out.append({"student_id": s["student_id"], "student_name": s.get("student_name") or s["student_id"], "have": have, "of": of,
                        "over": have - of, "classes": sorted(({"class_id": c.get("class_id"), "date": c.get("date"), "time": c.get("time_slot"),
                                                               "coach": c.get("coach_name")} for c in ahead), key=lambda c: (c["date"], c["time"]))})
    return out

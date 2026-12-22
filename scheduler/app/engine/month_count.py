"""
The month's count of a student (owner 2026-12-21): the engine never gives a student more classes than their count; an admin may.

What counts: every class of the month, tournaments included, and the ones a holiday cancelled; a make-up ("C") does not (it
replaces a missed class). Read from the effective schedule's `student_schedules`, so every page has the same number.
"""
from typing import Any, Callable, Dict, List, Optional

SUGGESTED_SUBTYPES = ("normal_assignment", "repair")     # classes the engine proposed (Action Center, repairs); by hand = "manual", …
OWN = "own_monthly_classes"


def counted(row: Dict[str, Any]) -> int:
    return int(row.get("scheduled_classes") or 0) - int(row.get("compensation_classes") or 0) + int(row.get("holiday_cancelled") or 0)


def counts_of(eff: Dict[str, Any]) -> Dict[str, Dict[str, Any]]:
    """{student_id: {"have", "of", "name"}} for the month."""
    return {s["student_id"]: {"have": counted(s), "of": int(s.get("required_classes") or 0), "name": s.get("student_name") or s["student_id"]}
            for s in eff.get("student_schedules") or []}


def suggested_by_engine(change: Dict[str, Any]) -> bool:
    """A class the engine proposed and the admin accepted (not one added by hand, a make-up, a tournament or a permanent time)."""
    after = change.get("after") if isinstance(change.get("after"), dict) else {}
    return (change.get("action_type") in ("add", "add_student") and change.get("subtype") in SUGGESTED_SUBTYPES
            and not any(after.get(k) for k in ("by_hand", "compensation_for", "tournament", "permanent")))


def above_count(eff: Dict[str, Any], more: Dict[str, int]) -> List[Dict[str, Any]]:
    """Who gets above their count with `more` classes each: [{"student_id", "name", "will_have", "of"}]. More than nobody: []."""
    counts = counts_of(eff)
    return [{"student_id": sid, "name": counts[sid]["name"], "will_have": counts[sid]["have"] + n, "of": counts[sid]["of"]}
            for sid, n in more.items() if n > 0 and sid in counts and counts[sid]["have"] + n > counts[sid]["of"]]


def more_classes(ops: List[Dict[str, Any]], eff: Dict[str, Any]) -> Dict[str, int]:
    """How many classes more (or fewer) these apply-many ops give each student in the month of `eff`; make-ups count nothing."""
    members = {c.get("class_id"): c.get("student_ids") or [] for c in eff.get("scheduled_classes") or []}
    out: Dict[str, int] = {}
    for op in ops:
        month = str(op.get("month") or op.get("date") or "")[:7]
        if month != eff.get("month"):
            continue
        kind, step = op.get("op"), 0
        sids = [str(x) for x in op.get("student_ids") or []]
        if kind in ("add_class", "add_student") and not op.get("tournament"):
            step, sids = 1, [s for s in sids if s not in (op.get("compensation_for") or {})]
        elif kind == "remove_student":
            step = -1
        elif kind == "delete_class":
            step, sids = -1, list(members.get(op.get("class_id"), []))
        for sid in sids if step else []:
            out[sid] = out.get(sid, 0) + step
    return out


def engine_above_count(ops: List[Dict[str, Any]], schedule_of: Callable[[str], Dict[str, Any]]) -> Optional[str]:
    """Classes the engine suggests ("within_count") never take a student above the count: the sentence when they would."""
    if not any(op.get("within_count") for op in ops):
        return None
    for month in sorted({str(op.get("month") or op.get("date") or "")[:7] for op in ops if op.get("within_count")}):
        eff = schedule_of(month)
        for c in above_count(eff, more_classes(ops, eff)):
            return (f"{c['name']} has {counts_of(eff)[c['student_id']]['have']} of {c['of']} classes this month: these suggested classes would "
                    f"make it {c['will_have']}. Nothing was saved. Refresh the Action Center; an extra class can be added by hand.")
    return None


def by_hand_above_count(ops: List[Dict[str, Any]], schedule_of: Callable[[str], Dict[str, Any]]) -> List[Dict[str, Any]]:
    """The preview of classes placed by hand ("by_hand"): who gets above their count. Nothing is refused, the page says so first."""
    months = sorted({str(op.get("month") or op.get("date") or "")[:7] for op in ops if op.get("by_hand")})
    return [c for month in months for eff in [schedule_of(month)] for c in above_count(eff, more_classes(ops, eff))]


def above_by_hand(eff: Dict[str, Any], class_id: Optional[str], student_ids: List[str]) -> List[Dict[str, Any]]:
    """
    A class the admin adds or fills by hand is allowed above the count (owner 2026-12-21), the page only says so first
    ("13 of 12"): who gets above it when this class has these students. Those already in the class get nothing more.
    """
    there = next((c.get("student_ids") or [] for c in eff.get("scheduled_classes") or [] if class_id and c.get("class_id") == class_id), [])
    return above_count(eff, {sid: 1 for sid in student_ids if sid not in there})


def built_number(student: Dict[str, Any], built: Dict[str, Any], month: str, this_month: str) -> Optional[int]:
    """
    The count a build gave this student for `month`, or None when the student's own details decide now: from this month on a new
    own count (or none any more) and a new start date work at once (owner 2026-12-21); a month that is over keeps its number.
    """
    number = built.get("dynamic_quota")
    if number is None or month < this_month:
        return number
    if student.get(OWN) != built.get(OWN):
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

"""
What an Undo would bring back (review 2026-12-24, docs/features/15_class_kind.md §7a).

Undo switches saved changes off, so a class returns to where it was, whatever was saved since. A person in two classes at one time is never
saved; it must not come back through an Undo either: a class moved from 6 PM to 4 PM, a second class given at 6 PM, and the move undone would
be two classes at 6 PM. The month without the changes is built and only the classes that differ from now are checked, so an uploaded schedule
that already has such a pair never stops an Undo of something else.
"""
from typing import Any, Dict, Iterable, List

from app.engine.rule_engine import get_coach_reference, resolve_coach_canonical_name, validate_all_rules_for_occurrence


def _place(c: Dict[str, Any]) -> tuple:
    return c.get("date"), c.get("time_slot"), resolve_coach_canonical_name(c.get("coach_name", "")), tuple(sorted(c.get("student_ids") or []))


def _never(cls: Dict[str, Any], classes: List[Dict[str, Any]], students: Dict[str, Any]) -> List[str]:
    """What is wrong with a class that no reason can make right (a student or a coach in two places at once)."""
    others = [c for c in classes if c is not cls and c.get("class_id") != cls.get("class_id")]
    return [v["reason"] for v in validate_all_rules_for_occurrence(cls, others, students, get_coach_reference(), is_tournament=bool(cls.get("is_tournament")))
            if v["severity"] == "hard" and not v["overridable"]]


def clashes_after_undo(exception_ids: Iterable[str], months: Iterable[str]) -> List[str]:
    """One sentence for each student or coach who would be in two classes at one time once these changes are undone (read only)."""
    import app.main as m
    from app.engine.effective_schedule_service import _build_effective_schedule, get_effective_schedule_shared
    m.ensure_active_data(max_age_s=5.0)
    students = {s["student_id"]: s for s in m.ACTIVE_DATA.get("students", [])}
    ids, found = set(exception_ids), []
    for month in sorted(set(months)):
        now = get_effective_schedule_shared(month).get("scheduled_classes") or []
        then = _build_effective_schedule(month, without=ids).get("scheduled_classes") or []
        by_id = {c.get("class_id"): c for c in now}
        for c in then:
            was = by_id.get(c.get("class_id"))
            if was is not None and _place(was) == _place(c):
                continue
            already = set(_never(was, now, students)) if was is not None else set()
            found += [text for text in _never(c, then, students) if text not in already]
    return list(dict.fromkeys(found))


def refuse_a_clash(exception_ids: Iterable[str], months: Iterable[str]) -> None:
    """409 when undoing these changes would put somebody in two classes at one time. Nothing is changed."""
    from fastapi import HTTPException
    found = clashes_after_undo(exception_ids, months)
    if found:
        more = f" (and {len(found) - 3} more)" if len(found) > 3 else ""
        raise HTTPException(status_code=409, detail=f"Can't undo: {' '.join(found[:3])}{more} Move or cancel that class first. Nothing was changed.")

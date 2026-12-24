"""
Deleted classes (MASTER_ENGINEERING_PROMPT A2 / A3 / A5, docs/fixes/PLAN_MASTER_2026-12-13.md Phase 3).

A class delete is an exception record (`action_type = 'delete'`) whose `before` holds the class as it was: class id,
date, start, coach, students, level, batch type and name. This module is the one place that lists them and restores them:

  * list_deleted_classes(month)  every class an Admin deleted that can come back — active delete records, except the
    ones another feature owns and undoes itself (a holiday, a tournament day, a change set's own delete such as a
    make-up removal) and the empty class a move left behind. Each row carries its snapshot and, for an upcoming class,
    what would stop a restore now.
  * restore_deleted_class(id)    brings it back exactly: the delete record is reverted, so the class returns with its
    id, coach, date, time and students (the records before the delete still apply). Before anything is saved the rule
    book checks the snapshot against the month as it is now:
        - the coach busy then / on leave / gone, the academy closed, the day passed → refused (nothing saved)
        - a student who now has another class that day, is on a break or has not started → listed; the Admin restores
          without them (`drop_student_ids`) or not at all — a student is never dropped silently. Another class at another
          time does not count when an admin approved the two with a reason (owner 2026-12-24, Q134), nor a regular class
          beside a tournament (docs/features/15)
    Idempotent: a second restore of the same record is refused ("already restored"). The revert, the removals and the
    audit row are one transaction (storage.save_exception_records_db). Quotas, completion and the Action Center follow
    on the next read (they are worked out from the live month).
"""
from datetime import datetime
from typing import Any, Dict, List, Optional
import uuid

from app.engine import clock
from app.config import canonical_coach_name

# Change sets whose deletes are undone through their own change set (holidays, tournaments, make-ups …)
LISTED_CHANGE_SETS = ("class_delete",)
# Rules that stop the whole class coming back (the slot / the coach / the day)
CLASS_BLOCKERS = ("COACH_NO_OVERLAP", "COACH_ON_LEAVE", "COACH_ACTIVE", "ACADEMY_CLOSED", "PAST_CLASS")
# Rules that stop one student coming back with it
STUDENT_BLOCKERS = ("STUDENT_ONE_A_DAY", "STUDENT_ON_BREAK", "STUDENT_ACTIVE_DATES")
SKIP = ("STUDENT_MONTHLY_COUNT", "PUBLISHED_MONTH")


class RestoreError(Exception):
    def __init__(self, status: int, message: str, conflicts: Optional[Dict[str, Any]] = None):
        super().__init__(message)
        self.status, self.message, self.conflicts = status, message, conflicts or {}


def _m():
    import app.main as m
    return m


def is_listed_delete(rec: Dict[str, Any]) -> bool:
    """An Admin's own class delete (not a holiday, a tournament day, a move's empty class or another change set's delete)."""
    if rec.get("action_type") != "delete" or rec.get("status") != "active":
        return False
    after = rec.get("after") or {}
    if after.get("holiday") or after.get("moved_to") or after.get("moved_to_class") or after.get("cancel_reason") == "tournament_conversion":
        return False
    if "(moved to " in str(rec.get("reason") or ""):        # a cross-month move's companion saved before `moved_to` existed
        return False
    kind = (after.get("change_set") or {}).get("kind")
    return not kind or kind in LISTED_CHANGE_SETS


def _snapshot(rec: Dict[str, Any]) -> Dict[str, Any]:
    b = dict(rec.get("before") or {})
    return {
        "class_id": b.get("class_id") or rec.get("class_id"),
        "date": str(b.get("date") or rec.get("date") or "")[:10],
        "time_slot": b.get("time_slot") or rec.get("start_time"),
        "coach_name": canonical_coach_name(b.get("coach_name") or rec.get("coach_id") or ""),
        "student_ids": [str(x) for x in (b.get("student_ids") or rec.get("affected_student_ids") or [])],
        "student_level": b.get("student_level"),
        "batch_type": b.get("batch_type"),
        "batch_name": b.get("batch_name"),
        "is_tournament": bool(b.get("tournament") or b.get("is_tournament")),
    }


def _another_class(sid: str, cls: Dict[str, Any], classes: List[Dict[str, Any]], approved: Dict[str, set], config: Any) -> Optional[str]:
    """Why the student's other class that day stops this one from coming back (None = it does not)."""
    from app.engine.rule_engine import _extra_pair, class_at_the_same_time, parse_time_to_minutes
    at_once = class_at_the_same_time(cls, sid, classes, config)
    if at_once:
        return f"{sid} is in another class at the same time on {cls['date']} ({at_once.get('time_slot')})."
    t = cls.get("tournament") or {}
    start, minutes = parse_time_to_minutes(cls.get("time_slot") or ""), int(t.get("duration_minutes") or config.class_duration_minutes)
    for o in classes:
        if str(o.get("date"))[:10] == cls["date"] and sid in (o.get("student_ids") or []) and o.get("class_id") != cls["class_id"] \
                and not _extra_pair(bool(t) or cls["is_tournament"], start, minutes, o, config) \
                and not any(sid in approved.get(str(x), ()) for x in (cls["class_id"], o.get("class_id"))):
            return f"{sid} already has a class on {cls['date']} ({o.get('time_slot')})."
    return None


def _conflicts(snap: Dict[str, Any], month: str, rec: Dict[str, Any]) -> Dict[str, Any]:
    """What the month as it is now says about the snapshot coming back (read-only)."""
    from app.engine import clock
    from app.engine.clashing_changes import approved_second_classes
    from app.storage.database import get_exception_records_db
    from app.engine.closures import only_on_break
    from app.engine_v2.rules import check, context_for_month, placement_for_class
    m = _m()
    today = clock.today()
    if snap["date"] < today.isoformat():
        return {"class": ["That day has passed: a past class is not brought back."], "students": {}, "notes": []}
    eff = m.get_effective_schedule(month)
    classes = eff.get("scheduled_classes", [])
    students = {s["student_id"]: s for s in m.ACTIVE_DATA.get("students", [])}
    ctx = context_for_month(m.CURRENT_CONFIG, classes, students.values(), m.ACTIVE_DATA.get("coaches", []), today=today,
                            protected_months=(), mode="manual")
    known = [x for x in snap["student_ids"] if x in students]
    gone = [x for x in snap["student_ids"] if x not in students]
    cls = dict(snap, student_ids=[], class_id=snap["class_id"], tournament=(rec.get("before") or {}).get("tournament"))
    approved = approved_second_classes(get_exception_records_db(month, status="active"))
    found = [v for v in check(ctx, placement_for_class(cls, students, known)) if v.kind == "hard" and v.rule_id not in SKIP]
    if only_on_break(snap["date"], snap["coach_name"], m.CURRENT_CONFIG):     # their own class comes back, to be handed over
        found = [v for v in found if v.rule_id != "COACH_ON_LEAVE"]
    blockers = list(dict.fromkeys(v.text for v in found if v.rule_id in CLASS_BLOCKERS))
    # The student rules stop at the first student they find: each student is checked on their own
    per_student: Dict[str, List[str]] = {}
    for sid in known:
        other = _another_class(sid, cls, classes, approved, m.CURRENT_CONFIG)
        texts = ([other] if other else []) + [
            v.text for v in check(ctx, placement_for_class(cls, students, [sid]), only=[r for r in STUDENT_BLOCKERS if r != "STUDENT_ONE_A_DAY"])
            if v.kind == "hard"]
        if texts:
            per_student[sid] = list(dict.fromkeys(texts))
    notes = list(dict.fromkeys(v.text for v in found if v.rule_id not in CLASS_BLOCKERS and v.rule_id not in STUDENT_BLOCKERS))
    if gone:
        notes.append(f"{len(gone)} student(s) are no longer current students and will not be in the class.")
    return {"class": blockers, "students": per_student, "notes": notes}


def _row(rec: Dict[str, Any], students: Dict[str, Dict[str, Any]], with_check: bool) -> Dict[str, Any]:
    snap = _snapshot(rec)
    row = {
        "exception_id": rec["id"], "month": rec.get("month"), **snap,
        "student_names": [(students.get(x) or {}).get("student_name") or x for x in snap["student_ids"]],
        "deleted_at": rec.get("created_at"), "deleted_by": rec.get("created_by"), "reason": rec.get("reason") or "",
    }
    if with_check:
        try:
            c = _conflicts(snap, rec["month"], rec)
            row.update(conflicts=c, restorable=not c["class"])
        except Exception as e:  # a row is still listed when the check cannot run
            row.update(conflicts={"class": [], "students": {}, "notes": [f"Could not check: {e}"]}, restorable=True)
    return row


def list_deleted_classes(month: str, with_check: bool = True) -> List[Dict[str, Any]]:
    from app.storage.database import get_exception_records_db
    m = _m()
    m.ensure_active_data(max_age_s=5.0)
    students = {s["student_id"]: s for s in m.ACTIVE_DATA.get("students", [])}
    rows = [_row(r, students, with_check) for r in get_exception_records_db(month, status="active") if is_listed_delete(r)]
    rows.sort(key=lambda r: (r["date"], r["time_slot"] or ""))
    return rows


def restore_deleted_class(exception_id: str, month: str, drop_student_ids: Optional[List[str]] = None, user: str = "Admin") -> Dict[str, Any]:
    from app.storage.database import AlreadyReverted, get_exception_records_db, save_exception_records_db
    m = _m()
    m.ensure_active_data(max_age_s=5.0)
    every = get_exception_records_db(month, status=None)
    rec = next((r for r in every if r["id"] == exception_id), None)
    if rec is None:
        raise RestoreError(404, "That deleted class is not in this month.")
    if rec.get("status") != "active":
        raise RestoreError(409, "This class was already restored.")
    if not is_listed_delete(rec):
        raise RestoreError(409, "This class was removed by a holiday, a tournament or another change: undo that change instead.")
    snap = _snapshot(rec)
    c = _conflicts(snap, month, rec)
    if c["class"]:
        raise RestoreError(409, "Not restored: " + " ".join(c["class"]) + " Nothing was changed.", c)
    drop = [str(x) for x in (drop_student_ids or []) if str(x) in snap["student_ids"]]
    clashing = [sid for sid in c["students"] if sid not in drop]
    if clashing:
        raise RestoreError(409, "Not restored: some students now clash (" + "; ".join(t for sid in clashing for t in c["students"][sid]) + "). "
                           "Restore it without them, or move their other class first. Nothing was changed.", c)
    now = clock.real_now().strftime("%Y-%m-%d %I:%M %p")
    removals = [{
        "id": f"EXC_{uuid.uuid4().hex[:8].upper()}", "month": month, "date": snap["date"], "start_time": snap["time_slot"],
        "coach_id": snap["coach_name"], "class_key": f"{snap['date']}||{snap['time_slot']}||{snap['coach_name']}", "class_id": snap["class_id"],
        "action_type": "remove_student", "affected_student_ids": [sid], "before": {"class_id": snap["class_id"], "date": snap["date"],
        "time_slot": snap["time_slot"], "coach_name": snap["coach_name"], "student_ids": snap["student_ids"]},
        "after": {"restored_without": sid, "restored_from": exception_id}, "subtype": "manual",
        "violated_rules": [], "reason": "Restored without this student (they now have another class)", "created_by": user or "Admin",
        "created_at": now, "status": "active", "version": 1,
    } for sid in drop]
    try:
        save_exception_records_db(removals, revert_ids=[exception_id], require_all_reverted=True, audit=dict(
            user=user or "Admin", action="RESTORE_DELETED_CLASS", entity_type="EXCEPTION_RECORD", entity_id=exception_id,
            before={"status": "active", "class": snap}, after={"status": "reverted", "without": drop}, violated_rules=[],
            source_page="Action Center → Deleted classes", month=month))
    except AlreadyReverted:
        raise RestoreError(409, "This class was already restored.")
    m.ScheduleEventBus.emit_change(month, dates=[snap["date"]], student_ids=snap["student_ids"], coach_ids=[snap["coach_name"]],
                                   class_ids=[snap["class_id"]])
    back = next((x for x in m.get_effective_schedule(month).get("scheduled_classes", []) if x.get("class_id") == snap["class_id"]
                 and str(x.get("date"))[:10] == snap["date"]), None)
    return {"status": "success", "restored": exception_id, "class": back, "without": drop, "notes": c["notes"]}

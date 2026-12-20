"""
Earlier changes that clash with a new month plan (owner 2026-12-20).

A Build saves a new plan for the month, but the changes made before it (Action Center "add a class", "add to a class",
Day planner edits) stay switched on and are replayed on top of it by the live view. Owner's rule: Build sets aside only
the changes that CLASH with the new plan, in one audited step; make-ups and every other change stay.

A change clashes when, from today on,
  • it gives a student a class on a day the plan already gives them one ("add" / "add_student"): a student never has two
    classes on one day, or
  • it no longer finds the class it was made for (it does nothing any more; "add_student", "remove_student"). A "delete"
    (holiday or cancelled class) is never set aside: a rebuild leaves holidays out, and the record still counts the class owed.
Days before today are history (attendance may be marked) and are never touched. Two changes that clash only with each
other are not the plan's doing: the Action Center shows them ("Two classes on one day") and the admin decides.

Left for the admin, never set aside here (review 2026-12-21), listed as `left`: a tournament (it is not a class, and its
record holds every player), a make-up (the Holidays / Absences records count it as booked), and a change shared with
students who do not clash (setting it aside would take their class away too). The Action Center still shows the clash.

Set aside = status 'reverted', the same as Undo and Versions → Use, so the record is kept and can be read later.
"""
from collections import Counter, defaultdict
from typing import Any, Dict, List, Optional, Tuple

from app.engine import clock
from app.engine.reason_text import friendly_date

GIVES_A_CLASS = ("add", "add_student")
AUDIT_ACTION = "SET_ASIDE_CLASHING_CHANGES"
LEFT_TEXT = {
    "tournament": "a tournament: not a class, left as it is",
    "make_up": "a make-up class: left for you to decide (the Action Center shows the clash)",
    "shared": "other students in this change do not clash: left for you to decide (the Action Center shows the clash)",
}


def _owned_elsewhere(e: Dict[str, Any]) -> Optional[str]:
    """Tournaments and make-ups belong to pages that keep their own records of them: never set aside here."""
    after = e.get("after") or {}
    if not isinstance(after, dict):
        return None
    if after.get("tournament"):
        return "tournament"
    if after.get("compensation_for"):
        return "make_up"
    return None


def classify_clashing_changes(month: str) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]]]:
    """(to set aside, left for the admin): the month's active changes that clash with its plan, oldest date first (read only)."""
    from app.engine.effective_schedule_service import _build_effective_schedule
    from app.storage.database import get_exception_records_db
    today = clock.today().isoformat()
    eff = _build_effective_schedule(month)      # fresh: never the cached view of the plan before the Build
    changes = {e["id"]: e for e in get_exception_records_db(month, status="active")}
    names: Dict[str, str] = {}
    for c in eff.get("scheduled_classes") or []:
        for sid, name in zip(c.get("student_ids") or [], c.get("student_names") or []):
            names[sid] = name
    who = lambda sids: ", ".join(names.get(s, s) for s in sids) or "A student"

    out: Dict[str, Dict[str, Any]] = {}
    unmatched = set(eff.get("unmatched_change_ids") or [])
    for cid in sorted(unmatched):
        e = changes.get(cid)
        d = str((e or {}).get("date") or "")
        if e and d >= today:
            sids = list(e.get("affected_student_ids") or [])
            out[cid] = {"exception_id": cid, "date": d, "student_ids": sids, "students_in_change": len(sids), "reason": "no_class",
                        "text": f"{friendly_date(d)}: the class this change was made for is no longer in the plan ({who(sids)})."}

    givers: Dict[tuple, List[str]] = defaultdict(list)
    for e in changes.values():
        if e.get("action_type") in GIVES_A_CLASS and e["id"] not in unmatched and _owned_elsewhere(e) != "tournament":
            for sid in e.get("affected_student_ids") or []:
                givers[(sid, e.get("date"))].append(e["id"])
    per_day = Counter((sid, c.get("date")) for c in eff.get("scheduled_classes") or []
                      if not (c.get("tournament") or c.get("is_tournament")) for sid in c.get("student_ids") or [])
    for (sid, d), n in sorted(per_day.items(), key=lambda kv: (str(kv[0][1]), kv[0][0])):
        mine = givers.get((sid, d)) or []
        if n < 2 or str(d) < today or not mine or n <= len(mine):
            continue        # one class, history, or only changes clash with each other (the admin decides)
        for cid in mine:
            row = out.setdefault(cid, {"exception_id": cid, "date": d, "student_ids": [], "reason": "second_class", "text": "",
                                       "students_in_change": len(changes[cid].get("affected_student_ids") or [])})
            row["student_ids"].append(sid)
            row["text"] = (f"{friendly_date(d)}: {who(row['student_ids'])} already "
                           f"{'has' if len(row['student_ids']) == 1 else 'have'} a class in the plan that day; "
                           "this earlier change gave a second one.")

    aside, left = [], []
    for row in sorted(out.values(), key=lambda r: (r["date"], r["exception_id"])):
        why = _owned_elsewhere(changes[row["exception_id"]])
        if not why and row["reason"] == "second_class" and len(set(row["student_ids"])) < row["students_in_change"]:
            why = "shared"
        if why:
            left.append(dict(row, reason=why, text=f"{row['text']} Not set aside: {LEFT_TEXT[why]}."))
        else:
            aside.append(row)
    return aside, left


def find_clashing_changes(month: str) -> List[Dict[str, Any]]:
    """The month's active changes that clash with its plan and are set aside by a Build, oldest date first (read only)."""
    return classify_clashing_changes(month)[0]


def set_aside_clashing_changes(month: str, user: str = "Admin", source_page: str = "Build schedule",
                               apply: bool = True) -> Dict[str, Any]:
    """Lists (apply=False) or sets aside (apply=True) the clashing changes: one transaction with its audit row. `left` lists
    the clashing changes this never sets aside (tournaments, make-ups, changes shared with students who do not clash)."""
    from app.storage.database import save_exception_records_db
    found, left = classify_clashing_changes(month)
    if apply and found:
        ids = [r["exception_id"] for r in found]
        done = set(save_exception_records_db([], revert_ids=ids, audit={
            "user": user, "action": AUDIT_ACTION, "entity_type": "EXCEPTION_RECORD", "entity_id": month,
            "before": {"active": ids},
            "after": {"changes_set_aside": ids, "why": [r["text"] for r in found]},
            "violated_rules": [], "source_page": source_page, "month": month}))
        found = [r for r in found if r["exception_id"] in done]
        if done:
            from app.engine.effective_schedule_service import ScheduleEventBus
            ScheduleEventBus.emit_change(month)
    return {"month": month, "applied": bool(apply), "count": len(found), "items": found, "left": left}

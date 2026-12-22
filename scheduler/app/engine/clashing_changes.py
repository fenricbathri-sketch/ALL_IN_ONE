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
  • it is a class the engine suggested (Action Center, Fix all, a repair) and it puts the student above the month's count
    (owner 2026-12-21: a plan of 12 + 5 earlier ones = 17): the latest dates go first, only as many as are too many.
    Classes the admin added by hand stay.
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

    aside, left = _sorted_out(list(out.values()), changes)
    gone = {r["exception_id"] for r in aside if r["reason"] == "second_class"}
    more, more_left = _sorted_out(_above_the_count(eff, changes, set(out), gone, today), changes)
    by_date = lambda r: (r["date"], r["exception_id"])
    return sorted(aside + more, key=by_date), sorted(left + more_left, key=by_date)


def _sorted_out(rows: List[Dict[str, Any]], changes: Dict[str, Dict[str, Any]]) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]]]:
    """(set aside, left for the admin with the reason why), oldest date first."""
    aside, left = [], []
    for row in sorted(rows, key=lambda r: (r["date"], r["exception_id"])):
        why = _owned_elsewhere(changes[row["exception_id"]])
        if not why and row["reason"] in ("second_class", "over_count") and len(set(row["student_ids"])) < row["students_in_change"]:
            why = "shared"
        if why:
            left.append(dict(row, reason=why, text=f"{row['text']} Not set aside: {LEFT_TEXT[why]}."))
        else:
            aside.append(row)
    return aside, left


def _above_the_count(eff: Dict[str, Any], changes: Dict[str, Dict[str, Any]], seen: set, gone: set, today: str) -> List[Dict[str, Any]]:
    """The suggested classes that put a student above the month's count, the latest first (month_count.suggested_by_engine).
    seen = changes already looked at; gone = the ones of them that are set aside, so their class does not count any more."""
    from app.engine.month_count import counts_of, suggested_by_engine
    counts = counts_of(eff)
    in_class = {(sid, c.get("date")) for c in eff.get("scheduled_classes") or [] for sid in c.get("student_ids") or []}
    for cid in gone:
        for sid in changes[cid].get("affected_student_ids") or []:
            if sid in counts:
                counts[sid]["have"] -= 1
    rows = []
    for e in sorted(changes.values(), key=lambda e: (str(e.get("date")), str(e.get("start_time")), e["id"]), reverse=True):
        d, sids = str(e.get("date") or ""), list(e.get("affected_student_ids") or [])
        if e["id"] in seen or d < today or not suggested_by_engine(e):
            continue
        over = [sid for sid in sids if sid in counts and counts[sid]["have"] > counts[sid]["of"] and (sid, d) in in_class]
        if not over:
            continue
        whole = len(over) == len(sids)
        rows.append({"exception_id": e["id"], "date": d, "student_ids": over, "students_in_change": len(sids), "reason": "over_count",
                     "text": f"{friendly_date(d)}: {', '.join(counts[s]['name'] for s in over)} would have more than the month's count "
                             f"({', '.join(str(n) for n in sorted({counts[s]['of'] for s in over}))}); this earlier suggested class was one too many."})
        if whole:
            for sid in over:
                counts[sid]["have"] -= 1
    return rows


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

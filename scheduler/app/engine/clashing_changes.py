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
record holds every player), a make-up (the Holidays / Absences records count it as booked), a second class that day the
admin gave with a reason (owner 2026-12-24, Q134; only while the two are at different times: a new plan that puts the
student somewhere else at that very time makes it an ordinary clash), and a change shared with
students who do not clash (setting it aside would take their class away too). The Action Center still shows the clash.

SCH-01 (2026-12-23): who a change gives a class to is read from the class itself, by its id, not from the students the
record was first made for. An added class keeps its id (CLS_<record id>) through moves and edits, and other students may
join it later through records of their own: setting the first record aside would take their class away too ("shared").
A class that later records moved or edited ("changed"; the move would bring it back by itself) and a class moved in from
another month ("moved"; its old month already dropped it) are left for the admin as well.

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
    "approved": "you gave this second class that day with a reason",
    "shared": "other students in this change do not clash: left for you to decide (the Action Center shows the clash)",
    "changed": "this class was moved or edited later: left for you to decide (the Action Center shows the clash)",
    "moved": "this class was moved here from another month: left for you to decide (the Action Center shows the clash)",
    "review": "this class was saved before Clevermate kept who added it (by hand or by the engine): left for you to check",
}
LATER_EDITS = ("edit", "move", "reschedule", "delete")


class _Classes:
    """The month's live classes by their id, and which active changes were made to each class (in the order saved)."""

    def __init__(self, eff: Dict[str, Any], changes: Dict[str, Dict[str, Any]]):
        self.classes = eff.get("scheduled_classes") or []
        self.by_id = {c["class_id"]: c for c in self.classes if c.get("class_id")}
        self.order = {cid: n for n, cid in enumerate(changes)}
        self.made_to: Dict[str, List[str]] = defaultdict(list)
        for e in changes.values():
            target = _target(e)
            if target:
                self.made_to[target].append(e["id"])

    def gives(self, e: Dict[str, Any]) -> Optional[Tuple[str, List[str]]]:
        """(date, students) this change gives a class to now. An added class is found by its id: gone (cancelled, emptied)
        means it gives nothing; moved means the day it is on now. A join counts for the day it was made for."""
        own = [str(x) for x in e.get("affected_student_ids") or []]
        if e.get("action_type") != "add":
            return str(e.get("date") or ""), own
        c = self.by_id.get(f"CLS_{e['id']}")
        if not c:
            return None
        here = set(c.get("student_ids") or [])
        return str(c.get("date") or ""), [s for s in own if s in here]

    def at_one_time(self, e: Dict[str, Any], sids: List[str]) -> bool:
        """One of the students is in the class this change gave them and in another class at the same time."""
        from app.engine.rule_engine import class_at_the_same_time
        from app.engine.time_utils import normalize_start_time
        own, start = self.by_id.get(_own_class(e) or ""), normalize_start_time(e.get("start_time") or "")
        for sid in sids:
            # (a join: the plan's class may have a new id since; it is the one at the time the change names)
            seat = own if own and sid in (own.get("student_ids") or []) else next((
                c for c in self.classes if str(c.get("date")) == str(e.get("date")) and sid in (c.get("student_ids") or [])
                and normalize_start_time(c.get("time_slot") or "") == start), None)
            if seat and class_at_the_same_time(seat, sid, self.classes):
                return True
        return False


def _target(e: Dict[str, Any]) -> Optional[str]:
    """The id of the class a change was made to (joins, removals, moves, edits, deletes): kept on the record or its 'before'."""
    before = e.get("before") if isinstance(e.get("before"), dict) else {}
    return e.get("class_id") or before.get("class_id")


def _own_class(e: Dict[str, Any]) -> Optional[str]:
    """The class a change's record stands for: the class an 'add' made, or the class a join went into."""
    return f"CLS_{e['id']}" if e.get("action_type") == "add" else _target(e)


def _left_why(e: Dict[str, Any], clashing: List[str], changes: Dict[str, Dict[str, Any]], ctx: "_Classes",
              going: set) -> Optional[str]:
    """Why a clashing change must be left for the admin (None = it can be set aside). `going` = the changes set aside in
    this same run (a join that goes is not a reason to keep the class it went into)."""
    why = _owned_elsewhere(e)
    if why:
        return why
    after = e.get("after") if isinstance(e.get("after"), dict) else {}
    if (e.get("action_type") == "add" and after.get("moved_from")) or after.get("moved_from_class"):
        return "moved"                              # the other half of the move (its old class or month) stays
    seats = set(str(x) for x in e.get("affected_student_ids") or [])
    own = _own_class(e)
    later = [x for x in ctx.made_to.get(own, []) if x != e["id"] and x not in going] if own else []
    if e.get("action_type") == "add":
        c = ctx.by_id.get(own)
        if c:                                       # everyone in it now, and (to be safe) everyone the record named
            seats |= set(c.get("student_ids") or [])
        for x in ctx.made_to.get(own, []):          # students whose own join into this class goes in this run
            if x in going and changes[x].get("action_type") == "add_student":
                seats -= set(changes[x].get("affected_student_ids") or [])
    if seats - set(clashing):
        return "shared"
    mine = ctx.order.get(e["id"], -1)
    if any(changes[x].get("action_type") in LATER_EDITS and ctx.order.get(x, -1) > mine for x in later):
        return "changed"
    return None


def approved_second_classes(records: List[Dict[str, Any]]) -> Dict[str, set]:
    """{class id: the students whose second class that day an admin approved, on the class it was given with} of active changes."""
    from app.engine.rule_engine import approves_a_second_class
    out: Dict[str, set] = defaultdict(set)
    for e in records:
        if e.get("action_type") in GIVES_A_CLASS + LATER_EDITS[:-1] and approves_a_second_class(e):
            out[str(_own_class(e))] |= {str(x) for x in e.get("affected_student_ids") or []}
    return out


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

    ctx = _Classes(eff, changes)
    givers: Dict[tuple, List[str]] = defaultdict(list)
    for e in changes.values():
        if e.get("action_type") in GIVES_A_CLASS and e["id"] not in unmatched and _owned_elsewhere(e) != "tournament":
            given = ctx.gives(e)
            for sid in (given[1] if given else []):
                givers[(sid, given[0])].append(e["id"])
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

    aside, left = _sorted_out(list(out.values()), changes, ctx)
    gone = {r["exception_id"] for r in aside if r["reason"] == "second_class"}
    more, more_left = _sorted_out(_above_the_count(eff, changes, set(out), gone, today, ctx), changes, ctx)
    by_date = lambda r: (r["date"], r["exception_id"])
    return sorted(aside + more, key=by_date), sorted(left + more_left, key=by_date)


def _sorted_out(rows: List[Dict[str, Any]], changes: Dict[str, Dict[str, Any]],
                ctx: "_Classes") -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]]]:
    """(set aside, left for the admin with the reason why), oldest date first. Joins are decided before added classes, so
    a join that goes in this run is not counted as someone else still in the class (SCH-01)."""
    from app.engine.rule_engine import approves_a_second_class
    aside, left = [], []
    going: set = set()
    rows = sorted(rows, key=lambda r: (r["date"], r["exception_id"]))
    for row in sorted(rows, key=lambda r: changes[r["exception_id"]].get("action_type") == "add"):
        e = changes[row["exception_id"]]
        if "why" in row:                               # decided where the row was made (the month's count, latest first)
            why = row.pop("why")
        elif row["reason"] == "second_class" and approves_a_second_class(e) and not ctx.at_one_time(e, row["student_ids"]):
            why = _owned_elsewhere(e) or "approved"
        elif row["reason"] in ("second_class", "over_count"):
            why = _left_why(e, row["student_ids"], changes, ctx, going)
        else:
            why = _owned_elsewhere(e)
        if why:
            left.append(dict(row, reason=why, text=f"{row['text']} Not set aside: {LEFT_TEXT[why]}."))
        else:
            aside.append(row)
            going.add(row["exception_id"])
    by_date = lambda r: (r["date"], r["exception_id"])
    return sorted(aside, key=by_date), sorted(left, key=by_date)


def _above_the_count(eff: Dict[str, Any], changes: Dict[str, Dict[str, Any]], seen: set, gone: set, today: str,
                     ctx: "_Classes") -> List[Dict[str, Any]]:
    """The suggested classes that put a student above the month's count, the latest first (month_count.suggested_by_engine).
    seen = changes already looked at; gone = the ones of them that are set aside, so their class does not count any more.
    Each row carries `why` (None = set aside): a class that is left still counts, so an earlier one may go instead.
    An old record that does not say who added it is listed for review, never set aside (SCH-02, month_count.origin_of)."""
    from app.engine.month_count import counts_of, origin_of
    counts = counts_of(eff)
    in_class = {(sid, c.get("date")) for c in eff.get("scheduled_classes") or [] for sid in c.get("student_ids") or []}
    for cid in gone:
        given = ctx.gives(changes[cid])
        for sid in (given[1] if given else []):
            if sid in counts:
                counts[sid]["have"] -= 1
    rows = []
    going = set(gone)
    for e in sorted(changes.values(), key=lambda e: (str(e.get("date")), str(e.get("start_time")), e["id"]), reverse=True):
        given = ctx.gives(e)
        origin = origin_of(e)
        if e["id"] in seen or not given or origin not in ("engine", "unknown"):
            continue
        d, sids = given
        if d < today:
            continue
        over = [sid for sid in sids if sid in counts and counts[sid]["have"] > counts[sid]["of"] and (sid, d) in in_class]
        if not over:
            continue
        why = "review" if origin == "unknown" else _left_why(e, over, changes, ctx, going)   # SCH-02: never guessed
        rows.append({"exception_id": e["id"], "date": d, "student_ids": over, "reason": "over_count", "why": why,
                     "students_in_change": len(e.get("affected_student_ids") or []),
                     "text": f"{friendly_date(d)}: {', '.join(counts[s]['name'] for s in over)} would have more than the month's count "
                             f"({', '.join(str(n) for n in sorted({counts[s]['of'] for s in over}))}); this earlier suggested class was one too many."})
        if not why:
            going.add(e["id"])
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

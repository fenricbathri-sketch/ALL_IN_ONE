"""
Coach break handover (BREAK_HANDOVER_BUILD_PROMPT Parts 3–5) — READ-ONLY answers; the web turns the Admin's choice
into move_class ops (same date, same time, another coach) in one change set (preview → apply → Undo).

  pool(coach, from, to)        every class of the coach on break / leave in the window (today onwards), with level,
                               batch type and students — the "Break classes pool"
  evaluate(classes, coach)     can this coach take each class?  Uses the same rule book as the Day Planner's whole-class
                               Reschedule (engine_v2/reschedule._Grid, manual mode), on ONE month board per month:
                                 hard  (never assignable here)  a clash with the coach's own classes (COACH_NO_OVERLAP),
                                       on leave, inactive, not listed for the class's level (owner 2026-12-14: not
                                       takeable), and any rule a reason can never override
                                 soft  (warning + override reason) outside the coach's Availability or Preferred
                                       timing (owner 2026-12-14: both soft), over a daily / weekly / in-a-row / monthly
                                       limit, and any other overridable break the move adds
                               Counted cumulatively in date / time order, so taking every "takeable" class together
                               never breaks the daily limit or double-books the coach.
  suggest(classes, exclude)    for each class, every OTHER coach who is level-eligible AND clash-free (soft warnings
                               shown), students they already teach first, then the level's priority order. A tournament
                               (owner 2026-12-24, docs/features/15 §7): any coach, the fewest classes of the month first

A coach's saved hours, preferred timing and recurring routine are never written here.
"""
import time
from datetime import date, timedelta
from typing import Any, Dict, Iterable, List, Optional, Tuple

from app.config import canonical_coach_name, is_non_teaching_staff
from app.engine.coach_capacity import busy_of_row, clash, parallel_on
from app.engine.time_utils import format_minutes_to_slot_time, parse_time_to_minutes
from app.engine_v2.reschedule import DAY_RULES, SKIP, _Grid, _ref, month_parts, why_not_tournament

# hard for the handover, whatever the reason
BLOCK = {"COACH_NO_OVERLAP": "clash", "COACH_ON_LEAVE": "leave", "COACH_ACTIVE": "inactive", "COACH_QUALIFIED": "level"}
# soft: allowed with the Admin's override reason
TIME_RULES = {"COACH_WORKING_HOURS", "COACH_PREFERRED_HOURS"}
LIMIT_RULES = {"COACH_DAILY_CAP", "COACH_IN_A_ROW", "COACH_WEEKLY_CAP", "COACH_MONTHLY_NUMBER"}
# the old save check's names for the same soft rules (apply-many: violated_rules + reason)
SAVE_RULE_NAMES = {"COACH_WORKING_HOURS": "Coach Working Window", "COACH_PREFERRED_HOURS": "Coach Preferred Timing",
                   "COACH_DAILY_CAP": "Coach Daily Class Limit", "COACH_IN_A_ROW": "Coach Classes In A Row",
                   "COACH_WEEKLY_CAP": "Coach Weekly Class Limit", "COACH_MONTHLY_NUMBER": "Coach Monthly Class Limit"}
MAX_CLASSES = 400
MAX_DAYS = 62


class HandoverError(Exception):
    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status, self.message = status, message


class _Months:
    """One board / rule context per month, built on first use."""

    def __init__(self, today: date):
        self.today = today
        self._parts: Dict[str, tuple] = {}

    def parts(self, month: str):
        if month not in self._parts:
            self._parts[month] = month_parts(month, self.today)
        return self._parts[month]

    def board(self, month: str):
        return self.parts(month)[0]

    def find(self, class_id: str, on_date: str) -> Optional[Dict[str, Any]]:
        b = self.board(on_date[:7])
        return next((c for c in b.eff.get("scheduled_classes", []) if c.get("class_id") == class_id and str(c.get("date"))[:10] == on_date), None)

    def grid(self, cls: Dict[str, Any]) -> _Grid:
        d = str(cls.get("date"))[:10]
        return _Grid(cls, d, self.today, shared=self.parts(d[:7]))


def _start(c: Dict[str, Any]) -> int:
    return parse_time_to_minutes(c.get("time_slot") or "") or 0


def _months_between(a: str, b: str) -> List[str]:
    out, y, m = [], int(a[:4]), int(a[5:7])
    while f"{y:04d}-{m:02d}" <= b[:7]:
        out.append(f"{y:04d}-{m:02d}")
        m += 1
        if m > 12:
            y, m = y + 1, 1
    return out


def _view(c: Dict[str, Any], board) -> Dict[str, Any]:
    r = _ref(c)
    t = _start(c)
    dur = int(getattr(board.config, "class_duration_minutes", 60) or 60)
    level = c.get("student_level") or next((str((board.students.get(s) or {}).get("student_level") or "") for s in r["student_ids"]), "")
    r.update({
        "weekday": date.fromisoformat(r["date"]).strftime("%A"),
        "end": f"{(t + dur) // 60:02d}:{(t + dur) % 60:02d}",
        "end_slot": format_minutes_to_slot_time(t + dur),
        "level": level or None,
        "is_tournament": bool(c.get("tournament") or c.get("is_tournament")),
        "student_names": [str((board.students.get(s) or {}).get("student_name") or s) for s in r["student_ids"]],
    })
    return r


def pool(coach: str, date_from: str, date_to: str, today: Optional[date] = None) -> Dict[str, Any]:
    """Every class of `coach` from max(date_from, today) to date_to, in date / time order (today: not yet started)."""
    from app.engine import clock
    t0 = time.perf_counter()
    today = today or clock.today()
    coach = canonical_coach_name(coach)
    if not coach:
        raise HandoverError(400, "Choose the coach.")
    try:
        a, b = date.fromisoformat(date_from[:10]), date.fromisoformat(date_to[:10])
    except ValueError:
        raise HandoverError(400, "The dates are not dates.")
    if b < a:
        raise HandoverError(400, "The last day is before the first day.")
    if (b - a).days > MAX_DAYS:
        raise HandoverError(400, f"At most {MAX_DAYS} days at a time.")
    lo = max(a, today).isoformat()
    hi = b.isoformat()
    months = _Months(today)
    # a class of today that has already started is history: it can no longer be handed over (it would be marked
    # Absent (Break) for a class the coach may have taught)
    now = clock.now()
    started_by = now.hour * 60 + now.minute if now.date() == today else None
    out = []
    if lo <= hi:
        for m in _months_between(lo, hi):
            board = months.board(m)
            for c in board.eff.get("scheduled_classes", []):
                d = str(c.get("date"))[:10]
                if lo <= d <= hi and canonical_coach_name(c.get("coach_name")) == coach:
                    if started_by is not None and d == today.isoformat() and (parse_time_to_minutes(c.get("time_slot") or "") or 0) <= started_by:
                        continue
                    out.append(_view(c, board))
    out.sort(key=lambda r: (r["date"], parse_time_to_minutes(r["time_slot"] or "") or 0, r["class_id"]))
    return {"coach": coach, "from": a.isoformat(), "to": b.isoformat(), "first_open_day": lo, "classes": out[:MAX_CLASSES],
            "truncated": len(out) > MAX_CLASSES, "seconds": round(time.perf_counter() - t0, 3)}


def _verdict(months: _Months, cls: Dict[str, Any], coach: str) -> Dict[str, Any]:
    """One class at its own date and time with `coach` instead of its own coach."""
    g = months.grid(cls)
    start = _start(cls)
    own = canonical_coach_name(cls.get("coach_name"))
    found = [v for v in g.check(start, coach) if v.rule_id not in SKIP]
    # breaks the class already has with its own coach (capacity, levels apart …) are not the new coach's doing
    before = {v.rule_id for v in g.check(start, own) if v.kind == "hard" and not v.rule_id.startswith("COACH_")} if own else set()
    blockers: List[Dict[str, str]] = []
    warnings: List[Dict[str, str]] = []
    for v in found:
        if v.rule_id in BLOCK and v.kind == "hard":
            blockers.append({"kind": BLOCK[v.rule_id], "rule": v.rule_id, "text": g._words(v)})
        elif v.rule_id in TIME_RULES:
            warnings.append({"kind": "time", "rule": v.rule_id, "save_rule": SAVE_RULE_NAMES[v.rule_id], "text": v.text})
        elif v.rule_id in LIMIT_RULES and v.kind == "hard":
            warnings.append({"kind": "limit", "rule": v.rule_id, "save_rule": SAVE_RULE_NAMES[v.rule_id], "text": v.text})
        elif v.kind == "hard" and v.rule_id not in before:
            if v.override == "never" or v.rule_id in DAY_RULES:
                blockers.append({"kind": "rule", "rule": v.rule_id, "text": g._words(v)})
            else:
                warnings.append({"kind": "rule", "rule": v.rule_id, "save_rule": v.rule_id, "text": v.text})
    no = why_not_tournament(g, start, coach) if coach != own and not blockers else None      # a tournament: hours and most classes too
    if no and no[0] == "busy":
        blockers.append({"kind": "clash", "rule": "COACH_NO_OVERLAP", "text": no[1]})
    elif no:
        rule = "COACH_WEEKLY_CAP" if no[0] == "week" else "COACH_WORKING_HOURS"
        warnings.append({"kind": "limit" if no[0] == "week" else "time", "rule": rule, "save_rule": SAVE_RULE_NAMES[rule], "text": no[1]})
    clash = g.clash(start, coach) if any(b["kind"] == "clash" for b in blockers) else None
    if clash:
        clash["batch_name"] = clash.get("batch_name")
    status = ("clash" if clash or any(b["kind"] == "clash" for b in blockers) else
              "not_eligible" if any(b["kind"] == "level" for b in blockers) else
              "blocked" if blockers else "warn" if warnings else "ok")
    return {"class_id": cls.get("class_id"), "date": str(cls.get("date"))[:10], "time_slot": cls.get("time_slot"),
            "status": status, "takeable": status in ("ok", "warn"), "blockers": blockers, "warnings": warnings,
            "clash": clash, "knows_students": g.known.get(coach, 0)}


def _cumulative(months: _Months, coach: str, rows: List[Tuple[Dict[str, Any], Dict[str, Any]]]) -> None:
    """Taking every takeable class together: no two at overlapping times, and the daily limit counted with the earlier ones."""
    from app.engine_v2.rules.families import coach_day_limits
    taken: Dict[str, List[Tuple[int, str]]] = {}
    beside: Dict[str, List[Any]] = {}
    for cls, v in rows:
        if not v["takeable"]:
            continue
        d = v["date"]
        board, ctx, _ = months.parts(d[:7])
        dur = int(getattr(board.config, "class_duration_minutes", 60) or 60)
        start = _start(cls)
        mine = taken.setdefault(d, [])
        several = parallel_on(board.config)
        other = next((cid for s, cid in mine if abs(s - start) < dur), None) if not several else None
        if several:            # the coach may have several at once: this one beside their own and the ones taken before
            known = {sid: s.get("student_level") for sid, s in board.students.items()}
            me = busy_of_row(cls, dur, known)
            found = clash(coach, me, ctx.coach_busy(coach, d, exclude=cls.get("class_id")) + beside.setdefault(d, []), board.config)
            if found:
                other = found.other.class_id
            else:
                beside[d].append(me)
        if other:
            v.update(status="clash", takeable=False, clash={"class_id": other, "date": d, "note": "another class in this handover at the same time"})
            v["blockers"].append({"kind": "clash", "rule": "COACH_NO_OVERLAP", "text": "Another class in this handover is at the same time."})
            continue
        weekday = date.fromisoformat(d).strftime("%A")
        try:
            _, cap, _ = coach_day_limits(ctx, coach, weekday, start)
        except Exception:
            cap = 0
        existing = len(ctx.coach_classes_on(coach, d, exclude=cls.get("class_id")))
        if cap and existing + len(mine) >= cap and not any(w["rule"] == "COACH_DAILY_CAP" for w in v["warnings"]):
            v["warnings"].append({"kind": "limit", "rule": "COACH_DAILY_CAP", "save_rule": SAVE_RULE_NAMES["COACH_DAILY_CAP"],
                                  "text": f"Taking this class too makes {existing + len(mine) + 1} classes on {d} (daily limit {cap})."})
            v["status"] = "warn"
        mine.append((start, str(cls.get("class_id"))))


def _classes(months: _Months, refs: Iterable[Dict[str, Any]]) -> List[Dict[str, Any]]:
    out = []
    for r in list(refs)[:MAX_CLASSES]:
        d = str(r.get("date") or "")[:10]
        cid = str(r.get("class_id") or "")
        try:
            date.fromisoformat(d)
        except ValueError:
            raise HandoverError(400, "A class has no valid date.")
        if d < months.today.isoformat():
            continue
        c = months.find(cid, d)
        if c is not None:
            out.append(c)
    out.sort(key=lambda c: (str(c.get("date")), _start(c), str(c.get("class_id"))))
    return out


def evaluate(refs: List[Dict[str, Any]], coach: str, today: Optional[date] = None) -> Dict[str, Any]:
    from app.engine import clock
    t0 = time.perf_counter()
    today = today or clock.today()
    coach = canonical_coach_name(coach)
    if not coach:
        raise HandoverError(400, "Choose the coach to test.")
    months = _Months(today)
    classes = _classes(months, refs)
    rows = [(c, _verdict(months, c, coach)) for c in classes]
    _cumulative(months, coach, rows)
    verdicts = [v for _, v in rows]
    takeable = sum(1 for v in verdicts if v["takeable"])
    gone = [str(r.get("class_id")) for r in refs if not any(c.get("class_id") == r.get("class_id") and str(c.get("date"))[:10] == str(r.get("date"))[:10] for c in classes)]
    own_classes = 0
    for m in {str(c.get("date"))[:7] for c in classes}:
        own_classes += sum(1 for c in months.board(m).eff.get("scheduled_classes", []) if canonical_coach_name(c.get("coach_name")) == coach)
    return {"coach": coach, "total": len(verdicts), "takeable": takeable,
            "clashing": sum(1 for v in verdicts if v["status"] == "clash"),
            "not_eligible": sum(1 for v in verdicts if v["status"] == "not_eligible"),
            "blocked": sum(1 for v in verdicts if v["status"] == "blocked"),
            "with_warnings": sum(1 for v in verdicts if v["status"] == "warn"),
            "match_pct": round(takeable * 100 / len(verdicts), 1) if verdicts else None,
            "own_classes_in_months": own_classes, "verdicts": verdicts, "missing": gone,
            "seconds": round(time.perf_counter() - t0, 3)}


def suggest(refs: List[Dict[str, Any]], exclude: Iterable[str] = (), today: Optional[date] = None, limit: int = 6) -> Dict[str, Any]:
    """For each class: the other coaches who are level-eligible and clash-free (soft warnings kept), best first."""
    from app.engine import clock
    t0 = time.perf_counter()
    today = today or clock.today()
    skip = {canonical_coach_name(x) for x in exclude if x}
    months = _Months(today)
    out = []
    for c in _classes(months, refs):
        g = months.grid(c)
        own = canonical_coach_name(c.get("coach_name"))
        cands = []
        for coach in g.coaches():
            if coach == own or coach in skip or (g.turns is None and is_non_teaching_staff(coach)):
                continue
            v = _verdict(months, c, coach)
            if not v["takeable"]:
                continue
            wave, place = g.board.load.order(coach, g.levels)      # how full they are (coach_load.py), then the list
            cands.append({"coach": coach, "warnings": v["warnings"], "knows_students": v["knows_students"], "wave": wave, "priority": place})
        turn = g.turns or {}                                       # a tournament: the fewest classes of the month first
        cands.sort(key=lambda x: (1 if x["warnings"] else 0, turn.get(x["coach"], 0), -x["knows_students"], x["wave"], x["priority"], x["coach"]))
        out.append({"class_id": c.get("class_id"), "date": str(c.get("date"))[:10], "time_slot": c.get("time_slot"),
                    "candidates": cands[:limit], "more": max(0, len(cands) - limit), "none": not cands})
    return {"classes": out, "seconds": round(time.perf_counter() - t0, 3)}

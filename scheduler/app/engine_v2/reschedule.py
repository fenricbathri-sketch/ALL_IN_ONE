"""
Whole-class Reschedule (Group H, H5; owner requirement 2026-11-23 §3, 07 §5 "H5–H6 addition").

Moves a whole class (every student in it) to another date / time, as a change set. This module only answers "where
could it go?" — read-only — and the web turns the Admin's choice into a move_class op (preview → apply → undo):

  * every coach's time on the chosen date, not only qualified coaches; coaches qualified for every level in the class
    first (the current coach first of all), marked; a coach who is not qualified may be picked with a reason (kept in
    the audit row) — that is the only rule an Admin may override here
  * every busy slot is greyed with the rule book's own words: a student already has a class that day, the coach
    already teaches then (with that class), outside the coach's hours, over their daily limit, on leave, a student
    can't come then, the academy is closed, a Sunday, a day that has passed …
  * parallel classes are fine; a coach is never in two classes at once and a student never has two classes in a day
  * a quick look at the next days: which have at least one free slot with a qualified coach

The one-student make-up (Absences → Reschedule) stays as it is.
"""
import time
from datetime import date, timedelta
from typing import Any, Dict, List, Optional, Tuple

from app.config import canonical_coach_name, is_non_teaching_staff
from app.engine.coach_capacity import parallel_on
from app.engine.time_utils import format_minutes_to_slot_time, get_slot_rules, parse_time_to_minutes

# Rules that block the whole day whatever the time or the coach
DAY_RULES = ["STUDENT_ONE_A_DAY", "STUDENT_ON_BREAK", "STUDENT_ACTIVE_DATES", "ACADEMY_CLOSED", "SUNDAY_TOURNAMENTS_ONLY", "PAST_CLASS"]
SKIP = ("STUDENT_MONTHLY_COUNT", "PUBLISHED_MONTH")     # moving a class changes no count; published months move by change set
OVERRIDABLE_HERE = ("COACH_QUALIFIED",)                   # owner §3: an unqualified coach may be picked, with a reason


class RescheduleError(Exception):
    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status, self.message = status, message


def _board(month: str, today: date):
    from app.engine_v2.waiting import _Board
    return _Board(month, today)


def find_class(board, class_id: str, on_date: Optional[str] = None) -> Optional[Dict[str, Any]]:
    return next((c for c in board.eff.get("scheduled_classes", []) if c.get("class_id") == class_id
                 and (not on_date or str(c.get("date")) == str(on_date)[:10])), None)


def _ref(c: Dict[str, Any]) -> Dict[str, Any]:
    t = parse_time_to_minutes(c.get("time_slot") or "") or 0
    return {"class_id": c.get("class_id"), "date": str(c.get("date"))[:10], "time_slot": c.get("time_slot"),
            "start": f"{t // 60:02d}:{t % 60:02d}", "coach": canonical_coach_name(c.get("coach_name")),
            "batch_name": c.get("batch_name"), "batch_type": c.get("batch_type"), "student_level": c.get("student_level"),
            "student_ids": list(c.get("student_ids") or []), "students": len(c.get("student_ids") or [])}


def month_parts(month: str, today: date):
    """(board, rule context in manual mode, new-placement coach rules) for one month — what a _Grid reads."""
    from app.engine_v2.rules import context_for_month
    from app.engine.coach_selector import NewPlacementCoachRules
    from app.models.coach import CoachModel
    board = _board(month, today)
    ctx = context_for_month(board.config, board.eff.get("scheduled_classes", []), board.students.values(),
                            board.coaches, today=today, protected_months=(), quotas=board.quotas, mode="manual")
    models = []
    for c in board.coaches:
        try:
            models.append(CoachModel(**c))
        except Exception:
            continue
    return board, ctx, NewPlacementCoachRules(models, board.config, {})


def tournament_turns(board, levels: List[str], month: str) -> Dict[str, int]:
    """{coach: place} for a tournament (owner 2026-12-24, docs/features/15 §7): any coach, the fewest classes of the month first; not
    the ones the academy never gives a tournament."""
    who = getattr(board, "tournament_who", None)
    if who is None:
        from app.engine.tournaments import coaches_of_the_month
        who = board.tournament_who = coaches_of_the_month(board.eff.get("scheduled_classes", []), board.coaches, board.config)
    return {c: n for n, c in enumerate(who.order(levels, month)) if c not in who.never}


def why_not_tournament(grid: "_Grid", start: int, coach: str) -> Optional[Tuple[str, str]]:
    """Why this coach cannot run the grid's tournament at that start (TournamentCoaches.why_not, the class itself left out), else None. The
    rule book lets an admin give a tournament to anybody, so it says nothing about hours and most classes; the lists have to."""
    if grid.turns is None:
        return None
    who, cls = grid.board.tournament_who, grid.cls
    minutes = (cls.get("tournament") or {}).get("duration_minutes")
    there = who.starts.get((canonical_coach_name(cls.get("coach_name")), str(cls.get("date"))[:10]), [])
    itself = (parse_time_to_minutes(cls.get("time_slot") or ""), int(minutes or who.minutes))
    own = coach == canonical_coach_name(cls.get("coach_name")) and grid.same_month and itself in there
    if own:
        there.remove(itself)
    try:
        return who.why_not(coach, grid.to_date, start, minutes=minutes)
    finally:
        if own:
            there.append(itself)


class _Grid:
    """The rule book for one target date: the class as it would be at (start, coach)."""

    def __init__(self, cls: Dict[str, Any], to_date: str, today: date, shared: Optional[tuple] = None):
        """shared = month_parts(month, today): one board / rule context / coach rules reused for many classes of the
        same month (the break handover checks 20+ classes at once); without it each grid builds its own."""
        self.cls, self.to_date, self.today = cls, to_date, today
        self.board, self.ctx, self.rules = shared if shared is not None else month_parts(to_date[:7], today)
        self.sids = list(cls.get("student_ids") or [])
        self.same_month = str(cls.get("date"))[:7] == to_date[:7]
        self.levels = sorted({str((self.board.students.get(s) or {}).get("student_level") or cls.get("student_level") or "") for s in self.sids} - {""})
        self.turns = tournament_turns(self.board, self.levels, to_date[:7]) if cls.get("tournament") else None
        mine = set(self.sids)
        self.known = {}
        for c in self.board.eff.get("scheduled_classes", []):
            if mine & set(c.get("student_ids") or []):
                k = canonical_coach_name(c.get("coach_name"))
                self.known[k] = self.known.get(k, 0) + 1

    def placement(self, start: int, coach: str):
        from app.engine_v2.rules.base import Member, Placement
        students = self.board.students
        members = [Member(s, str((students.get(s) or {}).get("student_level") or self.cls.get("student_level") or ""),
                          (students.get(s) or {}).get("batch_type") or self.cls.get("batch_type")) for s in self.sids]
        return Placement(day=date.fromisoformat(self.to_date), start_min=start, coach=coach, members=members, added=list(self.sids),
                         batch_type=self.cls.get("batch_type"), is_new_class=True,
                         is_tournament=bool(self.cls.get("tournament") or self.cls.get("is_tournament")),
                         class_id=self.cls.get("class_id") if self.same_month else None)

    def check(self, start: int, coach: str, only: Optional[List[str]] = None):
        from app.engine_v2.rules import check
        return [v for v in check(self.ctx, self.placement(start, coach), only=only) if v.rule_id not in SKIP]

    def day_blockers(self) -> List[str]:
        if self.to_date < self.today.isoformat():
            return ["That day has passed."]
        start = parse_time_to_minutes(self.cls.get("time_slot") or "") or 0
        coach = canonical_coach_name(self.cls.get("coach_name"))
        seen, out = set(), []
        for v in self.check(start, coach, only=DAY_RULES):
            if v.kind == "hard" and v.text not in seen:
                seen.add(v.text)
                out.append(self._words(v))
        return out

    def _words(self, v) -> str:
        if v.rule_id == "STUDENT_ONE_A_DAY":
            sid = v.facts.get("student_id")
            other = next((c for c in self.board.eff.get("scheduled_classes", []) if str(c.get("date")) == self.to_date
                          and sid in (c.get("student_ids") or []) and c.get("class_id") != self.cls.get("class_id")), None)
            name = (self.board.students.get(sid) or {}).get("student_name") or sid
            if other:
                return f"{name} already has a class that day ({other.get('time_slot')} with {canonical_coach_name(other.get('coach_name'))}) — one class a day."
            return f"{name} already has a class that day — one class a day."
        return v.text

    def clash(self, start: int, coach: str) -> Optional[Dict[str, Any]]:
        dur = getattr(self.board.config, "class_duration_minutes", 60) or 60
        if parallel_on(self.board.config):        # a coach may have several classes at once: the one that stands in the way
            hit = next((v for v in self.check(start, coach, only=["COACH_NO_OVERLAP"])), None)
            found = next((c for c in self.board.eff.get("scheduled_classes", []) if hit and c.get("class_id") == hit.facts.get("class_id")
                          and str(c.get("date")) == self.to_date), None)
            return _ref(found) if found else None
        for c in self.board.eff.get("scheduled_classes", []):
            if str(c.get("date")) != self.to_date or canonical_coach_name(c.get("coach_name")) != coach:
                continue
            if c.get("class_id") == self.cls.get("class_id"):
                continue
            t = parse_time_to_minutes(c.get("time_slot") or "")
            if t is not None and abs(t - start) < dur:
                return _ref(c)
        return None

    def cell(self, start: int, coach: str) -> Dict[str, Any]:
        current = (self.to_date == str(self.cls.get("date"))[:10] and coach == canonical_coach_name(self.cls.get("coach_name"))
                   and start == (parse_time_to_minutes(self.cls.get("time_slot") or "") or 0))
        found = [v for v in self.check(start, coach) if v.rule_id not in DAY_RULES]
        hard = [v for v in found if v.kind == "hard"]
        qualified = not any(v.rule_id == "COACH_QUALIFIED" for v in hard)
        blocking = [v for v in hard if v.rule_id not in OVERRIDABLE_HERE]
        reasons = [self._words(v) for v in blocking]
        if not qualified:
            reasons.append(next(v.text for v in hard if v.rule_id == "COACH_QUALIFIED"))
        clash = self.clash(start, coach) if any(v.rule_id == "COACH_NO_OVERLAP" for v in hard) else None
        no = None if hard or current else why_not_tournament(self, start, coach)
        if no and no[0] == "busy":                             # (a tournament that lasts longer than a class)
            reasons.append(no[1])
        wave, rank = self.board.load.order(coach, self.levels)  # how full they are (coach_load.py), then the place in the class's highest level
        return {"coach": coach, "qualified": qualified, "current": current, "free": not hard and not current and not (no and no[0] == "busy"),
                "needs_reason": not blocking and not qualified and not current, "reasons": reasons,
                "notes": [v.text for v in found if v.kind != "hard"] + ([no[1]] if no and no[0] != "busy" else []), "clash": clash,
                "knows_students": self.known.get(coach, 0), "wave": wave, "priority": rank,
                **({"turn": self.turns.get(coach, len(self.turns)) + (1000 if no else 0)} if self.turns is not None else {})}      # (not free: last)

    def coaches(self) -> List[str]:
        own = canonical_coach_name(self.cls.get("coach_name"))
        ok = (lambda c: not is_non_teaching_staff(c)) if self.turns is None else (lambda c: c in self.turns)
        names = {c for c in self.board.active_coaches if c and ok(c)} | ({own} if own else set())
        return sorted(names)

    def starts(self) -> List[int]:
        wd = date.fromisoformat(self.to_date).strftime("%A")
        return sorted({parse_time_to_minutes(r.start) for r in get_slot_rules(wd, self.board.config)} - {None})


def _order(cells: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """The current coach first, then qualified coaches (students they know, how full they are, priority, name), then the others.
    A tournament: the coach with the fewest classes of the month first ("turn")."""
    return sorted(cells, key=lambda c: (0 if c["current"] else 1, 0 if c["qualified"] else 1, c.get("turn", 0), -c["knows_students"],
                                        c["wave"], c["priority"], c["coach"]))


def options(month: str, class_id: str, to_date: str, today: Optional[date] = None, class_date: Optional[str] = None) -> Dict[str, Any]:
    """Every start × coach on to_date for the class, each free / busy with the reasons, qualified coaches first."""
    from app.engine import clock
    t0 = time.perf_counter()
    today = today or clock.today()
    try:
        date.fromisoformat(str(to_date)[:10])
    except ValueError:
        raise RescheduleError(400, "The new date is not a date.")
    to_date = str(to_date)[:10]
    cls = find_class(_board(month, today), class_id, class_date)
    if cls is None:
        raise RescheduleError(404, "That class is no longer in the schedule; refresh.")
    if str(cls.get("date")) < today.isoformat():
        raise RescheduleError(409, "That class has already happened; it can't be moved.")
    g = _Grid(cls, to_date, today)
    blocked = g.day_blockers()
    starts = []
    n_free = n_qual = 0
    for t in g.starts():
        cells = _order([g.cell(t, coach) for coach in g.coaches()])
        if blocked:
            for c in cells:
                c["free"] = c["needs_reason"] = False
        n_free += sum(1 for c in cells if c["free"] or c["needs_reason"])
        n_qual += sum(1 for c in cells if c["free"])
        starts.append({"start": f"{t // 60:02d}:{t % 60:02d}", "time_slot": format_minutes_to_slot_time(t), "coaches": cells})
    return {"class": _ref(cls), "to_date": to_date, "weekday": date.fromisoformat(to_date).strftime("%A"), "blocked": blocked,
            "starts": starts, "free": n_free, "qualified_free": n_qual, "seconds": round(time.perf_counter() - t0, 3)}


def dates_overview(month: str, class_id: str, days: int = 14, today: Optional[date] = None,
                   class_date: Optional[str] = None) -> List[Dict[str, Any]]:
    """The next `days` days: free (at least one slot with a free qualified coach) or why not (the first reason)."""
    from app.engine import clock
    today = today or clock.today()
    cls = find_class(_board(month, today), class_id, class_date)
    if cls is None:
        raise RescheduleError(404, "That class is no longer in the schedule; refresh.")
    out = []
    d = today + timedelta(days=1)
    grids: Dict[str, Any] = {}
    for _ in range(max(1, min(int(days), 31))):
        ds = d.isoformat()
        g = grids.get(ds[:7])
        g = _Grid(cls, ds, today) if g is None else _regrid(g, ds)
        grids[ds[:7]] = g
        blocked = g.day_blockers()
        row = {"date": ds, "weekday": d.strftime("%A"), "free": False, "reason": blocked[0] if blocked else None}
        if not blocked:
            for t in g.starts():
                hit = next((coach for coach in g.coaches() if g.cell(t, coach)["free"]), None)
                if hit:
                    row.update(free=True, first={"time_slot": format_minutes_to_slot_time(t), "coach": hit})
                    break
            if not row["free"]:
                row["reason"] = "No free slot with a qualified coach that day."
        out.append(row)
        d += timedelta(days=1)
    return out


def _regrid(g: "_Grid", to_date: str) -> "_Grid":
    """The same month's grid for another date (the rule context is per month)."""
    g2 = _Grid.__new__(_Grid)
    g2.__dict__.update(g.__dict__)
    g2.to_date = to_date
    return g2


def check_choice(month: str, class_id: str, to_date: str, to_start: str, to_coach: str, today: Optional[date] = None,
                 class_date: Optional[str] = None) -> Dict[str, Any]:
    """The one cell the Admin picked (the web's preview re-checks it before making the change set)."""
    from app.engine import clock
    today = today or clock.today()
    t = parse_time_to_minutes(str(to_start or ""))
    coach = canonical_coach_name(to_coach)
    if t is None or not coach:
        raise RescheduleError(400, "Pick a time and a coach.")
    cls = find_class(_board(month, today), class_id, class_date)
    if cls is None:
        raise RescheduleError(404, "That class is no longer in the schedule; refresh.")
    if str(cls.get("date")) < today.isoformat():
        raise RescheduleError(409, "That class has already happened; it can't be moved.")
    g = _Grid(cls, str(to_date)[:10], today)
    blocked = g.day_blockers()
    cell = g.cell(t, coach)
    if blocked:
        cell.update(free=False, needs_reason=False, reasons=blocked + cell["reasons"])
    if t not in g.starts():
        cell.update(free=False, needs_reason=False, reasons=["That start time is not one of the academy's times that day."] + cell["reasons"])
    return {"class": _ref(cls), "to_date": str(to_date)[:10], "time_slot": format_minutes_to_slot_time(t), "cell": cell}


# ── Join an existing class (MASTER_ENGINEERING_PROMPT A1) ──────────────────────

def move_student_ops(cls: Dict[str, Any], target: Dict[str, Any], student_ids: List[str], reason: str = "") -> List[Dict[str, Any]]:
    """One move_student op per student: each joins `target` (kept exactly as it is); the source keeps the others or,
    when the last one leaves, is cancelled. Applied in order by apply-many as one change set."""
    return [{"op": "move_student", "student_id": sid, "from_class_id": cls["class_id"], "to_class_id": target["class_id"],
             "month": str(cls["date"])[:7], "to_month": str(target["date"])[:7], "subtype": "reschedule",
             "reason": (reason or "Rescheduled into an existing class")[:500],
             "label": f"{sid}: {cls.get('time_slot')} {str(cls['date'])[:10]} → {target.get('time_slot')} {str(target['date'])[:10]} "
                      f"({canonical_coach_name(target.get('coach_name'))})"}
            for sid in student_ids]


def join_options(month: str, class_id: str, to_date: str, student_ids: Optional[List[str]] = None, today: Optional[date] = None,
                 class_date: Optional[str] = None, only_class_id: Optional[str] = None) -> Dict[str, Any]:
    """
    The existing classes on `to_date` the moving students (all of the class by default) can JOIN, each checked with the
    rule book as it would be with them added — and with them already taken out of their own class, so "one class a day"
    and seats are judged on the month as the move leaves it. Read-only. Each joinable class carries its ops.
    """
    from app.engine import clock
    from app.engine_v2.rules import check, context_for_month, placement_for_class
    today = today or clock.today()
    to_date = str(to_date)[:10]
    src_board = _board(month, today)
    cls = find_class(src_board, class_id, class_date)
    if cls is None:
        raise RescheduleError(404, "That class is no longer in the schedule; refresh.")
    if str(cls.get("date")) < today.isoformat():
        raise RescheduleError(409, "That class has already happened; it can't be moved.")
    roster = list(cls.get("student_ids") or [])
    moving = [str(x) for x in (student_ids or roster)]
    if not moving or any(x not in roster for x in moving):
        raise RescheduleError(400, "Pick students who are in this class.")
    board = src_board if to_date[:7] == str(month)[:7] else _board(to_date[:7], today)
    src_date = str(cls.get("date"))[:10]
    classes = [dict(c, student_ids=[x for x in (c.get("student_ids") or []) if x not in moving])
               if (c.get("class_id") == cls.get("class_id") and str(c.get("date"))[:10] == src_date) else c
               for c in board.eff.get("scheduled_classes", [])]
    ctx = context_for_month(board.config, classes, board.students.values(), board.coaches, today=today, protected_months=(),
                            quotas=board.quotas, mode="manual")
    src_start = parse_time_to_minutes(cls.get("time_slot") or "") or 0
    out = []
    for c in classes:
        if str(c.get("date"))[:10] != to_date or (c.get("class_id") == cls.get("class_id") and str(c.get("date"))[:10] == src_date):
            continue
        if only_class_id and c.get("class_id") != only_class_id:
            continue
        if c.get("tournament") or c.get("is_tournament") or not c.get("student_ids"):
            continue
        if any(x in (c.get("student_ids") or []) for x in moving):
            continue
        found = [v for v in check(ctx, placement_for_class(c, board.students, moving)) if v.kind == "hard" and v.rule_id not in SKIP]
        cap = board.cap(c) if hasattr(board, "cap") else None
        row = dict(_ref(c), seats_free=(max(0, cap - len(c.get("student_ids") or [])) if cap is not None else None),
                   ok=not found, reasons=list(dict.fromkeys(v.text for v in found)))
        if row["ok"]:
            row["ops"] = move_student_ops(cls, c, moving)
        out.append(row)
    out.sort(key=lambda r: (0 if r["ok"] else 1, abs((parse_time_to_minutes(r["time_slot"] or "") or 0) - src_start), r["time_slot"] or "", r["coach"]))
    return {"class": _ref(cls), "to_date": to_date, "student_ids": moving, "classes": out}


# ── A coach clash (H6 part 2): the Admin picks which class the coach keeps ─────

def clash_options(month: str, class_id: str, to_date: str, to_start: str, to_coach: str, today: Optional[date] = None,
                  class_date: Optional[str] = None) -> Dict[str, Any]:
    """
    The coach the Admin picked already teaches another class then. Nothing was saved; this works out both ways out:
      keep_other   the coach keeps the class they already teach; the moved class gets a free coach at the new time
                   (qualified first, then the students they know)
      keep_moving  the coach takes the moved class; the class they teach then gets a free substitute (the students they
                   know first, then priority) — that change first, then the move, in one change set
    A way with no free coach is returned without ops and with the reason: the card stays "needs your decision".
    """
    from app.engine import clock
    from app.engine_v2 import events as E
    today = today or clock.today()
    t = parse_time_to_minutes(str(to_start or ""))
    coach = canonical_coach_name(to_coach)
    to_date = str(to_date)[:10]
    if t is None or not coach:
        raise RescheduleError(400, "Pick a time and a coach.")
    cls = find_class(_board(month, today), class_id, class_date)
    if cls is None:
        raise RescheduleError(404, "That class is no longer in the schedule; the clash is gone.")
    g = _Grid(cls, to_date, today)
    other = g.clash(t, coach)
    if other is None:
        return {"class": _ref(cls), "clash": None, "ways": [], "note": "The coach is free at that time now: reschedule it as usual."}
    slot = format_minutes_to_slot_time(t)
    move = lambda c_to: {"op": "move_class", "class_id": cls["class_id"], "month": month, "date": str(cls["date"])[:10], "to_date": to_date,
                         "to_start": slot, "to_coach": c_to, "subtype": "reschedule", "reason": "Reschedule (coach clash resolved)",
                         "label": f"{cls.get('time_slot')} {str(cls['date'])[:10]} → {slot} {to_date} with {c_to}"}
    ways = []
    # 0. MASTER_ENGINEERING_PROMPT A1: the students JOIN the class the coach already teaches then (that class stays exactly
    #    as it is — same id, coach, time, students — and gains them; the moved class is cancelled once empty)
    joined = join_options(month, class_id, to_date, today=today, class_date=class_date, only_class_id=other["class_id"])["classes"]
    if joined and joined[0]["ok"]:
        ways.append({"keep": "join", "coach": coach, "ops": joined[0]["ops"],
                     "text": f"The students join {coach}'s {other['time_slot']} class ({other['students']} students now); "
                             f"that class stays as it is and the moved class is cancelled."})
    # 1. the coach keeps the other class: another coach for the moved class
    blocked = g.day_blockers()
    free = [] if blocked else [c for c in _order([g.cell(t, x) for x in g.coaches() if x != coach]) if c["free"] and c["qualified"]]
    if free:
        ways.append({"keep": "other", "coach": free[0]["coach"], "ops": [move(free[0]["coach"])],
                     "text": " ".join([f"{coach} keeps the {other['time_slot']} class; the moved class goes to {free[0]['coach']}.", *free[0]["notes"]])})
    else:
        ways.append({"keep": "other", "coach": None, "ops": [],
                     "text": f"{coach} keeps the {other['time_slot']} class, but no other qualified coach is free at {slot} on {to_date}.",
                     "reason": (blocked or ["No qualified coach is free then."])[0]})
    # 2. the coach takes the moved class: a substitute for the other class
    ctx = E.build_context(to_date[:7], today)
    rctx = E._rule_ctx(ctx, ctx.classes)
    other_cls = next((c for c in ctx.classes if c.get("class_id") == other["class_id"] and str(c.get("date"))[:10] == to_date), None)
    subs = E.substitutes(ctx, rctx, other_cls, coach) if other_cls is not None else []
    if subs and parallel_on(ctx.config):     # with several classes at once, another one may still stand in the way when this one goes
        rest = _Grid(cls, to_date, today)
        rest.ctx = E._rule_ctx(ctx, [c for c in ctx.classes if c is not other_cls])
        if rest.check(t, coach, only=["COACH_NO_OVERLAP"]):
            subs = []
    away = next((v.text for v in g.check(t, coach, only=["COACH_ON_LEAVE"])), None)     # on leave or on a break: nothing new for them
    if away:
        ways.append({"keep": "moving", "coach": None, "ops": [], "text": f"{coach} cannot take the moved class: {away}", "reason": away})
    elif other_cls is not None and subs:
        sub = subs[0]["coach"]
        ways.append({"keep": "moving", "coach": sub, "ops": [
            {"op": "move_class", "class_id": other_cls["class_id"], "month": to_date[:7], "date": to_date, "to_date": to_date,
             "to_start": other_cls.get("time_slot"), "to_coach": sub, "subtype": "reschedule", "reason": f"Coach clash: covering for {coach}",
             "label": f"{other_cls.get('time_slot')} {to_date}: {sub} instead of {coach}"},
            move(coach)],
            "text": f"{coach} takes the moved class; {sub} takes the {other['time_slot']} class"
                    + (f" (knows {subs[0]['knows_students']} of its students)" if subs[0]["knows_students"] else "") + "."})
    else:
        ways.append({"keep": "moving", "coach": None, "ops": [],
                     "text": f"{coach} takes the moved class, but nobody qualified is free to take the {other['time_slot']} class.",
                     "reason": "No qualified substitute is free then."})
    return {"class": _ref(cls), "to": {"date": to_date, "time_slot": slot, "coach": coach}, "clash": other, "ways": ways}

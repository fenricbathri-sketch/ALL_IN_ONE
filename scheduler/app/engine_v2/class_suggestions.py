"""
Action Center: single-class suggestions and day reasons for a student missing classes (owner 2026-12-20,
docs/PLAN_coach_use_2026-12-20.md §4–5).

Suggestions — up to 15 per student, each one class (date, time, coach, seats):
  • the student's own coach first (up to 6), then the other listed coaches in the order of the priority line (up to 15 in
    all), several coaches before a second date of the same one; the line is an order, never a limit, so the last coach
    on it is offered like any other;
  • options that keep every rule first; after them options that bend a rule, each with a warning naming it:
    "a day the student did not pick (ask the family)" and "one level apart";
  • never a second class on one day (owner 2026-12-20: a student never has two classes on one day).
Nothing changes here: the Admin picks one, the web turns it into a change set (preview → OK → apply → Undo, audited); a
rule-bending one shows its break in the preview and needs the Admin's reason.

Day reasons — the card's headline: for each weekday the student comes, whether every date left already has a class (the
student's days are used up) or no listed coach could take the student on some dates (every coach full / no coach works
then). The two have different fixes (ask the family for another day vs. a coach opening a time), so they are never mixed.
"""
import hashlib
import threading
import time
from collections import defaultdict
from typing import Any, Dict, List, Optional, Tuple

from app.config import batch_max_capacity, shares_class
from app.engine.reason_text import coach_label, friendly_date, friendly_time, join_words
from app.engine.time_utils import normalize_start_time

MAX_TOTAL, MAX_OWN = 15, 6
MAX_OTHERS = MAX_TOTAL - MAX_OWN            # owner answer D: up to 6 with the own coach, then up to 9 with other coaches
WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
RULE_WARNINGS = {
    "day_not_picked": "{first} did not pick {weekday}s: ask the family first",
    "time_not_picked": "{first} did not pick this time on {weekday}s: ask the family first",
    "level_apart": "One level apart: needs your OK",
}
ANY_TIME = ("05:00", "23:00")               # 'time not picked': the coaches' own hours decide (only the academy's start times count)
_CACHE: Dict[tuple, Dict[str, Any]] = {}
_CACHE_LOCK = threading.Lock()
_WARMING: set = set()                       # (month, version) being worked out in the background
# SCH-07: calculations that failed, per student and schedule version. A failing student is worked out at most MAX_TRIES times
# for one version (inline or in the background), then the card says "could not be worked out" instead of "pending" forever
# or "no class fits"; a newer schedule version (any change) or Try again (forget_failures) works it out afresh.
_FAILED: Dict[tuple, int] = {}
MAX_TRIES = 2
BUDGET_S = 1.0                              # inside a board read; the rest in the background (busy academy: ~50 ms a student)


def _first(student: Dict[str, Any]) -> str:
    return str(student.get("student_name") or student.get("student_id") or "The student").split()[0]


def make_ref(rule: Optional[str], d: str, start: str, coach: str) -> str:
    """A short id the browser sends back (letters, digits and _ only): the web's fix route accepts nothing else."""
    raw = f"{rule or ''}|{d}|{start}|{coach}"
    return "one_" + hashlib.sha1(raw.encode("utf-8")).hexdigest()[:16]


def _view(u: Dict[str, Any], ctx: Any, own: Optional[str], rule: Optional[str], first: str) -> Dict[str, Any]:
    start = normalize_start_time(u.get("start_time") or "") or str(u.get("start_time") or "")
    coach = str(u.get("coach_id") or "")
    cap = batch_max_capacity(ctx.btype) if ctx.btype else 1
    before = int(u.get("occupancy_before") or 0)
    joins = not u.get("is_new_slot")
    seats = (f"joins a class of {before} (of {cap})" if joins and shares_class(ctx.btype) else "new class")
    return {
        "ref": make_ref(rule, u["date"], start, coach), "date": u["date"], "weekday": u.get("day") or "", "time": start,
        "when": f"{friendly_date(u['date'])} · {friendly_time(start)}", "coach": coach, "coach_label": coach_label(coach),
        "own_coach": bool(own) and coach == own, "action": "join" if joins else "new", "class_id": u.get("class_id"),
        "seats_before": before if joins else 0, "seats_after": (before + 1) if joins else 1, "capacity": cap, "seats": seats,
        "rule": rule, "warning": RULE_WARNINGS[rule].format(first=first, weekday=u.get("day") or "that day") if rule else None,
    }


def _order(units: List[Dict[str, Any]], ctx: Any) -> List[Dict[str, Any]]:
    """Best first: a seat in a class before a new class (fuller first), earlier date, earlier time."""
    return sorted(units, key=lambda u: (1 if u.get("is_new_slot") else 0, -int(u.get("occupancy_before") or 0), u["date"],
                                        normalize_start_time(u.get("start_time") or "") or ""))


def _spread(units: List[Dict[str, Any]], ctx: Any, limit: int) -> List[Dict[str, Any]]:
    """Coaches in the order of the priority line, one option each per round (each coach's best date first), so the list
    shows several coaches, down to the end of the line, before a second date of the same coach."""
    by_coach: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    for u in _order(units, ctx):
        by_coach[u["coach_id"]].append(u)
    coaches = sorted(by_coach, key=lambda c: (ctx.coach_rank(c), c))
    out: List[Dict[str, Any]] = []
    rnd = 0
    while len(out) < limit and any(len(by_coach[c]) > rnd for c in coaches):
        for c in coaches:
            if rnd < len(by_coach[c]) and len(out) < limit:
                out.append(by_coach[c][rnd])
        rnd += 1
    return out


def _distinct(units: List[Dict[str, Any]], taken_dates: set) -> List[Dict[str, Any]]:
    """One option per date and coach (the best one), never on a date the student already has a class."""
    seen, out = set(), []
    for u in units:
        k = (u["date"], u["coach_id"])
        if u["date"] in taken_dates or k in seen:
            continue
        seen.add(k)
        out.append(u)
    return out


def _pick(units: List[Dict[str, Any]], ctx: Any, own: Optional[str], room: int, own_room: int = MAX_OWN,
          others_room: int = MAX_OTHERS) -> List[Dict[str, Any]]:
    """Own coach first (best dates, at most `own_room`: what is left of the 6 for the whole list), then the other coaches
    (at most `others_room`: what is left of the 9 for the whole list), never more than `room` in all."""
    mine = [u for u in units if own and u["coach_id"] == own]
    others = [u for u in units if not (own and u["coach_id"] == own)]
    first = _order(mine, ctx)[:max(0, min(own_room, room))]
    return first + _spread(others, ctx, max(0, min(others_room, room - len(first))))


def _own_left(items: List[Dict[str, Any]]) -> int:
    """What is left of the 6 own-coach options for the whole list (owner answer D, report 2026-12-21: not 6 per tier)."""
    return MAX_OWN - sum(1 for i in items if i.get("own_coach"))


def _others_left(items: List[Dict[str, Any]]) -> int:
    """What is left of the 9 other-coach options for the whole list (owner answer D; review 2026-12-21: a student with few
    or no own-coach options got up to 15 from other coaches)."""
    return MAX_OTHERS - sum(1 for i in items if not i.get("own_coach"))


def _own_days(ctx: Any) -> List[str]:
    return [d for d in WEEKDAYS if ctx.day_starts(d)]


def _widened(student: Dict[str, Any], ctx: Any) -> Optional[Dict[str, Any]]:
    """The student with their own times also on the weekdays they did not pick (Monday–Saturday): only to find the
    'ask the family' options. None when the student has no times to copy."""
    from app.engine.compensation_request import stored_windows, with_windows
    own = stored_windows(student)
    pairs = sorted({(w["start"], w["end"]) for ws in own.values() for w in ws})
    if not pairs:
        return None
    days = {d: pairs for d in WEEKDAYS[:6]}
    days.update({d: [(w["start"], w["end"]) for w in ws] for d, ws in own.items()})
    return with_windows(student, days)


def _day_reasons(student: Dict[str, Any], ctx: Any, normal: List[Dict[str, Any]], attempts: Dict[str, list],
                 scheduled: int, required: int) -> Dict[str, Any]:
    first, level = _first(student), ctx.level or "this level"
    own_days = _own_days(ctx)
    # a date some coach was tried on and refused (busy, full, not working then) counts as "full"; a time outside the academy's
    # hours is not a full coach: that date is "no coach works then" (review 2026-12-21)
    tried_dates = {a[1] for code, codes in attempts.items() if code != "outside_hours" for a in codes}
    open_dates = {u["date"] for u in normal}
    days: List[Dict[str, Any]] = []
    for day in own_days:
        dates = [d for d, wd in ctx.dates if wd == day]
        with_class = [d for d in dates if d in ctx.student_dates]
        free = [d for d in dates if d not in ctx.student_dates]
        blocked = [d for d in free if d not in open_dates]
        full = [d for d in blocked if d in tried_dates]
        no_coach = [d for d in blocked if d not in tried_dates]
        if not dates:
            text = f"{day}: no {day} is left this month."
        elif not free:
            text = f"{day}: {first} already has a class on every {day} left ({len(with_class)} of {len(dates)})."
        elif full or no_coach:
            parts = []
            if full:
                parts.append(f"every {level} coach is full at {first}'s times on {join_words([friendly_date(d) for d in full])}")
            if no_coach:
                parts.append(f"no {level} coach works at {first}'s times on {join_words([friendly_date(d) for d in no_coach])}")
            text = f"{day}: " + "; ".join(parts) + "."
        else:
            text = f"{day}: {len(free)} date{'s' if len(free) != 1 else ''} still free for a class."
        days.append({"weekday": day, "dates_left": len(dates), "with_class": len(with_class), "free": len(free),
                     "coaches_full": full, "no_coach": no_coach, "text": text})

    free_total = sum(d["free"] for d in days)
    blocked_total = sum(len(d["coaches_full"]) + len(d["no_coach"]) for d in days)
    names = join_words([d["weekday"] for d in days]) or "none"
    possible = scheduled + free_total - blocked_total
    if not own_days:
        cause, headline = "days_full", f"{first} has no weekday with times this month: add {first}'s days and times."
    elif free_total == 0:
        cause = "days_full"
        headline = (f"{first}'s days are full: {names} — a class on every one left this month. Only {scheduled} of {required} "
                    f"classes fit these days. Ask the family for another day (suggestions below with a warning).")
    elif blocked_total and not open_dates:
        cause = "coaches_full"
        if any(d["coaches_full"] for d in days):
            headline = (f"All coaches are full on {first}'s days: no listed {level} coach can take {first} on the {blocked_total} free "
                        f"date{'s' if blocked_total != 1 else ''} left ({names}).")
        else:       # nobody was even tried: no listed coach works at the student's times (not "full")
            headline = (f"No listed {level} coach works at {first}'s times on the {blocked_total} free "
                        f"date{'s' if blocked_total != 1 else ''} left ({names}).")
    elif blocked_total:
        cause = None
        headline = (f"Only {possible} of {required} classes fit: on {blocked_total} of {first}'s free dates every {level} coach is "
                    f"full or nobody works then.")
    else:
        cause, headline = None, ""
    return {"cause": cause, "headline": headline, "days": days}


def _key(month: str, version: Optional[int], student: Dict[str, Any], need: int) -> tuple:
    return (month, version, student.get("student_id"), need, str(student.get("student_level")), str(student.get("batch_type")))


def cached(month: str, student: Dict[str, Any], need: int, version: int) -> Optional[Dict[str, Any]]:
    with _CACHE_LOCK:
        return _CACHE.get(_key(month, version, student, need))


def failed(month: str, student: Dict[str, Any], need: int, version: Optional[int]) -> bool:
    with _CACHE_LOCK:
        return _FAILED.get(_key(month, version, student, need), 0) >= MAX_TRIES


def note_failure(month: str, student: Dict[str, Any], need: int, version: Optional[int], e: BaseException) -> None:
    """Counts a failed calculation; the error text stays in the engine's log (never in an answer)."""
    print(f"[ACTION CENTER] suggestions for {student.get('student_id')} not computed: {type(e).__name__}: {str(e)[:200]}", flush=True)
    key = _key(month, version, student, need)
    with _CACHE_LOCK:
        if len(_FAILED) > 2000:
            _FAILED.clear()
        _FAILED[key] = _FAILED.get(key, 0) + 1


def forget_failures(month: Optional[str] = None) -> None:
    """Try again: the failed calculations of this month (all months when None) are worked out afresh."""
    with _CACHE_LOCK:
        for k in [k for k in _FAILED if month is None or k[0] == month]:
            _FAILED.pop(k, None)


def warming(month: str, version: int) -> bool:
    with _CACHE_LOCK:
        return (month, version) in _WARMING


def warm(month: str, version: int, jobs: List[Tuple[Dict[str, Any], int, Optional[int]]], eff: Dict[str, Any]) -> None:
    """Works out the students a board read had no time for, one after the other, in one background thread per schedule
    version (the page looks again while some are pending). A newer schedule version makes these answers unused."""
    tag = (month, version)
    with _CACHE_LOCK:
        if tag in _WARMING:
            return
        _WARMING.add(tag)

    def work():
        try:
            for student, need, required in jobs:
                if failed(month, student, need, version):
                    continue
                try:
                    suggestions_for(month, student, need, eff, required=required, version=version)
                except Exception as e:
                    note_failure(month, student, need, version, e)
        finally:
            with _CACHE_LOCK:
                _WARMING.discard(tag)
    threading.Thread(target=work, name=f"suggestions-{month}-{version}", daemon=True).start()


def suggestions_for(month: str, student: Dict[str, Any], need: int, eff: Dict[str, Any], required: Optional[int] = None,
                    version: Optional[int] = None) -> Dict[str, Any]:
    """{"items": [...up to 15], "reasons": {cause, headline, days}} for one student missing `need` classes. Read only."""
    key = _key(month, version, student, need)
    if version is not None:
        with _CACHE_LOCK:
            hit = _CACHE.get(key)
        if hit is not None:
            return hit
    out = _compute(month, student, need, eff, required)
    if version is not None:
        with _CACHE_LOCK:
            if len(_CACHE) > 2000:
                _CACHE.clear()
            _CACHE[key] = out
    return out


def _open_units(ctx: Any, rejections: Dict[str, int], attempts: Optional[Dict[str, list]] = None) -> List[Dict[str, Any]]:
    """The engine's single-class options without those on a holiday or on the coach's leave (the option builder checks that for new
    classes only: a class still in the schedule on such a day kept offering its free seat; review 2026-12-21)."""
    from app.engine.closures import coach_closed
    from app.engine.option_builder import gather_units
    from app.engine.suggestion_engine import ENGINE_SETTINGS
    return [u for u in gather_units(ctx, ENGINE_SETTINGS, rejections, attempts) if not coach_closed(u["date"], u.get("coach_id"), ctx.cfg)]


def _nearest_first(units: List[Dict[str, Any]], ctx: Any) -> List[Dict[str, Any]]:
    """For 'time not picked': a free seat first, then the time closest to the times the student did pick (a student who picked
    evenings is offered 8 PM, not 9 AM)."""
    from app.engine.time_utils import parse_time_to_minutes
    own = sorted({parse_time_to_minutes(t) for d in WEEKDAYS for t in ctx.day_starts(d)})

    def key(u: Dict[str, Any]) -> tuple:
        t = parse_time_to_minutes(u.get("start_time"))
        return (1 if u.get("is_new_slot") else 0, min((abs(t - o) for o in own), default=0), t)
    return sorted(units, key=key)


def _compute(month: str, student: Dict[str, Any], need: int, eff: Dict[str, Any], required: Optional[int]) -> Dict[str, Any]:
    from app.engine.suggestion_engine import _PlanContext
    classes = eff.get("scheduled_classes", [])
    ctx = _PlanContext(student, classes, month)
    own = ctx.existing_coach
    first = _first(student)
    rejections: Dict[str, int] = defaultdict(int)
    attempts: Dict[str, list] = defaultdict(list)
    units = _open_units(ctx, rejections, attempts)
    taken = set(ctx.student_dates)
    exact = _distinct([u for u in units if not u.get("requires_confirmation")], taken)
    apart = _distinct([u for u in units if u.get("requires_confirmation")], taken)
    items = [_view(u, ctx, own, None, first) for u in _pick(exact, ctx, own, MAX_TOTAL)]

    if len(items) < MAX_TOTAL:
        own_days = set(_own_days(ctx))
        wide = _widened(student, ctx)
        if wide is not None:
            wctx = _PlanContext(wide, classes, month)
            wctx.existing_coach = own
            more = [u for u in _open_units(wctx, defaultdict(int)) if u.get("day") not in own_days
                    and u.get("day") != "Sunday" and not u.get("requires_confirmation")]
            items += [_view(u, ctx, own, "day_not_picked", first)
                      for u in _pick(_distinct(more, taken), wctx, own, MAX_TOTAL - len(items), _own_left(items), _others_left(items))]
    if len(items) < MAX_TOTAL and apart:
        items += [_view(u, ctx, own, "level_apart", first)
                  for u in _pick(apart, ctx, own, MAX_TOTAL - len(items), _own_left(items), _others_left(items))]
    if len(items) < MAX_TOTAL:
        # Owner 2026-12-21 (live January 2027, a Sunday-only student had none): every problem gets suggestions. Last, the coaches'
        # free times Monday–Saturday at any time (not only the student's), each with a warning; never a date already offered.
        from app.engine.compensation_request import with_windows
        anytime = with_windows(student, {d: [ANY_TIME] for d in WEEKDAYS[:6]})
        actx = _PlanContext(anytime, classes, month)
        actx.existing_coach = own
        offered = taken | {i["date"] for i in items}
        late = [u for u in _open_units(actx, defaultdict(int)) if u.get("day") != "Sunday"
                and not u.get("requires_confirmation")]
        items += [_view(u, ctx, own, "time_not_picked", first)
                  for u in _pick(_distinct(_nearest_first(late, ctx), offered), actx, own, MAX_TOTAL - len(items), _own_left(items), _others_left(items))]

    scheduled = len(taken)
    reasons = _day_reasons(student, ctx, exact + apart, attempts, scheduled, int(required or scheduled + need))
    return {"items": items[:MAX_TOTAL], "reasons": reasons, "own_coach": own}


def find(month: str, student: Dict[str, Any], need: int, eff: Dict[str, Any], ref: str, version: Optional[int] = None) -> Optional[Dict[str, Any]]:
    """The suggestion with this ref, worked out again against the schedule as it is now (None = no longer on offer)."""
    got = suggestions_for(month, student, need, eff, version=version)
    return next((s for s in got["items"] if s["ref"] == ref), None)

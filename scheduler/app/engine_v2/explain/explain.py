"""
Plain-words explanations for Engine v2 (Group H, H3 — ported from the earlier Engine v2, adapted to Clevermate).

explain_placement  the routine a student got, in words, and up to two next-best choices of a different kind (another
                   time, another coach), with what each would have cost ("8 PM with the same coach: 2nd choice time").
explain_gap        why classes are missing, coach by coach, e.g. "Tue and Thu at 7 PM: A and B already teach then; C is
                   at the daily limit; D does not work then". Four kinds: no coach at those hours / classes full / the
                   student's days and times are too narrow / too few students for a class (a batch type that starts none
                   under its minimum) — plus the smallest changes that would open a class (levers).

Nothing names a coach or a student in code; everything comes from the data. Sundays are tournaments (Q78), so no
regular Sunday class is suggested, unless the academy wants regular classes on Sunday (plan_days).
"""
from collections import Counter, defaultdict
from datetime import date
from typing import Any, Dict, List, Optional, Tuple

from app.config import may_start_class
from app.engine.reason_text import class_too_small_text
from app.engine.time_utils import format_minutes_to_slot_time, get_day_name

WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]

PART_WORDS = {"time_choice": "a later choice of time", "outside_day_preference": "outside the day's preferred times",
              "not_a_preferred_day": "not a preferred day", "join_or_new": "a new class instead of joining one",
              "free_seat_first": "a free seat in a class that is there",
              "one_level_apart": "one level apart", "not_preferred_coach": "not the preferred coach",
              "coach_rank": "lower on the coach list", "outside_coach_preferred": "outside the coach's preferred timing",
              "last_resort": "a last-resort coach for this level", "coach_load": "a coach whose hours are fuller"}


def short_time(minutes: int) -> str:
    t = format_minutes_to_slot_time(minutes)  # "07:00 PM"
    h, rest = t.split(":")
    mm, ap = rest.split(" ")
    return f"{int(h)}{'' if mm == '00' else ':' + mm} {ap}"


def days_text(days: List[str]) -> str:
    days = sorted(set(days), key=lambda d: WEEKDAYS.index(d) if d in WEEKDAYS else 9)
    short = [d[:3] for d in days]
    if not short:
        return ""
    return short[0] if len(short) == 1 else ", ".join(short[:-1]) + " and " + short[-1]


def _names(names: List[str]) -> str:
    names = sorted(set(names))
    return names[0] if len(names) == 1 else ", ".join(names[:-1]) + " and " + names[-1]


def routine_text(got: List[Tuple[str, Any]]) -> str:
    """'Tue and Thu 7 PM with COACH; Sat 6 PM with OTHER' from (date, class) pairs."""
    groups: Dict[Tuple[int, str], List[str]] = defaultdict(list)
    for d, cls in got:
        wd = cls.day or get_day_name(date.fromisoformat(d))
        if wd not in groups[(cls.start_min, cls.coach_key)]:
            groups[(cls.start_min, cls.coach_key)].append(wd)
    parts = [f"{days_text(days)} {short_time(t)} with {coach}" for (t, coach), days in
             sorted(groups.items(), key=lambda kv: (min(WEEKDAYS.index(x) for x in kv[1]), kv[0]))]
    return "; ".join(parts)


def explain_placement(s, mm, sol, got, config) -> Dict[str, Any]:
    """The routine in words and up to 2 alternatives of a different kind (another time, another coach) that still had room."""
    if not got:
        return {"routine": "", "classes": 0, "alternatives": []}
    chosen = sol.chosen.get(s.idx, []) if sol is not None else []
    taken: Counter = Counter()
    if sol is not None:
        for oi_list in sol.chosen.values():
            for oi in oi_list:
                taken[mm.options[oi].sess] += 1
    out: Dict[str, Any] = {"routine": routine_text(got), "classes": len(got), "alternatives": []}
    best: Dict[str, tuple] = {}
    mine = {(c.day, c.start_min, c.coach_key) for _, c in got}      # (a merged class may have another coach than the routine chosen)
    for oi in chosen:
        o = mm.options[oi]
        sess = mm.sessions[o.sess]
        for aj in mm.by_student.get(s.idx, []):
            if aj == oi:
                continue
            a = mm.options[aj]
            alt = mm.sessions[a.sess]
            if alt.weekday != sess.weekday or (alt.start == sess.start and alt.coach == sess.coach) or (alt.weekday, alt.start, alt.coach) in mine:
                continue
            free = alt.cap - taken[a.sess] if (alt.kind == "join" or a.sess in sol.opened) else alt.cap
            if free <= 0:
                continue
            kind = "another time" if alt.start != sess.start else "another coach"
            key = (-len(a.dates), a.cost, alt.start, alt.coach)
            if kind not in best or key < best[kind][0]:
                best[kind] = (key, o, a, alt)
    load = Counter(mm.coach_counted)                # each coach's classes with the new ones of this answer
    for si in sol.opened if best else ():
        load[mm.sessions[si].coach] += len(mm.sessions[si].dates)

    def parts(x) -> Dict[str, int]:
        """Everything this option costs per class: the student's part, and for a new class what opening it costs its coach."""
        at = mm.sessions[x.sess]
        if at.kind != "new":
            return dict(x.parts)
        n = load[at.coach] + (0 if x.sess in sol.opened else 1)
        own = {**at.open_parts, "coach_load": mm.load_cost(at.coach, n) - mm.load_cost(at.coach, n - 1)}
        return {k: x.parts.get(k, 0) + own.get(k, 0) for k in {**x.parts, **own}}
    for kind in ("another time", "another coach"):
        if kind not in best:
            continue
        _, o, a, alt = best[kind]
        costs_a, costs_o = parts(a), parts(o)
        extra = sum(costs_a.values()) - sum(costs_o.values())
        worse = [PART_WORDS.get(k, k) for k, v in costs_a.items() if v > costs_o.get(k, 0)]
        out["alternatives"].append({
            "kind": kind,
            "text": f"{alt.weekday[:3]} {short_time(alt.start)} with {alt.coach}" + (" (joins a class)" if alt.kind == "join" else " (a new class)"),
            "extra_cost_per_class": extra,
            "why_not": ", ".join(worse) if worse else ("the same cost; fewer seats left" if extra == 0 else "costs more"),
        })
    return out


def _blocker(coach: str, wd: str, t: int, d: str, s, state, rules, config) -> str:
    cls = state.coach_overlap(coach, d, t, s.level, s.btype)
    if cls is not None:
        if cls.start_min == t:
            comp, why = cls.join_compatibility(s.level, s.btype, config)
            if comp is None:
                return "full" if "full" in (why or "").lower() else "other class"
            return "free seat"
        return "teaches then"
    ok, why = rules.check_new_class(coach, wd, t, classes_that_day=state.coach_classes_on(coach, d),
                                    classes_this_month=state.coach_classes_in_month(coach, d[:7]), sunday_tournament=False)
    if ok:
        return "free" if may_start_class(s.btype, 1, config) else "too few students"
    w = (why or "").lower()
    if "already has" in w or "daily" in w:
        return "daily limit"
    if "monthly" in w:
        return "monthly limit"
    if "coordinator" in w:
        return "tournament only"
    if "leave" in w:
        return "on leave"
    return "does not work then"


WORDS = {"teaches then": "already teach then", "daily limit": "are at their daily limit", "monthly limit": "are at their monthly limit",
         "does not work then": "do not work then", "full": "have a full class then", "on leave": "are on leave",
         "other class": "teach a class of another level or batch type then", "tournament only": "take tournaments only",
         "too few students": "are free then, but too few students can come for a new class",
         "third coach": "are free then, but would be a third coach for the student (never allowed)",
         "cover limit": "are free then, but the second coach already has all the classes this batch type allows"}
WORDS_ONE = {"teaches then": "already teaches then", "daily limit": "is at the daily limit", "monthly limit": "is at the monthly limit",
             "does not work then": "does not work then", "full": "has a full class then", "on leave": "is on leave",
             "other class": "teaches a class of another level or batch type then", "tournament only": "takes tournaments only",
             "too few students": "is free then, but too few students can come for a new class",
             "third coach": "is free then, but would be a third coach for the student (never allowed)",
             "cover limit": "is free then, but the second coach already has all the classes this batch type allows"}


def explain_gap(s, mm, state, rules, config, got) -> Dict[str, Any]:
    """Why the student is short, per (weekday, time) the student can still come, coach by coach (plain words)."""
    from app.engine.closures import coach_closed
    from app.engine_v2.solver.model import plan_days
    from app.engine.coach_load import cover_pools
    from app.engine_v2.solver.place import _BuildChecks, _cover_of
    coaches = rules.qualified_coaches(s.level)
    busy_days = {d for d, _ in got}
    per_slot: Dict[Tuple[str, int], Dict[str, str]] = {}
    # the batch type's same-coach rule (owner 2026-12-20): a free coach who is neither the main nor the one allowed cover coach
    main = state.home_coach(s.sid)
    cover = _cover_of(s, main, state, config, _BuildChecks(config))
    allowed = {c for pool in cover_pools(cover, [c for c in coaches if c != main], s.btype, config) for c in pool}

    def ruled(c: str, d: str, why: str) -> str:
        if main is None or c == main or c in allowed or why not in ("free", "free seat") or coach_closed(d, main, config):
            return why
        return "cover limit" if c in cover else "third coach"

    for wd in plan_days(config):
        free_dates = [d for d in s.dates_by_wd.get(wd, []) if d not in busy_days and not state.student_busy(s.sid, d)]
        if not free_dates:
            continue
        d = free_dates[0]
        for t in s.starts_by_wd.get(wd, []):
            per_slot[(wd, t)] = {c: ("on leave" if coach_closed(d, c, config) else ruled(c, d, _blocker(c, wd, t, d, s, state, rules, config)))
                                 for c in coaches}
    if not coaches:
        return {"kind": "no coach", "text": f"No coach is listed for {s.level} (Coaches → levels).", "levers": []}
    if not per_slot:
        # Every date the student can come already has their class: the count is more than their own days give. Coaches are not the
        # limit, so say the numbers (owner 2026-12-20: "No free day is left" read like a coach shortage).
        own = len({d for v in s.dates_by_wd.values() for d in v} | set(s.extra_dates))
        per_day = int(getattr(config, "max_classes_per_student_per_day", 1) or 1)
        sunday = "" if getattr(config, "regular_classes_on_sunday", None) is True else ", no regular class on Sunday"
        return {"kind": "window too narrow",
                "text": (f"The student's days ({days_text(list(s.dates_by_wd)) or 'none'}) give only {own} class date(s) left this month "
                         f"({per_day} class a day{sunday}), and {s.quota} are needed. Every one of those dates has their class; "
                         f"more coaches cannot add any."),
                "levers": ["Ask the family for another day",
                           "Settings → Monthly classes: count by the usual weekdays (as many as the month has)"]}
    by_time_reason: Dict[Tuple[int, tuple], List[str]] = defaultdict(list)
    for (wd, t), reasons in per_slot.items():
        by_time_reason[(t, tuple(sorted(reasons.items())))].append(wd)
    sentences = []
    kinds: Counter = Counter()
    for (t, reasons), days in sorted(by_time_reason.items(), key=lambda kv: (-len(kv[1]), kv[0][0]))[:3]:
        groups: Dict[str, List[str]] = defaultdict(list)
        for coach, why in reasons:
            groups[why].append(coach)
            kinds[why] += 1
        bits = []
        for why, names in sorted(groups.items(), key=lambda kv: (-len(kv[1]), kv[0])):
            if why in ("free", "free seat"):
                bits.append(f"{_names(names)} could take it, but other students needed those seats more")
            else:
                bits.append(f"{_names(names)} {(WORDS if len(names) > 1 else WORDS_ONE).get(why, why)}")
        sentences.append(f"{days_text(days)} at {short_time(t)}: " + "; ".join(bits))
    if kinds["third coach"] + kinds["cover limit"] and not kinds["free"] + kinds["free seat"]:
        kind = "same coach rule"
    elif kinds["too few students"]:
        kind = "too few students"
    elif kinds["full"] + kinds["free seat"] + kinds["free"] > kinds["does not work then"] + kinds["teaches then"] + kinds["daily limit"]:
        kind = "classes full"
    elif len(s.dates_by_wd) <= 1 or sum(len(v) for v in s.starts_by_wd.values()) <= 2:
        kind = "window too narrow"
    else:
        kind = "no coach at those hours"
    head = {"no coach at those hours": f"No coach is free for {s.level} at the student's times.",
            "classes full": f"The {s.level} classes at the student's times are full.",
            "window too narrow": f"The student's days and times are narrow ({days_text(list(s.dates_by_wd))}).",
            "too few students": class_too_small_text(s.btype, config) if kind == "too few students" else "",
            "same coach rule": f"The student keeps one main coach and at most one other (Settings → Batch types → Most classes from a second coach); "
                               f"the coaches free at their times would break that."}[kind]
    levers, seen = [], set()
    for (wd, t), reasons in sorted(per_slot.items(), key=lambda kv: (WEEKDAYS.index(kv[0][0]), kv[0][1])):
        for coach, why in sorted(reasons.items()):
            if why in ("does not work then", "daily limit") and (coach, wd, t, why) not in seen:
                seen.add((coach, wd, t, why))
                levers.append(f"Ask {coach} to teach {wd[:3]} {short_time(t)}" if why == "does not work then"
                              else f"Raise {coach}'s daily limit on {wd}")
    return {"kind": kind, "text": head + " " + ". ".join(sentences) + ".", "levers": levers[:3]}


def gap_sentence(gap: Optional[Dict[str, Any]], placed: int, quota: int) -> str:
    """The one line the build's accountability record shows for a short student."""
    text = (gap or {}).get("text") or "No class with room and no free coach at the student's times."
    return f"NO_VALID_SLOT: Placed {placed} of {quota} classes. {text}"

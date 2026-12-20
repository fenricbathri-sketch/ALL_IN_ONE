"""
The ONE coach ranking (MASTER_ENGINEERING_PROMPT Part B2; plan docs/fixes/PLAN_MASTER_2026-12-13.md Phase 6).

Every feature that selects, ranks or suggests a coach — new-student placement, reschedules, make-up classes, vacant-class
takeovers, tournaments, suggestions, "who can take this?" lists and the solvers — orders coaches by `rank_coaches`.
Owner rule 2026-12-13: a priority change only affects NEW placements; existing classes keep their coach (K1 continuity
keeps a student with the coach of their current classes).

`rank_coaches(request, ctx)` is pure and deterministic: no database, no clock, no globals. `RankingContext` is built
once per run (coach → date → sorted busy intervals, coach → month load, level numbers, priority positions, tiers, the
last-assigned clock) and updated in place with `place()` / `unplace()`.

Step 1 — hard filters, in order; the first that fails is recorded in `blocked`:
    H1 NOT_ACTIVE · H2 COORDINATOR · H3 NOT_QUALIFIED · H4 TOURNAMENT_EXCLUDED · H5 OUTSIDE_HOURS · H6 DAILY_CAP ·
    H7 OVERLAP, then the engine's other hard coach rules: ON_LEAVE · IN_A_ROW · WEEKLY_CAP.
    The monthly target never filters (soft, noted in `reason`).
Step 2 — sort key (lower first):
    K1 continuity · K2 tier · WAVE how full the coach is (coach_load.py; owner 2026-12-20: a coach with almost no classes first,
    then everybody under 80 %, then in steps to 100 %) · K3 rank (highest level of the class) · K4 under target ·
    K5 over target · K6 load · K7 last assigned (older first, never = oldest) · K8 coach id.
Tournaments: H3 is skipped, coordinators come first in their configured order (K1), teachers by their best position
across the tournament's levels (K3); working hours / daily cap are not applied, as in the rule book (tournaments run on
their own day and limits).
"""
from dataclasses import dataclass, field
from datetime import date as Date
from typing import Any, Callable, Dict, Iterable, List, Optional, Sequence, Set, Tuple

# ── vocabulary ────────────────────────────────────────────────────────────────

ACTIVE, INACTIVE, DEPARTED = "ACTIVE", "INACTIVE", "DEPARTED"
TEACHER, COORDINATOR = "TEACHER", "COORDINATOR"
PRIMARY, NORMAL, LAST_RESORT = "PRIMARY", "NORMAL", "LAST_RESORT"
ALLOWED, ONLY, EXCLUDED = "ALLOWED", "ONLY", "EXCLUDED"
REGULAR, TOURNAMENT, MAKEUP, VACANT_TAKEOVER = "REGULAR", "TOURNAMENT", "MAKEUP", "VACANT_TAKEOVER"
KINDS = (REGULAR, TOURNAMENT, MAKEUP, VACANT_TAKEOVER)
TIER_ORDER = {PRIMARY: 0, NORMAL: 1, LAST_RESORT: 2}

# Rule ids in the order they are applied (also the order of the why_none summary)
RULES = ("NOT_ACTIVE", "COORDINATOR", "NOT_QUALIFIED", "TOURNAMENT_EXCLUDED", "OUTSIDE_HOURS", "DAILY_CAP", "OVERLAP",
         "ON_LEAVE", "IN_A_ROW", "WEEKLY_CAP")
_SUMMARY = {
    "NOT_ACTIVE": "not active", "COORDINATOR": "coordinator (tournaments only)", "NOT_QUALIFIED": "not qualified",
    "TOURNAMENT_EXCLUDED": "not for this kind of class", "OUTSIDE_HOURS": "outside hours", "DAILY_CAP": "at the daily limit",
    "OVERLAP": "already teaching at", "ON_LEAVE": "on leave", "IN_A_ROW": "at the classes-in-a-row limit",
    "WEEKLY_CAP": "at the weekly limit",
}
# A teacher listed for none of a tournament's levels (H3 does not apply to tournaments) sorts after every listed one.
# The one "not listed" position of this module; nothing else uses a stand-in rank.
UNLISTED = 10 ** 6


def _fmt(minutes: int) -> str:
    h, m = divmod(int(minutes), 60)
    return f"{(h % 12) or 12}:{m:02d} {'AM' if h < 12 else 'PM'}"


# ── data ──────────────────────────────────────────────────────────────────────

@dataclass(frozen=True)
class CoachSpec:
    """One coach as the ranking sees them (spec B2 §1). Ids are canonical: trimmed, upper-case, aliases resolved."""
    coach_id: str
    display_name: str = ""
    aliases: Tuple[str, ...] = ()
    status: str = ACTIVE                       # ACTIVE | INACTIVE | DEPARTED
    role: str = TEACHER                        # TEACHER | COORDINATOR
    default_tier: str = NORMAL                 # PRIMARY | NORMAL | LAST_RESORT
    tournaments: str = ALLOWED                 # ALLOWED | ONLY | EXCLUDED
    tournament_tier: Optional[str] = None      # used only for tournaments
    monthly_target_min: Optional[int] = None   # soft: ranking only
    monthly_target_max: Optional[int] = None   # soft: ranking only, never blocks
    # weekday ("Monday") → [(start_min, end_min, daily_max)]; None = no hours known (no new class)
    weekly_hours: Optional[Dict[str, Tuple[Tuple[int, int, int], ...]]] = None
    max_in_a_row: Optional[int] = None
    max_per_week: Optional[int] = None
    leave_dates: Tuple[str, ...] = ()          # "YYYY-MM-DD"
    tournament_daily_max: Optional[int] = None


@dataclass(frozen=True)
class LevelEntry:
    coach_id: str
    tier_override: Optional[str] = None


@dataclass(frozen=True)
class RankRequest:
    levels: Tuple[str, ...]                    # every student's level (1 or more)
    date: Date
    start_min: int
    duration_min: Optional[int] = None         # None = the context's class length
    kind: str = REGULAR
    student_id: Optional[str] = None           # gives the continuity coach(es)
    exclude_class_ids: Tuple[str, ...] = ()    # classes being moved / reassigned: not busy, not counted
    continuity_coach_ids: Optional[Tuple[str, ...]] = None   # explicit continuity (else from the context)
    batch_type: Optional[str] = None           # what the class is, for coaches who may have several at once (coach_capacity.py)
    students: int = 1


@dataclass(frozen=True)
class Ranked:
    coach_id: str
    tier: str
    rank: int
    load: int
    continuity: bool
    sort_key: Tuple
    reason: str


@dataclass(frozen=True)
class Blocked:
    coach_id: str
    rule: str
    reason: str


@dataclass(frozen=True)
class RankResult:
    ranked: Tuple[Ranked, ...]
    blocked: Tuple[Blocked, ...]
    chosen: Optional[str]
    why_none: Optional[str]

    def order(self) -> List[str]:
        return [r.coach_id for r in self.ranked]


# ── the context ───────────────────────────────────────────────────────────────

class HoursFacts:
    """Where working hours, the daily limit and leave come from. The default reads the CoachSpec; the engine adapter
    answers with the rule book's own functions, so ranking and the rule check can never disagree."""

    def hours(self, spec: CoachSpec, weekday: str, start_min: int, duration: int) -> Tuple[bool, int]:
        windows = (spec.weekly_hours or {}).get(weekday) or ()
        for a, b, cap in windows:
            if a <= start_min and start_min + duration <= b:
                return True, int(cap)
        return False, 0

    def leave(self, spec: CoachSpec, date_str: str) -> Optional[str]:
        return "leave" if date_str in spec.leave_dates else None


class RankingContext:
    """Built once per run. Pure data: ranking reads it, place() / unplace() update it in place."""

    def __init__(self, coaches: Iterable[CoachSpec], priority: Dict[str, Sequence[Any]], level_numbers: Dict[str, int],
                 classes: Iterable[Dict[str, Any]] = (), *, duration_min: int = 60, light_coach_monthly_classes: int = 5,
                 continuity_beats_tier: bool = True, last_assigned: Optional[Dict[str, Any]] = None,
                 student_preferred: Optional[Dict[str, str]] = None, coordinator_order: Sequence[str] = (),
                 facts: Optional[HoursFacts] = None, aliases: Optional[Dict[str, str]] = None, parallel: Any = None, loads: Any = None):
        """parallel: the engine's configuration when coaches may have several classes at once, else None (one at a time).
        loads: month -> coach_load.CoachLoad; without it every coach is in the same wave."""
        self.parallel = parallel
        self.loads = loads
        self.counted: Dict[Tuple[str, str], int] = {}   # (coach, month) -> classes that count for the waves
        self.what: Dict[Optional[str], Any] = {}        # class id -> what is taught in it (only with parallel)
        self.duration = int(duration_min or 60)
        self.light = int(light_coach_monthly_classes if light_coach_monthly_classes is not None else 5)
        self.continuity_beats_tier = bool(continuity_beats_tier)
        self.facts = facts or HoursFacts()
        self.level_numbers = {str(k).strip(): int(v) for k, v in (level_numbers or {}).items()}
        self.warnings: List[str] = []
        # canonical ids: alias → id (configured aliases first, then each coach's own)
        self.aliases: Dict[str, str] = {str(k).strip().upper(): str(v).strip().upper() for k, v in (aliases or {}).items()}
        specs = list(coaches)
        for s in specs:
            for a in s.aliases:
                self.aliases.setdefault(str(a).strip().upper(), s.coach_id)
        # departed coaches are not coaches any more: they appear nowhere (T10)
        self.specs: Dict[str, CoachSpec] = {}
        departed: Set[str] = set()
        for s in specs:
            cid = self.canonical(s.coach_id)
            if s.status == DEPARTED:
                departed.add(cid)
                continue
            self.specs[cid] = s if s.coach_id == cid else CoachSpec(**{**s.__dict__, "coach_id": cid})
        # LevelPriority: canonical ids, departed stripped, duplicates kept once (first wins, with a warning)
        self.priority: Dict[str, Tuple[LevelEntry, ...]] = {}
        for level, entries in (priority or {}).items():
            seen: Set[str] = set()
            out: List[LevelEntry] = []
            for e in entries or ():
                entry = e if isinstance(e, LevelEntry) else LevelEntry(str(e))
                cid = self.canonical(entry.coach_id)
                if not cid or cid in departed:
                    continue
                if cid in seen:
                    self.warnings.append(f"{cid} is listed twice for {level}; the first place is kept.")
                    continue
                seen.add(cid)
                out.append(LevelEntry(cid, entry.tier_override))
            self.priority[str(level).strip()] = tuple(out)
        self.position: Dict[Tuple[str, str], int] = {
            (lvl, e.coach_id): i + 1 for lvl, entries in self.priority.items() for i, e in enumerate(entries)}
        self.override: Dict[Tuple[str, str], Optional[str]] = {
            (lvl, e.coach_id): e.tier_override for lvl, entries in self.priority.items() for e in entries}
        self.coordinator_order = [self.canonical(c) for c in coordinator_order]
        # busy index and loads
        self.busy: Dict[Tuple[str, str], List[Tuple[int, int, Optional[str], bool]]] = {}
        self.month_load: Dict[Tuple[str, str], int] = {}
        self.class_month: Dict[Optional[str], Tuple[str, str]] = {}
        self.student_coaches: Dict[str, Set[str]] = {}
        for c in classes or ():
            self._index(c)
        self.student_preferred = {str(k): self.canonical(v) for k, v in (student_preferred or {}).items() if v}
        # K7: a logical clock (never the wall clock); seeded from stored values, which only need to sort
        seeds = {self.canonical(k): v for k, v in (last_assigned or {}).items() if v not in (None, "")}
        ordered = sorted(set(seeds.values()), key=lambda v: (str(type(v)), v))
        stamp = {v: i for i, v in enumerate(ordered)}
        self.last_assigned: Dict[str, int] = {k: stamp[v] for k, v in seeds.items()}
        self.clock = len(ordered)
        self._placements: Dict[int, Tuple] = {}
        self._next_token = 0

    # canonical ids (T11)
    def canonical(self, name: Optional[str]) -> str:
        clean = str(name or "").strip().upper()
        return self.aliases.get(clean, clean)

    def _index(self, c: Dict[str, Any], start: Optional[int] = None) -> None:
        coach = self.canonical(c.get("coach_name") or c.get("coach_id"))
        d = str(c.get("date") or "")[:10]
        s = start if start is not None else c.get("start_min")
        if s is None:
            from app.engine.rule_engine import parse_time_to_minutes
            s = parse_time_to_minutes(str(c.get("time_slot") or ""))
        if not coach or not d or s is None:
            return
        dur = int(c.get("duration_min") or self.duration)
        tour = bool(c.get("is_tournament") or c.get("tournament"))
        self.busy.setdefault((coach, d), []).append((int(s), int(s) + dur, c.get("class_id"), tour))
        if self.parallel is not None:
            from app.engine.coach_capacity import busy_of_row
            self.what[c.get("class_id")] = busy_of_row({**c, "start_min": int(s)}, self.duration)
        self.busy[(coach, d)].sort(key=lambda x: (x[0], str(x[2])))
        self.month_load[(coach, d[:7])] = self.month_load.get((coach, d[:7]), 0) + 1
        if self._counts(d, tour):
            self.counted[(coach, d[:7])] = self.counted.get((coach, d[:7]), 0) + 1
        if c.get("class_id"):
            self.class_month[c.get("class_id")] = (coach, d[:7])
        if not tour:
            comp = c.get("compensation_for") or {}
            for sid in c.get("student_ids") or ():
                if sid not in comp:  # a "C" class is not the student's routine
                    self.student_coaches.setdefault(str(sid), set()).add(coach)

    def _counts(self, d: str, tour: bool) -> bool:
        from app.engine.coach_load import counted_day
        return self.loads is not None and not tour and counted_day(Date.fromisoformat(d).strftime("%A"), self.loads.config)

    # ── updates in place (a placement and its rollback) ──
    def place(self, coach_id: str, day: Date, start_min: int, class_id: Optional[str] = None, student_ids: Sequence[str] = (),
              duration_min: Optional[int] = None, is_tournament: bool = False) -> int:
        cid = self.canonical(coach_id)
        before = self.last_assigned.get(cid)
        self._index({"coach_name": cid, "date": day.isoformat(), "start_min": start_min, "class_id": class_id,
                     "duration_min": duration_min, "is_tournament": is_tournament, "student_ids": list(student_ids)})
        self.clock += 1
        self.last_assigned[cid] = self.clock
        token = self._next_token
        self._next_token += 1
        self._placements[token] = (cid, day.isoformat(), int(start_min), class_id, before, tuple(student_ids), is_tournament)
        return token

    def unplace(self, token: int) -> None:
        cid, d, s, class_id, before, students, tour = self._placements.pop(token)
        rows = self.busy.get((cid, d), [])
        for i, row in enumerate(rows):
            if row[0] == s and row[2] == class_id:
                rows.pop(i)
                break
        self.month_load[(cid, d[:7])] = max(0, self.month_load.get((cid, d[:7]), 0) - 1)
        if self._counts(d, tour):
            self.counted[(cid, d[:7])] = max(0, self.counted.get((cid, d[:7]), 0) - 1)
        if before is None:
            self.last_assigned.pop(cid, None)
        else:
            self.last_assigned[cid] = before
        # the student's continuity set is rebuilt from what is still placed
        if students and not tour:
            for sid in students:
                still = any(sid in (p[5] or ()) and p[0] == cid for p in self._placements.values())
                if not still:
                    self.student_coaches.get(str(sid), set()).discard(cid)

    # ── reads ──
    def listed(self, level: str, coach_id: str) -> bool:
        return (str(level).strip(), coach_id) in self.position

    def classes_on(self, coach_id: str, d: str, exclude: Sequence[str] = ()) -> List[Tuple[int, int, Optional[str], bool]]:
        ex = set(exclude)
        return [r for r in self.busy.get((coach_id, d), []) if not (r[2] and r[2] in ex)]

    def load(self, coach_id: str, month: str, exclude: Sequence[str] = ()) -> int:
        n = self.month_load.get((coach_id, month), 0)
        for cid in exclude:
            if self.class_month.get(cid) == (coach_id, month):
                n -= 1
        return max(0, n)

    def counted_load(self, coach_id: str, month: str, exclude: Sequence[str] = ()) -> int:
        """The coach's classes that count for the waves, without the classes being moved."""
        gone = {c for c in exclude if c}
        mine = sum(1 for (coach, d), rows in self.busy.items() if gone and coach == coach_id and d[:7] == month
                   for _, _, class_id, tour in rows if class_id in gone and self._counts(d, tour))
        return max(0, self.counted.get((coach_id, month), 0) - mine)

    def continuity_for(self, student_id: Optional[str]) -> Set[str]:
        if not student_id:
            return set()
        out = set(self.student_coaches.get(str(student_id), set()))
        pref = self.student_preferred.get(str(student_id))
        if pref:
            out.add(pref)
        return out


def canonical_coach_id(name: Optional[str], ctx: Optional[RankingContext] = None) -> str:
    """Trim, upper-case, resolve aliases (the context's, or the engine configuration's when no context is given)."""
    if ctx is not None:
        return ctx.canonical(name)
    from app.config import canonical_coach_name
    return canonical_coach_name(name)


# ── the ranking ───────────────────────────────────────────────────────────────

def _ranking_level(levels: Sequence[str], ctx: RankingContext) -> Optional[str]:
    """Mixed classes rank by the highest level number (exact names; never prefix or alphabetical)."""
    known = [(ctx.level_numbers.get(str(l).strip()), str(l).strip()) for l in levels if str(l).strip()]
    numbered = [x for x in known if x[0] is not None]
    if numbered:
        return max(numbered)[1]
    return known[0][1] if known else None


def _tier(spec: CoachSpec, ctx: RankingContext, level: Optional[str], tournament: bool) -> str:
    over = ctx.override.get((level, spec.coach_id)) if level else None
    if tournament and spec.tournament_tier:
        return spec.tournament_tier
    return over or spec.default_tier or NORMAL


def _hard(spec: CoachSpec, req: RankRequest, ctx: RankingContext, levels: List[str]) -> Optional[Tuple[str, str]]:
    """The first hard rule the coach fails, as (rule, reason); None = eligible."""
    cid = spec.coach_id
    tour = req.kind == TOURNAMENT
    d = req.date.isoformat()
    weekday = req.date.strftime("%A")
    dur = int(req.duration_min or ctx.duration)
    # H1
    if spec.status != ACTIVE:
        return "NOT_ACTIVE", f"{cid} is not an active coach."
    # H2
    if spec.role == COORDINATOR and not tour:
        return "COORDINATOR", f"{cid} is a coordinator: tournaments only."
    # H3
    if not tour:
        for lvl in levels:
            if not ctx.listed(lvl, cid):
                return "NOT_QUALIFIED", f"{cid} is not listed for {lvl}."
    # H4
    if (tour and spec.tournaments == EXCLUDED) or (not tour and spec.tournaments == ONLY):
        return "TOURNAMENT_EXCLUDED", (f"{cid} does not run tournaments." if tour else f"{cid} runs tournaments only.")
    day_rows = ctx.classes_on(cid, d, req.exclude_class_ids)
    if not tour:
        # H5 / H6
        inside, cap = ctx.facts.hours(spec, weekday, req.start_min, dur)
        if not inside:
            return "OUTSIDE_HOURS", f"{cid} does not work {weekday} at {_fmt(req.start_min)}."
        if len(day_rows) >= cap:
            return "DAILY_CAP", f"{cid} already has {len(day_rows)} classes that day (most {cap} on {weekday})."
    elif spec.tournament_daily_max is not None:
        n = sum(1 for r in day_rows if r[3])
        if n >= spec.tournament_daily_max:
            return "DAILY_CAP", f"{cid} already runs {n} tournament(s) that day (most {spec.tournament_daily_max})."
    # H7 interval overlap: [s, e) against [start, start + duration)
    if ctx.parallel is not None:
        from app.engine.coach_capacity import Busy, clash
        new = Busy(req.start_min, dur, None, tuple(sorted(set(levels))), req.batch_type, req.students, tour)
        found = clash(cid, new, [ctx.what.get(i) or Busy(s, e - s, i, tournament=t) for s, e, i, t in day_rows], ctx.parallel)
        if found:
            return "OVERLAP", f"{cid} {found.text(_fmt)} on {d}."
    for s, e, _, _ in day_rows if ctx.parallel is None else ():
        if s < req.start_min + dur and req.start_min < e:
            return "OVERLAP", f"{cid} already teaches at {_fmt(s)} on {d}."
    # the engine's other hard coach rules
    leave = ctx.facts.leave(spec, d)
    if leave:
        return "ON_LEAVE", f"{cid} is on leave on {d} ({leave})."
    if not tour and spec.max_in_a_row:
        from app.engine_v2.rules.families import coach_run
        run = coach_run([r[0] for r in day_rows], req.start_min, dur)
        if run > spec.max_in_a_row:
            return "IN_A_ROW", f"{cid} would teach {run} classes in a row (most {spec.max_in_a_row})."
    if not tour and spec.max_per_week:
        from app.engine_v2.rules.families import week_dates
        n = sum(len(ctx.classes_on(cid, w, req.exclude_class_ids)) for w in week_dates(req.date))
        if n >= spec.max_per_week:
            return "WEEKLY_CAP", f"{cid} already has {n} classes that week (most {spec.max_per_week})."
    return None


def rank_coaches(req: RankRequest, ctx: RankingContext) -> RankResult:
    """Who can take this class, best first, and why the others can't. Pure: the same request on the same context always
    gives the same answer (T14)."""
    if req.kind not in KINDS:
        raise ValueError(f"Unknown kind {req.kind!r}.")
    tour = req.kind == TOURNAMENT
    levels = [str(l).strip() for l in req.levels if str(l or "").strip()]
    rank_level = _ranking_level(levels, ctx)
    month = req.date.isoformat()[:7]
    continuity = ({ctx.canonical(c) for c in req.continuity_coach_ids} if req.continuity_coach_ids is not None
                  else ctx.continuity_for(req.student_id))
    ranked: List[Ranked] = []
    blocked: List[Blocked] = []
    for cid in sorted(ctx.specs):
        spec = ctx.specs[cid]
        why = _hard(spec, req, ctx, levels)
        if why is not None:
            blocked.append(Blocked(cid, why[0], why[1]))
            continue
        tier = _tier(spec, ctx, rank_level, tour)
        load = ctx.load(cid, month, req.exclude_class_ids)
        if tour:
            is_coord = spec.role == COORDINATOR
            k1 = 0 if is_coord else 1
            if is_coord:
                k3 = ctx.coordinator_order.index(cid) + 1 if cid in ctx.coordinator_order else len(ctx.coordinator_order) + 1
            else:
                listed = [ctx.position[(l, cid)] for l in levels if (l, cid) in ctx.position]
                k3 = min(listed) if listed else UNLISTED
            cont = False
        else:
            cont = cid in continuity
            k1 = 0 if cont else 1
            k3 = ctx.position[(rank_level, cid)] if rank_level else UNLISTED
        lo = spec.monthly_target_min if spec.monthly_target_min is not None else ctx.light
        k4 = 0 if load < lo else 1
        k5 = 1 if (spec.monthly_target_max is not None and load >= spec.monthly_target_max) else 0
        k7 = ctx.last_assigned.get(cid, -1)
        k2 = TIER_ORDER.get(tier, 1)
        wave, full = 0, ""
        if not tour and ctx.loads is not None:
            counted, months = ctx.counted_load(cid, month, req.exclude_class_ids), ctx.loads(month)
            wave, full = months.wave(cid, counted, rank_level), months.percent_text(cid, counted)
        key = (k1, k2, wave, k3, k4, k5, load, k7, cid) if (ctx.continuity_beats_tier or tour) else (k2, k1, wave, k3, k4, k5, load, k7, cid)
        ranked.append(Ranked(cid, tier, k3, load, cont, key, _reason(spec, tier, k3, load, cont, rank_level, tour, levels, full)))
    ranked.sort(key=lambda r: r.sort_key)
    blocked.sort(key=lambda b: (RULES.index(b.rule), b.coach_id))
    chosen = ranked[0].coach_id if ranked else None
    return RankResult(tuple(ranked), tuple(blocked), chosen, None if ranked else _why_none(blocked, levels, ctx, tour))


def _reason(spec: CoachSpec, tier: str, rank: int, load: int, cont: bool, level: Optional[str], tour: bool, levels: List[str],
            full: str = "") -> str:
    lo, hi = spec.monthly_target_min, spec.monthly_target_max
    target = f" (target {lo if lo is not None else 0}–{hi})" if hi is not None else (f" (target at least {lo})" if lo is not None else "")
    if tour:
        where = ("coordinator" if spec.role == COORDINATOR else
                 f"best rank {rank} across {', '.join(levels)}" if rank != UNLISTED else "not listed for these levels")
    else:
        where = f"rank {rank} for {level}"
    text = f"{spec.coach_id}: {where}, {tier.lower().replace('_', ' ')} tier, {load} classes this month{target}{', ' + full if full else ''}"
    if cont:
        text += "; the student's current coach"
    if hi is not None and load >= hi:
        text += "; over the monthly target (information only)"
    return text


def _why_none(blocked: List[Blocked], levels: List[str], ctx: RankingContext, tour: bool) -> str:
    if not tour:
        for lvl in levels:
            if not any(ctx.specs.get(e.coach_id) and ctx.specs[e.coach_id].status == ACTIVE for e in ctx.priority.get(lvl, ())):
                return f"No active coach is listed for {lvl}"
    if not blocked:
        return "No coach is set up yet"
    parts = []
    for rule in RULES:
        rows = [b for b in blocked if b.rule == rule]
        if not rows:
            continue
        parts.append(f"{len(rows)} {_SUMMARY[rule]}")
    return "No coach free: " + ", ".join(parts)


# ── several dates at once (vacant-class takeovers, T20) ──────────────────────

@dataclass(frozen=True)
class MultiRanked:
    coach_id: str
    free_dates: Tuple[str, ...]
    blocked_dates: Tuple[Tuple[str, str, str], ...]   # (date, rule, reason)
    sort_key: Tuple


@dataclass(frozen=True)
class MultiRankResult:
    ranked: Tuple[MultiRanked, ...]
    chosen: Optional[str]


def rank_coaches_multi(requests: Sequence[RankRequest], ctx: RankingContext) -> MultiRankResult:
    """One rank_coaches per date; coaches free on every date first, then by how many dates they are free, then by the
    first date's sort key. Each coach lists the exact dates they are blocked and why."""
    if not requests:
        return MultiRankResult((), None)
    results = [(r.date.isoformat(), rank_coaches(r, ctx)) for r in requests]
    first = {x.coach_id: x.sort_key for x in results[0][1].ranked}
    worst = (2,) * 9
    rows: List[MultiRanked] = []
    for cid in sorted(ctx.specs):
        free, nope = [], []
        for d, res in results:
            if any(x.coach_id == cid for x in res.ranked):
                free.append(d)
            else:
                b = next((x for x in res.blocked if x.coach_id == cid), None)
                if b is not None:
                    nope.append((d, b.rule, b.reason))
        if not free:
            continue
        rows.append(MultiRanked(cid, tuple(free), tuple(nope),
                                (0 if not nope else 1, -len(free), first.get(cid, worst), cid)))
    rows.sort(key=lambda r: r.sort_key)
    return MultiRankResult(tuple(rows), rows[0].coach_id if rows else None)


# ── the engine's configuration → a RankingContext ─────────────────────────────

class _EngineFacts(HoursFacts):
    """Working hours, daily limit and leave answered by the rule book's own functions (one source)."""

    def __init__(self, rule_ctx):
        self.rule_ctx = rule_ctx

    def hours(self, spec: CoachSpec, weekday: str, start_min: int, duration: int) -> Tuple[bool, int]:
        from app.engine_v2.rules.families import coach_day_limits
        ok, cap, _ = coach_day_limits(self.rule_ctx, spec.coach_id, weekday, start_min)
        return bool(ok), int(cap or 0)

    def leave(self, spec: CoachSpec, date_str: str) -> Optional[str]:
        from app.engine.closures import closure_for
        c = closure_for(date_str, spec.coach_id, self.rule_ctx.config)
        return (c.get("name") or "leave") if (c is not None and c.get("scope") == "coaches") else None


def specs_from_config(config: Any, coaches: Iterable[Any]) -> List[CoachSpec]:
    """Today's data in the spec's shape (owner decision 3, 2026-12-13): tournament_only → tournaments ONLY, excluded →
    EXCLUDED, last_resort → tournament_tier LAST_RESORT (regular classes unchanged); coordinators = non-teaching staff;
    coaches listed for a level but without an active record are INACTIVE (they keep their place, H1 blocks them)."""
    rules = getattr(config, "tournament_rules", None)
    excluded = {str(c).strip().upper() for c in (getattr(rules, "excluded_coaches", None) or [])}
    lowest = {str(c).strip().upper() for c in (getattr(rules, "lowest_priority_coaches", None) or [])}
    staff = {str(c).strip().upper() for c in (getattr(config, "non_teaching_staff", None) or [])}
    limits = getattr(config, "coach_schedule_limits", None) or {}
    out: Dict[str, CoachSpec] = {}
    for rec in coaches:
        name = str(getattr(rec, "coach_name", None) or (rec.get("coach_name") if isinstance(rec, dict) else "") or "").strip().upper()
        if not name:
            continue
        get = (lambda k, d=None: rec.get(k, d)) if isinstance(rec, dict) else (lambda k, d=None: getattr(rec, k, d))
        role_text = str(get("tournament_role") or "").lower()
        lim = limits.get(name)
        out[name] = CoachSpec(
            coach_id=name, display_name=str(get("coach_name") or name), aliases=tuple(get("aliases") or ()),
            status=ACTIVE if get("is_active", True) is not False else INACTIVE,
            role=COORDINATOR if name in staff else TEACHER,
            tournaments=EXCLUDED if (name in excluded or "excluded" in role_text) else ONLY if "only" in role_text else ALLOWED,
            tournament_tier=LAST_RESORT if (name in lowest or "last" in role_text) else None,
            monthly_target_min=(lim.monthly_min if lim is not None else None),
            monthly_target_max=(lim.monthly_max if lim is not None else None),
            max_in_a_row=get("max_in_a_row"), max_per_week=get("max_per_week"))
    for c in sorted(staff):
        out.setdefault(c, CoachSpec(coach_id=c, role=COORDINATOR))
    for names in (getattr(config, "coach_priority", None) or {}).values():
        for n in names or ():
            key = str(n).strip().upper()
            out.setdefault(key, CoachSpec(coach_id=key, status=INACTIVE))
    return [out[k] for k in sorted(out)]


def context_from_engine(config: Any, classes: List[Dict[str, Any]], students: Iterable[Dict[str, Any]], coaches: Iterable[Any],
                        last_assigned: Optional[Dict[str, Any]] = None, rule_ctx: Any = None) -> RankingContext:
    """The ranking context for one engine run, from the configuration and the classes as they are."""
    from app.engine.coach_capacity import parallel_on
    from app.engine.coach_load import Loads
    from app.engine_v2.rules import context_for_month
    coaches = list(coaches)
    students = list(students)
    if rule_ctx is None:
        rule_ctx = context_for_month(config, classes, students, coaches)
    rules = getattr(config, "tournament_rules", None)
    order = [getattr(rules, "primary_coordinator", None)] + list((getattr(rules, "level_coordinators", None) or {}).keys())
    return RankingContext(
        specs_from_config(config, coaches), dict(getattr(config, "coach_priority", None) or {}),
        dict(getattr(config, "level_groups", None) or {}), classes,
        duration_min=getattr(config, "class_duration_minutes", 60) or 60,
        light_coach_monthly_classes=getattr(config, "light_coach_monthly_classes", 5),
        continuity_beats_tier=getattr(config, "continuity_beats_tier", True),
        last_assigned=last_assigned,
        student_preferred={str(s.get("student_id")): s.get("preferred_coach") for s in students if s.get("preferred_coach")},
        coordinator_order=[c for c in order if c], facts=_EngineFacts(rule_ctx),
        aliases=dict(getattr(config, "coach_name_aliases", None) or {}), parallel=config if parallel_on(config) else None,
        loads=Loads(config, coaches))


# ── shared readers for the engine's own placers (Phase 7) ─────────────────────
# The placers check the hard rules themselves while they search (they try thousands of slots); they order the coaches
# who pass with these readers, which are the ranking's K2 tier / K3 position. Nothing else in the engine reads a
# position in config.coach_priority (T22). Existing classes never come here: a recurring class keeps its coach.

def _level_names(config: Any, level: Any) -> List[str]:
    from app.config import canonical_coach_name
    out: List[str] = []
    for n in (getattr(config, "coach_priority", None) or {}).get(str(level or "").strip(), None) or ():
        key = canonical_coach_name(n)
        if key and key not in out:
            out.append(key)
    return out


def priority_position(config: Any, coach: Optional[str], level: Any) -> int:
    """The coach's 0-based place in the level's list; UNLISTED (after everyone listed) when not listed."""
    from app.config import canonical_coach_name
    names = _level_names(config, level)
    key = canonical_coach_name(coach)
    return names.index(key) if key in names else UNLISTED


def is_listed(config: Any, coach: Optional[str], level: Any) -> bool:
    """H3 for one level: the coach is in the level's priority list."""
    return priority_position(config, coach, level) != UNLISTED


def ranking_level(config: Any, levels: Iterable[Any]) -> Optional[str]:
    """The level a mixed class ranks by: the highest level number (exact names; never prefix or alphabetical)."""
    from app.config import level_number
    clean = sorted({str(l).strip() for l in levels if str(l or "").strip()})
    numbered = [(level_number(l, config), l) for l in clean if level_number(l, config) is not None]
    if numbered:
        return max(numbered)[1]
    return clean[0] if clean else None


def class_position(config: Any, coach: Optional[str], levels: Iterable[Any]) -> int:
    """K3 for a regular class: the place in the list of the class's highest level."""
    lvl = ranking_level(config, levels)
    return priority_position(config, coach, lvl) if lvl is not None else UNLISTED


def new_class_order(config: Any, coach: Optional[str], levels: Iterable[Any], load: Any, classes: int) -> Tuple[int, int]:
    """The order for ONE MORE class: (wave, place in the list of the class's highest level). load = the month's coach_load.CoachLoad,
    classes = the coach's regular classes in it. Every placer, suggestion and cover list sorts by this."""
    levels = list(levels)
    return load.wave(coach, classes, ranking_level(config, levels)), class_position(config, coach, levels)


def new_class_steps(config: Any, coach: Optional[str], levels: Iterable[Any], load: Any, classes: int) -> int:
    """new_class_order as one number for weighted scores: the steps down the list, none for a coach with almost no classes (asked first),
    and one whole list more for each wave above 80 %."""
    from app.engine.coach_load import START, UNDER_80
    levels = list(levels)
    lvl = ranking_level(config, levels)
    wave = load.wave(coach, classes, lvl)
    return 0 if wave == START else cost_steps(config, coach, levels) + (wave - UNDER_80) * max(1, len(_level_names(config, lvl)))


def tournament_position(config: Any, coach: Optional[str], levels: Iterable[Any]) -> int:
    """K3 for a tournament: the best (lowest) place across the tournament's levels."""
    return min((priority_position(config, coach, l) for l in levels if str(l or "").strip()), default=UNLISTED)


def cost_steps(config: Any, coach: Optional[str], levels: Iterable[Any]) -> int:
    """Steps down the list for a solver / score: the class position, or one step past the last coach when unlisted (an
    unlisted coach never takes a regular class; the number only keeps scores finite). No cap."""
    lvl = ranking_level(config, levels)
    pos = priority_position(config, coach, lvl) if lvl is not None else UNLISTED
    return pos if pos != UNLISTED else len(_level_names(config, lvl))


def priority_order(config: Any, level: Any, among: Optional[Iterable[str]] = None) -> List[str]:
    """The level's coaches in priority order (only those in `among` when given)."""
    allowed = None
    if among is not None:
        from app.config import canonical_coach_name
        allowed = {canonical_coach_name(c) for c in among}
    return [c for c in _level_names(config, level) if allowed is None or c in allowed]


def coaches_for_levels(config: Any, levels: Iterable[Any]) -> List[str]:
    """Every coach listed for any of the levels, best place first (ties: id)."""
    lv = [str(l).strip() for l in levels if str(l or "").strip()]
    names = {c for l in lv for c in _level_names(config, l)}
    return sorted(names, key=lambda c: (tournament_position(config, c, lv), c))


_REFERENCE_MONDAY = Date(2000, 1, 3)
_WEEKDAYS = ("Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday")


def tournament_order(config: Any, levels: Iterable[Any], active_coaches: Iterable[str], day_name: str = "Sunday",
                     primary_assigned_today: int = 0) -> List[str]:
    """Who runs a tournament for these levels, best first — rank_coaches with kind TOURNAMENT on an empty day (the caller
    checks who is free): the primary coordinator (Sunday, under their tournament maximum) and the coordinators of the
    tournament's levels first, then active teachers by tier (LAST_RESORT last) and best place across the levels.
    Coaches excluded from tournaments never appear."""
    from datetime import timedelta
    from app.config import canonical_coach_name
    rules = getattr(config, "tournament_rules", None)
    lvls = sorted({str(l).strip() for l in levels if str(l or "").strip()})
    if not lvls:
        return []
    active = {canonical_coach_name(c) for c in active_coaches}
    primary = canonical_coach_name(getattr(rules, "primary_coordinator", None) or "")
    coord_levels = {canonical_coach_name(c): set(ls or ()) for c, ls in (getattr(rules, "level_coordinators", None) or {}).items()}
    allowed_coords = set()
    if primary and day_name == "Sunday" and primary_assigned_today < int(getattr(rules, "primary_coordinator_max_per_sunday", 1) or 0):
        allowed_coords.add(primary)
    allowed_coords |= {c for c, ls in coord_levels.items() if any(l in ls for l in lvls)}
    ctx = RankingContext(specs_from_config(config, [{"coach_name": c} for c in sorted(active)]),
                         {l: _level_names(config, l) for l in lvls}, {},
                         coordinator_order=[c for c in [primary] + list(coord_levels) if c],
                         aliases=dict(getattr(config, "coach_name_aliases", None) or {}))
    day = _REFERENCE_MONDAY + timedelta(days=_WEEKDAYS.index(day_name) if day_name in _WEEKDAYS else 6)
    res = rank_coaches(RankRequest(levels=tuple(lvls), date=day, start_min=0, kind=TOURNAMENT), ctx)
    out = []
    for r in res.ranked:
        spec = ctx.specs[r.coach_id]
        if spec.role == COORDINATOR:
            if r.coach_id in allowed_coords:
                out.append(r.coach_id)
        elif r.coach_id in active:
            out.append(r.coach_id)
    return out

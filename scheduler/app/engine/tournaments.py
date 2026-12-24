"""
Clevermate tournaments (Group D, Step 6; owner answers of 2026-11-16 / 2026-11-17).

Automatic mode — the engine builds the Sunday tournaments itself, from the month Academy Configuration names
(`tournaments_auto_from`, January 2027 for this academy):
  * every Sunday, each eligible level plays its OWN tournament (levels 3–10 here; levels 1–2 never play),
  * one hour, starting at one of the configured tournament starts (9, 10 or 11 AM); the engine picks the start per
    level that the most students can attend and a coach can run,
  * any coach may run it, whatever level they teach; the coach with the fewest classes of the month takes it (owner 2026-12-24),
  * a Sunday tournament of the academy's own Excel keeps its time and coach in every month built after it (excel_sundays),
  * every eligible student (any batch type) who is free on Sunday at that start plays every Sunday, inside the
    monthly quota (≈4 tournaments + 8 regular classes); a student who can't attend gets regular classes only,
  * 2 players or more; above the academy's most players (if it has one) a second tournament with another coach at the same time,
  * never on an academy holiday or a coach's leave day.
A tournament replaces the student's regular class that Sunday, so a student never has two classes that day.

Months before `tournaments_auto_from` (and the "manual" mode) keep their regular Sunday classes; the academy adds
tournaments by hand through Clevermate (manual / grand / weekday tournaments are exception records with a
"tournament" tag, see app/routers/clevermate.py).
"""
import re
from collections import Counter, defaultdict
from datetime import date, timedelta
from typing import Any, Dict, Iterable, List, Optional, Set, Tuple

from app.config import SystemConfig, canonical_coach_name, main_batch_type, normalize_batch_type
from app.engine.closures import academy_closed, coach_closed


def tournaments_auto_for(month: Optional[str], config: SystemConfig) -> bool:
    """Whether the engine builds the Sunday tournaments of this month (both switches of the academy on, automatic mode)."""
    rules = getattr(config, "tournament_rules", None)
    if rules is not None and not (rules.enabled and rules.sunday_enabled):
        return False
    start = getattr(config, "tournaments_auto_from", None)
    return (getattr(config, "profile", "") == "clevermate" and getattr(config, "tournament_mode", "automatic") == "automatic"
            and bool(start) and bool(month) and str(month)[:7] >= str(start)[:7])


def level_label(level: str) -> str:
    return str(level or "").strip() or "Tournament"


def sunday_label(levels: List[str]) -> str:
    return f"{' + '.join(levels)} Sunday Tournament" if levels else "Sunday Tournament"


def _tournament_starts(config: SystemConfig) -> List[int]:
    from app.engine.time_utils import parse_time_to_minutes
    out = []
    for s in config.tournament_rules.sunday_slots or []:
        m = parse_time_to_minutes(s)
        if m is not None and m not in out:
            out.append(m)
    return sorted(out)


def eligible_for_sunday(student: Any, config: SystemConfig) -> bool:
    from app.config import tournament_eligibility
    level = getattr(student, "student_level", None) if not isinstance(student, dict) else student.get("student_level")
    btype = getattr(student, "batch_type", None) if not isinstance(student, dict) else student.get("batch_type")
    ok, day, _ = tournament_eligibility(level, btype, config)
    return bool(ok and day == "Sunday")


def student_sunday_starts(student: Any, config: SystemConfig, also: Iterable[int] = ()) -> List[int]:
    """The tournament starts this student is free for on Sunday (their own windows, academy hours). also: starts the academy's Excel adds."""
    from app.engine.suggestion_engine import student_day_starts
    from app.engine.time_utils import parse_time_to_minutes
    s = student.model_dump() if hasattr(student, "model_dump") else dict(student)
    free = {parse_time_to_minutes(t) for t in student_day_starts(s, "Sunday", config)}
    return [m for m in sorted({*_tournament_starts(config), *also}) if m in free]


def _share_of(sundays: List[date], most: Optional[int]) -> List[date]:
    """
    The month's Sundays with a tournament when a student plays at most `most` a month: spread evenly, the same ones for a
    whole level, so a tournament has enough players. None = every Sunday.
    """
    n = len(sundays)
    if most is None or most >= n:
        return sundays
    return [sundays[(2 * i + 1) * n // (2 * most)] for i in range(most)]


class TournamentCoaches:
    """
    Who may run a tournament, and who takes it (owner 2026-12-24, docs/features/15_class_kind.md §7): ANY coach may, whatever level they
    teach, and the coach with the fewest classes of the month takes it (every class counts, the tournaments given so far too). Two with
    the same number: the one coach ranking's order (a coach of the levels first). A coach with the role "Tournaments only" and the academy's
    coordinator are coaches too: they run them like everybody else. A coach the academy never gives tournaments, one who is
    away or outside their hours, busy, or at their most classes of the day or week cannot; a "last resort" coach only when nobody else can.
    `classes` = everything that keeps its coach. A tournament may last longer than a class: its own length counts.
    """

    def __init__(self, coaches: Iterable[Any], config: SystemConfig, classes: Iterable[Any] = ()):
        from app.engine.coach_ranking import coaches_for_levels
        rules = config.tournament_rules
        staff = [c for c in coaches or [] if getattr(c, "is_active", True) is not False]
        self.config, self.minutes = config, config.class_duration_minutes
        self.pool = sorted({c.canonical_name() for c in staff}) if coaches else sorted(coaches_for_levels(config, config.coach_priority))
        self.never = {canonical_coach_name(c) for c in list(rules.excluded_coaches) + list(config.sunday_rules.excluded_tournament_coaches)}
        self.last = {canonical_coach_name(c) for c in rules.lowest_priority_coaches}
        self.week_max = {c.canonical_name(): int(c.max_per_week) for c in staff if getattr(c, "max_per_week", None)}
        self.starts: Dict[Tuple[str, str], List[Tuple[int, int]]] = defaultdict(list)       # (coach, date) -> (start, minutes) taken
        self.load: Dict[Tuple[str, str], int] = defaultdict(int)                # (coach, month) -> classes
        self._place: Dict[Tuple[str, ...], Dict[str, int]] = {}
        for cls in classes:
            self.take(cls.coach_key, cls.date, cls.start_min, (getattr(cls, "tournament", None) or {}).get("duration_minutes"))

    def take(self, coach: str, d_str: str, start_min: int, minutes: Optional[int] = None) -> None:
        self.starts[(coach, d_str)].append((start_min, int(minutes or self.minutes)))
        self.load[(coach, d_str[:7])] += 1

    def there(self, coach: str, d_str: str) -> bool:
        """Is the coach one of the academy's, at work that day and somebody it gives tournaments to? (Not: are they free.)"""
        return coach in self.pool and coach not in self.never and not coach_closed(d_str, coach, self.config)

    def free(self, coach: str, d_str: str, start_min: int, also: Iterable[int] = (), minutes: Optional[int] = None) -> bool:
        """also: starts of that day the coach would get in the same step. minutes: how long it lasts (else one class)."""
        return self.why_not(coach, d_str, start_min, also, minutes) is None

    def why_not(self, coach: str, d_str: str, start_min: int, also: Iterable[int] = (), minutes: Optional[int] = None) -> Optional[Tuple[str, str]]:
        """Why the coach cannot run it: ("away" | "busy" | "week" | "hours", the words). None: they can."""
        from app.engine.time_utils import check_coach_new_placement, format_minutes_to_slot_time
        if not self.there(coach, d_str):
            return "away", f"{coach} is away that day or never runs tournaments"
        also = [(s, self.minutes) for s in also]
        minutes = int(minutes or self.minutes)
        mine = self.starts.get((coach, d_str), []) + also
        other = next((s for s, length in mine if start_min < s + length and s < start_min + minutes), None)
        if other is not None:
            return "busy", f"{coach} already has a class at {format_minutes_to_slot_time(other)} that day"
        day = date.fromisoformat(d_str)
        if coach in self.week_max:
            from app.engine.weeks import first_day
            week = [(first_day(day) + timedelta(days=n)).isoformat() for n in range(7)]
            has = sum(len(self.starts.get((coach, d), [])) for d in week) + len(also)
            if has >= self.week_max[coach]:
                return "week", f"{coach} already has {has} classes that week (max {self.week_max[coach]})"
        # (a longer one: the coach must be at work at its beginning and for its last class length)
        for at in sorted({start_min, start_min + max(0, minutes - self.minutes)}):
            ok, why = check_coach_new_placement(coach, day.strftime("%A"), format_minutes_to_slot_time(at), len(mine), 0, self.config, tournament=True)
            if not ok:
                return "hours", why
        return None

    def order(self, levels: Iterable[str], month: str, also: Optional[Dict[str, List[int]]] = None) -> List[str]:
        """Every coach, the one with the fewest classes of the month first."""
        key = tuple(levels)
        if key not in self._place:
            from app.engine.coach_ranking import tournament_order
            ranked = tournament_order(self.config, key, self.pool, "Sunday", primary_assigned_today=10 ** 6)
            self._place[key] = {c: n for n, c in enumerate(ranked)}
        place, also = self._place[key], also or {}
        return sorted(self.pool, key=lambda c: (c in self.last, self.load.get((c, month), 0) + len(also.get(c, ())), place.get(c, len(place)), c))

    def share_out(self, d_str: str, games: List[Tuple[Iterable[str], int]]) -> Optional[List[str]]:
        """
        A coach for each of one day's tournaments (levels, start), each time the one with the fewest classes, but never so that another
        tournament of the day is left without a coach it could have had. None: not everybody can get one.
        """
        out: List[str] = []
        also: Dict[str, List[int]] = defaultdict(list)
        tries = 3000                                           # (a handful of tournaments a day: the first try is almost always right)

        def give(i: int) -> bool:
            nonlocal tries
            if i == len(games):
                return True
            levels, start_min = games[i]
            for coach in self.order(levels, d_str[:7], also):
                tries -= 1
                if tries < 0:
                    return False
                if not self.free(coach, d_str, start_min, also[coach]):
                    continue
                also[coach].append(start_min)
                out.append(coach)
                if give(i + 1):
                    return True
                also[coach].pop()
                out.pop()
            return False
        return out if give(0) else None


def coaches_of_the_month(rows: Iterable[Dict[str, Any]], coaches: Iterable[Dict[str, Any]], config: SystemConfig) -> TournamentCoaches:
    """
    TournamentCoaches for a schedule as the pages have it (rows = its classes, coaches = the master list): the one answer to "who takes this
    tournament?" for the forms, a break handover and a coach who left.
    """
    from types import SimpleNamespace
    from app.engine.time_utils import parse_time_to_minutes
    from app.models.coach import CoachModel
    models = []
    for c in coaches:
        try:
            models.append(CoachModel(**c))
        except Exception:                                      # a coach record that cannot be read never hides the others
            continue
    has = [SimpleNamespace(coach_key=canonical_coach_name(c.get("coach_name") or ""), date=str(c["date"])[:10], tournament=c.get("tournament"),
                           start_min=parse_time_to_minutes(c.get("time_slot") or "")) for c in rows if c.get("student_ids")]
    who = TournamentCoaches(models, config, [c for c in has if c.start_min is not None])
    who.pool = who.pool if models else []                      # (no coaches at all: nobody, never the names of the level lists)
    return who


def _set_coach(cls: Any, coach: str) -> None:
    cls.coach_name = cls.coach_key = coach


def tournament_id(d_str: str, levels: Iterable[str], start_min: int, excel_coach: Optional[str], taken: Set[str], config: SystemConfig) -> str:
    """
    The id of an engine's Sunday tournament: its day, levels and start, never who runs it. The coach with the fewest classes can be
    another one in the next build, and what an admin changed in this tournament (saved with its id) has to find it again. One of the
    academy's Excel also has the coach written there, which does not change. A second one of the same levels at that time: "_2".
    """
    from app.config import level_id
    names = "-".join(str(level_id(l, config) or re.sub(r"\W+", "", str(l))) for l in levels)
    first = f"TRN_{d_str}_L{names}_{start_min}" + (f"_{excel_coach}" if excel_coach else "")
    own = next(x for x in (first, *(f"{first}_{n}" for n in range(2, 1000))) if x not in taken)
    taken.add(own)
    return own


def _coach_of_the_excel(tournament: Optional[Dict[str, Any]]) -> Optional[str]:
    """The coach the academy's own Excel names for this Sunday tournament (mark_excel_sunday), else None."""
    return ((tournament or {}).get("excel") or {}).get("coach")


def settle_tournament_coaches(classes: List[Any], coaches: List[Any], config: SystemConfig, month: str) -> None:
    """
    Chooses the coaches of the engine's Sunday tournaments again, now that the month's other classes are there. When the tournaments were
    planned nobody new had a class yet, so the numbers of that moment say nothing. Tournaments made by hand, and the ones whose coach
    the academy's Excel names, keep their coach.
    """
    mine = [c for c in classes if c.origin == "tournament" and (c.tournament or {}).get("kind") == "sunday" and c.date[:7] == month
            and _coach_of_the_excel(c.tournament) != c.coach_key]
    if not mine:
        return
    ids = {id(c) for c in mine}
    who = TournamentCoaches(coaches, config, [c for c in classes if id(c) not in ids])
    for d_str in sorted({c.date for c in mine}):
        today = [c for c in mine if c.date == d_str]
        # (None cannot happen: the coaches they have now are one answer. Should the search ever stop early, they simply stay)
        for cls, coach in zip(today, who.share_out(d_str, [(c.tournament["levels"], c.start_min) for c in today]) or [c.coach_key for c in today]):
            _set_coach(cls, coach)
            who.take(coach, d_str, cls.start_min)


def _group_levels(levels: Set[str], config: SystemConfig) -> List[str]:
    """The levels of every tournament group that one of these levels is in, in the academy's order."""
    groups = [list(g.levels) for g in config.tournament_rules.groups if g.levels] or [[l] for l in config.tournament_rules.eligible_levels]
    return [l for g in groups if set(g) & levels for l in g]


def excel_sunday_rule(month: Optional[str], config: SystemConfig) -> Optional[Dict[str, List[Any]]]:
    """Who plays when a Sunday class of an uploaded Excel is a tournament (mark_excel_sunday): level numbers and batch types. None: the
    Sundays of this month are regular classes."""
    from app.config import level_id
    from app.engine.closures import regular_class_day
    if not month or not tournaments_auto_for(month, config) or regular_class_day("Sunday", config):
        return None
    rules = config.tournament_rules
    return {"levels": [level_id(l, config) for l in rules.eligible_levels if l not in rules.friday_levels], "batch_types": list(rules.eligible_batch_types)}


def mark_excel_sunday(cls: Dict[str, Any], students: Dict[str, Any], config: SystemConfig) -> None:
    """
    A Sunday class of an uploaded Excel is a tournament (class kind, rule 1), run by the coach the Excel says. The mark travels with it
    ("excel"), so every month built after it keeps that coach and time (excel_sundays). It stays a regular class when the academy teaches
    on Sundays, when the engine does not build that month's tournaments, for one student alone, or when nobody in it may play.
    """
    if date.fromisoformat(str(cls["date"])[:10]).weekday() != 6:
        return
    people = [students[sid] for sid in cls.get("student_ids") or [] if sid in students]
    playing = {str(s.get("student_level") or "") for s in people if eligible_for_sunday(s, config)}
    if len(people) < 2 or not playing or excel_sunday_rule(str(cls["date"])[:7], config) is None:
        return
    levels = _group_levels(playing, config)
    cls["tournament"] = {"kind": "sunday", "label": sunday_label(levels), "levels": levels, "duration_minutes": config.class_duration_minutes,
                         "excel": {"coach": canonical_coach_name(cls["coach_name"]), "time_slot": cls["time_slot"]}}
    cls["is_tournament"] = True
    cls["batch_name"] = cls["tournament"]["label"]


ExcelSunday = Tuple[int, str, Tuple[str, ...]]                 # (start, coach, levels) of a Sunday tournament of the academy's Excel


def excel_sundays(classes: Iterable[Dict[str, Any]], students: Dict[str, Any]) -> Dict[str, ExcelSunday]:
    """
    {student: (start, coach, levels)} of the Sunday tournament the academy's Excel gives them, read from the last published month. It is
    what the Excel says, not who ran the tournament: a coach who only stood in for one Sunday changes nothing. Several: the most common one.
    Not for a student whose level is no longer one of that tournament's.

    A tournament is the same one on every Sunday when its start is the same and its levels meet: coach A on two Sundays and coach B on
    the two others is ONE tournament (the most common coach repeats; equal: the first name), for all its players, also somebody who
    missed a Sunday. Two at the same time on one Sunday are two, and so are Levels 3 & 4 and Levels 5 & 6 on different Sundays.
    """
    from app.engine.time_utils import parse_time_to_minutes
    held: Dict[ExcelSunday, Set[str]] = defaultdict(set)       # -> its Sundays
    rows: List[Tuple[ExcelSunday, Dict[str, Any]]] = []
    for cls in classes or []:
        mark = cls.get("tournament") or {}
        coach = _coach_of_the_excel(mark)
        start = parse_time_to_minutes((mark.get("excel") or {}).get("time_slot") or "") if coach else None
        if start is not None:
            key = (start, canonical_coach_name(coach), tuple(mark.get("levels") or []))
            held[key].add(str(cls.get("date"))[:10])
            rows.append((key, cls))
    same: Dict[ExcelSunday, ExcelSunday] = {}
    days: Dict[ExcelSunday, Set[str]] = {}
    for key in sorted(held, key=lambda k: (-len(held[k]), k)):
        one = next((k for k in days if k[0] == key[0] and set(k[2]) & set(key[2]) and not days[k] & held[key]), key)
        same[key] = one
        days.setdefault(one, set()).update(held[key])
    seen: Dict[str, Counter] = defaultdict(Counter)
    for key, cls in rows:
        for sid in cls.get("student_ids") or []:
            if sid in students and students[sid].student_level in key[2]:
                seen[sid][same[key]] += 1
    return {sid: min(n.items(), key=lambda kv: (-kv[1], kv[0]))[0] for sid, n in seen.items()}


def build_sunday_tournaments(students: List[Any], coaches: List[Any], m_dates: List[date], config: SystemConfig,
                             existing: List[Any], today: Optional[date] = None, excel: Optional[Dict[str, ExcelSunday]] = None
                             ) -> Tuple[List[Any], Dict[str, int], Dict[str, str]]:
    """
    The month's Sunday tournaments as EngineClass objects (protected, origin "tournament").
    existing = the classes already projected for the month (a coach busy then can't run the tournament; the
    tournament players' regular classes that Sunday are removed by the caller).
    excel = excel_sundays(): these students play at the time and with the coach the academy's Excel says.
    Who runs the others: TournamentCoaches; settle_tournament_coaches chooses once more when the month is complete.
    Returns (classes, {student_id: tournaments}, {student_id: why no tournament}).
    """
    from app.engine.batch_builder import ClassMember, EngineClass
    from app.engine.clock import today as clock_today
    from app.engine.student_status import is_blocked_on
    from app.engine.suggestion_engine import student_day_starts
    from app.engine.time_utils import format_minutes_to_slot_time, parse_time_to_minutes
    rules = config.tournament_rules
    today = today or clock_today()
    sundays = [d for d in _share_of([d for d in m_dates if d.weekday() == 6 and not academy_closed(d.isoformat(), config)],
                                    rules.per_student_per_month) if d >= today]
    starts = _tournament_starts(config)
    counts: Dict[str, int] = defaultdict(int)
    notes: Dict[str, str] = {}
    if not sundays or not starts:
        return [], counts, notes

    who = TournamentCoaches(coaches, config, existing)
    types = {normalize_batch_type(b) for b in rules.eligible_batch_types}
    # Who plays what, before any coach is chosen: (date, levels, label, start, players, the Excel's mark)
    games: List[Tuple[str, List[str], str, int, List[Any], Optional[Dict[str, str]]]] = []
    ran_by: Dict[int, str] = {}                                                  # position in games -> the coach
    planned: Dict[str, List[Tuple[List[str], int]]] = defaultdict(list)          # date -> the tournaments that need a coach
    answer: Dict[str, List[str]] = {}                                            # …and coaches who can run them all

    def can_run(d_str: str, levels: List[str], start: int, keep: bool = True) -> bool:
        """Is there a coach for one more tournament that day, beside the planned ones? keep: it is planned then."""
        found = who.share_out(d_str, planned[d_str] + [(levels, start)])
        if found is not None and keep:
            planned[d_str].append((levels, start))
            answer[d_str] = found
        return found is not None

    def may_play(s: Any) -> bool:
        return getattr(s, "is_active", True) and eligible_for_sunday(s, config) and normalize_batch_type(s.batch_type) in types

    def there(players: List[Any], d_str: str) -> List[Any]:
        return [s for s in players if not (s.start_date and d_str < str(s.start_date)[:10])
                and not is_blocked_on(s.model_dump(), d_str, respect_history=False)]

    def enough(members: List[Any], label: str, d_str: str) -> bool:
        if len(members) >= max(2, rules.min_size):
            return True
        for s in members:
            notes.setdefault(s.student_id, f"too few players for the {label} on {d_str}")
        return False

    groups = [list(g.levels) for g in rules.groups if g.levels] or [[l] for l in rules.eligible_levels]
    grouped = {l for g in groups for l in g}

    # 1. The academy's own Excel first: the same players, time and coach every Sunday; somebody new joins the one of their level
    written: Dict[ExcelSunday, List[Any]] = defaultdict(list)
    for s in students:
        if s.student_id in (excel or {}) and may_play(s) and s.student_level in grouped:
            written[excel[s.student_id]].append(s)
    for key in [k for k, players in written.items() if len(players) < max(2, rules.min_size)]:
        del written[key]                                       # too few are left for it: they play with the others of their level
    of_the_excel = {s.student_id for players in written.values() for s in players}
    levels_of = {key: _group_levels({s.student_level for s in players}, config) for key, players in written.items()}
    for s in students if written else []:
        if s.student_id in of_the_excel or not may_play(s):
            continue
        free = {parse_time_to_minutes(t) for t in student_day_starts(s.model_dump(), "Sunday", config)}
        open_ones = [k for k in written if s.student_level in levels_of[k] and k[0] in free and len(written[k]) < rules.max_size]
        if open_ones:
            written[min(open_ones, key=lambda k: (len(written[k]), k))].append(s)
            of_the_excel.add(s.student_id)
    away: List[Tuple[Any, ...]] = []
    for (start, coach, own_levels), players in sorted(written.items()):
        levels = levels_of[(start, coach, own_levels)]
        for d_str in [d.isoformat() for d in sundays]:
            members = there(players, d_str)
            if not enough(members, sunday_label(levels), d_str):
                continue
            game = (d_str, levels, sunday_label(levels), start, members, {"coach": coach, "time_slot": format_minutes_to_slot_time(start)})
            taken = [g[3] for n, g in enumerate(games) if g[0] == d_str and ran_by.get(n) == coach]       # (never two at one time)
            if not who.there(coach, d_str) or any(abs(at - start) < config.class_duration_minutes for at in taken):
                away.append(game)
                continue
            ran_by[len(games)] = coach
            who.take(coach, d_str, start)
            games.append(game)
    for game in away:                                          # the Excel's coach is away, gone or runs another one then: somebody else
        if can_run(game[0], game[1], game[3]):
            games.append(game)
        else:
            for s in game[4]:
                notes.setdefault(s.student_id, f"no coach free to run the {game[2]} on {game[0]}")

    # 2. Everybody else: each group's own tournament
    for levels in groups:
        players = [s for s in students if s.student_level in levels and s.student_id not in of_the_excel and may_play(s)]
        if not players:
            continue
        free_at = {s.student_id: set(student_sunday_starts(s, config)) for s in players}

        # The start most players can attend (ties: the earliest), among starts some coach can run on most Sundays
        def score(m: int) -> Tuple[int, int, int]:
            runnable = sum(1 for d in sundays if can_run(d.isoformat(), levels, m, keep=False))
            return (sum(1 for s in players if m in free_at[s.student_id]), runnable, -m)
        start = max(starts, key=score)
        if score(start)[0] == 0:
            for s in players:
                notes[s.student_id] = ("not free on Sunday at " + ", ".join(format_minutes_to_slot_time(m) for m in starts)
                                       + " — regular classes only this month")
            continue
        label = sunday_label(levels)
        for s in players:
            if start not in free_at[s.student_id]:
                notes[s.student_id] = (f"the {label} is at {format_minutes_to_slot_time(start)} and the student is not free then"
                                       " — regular classes only this month")
        for d in sundays:
            d_str = d.isoformat()
            members = there([s for s in players if start in free_at[s.student_id]], d_str)
            if not enough(members, label, d_str):
                continue
            while members:
                if not can_run(d_str, levels, start):
                    for s in members[:rules.max_size]:
                        notes.setdefault(s.student_id, f"no coach free to run the {label} on {d_str}")
                    break
                games.append((d_str, levels, label, start, members[:rules.max_size], None))
                members = members[rules.max_size:]

    # 3. The coaches, one Sunday after the other
    for d_str in sorted(answer):                               # (not `planned`: only asking makes an empty day in it)
        open_games = [n for n, g in enumerate(games) if g[0] == d_str and n not in ran_by]
        for n, coach in zip(open_games, who.share_out(d_str, planned[d_str]) or answer[d_str]):
            ran_by[n] = coach
            who.take(coach, d_str, games[n][3])
    out_classes: List[Any] = []
    ids: Set[str] = set()
    for n, (d_str, levels, label, start, members, mark) in enumerate(games):
        own_id = tournament_id(d_str, levels, start, (mark or {}).get("coach"), ids, config)
        cls = EngineClass(class_id=own_id, date=d_str, day="Sunday", start_min=start, time_slot=format_minutes_to_slot_time(start), coach_name=ran_by[n],
                          batch_name=label, student_level=levels[0] if len(levels) == 1 else "MIXED", batch_type=main_batch_type(config),
                          protected=True, origin="tournament")
        cls.tournament = {"kind": "sunday", "label": label, "levels": list(levels), "duration_minutes": config.class_duration_minutes,
                          **({"excel": mark} if mark else {})}
        for s in members:
            cls.add_member(ClassMember(s.student_id, s.student_name, s.student_level, s.batch_type), placed=False)
            counts[s.student_id] += 1
        out_classes.append(cls)
    # A student who plays at least one Sunday needs no note about a Sunday that was skipped
    for sid in list(notes):
        if counts.get(sid) and not notes[sid].startswith(("not free", "the ")):
            notes.pop(sid)
    return out_classes, dict(counts), notes


def replace_regular_on_tournament_days(classes: List[Any], tournaments: List[Any]) -> int:
    """A tournament IS the student's class that Sunday: their regular class that date is removed. Returns how many."""
    playing = defaultdict(set)
    for t in tournaments:
        for sid in t.member_ids():
            playing[t.date].add(sid)
    removed = 0
    for cls in classes:
        if getattr(cls, "tournament", None) or cls.date not in playing:
            continue
        for sid in [x for x in cls.member_ids() if x in playing[cls.date]]:
            cls.remove_member(sid)
            removed += 1
    classes[:] = [c for c in classes if c.members]
    return removed


def trim_evenly(classes: List[Any], sid: str, keep: int) -> None:
    """Keeps `keep` of the student's regular classes, taking one at a time from the week with the most (latest first)."""
    mine = sorted([c for c in classes if sid in c.member_ids() and not getattr(c, "tournament", None)],
                  key=lambda c: (c.date, c.start_min))
    excess = len(mine) - max(0, keep)
    if excess <= 0:
        return
    from app.engine.weeks import week_number
    by_week = defaultdict(list)
    for c in mine:
        by_week[week_number(date.fromisoformat(c.date))].append(c)
    for _ in range(excess):
        wk = max(by_week, key=lambda w: (len(by_week[w]), w))
        victim = by_week[wk].pop()
        victim.remove_member(sid)
        if not by_week[wk]:
            del by_week[wk]

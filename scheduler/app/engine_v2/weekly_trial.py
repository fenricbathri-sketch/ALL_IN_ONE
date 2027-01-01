"""
Absolute Weekly Schedule, step L3d: a proposal of the search as one month, as a trial run (docs/features/17_absolute_weekly_schedule.md,
section 16, "Decided for L3d"). Nothing is saved, published or shown in Action Center. What `try_month` reports only counts: no name, no
student ID, no coach. The task adds one thing beside it that does name them, `side_by_side` (weekly_compare.py, step L3e): the saved month
and this one, student by student, for the web server alone.

`try_month` only calculates:
  1. The proposal (weekly_search.py, in the engine's codes) becomes a week that runs since long before the month.
  2. The maker and its four checks (make_checked_month), with the real holidays, leaves and breaks. Also in the month of today everything is
     still ahead: nothing was held, or the past of the old plan would count as missing.
  3. The one-time changes that are there. A substitute for one day goes into the maker (with one, the class of a coach on leave is not
     lost). Every other change is put on the finished month by the same code as today (`put_on`). Changes of the classes of the old plan
     are set aside and counted: they would be matched by day, time and coach, so they would change a class they were not made for.
  4. The rule book is asked about every class of the week, as about a new one.
  5. The report, with what is different from the last trial run of this month, and warnings. Nothing is stopped by a warning.

A month that the checks refuse is an answer ("refused"), not a failed task.
"""
import hashlib
import json
import logging
import time
from collections import Counter, defaultdict
from dataclasses import dataclass, field
from datetime import date, timedelta
from typing import Any, Callable, Dict, FrozenSet, Iterable, List, Optional, Sequence, Set, Tuple

from app.config import canonical_coach_name, main_batch_type
from app.engine.time_utils import format_minutes_to_slot_time, normalize_start_time
from app.engine_v2.rules import RULES, Placement, check, context_for_month, placement_for_class, rule_table
from app.engine_v2.weekly_checks import Checked, make_checked_month
from app.engine_v2.weekly_maker import LOST, NOBODY, WEEKDAYS, Month, Place, Substitute, Term, WeeklyClass, month_days
from app.engine_v2.weekly_search import coach_rules

logger = logging.getLogger(__name__)

PLAN_VERSION = 1                              # the form of a proposal this file can read (weekly_search._plan)
LONG_BEFORE = 366                             # days: the week began long before the month, so nobody counts as new in it
SUNDAY = 6

# Measured on 2027-01-01 (bench/weekly_trial_demo.py; 17 file, section 16, "Measured for L3e g"): the same data searched again changed no date;
# one student's day, one student or one coach less changed up to 4 % of the dates of the demo data and up to 17 % of a made-up, very busy
# academy; nothing was left out. Not measured: a month with holidays or leave.
# A percentage AND a smallest number of student dates, because in a small academy one class is already many percent
MUCH_LEFT_OUT = (5, 10)
MUCH_DIFFERENT = (20, 20)

COACH_NUMBER = "COACH_MONTHLY_NUMBER"         # asked once for each coach: for a class that is there already it would count the class twice
# Not asked about a class: the monthly number of a student is checked by the maker and by check (b), and nothing is published here
NOT_ASKED = {COACH_NUMBER, "STUDENT_MONTHLY_COUNT", "PUBLISHED_MONTH"}
REASONS = {*LOST, "no_longer_fits"}           # the only reasons that may stand in the report (the one of `no_coach` holds names)

Seats = FrozenSet[Tuple[str, str]]            # (student, date)


# ── 1. The proposal as a week ──

def digest(plan: Any) -> str:
    """A short mark of what a proposal says: the same content has the same mark."""
    return hashlib.sha256(json.dumps(plan, sort_keys=True, default=str).encode("utf-8")).hexdigest()[:16]


def _clock(text: Any) -> int:
    hours, minutes = (int(x) for x in str(text).split(":"))
    if not (0 <= hours < 24 and 0 <= minutes < 60):
        raise ValueError("not a time")
    return hours * 60 + minutes


def week_of(plan: Any, month: str, config: Any) -> List[WeeklyClass]:
    """The rows of the week. Who starts, has a break or leaves in this month: their own record says it, not the week. ValueError when the
    proposal cannot be read or is empty: it must never look like an academy without classes. The texts name no person."""
    if not isinstance(plan, dict) or plan.get("version") != PLAN_VERSION:
        raise ValueError("This proposal has a form that is not known.")
    rows = plan.get("classes")
    if not isinstance(rows, list) or not rows:
        raise ValueError("This proposal has no classes.")
    since = (date.fromisoformat(month_days(month)[0]) - timedelta(days=LONG_BEFORE)).isoformat()
    week: List[WeeklyClass] = []
    keys: Set[str] = set()
    for row in rows:
        try:
            key, kind, code = str(row["key"]), row["kind"], row.get("batch_type")
            weekday, start, minutes = int(row["weekday"]), _clock(row["start"]), int(row["minutes"])
            coach: Optional[str] = canonical_coach_name(row.get("coach"))
            people = [(str(p["student"]), int(p["weeks"])) for p in row["students"]]
        except (KeyError, TypeError, ValueError, AttributeError, OverflowError):
            raise ValueError("A class of this proposal cannot be read.") from None
        if not key or ":" in key or key in keys:                     # (":" stands between the parts of a dated class's key)
            raise ValueError("Two classes of this proposal have the same key, or one has none.")
        if kind not in ("regular", "tournament"):
            raise ValueError("A class of this proposal is of an unknown kind.")
        if kind == "regular" and (not isinstance(code, str) or code not in config.batch_types):
            raise ValueError("A class of this proposal has an unknown batch type.")
        if coach in ("", NOBODY):
            coach = None                                             # (the usual case for a Sunday: the maker chooses one for each date)
        if kind == "regular" and coach is None:
            raise ValueError("A class of this proposal has no coach.")
        if not 0 <= weekday <= 6 or (kind == "tournament" and weekday != SUNDAY) or minutes <= 0:
            raise ValueError("A class of this proposal has an impossible day or length.")
        if not people or len({sid for sid, _ in people}) < len(people) or any(not sid or not 1 <= weeks <= 15 for sid, weeks in people):
            raise ValueError("The students of a class of this proposal cannot be read.")
        keys.add(key)
        week.append(WeeklyClass(key, kind, code if kind == "regular" else None, (Term(weekday, start, minutes, coach, since),),
                                tuple(Place(f"{key}/{sid}", sid, since, weeks=weeks) for sid, weeks in people)))
    return week


# ── 2. The one-time changes that are there ──

@dataclass
class Changes:
    substitutes: List[Substitute] = field(default_factory=list)
    on_top: Dict[str, str] = field(default_factory=dict)             # record -> the class of the week it changes, or ""
    without: Set[str] = field(default_factory=set)                   # records that are not put on the month: substitutes and the old plan's
    aside: Counter = field(default_factory=Counter)                  # action -> how many changes of the old plan


# Three ways in which the app saves another coach for one day: a change set (`_build_move` in routers/clevermate.py), the class editor and the Day
# Planner (moveProposal in web/src/features/schedule/changes.ts), and a batch given to another coach (routers/schedule.py)
HANDED_OVER = ("move", "reschedule", "edit")


def _only_another_coach(record: Dict[str, Any]) -> Optional[str]:
    """The coach who takes the class that day, when the record changes nothing else."""
    before, after = record.get("before") or {}, record.get("after") or {}
    coach = canonical_coach_name(after.get("coach_name"))
    if record.get("action_type") not in HANDED_OVER or coach in ("", NOBODY, canonical_coach_name(before.get("coach_name"))):
        return None
    if "student_ids" in after and sorted(map(str, after["student_ids"] or [])) != sorted(map(str, before.get("student_ids") or [])):
        return None
    if any(after[k] != before.get(k) for k in ("student_level", "batch_type") if k in after):
        return None
    same_start = normalize_start_time(after.get("time_slot")) == normalize_start_time(before.get("time_slot"))
    return coach if after.get("date") == before.get("date") and same_start else None


def sort_changes(records: Iterable[Dict[str, Any]], week: Sequence[WeeklyClass]) -> Changes:
    """records: the month's active changes (get_exception_records_db), in the order in which they were made."""
    sundays = {c.id for c in week if c.kind != "regular"}
    usual = {c.id: canonical_coach_name(c.terms[0].coach) for c in week}       # (a week made by week_of has one term for each class)
    out = Changes()
    takes: Dict[str, str] = {}                                       # class -> the coach who takes it that day
    added: Set[str] = set()                                          # the added classes that are put on top
    for record in records:
        number, action = record["id"], str(record.get("action_type") or "")
        after, about = record.get("after") or {}, str((record.get("before") or {}).get("class_id") or "")
        if about.startswith("wk:"):
            coach = _only_another_coach(record)
            # (a class that was changed in another way before, and who runs a Sunday: put on top, in the order in which they were made)
            class_id = about.split(":")[1]
            if coach and about not in out.on_top.values() and class_id not in sundays:
                takes[about] = coach                                 # a later substitute takes the place of an earlier one
                if coach == usual.get(class_id):
                    del takes[about]                                 # given back: nobody is a substitute any more
                out.without.add(number)
            else:
                out.on_top[number] = about
        elif action == "add" and (after.get("compensation_for") or after.get("tournament")):
            out.on_top[number] = ""                                  # a compensation class or an extra tournament stands on its own date
            added.add(f"CLS_{number}")
        elif about in added:                                         # ... and what was changed on it later is found by its id alone
            out.on_top[number] = ""
            if action == "delete":
                added.discard(about)
        else:                                                        # also other added classes: the week has those students already
            out.without.add(number)
            out.aside[action] += 1
    out.substitutes = [Substitute(key, coach) for key, coach in sorted(takes.items())]
    return out


def rows_of(month: Month, records: Dict[str, Dict[str, Any]], config: Any) -> List[Dict[str, Any]]:
    """The classes as a saved month has them (`classes_data`), for the code that puts one-time changes on a month."""
    rows = []
    for c in month.classes:
        levels = Counter(str((records.get(sid) or {}).get("student_level") or "") for sid in c.students)
        level = levels.most_common(1)[0][0] if levels else ""
        rows.append({"class_id": c.key, "date": c.date, "day": WEEKDAYS[date.fromisoformat(c.date).weekday()],
                     "time_slot": format_minutes_to_slot_time(c.start), "coach_name": c.coach or NOBODY, "student_ids": list(c.students),
                     "student_level": level, "batch_name": level, "warnings": [],
                     **({"batch_type": c.batch_type} if c.kind == "regular" else
                        {"batch_type": main_batch_type(config), "tournament": {"kind": "sunday", "duration_minutes": c.minutes}})})
    return rows


# ── 3. The rule book ──

def _about_a_coach(rule: Any) -> bool:
    return rule.scope == "coach" or rule.id.startswith("COACH_")


def ask_the_rules(classes: List[Dict[str, Any]], class_of: Dict[str, str], records: Dict[str, Dict[str, Any]], coaches: Sequence[Any],
                  config: Any, today: str) -> List[Dict[str, Any]]:
    """One line for each rule that speaks: how many classes of the week (`class_of`: key -> weekly class) and how many weekly times it is
    about. Added classes are in the way like every other one, but nobody asks about them. Each class is asked about as a new one: otherwise
    hours, the daily and weekly limit and classes in a row are silently left out."""
    ctx = context_for_month(config, classes, records.values(), coaches, today=date.fromisoformat(today))
    always = [r.id for r in RULES if r.id not in NOT_ASKED]
    nobody = [r.id for r in RULES if r.id not in NOT_ASKED and not _about_a_coach(r)]        # a Sunday without a coach has its card already
    hits: Dict[Tuple[str, str], Tuple[Set[str], Set[str]]] = defaultdict(lambda: (set(), set()))
    one_of: Dict[str, Placement] = {}                                # coach -> a regular class of theirs
    for row in classes:
        key = row.get("class_id")
        if key not in class_of:
            continue
        there = placement_for_class(row, records, list(row.get("student_ids") or []), is_new_class=True)
        has_coach = row.get("coach_name") not in (None, "", NOBODY)
        for v in check(ctx, there, only=always if has_coach else nobody):
            dates, times = hits[(v.rule_id, v.kind)]
            dates.add(key)
            times.add(class_of[key])
        if has_coach and not there.is_tournament:
            one_of.setdefault(there.coach, there)
    names = {r["id"]: r["name"] for r in rule_table()}
    found = [{"rule": rule, "name": names[rule], "kind": kind, "classes": len(dates), "times": len(times)} for (rule, kind), (dates, times) in hits.items()]
    above: Dict[str, List[int]] = defaultdict(list)
    for coach, there in one_of.items():                              # the rule asks "one more?", but here every class is counted already
        at = (coach, there.date_str[:7])
        ctx.coach_month[at] -= 1
        for v in check(ctx, there, only=[COACH_NUMBER]):
            above[v.kind].append(v.facts["count"] + 1 - v.facts["max"])
        ctx.coach_month[at] += 1
    found += [{"rule": COACH_NUMBER, "name": names[COACH_NUMBER], "kind": kind, "classes": sum(n), "coaches": len(n)} for kind, n in above.items()]
    order = {r.id: n for n, r in enumerate(RULES)}
    return sorted(found, key=lambda f: (order[f["rule"]], f["kind"]))


# ── 4. What is different from the last trial run ──

@dataclass(frozen=True)
class Last:
    """The last trial run of a month that was not refused: from which proposal, and who had a class on which date."""
    plan: str
    seats: Seats


def _much(number: int, of: int, limit: Tuple[int, int]) -> bool:
    percent, least = limit
    return number >= least and number * 100 >= of * percent


def compared(month: Month, seats: Seats, plan: str, last: Optional[Last]) -> Optional[Dict[str, Any]]:
    """By student and date, never by the key of a class: the same key is another class after every search. `known`: of the dates that are gone,
    the ones with a reason of their own (a holiday, a leave, a break, started or left)."""
    if last is None:
        return None
    gone = last.seats - seats
    reason = {(t.student, t.date) for t in month.ticks if t.state in ("not_due", "lost", "moved")}
    return {"plan": last.plan, "same_plan": last.plan == plan, "before": len(last.seats), "now": len(seats), "new": len(seats - last.seats),
            "gone": len(gone), "known": len(gone & reason)}


def warnings_of(month: Month, seats: Seats, changed: Optional[Dict[str, Any]]) -> List[str]:
    out = []
    if not month.classes:
        out.append("empty_month")                                    # the week is not empty (week_of), so an admin should look
    left_out = sum(p.count for p in month.problems if p.kind == "rule")
    if _much(left_out, len(seats) + left_out, MUCH_LEFT_OUT):
        out.append("much_left_out")
    if changed:
        gone = changed["gone"] - changed["known"]
        if _much(gone, changed["before"], MUCH_DIFFERENT):
            out.append("much_emptier" if _much(gone - changed["new"], changed["before"], MUCH_DIFFERENT) else "much_different")
    return out


# ── 5. All of it ──

@dataclass
class Trial:
    """The month for the comparison (weekly_compare.py), and the report for everybody else."""
    plan: str                                                        # the name of the proposal
    day: str                                                         # the one day maker, checks and rules were asked with
    checked: Checked
    report: Dict[str, Any]
    classes: List[Dict[str, Any]] = field(default_factory=list)      # the month with the one-time changes on top
    seats: Seats = frozenset()


# Puts one-time changes on a month that is not saved: (the month, the records to leave out) -> the effective schedule
PutOn = Callable[[Dict[str, Any], Set[str]], Dict[str, Any]]


def try_month(month: str, plan: Any, records: Iterable[Dict[str, Any]], coaches: Sequence[Any], config: Any, today: date,
              changes: Iterable[Dict[str, Any]] = (), put_on: Optional[PutOn] = None, source: Optional[Dict[str, Any]] = None,
              last: Optional[Last] = None, name: str = "") -> Trial:
    """month: YYYY-MM. plan: a proposal in the engine's codes. records: the raw student records, also of who left. coaches: everybody who
    teaches (CoachModel). changes: the month's active one-time changes; without `put_on` only the substitutes among them count. source: the
    last published month (coach_rules). last: the trial run before this one. name: the proposal's id, for the next comparison."""
    t0 = time.perf_counter()
    name = name or digest(plan)
    people = {str(r["student_id"]): r for r in records}
    week = week_of(plan, month, config)
    # The real day, or the day before the 1st when that is earlier: one day for maker, checks and rules
    day = min(today, date.fromisoformat(month_days(month)[0]) - timedelta(days=1)).isoformat()
    sorted_out = sort_changes(changes, week)
    checked = make_checked_month(month, week, people, coach_rules(list(coaches), config, source), config, day, coaches=coaches,
                                 substitutes=sorted_out.substitutes)
    made = checked.month
    report: Dict[str, Any] = {"month": month, "plan": name, "refused": made is None, "faults": len(checked.faults)}
    if made is None:
        return Trial(name, day, checked, {**report, "seconds": round(time.perf_counter() - t0, 1)})

    classes = rows_of(made, people, config)
    lost_changes: Set[str] = set()
    class_of = {c.key: c.class_id for c in made.classes}
    if put_on is not None:
        done = put_on({"classes_data": classes}, sorted_out.without)
        classes = done["scheduled_classes"]
        # Without a class: what the month says, and a change of a class of the week that is not there (a holiday, another date)
        lost_changes = set(done.get("unmatched_change_ids") or []) | {n for n, key in sorted_out.on_top.items() if key and key not in class_of}

    seats: Seats = frozenset((sid, c.date) for c in made.classes for sid in c.students)
    changed = compared(made, seats, name, last)
    students = {p.student for c in week for p in c.places}
    complete = sum(1 for c in made.counts.values() if c.of > 0 and c.given >= c.of)
    short = sum(1 for c in made.counts.values() if c.given < c.of)
    left_out: Dict[str, Dict[str, int]] = {}
    problems: Counter = Counter()
    for p in made.problems:
        if p.kind == "rule":
            line = left_out.setdefault(str(p.why), {"classes": 0, "seats": 0})
            line["seats" if p.student else "classes"] += 1
        else:
            problems[(p.kind, p.why if p.why in REASONS else "")] += 1
    report.update(
        # no_dates: on a break, not started or left for the whole month, or without a number. unknown: of these, whom the engine does not know
        students={"in_week": len(students), "complete": complete, "short": short, "no_dates": len(students) - complete - short,
                  "unknown": len(students - set(people))},
        dates={"given": sum(c.given for c in made.counts.values()), "of": sum(c.of for c in made.counts.values())},
        classes={"written": len(made.classes), "moved": sum(1 for c in made.classes if c.stands_for),
                 "sundays": sum(1 for c in made.classes if c.kind != "regular"),
                 "students_moved": sum(1 for c in made.choices if c.what == "student_date")},
        left_out=left_out,
        problems=[{"kind": kind, "why": why or None, "count": n} for (kind, why), n in sorted(problems.items())],
        rules=ask_the_rules(classes, class_of, people, coaches, config, day),
        changes={"on_top": len(sorted_out.on_top) - len(lost_changes) if put_on is not None else 0,
                 "substitutes": len(sorted_out.substitutes) - len(made.unused), "without_class": len(made.unused) + len(lost_changes),
                 "aside": dict(sorted(sorted_out.aside.items()))},
        last=changed,
        warnings=warnings_of(made, seats, changed),
        seconds=round(time.perf_counter() - t0, 1))
    return Trial(name, day, checked, report, classes, seats)


# ── The queued task (the web server asks for it; nothing is saved) ──

_LAST: Dict[str, Last] = {}                                          # month -> its last trial run. Gone after a restart: then nothing is compared


def _task(payload: Dict[str, Any]) -> Dict[str, Any]:
    from app import main as m
    from app.engine import clock
    from app.engine.effective_schedule_service import _build_effective_schedule, get_effective_schedule_shared
    from app.engine.scheduler import load_absolute_source
    from app.engine.student_status import is_left
    from app.engine_v2.weekly_compare import side_by_side
    from app.models.coach import CoachModel
    from app.storage.database import get_exception_records_db, list_active_baselines_db, list_locked_months_db, load_master_data_db
    month, today = str(payload["month"]), clock.today()
    m.ensure_active_data()
    people = list(m.ACTIVE_DATA.get("students", []))
    here = {r.get("student_id") for r in people}
    # Who left is no longer in the active data, but has the classes before the last day
    people += [r for r in load_master_data_db(include_inactive=True).get("students", []) if is_left(r) and r.get("student_id") not in here]

    def put_on(base: Dict[str, Any], without: Set[str]) -> Dict[str, Any]:
        return _build_effective_schedule(month, without=without, base=base)

    coaches = [CoachModel(**c) for c in m.ACTIVE_DATA.get("coaches", [])]
    done = try_month(month, payload["plan"], people, coaches, m.CURRENT_CONFIG, today,
                     get_exception_records_db(month, "active"), put_on, load_absolute_source(), _LAST.get(month), str(payload.get("plan_id") or ""))
    made = done.checked.month
    if made is None:                                                 # (the texts of a fault are fixed: no name, no student ID)
        logger.error("The trial run of %s was refused: %s", month, dict(Counter(f"{f.check}: {f.what}" for f in done.checked.faults)))
        return {**done.report, "side_by_side": None}
    # The month everybody works with today, published or not. None: it was never built, so there is nothing to compare
    saved = next((b for b in list_active_baselines_db() if b["month"] == month), None)
    beside: Dict[str, Any] = {"saved": None}
    if saved:
        in_week = {str(p["student"]) for c in payload["plan"]["classes"] for p in c["students"]}
        beside = {"saved": {"built_at": saved.get("uploaded_at"), "published": month in list_locked_months_db()},
                  **side_by_side(month, get_effective_schedule_shared(month), done.classes, made, in_week, {str(r["student_id"]): r for r in people},
                                 coaches, m.CURRENT_CONFIG, done.day)}
    for old in [k for k in _LAST if k < today.strftime("%Y-%m")]:
        del _LAST[old]
    _LAST[month] = Last(done.plan, done.seats)
    return {**done.report, "side_by_side": beside}


def register_tasks() -> None:
    from app.engine.engine_queue import engine_queue
    engine_queue.register_handler("weekly_plan_trial", _task, emits_change=False)

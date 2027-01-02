"""
Absolute Weekly Schedule, step L4a: does a change of the fixed week fit? (docs/features/17_absolute_weekly_schedule.md, section 17). The rule
book (engine_v2/rules) is asked about the changed classes, before and after; only what the change adds is a problem. Nothing is saved.

Not asked here (LEFT_OUT): what the database keeps itself (migration 20261231263000: size, two classes at once, one a day, the monthly number,
a coach's other classes, people who stopped or have a break), and what is only true for some dates.

How:
  1. The week stands on a model month of four weeks (weekly_search.model_month), with copies of the students that have no break, no start date
     and no temporary times: only what is true every week.
  2. A changed class is asked about in each week in which somebody comes, and always as a new class: otherwise hours, the daily and the weekly
     limit and classes in a row are silently left out. A rule stops at the first student it finds, so what is about one student is asked for
     each of them alone.
  3. The same for the classes as they were. A problem that was there in the same way, or bigger, is none of this change. A class that only
     lost students or weeks is not asked about at all.

The answer has only the engine's codes and numbers, never a name or a text of the rule book.
"""
from datetime import date
from typing import Any, Dict, Iterable, List, Optional, Sequence, Set, Tuple

from app.config import level_id, main_batch_type
from app.engine.time_utils import format_minutes_to_slot_time
from app.engine_v2.rules import RULES, Violation, check, context_for_month, placement_for_class
from app.engine_v2.rules.base import RuleContext
from app.engine_v2.weekly_maker import NOBODY
from app.engine_v2.weekly_search import WEEKS, model_month

LEFT_OUT = {
    "CLASS_SIZE", "COACH_ACTIVE", "COACH_NO_OVERLAP", "STUDENT_ONE_A_DAY", "STUDENT_MONTHLY_COUNT", "STUDENT_ON_BREAK", "STUDENT_ACTIVE_DATES",   # the database
    "COACH_ON_LEAVE", "ACADEMY_CLOSED", "PUBLISHED_MONTH", "PAST_CLASS", "COACH_MONTHLY_NUMBER",                                                  # one date or one month
}
# About one student, although the rule book calls them rules of the class or of the coach
ONE_BY_ONE = {"BATCH_TYPE_MATCH", "COACH_QUALIFIED", "SLOT_ALLOWED", "TOURNAMENT_BATCH_TYPES"}
ASKED = [r for r in RULES if r.id not in LEFT_OUT]
ALONE = [r.id for r in ASKED if r.scope == "student" or r.id in ONE_BY_ONE]
TOGETHER = [r.id for r in ASKED if r.id not in ALONE]
ABOUT_A_COACH = {r.id for r in ASKED if r.scope == "coach" or r.id.startswith("COACH_")}

# What a problem is about, beside the class, the student and the coach
AT_A_TIME = {"STUDENT_WINDOW", "SLOT_ALLOWED", "ENDS_BY_CLOSING", "COACH_WORKING_HOURS", "COACH_PREFERRED_HOURS"}
ON_A_DAY = {"COACH_DAILY_CAP", "COACH_IN_A_ROW"}


def _minutes(text: str) -> int:
    hours, minutes = (int(x) for x in text.split(":"))
    if not (0 <= hours < 24 and 0 <= minutes < 60):
        raise ValueError("A class of this week has an impossible start.")
    return hours * 60 + minutes


def _every_week(record: Dict[str, Any]) -> Dict[str, Any]:
    """A copy of the student without anything that is only true for some dates."""
    prefs = record.get("schedule_prefs")
    if isinstance(prefs, dict):
        prefs = {**prefs, "temporary_overrides": []}
    return {**record, "breaks": None, "start_date": None, "schedule_prefs": prefs}


def _rows(week: Iterable[Dict[str, Any]], days: Sequence[date], config: Any) -> List[Dict[str, Any]]:
    """The classes on the model month, as the rule book reads them. One id for each class and week."""
    rows = []
    for c in week:
        for n in range(WEEKS):
            there = [p["student"] for p in c["students"] if p["weeks"] >> n & 1]
            if there:
                day = days[7 * n + (c["weekday"] - days[0].weekday()) % 7]
                rows.append({"class_id": f"{c['key']}:{n}", "date": day.isoformat(), "time_slot": format_minutes_to_slot_time(_minutes(c["start"])),
                             "coach_name": c["coach"] or NOBODY, "student_ids": there,
                             **({"batch_type": c["batch_type"]} if c["kind"] == "regular" else
                                {"batch_type": main_batch_type(config), "tournament": {"kind": "sunday", "duration_minutes": c["minutes"]}})})
    return rows


def _problem(v: Violation, cls: Dict[str, Any], student: Optional[str], config: Any) -> Dict[str, Any]:
    """`value`: what it is about, without a date, so that it is the same problem in every week and after Undo. `amount`: how much."""
    facts, out = v.facts, {}
    value, amount = "", 1
    if v.rule_id in AT_A_TIME:
        value = f"{cls['weekday']} {cls['start']}"
    elif v.rule_id in ON_A_DAY:
        value = str(cls["weekday"])
    elif "levels" in facts:
        levels = sorted({level_id(name, config) or 0 for name in facts["levels"]})
        value, out = ",".join(map(str, levels)), {"levels": levels}
    elif v.rule_id == "COACH_QUALIFIED":
        value = str(level_id(facts["level"], config) or 0)
    if "run" in facts:
        amount, out = facts["run"], {"most": facts["max"]}
    elif "count" in facts:                                            # the rule counts the other classes of the coach
        amount, out = facts["count"] + 1, {"most": facts["cap"] if "cap" in facts else facts["max"]}
    about_a_coach = v.rule_id in ABOUT_A_COACH
    return {"rule": v.rule_id, "kind": v.kind, "override": v.override, "class": cls["key"], "student": None if about_a_coach else student,
            "coach": cls["coach"] if about_a_coach else None, "value": value, "amount": amount, "facts": out}


def _same(p: Dict[str, Any]) -> Tuple[Any, ...]:
    return p["rule"], p["class"], p["student"], p["coach"], p["value"]


def _ask(week: List[Dict[str, Any]], about: Set[str], days: Sequence[date], people: Dict[str, Dict[str, Any]], coaches: Iterable[Any],
         config: Any) -> Dict[Tuple[Any, ...], Dict[str, Any]]:
    """Every problem of these classes, the biggest one of the four weeks."""
    rows, by_key = _rows(week, days, config), {c["key"]: c for c in week}
    ctx: RuleContext = context_for_month(config, rows, people.values(), coaches, mode="manual")
    found: Dict[Tuple[Any, ...], Dict[str, Any]] = {}

    def note(violations: List[Violation], cls: Dict[str, Any], student: Optional[str]) -> None:
        for v in violations:
            p = _problem(v, cls, student, config)
            if p["amount"] > found.get(_same(p), {"amount": 0})["amount"]:
                found[_same(p)] = p
    for row in rows:
        cls = by_key[row["class_id"].rpartition(":")[0]]
        if cls["key"] not in about:
            continue
        known = [s for s in row["student_ids"] if s in people]         # who left a moment ago may still stand in a class
        ids = [r for r in TOGETHER if cls["coach"] or r not in ABOUT_A_COACH]
        note(check(ctx, placement_for_class({**row, "student_ids": []}, people, known, is_new_class=True), only=ids), cls, None)
        alone = [r for r in ALONE if cls["coach"] or r not in ABOUT_A_COACH]
        for s in known:
            note(check(ctx, placement_for_class({**row, "student_ids": []}, people, [s], is_new_class=True), only=alone), cls, s)
    return found


def _grew(now: Dict[str, Any], was: Optional[Dict[str, Any]]) -> bool:
    """Another time, coach or length, or somebody comes (more often) who did not."""
    if was is None or any(now[k] != was[k] for k in ("weekday", "start", "minutes", "coach", "batch_type")):
        return True
    weeks = {p["student"]: p["weeks"] for p in was["students"]}
    return any(p["weeks"] & ~weeks.get(p["student"], 0) for p in now["students"])


def problems_of(week: List[Dict[str, Any]], before: List[Dict[str, Any]], touched: Iterable[str], records: Iterable[Dict[str, Any]],
                coaches: Sequence[Any], config: Any, today: date) -> List[Dict[str, Any]]:
    """week: the whole week after the change, classes as the web server sends them (codes; `weeks` as a mask). before: the changed classes as
    they were. touched: the keys of the changed classes. Gives what the change adds: {rule, kind, override, class, student, coach, value,
    amount, facts}. kind "soft" is only a note. ValueError: a new student is not known to the engine yet. The texts name no person."""
    people = {str(r["student_id"]): _every_week(r) for r in records}
    was = {c["key"]: c for c in before}
    changed, keys = set(touched), set()
    for c in week:
        if c["key"] in changed and _grew(c, was.get(c["key"])):
            keys.add(c["key"])
            there = {p["student"] for p in was[c["key"]]["students"]} if c["key"] in was else set()
            if any(p["student"] not in people and p["student"] not in there for p in c["students"]):
                raise ValueError("A student of this change is not known to the engine yet.")
    if not keys:
        return []
    days = model_month(today, config)
    old = _ask([c for c in week if c["key"] not in changed] + before, keys & set(was), days, people, coaches, config)
    new = _ask(week, keys, days, people, coaches, config)
    order = {r.id: n for n, r in enumerate(RULES)}
    added = [p for k, p in new.items() if k not in old or old[k]["amount"] < p["amount"]]
    # a coach who has no classes at all on that day: the coach's hours say it already
    return sorted((p for p in added if p["rule"] != "COACH_DAILY_CAP" or p["facts"]["most"]),
                  key=lambda p: (order[p["rule"]], p["class"], p["student"] or "", p["value"]))

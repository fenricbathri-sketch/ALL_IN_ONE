"""
Absolute Weekly Schedule, step L3e: the month that is saved and the trial month of the fixed week side by side
(docs/features/17_absolute_weekly_schedule.md, section 16, "Decided for L3e"). Only calculates; the trial run (weekly_trial.py) calls it.

  - Every student first, totals after: +50 and -50 would look like nothing. Who counts: everybody the engine knows, and everybody who has a
    seat on one of the two sides. The search may have found no time for somebody: they have the most to lose.
  - Seats are paired by student and date, never by class: the classes of the two sides have nothing in common but that.
  - What is not compared is counted: a make-up class and an extra tournament never use a class of the month, a class a holiday cancelled is
    owed, and who has left is gone from the week.
  - The saved month is not the truth either: the rule book is asked the same questions about both.

Students and coaches are the engine's codes and names here. The web server turns them into ids; nobody else gets them.
"""
from collections import Counter, defaultdict
from dataclasses import dataclass
from datetime import date
from typing import Any, Callable, Dict, Iterable, List, Optional, Sequence, Set, Tuple

from app.config import canonical_coach_name
from app.engine.month_count import extra_seat
from app.engine.student_status import adjusted_quota, is_left
from app.engine.time_utils import format_minutes_to_slot_time, parse_slot_range
from app.engine_v2.weekly_maker import NOBODY, Month
from app.engine_v2.weekly_trial import ask_the_rules

PAIRS = ("same", "time", "coach", "both", "sunday_coach", "only_old", "only_new")


@dataclass(frozen=True)
class Seat:
    start: int                                                       # minutes from midnight
    coach: Optional[str]
    sunday: bool                                                     # a tournament: its coach is chosen for each date


Dates = Dict[str, List[Seat]]                                        # date -> the seats of one student


@dataclass
class Side:
    """One of the two months."""
    seats: Dict[str, Dates]
    classes: List[Dict[str, Any]]                                    # with at least one seat that is compared
    apart: Counter                                                   # compensation, extra, left -> seats
    left: Set[str]                                                   # who of them has left


def _coach(name: Any) -> Optional[str]:
    coach = canonical_coach_name(name)
    return None if coach in ("", NOBODY) else coach


def _start(c: Dict[str, Any]) -> int:
    return parse_slot_range(str(c.get("time_slot") or ""))[0] or 0


def side_of(classes: Iterable[Dict[str, Any]], records: Dict[str, Dict[str, Any]]) -> Side:
    """classes: of an effective schedule, or of a trial month (`Trial.classes`): the same form."""
    out = Side(defaultdict(lambda: defaultdict(list)), [], Counter(), set())
    for c in classes:
        seat = Seat(_start(c), _coach(c.get("coach_name")), bool(c.get("tournament") or c.get("is_tournament")))
        made_up, compared = c.get("compensation_for") or {}, 0
        for sid in dict.fromkeys(map(str, c.get("student_ids") or [])):
            if sid not in records or is_left(records[sid]):
                out.apart["left"] += 1
                out.left.add(sid)
            elif sid in made_up:                                     # (one seat of an ordinary class can be a make-up)
                out.apart["compensation"] += 1
            elif extra_seat(c, sid):
                out.apart["extra"] += 1
            else:
                out.seats[sid][str(c["date"])[:10]].append(seat)
                compared += 1
        if compared:
            out.classes.append(c)
    return out


# What two seats of one student on one date can have in common, the closest first
STEPS: Tuple[Tuple[str, Callable[[Seat, Seat], bool]], ...] = (
    ("same", lambda a, b: a.start == b.start and a.coach == b.coach),
    ("coach", lambda a, b: a.start == b.start),
    ("time", lambda a, b: a.coach is not None and a.coach == b.coach),
    ("both", lambda a, b: True),
)


def _order(s: Seat) -> tuple:
    return s.start, s.coach or "", s.sunday


def pair(old: Sequence[Seat], new: Sequence[Seat]) -> Counter:
    """The seats of one student on one date: each one is counted once."""
    before, after = sorted(old, key=_order), sorted(new, key=_order)
    out: Counter = Counter()
    for name, fits in STEPS:
        for a in list(before):
            b = next((x for x in after if fits(a, x)), None)
            if b is not None:
                before.remove(a)
                after.remove(b)
                out["sunday_coach" if name == "coach" and a.sunday and b.sunday else name] += 1
    out["only_old"] += len(before)
    out["only_new"] += len(after)
    return out


def times_of(dates: Dates) -> List[Dict[str, Any]]:
    """The weekly pattern: on how many dates of the month somebody has this weekday, start and coach. A Sunday tournament names no coach."""
    found = Counter((date.fromisoformat(d).weekday(), s.start, "" if s.sunday else s.coach or "", s.sunday) for d, seats in dates.items() for s in seats)
    return [{"weekday": weekday, "start": f"{start // 60:02d}:{start % 60:02d}", "coach": coach or None, "sunday": sunday, "dates": n}
            for (weekday, start, coach, sunday), n in sorted(found.items())]


def _questions(classes: List[Dict[str, Any]], judged: List[Dict[str, Any]]) -> Tuple[List[Dict[str, Any]], Dict[str, str]]:
    """The saved month for the rule book: all its classes, each with an id of its own (a rule leaves out the class itself by its id), and which
    of them are asked about, with the weekly time each one belongs to."""
    asked = {id(c) for c in judged}
    rows: List[Dict[str, Any]] = []
    class_of: Dict[str, str] = {}
    seen: Set[str] = set()
    for n, c in enumerate(classes):
        key, start, coach = str(c.get("class_id") or ""), _start(c), _coach(c.get("coach_name"))
        if not key or key in seen:
            key = f"{key}#{n}"
        seen.add(key)
        rows.append({**c, "class_id": key, "time_slot": format_minutes_to_slot_time(start), "coach_name": coach or NOBODY})
        if id(c) in asked:
            class_of[key] = f"{date.fromisoformat(str(c['date'])[:10]).weekday()}/{start}/{coach or ''}"
    return rows, class_of


def side_by_side(month: str, old: Dict[str, Any], new: Iterable[Dict[str, Any]], made: Month, in_week: Set[str], records: Dict[str, Dict[str, Any]],
                 coaches: Sequence[Any], config: Any, today: str) -> Dict[str, Any]:
    """old: the effective schedule of the saved month; it is only read. new: the trial month with the one-time changes on top. made: the maker's
    month behind it. in_week: who has a time in the proposal. records: the student records, also of who left. today: the day the trial run
    was made for, so that both months are asked about in the same way."""
    was, now = side_of(old["scheduled_classes"], records), side_of(new, records)
    gone_dates: Dict[str, Counter] = defaultdict(Counter)            # why somebody does not have a date of their week
    for t in made.ticks:
        if t.state in ("lost", "left_out"):
            gone_dates[t.student][str(t.why)] += 1

    students: List[Dict[str, Any]] = []
    pairs: Counter = Counter()
    totals: Dict[str, Counter] = {"old": Counter(), "new": Counter()}
    for sid in sorted({*map(str, records), *was.seats, *now.seats}):
        record = records[sid]                                        # (a seat of somebody without a record is not compared)
        if is_left(record):
            continue
        before, after = was.seats.get(sid, {}), now.seats.get(sid, {})
        # One measure for both months, the one the saved month is built with. The maker's own (`counts.of`) knows only the dates of the week:
        # somebody who starts next month would be short, and who starts in the middle of this one would lose classes without a word
        number = adjusted_quota(record, month, int(record.get("required_classes") or 0))
        had, has = sum(map(len, before.values())), sum(map(len, after.values()))
        if not (number or had or has):
            continue                                                 # away the whole month on both sides
        found: Counter = Counter()
        for d in {*before, *after}:
            found += pair(before.get(d, []), after.get(d, []))
        pairs += found
        for side, n in (("old", had), ("new", has)):
            totals[side].update(seats=n, complete=int(0 < number <= n), short=int(n < number))
        students.append({"student": sid, "number": number, "old": had, "new": has, "loses": max(0, min(had, number) - has), "in_week": sid in in_week,
                         "why": dict(sorted(gone_dates[sid].items())), "pairs": {k: found[k] for k in PAIRS if found[k]},
                         "times": {"old": times_of(before), "new": times_of(after)}})
    students.sort(key=lambda s: (-s["loses"], s["new"] - s["number"], s["student"]))

    rows, class_of = _questions(old["scheduled_classes"], was.classes)
    return {
        "students": students,
        "pairs": {k: pairs[k] for k in PAIRS},
        "totals": {"number": sum(s["number"] for s in students), **{
            side: {"classes": len(month_side.classes), **{k: totals[side][k] for k in ("seats", "complete", "short")}}
            for side, month_side in (("old", was), ("new", now))}},
        # holiday: dates a declared holiday cancelled in the saved month; they are owed there and given later
        "not_compared": {**{k: {"old": was.apart[k], "new": now.apart[k]} for k in ("compensation", "extra", "left")},
                         "left_students": len(was.left | now.left),
                         "holiday": sum(int(s.get("holiday_cancelled") or 0) for s in old.get("student_schedules") or [])},
        "old_rules": ask_the_rules(rows, class_of, records, coaches, config, today),
    }

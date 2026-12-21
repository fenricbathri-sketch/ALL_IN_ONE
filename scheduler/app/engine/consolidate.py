"""
Half-empty classes become one while a month is built (owner, 2026-12-20): when the students of a small class fit into another coach's
class at the same weekday and start, of the same level and batch type, they move there and the small class closes.

What never changes, and when nothing is merged:
  · nobody's days or times change; only the coach does
  · a student keeps one coach: they move with every class they have with the coach they leave, all to one other coach. If one of those
    classes has no partner, nobody moves
  · only when classes close by it, never over the batch size, into a held golden seat, or to a coach who is not listed for the level
    or is away that day (engine/closures.py); and a coach on a recorded break never loses students by it
  · never away from the coach a student asked for, and never so that a coach drops under their minimum (coach_load.py): packing must not
    leave a new coach without work
  · one-on-one classes, tournaments, published months and a locked timetable (timetable_style.py) are left alone
The month is a draft: an Admin sees the merges in the build's result and publishes it, or not.
"""
from collections import defaultdict
from typing import Any, Callable, Dict, List, Optional, Set, Tuple

from app.config import batch_max_capacity, batch_type_config, canonical_coach_name
from app.engine.closures import coach_closed, only_on_break
from app.engine.timetable_style import locked

Move = Callable[[str, Any, Any], None]


def _kind(cls: Any) -> Optional[Tuple[str, str]]:
    """(batch type, level) of a class that others of the same kind may be merged with, else None."""
    types, levels = cls.distinct_batch_types(), cls.distinct_levels()
    if cls.tournament or cls.origin == "absolute" or len(types) != 1 or len(levels) != 1 or not types[0]:
        return None
    return types[0], levels[0]


def merge_small_classes(state: Any, rules: Any, config: Any, month: str, wishes: Optional[Dict[str, Any]] = None,
                        held: Callable[[Any], int] = lambda cls: 0, on_move: Optional[Move] = None) -> List[Dict[str, Any]]:
    """
    Merges inside one month of a dynamic_scheduler.PlacementState, the smallest classes first. rules: NewPlacementCoachRules;
    wishes: student_id -> the coach they asked for; held(cls): seats kept free in it; on_move(student_id, old, new) after each move.
    Returns one record per merge. Deterministic.
    """
    if locked(config) or getattr(config, "profile", "") != "clevermate":
        return []
    load, merges, moved = rules.loads(month), [], set()
    wish = {sid: canonical_coach_name(c) for sid, c in (wishes or {}).items() if c}
    units: Dict[tuple, List[Any]] = defaultdict(list)              # the weekly classes: one weekday, start and coach
    for cls in state.classes:
        kind = _kind(cls) if cls.date[:7] == month else None
        if kind and batch_max_capacity(kind[0], config) > 1:
            units[(cls.coach_key, cls.day, cls.start_min, *kind)].append(cls)

    def order(key: tuple) -> tuple:
        # the smallest first; of two equal ones the coach who comes later for new classes gives the students away
        classes, (coach, _, _, _, level) = units[key], key
        wave, place = rules.new_class_order(coach, level, month, state.coach_counted[(coach, month)])
        return (sum(c.size for c in classes) / len(classes), -wave, -place, key)

    for key in sorted(units, key=order):
        coach, _, _, b_type, level = key
        live = [c for c in units[key] if c.members and _kind(c) == (b_type, level)]
        group: Set[str] = {sid for c in live for sid in c.member_ids()}
        if not group or group & moved or any(wish.get(sid) == coach for sid in group):
            continue
        mine = [c for c in state.classes if c.coach_key == coach and c.date[:7] == month and not c.tournament and group & set(c.member_ids())]
        if any(only_on_break(c.date, coach, config) for c in mine):     # the coach comes back to them: Break handover, not a merge
            continue
        closing = [c for c in mine if set(c.member_ids()) <= group]
        if any(_kind(c) is None for c in mine) or 2 * len(closing) < len(mine) or \
                state.coach_counted[(coach, month)] - len(closing) < load.minimum(coach):
            continue
        targets = [_partners(c, group, state, rules, config, held) for c in mine]
        both = set.intersection(*(set(t) for t in targets)) if targets else set()
        if not both:
            continue
        main = {sid: state.home_coach(sid) for sid in group}
        to = min(both, key=lambda c: (sum(1 for sid in group if main[sid] != c), -sum(t[c].size for t in targets), rules.priority_rank(c, level), c))
        for cls, partner in zip(mine, targets):
            for sid in sorted(group & set(cls.member_ids())):
                state.move_member(cls, partner[to], sid)
                if on_move:
                    on_move(sid, cls, partner[to])
            note = f"Info: merged with {coach}'s {cls.time_slot} class (same level and batch type), so one class fewer is needed."
            if note not in partner[to].warnings:
                partner[to].warnings.append(note)
            if not cls.members:
                state.remove_class(cls)
        moved |= group
        merges.append({"student_ids": sorted(group), "from_coach": coach, "to_coach": to, "batch_type": b_type, "level": level,
                       "times": sorted({f"{c.day} {c.time_slot}" for c in mine}), "classes_closed": len(closing)})
    return merges


def _partners(cls: Any, group: Set[str], state: Any, rules: Any, config: Any, held: Callable[[Any], int]) -> Dict[str, Any]:
    """coach -> their class at the same date and start that has room for the group's students of this class."""
    b_type, level = _kind(cls)
    who = group & set(cls.member_ids())
    kind = batch_type_config(b_type, config)
    out: Dict[str, Any] = {}
    for other in state.by_date[cls.date]:
        coach = other.coach_key
        if other is cls or coach == cls.coach_key or other.start_min != cls.start_min or _kind(other) != (b_type, level) or who & set(other.member_ids()):
            continue
        if other.size + len(who) + held(other) > batch_max_capacity(b_type, config) or kind is None:
            continue
        if not rules.is_active(coach) or not rules.is_qualified(coach, level) or coach_closed(cls.date, coach, config):
            continue
        if state.parallel and not (len(who) == 1 and state.seat_allowed(other)):
            continue
        if coach not in out or other.size > out[coach].size:
            out[coach] = other
    return out

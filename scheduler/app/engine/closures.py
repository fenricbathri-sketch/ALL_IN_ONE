"""
Declared holidays and coach leave (Clevermate, Group D): dates the engine never plans a class on.

The academy's applied holidays reach the engine through its configuration (`SystemConfig.closures`, built from
public.engine_config_json()). A closure is either the whole academy on a date, or some coaches on a date (coach
leave). The reference profile has none, so nothing here changes the reference profile's behaviour.

A coach's recorded break (Coaches → Break handover, `SystemConfig.coach_breaks`) closes its days for the coach in the same way, so
nothing new is placed with them (owner 2026-12-21, OPEN_QUESTIONS 112). The one difference to a leave: the classes the coach already
has stay with them until somebody hands them over, so a build keeps repeating them (breaks=False in engine/scheduler.py).

The academy's weekly days off are here too (docs/features/14_dynamic_academy_config.md §2.4): a weekday without any opening
hours. Every part of the engine that asks about a holiday gets the same answer for a day off.
"""
from datetime import date
from typing import Any, Dict, Iterable, List, Optional

from app.config import WEEKDAY_NAMES


def _cfg(config=None):
    if config is not None:
        return config
    from app.engine.rule_engine import get_active_config
    return get_active_config()


def closures(config=None) -> List[Dict[str, Any]]:
    return list(getattr(_cfg(config), "closures", None) or [])


def weekly_day_off(weekday: str, config=None) -> bool:
    """True for a weekday ("Monday") the academy never opens: it has no start time at all in the academy's hours."""
    cfg = _cfg(config)
    return getattr(cfg, "profile", "") == "clevermate" and not (cfg.weekday_slot_table or {}).get(weekday)


def regular_class_day(weekday: str, config=None) -> bool:
    """
    May the engine plan regular classes on this weekday? Not on a weekly day off, and not on a Sunday the academy keeps for
    tournaments ("Regular classes on Sunday" OFF). While that button was never pressed each engine does what it always did.
    """
    cfg = _cfg(config)
    if weekly_day_off(weekday, cfg):
        return False
    button = getattr(cfg, "regular_classes_on_sunday", None)
    if weekday == "Sunday" and getattr(cfg, "profile", "") == "clevermate":
        # Class kind (owner 2026-12-23, docs/features/15 rule 1): every Sunday is a tournament day, for v1 as for v2. Only the
        # button pressed ON gives regular Sunday classes to everyone; an admin may still add a regular class on a Sunday by hand.
        return button is True
    return weekday != "Sunday" or button is not False


def coach_may_differ(weekday: str, config=None) -> bool:
    """A student keeps one main coach on every day but Sunday. An academy that teaches on Sundays (the button is ON) has no such day."""
    return weekday == "Sunday" and getattr(_cfg(config), "regular_classes_on_sunday", None) is not True


def regular_dates(dates: Iterable[Any], config=None) -> List[Any]:
    """The dates (date objects) with regular classes."""
    cfg = _cfg(config)
    days = {wd: regular_class_day(wd, cfg) for wd in WEEKDAY_NAMES}
    return [d for d in dates if days[WEEKDAY_NAMES[d.weekday()]]]


def counted_dates(dates: Iterable[Any], config=None) -> List[Any]:
    """
    The dates that count for a student whose classes follow their usual weekdays: those with regular classes, and the ones of a
    weekly day off while the academy moves those classes to other days (scheduling.move_classes_of_closed_days).
    """
    cfg = _cfg(config)
    days = {wd: regular_class_day(wd, cfg) or (cfg.move_classes_of_closed_days and weekly_day_off(wd, cfg)) for wd in WEEKDAY_NAMES}
    return [d for d in dates if days[WEEKDAY_NAMES[d.weekday()]]]


def _day_off(d_str: str, config=None) -> Optional[Dict[str, Any]]:
    """The weekly day off as a closure, or None."""
    try:
        weekday = WEEKDAY_NAMES[date.fromisoformat(str(d_str)[:10]).weekday()]
    except ValueError:
        return None
    return {"date": str(d_str)[:10], "scope": "academy", "coaches": [], "name": f"{weekday} is a weekly day off"} if weekly_day_off(weekday, config) else None


def _on_break(d_str: str, key: str, config=None) -> Optional[Dict[str, Any]]:
    """The coach's recorded break on this date as a closure, or None."""
    from app.config import canonical_coach_name
    d = str(d_str)[:10]
    for b in getattr(_cfg(config), "coach_breaks", None) or []:
        if b["from"] <= d <= b["to"] and canonical_coach_name(b["coach"]) == key:
            return {"date": d, "scope": "coaches", "coaches": [b["coach"]], "name": "Break"}
    return None


def closure_for(d_str: str, coach_key: Optional[str] = None, config=None, extra: Optional[Iterable[Dict[str, Any]]] = None,
                breaks: bool = True) -> Optional[Dict[str, Any]]:
    """
    The closure that blocks this date (for this coach, when given), or None. `extra` = closures not saved yet. breaks=False: without
    the coach's recorded breaks, for the classes the coach already has.
    """
    if not d_str:
        return None
    from app.config import canonical_coach_name
    key = canonical_coach_name(coach_key) if coach_key else None
    for c in list(closures(config)) + list(extra or []):
        if c.get("date") != str(d_str)[:10]:
            continue
        if c.get("scope") != "coaches":
            return c
        if key and key in {canonical_coach_name(k) for k in c.get("coaches") or []}:
            return c
    return (_on_break(d_str, key, config) if key and breaks else None) or _day_off(d_str, config)


def declared_holiday(d_str: str, config=None, extra: Optional[Iterable[Dict[str, Any]]] = None) -> bool:
    """True for a holiday of the whole academy on this date (a weekly day off is not one)."""
    return any(c.get("date") == str(d_str)[:10] and c.get("scope") != "coaches" for c in list(closures(config)) + list(extra or []))


def academy_closed(d_str: str, config=None, extra: Optional[Iterable[Dict[str, Any]]] = None) -> bool:
    """True when the whole academy is closed that date."""
    return declared_holiday(d_str, config, extra) or _day_off(d_str, config) is not None


def coach_closed(d_str: str, coach_key: str, config=None, extra: Optional[Iterable[Dict[str, Any]]] = None, breaks: bool = True) -> bool:
    """True when this coach takes nothing new that date (academy holiday, the coach's own leave or their recorded break)."""
    return closure_for(d_str, coach_key, config, extra, breaks) is not None


def only_on_break(d_str: str, coach_key: str, config=None) -> bool:
    """True when the coach's recorded break is the only thing that closes this date for them: a class they already have is right there."""
    return coach_closed(d_str, coach_key, config) and not coach_closed(d_str, coach_key, config, breaks=False)

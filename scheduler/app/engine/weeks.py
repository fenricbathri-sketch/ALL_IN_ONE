"""
The academy's week (basics.week_starts_on: 0 = Monday ... 6 = Sunday). Everything in the engine that spreads or counts classes by week asks
here, so a week is the same everywhere. The Clevermate standard starts on Monday.
"""
from datetime import date, timedelta

from app.config import WEEKDAY_NAMES, active_config


def starts_on(config=None) -> int:
    return int(getattr(config or active_config(), "week_starts_on", 0) or 0)


def days_into_week(day: date, config=None) -> int:
    return (day.weekday() - starts_on(config)) % 7


def first_day(day: date, config=None) -> date:
    """The first day of the week this date is in."""
    return day - timedelta(days=days_into_week(day, config))


def week_dates(day, config=None) -> list:
    """The seven ISO dates of the week this date (a date or its ISO text) is in."""
    first = first_day(date.fromisoformat(day) if isinstance(day, str) else day, config)
    return [(first + timedelta(days=n)).isoformat() for n in range(7)]


def last_weekday(config=None) -> str:
    """The name of the weekday a week ends on ("Sunday")."""
    return WEEKDAY_NAMES[(starts_on(config) + 6) % 7]


def week_number(day: date, config=None) -> int:
    """The calendar's week number; a week that starts on another day than Monday takes the number of its own Monday-to-Sunday twin."""
    return (day - timedelta(days=starts_on(config))).isocalendar()[1]

"""
The one place the app asks "what time is it?", in the academy's time zone (basics.timezone of its configuration), whatever the server's
own zone is. Scheduling cut-offs (past classes are history, upcoming ones can change) use now() / today() / current_month(). Tests and
benchmarks pin those with MK_FAKE_NOW (ISO date or date-time, e.g. "2030-03-01T09:00") so results do not change as the calendar moves on.
Never set MK_FAKE_NOW on a live server. Record timestamps ("created at", "recorded on") keep using the real clock: real_now() / real_today().
"""
import os
from datetime import date, datetime, timedelta, timezone, tzinfo
from zoneinfo import ZoneInfo

STANDARD_ZONE = "Asia/Kolkata"
_ZONE = {"name": STANDARD_ZONE}
_ZONES: dict = {}


def set_zone(name) -> None:
    """The academy's time zone, set whenever its configuration is applied (clevermate_config.apply_clevermate_profile)."""
    _ZONE["name"] = str(name or STANDARD_ZONE)


def zone_name() -> str:
    return _ZONE["name"]


def _zone() -> tzinfo:
    name = _ZONE["name"]
    if name not in _ZONES:
        try:
            _ZONES[name] = ZoneInfo(name)
        except Exception:           # no such zone on this server (the database checks the name when it is saved)
            _ZONES[name] = timezone(timedelta(hours=5, minutes=30))
    return _ZONES[name]


def real_now() -> datetime:
    """The academy's date and time, without a zone (every time in the engine is academy time). MK_FAKE_NOW does not change it."""
    return datetime.now(timezone.utc).astimezone(_zone()).replace(tzinfo=None)


def real_today() -> date:
    return real_now().date()


def now() -> datetime:
    fake = os.environ.get("MK_FAKE_NOW", "").strip()
    return datetime.fromisoformat(fake) if fake else real_now()


def today() -> date:
    return now().date()


def current_month() -> str:
    """"YYYY-MM" of the academy's current month. Every endpoint and helper that is called without a month uses this."""
    return now().strftime("%Y-%m")

"""
Does the engine build the timetable, or follow the academy's own (docs/features/14_dynamic_academy_config.md §2.7)? The one place that
answers it. The academy's own timetable is the last published month: uploaded as Excel and published, or built and published here.

build   the Clevermate standard: classes repeat, and the engine splits full ones, trims them to the monthly count and proposes swaps
follow  locked: every class repeats as it is, the engine only places students who have none. The timetable decides the number of
        classes, so the database asks for quota_mode "usual_weekdays"
mixed   locked as well, and the engine adds the classes a student is short of the monthly count around them. With a fixed count nobody
        gets more than it: in a month with one Tuesday too many the last one is left out (owner 2026-12-29)

Locked means: the engine never moves, splits or shortens a repeated class by itself and proposes no swap. What staff ask for (Reschedule,
a manual change, a break, a student's new level or preferences), holidays and a coach's leave still work.
"""
from typing import Any

CHURN_STOPPED = "timetable is locked (Settings → Timetable style), so no moves are proposed"


def locked(config: Any) -> bool:
    """May the engine change the classes that repeat from the published month? True = it may not."""
    rules = getattr(config, "timetable", None)
    return rules is not None and rules.style != "build"


def seats_first(config: Any) -> bool:
    """Do new students take a free seat in a class that is there before the engine opens a new one, even at a less wanted time?"""
    rules = getattr(config, "timetable", None)
    return rules is not None and rules.new_students_policy == "fill_free_seats_first"

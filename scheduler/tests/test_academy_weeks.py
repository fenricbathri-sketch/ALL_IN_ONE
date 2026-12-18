"""
The academy's week and level names in the engine (build step 7, docs/features/14_dynamic_academy_config.md §2.1). A week that starts on Monday
is the Clevermate standard and is proven by the golden snapshot; here: another first day, and that the standard is the calendar's week.
"""
from datetime import date, timedelta
from types import SimpleNamespace

from app.academy_defaults import original_form
from app.engine import weeks
from app.engine.dynamic_scheduler import weekly_partition
from app.outputs import level_names
from tests.test_days_off_and_tournaments import academy, build_clevermate_config, document

SUNDAY = SimpleNamespace(week_starts_on=6)
MARCH = [date(2026, 3, 1) + timedelta(days=i) for i in range(31)]          # 1 March 2026 is a Sunday


def test_monday_is_the_calendars_week():
    for i in range(800):
        d = date(2026, 1, 1) + timedelta(days=i)
        assert weeks.first_day(d, SimpleNamespace(week_starts_on=0)) == d - timedelta(days=d.weekday())
        assert weeks.week_number(d, SimpleNamespace(week_starts_on=0)) == d.isocalendar()[1]


def test_a_week_from_sunday_to_saturday():
    assert weeks.first_day(date(2026, 3, 14), SUNDAY) == date(2026, 3, 8)
    assert weeks.first_day(date(2026, 3, 15), SUNDAY) == date(2026, 3, 15)
    assert weeks.last_weekday(SUNDAY) == "Saturday"
    assert weeks.week_number(date(2026, 3, 15), SUNDAY) == weeks.week_number(date(2026, 3, 21), SUNDAY)
    assert weeks.week_number(date(2026, 3, 14), SUNDAY) != weeks.week_number(date(2026, 3, 15), SUNDAY)


def test_the_setting_reaches_the_engine():
    standard = build_clevermate_config(document(), academy.coaches())
    assert [len(w) for w in weekly_partition(MARCH, standard)] == [1, 7, 7, 7, 7, 2]
    assert "week_starts_on" not in original_form(standard.model_dump(mode="json")), "the standard changes no fingerprint"
    doc = document()
    doc["basics"] = {**(doc.get("basics") or {}), "week_starts_on": 6}
    cfg = build_clevermate_config(doc, academy.coaches())
    assert [len(w) for w in weekly_partition(MARCH, cfg)] == [7, 7, 7, 7, 3]
    assert original_form(cfg.model_dump(mode="json"))["week_starts_on"] == 6, "built months are shown as out of date"


def test_files_and_messages_show_the_name_of_a_level():
    doc = {"levels": [{"number": 3, "name": "Club"}, {"number": 4, "name": ""}], "basics": {"level_display": "name"}}
    try:
        level_names.set_from(doc)
        assert [level_names.shown(x) for x in ("Level 3", "Level 4", "Basic 1", None)] == ["Club", "Level 4", "Basic 1", None]
    finally:
        level_names.set_from({})
    assert level_names.shown("Level 3") == "Level 3"


def test_the_rule_book_names_the_academys_week():
    """The sentence of the weekly limit; the standard's is also in the golden snapshot."""
    from app.engine.reason_text import type_words
    from app.engine_v2.rules import BY_ID
    for first, words in ((0, "Monday to Sunday"), (6, "Sunday to Saturday")):
        doc = document()
        doc["basics"] = {**(doc.get("basics") or {}), "week_starts_on": first}
        said = type_words(BY_ID["COACH_WEEKLY_CAP"].sentence, build_clevermate_config(doc, academy.coaches()))
        assert said == f"A new class never takes a coach over their weekly limit, {words} (H9 upgrade 9)."

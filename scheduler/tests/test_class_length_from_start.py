"""
A class whose start alone is known lasts one class length of the academy (30 to 180 minutes), not always an hour
(docs/features/17_absolute_weekly_schedule.md, section 3; step L2c). Made-up names only.
"""
import sys
from datetime import timedelta

import pytest

import app.config as config_mod
from app.engine import coach_availability_service as cas
from app.engine.time_utils import parse_slot_range
from app.outputs.attention_issues import removed_coach_issues, schedule_rule_issues
from app.outputs.coach_ics import generate_coach_ics, parse_time_slot
from app.outputs.student_schedule import generate_student_ics

LENGTHS = [60, 90, 120]


@pytest.fixture(params=LENGTHS)
def minutes(request, monkeypatch):
    cfg = config_mod.active_config().model_copy(update={"class_duration_minutes": request.param})
    monkeypatch.setattr(config_mod, "CURRENT_CONFIG", cfg)
    if "app.main" in sys.modules:      # the running app keeps both copies the same (main.set_current_config)
        monkeypatch.setattr(sys.modules["app.main"], "CURRENT_CONFIG", cfg)
    return request.param


def test_a_start_alone_lasts_one_class(minutes):
    assert parse_slot_range("05:00 PM") == (1020, 1020 + minutes)
    assert cas.parse_time_window_to_minutes("05:00 PM") == (1020, 1020 + minutes)


def test_a_range_keeps_its_own_end(minutes):
    assert parse_slot_range("05:00 PM – 05:45 PM") == (1020, 1065)
    assert cas.parse_time_window_to_minutes("17:00-17:45") == (1020, 1065)


def test_windows_from_taught_starts(minutes):
    windows, caps = cas._derived_to_windows({"Monday": {"starts": ["05:00 PM"], "daily_cap": 2}})
    end = 1020 + minutes
    assert windows["Monday"] == [("17:00", f"{end // 60:02d}:{end % 60:02d}")] and caps["Monday"] == 2


def test_calendar_file(minutes):
    start, end = parse_time_slot("2027-01-05", "no time")
    assert end - start == timedelta(minutes=minutes)
    start, end = parse_time_slot("2027-01-05", "05:00 PM – 05:45 PM")
    assert end - start == timedelta(minutes=45)


def test_calendar_file_start_alone(minutes):
    """Owner, 2026-12-30: a class in the calendar file ends one class length after its start, a tournament after its own length."""
    start, end = parse_time_slot("2027-01-05", "05:00 PM")
    assert (start.hour, start.minute) == (17, 0) and end - start == timedelta(minutes=minutes)
    start, end = parse_time_slot("2027-01-03", "11:00 AM", {"duration_minutes": 150})
    assert end - start == timedelta(minutes=150)
    start, end = parse_time_slot("2027-01-03", "11:00 AM", {"label": "no length of its own"})
    assert end - start == timedelta(minutes=minutes)


def test_calendar_exports_write_the_length(minutes):
    row = {"class_id": "C1", "coach_name": "COACH A", "date": "2027-01-05", "time_slot": "05:00 PM", "student_level": "Level 1",
           "batch_type": "S", "student_ids": ["S1"], "student_names": ["Student One"]}
    cup = {**row, "class_id": "T1", "date": "2027-01-03", "time_slot": "11:00 AM", "tournament": {"duration_minutes": 150}}
    end = 1020 + minutes
    for text in (generate_coach_ics("COACH A", [row, cup]), generate_student_ics("S1", [row, cup])):
        assert f"DTEND:20270105T{end // 60:02d}{end % 60:02d}00" in text
        assert "DTEND:20270103T133000" in text


def _hint(cfg, other_start, tournament=None):
    level = next(iter(cfg.coach_priority))
    names = cfg.coach_priority[level][:2]
    gone, free = "COACH GONE", names[0]
    classes = [{"class_id": "C1", "coach_name": gone, "date": "2027-01-05", "time_slot": "05:00 PM", "student_level": level},
               {"class_id": "C2", "coach_name": free, "date": "2027-01-05", "time_slot": other_start, "student_level": level,
                **({"tournament": tournament} if tournament else {})}]
    coaches = [{"coach_name": free, "status": "ACTIVE", "is_active": True}]
    return removed_coach_issues("2027-01", classes, coaches, cfg, "2027-01-01")[0]["message"]


def test_replacement_is_not_offered_while_teaching(minutes):
    """The other coach starts 75 minutes later (free only when a class is an hour) or exactly one class later (always free)."""
    cfg = config_mod.active_config()
    assert ("free for 1 of 1" in _hint(cfg, "06:15 PM")) == (minutes <= 75)
    later = 1020 + minutes
    assert "free for 1 of 1" in _hint(cfg, f"{later // 60:02d}:{later % 60:02d}")


def test_a_tournament_has_its_own_length(minutes):
    cfg = config_mod.active_config()
    assert "free for 1 of 1" not in _hint(cfg, "02:30 PM", {"duration_minutes": 180})      # until 5:30 PM
    assert "free for 1 of 1" in _hint(cfg, "02:30 PM", {"duration_minutes": 150})          # until 5:00 PM


def _overlaps(cfg, starts, tournament=None):
    rows = [{"class_id": f"C{n}", "coach_name": "COACH A", "date": "2027-01-05", "time_slot": s, "student_ids": []} for n, s in enumerate(starts)]
    if tournament:
        rows[0]["tournament"] = tournament
    return [i for i in schedule_rule_issues("2027-01", rows, {}, cfg) if i["category"] == "COACH_OVERLAP"]


def _clock(m):
    return f"{m // 60 - 12:02d}:{m % 60:02d} PM"


def test_overlap_of_one_coach_uses_the_class_length(minutes):
    cfg = config_mod.active_config()
    assert not _overlaps(cfg, ["03:00 PM", _clock(900 + minutes)])
    assert len(_overlaps(cfg, ["03:00 PM", _clock(900 + minutes - 15)])) == 1


def test_a_long_tournament_overlaps_every_class_inside_it(minutes):
    cfg = config_mod.active_config()
    starts = ["02:00 PM", "02:15 PM", _clock(855 + minutes)]
    assert len(_overlaps(cfg, starts, {"duration_minutes": minutes + 60})) == 2


def _free_starts(monkeypatch, classes):
    from app.engine import effective_schedule_service as ess
    monkeypatch.setattr(ess, "get_effective_schedule", lambda month: {"scheduled_classes": classes})
    monkeypatch.setattr(cas, "get_unified_coaches_dict", lambda: {"COACH A": {
        "coach_name": "COACH A", "levels": [], "availability": {"Tuesday": [("16:00", "20:00")]}, "daily_limits": {"Tuesday": 4}}})
    monkeypatch.setattr(cas, "get_academy_operating_windows", lambda day: [(960, 1200)])
    slots = cas.calculate_coach_availability_records(month="2027-01", filter_date="2027-01-05")[0]["available_slots"]
    return [cas.parse_time_window_to_minutes(s)[0] for s in slots]


def test_free_hours_follow_each_other_by_one_class(minutes, monkeypatch):
    assert _free_starts(monkeypatch, []) == list(range(960, 1200 - minutes + 1, minutes))


def test_a_free_time_behind_a_class_is_found(minutes, monkeypatch):
    """A class from 4:30 PM: the search looks again every hour until it is over, not every class length."""
    taught = [{"class_id": "C1", "coach_name": "COACH A", "date": "2027-01-05", "time_slot": "04:30 PM"}]
    assert _free_starts(monkeypatch, taught) == {60: [1080, 1140], 90: [1080], 120: []}[minutes]

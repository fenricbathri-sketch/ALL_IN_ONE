"""
Named opening windows (build step 4b, docs/features/14_dynamic_academy_config.md §2.4): any number a weekday, with own start
times, batch types and levels, and a break between them. The golden snapshot shows that the standard's one window a day is the same.
"""
from collections import Counter

import pytest

from app.clevermate_config import build_clevermate_config
from app.engine.closures import weekly_day_off
from app.engine.rule_engine import check_operating_hours
from app.engine.time_utils import allowed_start_slots, check_student_start_slot, closing_minutes, ends_within_operating_hours, parse_time_to_minutes
from tests import made_up_academy as academy
from tests.test_clevermate_profile import DAYS, cm, coach  # noqa: F401
from tests.test_levels_and_types import build

MON, TUE, SUN = 0, 1, 6
PLAIN = {"kind": "standard", "class_minutes": None, "slot_step_minutes": None, "batch_types": [], "levels": [], "active": True}


def win(weekday, name, opens, closes, **more):
    return {"weekday": weekday, "name": name, "opens": opens, "closes": closes, **PLAIN, **more}


def config(*windows, coaches=None, **scheduling):
    doc = academy.document(**scheduling)
    doc["windows"] = list(windows)
    doc["tournaments"]["enabled"] = False
    return build_clevermate_config(doc, academy.coaches() if coaches is None else coaches)


def starts(cfg, day):
    return [(r.start, r.standard) for r in cfg.weekday_slot_table[day]]


def test_every_window_gives_its_own_start_times():
    cfg = config(win(MON, "Evening", "17:00", "19:00"), win(MON, "After school", "14:00", "15:30", slot_step_minutes=30),
                 win(MON, "Before school", "06:00", "07:00", kind="permission_only"), win(MON, "Summer", "10:00", "12:00", active=False),
                 win(TUE, "Only then", "17:00", "18:00"))
    assert starts(cfg, "Monday") == [("06:00 AM", False), ("02:00 PM", True), ("02:30 PM", True), ("05:00 PM", True), ("06:00 PM", True)]
    assert starts(cfg, "Tuesday") == [("05:00 PM", True)]
    assert [d for d in DAYS if weekly_day_off(d, cfg)] == DAYS[2:], "a weekday without a window in use is a day off"
    assert cfg.latest_class_end["Monday"] == "19:00"


def test_hours_and_morning_of_an_older_document_are_windows_too():
    doc = academy.document()
    doc["morning"].update(enabled=True, days=[0, 1], opens="06:00", closes="08:00")
    doc["windows"] = [win(d, "Evening", "17:00", "21:00") for d in range(6)] + [win(SUN, "Day", "09:00", "15:00")] \
        + [win(d, "Morning", "06:00", "08:00", kind="permission_only") for d in (0, 1)]
    new = build_clevermate_config(doc, academy.coaches())
    old = build_clevermate_config({k: v for k, v in doc.items() if k != "windows"}, academy.coaches())
    assert new.model_dump() == old.model_dump()
    assert new.open_ranges == {}, "one window (and a morning) has no break"


def test_a_class_ends_before_the_break_of_the_day():
    cfg = config(win(MON, "Morning", "09:00", "12:00"), win(MON, "Evening", "17:00", "19:00"), win(MON, "Late", "19:00", "21:00"), win(TUE, "Evening", "17:00", "21:00"))
    assert cfg.open_ranges == {"Monday": [["09:00", "12:00"], ["17:00", "21:00"]]}
    ok = {t: ends_within_operating_hours("Monday", t, cfg) for t in ("11:00 AM", "11:30 AM", "12:00 PM", "06:30 PM", "08:00 PM", "08:30 PM")}
    assert ok == {"11:00 AM": True, "11:30 AM": False, "12:00 PM": False, "06:30 PM": True, "08:00 PM": True, "08:30 PM": False}
    allowed, why = check_operating_hours("Monday", 11 * 60 + 30, cfg)
    assert not allowed and "must end by 12:00 PM" in why
    assert closing_minutes("Tuesday", 12 * 60, cfg) == 21 * 60, "a day with one window: its closing time, as always"


def test_a_window_for_some_batch_types_and_levels():
    cfg = config(win(MON, "Pods", "14:00", "16:00", batch_types=["POD"]), win(MON, "Juniors", "16:00", "17:00", levels=[1, 2]), win(MON, "Evening", "17:00", "18:00"))
    pupil = lambda level, code: academy.pupil(1, level, code, ["Monday"], availability={"Monday": ["13:00-21:00"]})
    assert allowed_start_slots(pupil(5, "POD"), "Monday", cfg) == ["02:00 PM", "03:00 PM", "05:00 PM"]
    assert allowed_start_slots(pupil(2, "M"), "Monday", cfg) == ["04:00 PM", "05:00 PM"]
    assert allowed_start_slots(pupil(5, "P"), "Monday", cfg) == ["05:00 PM"], "P is not POD"
    assert check_student_start_slot(pupil(5, "M"), "Monday", "02:00 PM", cfg)[1] == "Monday 02:00 PM is only for Pod classes"
    assert check_student_start_slot(pupil(5, "POD"), "Monday", "04:00 PM", cfg)[1] == "Monday 04:00 PM is only for Level 1, Level 2"


def test_a_permission_only_window_can_be_at_any_time():
    cfg = config(win(MON, "Evening", "17:00", "21:00"), win(MON, "Late", "21:00", "22:00", kind="permission_only"))
    late = academy.pupil(1, 3, "POD", ["Monday"], availability={"Monday": ["17:00-22:00"]})
    assert "09:00 PM" not in allowed_start_slots(late, "Monday", cfg)
    assert "09:00 PM" in allowed_start_slots({**late, "is_morning_available": True}, "Monday", cfg)
    assert "09:00 PM" in allowed_start_slots({**late, "standing_exceptions": ["Monday 09:00 PM"]}, "Monday", cfg)
    assert cfg.open_ranges == {}, "it follows the evening without a break"
    cfg = config(win(MON, "Evening", "17:00", "21:00"), win(MON, "Late", "21:30", "22:30", kind="permission_only"))
    assert cfg.open_ranges == {"Monday": [["17:00", "21:00"], ["21:30", "22:30"]]}
    assert [ends_within_operating_hours("Monday", t, cfg) for t in ("08:00 PM", "08:30 PM", "09:30 PM")] == [True, False, True]


@pytest.mark.parametrize("engine", ["v1", "v2"])
def test_a_month_is_built_inside_the_windows_and_their_limits(cm, engine):  # noqa: F811
    """Pods on Monday to Friday afternoons, everybody on the evenings of three days, half-hour starts on Saturday."""
    staff = [coach(f"TRAINER{n}", {f"Level {lv}": n for lv in (3, 4)}, general={d: ["09:00-21:00"] for d in DAYS[:6]}, caps=(6,) * 7, monthly_max=200) for n in (1, 2, 3)]
    windows = [win(d, "Afternoon", "14:00", "16:00", batch_types=["POD"]) for d in range(5)] \
        + [win(d, "Evening", "18:00", "20:00") for d in (0, 2, 4)] + [win(5, "Day", "10:00", "12:30", slot_step_minutes=30)]
    cfg = cm(config(*windows, coaches=staff))
    everywhere = {d: ["09:00-21:00"] for d in DAYS[:6]}
    people = [academy.pupil(n, 3 if n <= 4 else 4, "POD" if n <= 4 else "P", DAYS[:6], availability=everywhere) for n in range(1, 9)]
    res = build(cfg, people, engine, staff=staff)
    assert res.accountability_passed
    offered = {d: {r.start for r in cfg.weekday_slot_table[d]} for d in DAYS}
    seen = Counter()
    for c in res.scheduled_classes:
        start = c.time_slot.split("–")[0].split("-")[0].strip()
        assert start in offered[c.day], f"{c.day} {start}"
        afternoon = parse_time_to_minutes(start) < 16 * 60 and c.day != "Saturday"
        seen[(c.batch_type, afternoon)] += 1
        for sid in c.student_ids:
            seen[sid] += 1
    assert not seen[("P", True)], "the afternoon windows are only for pods"
    assert all(seen[p["student_id"]] == 12 for p in people), seen

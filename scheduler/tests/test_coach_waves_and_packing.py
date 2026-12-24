"""
Tests 1–12 for the 2026-12-20 scheduling fixes (web/.fixcheck/HANDOVER.md, Step 4):
  1. Utilisation: daily cap, weekly limit, holidays, coach leave, tournament Sundays, monthly max, no hours -> no %.
  2. Waves: thresholds below/at 5 classes, 80, 85, 90, 100 %, and per-level Last resort.
 2b-2c. First share (owner 2026-12-21): 20 % of class times or the monthly minimum; Engine v2's second answer without it in the
        start answer is kept only when it is better.
  3. New coach last in priority list gets classes when a new class is needed (v1 & v2).
  4. Coach covering all classes beats earlier partial coach (v1 & v2).
  5. When nobody can cover all: highest-share main coach + at most 2 cover coaches -> full quota (v1 & v2).
  6. No student stays short while a listed coach has a matching free hour (v1 & v2).
  7. Fullest class with free seat first; emptiest if balance_sizes; Individual never joins (v1 & v2).
  8. Merging half-empty classes at same weekday/start/level/type and all five merge guards.
  9. One coach order across Action Center suggestions, vacant batches, make-ups, rescheduling, substitutes and handover,
     plus the decided make-up order.
 10. COACH_NOT_SET_UP issue detection (levels/hours/both/ready/inactive/tournament-only).
 11. Build summary fields (classes_merged, coaches_not_set_up) present only when non-empty.
 12. rank_coaches_multi when a coach is busy on the first date (fix 1b).
 14-15. Same coach per batch type (owner 2026-12-20): with no limit the one cover coach fills every missing class, with a limit
        (3 here) it takes at most that many and a third coach is never used; a substitute for the main coach's leave does not count. (v2 results are read after the pack pass.)
"""
import copy
import json
from collections import Counter
from datetime import date

import pytest

from app.clevermate_config import build_clevermate_config
from app.engine.coach_load import (
    FULL, LAST_RESORT, START, UNDER_80, UNDER_85, UNDER_90, UNDER_100, CoachLoad
)
from app.engine.coach_ranking import RankRequest, RankingContext, CoachSpec, rank_coaches_multi
from app.engine.coach_selector import NewPlacementCoachRules
from app.engine.consolidate import merge_small_classes
from app.engine.dynamic_scheduler import PlacementState
from app.engine.scheduler import run_scheduler
from app.models.coach import CoachModel
from app.models.student import StudentModel
from app.outputs.attention_issues import coach_setup_issues
from tests import made_up_academy as academy
from tests.test_absolute_v3_rules import fresh_db, install_absolute, unscheduled  # noqa: F401
from tests.test_clevermate_profile import DAYS, cm, coach, student  # noqa: F401
from tests.test_h5_events import MONTH, _lock_month, h5, install, stu, weekly  # noqa: F401
from tests.test_j1_compensation import recommended, scan, times
from tests.test_levels_and_types import build

FEB = "2027-02"  # Feb 2027 starts on Monday -> exactly 4 Mon..Sun


def _staff_entry(key, levels, windows, caps=(4, 4, 4, 4, 4, 5, 2), monthly_max=100, monthly_min=0,
                 weekly_max=None, level_tiers=None, default_tier=None, status="ACTIVE", is_active=True):
    entry = coach(key, levels, general=windows, caps=caps, monthly_max=monthly_max)
    entry["monthly_capacity_min"] = monthly_min
    if weekly_max is not None:
        entry["max_per_week"] = weekly_max
    if level_tiers:
        entry["level_tiers"] = level_tiers
    if default_tier:
        entry["default_tier"] = default_tier
    entry["status"] = status
    entry["is_active"] = is_active
    return entry


def _pod_student(sid, level="Level 3", days=("Monday", "Wednesday"), required=8, preferred_coach=None):
    avail = {d: ["18:00-19:00"] for d in days}
    prefs = {f"{d[:3].lower()}_pref": ("Available" if d in days else "Not Available") for d in DAYS}
    return {
        "student_id": sid, "student_name": sid, "student_level": level, "batch_type": "POD", "batch": "POD",
        "required_classes": required, "status": "ACTIVE", "availability": avail, "is_morning_available": False,
        "preferred_coach": preferred_coach, "assigned_coach": preferred_coach, **prefs,
    }


def _classes_of(res, sid):
    return [c for c in res.scheduled_classes if not c.tournament and sid in c.student_ids]


# ─────────────────────────── 1. Utilisation rules ───────────────────────────

def test_1_utilisation_class_times_respect_all_limits_and_no_hours():
    # Base: 1h Mon..Sat + Sun 09:00-12:00 (3h), Feb 2027 has 4 weeks -> 24 weekday hours;
    # daily cap = 2 on Mon/Tue, hours = 3h on Mon (capped at 2) and 1h Tue-Sat; Sun excluded when regular_classes_on_sunday=False
    windows = {
        "Monday": ["17:00-20:00"],   # 3h raw -> capped by daily cap 2
        "Tuesday": ["18:00-19:00"],  # 1h
        "Wednesday": ["18:00-19:00"],
        "Thursday": ["18:00-19:00"],
        "Friday": ["18:00-19:00"],
        "Saturday": ["18:00-19:00"],
        "Sunday": ["09:00-12:00"],   # 3h; ignored while Sunday is for tournaments only
    }
    c_base = _staff_entry("CA", {"Level 3": 1}, windows, caps=(2, 2, 2, 2, 2, 2, 3), monthly_max=100)
    c_week = _staff_entry("CB", {"Level 3": 1}, windows, caps=(2, 2, 2, 2, 2, 2, 3), monthly_max=100, weekly_max=5)
    c_mmax = _staff_entry("CC", {"Level 3": 1}, windows, caps=(2, 2, 2, 2, 2, 2, 3), monthly_max=10)
    c_none = _staff_entry("NOHRS", {"Level 3": 1}, {}, caps=(0, 0, 0, 0, 0, 0, 0), monthly_max=50)
    staff = [c_base, c_week, c_mmax, c_none]

    doc = academy.document()
    doc["scheduling"]["regular_classes_on_sunday"] = False
    doc["closures"] = [
        {"date": "2027-02-01", "scope": "academy"},                       # Monday holiday: removes 2 slots for everyone
        {"date": "2027-02-09", "scope": "coaches", "coaches": ["CA"]},    # Tuesday coach leave for CA: removes 1 slot for CA
    ]
    cfg = build_clevermate_config(doc, staff)
    load = CoachLoad(cfg, FEB, staff)

    # Without holiday/leave: 4 * (2 + 1 + 1 + 1 + 1 + 1) = 28 slots (Sunday not counted)
    # Holidays/leave: CA loses Feb 1 (-2) and Feb 9 (-1) -> 25 slots
    assert load.slots("CA") == 25
    assert load.percent("CA", 10) == 40

    # CB has weekly_max=5: week 1 (Feb 1-7) loses Feb 1 (-2): 1+1+1+1+1=5 -> min(5,5)=5; weeks 2..4: 7 -> capped at 5 each => 20
    assert load.slots("CB") == 20

    # CC has monthly_max=10 -> capped at 10
    assert load.slots("CC") == 10

    # Tournament Sunday ON for regular classes adds Sunday 3h * 4 = 12 (25 + 12 = 37)
    doc_sun = copy.deepcopy(doc)
    doc_sun["scheduling"]["regular_classes_on_sunday"] = True
    cfg_sun = build_clevermate_config(doc_sun, staff)
    assert CoachLoad(cfg_sun, FEB, staff).slots("CA") == 37

    # No hours = no percentage (0 hours on record -> percent None; no Clevermate limits -> slots None)
    assert load.slots("NOHRS") == 0
    assert load.percent("NOHRS", 0) is None
    assert load.percent_text("NOHRS", 0) == ""
    assert load.slots("UNCONFIGURED") is None
    assert load.percent("UNCONFIGURED", 0) is None
    assert load.percent_text("UNCONFIGURED", 0) == ""


# ─────────────────────────── 2. Waves & per-level Last resort ───────────────────────────

def test_2_waves_boundaries_and_level_last_resort():
    # Mon-Fri 1h/day in Feb 2027 = 20 slots; daily cap=1
    windows = {d: ["18:00-19:00"] for d in DAYS[:5]}
    c1 = _staff_entry("CW", {"Level 3": 1, "Level 4": 1}, windows, caps=(1, 1, 1, 1, 1, 0, 0),
                      monthly_max=100, level_tiers={"Level 4": "LAST_RESORT"})
    cfg = build_clevermate_config(academy.document(), [c1])
    load = CoachLoad(cfg, FEB, [c1])
    assert load.slots("CW") == 20

    # Level 3 normal waves around 5 classes, 80% (16), 85% (17), 90% (18), 100% (20)
    assert load.wave("CW", 0, "Level 3") == START
    assert load.wave("CW", 4, "Level 3") == START
    assert load.wave("CW", 5, "Level 3") == UNDER_80
    assert load.wave("CW", 15, "Level 3") == UNDER_80
    assert load.wave("CW", 16, "Level 3") == UNDER_85
    assert load.wave("CW", 17, "Level 3") == UNDER_90
    assert load.wave("CW", 18, "Level 3") == UNDER_100
    assert load.wave("CW", 19, "Level 3") == UNDER_100
    assert load.wave("CW", 20, "Level 3") == FULL

    # Level 4 is LAST_RESORT at every class count without touching Level 3
    assert load.wave("CW", 0, "Level 4") == LAST_RESORT
    assert load.wave("CW", 19, "Level 4") == LAST_RESORT


def test_2b_first_share_is_20_percent_of_class_times_or_the_monthly_minimum():
    """Owner 2026-12-21 (live January 2027): with a first wave of 5 classes the coaches at the end of every list kept one student
    (7-8 of 100 class times) while the top had 46. Every coach now stays in the first wave until 20 % of their class times."""
    import math
    windows = {d: ["17:00-21:00"] for d in DAYS[:6]}            # 4 a day, Mon–Sat
    big = _staff_entry("BIG", {"Level 3": 1}, windows, monthly_max=100)
    keen = _staff_entry("KEEN", {"Level 3": 2}, windows, monthly_max=100, monthly_min=60)
    small = _staff_entry("SMALL", {"Level 3": 3}, {"Monday": ["18:00-19:00"]}, monthly_max=100)
    cfg = build_clevermate_config(academy.document(), [big, keen, small])
    load = CoachLoad(cfg, FEB, [big, keen, small])
    slots = load.slots("BIG")
    share = math.ceil(slots * 20 / 100)
    assert slots >= 50 and share > 5
    assert load.first_classes("BIG") == share                    # 20 % of their class times
    assert load.wave("BIG", share - 1, "Level 3") == START and load.wave("BIG", share, "Level 3") == UNDER_80
    assert load.first_classes("KEEN") == 60                      # the monthly minimum, when it is more than the share
    assert load.wave("KEEN", 59, "Level 3") == START and load.wave("KEEN", 60, "Level 3") != START
    assert load.slots("SMALL") == 4 and load.first_classes("SMALL") == 4   # never more than the class times
    assert load.minimum("BIG") == share                          # the merge pass never takes a coach under their share
    assert load.first_classes("BIG", share=False) == 5           # the old first wave: Engine v2's second start answer
    assert CoachLoad(cfg, FEB, [big, keen, small], share_percent=0).first_classes("BIG") == 5   # engine v1


def test_2c_the_answer_that_starts_without_the_share_is_kept_only_when_it_is_better(monkeypatch):
    """Owner 2026-12-21: in a busy made-up month the share in the solver's start answer drew students to coaches with fewer free
    hours and the make-ups found fewer classes (833 instead of 863 of 930). When an answer leaves a student below what they could
    get, a second one starts without the share; it is kept only when it is better by the solver's own measure, a tie keeps the
    share, and nothing runs twice when nobody is short or the caller turned second answers off (event repairs)."""
    from app.engine_v2.solver import place
    calls = []

    def fake(scores, short=True):
        def once(*a, start_share=True, **k):
            calls.append(start_share)
            return None, {}, {"scores": {"final": scores[start_share]}, "share_differs": True, "short_of_possible": short}
        return once

    for scores, with_share in (({True: (10, 5), False: (12, 6)}, False),     # better without: kept
                               ({True: (10, 5), False: (10, 5)}, True),      # a tie keeps the share
                               ({True: (12, 6), False: (10, 5)}, True)):     # worse without: the share stays
        calls.clear()
        monkeypatch.setattr(place, "_solve_once", fake(scores))
        info = place.solve_new_students([], [], [], None)[2]
        assert calls == [True, False]
        assert info["scores"]["final"] == scores[with_share]
        assert info["first_share"]["start"] == ("with the share" if with_share else "without the share")
    for short, kwargs in ((False, {}), (True, {"second_answer": False})):
        calls.clear()
        monkeypatch.setattr(place, "_solve_once", fake({True: (10, 5), False: (99, 9)}, short))
        info = place.solve_new_students([], [], [], None, **kwargs)[2]
        assert calls == [True] and "first_share" not in info


# ─────────────────────────── 3–7. Placement rules (v1 & v2) ───────────────────────────

@pytest.mark.parametrize("engine", ["v1", "v2"])
def test_3_new_coach_last_in_list_gets_classes(cm, fresh_db, engine):  # noqa: F811
    # VET is rank 1 with 8 existing classes (>=5 -> UNDER_80 wave); NEWC is rank 2 (last) with 0 classes (START wave)
    windows = {d: ["18:00-19:00"] for d in DAYS[:6]}
    staff = [
        _staff_entry("VET", {"Level 3": 1}, windows, monthly_max=100),
        _staff_entry("NEWC", {"Level 3": 2}, windows, monthly_max=100),
    ]
    cfg = cm(build_clevermate_config(academy.document(), staff))
    # Give VET an existing SOLO class on Mon & Wed in 2027-01 (locked) so it repeats in 2027-02 and puts VET in UNDER_80
    existing = _pod_student("S_VET", days=("Monday", "Wednesday"), required=8)
    existing["batch_type"] = existing["batch"] = "SOLO"
    jan_classes = (
        weekly("Monday", "06:00 PM", "VET", [existing], month=(2027, 1))
        + weekly("Wednesday", "06:00 PM", "VET", [existing], month=(2027, 1))
    )
    install_absolute([existing], jan_classes, month="2027-01")
    _lock_month("2027-01")
    new_stu = _pod_student("S_NEW", days=("Tuesday", "Thursday"), required=8)
    res = build(cfg, [existing, new_stu], engine, month=(2027, 2), staff=staff)
    assert res.accountability_passed
    got = _classes_of(res, "S_NEW")
    assert len(got) == 8
    assert all(c.coach_name.upper() == "NEWC" for c in got), [c.coach_name for c in got]


@pytest.mark.parametrize("engine", ["v1", "v2"])
def test_4_coach_covering_all_wins_over_earlier_partial_coach(cm, engine):  # noqa: F811
    # FIRST is rank 1 but only available Mon & Wed (8 dates in Feb 2027).
    # FULLC is rank 2 and available Mon, Wed, Fri (12 dates -> covers all 10 classes).
    staff = [
        _staff_entry("FIRST", {"Level 3": 1}, {"Monday": ["18:00-19:00"], "Wednesday": ["18:00-19:00"]}),
        _staff_entry("FULLC", {"Level 3": 2}, {"Monday": ["18:00-19:00"], "Wednesday": ["18:00-19:00"], "Friday": ["18:00-19:00"]}),
    ]
    cfg = cm(build_clevermate_config(academy.document(), staff))
    s1 = _pod_student("S_TEN", days=("Monday", "Wednesday", "Friday"), required=10)
    res = build(cfg, [s1], engine, staff=staff)
    assert res.accountability_passed
    got = _classes_of(res, "S_TEN")
    assert len(got) == 10
    assert {c.coach_name.upper() for c in got} == {"FULLC"}


@pytest.mark.parametrize("engine", ["v1", "v2"])
def test_5_partial_main_plus_cover_coaches_reach_full_quota(cm, engine):  # noqa: F811
    # MAIN takes Mon & Wed (8 of 10). COVER1 free Fri Feb 5 & Feb 19; COVER2 free Fri Feb 12; COVER3 free Fri Feb 26.
    # MAIN covers the most (8), leaving 2 classes covered by at most 2 other coaches -> total 10.
    mon_wed = {"Monday": ["18:00-19:00"], "Wednesday": ["18:00-19:00"]}
    fri_only = {"Friday": ["18:00-19:00"]}
    staff = [
        _staff_entry("MAIN", {"Level 3": 1}, mon_wed),
        _staff_entry("COVER1", {"Level 3": 2}, fri_only),
        _staff_entry("COVER2", {"Level 3": 3}, fri_only),
        _staff_entry("COVER3", {"Level 3": 4}, fri_only),
    ]
    doc = academy.document()
    doc["closures"] = [
        {"date": "2027-02-12", "scope": "coaches", "coaches": ["COVER1"]},
        {"date": "2027-02-26", "scope": "coaches", "coaches": ["COVER1"]},
        {"date": "2027-02-05", "scope": "coaches", "coaches": ["COVER2"]},
        {"date": "2027-02-19", "scope": "coaches", "coaches": ["COVER2"]},
        {"date": "2027-02-26", "scope": "coaches", "coaches": ["COVER2"]},
        {"date": "2027-02-05", "scope": "coaches", "coaches": ["COVER3"]},
        {"date": "2027-02-12", "scope": "coaches", "coaches": ["COVER3"]},
        {"date": "2027-02-19", "scope": "coaches", "coaches": ["COVER3"]},
    ]
    cfg = cm(build_clevermate_config(doc, staff))
    s1 = _pod_student("S_PART", days=("Monday", "Wednesday", "Friday"), required=10)
    res = build(cfg, [s1], engine, staff=staff)
    assert res.accountability_passed
    got = _classes_of(res, "S_PART")
    assert len(got) == 10
    counts = Counter(c.coach_name.upper() for c in got)
    assert counts["MAIN"] == 8
    others = {k: v for k, v in counts.items() if k != "MAIN"}
    assert sum(others.values()) == 2 and len(others) == 1           # ONE cover coach, never a third (owner 2026-12-20)


@pytest.mark.parametrize("engine", ["v1", "v2"])
def test_6_no_student_short_while_listed_coach_has_matching_free_hour(cm, fresh_db, engine):  # noqa: F811
    # TRAINER1 has monthly_max=4 already reached on Mondays, plus free Tuesdays 18:00-19:00.
    # S_NEED on Tuesdays must still get all 4 classes (monthly max is soft target, never hides free hours).
    staff = [_staff_entry("TRAINER1", {"Level 3": 1}, {"Monday": ["18:00-19:00"], "Tuesday": ["18:00-19:00"]}, monthly_max=4)]
    cfg = cm(build_clevermate_config(academy.document(), staff))
    old = _pod_student("S_OLD", days=("Monday",), required=4)
    old["batch_type"] = old["batch"] = "SOLO"
    jan_classes = weekly("Monday", "06:00 PM", "TRAINER1", [old], month=(2027, 1))
    install_absolute([old], jan_classes, month="2027-01")
    _lock_month("2027-01")
    need = _pod_student("S_NEED", days=("Tuesday",), required=4)
    res = build(cfg, [old, need], engine, month=(2027, 2), staff=staff)
    assert res.accountability_passed
    got = _classes_of(res, "S_NEED")
    assert len(got) == 4 and all(c.coach_name.upper() == "TRAINER1" for c in got)


@pytest.mark.parametrize("engine", ["v1", "v2"])
def test_7_packing_fullest_first_balance_sizes_and_individual_isolated(cm, fresh_db, engine):  # noqa: F811
    # v1 evaluates seat_order between a coach's own classes at different times; v2's cross-slot flexible_order
    # outweighs balance_sizes (2 vs 6 pts vs 40 pts), while comparing classes at the same time (06:00 PM) isolates seat order cleanly.
    windows = {"Tuesday": ["17:00-19:00"]}
    if engine == "v1":
        staff = [_staff_entry("C1", {"Level 3": 1}, windows)]
        existing_students = [_pod_student(f"E{i}", days=("Tuesday",), required=4) for i in range(4)]
        for es in existing_students:
            es["availability"] = {"Tuesday": ["17:00-19:00"]}
        jan_baseline = (
            weekly("Tuesday", "06:00 PM", "C1", existing_students[:3], month=(2027, 1))
            + weekly("Tuesday", "05:00 PM", "C1", [existing_students[3]], month=(2027, 1))
        )
        pick_key = lambda c: c.time_slot
        full_val, empty_val = "06:00 PM", "05:00 PM"
    else:
        staff = [_staff_entry("C_FULL", {"Level 3": 1}, windows), _staff_entry("C_EMPTY", {"Level 3": 2}, windows)]
        existing_students = [_pod_student(f"E{i}", days=("Tuesday",), required=4) for i in range(4)]
        jan_baseline = (
            weekly("Tuesday", "06:00 PM", "C_FULL", existing_students[:3], month=(2027, 1))
            + weekly("Tuesday", "06:00 PM", "C_EMPTY", [existing_students[3]], month=(2027, 1))
        )
        pick_key = lambda c: c.coach_name.upper()
        full_val, empty_val = "C_FULL", "C_EMPTY"

    install_absolute(existing_students, jan_baseline, month="2027-01")
    _lock_month("2027-01")

    # 7a: Normal POD packs into fullest class (3 students -> 4)
    new_pod = _pod_student("N_POD", days=("Tuesday",), required=4)
    new_pod["availability"] = {"Tuesday": ["17:00-19:00"]}
    cfg_pack = cm(build_clevermate_config(academy.document(), staff))
    res_pack = build(cfg_pack, existing_students + [new_pod], engine, month=(2027, 2), staff=staff)
    assert {pick_key(c) for c in _classes_of(res_pack, "N_POD")} == {full_val}

    # 7b: With fill_order='balance_sizes', POD joins emptiest class (1 student -> 2)
    cfg_bal = cm(build_clevermate_config(academy.document(types={"POD": {"fill_order": "balance_sizes"}}), staff))
    res_bal = build(cfg_bal, existing_students + [new_pod], engine, month=(2027, 2), staff=staff)
    assert {pick_key(c) for c in _classes_of(res_bal, "N_POD")} == {empty_val}

    # 7c: SOLO (one-on-one) never joins any existing class
    staff_solo = [_staff_entry(staff[0]["coach_name"], {"Level 3": 1}, windows)]
    solo_stu = _pod_student("N_SOLO", days=("Tuesday",), required=4)
    solo_stu["availability"] = {"Tuesday": ["17:00-19:00"]}
    solo_stu["batch_type"] = solo_stu["batch"] = "SOLO"
    cfg_solo = cm(build_clevermate_config(academy.document(), staff_solo))
    res_solo = build(cfg_solo, existing_students[:3] + [solo_stu], engine, month=(2027, 2), staff=staff_solo)
    solo_cls = _classes_of(res_solo, "N_SOLO")
    assert len(solo_cls) == 4 and all(len(c.student_ids) == 1 for c in solo_cls)


# ─────────────────────────── 8. Merging half-empty classes ───────────────────────────

def _make_state_with_two_classes(cfg, staff, btype="POD", min_coach2=0, locked_style=False, wished=None):
    from dataclasses import dataclass, field

    if locked_style:
        cfg.timetable.style = "follow"
    staff_copy = copy.deepcopy(staff)
    staff_copy[1]["monthly_capacity_min"] = min_coach2
    cfg2 = build_clevermate_config(academy.document(), staff_copy)
    if locked_style:
        cfg2.timetable.style = "follow"

    @dataclass
    class _Cls:
        class_id: str
        date: str
        day: str
        start_min: int
        time_slot: str
        coach_key: str
        members: list
        student_levels: dict
        batch_types: dict
        tournament: bool = False
        origin: str = "planned"
        warnings: list = field(default_factory=list)

        @property
        def size(self):
            return len(self.members)

        def member_ids(self):
            return list(self.members)

        def distinct_batch_types(self):
            return sorted(set(self.batch_types.values()))

        def distinct_levels(self):
            return sorted(set(self.student_levels.values()))

    class _FakeState:
        def __init__(self, classes):
            self.classes = list(classes)
            self.by_date = {}
            self.coach_counted = Counter()
            for c in self.classes:
                self.by_date.setdefault(c.date, []).append(c)
                self.coach_counted[(c.coach_key, FEB)] += 1
            self.parallel = False

        def home_coach(self, sid):
            return "C1" if sid in ("A1", "A2") else "C2"

        def move_member(self, old, new, sid):
            old.members.remove(sid)
            new.members.append(sid)
            new.student_levels[sid] = old.student_levels[sid]
            new.batch_types[sid] = old.batch_types[sid]
            old.student_levels.pop(sid, None)
            old.batch_types.pop(sid, None)

        def remove_class(self, cls):
            self.classes.remove(cls)
            self.by_date[cls.date].remove(cls)
            self.coach_counted[(cls.coach_key, FEB)] -= 1

    tuesdays = ["2027-02-02", "2027-02-09", "2027-02-16", "2027-02-23"]
    mondays = ["2027-02-01", "2027-02-08", "2027-02-15", "2027-02-22", "2027-02-03"]
    classes = []
    for i, d in enumerate(tuesdays):
        classes.append(_Cls(f"K1-{i}", d, "Tuesday", 18 * 60, "06:00 PM", "C1", ["A1", "A2"],
                            {"A1": "Level 3", "A2": "Level 3"}, {"A1": btype, "A2": btype}))
        classes.append(_Cls(f"K2-{i}", d, "Tuesday", 18 * 60, "06:00 PM", "C2", ["B1"],
                            {"B1": "Level 3"}, {"B1": btype}))
    # 5 other SOLO classes for C2 so closing 4 Tuesday classes still keeps C2 at 5 (default minimum)
    for i, d in enumerate(mondays):
        wd = "Wednesday" if i == 4 else "Monday"
        classes.append(_Cls(f"KM-{i}", d, wd, 19 * 60, "07:00 PM", "C2", [f"X{i}"],
                            {f"X{i}": "Level 3"}, {f"X{i}": "SOLO"}))
    state = _FakeState(classes)
    rules = NewPlacementCoachRules([CoachModel(**c) for c in staff_copy], cfg2)
    merges = merge_small_classes(state, rules, cfg2, FEB, wishes=wished)
    return merges, state


def test_8_merge_small_classes_and_guards():
    windows = {d: ["18:00-20:00"] for d in DAYS[:6]}
    # C2's monthly maximum of 25 keeps their first share at 5 (20 % of 25), the minimum these cases were written for
    staff = [
        _staff_entry("C1", {"Level 3": 1}, windows, monthly_min=0),
        _staff_entry("C2", {"Level 3": 2}, windows, monthly_min=0, monthly_max=25),
    ]
    cfg = build_clevermate_config(academy.document(), staff)

    # Guard 0 (owner 2026-12-21): with 48 class times C2's first share is 10, so closing 4 of their 9 classes is refused
    roomy = [staff[0], _staff_entry("C2", {"Level 3": 2}, windows, monthly_min=0)]
    merges_share, _ = _make_state_with_two_classes(build_clevermate_config(academy.document(), roomy), roomy, btype="POD")
    assert merges_share == []

    # Positive: two half-empty POD classes merge cleanly, times stay, C2's 4 Tuesday classes close
    merges, state = _make_state_with_two_classes(cfg, staff, btype="POD")
    assert len(merges) == 1
    assert merges[0]["from_coach"] == "C2" and merges[0]["to_coach"] == "C1" and merges[0]["classes_closed"] == 4
    tue_classes = [c for c in state.classes if c.day == "Tuesday"]
    assert len(tue_classes) == 4 and all(sorted(c.members) == ["A1", "A2", "B1"] and c.time_slot == "06:00 PM" for c in tue_classes)

    # Guard 1: coach would drop under their minimum (5 < monthly_min 6) -> nothing merged
    merges_min, state_min = _make_state_with_two_classes(cfg, staff, btype="POD", min_coach2=6)
    assert merges_min == [] and len(state_min.classes) == 13

    # Guard 2: student asked for that coach -> nothing merged
    merges_wish, _ = _make_state_with_two_classes(cfg, staff, btype="POD", wished={"B1": "C2"})
    assert merges_wish == []

    # Guard 3: locked timetable -> nothing merged
    merges_lock, _ = _make_state_with_two_classes(cfg, staff, btype="POD", locked_style=True)
    assert merges_lock == []

    # Guard 4: one-on-one (SOLO) classes -> nothing merged
    merges_solo, _ = _make_state_with_two_classes(cfg, staff, btype="SOLO")
    assert merges_solo == []


# ─────────────────────────── 9. One order everywhere + Make-ups order ───────────────────────────

def test_9_one_coach_order_everywhere_and_makeup_order(h5, monkeypatch):  # noqa: F811
    from app.engine_v2 import events as ev_mod, handover as ho_mod, reschedule as re_mod, vacancies as va_mod
    from app.engine import compensation as comp_mod, coach_load
    # This test is about ONE order in every feature, written for a first wave of 5 classes; the 20 % share has test_2b
    monkeypatch.setattr(coach_load, "FIRST_SHARE_PERCENT", 0)

    # COACH ALPHA is busy on Thursday 06:00 PM (teaching Individual student x_at, so nobody can join),
    # leaving COACH BETA (rank 2, 6 classes -> UNDER_80 wave) and COACH GAMMA (rank 3, 2 classes -> START wave) free
    # on Thursday 06:00 PM. Wave START makes COACH GAMMA #1 everywhere.
    x_a1, x_a2, x_at = stu("XA1", days=["Monday"]), stu("XA2", days=["Wednesday", "Thursday"]), stu("XAT", btype="I", days=["Thursday"])
    x_b1, x_b2 = stu("XB1", days=["Monday"]), stu("XB2", days=["Wednesday"])
    x_g1 = stu("XG1", days=["Friday"])
    x_d1 = stu("XD1", level="Level 5", days=["Tuesday"])
    req_s = stu("REQ", days=["Thursday"], window="18:00-19:00")
    missed = weekly("Monday", "06:00 PM", "COACH ALPHA", [x_a1]) + weekly("Wednesday", "06:00 PM", "COACH ALPHA", [x_a2])[:2]
    alpha_thu = weekly("Thursday", "06:00 PM", "COACH ALPHA", [x_at])  # all 4 Thursdays -> ALPHA busy on every Thursday 06:00 PM
    beta_cls = weekly("Monday", "06:00 PM", "COACH BETA", [x_b1]) + weekly("Wednesday", "06:00 PM", "COACH BETA", [x_b2])[:2]
    gamma_cls = weekly("Friday", "06:00 PM", "COACH GAMMA", [x_g1])[:2]
    install([x_a1, x_a2, x_at, x_b1, x_b2, x_g1, x_d1, req_s],
            missed + alpha_thu + beta_cls + gamma_cls + weekly("Tuesday", "06:00 PM", "COACH DELTA", [x_d1]))

    # Add a Thursday 06:00 PM Level 3 class taught by COACH DELTA? Wait: keep Level 3 class by COACH DELTA? No, need a Level 3 class for reschedule/sub/handover:
    # Install a departed/temp coach or use one existing Level 3 class to move/sub/handover — put x_req in a Monday class on 2030-03-04 by COACH BETA,
    # Wait: keep COACH GAMMA free on Thursday 2030-03-07 06:00 PM while ALPHA, BETA, GAMMA are all free on Thursday 2030-03-07 06:00 PM!
    today = date(2030, 3, 1)
    thursday = "2030-03-07"

    # 9a. Action Center suggestions for REQ on Thursday -> COACH GAMMA first (START wave beats UNDER_80 ALPHA/BETA)
    sugg = h5.get(f"/api/engine/suggestions?student_id=REQ&month={MONTH}&needed_classes=1").json()
    thu_opts = [s for s in sugg["suggestions"] if s["day"] == "Thursday" and s["start_time"] == "06:00 PM"]
    assert thu_opts and thu_opts[0]["coach_id"] == "COACH GAMMA", thu_opts[:3]

    # 9b. Make-ups for REQ on Thursday -> COACH GAMMA first when all are new classes
    comp = comp_mod.single_class_options("REQ", {"date": "2030-03-04", "time_slot": "06:00 PM", "coach": ""}, [MONTH])
    thu_comp = [o for o in comp["options"] if o["date"] == thursday and o["start_time"] == "06:00 PM"]
    assert thu_comp and thu_comp[0]["coach"] == "COACH GAMMA", thu_comp[:3]

    # 9c. Holidays / Rescheduling: take a Wednesday class of ALPHA ([x_a2]) and look for coaches on Thursday 2030-03-07 -> COACH GAMMA first non-current
    eff_cls = h5.get(f"/api/effective-schedule/{MONTH}").json()["scheduled_classes"]
    alpha_wed = next(c for c in eff_cls if c["coach_name"] == "COACH ALPHA" and c["date"] == "2030-03-06")
    resched = re_mod.options(MONTH, alpha_wed["class_id"], thursday, today=today)
    six_pm = next(s for s in resched["starts"] if s["time_slot"] == "06:00 PM")
    qualified_non_curr = [c["coach"] for c in six_pm["coaches"] if c["qualified"] and not c["current"] and c["free"]]
    assert qualified_non_curr[0] == "COACH GAMMA", qualified_non_curr

    # 9d. Substitutes (events.substitutes): cover for a class on Thursday 2030-03-07 at 06:00 PM -> COACH GAMMA first
    from app.engine_v2.events import _rule_ctx, build_context
    ctx = build_context(MONTH, today=today)
    fake_cls = {"class_id": "FAKE-SUB", "date": thursday, "time_slot": "06:00 PM", "coach_name": "COACH DELTA",
                "student_level": "Level 3", "batch_type": "G", "student_ids": ["REQ"]}
    subs = ev_mod.substitutes(ctx, _rule_ctx(ctx, ctx.classes), fake_cls, away="COACH DELTA")
    assert subs and subs[0]["coach"] == "COACH GAMMA", subs[:3]

    # 9e. Handover: pick class on Wednesday -> hand over away from COACH BETA's class when knows_students=0 for all -> wait:
    # For XA1 vs ALPHA/BETA/GAMMA on a class whose student REQ hasn't seen ALPHA/BETA/GAMMA, add class by COACH DELTA? Wait: handover checks active classes in board.
    # For x_g1? Wait: if class has REQ (taught on Mon by DELTA? DELTA isn't Level 3). Use a class with a new student 'REQ' taught by COACH BETA, or test handover on
    # a class with zero known students by another coach — install a class with 'REQ' by COACH DELTA is invalid level, so test handover with ALPHA vs GAMMA where
    # class is owned by BETA (students XA2 -> knows ALPHA=0, GAMMA=0! Because XA2 only had ALPHA, and class is owned by BETA? Even cleaner: swap coach of a new class in board, or
    # check BETA's Wednesday class when XB2 only saw BETA -> ALPHA has >=5 classes (UNDER_80), GAMMA has 2 classes (START) -> neither knows XB2 -> GAMMA wins!).
    beta_wed = next(c for c in eff_cls if c["coach_name"] == "COACH BETA" and c["date"] == "2030-03-06")
    ho = ho_mod.suggest([{"month": MONTH, "class_id": beta_wed["class_id"], "date": beta_wed["date"]}], today=today)
    assert ho["classes"][0]["candidates"][0]["coach"] == "COACH GAMMA", ho["classes"][0]["candidates"]

    # 9f. Vacant batches: fullest batch first
    vb = va_mod.vacant_board(MONTH, today=today)
    assert vb["batches"], "vacant batches must appear"
    assert [b["students"] for b in vb["batches"]] == sorted([b["students"] for b in vb["batches"]], reverse=True)

    # 9g. Decided make-up order: own coach with free seat -> own coach with new class -> another coach with free seat -> another coach with new class
    # Student S_MU attends Tuesday 06:00 PM with COACH ALPHA; free seat with COACH ALPHA on Monday 06:00 PM (x_a1);
    # free seat with COACH BETA on Monday 06:00 PM (x_b1); COACH ALPHA free for new class on Thursday 06:00 PM.
    install([x_a1, x_b1, req_s], weekly("Monday", "06:00 PM", "COACH ALPHA", [x_a1])[:1]
            + weekly("Monday", "06:00 PM", "COACH BETA", [x_b1])[:1]
            + weekly("Tuesday", "06:00 PM", "COACH ALPHA", [req_s]))
    # Query scan on Monday + Thursday for REQ (Mon has ALPHA seat + BETA seat, Thu has ALPHA new + BETA/GAMMA new):
    r_mu = scan(h5, "REQ", count=4, windows=times("Monday", "Thursday"))
    rec_mu = recommended(r_mu)
    # 1st rank priority inside Monday/Thursday: own coach free seat (Mon 2030-03-04 ALPHA), then own coach new classes (Mon others & Thu) BEFORE BETA free seat!
    first_own_seat = next(i for i, s in enumerate(rec_mu) if s["coach"] == "COACH ALPHA" and s["origin"] == "existing_vacant")
    first_own_new = next(i for i, s in enumerate(rec_mu) if s["coach"] == "COACH ALPHA" and s["origin"] == "new_slot")
    assert first_own_seat < first_own_new, rec_mu


# ─────────────────────────── 10. COACH_NOT_SET_UP issues ───────────────────────────

def test_10_coach_not_set_up_issues(cm):  # noqa: F811
    full_hours = {"Monday": ["18:00-19:00"]}
    coaches = [
        {"coach_name": "NO_BOTH", "levels_handled": [], "qualified_levels_priority": {}, "availability": {},
         "is_active": True, "status": "ACTIVE", "clevermate_profile_id": "id-nb"},
        {"coach_name": "NO_LVL", "levels_handled": [], "qualified_levels_priority": {}, "availability": full_hours,
         "mon_max": 4, "is_active": True, "status": "ACTIVE", "clevermate_profile_id": "id-nl"},
        {"coach_name": "NO_HRS", "levels_handled": ["Level 3"], "qualified_levels_priority": {"Level 3": 1}, "availability": {},
         "is_active": True, "status": "ACTIVE", "clevermate_profile_id": "id-nh"},
        {"coach_name": "READY", "levels_handled": ["Level 3"], "qualified_levels_priority": {"Level 3": 2}, "availability": full_hours,
         "mon_max": 4, "is_active": True, "status": "ACTIVE", "clevermate_profile_id": "id-rd"},
        {"coach_name": "SLEEPING", "levels_handled": [], "qualified_levels_priority": {}, "availability": {},
         "is_active": False, "status": "INACTIVE", "clevermate_profile_id": "id-sl"},
        {"coach_name": "TONLY", "levels_handled": [], "qualified_levels_priority": {}, "availability": {},
         "is_active": True, "status": "ACTIVE", "clevermate_profile_id": "id-to"},
    ]
    doc = academy.document()
    doc["tournament_only_keys"] = ["TONLY"]
    cfg = cm(build_clevermate_config(doc, coaches))
    issues = coach_setup_issues(coaches, cfg)
    by_coach = {i["coach"]: i for i in issues}
    assert set(by_coach) == {"NO_BOTH", "NO_LVL", "NO_HRS"}
    assert all(i["category"] == "COACH_NOT_SET_UP" for i in issues)
    assert "no levels" in by_coach["NO_BOTH"]["message"] and "no working hours" in by_coach["NO_BOTH"]["message"]
    assert "no levels" in by_coach["NO_LVL"]["message"] and "working hours" not in by_coach["NO_LVL"]["message"]
    assert "no working hours" in by_coach["NO_HRS"]["message"] and "levels" not in by_coach["NO_HRS"]["message"]


# ─────────────────────────── 11. Build summary optional fields ───────────────────────────

def test_11_build_summary_only_includes_merged_or_unsetup_when_present(monkeypatch):
    import app.main as m
    ready = [{"coach_name": "READY", "levels_handled": ["Level 3"], "qualified_levels_priority": {"Level 3": 1},
              "availability": {"Monday": ["18:00-19:00"]}, "mon_max": 4, "is_active": True, "status": "ACTIVE",
              "clevermate_profile_id": "id-ready"}]
    monkeypatch.setattr(m, "CURRENT_CONFIG", build_clevermate_config(academy.document(), ready))
    monkeypatch.setitem(m.ACTIVE_DATA, "coaches", ready)
    empty_s = m.build_summary({"status": "success", "month": FEB, "classes_generated": 5, "merged_classes": []})
    assert "classes_merged" not in empty_s and "coaches_not_set_up" not in empty_s

    unsetup = [{"coach_name": "NEWCOACH", "levels_handled": [], "qualified_levels_priority": {}, "availability": {},
                "is_active": True, "status": "ACTIVE", "clevermate_profile_id": "id-new"}]
    monkeypatch.setattr(m, "CURRENT_CONFIG", build_clevermate_config(academy.document(), unsetup))
    monkeypatch.setitem(m.ACTIVE_DATA, "coaches", unsetup)
    full_s = m.build_summary({
        "status": "success", "month": FEB, "classes_generated": 5,
        "merged_classes": [{"classes_closed": 4}],
    })
    assert full_s["classes_merged"] == 4
    assert full_s["coaches_not_set_up"] == ["NEWCOACH"]


# ─────────────────────────── 12. rank_coaches_multi fix 1b ───────────────────────────

def test_12_rank_coaches_multi_with_coach_unavailable_on_first_date():
    # ALPHA is busy on MON at 17:00, free on TUE at 17:00. BRAVO is free on both.
    # Previously worst = (2,) * 8 failed / mismatched the 9-tuple key.
    mon = date(2030, 3, 4)
    tue = date(2030, 3, 5)
    ev = {"Monday": ((16 * 60, 21 * 60, 4),), "Tuesday": ((16 * 60, 21 * 60, 4),)}
    coaches = [CoachSpec(coach_id="ALPHA", weekly_hours=ev), CoachSpec(coach_id="BRAVO", weekly_hours=ev)]
    ctx = RankingContext(coaches, {"Level 1": ["ALPHA", "BRAVO"]}, {"Level 1": 1}, [
        {"coach_name": "ALPHA", "date": mon.isoformat(), "time_slot": "05:00 PM", "class_id": "A-MON", "student_ids": ["S1"]}
    ])
    reqs = [RankRequest(levels=("Level 1",), date=mon, start_min=17 * 60),
            RankRequest(levels=("Level 1",), date=tue, start_min=17 * 60)]
    res = rank_coaches_multi(reqs, ctx)
    assert [r.coach_id for r in res.ranked] == ["BRAVO", "ALPHA"]
    assert res.chosen == "BRAVO"
    assert len(res.ranked[0].sort_key[2]) == len(res.ranked[1].sort_key[2]) == 9


# ─────────────────────────── 13. Pack pass (owner 2026-12-20) ───────────────────────────

@pytest.mark.parametrize("alpha_min, moves", [(0, True), (10, False)])
def test_13_pack_new_student_alone_moves_to_free_seat_coach_left_keeps_minimum(cm, fresh_db, monkeypatch, alpha_min, moves):  # noqa: F811
    # The routine solver groups small cases by itself, so the test forces what busy months produce: N_NEW gets a weekly class of
    # their own with ALPHA (Tuesdays) while BETA's kept Tuesday class at the same hour has free seats. The pack pass moves N_NEW
    # there, whole, unless ALPHA (12 classes, 4 of them N_NEW's) would fall under their minimum: 10 here (the default floor is 5).
    from app.engine_v2.solver import place
    real = place.solve_month_model

    def alone_with_alpha(mm, **kw):
        sol = real(mm, **kw)
        s = next(s for s in mm.students if s.sid == "N_NEW")
        sol.chosen[s.idx] = [oi for oi in mm.by_student[s.idx]
                             if (mm.sessions[mm.options[oi].sess].kind, mm.sessions[mm.options[oi].sess].coach.upper()) == ("new", "ALPHA")][:1]
        assert sol.chosen[s.idx], "the model offers N_NEW a new ALPHA class"
        return sol
    monkeypatch.setattr(place, "solve_month_model", alone_with_alpha)
    packed = []
    real_rescue = place._rescue

    def spy(*a, pack=False, **k):
        r = real_rescue(*a, pack=pack, **k)
        if pack and r:
            packed.append(r)
        return r
    monkeypatch.setattr(place, "_rescue", spy)

    one_hour = ["18:00-19:00"]
    staff = [_staff_entry("ALPHA", {"Level 3": 1}, {"Tuesday": one_hour, "Wednesday": one_hour, "Thursday": one_hour}, monthly_min=alpha_min),
             _staff_entry("BETA", {"Level 3": 2}, {"Tuesday": one_hour})]
    cfg = cm(build_clevermate_config(academy.document(), staff))
    tue, wed, thu = (_pod_student(f"E_{d[:3].upper()}", days=(d,), required=4) for d in ("Tuesday", "Wednesday", "Thursday"))
    install_absolute([tue, wed, thu], weekly("Tuesday", "06:00 PM", "BETA", [tue], month=(2027, 1))
                     + weekly("Wednesday", "06:00 PM", "ALPHA", [wed], month=(2027, 1))
                     + weekly("Thursday", "06:00 PM", "ALPHA", [thu], month=(2027, 1)), month="2027-01")
    _lock_month("2027-01")
    new = _pod_student("N_NEW", days=("Tuesday",), required=4)
    res = build(cfg, [tue, wed, thu, new], "v2", month=(2027, 2), staff=staff)
    assert res.accountability_passed
    got = _classes_of(res, "N_NEW")
    assert len(got) == 4                                                    # same number of classes, never fewer
    if moves:
        assert packed == [{"student_id": "N_NEW", "from_coach": "ALPHA", "to_coach": "BETA", "classes_before": 4, "classes_after": 4}]
        assert all(c.coach_name.upper() == "BETA" and set(c.student_ids) == {"E_TUE", "N_NEW"} for c in got)
    else:
        assert packed == []
        assert all(c.coach_name.upper() == "ALPHA" and c.student_ids == ["N_NEW"] for c in got)
    alpha = sum(1 for c in res.scheduled_classes if not c.tournament and c.coach_name.upper() == "ALPHA")
    assert alpha == (8 if moves else 12) and (moves or alpha >= alpha_min)     # the kept students never move


# ─────────────────────────── 14-15. Same coach per batch type (owner 2026-12-20) ───────────────────────────

def _main_and_two_covers(doc_types=None, closures=()):
    """MAIN teaches Mon + Wed (8 dates in Feb 2027); COVER1 and COVER2 both teach Thu + Fri (8 dates each). The student needs 14."""
    one_hour = ["18:00-19:00"]
    staff = [_staff_entry("MAIN", {"Level 3": 1}, {"Monday": one_hour, "Wednesday": one_hour}),
             _staff_entry("COVER1", {"Level 3": 2}, {"Thursday": one_hour, "Friday": one_hour}),
             _staff_entry("COVER2", {"Level 3": 3}, {"Thursday": one_hour, "Friday": one_hour})]
    doc = academy.document(types=doc_types)
    doc["closures"] = list(closures)
    return staff, doc


@pytest.mark.parametrize("engine", ["v1", "v2"])
@pytest.mark.parametrize("limit", [None, 3])
def test_14_no_limit_fills_every_class_a_limit_caps_the_cover_coach_never_a_third_coach(cm, engine, limit):  # noqa: F811
    staff, doc = _main_and_two_covers({"POD": {"cover_max_classes": limit}})
    cfg = cm(build_clevermate_config(doc, staff))
    s1 = _pod_student("S_14", days=("Monday", "Wednesday", "Thursday", "Friday"), required=14)
    res = build(cfg, [s1], engine, staff=staff)
    assert res.accountability_passed
    counts = Counter(c.coach_name.upper() for c in _classes_of(res, "S_14"))
    assert counts["MAIN"] == 8 and len(counts) == 2                  # the main coach takes all they can; one other coach, never three
    cover = sum(counts.values()) - counts["MAIN"]
    if limit is None:
        assert cover == 6                                            # every missing class, more than 3
    else:
        assert cover == limit                                        # at most the limit; the free third coach is not used
        why = unscheduled(res, "S_14").failure_reason
        assert why.startswith("NO_VALID_SLOT: Placed 11 of 14")
        if engine == "v2":
            assert "third coach" in why or "Same coach" in why, why


@pytest.mark.parametrize("engine", ["v1", "v2"])
def test_15_a_substitute_for_the_main_coachs_leave_does_not_count(cm, engine):  # noqa: F811
    # MAIN teaches Mon + Wed + Thu (12 dates) and is on leave on Mon Feb 8; SUB teaches Mondays only and takes that one date as a
    # substitute. COVER1 / COVER2 teach Fridays: one of them still takes the 3 cover classes the type allows.
    one_hour = ["18:00-19:00"]
    staff = [_staff_entry("MAIN", {"Level 3": 1}, {"Monday": one_hour, "Wednesday": one_hour, "Thursday": one_hour}),
             _staff_entry("COVER1", {"Level 3": 2}, {"Friday": one_hour}),
             _staff_entry("COVER2", {"Level 3": 3}, {"Friday": one_hour}),
             _staff_entry("SUB", {"Level 3": 4}, {"Monday": one_hour})]
    doc = academy.document(types={"POD": {"cover_max_classes": 3}})
    doc["closures"] = [{"date": "2027-02-08", "scope": "coaches", "coaches": ["MAIN"]}]
    cfg = cm(build_clevermate_config(doc, staff))
    s1 = _pod_student("S_15", days=("Monday", "Wednesday", "Thursday", "Friday"), required=16)
    res = build(cfg, [s1], engine, staff=staff)
    assert res.accountability_passed
    got = _classes_of(res, "S_15")
    counts = Counter(c.coach_name.upper() for c in got)
    assert counts["MAIN"] == 11 and [c.coach_name.upper() for c in got if c.date == "2027-02-08"] == ["SUB"]
    assert counts["SUB"] == 1 and sum(counts[k] for k in ("COVER1", "COVER2")) == 3 and len(got) == 15
    assert (counts["COVER1"] == 0) != (counts["COVER2"] == 0)          # one cover coach; the substitute does not count


# ─────────────── 16. End of the priority line (owner 2026-12-20, docs/PLAN_coach_use_2026-12-20.md §5.1) ───────────────

@pytest.mark.parametrize("engine", ["v1", "v2"])
def test_16_a_new_student_reaches_the_coach_at_the_end_of_the_line(cm, fresh_db, engine):  # noqa: F811
    """The priority line is an order, never a limit: when the first coaches cannot take a new student (no hours at the
    student's times, or busy teaching another level then), the engine goes down the line to the last listed coach."""
    tue_thu = {d: ["18:00-19:00"] for d in ("Tuesday", "Thursday")}
    staff = [
        _staff_entry("FIRST", {"Level 3": 1}, {d: ["18:00-19:00"] for d in ("Monday", "Wednesday", "Friday")}),
        _staff_entry("SECOND", {"Level 3": 2, "Level 5": 1}, tue_thu),
        _staff_entry("THIRD", {"Level 3": 3, "Level 5": 2}, tue_thu),
        _staff_entry("LAST", {"Level 3": 4}, tue_thu),
    ]
    cfg = cm(build_clevermate_config(academy.document(), staff))
    busy = []
    for n, who in enumerate(("SECOND", "THIRD")):
        s = _pod_student(f"S_L5_{n}", level="Level 5", days=("Tuesday", "Thursday"))
        s["batch_type"] = s["batch"] = "SOLO"
        busy.append((s, who))
    jan = [c for s, who in busy for d in ("Tuesday", "Thursday") for c in weekly(d, "06:00 PM", who, [s], month=(2027, 1))]
    install_absolute([s for s, _ in busy], jan, month="2027-01")
    _lock_month("2027-01")
    new_stu = _pod_student("S_NEW", days=("Tuesday", "Thursday"), required=8)
    res = build(cfg, [s for s, _ in busy] + [new_stu], engine, month=(2027, 2), staff=staff)
    got = _classes_of(res, "S_NEW")
    assert len(got) == 8, f"{len(got)} of 8: {[c.coach_name for c in got]}"
    assert {c.coach_name.upper() for c in got} == {"LAST"}


# ─────────────── 17. The cover limit is per month (SCH-06, 2026-12-23) ───────────────

def _run(cfg, people, engine, first, last, staff):
    return run_scheduler([StudentModel(**p) for p in people], [CoachModel(**c) for c in staff], first, last, cfg, engine=engine, collector={})


@pytest.mark.parametrize("engine", ["v1", "v2"])
def test_17_each_month_of_a_multi_month_build_gets_its_own_cover_allowance(cm, engine):  # noqa: F811
    """MAIN teaches Mon + Wed, COVER1 / COVER2 Thu + Fri; the type allows 3 cover classes a month. February uses its 3; March, built in
    the same run, must get its own 3, exactly as when March is built alone. The main coach stays the one from February."""
    staff, doc = _main_and_two_covers({"POD": {"cover_max_classes": 3}})
    cfg = cm(build_clevermate_config(doc, staff))
    s1 = _pod_student("S_17", days=("Monday", "Wednesday", "Thursday", "Friday"), required=14)

    def per_month(res):
        out = {}
        for c in _classes_of(res, "S_17"):
            out.setdefault(c.date[:7], Counter())[c.coach_name.upper()] += 1
        return out

    both = _run(cfg, [s1], engine, date(2027, 2, 1), date(2027, 3, 31), staff)
    assert both.accountability_passed
    together = per_month(both)
    feb = per_month(_run(cfg, [s1], engine, date(2027, 2, 1), date(2027, 2, 28), staff))["2027-02"]
    mar = per_month(_run(cfg, [s1], engine, date(2027, 3, 1), date(2027, 3, 31), staff))["2027-03"]
    for month, alone in (("2027-02", feb), ("2027-03", mar)):
        got = together[month]
        assert got["MAIN"] == alone["MAIN"] and sum(got.values()) - got["MAIN"] == 3, (month, got, alone)
        assert len(got) == 2                                        # one cover coach in the month, never a third
    assert together["2027-02"]["MAIN"] == 8 and together["2027-03"]["MAIN"] == 10

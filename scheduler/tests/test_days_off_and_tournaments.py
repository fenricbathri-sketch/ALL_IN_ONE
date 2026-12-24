"""
Weekly days off, "Regular classes on Sunday" and the tournament switches (build step 4, docs/features/14_dynamic_academy_config.md
§2.4, §2.6, §2.7). The Clevermate standard has every day open; of the golden snapshot only the case `weekdays` has a
closed weekday, on a first month without a published one before it.
"""
import json
from collections import Counter
from datetime import date, timedelta

import pytest

from app.clevermate_config import build_clevermate_config
from app.config import tournament_eligibility
from app.engine.closures import academy_closed, closure_for, coach_may_differ, regular_class_day, regular_dates, weekly_day_off
from app.engine.dynamic_scheduler import weekly_partition
from app.engine.tournaments import _share_of, build_sunday_tournaments, tournaments_auto_for
from app.models.coach import CoachModel
from app.models.student import StudentModel
from bench import golden_snapshot as golden
from tests import made_up_academy as academy
from tests.test_absolute_v3_rules import fresh_db  # noqa: F401
from tests.test_clevermate_profile import DAYS, cm, coach  # noqa: F401
from tests.test_h5_events import MONTH, _lock_month
from tests.test_levels_and_types import build
from tests.test_parallel_classes import api, install, pupils, weekly  # noqa: F401

WED, SUN = 2, 6
FEBRUARY = [date(2027, 2, 1) + timedelta(days=n) for n in range(28)]
SUNDAYS = [d for d in FEBRUARY if d.weekday() == SUN]


def close(cm, weekdays):
    for h in cm["hours"]:
        if h["weekday"] in weekdays:
            h["is_open"] = False


def document(closed=(), tournaments=None, **scheduling):
    doc = golden.changed(academy.document(**scheduling), lambda cm: close(cm, closed))
    doc["tournaments"].update(tournaments or {})
    return doc


def config(**kw):
    return build_clevermate_config(document(**kw), academy.coaches())


def staff():
    """Two coaches for Level 3, free every day with room for more classes."""
    return [coach(f"TRAINER{n}", {"Level 3": n}, caps=(4,) * 7, monthly_max=200) for n in (1, 2)]


def month_of(cm, engine, people, **kw):  # noqa: F811
    res = build(cm(build_clevermate_config(document(**kw), staff())), people, engine, staff=staff())
    assert res.accountability_passed
    return res.scheduled_classes


# ─────────────────────────── the questions every part of the engine asks ───────────────────────────

def test_a_weekday_without_hours_is_a_day_off():
    cfg = config(closed=[WED])
    assert [d for d in DAYS if weekly_day_off(d, cfg)] == ["Wednesday"]
    assert academy_closed("2027-02-03", cfg) and not academy_closed("2027-02-04", cfg)
    assert closure_for("2027-02-03", "TRAINER1", cfg)["scope"] == "academy"
    assert not any(weekly_day_off(d, config()) for d in DAYS)


# Class kind (owner 2026-12-23, docs/features/15 rule 1): every Sunday is a tournament day for both engines, so a
# button never pressed (None) means no regular Sunday classes; ON keeps its meaning (regular Sunday classes for everyone)
@pytest.mark.parametrize("button, regular", [(None, False), (False, False), (True, True)])
def test_the_sunday_button(button, regular):
    cfg = config(regular_classes_on_sunday=button)
    assert regular_class_day("Sunday", cfg) is regular and regular_class_day("Monday", cfg)
    assert len(regular_dates(FEBRUARY, cfg)) == (28 if regular else 24)
    assert not weekly_day_off("Sunday", cfg), "kept for tournaments is not closed"
    assert [d for d in DAYS if coach_may_differ(d, cfg)] == ([] if button else ["Sunday"])


def test_weeks_stay_weeks_when_sunday_is_a_day_off():
    cfg = config(closed=[SUN])
    weeks = weekly_partition([d for d in FEBRUARY if d.weekday() != SUN], cfg)
    assert [len(w) for w in weeks] == [6, 6, 6, 6]


# ─────────────────────────── building a month, both engines ───────────────────────────

@pytest.mark.parametrize("engine", ["v1", "v2"])
def test_nothing_is_planned_on_a_day_off(cm, engine):  # noqa: F811
    got = month_of(cm, engine, pupils(8), closed=[WED])
    assert got and not [c for c in got if c.day == "Wednesday"]


def everyday_pupils(n=8):
    return pupils(n, days=["Saturday", "Sunday"])


@pytest.mark.parametrize("engine, button, sundays", [("v1", None, False), ("v1", False, False), ("v1", True, True), ("v2", None, False), ("v2", False, False), ("v2", True, True)])
def test_regular_classes_on_sunday(cm, engine, button, sundays):  # noqa: F811
    """Students who are free on Saturday and Sunday only need both days for their count."""
    got = month_of(cm, engine, everyday_pupils(), regular_classes_on_sunday=button, tournaments={"enabled": False})
    assert got and bool([c for c in got if c.day == "Sunday"]) is sundays, Counter(c.day for c in got)


def change_document(change):
    """The academy's settings change after a month was published."""
    import app.main as m
    from app.storage.database import get_connection
    conn = get_connection()
    doc = json.loads(conn.execute("SELECT value FROM active_metadata WHERE key = 'clevermate_config'").fetchone()[0])
    change(doc)
    conn.execute("INSERT OR REPLACE INTO active_metadata (key, value) VALUES ('clevermate_config', ?)", (json.dumps(doc),))
    conn.commit()
    conn.close()
    m.ensure_active_data()


def close_tuesday(doc):
    golden.changed(doc, lambda cm: close(cm, [1]))


@pytest.mark.parametrize("engine", ["v1", "v2"])
def test_a_published_class_is_not_repeated_on_a_new_day_off(api, engine):  # noqa: F811
    """March has Tuesday classes; then Tuesday becomes a day off: April has none, and the students get their count on other days."""
    people = pupils(4)
    install(people, weekly("A", people))
    _lock_month(MONTH)
    change_document(close_tuesday)
    r = api.post("/api/schedule/run", json={"year": 2030, "month": 4, "engine": engine})
    assert r.status_code == 200, r.text
    april = r.json()["scheduled_classes"]
    assert april and not [c for c in april if c["day"] == "Tuesday"]
    per = Counter(sid for c in april for sid in c["student_ids"])
    assert len(per) == len(people) and len(set(per.values())) == 1 and min(per.values()) >= 4, per


@pytest.mark.parametrize("engine", ["v1", "v2"])
@pytest.mark.parametrize("move, classes", [(True, 5), (False, 0)])
def test_classes_by_usual_weekday_when_the_weekday_closes(api, engine, move, classes):  # noqa: F811
    """The count is the number of Tuesdays (April 2030 has 5). Tuesday closes: they get 5 classes on other days, or none when the
    academy switched that off."""
    people = pupils(4)
    install(people, weekly("A", people))
    _lock_month(MONTH)

    def change(doc):
        close_tuesday(doc)
        doc["scheduling"].update(quota_mode="usual_weekdays", move_classes_of_closed_days=move)
    change_document(change)
    r = api.post("/api/schedule/run", json={"year": 2030, "month": 4, "engine": engine})
    assert r.status_code == 200, r.text
    april = r.json()["scheduled_classes"]
    assert not [c for c in april if c["day"] == "Tuesday"]
    per = Counter(sid for c in april for sid in c["student_ids"])
    assert {p["student_id"]: per[p["student_id"]] for p in people} == {p["student_id"]: classes for p in people}
    assert r.json()["unscheduled_students_count"] == 0, "classes that fall away are not owed"


def test_the_draft_leaves_out_a_new_day_off(api):  # noqa: F811
    people = pupils(4)
    install(people, weekly("A", people))
    change_document(close_tuesday)
    r = api.post("/api/baseline/generate-next-month", json={"source_month": MONTH, "target_year": 2030, "target_month": 4})
    assert r.status_code == 200, r.text
    from app.storage.database import get_draft_baseline_db
    assert not (get_draft_baseline_db("2030-04") or {}).get("classes_data")


# ─────────────────────────── the tournament switches ───────────────────────────

@pytest.mark.parametrize("switches, builds, plays", [
    ({}, True, (True, "Sunday")), ({"enabled": False}, False, (False, None)), ({"sunday_enabled": False}, False, (True, None))])
def test_the_tournament_switches(switches, builds, plays):
    """Everything off: nobody plays. Only the Sunday ones off: a student may still play one that was added by hand."""
    doc = document(tournaments={"mode": "automatic", **switches})
    doc["tournaments_auto_from"] = "2027-01"
    cfg = build_clevermate_config(doc, academy.coaches())
    assert tournaments_auto_for("2027-02", cfg) is builds
    assert tournament_eligibility("Level 3", "POD", cfg)[:2] == plays


@pytest.mark.parametrize("most, days", [(None, [7, 14, 21, 28]), (4, [7, 14, 21, 28]), (2, [14, 28]), (1, [21]), (0, [])])
def test_most_tournaments_a_month(most, days):
    assert [d.day for d in _share_of(SUNDAYS, most)] == days


def test_a_student_plays_at_most_the_number_of_the_academy(cm):  # noqa: F811
    cfg = cm(build_clevermate_config(document(tournaments={"mode": "automatic", "per_student_per_month": 2}), staff()))
    people = [StudentModel(**p) for p in pupils(6, days=DAYS)]
    classes, counts, _ = build_sunday_tournaments(people, [CoachModel(**c) for c in staff()], FEBRUARY, cfg, [], today=date(2027, 1, 20))
    assert len({c.date for c in classes}) == 2 and set(counts.values()) == {2} and len(counts) == 6


# ─────────────────────────── one main coach, also on Sundays (review of steps 4 to 8) ───────────────────────────

# (None, True) is gone: since the class-kind rule (owner 2026-12-23) a button never pressed plans no regular Sunday class at all
@pytest.mark.parametrize("button, sunday_is_special", [(True, False)])
def test_an_academy_that_teaches_on_sundays_keeps_the_main_coach(cm, button, sunday_is_special):  # noqa: F811
    """
    One coach teaches Saturdays only, the other Sundays only; the pupil is free on both. Sunday is normally the day another coach may take
    over. With "Regular classes on Sunday" ON it is a day like the others: the other coach only covers what the main coach has no hour for
    (and takes all four, because no class may stay open while a coach has a matching hour: owner, 2026-12-20).
    """
    from app.engine.dynamic_scheduler import place_new_students
    every = staff()
    staff_of = [{**every[0], "sun_max": 0, "sunday_max_classes": 0, "availability": {"Saturday": ["17:00-21:00"]}},
                {**every[1], "sat_max": 0, "availability": {"Sunday": ["09:00-15:00"]}}]
    cfg = cm(build_clevermate_config(document(regular_classes_on_sunday=button, tournaments={"enabled": False}), staff_of))
    person = StudentModel(**pupils(1, code="SOLO", days=["Saturday", "Sunday"])[0])
    state, placed = place_new_students([person], [CoachModel(**c) for c in staff_of], FEBRUARY, cfg, quotas={person.student_id: 8})
    per = Counter(c.coach_key for c in state.classes if person.student_id in c.member_ids())
    assert sorted(per.values()) == [4, 4], (per, placed)
    said = " ".join(w for c in state.classes for w in c.warnings)
    assert ("Sunday class (main coach" in said, "has no hour for" in said) == (sunday_is_special, not sunday_is_special)


def test_a_trainer_without_hours_gets_the_academys_own():
    """4 to 9 PM (Sunday 9 AM to 3 PM) while the class starts lie inside them, as at Clevermate; otherwise the opening hours of the day."""
    from app.engine.coach_availability_service import default_availability
    usual = {**{d: [("16:00", "21:00")] for d in DAYS[:6]}, "Sunday": [("09:00", "15:00")]}
    assert default_availability(config()) == usual

    def mornings(doc):
        for h in doc["hours"]:
            if h["weekday"] == WED:
                h.update(opens="07:00", closes="12:00")
            if h["weekday"] == SUN:
                h["is_open"] = False
    got = default_availability(build_clevermate_config(golden.changed(academy.document(), mornings), academy.coaches()))
    assert got == {**usual, "Wednesday": [("07:00", "12:00")], "Sunday": []}

    def monday(*windows):
        """The default hours on a Monday with these opening windows: (opens, closes, kind)."""
        doc = academy.document()
        like = next(w for w in doc["windows"] if w["weekday"] == 0 and w["kind"] == "standard")
        doc["windows"] = [w for w in doc["windows"] if w["weekday"] != 0] + [{**like, "opens": a, "closes": b, "kind": kind} for a, b, kind in windows]
        return default_availability(build_clevermate_config(doc, academy.coaches()))["Monday"]
    assert monday(("17:30", "21:30", "standard")) == [("17:30", "21:30")], "the last class ends after 9 PM"
    assert monday(("09:00", "12:00", "standard"), ("17:00", "21:00", "standard")) == [("09:00", "12:00"), ("17:00", "21:00")], "not in the break"
    assert monday(("17:00", "20:00", "permission_only")) == [("16:00", "21:00")], "permission-only is not a day off"

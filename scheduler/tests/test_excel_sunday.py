"""
The academy's own Excel and its Sundays (owner 2026-12-24, docs/features/15_class_kind.md §7): a Sunday class in the Excel is a tournament,
run by the coach written there, and every month built after it keeps that coach and time. A coach who is away is replaced on that day only.
And what is made for one day never becomes a weekly class. All data is made up.
"""
from collections import Counter

import pytest

from app.storage.database import get_active_baseline_db, load_master_data_db, save_single_coach_db
from tests.test_absolute_v3_rules import fresh_db  # noqa: F401
from tests.test_class_kind import by_hand
from tests.test_class_kind import new_class as by_hand_class
from tests.test_class_kind_rule_check import PAIRS
from tests.test_days_off_and_tournaments import change_document
from tests.test_excel_start import put
from tests.test_parallel_classes import DAYS, api, install, pupils, staff  # noqa: F401

MARCH = [f"2030-03-{d:02d}" for d in (3, 10, 17, 24, 31)]
APRIL = [f"2030-04-{d:02d}" for d in (7, 14, 21, 28)]
MAY = [f"2030-05-{d:02d}" for d in (5, 12, 19, 26)]


def automatic(doc, **scheduling):
    doc["tournaments"].update(mode="automatic", every_sunday=True)
    doc["scheduling"].update(scheduling)
    for level in doc["levels"]:
        level.update({"tournament_day": "sunday", **PAIRS[level["number"]]})
    doc["tournaments_auto_from"] = "2030-01"


def academy(api, *levels, off_on_sunday=()):  # noqa: F811
    """Students of these levels, free every day; TRAINER1–3 also work on Sundays (test_parallel_classes.staff: 3 and 4, 3 and 4, 5)."""
    people = [dict(pupils(1, first=n, level=level, days=DAYS, code="M")[0]) for n, level in enumerate(levels, 1)]
    install(people, [])
    for c in staff():
        if c["coach_name"] in off_on_sunday:
            c = dict(c, sun_max=0, sunday_max_classes=0, availability={d: h for d, h in c["availability"].items() if d != "Sunday"})
        save_single_coach_db(c)
    change_document(automatic)
    return [p["student_id"] for p in people]


def publish(api, month):  # noqa: F811
    r = api.post("/api/schedule/month-status", json={"month": month, "status": "Finalized"})
    assert r.status_code == 200, r.text


def build(api, month, engine="v2"):  # noqa: F811
    r = api.post("/api/schedule/run", json={"year": int(month[:4]), "month": int(month[5:]), "engine": engine})
    assert r.status_code == 200, r.text
    return get_active_baseline_db(month)["classes_data"]


def games(classes):
    return [c for c in classes if c.get("tournament")]


def ran(classes):
    """{date: [(start, coach, players)]} of the Sunday tournaments."""
    out = {}
    for c in games(classes):
        out.setdefault(c["date"], []).append((c["time_slot"].split("-")[0].strip()[:8], c["coach_name"], len(c["student_ids"])))
    return {d: sorted(rows) for d, rows in out.items()}


def test_a_sunday_in_the_excel_is_a_tournament_with_the_coach_written_there(api):  # noqa: F811
    ids = academy(api, 3, 3, 4, 1, 1, 5)
    rows = [(d, "11:00", "TRAINER3", s) for d in MARCH for s in ids[:3]] + [(MARCH[0], "10:00", "TRAINER1", s) for s in ids[3:5]] \
        + [(MARCH[0], "09:00", "TRAINER1", ids[5])] + [("2030-03-04", "18:00", "TRAINER1", s) for s in ids[:2]]
    assert put(api, rows).status_code == 200
    classes = get_active_baseline_db("2030-03")["classes_data"]
    assert ran(classes) == {d: [("11:00 AM", "TRAINER3", 3)] for d in MARCH}, "TRAINER3 teaches Level 5 only, and runs it: any coach may"
    one = games(classes)[0]
    assert one["tournament"]["kind"] == "sunday" and one["tournament"]["levels"] == ["Level 3", "Level 4"] and one["is_tournament"] is True
    assert one["batch_name"] == "Level 3 + Level 4 Sunday Tournament" and not one["tournament"].get("extra"), "inside the monthly classes, as every Sunday"
    regular = Counter(c["date"] for c in classes if not c.get("tournament"))
    assert regular == {MARCH[0]: 2, "2030-03-04": 1}, "Levels 1 do not play, nobody plays alone, a Monday is a Monday"
    said = api.get("/api/schedule/latest/validate", params={"month": "2030-03"}).json()
    assert not [v for v in said["violations"] if "TRAINER3" in v]


@pytest.mark.parametrize("engine", ["v1", "v2"])
def test_every_month_after_it_keeps_the_coach_and_the_time(api, engine):  # noqa: F811
    """Upload, publish, build, publish, build: the third month only knows the second one. TRAINER3 never has the fewest classes here."""
    ids = academy(api, 3, 3, 4, 7, 7, 8)
    rows = [(d, "11:00", "TRAINER3", s) for d in MARCH for s in ids[:3]]
    assert put(api, rows).status_code == 200
    publish(api, "2030-03")
    april = build(api, "2030-04", engine)
    pair = lambda classes: {d: [r for r in rows if r[0] == "11:00 AM" and r[1] == "TRAINER3"] for d, rows in ran(classes).items()}
    assert pair(april) == {d: [("11:00 AM", "TRAINER3", 3)] for d in APRIL}
    others = [c for c in games(april) if ids[3] in c["student_ids"]]
    assert len(others) == 4 and not any(c["tournament"].get("excel") for c in others), "the levels the Excel does not name: fewest classes"
    publish(api, "2030-04")
    assert pair(build(api, "2030-05", engine)) == {d: [("11:00 AM", "TRAINER3", 3)] for d in MAY}


def test_a_coach_who_is_away_is_replaced_on_that_day_only(api):  # noqa: F811
    ids = academy(api, 3, 3, 4)
    assert put(api, [(d, "10:00", "TRAINER1", s) for d in MARCH for s in ids]).status_code == 200
    publish(api, "2030-03")
    change_document(lambda doc: doc.update(closures=[{"date": d, "scope": "coaches", "coaches": ["TRAINER1"], "name": "Leave"} for d in APRIL[:3]]))
    april = {d: rows[0] for d, rows in ran(build(api, "2030-04")).items()}
    assert sorted(april) == APRIL and april[APRIL[3]][1] == "TRAINER1" and all(april[d][1] != "TRAINER1" and april[d][0] == "10:00 AM" for d in APRIL[:3])
    publish(api, "2030-04")
    may = ran(build(api, "2030-05"))
    assert may == {d: [("10:00 AM", "TRAINER1", 3)] for d in MAY}, "three of April's four Sundays were somebody else's: still the Excel's coach"


def test_somebody_new_joins_the_excels_tournament_of_their_level(api):  # noqa: F811
    ids = academy(api, 3, 3, 4, 4, 5, 5)
    assert put(api, [(d, "11:00", "TRAINER2", s) for d in MARCH for s in ids[:3]]).status_code == 200
    publish(api, "2030-03")
    april = games(build(api, "2030-04"))
    assert {len(c["student_ids"]) for c in april if c["coach_name"] == "TRAINER2" and c["time_slot"].startswith("11")} == {4}
    assert {tuple(sorted(c["student_ids"])) for c in april} == {tuple(sorted(ids[:4])), tuple(sorted(ids[4:]))}, "nobody plays twice on a Sunday"


def test_the_not_free_on_sunday_note_leaves_out_who_plays_in_the_excels_tournament(api, monkeypatch):  # noqa: F811
    """The Excel's tournament is at 1 PM, not one of the engine's starts (9, 10, 11). Two play it, one joins later; the fourth is not free on Sunday."""
    import app.main as m
    from datetime import date

    from app.engine.scheduler import collect_engine_issues
    from app.models.student import StudentModel
    ids = academy(api, 3, 3, 3, 3)
    after_noon = {**{d: ["17:00-21:00"] for d in DAYS[:6]}, "Sunday": ["13:00-15:00"]}
    people = [dict(p, availability=after_noon if n < 4 else {d: ["17:00-21:00"] for d in DAYS[:6]}, sun_pref="Available" if n < 4 else "Not Available")
              for n, p in enumerate(pupils(4, first=1, level=3, days=DAYS, code="M"), 1)]
    from app.storage.database import save_single_student_db
    for p in people:
        save_single_student_db(p)
    m.ensure_active_data()
    assert put(api, [(d, "13:00", "TRAINER1", s) for d in MARCH for s in ids[:2]]).status_code == 200
    publish(api, "2030-03")
    april = games(build(api, "2030-04"))
    assert {tuple(sorted(c["student_ids"])) for c in april} == {tuple(ids[:3])}, "the third one is free at 1 PM and joins"
    said = collect_engine_issues([StudentModel(**p) for p in people], [], date(2030, 4, 1), date(2030, 4, 30), m.CURRENT_CONFIG)
    assert [i["student_id"] for i in said if i["category"] == "TOURNAMENT_NO_SUNDAY"] == [ids[3]]


def test_a_new_level_leaves_the_old_tournament(api):  # noqa: F811
    from app.storage.database import save_single_student_db
    ids = academy(api, 3, 3, 4, 5)
    assert put(api, [(d, "11:00", "TRAINER2", s) for d in MARCH for s in ids[:3]]).status_code == 200
    publish(api, "2030-03")
    pupil = next(s for s in load_master_data_db()["students"] if s["student_id"] == ids[2])
    save_single_student_db(dict(pupil, student_level="Level 5"))
    import app.main as m
    m.ensure_active_data()
    april = {tuple(sorted(c["student_ids"])) for c in games(build(api, "2030-04"))}
    assert april == {tuple(sorted(ids[:2])), tuple(sorted(ids[2:]))}


def test_an_answered_question_adds_its_seat_to_the_tournament(api):  # noqa: F811
    """The second upload step ("add") puts the first pair's second player in: now it is a tournament."""
    ids = academy(api, 3, 6)
    assert put(api, [(MARCH[0], "10:00", "TRAINER1", ids[0])]).status_code == 200
    assert not games(get_active_baseline_db("2030-03")["classes_data"])
    assert put(api, [(MARCH[0], "10:00", "TRAINER1", ids[1])], mode="add").status_code == 200
    one, = games(get_active_baseline_db("2030-03")["classes_data"])
    assert one["tournament"]["levels"] == ["Level 3", "Level 4", "Level 5", "Level 6"] and len(one["student_ids"]) == 2


@pytest.mark.parametrize("change", [lambda d: d["tournaments"].update(mode="manual"), lambda d: d["scheduling"].update(regular_classes_on_sunday=True)])
def test_an_academy_without_the_engines_sunday_tournaments_keeps_regular_classes(api, change):  # noqa: F811
    ids = academy(api, 3, 3)
    change_document(change)
    assert put(api, [(d, "10:00", "TRAINER1", s) for d in MARCH for s in ids]).status_code == 200
    assert not games(get_active_baseline_db("2030-03")["classes_data"])
    file = api.get("/api/excel-start/sample?month=2030-03").content
    assert read(api, file)["sunday_tournaments"] is None and not any("tournament" in t for t in how_to_fill(file))


def read(api, file):  # noqa: F811
    r = api.post("/api/excel-start/read", files={"file": ("x.xlsx", file)})
    assert r.status_code == 200, r.text
    return r.json()


def how_to_fill(file):
    import io

    import openpyxl
    return [str(row[0]) for row in openpyxl.load_workbook(io.BytesIO(file))["How to fill"].iter_rows(values_only=True)]


def test_the_file_reader_says_who_plays_on_sundays_and_the_sample_explains_it(api):  # noqa: F811
    """The web app adds the levels a coach teaches in the schedule; a tournament is not teaching, so it must know which classes are one."""
    academy(api, 3, 3)
    file = api.get("/api/excel-start/sample?month=2030-03").content
    said = read(api, file)["sunday_tournaments"]
    assert said["levels"] == [n for n in sorted(PAIRS) if "tournament_group" in PAIRS[n]] and "M" in said["batch_types"]
    assert sum("tournament" in t for t in how_to_fill(file)) == 1


def test_a_coach_without_any_level_may_run_the_excels_sundays(api):  # noqa: F811
    """Only on Sundays in the file: no level is added to them, the engine still knows them and keeps them for the next month."""
    ids = academy(api, 3, 3)
    save_single_coach_db(dict(staff()[2], coach_name="GUEST", canonical_name="GUEST", levels_handled=[], qualified_levels_priority={}))
    change_document(automatic)
    assert put(api, [(d, "10:00", "GUEST", s) for d in MARCH for s in ids]).status_code == 200
    publish(api, "2030-03")
    assert ran(build(api, "2030-04")) == {d: [("10:00 AM", "GUEST", 2)] for d in APRIL}


# ─────────────────────────── only that day ───────────────────────────

def test_a_tournament_made_by_hand_never_becomes_a_weekly_class():
    """Two on two Mondays look like a weekly class; the regular Tuesday class beside them is one."""
    from app.engine.baseline_service import compute_recurring_patterns
    from app.engine.reference_scheduler import _baseline_to_source, derive_recurring_patterns
    row = lambda d, t=None: {"class_id": d, "date": d, "time_slot": "06:00 PM", "coach_name": "TRAINER1", "student_ids": ["A"], "tournament": t}
    classes = [row(d, by_hand([3, 4])) for d in ("2030-03-04", "2030-03-11", "2030-03-18")] + [row(d) for d in ("2030-03-05", "2030-03-12")]
    patterns, once = derive_recurring_patterns(_baseline_to_source({"classes_data": classes}, "locked")["classes"])
    assert list(patterns["A"]) == ["Tuesday"] and not once
    assert list(compute_recurring_patterns(classes)["A"]["recurring"]) == ["Tuesday"]


@pytest.mark.parametrize("engine", ["v1", "v2"])
def test_one_day_changes_of_a_published_month_stay_in_it(api, engine):  # noqa: F811
    """Two hand-made tournaments on Mondays, one with a guest of another level and a reason: April has neither."""
    ids = academy(api, 3, 3, 4, 7)
    assert put(api, [(d, "18:00", "TRAINER1", s) for d in ("2030-03-05", "2030-03-12", "2030-03-19", "2030-03-26") for s in ids[:3]]).status_code == 200
    for d, sids in (("2030-03-04", ids[:3]), ("2030-03-11", ids)):
        p = dict(by_hand_class(d, "08:00 PM", "TRAINER3", sids, tournament=by_hand([3, 4])), reason="Practice for the state event",
                 violated_rules=[{"rule_name": "Tournament Across Levels"}] if ids[3] in sids else [])
        r = api.post("/api/schedule/exception/apply", json=p)
        assert r.status_code == 200, r.text
    publish(api, "2030-03")
    april = build(api, "2030-04", engine)
    assert not [c for c in april if c["time_slot"].startswith("08:00 PM") and set(ids[:3]) <= set(c["student_ids"])]
    assert {c["date"] for c in games(april)} <= set(APRIL), "tournaments only on Sundays"
    assert not [c for c in april if ids[3] in c["student_ids"] and set(ids[:3]) & set(c["student_ids"])], "the guest was a guest"



# ─────────────────────────── repairs of 2026-12-24 (found by a review of this rule) ───────────────────────────

def test_two_coaches_who_take_turns_run_one_tournament_also_for_somebody_who_missed_a_sunday(api):  # noqa: F811
    """TRAINER1 and TRAINER2 take turns; the third player missed the first Sunday, so they saw TRAINER2 more often. Still one tournament."""
    ids = academy(api, 3, 3, 4)
    rows = [(d, "10:00", "TRAINER1" if n % 2 == 0 else "TRAINER2", s) for n, d in enumerate(MARCH[:4]) for s in ids if not (n == 0 and s == ids[2])]
    assert put(api, rows).status_code == 200
    publish(api, "2030-03")
    assert ran(build(api, "2030-04")) == {d: [("10:00 AM", "TRAINER1", 3)] for d in APRIL}


def test_two_pairs_on_different_sundays_stay_two_tournaments_and_the_coach_has_one_at_a_time(api):  # noqa: F811
    """The Excel: TRAINER1 runs Levels 3 & 4 on two Sundays and Levels 5 & 6 on the two others, always at 10."""
    ids = academy(api, 3, 4, 5, 6)
    rows = [(d, "10:00", "TRAINER1", s) for n, d in enumerate(MARCH[:4]) for s in (ids[:2] if n % 2 == 0 else ids[2:])]
    assert put(api, rows).status_code == 200
    publish(api, "2030-03")
    april = games(build(api, "2030-04"))
    assert Counter(tuple(c["tournament"]["levels"]) for c in april) == {("Level 3", "Level 4"): 4, ("Level 5", "Level 6"): 4}
    for d in APRIL:
        today = [c for c in april if c["date"] == d]
        assert len({c["coach_name"] for c in today}) == 2 and "TRAINER1" in {c["coach_name"] for c in today}
    assert len({c["class_id"] for c in april}) == 8


def test_somebody_left_alone_plays_with_the_others_of_their_level(api):  # noqa: F811
    """Two played with TRAINER3 at 11, two of the same level with TRAINER1 at 10; one of the first two leaves."""
    ids = academy(api, 3, 3, 3, 4)
    rows = [(d, "11:00", "TRAINER3", s) for d in MARCH for s in ids[:2]] + [(d, "10:00", "TRAINER1", s) for d in MARCH for s in ids[2:]]
    assert put(api, rows).status_code == 200
    publish(api, "2030-03")
    people = {s["student_id"]: s for s in load_master_data_db()["students"]}
    assert api.delete(f"/api/master/students/{ids[1]}").status_code == 200, people.keys()
    april = games(build(api, "2030-04"))
    assert {tuple(sorted(c["student_ids"])) for c in april} == {tuple(sorted((ids[0], ids[2], ids[3])))}


def test_the_excels_own_coach_outside_their_hours_is_information(api):  # noqa: F811
    from app.engine.validator import collect_schedule_findings
    import app.main as m
    ids = academy(api, 3, 3, 4)
    assert put(api, [(d, "10:00", "TRAINER1", s) for d in MARCH for s in ids]).status_code == 200
    master = load_master_data_db()
    coach = next(dict(c) for c in master["coaches"] if c["coach_name"] == "TRAINER1")
    save_single_coach_db(dict(coach, sun_max=0, sunday_max_classes=0, availability={d: h for d, h in (coach.get("availability") or {}).items() if d != "Sunday"}))
    change_document(lambda doc: None)
    classes = api.get("/api/effective-schedule", params={"month": "2030-03"}).json()["scheduled_classes"]
    found = [f for f in collect_schedule_findings({"scheduled_classes": classes}, master["students"], load_master_data_db()["coaches"], m.CURRENT_CONFIG)
             if f["rule"] in ("coach_window", "coach_daily_cap")]
    assert found and all(f["information"] and "Excel says so" in f["message"] for f in found)

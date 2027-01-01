"""
Who runs a tournament (owner 2026-12-24, docs/features/15_class_kind.md §7): any coach may, whatever level they teach, and the coach with the
fewest classes of the month takes it. Working hours, days off, the academy's own tournament settings (never / last resort) still count.
All data is made up.
"""
from collections import Counter
from datetime import date, timedelta

import pytest

from app.clevermate_config import build_clevermate_config
from app.engine.tournaments import build_sunday_tournaments
from app.models.coach import CoachModel
from app.models.student import StudentModel
from tests import made_up_academy as academy
from tests.test_class_kind import by_hand
from tests.test_class_kind_rule_check import FEBRUARY, PAIRS, SUNDAY, config_of, kid
from tests.test_clevermate_profile import DAYS, cm, coach  # noqa: F401
from tests.test_levels_and_types import build

SUNDAYS = ["2027-02-07", "2027-02-14", "2027-02-21", "2027-02-28"]
EVERY_DAY = (6,) * 7


def teacher(name, level, caps=EVERY_DAY, **extra):
    return coach(name, {f"Level {level}": 1}, caps=caps, monthly_max=200, **extra)


def busy(who, n, day="2027-02-02", start=600):
    """n classes the coach already has this month (weekdays, so nobody is busy on a Sunday)."""
    return [type("Has", (), dict(coach_key=who, date=(date.fromisoformat(day) + timedelta(days=i // 5)).isoformat(), start_min=start + 60 * (i % 5)))
            for i in range(n)]


def sundays(cm, staff, levels=(9, 9, 10, 10), existing=(), change=None):  # noqa: F811
    cfg = cm(config_of(staff))
    if change:
        change(cfg)
    kids = [StudentModel(**kid(n, level)) for n, level in enumerate(levels, 1)]
    classes, _, _ = build_sunday_tournaments(kids, [CoachModel(**c) for c in staff], FEBRUARY, cfg, list(existing), today=date(2027, 1, 20))
    assert all(c.class_id.startswith(f"TRN_{c.date}_L") and c.coach_key not in c.class_id and c.coach_name == c.coach_key for c in classes)
    assert len({c.class_id for c in classes}) == len(classes)
    return classes


def who(classes):
    return [c.coach_key for c in sorted(classes, key=lambda c: (c.date, c.start_min))]


def test_the_coach_with_the_fewest_classes_takes_it_whatever_level_they_teach(cm):  # noqa: F811
    staff = [teacher("NINE", 9), teacher("TEN", 10), teacher("THREE", 3)]
    classes = sundays(cm, staff, existing=busy("NINE", 12) + busy("TEN", 9) + busy("THREE", 2))
    assert who(classes) == ["THREE"] * 4, "2, 3, 4 and 5 classes: still the fewest every Sunday"


def test_a_tournament_counts_as_a_class_so_equal_coaches_take_turns(cm):  # noqa: F811
    staff = [teacher("NINE", 9), teacher("THREE", 3)]
    assert who(sundays(cm, staff)) == ["NINE", "THREE", "NINE", "THREE"], "level only decides between two with the same number"
    assert who(sundays(cm, staff, existing=busy("NINE", 2))) == ["THREE", "THREE", "NINE", "THREE"]


def test_the_classes_of_another_month_do_not_count(cm):  # noqa: F811
    staff = [teacher("NINE", 9), teacher("THREE", 3)]
    assert who(sundays(cm, staff, existing=busy("NINE", 20, day="2027-01-04") + busy("THREE", 5)))[:4] == ["NINE"] * 4


def test_hours_days_off_and_the_academys_own_settings_still_count(cm):  # noqa: F811
    off = teacher("OFF", 9, caps=(6,) * 6 + (0,))
    staff = [off, teacher("NEVER", 9), teacher("LAST", 9), teacher("THREE", 3)]
    many = busy("THREE", 30)

    def change(cfg):
        cfg.tournament_rules.excluded_coaches = ["NEVER"]
        cfg.tournament_rules.lowest_priority_coaches = ["LAST"]
        cfg.closures = [{"date": SUNDAYS[1], "scope": "coaches", "coaches": ["THREE"], "name": "Leave"}]
    assert who(sundays(cm, staff, existing=many, change=change)) == ["THREE", "LAST", "THREE", "THREE"], "a last resort only when nobody else can"


def test_a_coach_for_tournaments_only_runs_the_engines_too(cm, monkeypatch):  # noqa: F811
    """Role "Tournaments only": no regular class, so mostly the fewest of all; the working hours still count."""
    staff = [teacher("NINE", 9), dict(teacher("ONLY", 9), levels_handled=[], qualified_levels_priority={})]
    doc = academy.document(levels=PAIRS)
    doc["tournaments"].update(mode="automatic", coordinator_profile_id=None)
    doc["tournament_only_keys"] = ["ONLY"]
    cfg = cm(build_clevermate_config(doc, staff))
    monkeypatch.setattr("app.config.CURRENT_CONFIG", cfg, raising=False)
    kids = [StudentModel(**kid(n, 9)) for n in range(1, 5)]
    classes, _, _ = build_sunday_tournaments(kids, [CoachModel(**c) for c in staff], FEBRUARY, cfg, busy("NINE", 8), today=date(2027, 1, 20))
    assert who(classes) == ["ONLY"] * 4


def test_every_tournament_gets_a_coach_when_that_is_possible(cm, monkeypatch):  # noqa: F811
    """WIDE has the fewest classes and may run one tournament a day; NARROW only works at 9 to 10. WIDE must not take the one NARROW could."""
    wide = teacher("WIDE", 3, caps=(6,) * 6 + (1,), general={d: ["09:00-21:00"] for d in DAYS})
    narrow = teacher("NARROW", 4, general={**{d: ["09:00-21:00"] for d in DAYS[:6]}, "Sunday": ["09:00-10:00"]})
    cfg = cm(config_of([wide, narrow]))
    kids = [StudentModel(**academy.pupil(n, level, "M", DAYS)) for n, level in enumerate((5, 5, 7, 7), 1)]
    monkeypatch.setattr("app.engine.tournaments.student_sunday_starts", lambda s, c: [540] if s.student_level == "Level 5" else [600])
    classes, counts, _ = build_sunday_tournaments(kids, [CoachModel(**c) for c in (wide, narrow)], FEBRUARY, cfg, busy("NARROW", 9),
                                                  today=date(2027, 1, 20))
    assert {(c.start_min, c.coach_key) for c in classes} == {(540, "NARROW"), (600, "WIDE")} and len(classes) == 8 and set(counts.values()) == {4}


def test_nobody_runs_two_tournaments_at_one_time(cm):  # noqa: F811
    classes = sundays(cm, [teacher("A", 3), teacher("B", 9), teacher("C", 11)], levels=(3, 3, 5, 5, 7, 7))
    assert Counter((c.date, c.start_min, c.coach_key) for c in classes).most_common(1)[0][1] == 1 and len(classes) == 12
    assert set(Counter(who(classes)).values()) == {4}, "shared out evenly"


@pytest.mark.parametrize("engine", ["v1", "v2"])
def test_the_finished_month_decides_not_the_empty_one_before_it(cm, engine):  # noqa: F811
    """Everybody is new: when the tournaments are planned nobody has a class yet. BUSY teaches them all; IDLE has no student of their level."""
    staff = [teacher("BUSY", 9), teacher("IDLE", 3)]
    doc = academy.document(levels=PAIRS)
    doc["tournaments"].update(mode="automatic", coordinator_profile_id=None)
    cfg = cm(build_clevermate_config(doc, staff))
    res = build(cfg, [kid(n, 9) for n in range(1, 9)], engine, staff=staff)
    games = [c for c in res.scheduled_classes if c.tournament]
    lessons = Counter(c.coach_name for c in res.scheduled_classes if not c.tournament)
    assert len(games) >= 4 and lessons["BUSY"] > len(games) and not lessons["IDLE"]
    assert {c.coach_name for c in games} == {"IDLE"}, "the fewest classes in the month as it was built"
    assert not any(c.coach_name in c.class_id for c in games) and len({c.class_id for c in games}) == len(games)


def test_a_coachs_most_classes_a_week_still_counts(cm):  # noqa: F811
    staff = [dict(teacher("FULL", 9), max_per_week=3), teacher("OTHER", 3)]
    week = busy("FULL", 3, day="2027-02-02")                   # Tuesday to Thursday of the week of the first Sunday
    first = who(sundays(cm, staff, existing=week + busy("OTHER", 9)))
    assert first == ["OTHER", "FULL", "FULL", "FULL"]


def test_a_tournament_made_by_hand_keeps_the_coach_the_admin_chose(cm):  # noqa: F811
    """The last step only touches the engine's own Sunday tournaments."""
    from app.engine.batch_builder import EngineClass
    from app.engine.tournaments import settle_tournament_coaches
    staff = [teacher("NINE", 9), teacher("THREE", 3)]
    mine = EngineClass("T1", SUNDAY, "Sunday", 600, "10:00 AM", "NINE")
    mine.tournament = by_hand([9, 10])
    own = EngineClass("T2", SUNDAY, "Sunday", 660, "11:00 AM", "NINE", origin="tournament")
    own.tournament = {"kind": "sunday", "label": "x", "levels": ["Level 9"], "duration_minutes": 60}
    settle_tournament_coaches([mine, own], [CoachModel(**c) for c in staff], cm(config_of(staff)), "2027-02")
    assert (mine.coach_key, own.coach_key) == ("NINE", "THREE")


# ─────────────────────────── every place that suggests or changes a tournament's coach ───────────────────────────

from tests.test_class_kind import new_class as by_hand_class  # noqa: E402
from tests.test_parallel_classes import TUE, api, eff, install, pods, weekly  # noqa: E402,F401
from tests.test_absolute_v3_rules import fresh_db  # noqa: E402,F401


def with_a_tournament(api, run_by="TRAINER1"):  # noqa: F811
    """TRAINER1 has the 4 Tuesday classes of March (Level 3); one tournament by hand on TUE at 8 PM. TRAINER3 teaches Level 5 only."""
    students, classes = pods(1)
    install(students, classes)
    sids = [s["student_id"] for s in students]
    r = api.post("/api/schedule/exception/apply", json=by_hand_class(TUE, "08:00 PM", run_by, sids, tournament=by_hand([3, 4])))
    assert r.status_code == 200, r.text
    return next(c for c in api.get("/api/effective-schedule", params={"month": TUE[:7]}).json()["scheduled_classes"] if c.get("tournament"))


def test_the_forms_ask_who_has_the_fewest_classes(api):  # noqa: F811
    with_a_tournament(api, "TRAINER2")
    ask = lambda **kw: api.get("/api/tournaments/coaches", params={"date": TUE, "start_time": "07:00 PM", **kw})
    r = ask()
    assert r.status_code == 200, r.text
    assert r.json()["coaches"] == [{"coach": "TRAINER3", "classes": 0}, {"coach": "TRAINER2", "classes": 1}, {"coach": "TRAINER1", "classes": 4}]
    assert [c["coach"] for c in ask(start_time="06:30 PM").json()["coaches"]] == ["TRAINER3", "TRAINER2"], "TRAINER1 teaches at 6 PM"
    assert [c["coach"] for c in ask(duration_minutes=120).json()["coaches"]] == ["TRAINER3", "TRAINER1"], "TRAINER2 runs one at 8 PM"
    assert ask(date="soon").status_code == 400 and ask(start_time="?").status_code == 400


def test_a_coach_for_tournaments_only_runs_them_and_no_regular_class(api):  # noqa: F811
    from datetime import date as day

    from app.engine_v2.handover import suggest
    from tests.test_days_off_and_tournaments import change_document
    game = with_a_tournament(api)
    change_document(lambda doc: doc.update(tournament_only_keys=["TRAINER3"]))
    asked = api.get("/api/tournaments/coaches", params={"date": TUE, "start_time": "08:00 PM", "class_id": game["class_id"]}).json()["coaches"]
    assert asked == [{"coach": "TRAINER2", "classes": 0}, {"coach": "TRAINER3", "classes": 0}, {"coach": "TRAINER1", "classes": 4}], "without the edited one"
    offers = lambda c: [x["coach"] for x in suggest([{"class_id": c["class_id"], "date": TUE}], today=day(2030, 2, 25))["classes"][0]["candidates"]]
    assert offers(game) == ["TRAINER2", "TRAINER3"]
    lesson = next(c for c in eff(api) if c["date"] == TUE and not c.get("tournament"))
    assert offers(lesson) == ["TRAINER2"]
    move = lambda c: api.post("/api/schedule/reassign-batch-coach", json={"month": TUE[:7], "new_coach_name": "TRAINER3", "class_ids": [c["class_id"]]})
    assert move(lesson).status_code == 400 and move(game).status_code == 200


def test_a_batch_of_classes_may_go_to_any_coach_when_they_are_tournaments(api):  # noqa: F811
    game = with_a_tournament(api)
    move = lambda ids: api.post("/api/schedule/reassign-batch-coach", json={"month": TUE[:7], "new_coach_name": "TRAINER3", "class_ids": ids})
    lesson_ids = [c["class_id"] for c in api.get("/api/effective-schedule", params={"month": TUE[:7]}).json()["scheduled_classes"] if not c.get("tournament")]
    r = move(lesson_ids[:1] + [game["class_id"]])
    assert r.status_code == 400 and "not qualified" in r.text, "a regular class in the batch is still held to it"
    r = move([game["class_id"]])
    assert r.status_code == 200, r.text
    now = [c for c in api.get("/api/effective-schedule", params={"month": TUE[:7]}).json()["scheduled_classes"] if c.get("tournament")]
    assert [c["coach_name"] for c in now] == ["TRAINER3"]


def test_a_handover_offers_the_coach_with_the_fewest_classes_for_a_tournament(api):  # noqa: F811
    from datetime import date as day

    from app.engine_v2.handover import suggest
    offers = lambda c: [x["coach"] for x in suggest([{"class_id": c["class_id"], "date": TUE}], today=day(2030, 2, 25))["classes"][0]["candidates"]]
    assert offers(with_a_tournament(api)) == ["TRAINER2", "TRAINER3"], "both have no class: the level's coach first"
    more = pods(1, start=50)[0]
    install([*pods(1)[0], *more], pods(1)[1] + weekly("B", more, slot="05:00 PM", who="TRAINER2"))
    game = with_more(api, [s["student_id"] for s in more])
    assert offers(game) == ["TRAINER3", "TRAINER2"], "TRAINER2 teaches these students and is on the level's list, but has 4 classes"
    lesson = next(c for c in eff(api) if c["date"] == TUE and c["class_id"].endswith("_B"))
    assert "TRAINER3" not in offers(lesson), "a regular class still needs a coach of its level"
    # what is offered can be saved, the way the page saves it
    r = api.post("/api/exceptions/apply-many", json={"change_set_id": "cs-handover", "user": "Admin", "ops": [
        {"op": "move_class", "class_id": game["class_id"], "month": TUE[:7], "date": TUE, "to_coach": "TRAINER3",
         "subtype": "manual", "reason": "Break handover"}]})
    assert r.status_code == 200, r.text
    assert [c["coach_name"] for c in eff(api) if c.get("tournament") and set(game["student_ids"]) <= set(c["student_ids"])] == ["TRAINER3"]


def test_a_coach_who_never_runs_tournaments_is_not_offered_one(api):  # noqa: F811
    from datetime import date as day

    from app.engine_v2.handover import suggest
    from tests.test_days_off_and_tournaments import change_document
    game = with_a_tournament(api)
    change_document(lambda doc: doc.update(tournament_excluded_keys=["TRAINER3"]))
    offer = suggest([{"class_id": game["class_id"], "date": TUE}], today=day(2030, 2, 25))["classes"][0]["candidates"]
    assert [c["coach"] for c in offer] == ["TRAINER2"]
    r = api.get("/api/tournaments/coaches", params={"date": TUE, "start_time": "07:00 PM"})
    assert [c["coach"] for c in r.json()["coaches"]] == ["TRAINER2", "TRAINER1"]


def with_more(api, sids):  # noqa: F811
    r = api.post("/api/schedule/exception/apply", json=by_hand_class(TUE, "07:00 PM", "TRAINER1", sids, tournament=by_hand([3, 4])))
    assert r.status_code == 200, r.text
    return next(c for c in eff(api) if c.get("tournament") and set(sids) <= set(c["student_ids"]))


def test_a_deleted_coachs_tournament_goes_to_the_one_with_the_fewest_classes(api):  # noqa: F811
    from app.engine.effective_schedule_service import get_effective_schedule
    more = pods(1, start=50)[0]
    install([*pods(1)[0], *more], pods(1)[1] + weekly("B", more, slot="05:00 PM", who="TRAINER2"))
    game = with_more(api, [s["student_id"] for s in pods(1)[0]])
    r = api.delete("/api/master/coaches/TRAINER1")
    assert r.status_code == 200, r.text
    said = {a["class_id"]: a["eligible_coaches"] for a in get_effective_schedule(TUE[:7])["attention_records"] if a.get("pending_coach_reassignment")}
    assert said.pop(game["class_id"]) == ["TRAINER3", "TRAINER2"], "TRAINER2 has 4 classes, TRAINER3 none"
    assert len(said) == 4 and set(map(tuple, said.values())) == {("TRAINER2",)}, "the regular classes: only a coach of the level"
    r = api.post("/api/schedule/reassign-batch-coach", json={"month": TUE[:7], "new_coach_name": "TRAINER3", "class_ids": [game["class_id"]]})
    assert r.status_code == 200, r.text


def test_rescheduling_a_tournament_asks_the_coach_with_the_fewest_classes_and_keeps_it_a_tournament(api):  # noqa: F811
    from datetime import date as day

    from app.engine_v2.reschedule import options
    more = pods(1, start=50)[0]
    install([*pods(1)[0], *more], pods(1)[1] + weekly("B", more, slot="05:00 PM", who="TRAINER2"))
    game = with_more(api, [s["student_id"] for s in more])
    cells = options(TUE[:7], game["class_id"], "2030-03-06", today=day(2030, 2, 25))["starts"][0]["coaches"]
    assert [c["coach"] for c in cells] == ["TRAINER3", "TRAINER2", "TRAINER1"] and all(c["qualified"] for c in cells)
    r = api.post("/api/exceptions/apply-many", json={"change_set_id": "cs-april", "user": "Admin", "ops": [
        {"op": "move_class", "class_id": game["class_id"], "month": TUE[:7], "date": TUE, "to_date": "2030-04-02", "to_coach": "TRAINER3",
         "subtype": "manual", "reason": "Next month"}]})
    assert r.status_code == 200, r.text
    moved = [c for c in api.get("/api/effective-schedule", params={"month": "2030-04"}).json()["scheduled_classes"] if c["date"] == "2030-04-02"]
    assert [(c["coach_name"], bool(c.get("tournament"))) for c in moved] == [("TRAINER3", True)]


# ─────────────────────────── repairs of 2026-12-24 (found by a review of this rule) ───────────────────────────

from app.storage.database import get_active_baseline_db, save_baseline_db, save_single_coach_db  # noqa: E402
from tests.test_excel_sunday import APRIL, academy as academy_of, build as build_month, games  # noqa: E402


def run_by_another(month):
    """The same month built again with other class counts: another coach runs its Sunday tournaments (the ids stay)."""
    base = get_active_baseline_db(month)
    for c in games(base["classes_data"]):
        c["coach_name"] = "TRAINER2" if c["coach_name"] != "TRAINER2" else "TRAINER3"
    save_baseline_db(base)


@pytest.mark.parametrize("old_id", [False, True])
def test_what_an_admin_changed_in_a_sunday_tournament_finds_it_after_the_next_build(api, old_id):  # noqa: F811
    ids = academy_of(api, 3, 3, 4)
    build_month(api, "2030-04")
    game = next(c for c in eff(api, "2030-04") if c.get("tournament") and c["date"] == APRIL[1])
    assert game["coach_name"] not in game["class_id"]
    if old_id:                                                  # saved by the version before: its id named the coach
        game = dict(game, class_id=f"TRN_{APRIL[1]}_{game['coach_name']}_600")
    r = api.post("/api/schedule/exception/apply", json={
        "month": "2030-04", "date": APRIL[1], "time_slot": game["time_slot"], "coach_name": game["coach_name"], "class_id": game["class_id"],
        "class_key": f"{APRIL[1]}||{game['time_slot']}||{game['coach_name']}", "action_type": "remove_student", "affected_student_ids": [ids[0]],
        "student_ids": ids[1:], "before": game, "after": dict(game, student_ids=ids[1:]), "subtype": "manual", "reason": "Not this Sunday", "created_by": "Admin"})
    assert r.status_code == 200, r.text
    run_by_another("2030-04")
    now = [c for c in eff(api, "2030-04") if c["date"] == APRIL[1]]
    assert [sorted(c["student_ids"]) for c in now] == [sorted(ids[1:])], "one tournament, without that student, no second class"
    assert now[0]["coach_name"] != game["coach_name"] and now[0].get("tournament")


@pytest.mark.parametrize("still_there", [True, False])
def test_a_change_of_a_fixed_week_class_finds_only_that_class(api, still_there):  # noqa: F811
    """Ids of the fixed week (wk:<class>:<date>): this id or nothing, never another class of the same coach at the same time."""
    ids = academy_of(api, 3, 3, 4)
    build_month(api, "2030-04")

    def call_it(name):
        base = get_active_baseline_db("2030-04")
        next(c for c in games(base["classes_data"]) if c["date"] == APRIL[1])["class_id"] = f"wk:{name}:{APRIL[1]}"
        save_baseline_db(base)
    call_it("a")
    game = next(c for c in eff(api, "2030-04") if c["class_id"] == f"wk:a:{APRIL[1]}")
    r = api.post("/api/schedule/exception/apply", json={
        "month": "2030-04", "date": APRIL[1], "time_slot": game["time_slot"], "coach_name": game["coach_name"], "class_id": game["class_id"],
        "class_key": f"{APRIL[1]}||{game['time_slot']}||{game['coach_name']}", "action_type": "remove_student", "affected_student_ids": [ids[0]],
        "student_ids": ids[1:], "before": game, "after": dict(game, student_ids=ids[1:]), "subtype": "manual", "reason": "Not this Sunday", "created_by": "Admin"})
    assert r.status_code == 200, r.text
    if not still_there:
        call_it("b")
    now = [c for c in eff(api, "2030-04") if c["date"] == APRIL[1]]
    assert [sorted(c["student_ids"]) for c in now] == [sorted(ids[1:] if still_there else ids)]


@pytest.mark.parametrize("action", ["move", "edit"])
def test_a_change_of_a_fixed_week_class_that_is_gone_makes_no_class(api, action):  # noqa: F811
    """A move or an edit that finds no class made one up from its record. For a class of the fixed week it is named instead. `base`: a month
    that is not saved is read in place of the stored one, and a record in `without` is left out of it."""
    from app.engine.effective_schedule_service import _build_effective_schedule
    from app.storage.database import save_exception_record_db
    ids = academy_of(api, 3, 3, 4)
    at = {"date": APRIL[1], "time_slot": "06:00 PM", "coach_name": "TRAINER1", "student_ids": ids}
    for number in ("E1", "E2"):
        save_exception_record_db({"id": number, "month": "2030-04", "date": APRIL[1], "start_time": "06:00 PM", "coach_id": "TRAINER2",
                                  "class_key": f"{APRIL[1]}||06:00 PM||TRAINER2", "action_type": action, "affected_student_ids": ids, "subtype": "manual",
                                  "before": {"class_id": f"wk:gone:{APRIL[1]}", **at}, "after": {**at, "coach_name": "TRAINER2"}, "reason": "Test", "status": "active"})
    row = {"class_id": f"wk:a:{APRIL[1]}", **at, "day": "Sunday", "student_level": "Level 3", "batch_type": "M", "batch_name": "Level 3"}
    done = _build_effective_schedule("2030-04", without={"E2"}, base={"classes_data": [row]})
    assert [(c["class_id"], c["coach_name"]) for c in done["scheduled_classes"]] == [(row["class_id"], "TRAINER1")], "no class made up, none changed"
    assert done["unmatched_change_ids"] == ["E1"]
    assert eff(api, "2030-04") == [], "the stored month is another one"


def test_a_left_coachs_card_gives_away_only_its_own_sunday(api):  # noqa: F811
    from app.action_center import _coach_item
    from app.engine.effective_schedule_service import get_effective_schedule
    ids = academy_of(api, 3, 3, 4)
    build_month(api, "2030-04")
    left = games(eff(api, "2030-04"))[0]["coach_name"]
    mine = [c for c in games(eff(api, "2030-04")) if c["coach_name"] == left]
    assert len(mine) >= 2 and api.delete(f"/api/master/coaches/{left}").status_code == 200
    card = next(_coach_item(a) for a in get_effective_schedule("2030-04")["attention_records"] if a.get("class_id") == mine[0]["class_id"])
    assert card["best_fix"]["class_ids"] == [mine[0]["class_id"]]
    r = api.post("/api/schedule/reassign-batch-coach", json={"month": "2030-04", "new_coach_name": card["best_fix"]["coach"], "class_ids": card["best_fix"]["class_ids"]})
    assert r.status_code == 200, r.text
    runs = {c["class_id"]: c["coach_name"] for c in games(eff(api, "2030-04"))}
    assert runs[mine[0]["class_id"]] == card["best_fix"]["coach"] and all(runs[c["class_id"]] == left for c in mine[1:]), ids


def test_the_name_of_a_level_never_takes_its_tournament_along(api):  # noqa: F811
    students, classes = pods(1)
    install(students, [dict(c, batch_name="Level 3") for c in classes])
    cup = dict(by_hand([3, 4]), label="Level 3 + Level 4 Sunday Tournament")
    r = api.post("/api/schedule/exception/apply", json=by_hand_class(TUE, "08:00 PM", "TRAINER1", [s["student_id"] for s in students], tournament=cup))
    assert r.status_code == 200, r.text
    game = next(c for c in eff(api) if c.get("tournament"))
    assert game["batch_name"] == cup["label"]
    r = api.post("/api/schedule/reassign-batch-coach", json={"month": TUE[:7], "new_coach_name": "TRAINER2", "old_coach_name": "TRAINER1", "batch_name": "Level 3"})
    assert r.status_code == 200, r.text
    now = eff(api)
    assert {c["coach_name"] for c in now if not c.get("tournament")} == {"TRAINER2"}
    assert [c["coach_name"] for c in now if c.get("tournament")] == ["TRAINER1"], game["batch_name"]
    r = api.post("/api/schedule/reassign-batch-coach", json={"month": TUE[:7], "new_coach_name": "TRAINER3", "batch_name": game["batch_name"]})
    assert r.status_code == 200, r.text
    assert {(c["coach_name"], bool(c.get("tournament"))) for c in eff(api)} == {("TRAINER2", False), ("TRAINER3", True)}


def test_a_coach_who_is_not_at_work_then_comes_last_with_a_warning(api):  # noqa: F811
    """TRAINER2 has no classes but does not work on Tuesdays: offered after TRAINER3, with the reason. Longer tournaments count their length."""
    from datetime import date as day

    from app.engine_v2.handover import suggest
    from app.engine_v2.reschedule import options
    from tests.test_parallel_classes import staff
    game = with_a_tournament(api)
    away = next(dict(c) for c in staff() if c["coach_name"] == "TRAINER2")
    save_single_coach_db(dict(away, tue_max=0, availability={d: h for d, h in away["availability"].items() if d != "Tuesday"}))
    from tests.test_days_off_and_tournaments import change_document
    change_document(lambda doc: None)                           # (the engine reads the coach's hours again)
    offer = suggest([{"class_id": game["class_id"], "date": TUE}], today=day(2030, 2, 25))["classes"][0]["candidates"]
    assert [(c["coach"], bool(c["warnings"])) for c in offer] == [("TRAINER3", False), ("TRAINER2", True)]
    assert offer[1]["warnings"][0]["save_rule"] == "Coach Working Window"
    start = next(s for s in options(TUE[:7], game["class_id"], TUE, today=day(2030, 2, 25))["starts"] if any(c["current"] for c in s["coaches"]))
    cells = [c for c in start["coaches"] if not c["current"]]
    assert [c["coach"] for c in cells] == ["TRAINER3", "TRAINER2"] and cells[1]["notes"] and not cells[0]["notes"]


# ─────────────────────────── repairs after the second review (2026-12-24) ───────────────────────────

def apply(api, month, cls, action, **more):  # noqa: F811
    r = api.post("/api/schedule/exception/apply", json={
        "month": month, "date": cls["date"], "time_slot": cls["time_slot"], "coach_name": cls["coach_name"], "class_id": cls["class_id"],
        "class_key": f"{cls['date']}||{cls['time_slot']}||{cls['coach_name']}", "action_type": action, "affected_student_ids": cls["student_ids"],
        "student_ids": cls["student_ids"], "before": cls, "after": {}, "subtype": "manual", "reason": "Test", "created_by": "Admin", **more})
    assert r.status_code == 200, r.text


def on_that_sunday(api, month="2030-04"):  # noqa: F811
    return {"-".join(c["tournament"]["levels"]): c for c in games(eff(api, month)) if c["date"] == APRIL[1]}


def without_three_and_four(month, joins=None):
    """Built again: Levels 3 + 4 have too few players that Sunday; 5 + 6 is there, now with the first one's coach (joins: with this player)."""
    base = get_active_baseline_db(month)
    day = [c for c in games(base["classes_data"]) if c["date"] == APRIL[1]]
    old = next(c for c in day if "Level 3" in c["tournament"]["levels"])
    other = next(c for c in day if c is not old)
    base["classes_data"].remove(old)
    other["coach_name"], other["time_slot"] = old["coach_name"], old["time_slot"]
    if joins:
        other["student_ids"], other["student_names"] = other["student_ids"] + [joins], other["student_names"] + ["Moved Up"]
    save_baseline_db(base)


@pytest.mark.parametrize("action", ["delete", "edit", "remove_student", "add_student"])
@pytest.mark.parametrize("joins", [False, True])
def test_a_change_never_lands_on_another_tournament(api, action, joins):  # noqa: F811
    """The 3 + 4 tournament an admin changed is not built any more. 5 + 6 of that day is left alone: also with the same coach and time, and
    also when one of the players moved up into it. The change is reported (a cancelled one has nothing left to do)."""
    from app.engine.effective_schedule_service import get_effective_schedule
    ids = academy_of(api, 3, 3, 4, 5, 5, 6)
    build_month(api, "2030-04")
    mine = on_that_sunday(api)["Level 3-Level 4"]
    who_ = [ids[0]] if action == "remove_student" else [ids[3]] if action == "add_student" else mine["student_ids"]
    free = next(c for c in ("TRAINER1", "TRAINER2", "TRAINER3") if c not in {g["coach_name"] for g in on_that_sunday(api).values()})
    if action == "add_student":
        apply(api, "2030-04", mine, "remove_student", affected_student_ids=[ids[0]])
        who_ = [ids[0]]
    apply(api, "2030-04", mine, action, affected_student_ids=who_, after=dict(mine, coach_name=free) if action == "edit" else {})
    without_three_and_four("2030-04", ids[0] if joins else None)
    left = [c for c in eff(api, "2030-04") if c["date"] == APRIL[1]]
    assert [sorted(c["student_ids"]) for c in left] == [sorted(ids[3:] + ([ids[0]] if joins else []))]
    assert left[0]["tournament"]["levels"] == ["Level 5", "Level 6"] and not left[0].get("exception_metadata")
    assert bool(get_effective_schedule("2030-04")["unmatched_change_ids"]) == (action != "delete")


def test_another_coach_keeps_the_players_of_the_next_build(api):  # noqa: F811
    """Only the coach was changed: somebody who joins the academy later plays too, and somebody who moved up does not come back."""
    ids = academy_of(api, 3, 3, 4, 4)
    build_month(api, "2030-04")
    game = on_that_sunday(api)["Level 3-Level 4"]
    r = api.post("/api/schedule/reassign-batch-coach", json={"month": "2030-04", "new_coach_name": "TRAINER3", "class_ids": [game["class_id"]]})
    assert r.status_code == 200, r.text
    base = get_active_baseline_db("2030-04")
    again = next(c for c in games(base["classes_data"]) if c["class_id"] == game["class_id"])
    keep = [s for s in again["student_ids"] if s != ids[0]]
    from app.storage.database import load_master_data_db, save_single_student_db
    save_single_student_db(dict(next(s for s in load_master_data_db()["students"] if s["student_id"] == ids[1]), student_id="PUPIL_NEW", student_name="Pupil New"))
    again["student_ids"], again["student_names"] = keep + ["PUPIL_NEW"], keep + ["Pupil New"]
    save_baseline_db(base)
    now = on_that_sunday(api)["Level 3-Level 4"]
    assert now["coach_name"] == "TRAINER3" and sorted(now["student_ids"]) == sorted(keep + ["PUPIL_NEW"])


def test_the_check_and_the_save_agree_about_a_second_guest(api):  # noqa: F811
    """A Level 6 guest is in with a reason. Adding a Level 7 one is a new break: the check has to ask for a reason, as the save does."""
    from app.storage.database import save_single_student_db
    from tests.test_parallel_classes import pupils
    game = with_a_tournament(api)
    guests = [dict(pupils(1, first=80 + n, level=n)[0]) for n in (6, 7)]
    for g in guests:
        save_single_student_db(g)
    ids = game["student_ids"]
    join = lambda g, have, **more: {**by_hand_class(TUE, "08:00 PM", "TRAINER1", [g["student_id"]]), "action_type": "add_student", "class_id": game["class_id"],
                                    "after": {}, "student_ids": have + [g["student_id"]], **more}
    saved = api.post("/api/schedule/exception/apply", json=join(guests[0], ids, violated_rules=[{"rule_name": "Tournament Across Levels"}], reason="Guest"))
    assert saved.status_code == 200, saved.text
    second = join(guests[1], ids + [guests[0]["student_id"]])
    check = api.post("/api/schedule/exception/validate", json=second).json()
    broken = [v for v in check["violations"] if v["rule_name"] == "Tournament Across Levels"]
    assert api.post("/api/schedule/exception/apply", json=second).status_code == 400, "not saved without a reason"
    assert broken and not broken[0].get("pre_existing")
    # …and what was there before the change stays "already like this"
    same = api.post("/api/schedule/exception/validate", json=join(guests[0], ids)).json()
    assert all(v.get("pre_existing") for v in same["violations"] if v["rule_name"] == "Tournament Across Levels")


def test_a_reason_about_a_coach_stays_with_that_coach(api):  # noqa: F811
    """Saved with a reason for TRAINER2; the tournament then goes to TRAINER3: the reason says nothing about TRAINER3. Other rules keep no coach."""
    from app.engine.validator import _said_for
    game = with_a_tournament(api)
    both = [{"rule_name": "Coach Working Window"}, {"rule_name": "Tournament Across Levels"}]
    apply(api, TUE[:7], game, "edit", after=dict(game, coach_name="TRAINER2"), violated_rules=both, reason="Asked and agreed")
    cup = lambda: next(c for c in eff(api) if c.get("tournament"))
    now = cup()
    said = {a["rule_name"]: a for a in now["allowed_rules"]}
    assert said["Coach Working Window"]["coach"] == "TRAINER2" and "coach" not in said["Tournament Across Levels"]
    assert _said_for("coach_window", said["Coach Working Window"], now)
    apply(api, TUE[:7], now, "edit", after=dict(now, coach_name="TRAINER3"))
    later = cup()
    assert later["coach_name"] == "TRAINER3" and not any(_said_for("coach_window", a, later) for a in later["allowed_rules"] if a.get("coach"))

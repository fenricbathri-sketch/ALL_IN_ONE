"""
Class kind and the whole-schedule rule check (app/engine/validator.py; docs/features/15_class_kind.md §6, Q130). What the owner's
rule allows is never a finding (it would show "Validation Failed" on the schedule and in the Excel file):

  * a tournament may hold every one of its own levels (a Sunday pair, a grand tournament);
  * a regular class and a tournament on one day stand together when not at the same time;
  * an extra tournament never uses a class of the month.
  * any coach may run a tournament, whatever level they teach (owner 2026-12-24);
  * a student an admin put into another level's tournament with a reason is information, on that day only.
What the rule does not allow is still found.
All data is made up.
"""
from datetime import date, timedelta

import pytest

from app.clevermate_config import build_clevermate_config
from app.engine.validator import collect_schedule_findings, execute_transactional_mutation
from tests import made_up_academy as academy
from tests.test_absolute_v3_rules import fresh_db  # noqa: F401
from tests.test_class_kind import by_hand, new_class
from tests.test_clevermate_profile import DAYS, cm, coach  # noqa: F401
from tests.test_parallel_classes import TUE, api, install, pods, pupils  # noqa: F401

MONDAY = "2027-02-08"
SUNDAY = "2027-02-07"
FEBRUARY = [date(2027, 2, 1) + timedelta(days=n) for n in range(28)]
# 3&4 → 3, 5&6 → 5, 7&8 → 7, 9&10 → 9; the other levels don't play (as migration 250000 writes it)
PAIRS = {**{n: {"tournament_group": n if n % 2 else n - 1} for n in range(3, 11)}, **{n: {"tournament_day": "none"} for n in (1, 2, 11, 12)}}


def everybody():
    """Three coaches who may teach every level, so only the rule under test can be broken."""
    return [coach(f"TRAINER{n}", {f"Level {k}": n for k in range(1, 13)}, caps=(8,) * 7, monthly_max=200) for n in (1, 2, 3)]


def config_of(staff):
    doc = academy.document(levels=PAIRS)
    doc["tournaments"].update(mode="automatic", coordinator_profile_id=None)
    return build_clevermate_config(doc, staff)


def kid(n, level, **extra):
    return academy.pupil(n, level, "M", DAYS, **extra)


def lesson(cid, day, start, who, kids, tournament=None):
    c = {"class_id": cid, "date": day, "day": date.fromisoformat(day).strftime("%A"), "time_slot": start, "coach_name": who,
         "student_ids": [k["student_id"] for k in kids], "batch_type": "M", "student_level": "MIXED"}
    return dict(c, tournament=tournament, is_tournament=True) if tournament else c


def sunday(*levels):
    return {"kind": "sunday", "label": "Sunday Tournament", "levels": [f"Level {n}" for n in levels], "duration_minutes": 60}


def month(classes):
    return {"scheduled_classes": classes, "start_date": "2027-02-01", "end_date": "2027-02-28"}


def found(cm, classes, kids, staff=None):  # noqa: F811
    staff = staff or everybody()
    return collect_schedule_findings(month(classes), kids, staff, cm(config_of(staff)))


def rules(findings):
    return sorted({f["rule"] for f in findings})


# ─────────────────────────── levels together ───────────────────────────

@pytest.mark.parametrize("day, start, levels, tournament", [
    (SUNDAY, "10:00 AM", (5, 6), sunday(5, 6)),                                    # the pair the engine builds
    (SUNDAY, "10:00 AM", (9, 10), {"kind": "sunday", "label": "Sunday Tournament"}),   # no levels of its own: the academy's group
    (MONDAY, "07:00 PM", (3, 4), by_hand([3, 4])),
    (MONDAY, "07:00 PM", (3, 6), {"kind": "grand", "label": "Grand", "levels": [f"Level {n}" for n in (3, 4, 5, 6)], "duration_minutes": 60})])
def test_a_tournament_may_hold_its_own_levels(cm, day, start, levels, tournament):  # noqa: F811
    kids = [kid(n, level) for n, level in enumerate(levels, 1)]
    assert found(cm, [lesson("T", day, start, "TRAINER1", kids, tournament)], kids) == []


@pytest.mark.parametrize("levels, tournament", [
    ((5, 6), None),                                              # a regular class
    ((5, 6, 9), by_hand([5, 6])),                                # one student of another level
    ((9, 9), by_hand([5, 6])),                                   # only students of another level
    ((6, 7), {"kind": "sunday", "label": "Sunday Tournament"})])     # two groups of the academy
def test_other_levels_together_are_still_found(cm, levels, tournament):  # noqa: F811
    kids = [kid(n, level) for n, level in enumerate(levels, 1)]
    f = found(cm, [lesson("T", MONDAY, "07:00 PM", "TRAINER1", kids, tournament)], kids)
    assert rules(f) == ["level_mix"]
    if tournament and tournament.get("levels"):
        assert "Level 9 students" in f[0]["message"] and "one step apart" not in f[0]["message"], "it says what is wrong with a tournament"


def test_an_admin_chooses_day_time_coach_and_batch_types_of_a_tournament(cm):  # noqa: F811
    """As the rule book: a day a student is not free, a time without classes, outside the coach's hours and above their classes a
    day, a Private student too."""
    staff = [coach("TRAINER1", {f"Level {k}": 1 for k in range(1, 13)}, general={"Monday": ["18:00-21:00"]}, caps=(1,) * 7, monthly_max=200)]
    kids = [academy.pupil(1, 5, "M", ["Tuesday"]), academy.pupil(2, 6, "SOLO", DAYS)]
    classes = lambda t: [lesson("A", MONDAY, "06:00 PM", "TRAINER1", [kid(3, 5)]), lesson("T", MONDAY, "04:15 PM", "TRAINER1", kids, t)]
    check = lambda t: rules(found(cm, classes(t), kids + [kid(3, 5)], staff))
    assert check(by_hand([5, 6])) == []
    everything = {"availability", "batch_type", "slot", "coach_window", "coach_daily_cap"}
    assert everything <= set(check(None)), "a regular class is held to all of them"
    assert everything <= set(check(sunday(5, 6))), "and so is the engine's own tournament"


# ─────────────────────────── one day, and the month's count ───────────────────────────

def test_a_regular_class_and_a_tournament_on_one_day_are_no_finding(cm):  # noqa: F811
    kids = [kid(1, 5), kid(2, 5)]
    regular = lesson("R", MONDAY, "05:00 PM", "TRAINER1", kids)
    assert found(cm, [regular, lesson("T", MONDAY, "07:00 PM", "TRAINER2", kids, by_hand([5, 6]))], kids) == []


@pytest.mark.parametrize("start, first, second", [
    ("05:00 PM", None, by_hand([5, 6])), ("07:00 PM", None, None), ("07:00 PM", by_hand([5, 6]), by_hand([5, 6]))])
def test_a_real_double_booking_is_still_found(cm, start, first, second):  # noqa: F811
    kids = [kid(1, 5), kid(2, 5)]
    f = found(cm, [lesson("A", MONDAY, "05:00 PM", "TRAINER1", kids, first), lesson("B", MONDAY, start, "TRAINER2", kids, second)], kids)
    assert rules(f) == ["daily"] and {x["value"] for x in f} == {2}


def test_an_extra_tournament_does_not_make_a_double_booking_worse(cm):  # noqa: F811
    """Two regular classes on one day were there before: adding a tournament later that day must not be refused for them."""
    kids = [kid(1, 5), kid(2, 5)]
    two = [lesson("A", MONDAY, "05:00 PM", "TRAINER1", kids), lesson("B", MONDAY, "06:00 PM", "TRAINER2", kids)]
    tournament = lesson("T", MONDAY, "08:00 PM", "TRAINER3", kids, by_hand([5, 6]))
    f = [x for x in found(cm, two + [tournament], kids) if x["rule"] == "daily"]
    assert [(x["value"], x["class_indexes"]) for x in f] == [(2, [0, 1])] * 2
    before = {**month(list(two)), "unscheduled_records": []}
    after = execute_transactional_mutation(before, kids, everybody(), config_of(everybody()), lambda s: s["scheduled_classes"].append(tournament))
    assert len(after["scheduled_classes"]) == 3


@pytest.mark.parametrize("tournament, over", [(by_hand([5, 6]), False), (dict(by_hand([5, 6]), extra=False), True), (None, True)])
def test_only_an_extra_tournament_leaves_the_months_count_alone(cm, tournament, over):  # noqa: F811
    kids = [kid(1, 5, required_classes=1), kid(2, 5, required_classes=1)]
    f = found(cm, [lesson("A", MONDAY, "05:00 PM", "TRAINER1", kids), lesson("B", "2027-02-10", "05:00 PM", "TRAINER1", kids, tournament)], kids)
    assert rules(f) == (["quota"] if over else []) and all(x["value"] == 2 for x in f)


def test_a_make_up_seat_in_an_extra_tournament_counts_as_before(cm):  # noqa: F811
    kids = [kid(1, 5, required_classes=1), kid(2, 5, required_classes=1)]
    make_up = dict(lesson("B", "2027-02-10", "05:00 PM", "TRAINER1", kids, by_hand([5, 6])), compensation_for={kids[0]["student_id"]: "2027-02-03"})
    f = found(cm, [lesson("A", MONDAY, "05:00 PM", "TRAINER1", kids), make_up], kids)
    assert [x["key"] for x in f] == [("quota", kids[0]["student_id"])]


# ─────────────────────────── who runs a tournament (owner 2026-12-24: any coach; who takes it: tests/test_tournament_coach.py) ───────

@pytest.mark.parametrize("tournament", [sunday(9, 10), by_hand([9, 10]), {"kind": "grand", "label": "Grand", "levels": ["Level 9", "Level 10"], "duration_minutes": 60}])
def test_any_coach_may_run_a_tournament(cm, tournament):  # noqa: F811
    """THREE teaches Level 3 only: no finding for a tournament, still one for a regular class."""
    staff = [coach("THREE", {"Level 3": 1}, caps=(8,) * 7, monthly_max=200)]
    kids = [kid(1, 9), kid(2, 10)]
    assert found(cm, [lesson("T", SUNDAY, "10:00 AM", "THREE", kids, tournament)], kids, staff) == []
    assert "qualification" in rules(found(cm, [lesson("R", MONDAY, "05:00 PM", "THREE", kids)], kids, staff))
    assert rules(found(cm, [lesson("T", SUNDAY, "10:00 AM", "NOBODY", kids, tournament)], kids, staff)) == ["unknown_coach"], "but a coach of the academy"


def test_the_rule_book_does_not_ask_for_the_coachs_levels_either(cm):  # noqa: F811
    from app.engine.rule_engine import get_coach_reference, validate_all_rules_for_occurrence
    staff = [coach("THREE", {"Level 3": 1}, caps=(8,) * 7, monthly_max=200)]
    cfg = cm(config_of(staff))
    kids = [kid(1, 9), kid(2, 10)]
    said = lambda t: [v["rule_name"] for v in validate_all_rules_for_occurrence(lesson("T", SUNDAY, "10:00 AM", "THREE", kids, t), [], {k["student_id"]: k for k in kids},
                                                                               get_coach_reference(cfg), is_tournament=bool(t), config=cfg)]
    assert not [n for n in said(sunday(9, 10)) if "Coach" in n]
    assert "Coach Qualification Mismatch" in said(None)
    cfg.tournament_rules.excluded_coaches = ["THREE"]
    assert "Tournament Coach Restriction" in said(sunday(9, 10)), "the academy's own setting still counts"


def test_a_coordinator_may_run_a_tournament_but_no_regular_class(cm):  # noqa: F811
    staff = everybody()
    cfg = cm(config_of(staff))
    cfg.non_teaching_staff = ["HEAD"]
    kids = [kid(1, 5), kid(2, 5)]
    check = lambda t: rules(collect_schedule_findings(month([lesson("T", MONDAY, "07:00 PM", "HEAD", kids, t)]), kids, staff, cfg))
    assert check(by_hand([5, 6])) == [] and check(None) == ["coordinator"]


# ─────────────────────────── through the API: saved by the admin, then the schedule's own check ───────────────────────────

def verdict(api):  # noqa: F811
    r = api.get("/api/schedule/latest/validate", params={"month": TUE[:7]})
    assert r.status_code == 200, r.text
    return r.json()


def test_the_schedule_stays_valid_with_a_tournament_by_hand(api):  # noqa: F811
    students, classes = pods(1)
    install(students, classes)
    sids = [s["student_id"] for s in students]
    before = verdict(api)["violations"]
    r = api.post("/api/schedule/exception/apply", json=new_class(TUE, "08:00 PM", "TRAINER2", sids, tournament=by_hand([3, 4])))
    assert r.status_code == 200, r.text
    assert verdict(api)["violations"] == before


def test_an_admins_tournament_is_not_refused_for_its_coach(api):  # noqa: F811
    """TRAINER3 teaches Level 5 only, and any coach may run a tournament: saved, and the check has nothing to say."""
    from app.storage.database import save_single_student_db
    students, classes = pods(1)
    install(students, classes)
    sids = [s["student_id"] for s in students]
    regular = api.post("/api/schedule/exception/apply", json=new_class("2030-03-06", "08:00 PM", "TRAINER3", sids))
    assert regular.status_code == 400 and "not qualified" in regular.text, "a regular class is refused as before"
    r = api.post("/api/schedule/exception/apply", json=new_class(TUE, "08:00 PM", "TRAINER3", sids, tournament=by_hand([3, 4])))
    assert r.status_code == 200, r.text
    assert not [v for v in verdict(api)["violations"] if "Qualification" in v]
    # …also when a student joins it later (the class already is a tournament)
    tid = next(c["class_id"] for c in api.get("/api/effective-schedule", params={"month": TUE[:7]}).json()["scheduled_classes"] if c.get("is_tournament"))
    more = pupils(1, first=90)[0]
    save_single_student_db(more)
    join = dict(new_class(TUE, "08:00 PM", "TRAINER3", [more["student_id"]]), action_type="add_student", class_id=tid, after={})
    r = api.post("/api/schedule/exception/apply", json=join)
    assert r.status_code == 200, r.text
    # A regular class does not become one by saying so: only the stored class counts when a student joins
    fake = dict(join, action_type="add_student", class_id=f"CLS_{TUE}_TRAINER1_A", after={"tournament": by_hand([3, 4])})
    r = api.post("/api/schedule/exception/apply", json=fake)
    assert r.status_code == 400 and "not qualified" in r.text
    unknown = api.post("/api/schedule/exception/apply", json=new_class("2030-03-07", "08:00 PM", "NOBODY", sids, tournament=by_hand([3, 4])))
    assert unknown.status_code == 400


# ─────────────────────────── a one-day exception is information, not a violation (owner 2026-12-24) ───────────────────────────

ACROSS = [{"rule_name": "Tournament Across Levels", "severity": "hard"}]


def by_admin(sids, violated, reason, **more):
    p = new_class(TUE, "08:00 PM", "TRAINER2", sids, tournament=by_hand([3, 4]))
    return dict(p, violated_rules=violated, reason=reason, **more)


def test_a_student_of_another_level_saved_with_a_reason_is_information(api):  # noqa: F811
    from app.storage.database import save_single_student_db
    students, classes = pods(1)
    install(students, classes)
    guest = dict(pupils(1, first=90, level=7)[0])
    save_single_student_db(guest)
    before = verdict(api)
    assert before["information"] == [] and before["information_count"] == 0
    sids = [s["student_id"] for s in students] + [guest["student_id"]]
    r = api.post("/api/schedule/exception/apply", json=by_admin(sids, ACROSS, "Practice before the state event"))
    assert r.status_code == 200, r.text
    after = verdict(api)
    assert after["violations"] == before["violations"] and after["is_valid"] == before["is_valid"]
    assert after["information_count"] == 1
    assert "Level 7" in after["information"][0] and "Practice before the state event" in after["information"][0]
    # a later change of the same class does not lose it
    tid = next(c["class_id"] for c in api.get("/api/effective-schedule", params={"month": TUE[:7]}).json()["scheduled_classes"] if c.get("is_tournament"))
    more = pupils(1, first=91)[0]
    save_single_student_db(more)
    join = dict(new_class(TUE, "08:00 PM", "TRAINER2", [more["student_id"]]), action_type="add_student", class_id=tid, after={}, reason="Joins too")
    assert api.post("/api/schedule/exception/apply", json=join).status_code == 200
    again = verdict(api)
    assert again["violations"] == before["violations"] and again["information"] == after["information"]


def test_without_a_reason_or_for_somebody_else_it_stays_a_violation(cm):  # noqa: F811
    kids = [kid(1, 3), kid(2, 4), kid(3, 7), kid(4, 8)]
    ok = {"rule_name": "Tournament Across Levels", "reason": "Guest"}
    game = lambda allowed, who=kids[:3]: dict(lesson("T", MONDAY, "07:00 PM", "TRAINER1", who, by_hand([3, 4])), allowed_rules=allowed)
    check = lambda c: [(f["rule"], f["information"]) for f in found(cm, [c], kids)]
    guest = [dict(ok, student_ids=[kids[2]["student_id"]])]
    assert check(game([])) == [("level_mix", False)]
    assert check(game([dict(guest[0], reason=" ")])) == [("level_mix", False)], "a reason is needed"
    assert check(game([dict(guest[0], rule_name="Tournament Maximum Capacity (20)")])) == [("level_mix", False)], "another rule"
    assert check(game(guest)) == [("level_mix", True)]
    assert check(game(guest, kids)) == [("level_mix", False)], "a second guest without a reason"
    # a regular class is held to its own rules as before
    regular = dict(lesson("R", MONDAY, "07:00 PM", "TRAINER1", kids[:3]), allowed_rules=guest)
    assert ("level_mix", False) in check(regular)


def test_information_never_refuses_another_change(cm):  # noqa: F811
    kids = [kid(1, 3), kid(2, 4), kid(3, 7)]
    game = dict(lesson("T", MONDAY, "07:00 PM", "TRAINER1", kids, by_hand([3, 4])),
                allowed_rules=[{"rule_name": "Tournament Across Levels", "reason": "Guest", "student_ids": [kids[2]["student_id"]]}])
    before = {**month([]), "unscheduled_records": []}
    after = execute_transactional_mutation(before, kids, everybody(), config_of(everybody()), lambda s: s["scheduled_classes"].append(game))
    assert len(after["scheduled_classes"]) == 1


def test_the_excel_file_lists_information_apart(api):  # noqa: F811
    """The file is not marked as failed for it, and still says it."""
    import io

    import openpyxl

    from app.storage.database import save_single_student_db
    students, classes = pods(1)
    install(students, classes)
    guest = dict(pupils(1, first=90, level=7)[0])
    save_single_student_db(guest)
    file = lambda: openpyxl.load_workbook(io.BytesIO(api.get("/api/schedule/latest/export-monthly-excel", params={"month": TUE[:7]}).content))
    before = file().sheetnames
    assert api.post("/api/schedule/exception/apply", json=by_admin([students[0]["student_id"], guest["student_id"]], ACROSS, "Practice for the state event")).status_code == 200
    book = file()
    assert book.sheetnames == before + ["INFORMATION"]
    assert "Practice for the state event" in book["INFORMATION"]["A3"].value


# ─────────────────────────── information is only for what was said (repairs of 2026-12-24) ───────────────────────────

def test_a_reason_or_the_excel_excuses_only_itself(cm):  # noqa: F811
    """TRAINER1 works on Sundays 9:00–12:00, at most one class. Hours and most classes a day are information only for the tournament, coach, day
    and start the academy decided; a class more that day is a violation as always."""
    hours = {**{d: ["17:00-21:00"] for d in DAYS[:6]}, "Sunday": ["09:00-12:00"]}
    staff = [coach(f"TRAINER{n}", {"Level 3": n}, general=hours, caps=(4, 4, 4, 4, 4, 4, 1)) for n in (1, 2)]
    kids = [kid(n, 3) for n in range(1, 7)]
    written = {**by_hand([3, 4]), "kind": "sunday", "excel": {"coach": "TRAINER1", "time_slot": "10:00 AM"}}
    game = lambda at="10:00 AM", who="TRAINER1", t=written, **more: dict(lesson("T", SUNDAY, at, who, kids[:3], t), **more)
    second = lambda at="11:00 AM": dict(lesson("R", SUNDAY, at, "TRAINER1", kids[3:]))
    check = lambda *rows: {(f["rule"], f["information"]) for f in found(cm, list(rows), kids, staff) if f["rule"].startswith("coach_")}
    late = "02:00 PM"
    assert check(game()) == set()
    assert check(game(at=late)) == {("coach_window", False)}, "the Excel says 10:00"
    assert check(game(), second()) == {("coach_daily_cap", False)}, "the Excel has one class that day"
    said = lambda coach="TRAINER1", at=late, rule="Coach Working Window": [{"rule_name": rule, "reason": "Asked", "student_ids": [], "coach": coach, "date": SUNDAY, "time_slot": at}]
    plain = {**by_hand([3, 4]), "kind": "sunday"}
    assert check(game(at=late, t=plain, allowed_rules=said())) == {("coach_window", True)}
    assert check(game(at=late, t=plain, who="TRAINER2", allowed_rules=said())) == {("coach_window", False)}, "said for another coach"
    assert check(game(at="03:00 PM", t=plain, allowed_rules=said())) == {("coach_window", False)}, "said for another start"
    # At the most classes of the day, and one tournament more with a reason: information. A third class nobody allowed: a violation
    more = said(at="10:00 AM", rule="Coach Daily Class Limit")
    assert check(game(t=plain, allowed_rules=more), second()) == {("coach_daily_cap", True)}
    assert check(game(t=plain, allowed_rules=more), second(), dict(second("09:00 AM"), class_id="R2", student_ids=[])) == {("coach_daily_cap", False)}

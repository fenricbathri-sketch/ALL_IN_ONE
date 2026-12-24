"""
Class kind: Regular class or Tournament (owner master rule 2026-12-23, docs/features/15_class_kind.md).

  * a tournament on a day the student keeps a regular class is EXTRA: both stand, unless they are at the same time;
  * two regular classes (or two tournaments) on one day need the admin's reason (Q134); at one time they are always refused;
  * a student placed outside a tournament's own levels breaks "Tournament Across Levels": hard, overridable with a reason;
  * an extra tournament never counts in the month's classes the engine plans against.
All data is made up.
"""
import pytest

from app.clevermate_config import build_clevermate_config
from app.config import main_batch_type
from app.engine.rule_engine import is_overridable, validate_all_rules_for_occurrence
from tests import made_up_academy as academy

DAY = "2027-02-07"          # a Sunday
MONDAY = "2027-02-08"


def config():
    return build_clevermate_config(academy.document(), academy.coaches())


def pupil(sid, level):
    return {"student_id": sid, "student_name": f"Pupil {sid}", "student_level": f"Level {level}", "batch_type": "M",
            "required_classes": 8}


def lesson(cid, date, start, coach, sids, level=3, tournament=None):
    c = {"class_id": cid, "date": date, "time_slot": start, "coach_name": coach, "student_level": f"Level {level}",
         "student_ids": list(sids)}
    if tournament:
        c["tournament"] = tournament
        c["is_tournament"] = True
    return c


def by_hand(levels, minutes=60):
    return {"kind": "by_hand", "label": "Tournament", "levels": [f"Level {n}" for n in levels], "duration_minutes": minutes,
            "extra": True}


def rules_broken(cls, others, pupils, cfg):
    cls = dict(cls, batch_type=main_batch_type(cfg))
    found = validate_all_rules_for_occurrence(cls, others, {p["student_id"]: p for p in pupils}, {},
                                              is_tournament=bool(cls.get("tournament")), config=cfg)
    return {v["rule_name"]: v for v in found if v["severity"] == "hard"}


# ─────────────────────────── a regular class and a tournament on one day ───────────────────────────

def test_a_tournament_on_a_day_with_a_regular_class_is_extra():
    cfg = config()
    kids = [pupil("A1", 3), pupil("A2", 3)]
    regular = lesson("CLS_R", MONDAY, "17:00", "TRAINER1", ["A1"])
    tourn = lesson("CLS_T", MONDAY, "19:00", "TRAINER2", ["A1", "A2"], tournament=by_hand([3, 4]))
    assert "One Class Per Student Per Day" not in rules_broken(tourn, [regular], kids, cfg)
    assert "One Class Per Student Per Day" not in rules_broken(regular, [tourn], kids, cfg), "and the other way round"


def test_a_regular_class_and_a_tournament_at_the_same_time_are_refused():
    cfg = config()
    kids = [pupil("A1", 3), pupil("A2", 3)]
    regular = lesson("CLS_R", MONDAY, "17:00", "TRAINER1", ["A1"])
    tourn = lesson("CLS_T", MONDAY, "17:30", "TRAINER2", ["A1", "A2"], tournament=by_hand([3, 4]))
    broken = rules_broken(tourn, [regular], kids, cfg)
    assert broken["One Class Per Student Per Day"]["overridable"] is False


@pytest.mark.parametrize("second", ["regular", "tournament"])
def test_two_of_a_kind_on_one_day_need_a_reason(second):
    cfg = config()
    kids = [pupil("A1", 3), pupil("A2", 3)]
    t = by_hand([3, 4])
    first = lesson("CLS_1", MONDAY, "17:00", "TRAINER1", ["A1"], tournament=t if second == "tournament" else None)
    other = lesson("CLS_2", MONDAY, "19:00", "TRAINER2", ["A1", "A2"], tournament=t if second == "tournament" else None)
    assert rules_broken(other, [first], kids, cfg)["One Class Per Student Per Day"]["overridable"] is True


# ─────────────────────────── the admin's override across levels (rule 7) ───────────────────────────

def test_a_student_outside_the_tournaments_levels_needs_a_reason():
    cfg = config()
    kids = [pupil("A1", 3), pupil("A2", 4), pupil("B1", 7)]
    tourn = lesson("CLS_T", DAY, "10:00", "TRAINER1", ["A1", "A2", "B1"], tournament=by_hand([3, 4]))
    broken = rules_broken(tourn, [], kids, cfg)
    assert "Tournament Across Levels" in broken, broken.keys()
    assert is_overridable(broken["Tournament Across Levels"]), "the admin may save it with a reason"
    assert "Pupil B1" in broken["Tournament Across Levels"]["reason"]


def test_the_tournaments_own_levels_need_no_reason():
    cfg = config()
    kids = [pupil("A1", 3), pupil("A2", 4)]
    tourn = lesson("CLS_T", DAY, "10:00", "TRAINER1", ["A1", "A2"], tournament=by_hand([3, 4]))
    assert "Tournament Across Levels" not in rules_broken(tourn, [], kids, cfg)


def test_a_grand_tournament_keeps_its_wide_groups():
    cfg = config()
    kids = [pupil("A1", 3), pupil("A2", 6)]
    grand = {"kind": "grand", "label": "Grand", "levels": ["Level 3", "Level 4", "Level 5", "Level 6"], "duration_minutes": 90}
    tourn = lesson("CLS_G", MONDAY, "19:00", "TRAINER1", ["A1", "A2"], tournament=grand)
    assert "Tournament Across Levels" not in rules_broken(tourn, [], kids, cfg)


def test_the_action_center_counts_two_of_a_kind_only():
    from app.outputs.attention_issues import schedule_rule_issues
    cfg = config()
    kids = {p["student_id"]: dict(p, batch_type=main_batch_type(cfg)) for p in (pupil("A1", 3), pupil("A2", 3))}
    regular = dict(lesson("CLS_R", MONDAY, "05:00 PM", "TRAINER1", ["A1"]), batch_type=main_batch_type(cfg))
    tourn = dict(lesson("CLS_T", MONDAY, "07:00 PM", "TRAINER2", ["A1", "A2"], tournament=by_hand([3, 4])), batch_type=main_batch_type(cfg))
    double = lambda classes: [i for i in schedule_rule_issues("2027-02", classes, kids, cfg) if i.get("category") == "STUDENT_DOUBLE_BOOKED"]
    assert not double([regular, tourn]), "a tournament is extra"
    assert double([regular, dict(tourn, time_slot="05:00 PM", tournament=None, is_tournament=False, class_id="CLS_2")])


# ─────────────────────────── through the engine's API: validate, apply, the effective schedule ───────────────────────────

from tests.test_parallel_classes import TUE, api, install, pods  # noqa: E402,F401
from tests.test_absolute_v3_rules import fresh_db  # noqa: E402,F401


def new_class(date, start, coach, sids, level="Level 3", tournament=None):
    after = {"date": date, "time_slot": start, "coach_name": coach, "student_level": level, "batch_type": "POD", "student_ids": sids}
    if tournament:
        after["tournament"] = tournament
    return {"month": date[:7], "date": date, "time_slot": start, "coach_name": coach, "class_key": f"{date}||{start}||{coach}",
            "action_type": "add", "affected_student_ids": sids, "student_level": level, "batch_type": "POD", "student_ids": sids,
            "before": None, "after": after, "subtype": "manual", "violated_rules": [], "reason": "New class added by hand"}


def check(api, p):
    body = {k: p[k] for k in ("month", "date", "time_slot", "coach_name", "student_level", "batch_type", "student_ids", "action_type")}
    if p["after"].get("tournament"):
        body.update(is_tournament=True, tournament=p["after"]["tournament"])
    r = api.post("/api/schedule/exception/validate", json=body)
    assert r.status_code == 200, r.text
    return {v["rule_name"] for v in r.json()["violations"] if v["severity"] == "hard"}


def test_a_tournament_by_hand_on_a_class_day_is_saved_as_a_tournament(api):  # noqa: F811
    from app.engine.month_count import counts_of
    students, classes = pods(1)
    install(students, classes)
    sids = [s["student_id"] for s in students]
    eff = lambda: api.get("/api/effective-schedule", params={"month": TUE[:7]}).json()
    before = {k: v["have"] for k, v in counts_of(eff()).items()}
    same_time = new_class(TUE, "06:00 PM", "TRAINER2", sids, tournament=by_hand([3, 4]))
    assert "One Class Per Student Per Day" in check(api, same_time), "never at the same time as their class"
    later = new_class(TUE, "08:00 PM", "TRAINER2", sids, tournament=by_hand([3, 4]))
    assert "One Class Per Student Per Day" not in check(api, later)
    r = api.post("/api/schedule/exception/apply", json=later)
    assert r.status_code == 200, r.text
    day = [c for c in eff()["scheduled_classes"] if c["date"] == TUE]
    assert sorted(bool(c.get("is_tournament")) for c in day) == [False, True], "the regular class stays; the tournament is extra"
    assert next(c for c in day if c.get("is_tournament"))["tournament"]["kind"] == "by_hand"
    assert {k: v["have"] for k, v in counts_of(eff()).items()} == before, "an extra tournament never uses a class of the month"


# ─────────────────────────── the Tournaments page: the plan, then the change set (apply-many) ───────────────────────────

def plan(api, start):
    r = api.post("/api/plans/tournament", json={"date": TUE, "levels": ["Level 3"], "start_time": start, "duration_minutes": 60,
                                                "coaches": ["TRAINER2"], "kind": "manual"})
    assert r.status_code == 200, r.text
    return r.json()["groups"][0]


def test_the_tournaments_page_keeps_the_regular_class(api):  # noqa: F811
    from app.engine.month_count import counts_of
    students, classes = pods(1)
    install(students, classes)
    sids = sorted(s["student_id"] for s in students)
    g = plan(api, "08:00 PM")
    assert sorted(r["student_id"] for r in g["convert"]) == sids and all(r["keeps"]["time_slot"] for r in g["convert"])
    assert not any("replaces" in r for r in g["convert"] + g["optional"]), "nobody gives up a class"
    same = plan(api, "06:00 PM")
    assert not same["convert"] and {r["why"][:30] for r in same["skipped"]} == {"Has a class at the same time ("}
    eff = lambda: api.get("/api/effective-schedule", params={"month": TUE[:7]}).json()
    before = {k: v["have"] for k, v in counts_of(eff()).items()}
    op = {"op": "add_class", "date": TUE, "start_time": "20:00", "coach": "TRAINER2", "student_ids": sids, "level": "Level 3",
          "batch_name": "Level 3 Tournament", "subtype": "manual", "reason": "Club cup",
          "tournament": {"kind": "manual", "label": "Level 3 Tournament", "levels": ["Level 3"], "duration_minutes": 60, "extra": True}}
    r = api.post("/api/exceptions/apply-many", json={"ops": [op], "tag": {"kind": "tournament"}})
    assert r.status_code == 200, r.text
    day = [c for c in eff()["scheduled_classes"] if c["date"] == TUE]
    assert sorted(bool(c.get("is_tournament")) for c in day) == [False, True]
    assert {k: v["have"] for k, v in counts_of(eff()).items()} == before

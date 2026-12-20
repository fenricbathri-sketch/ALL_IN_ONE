"""
A coach with several classes at the same time (build step 3, docs/features/14_dynamic_academy_config.md §2.5), through every path:
three Pod classes at once are allowed, the fourth never, and a one-on-one class is never doubled. The check itself:
test_coach_capacity.py. With "one class at a time" ON everything is as before (the golden snapshot and the other tests).

The made-up academy (made_up_academy.py: POD = 3–5 students, SOLO = one-on-one) with two coaches who may teach Level 3.
"""
import copy
import json
from collections import defaultdict

import pytest

from app.clevermate_config import build_clevermate_config
from app.engine.rule_engine import parse_time_to_minutes
from tests import made_up_academy as academy
from tests.test_absolute_v3_rules import fresh_db, klass  # noqa: F401
from tests.test_clevermate_profile import DAYS, cm, coach  # noqa: F401
from tests.test_h5_events import MONTH, NOW, apply, eff
from tests.test_h5_events import install as save_month
from tests.test_levels_and_types import build

SIX = 18 * 60
TUESDAYS = ["2030-03-05", "2030-03-12", "2030-03-19", "2030-03-26"]
TUE = TUESDAYS[0]
ONE_HOUR = {d: ["18:00-19:00"] for d in DAYS[:6]}


def staff(hours=None, caps=(8,) * 7):
    """TRAINER1 and TRAINER2 teach Level 3 and 4 (TRAINER2 second), TRAINER3 only Level 5."""
    return [coach(f"TRAINER{n}", levels, general=hours, caps=caps, monthly_max=200)
            for n, levels in ((1, {"Level 3": 1, "Level 4": 1}), (2, {"Level 3": 2, "Level 4": 2}), (3, {"Level 5": 1}))]


def pupils(how_many, code="POD", level=3, first=1, days=DAYS[:6], **extra):
    return [academy.pupil(n, level, code, days, **extra) for n in range(first, first + how_many)]


def document(types=("P", "POD", "M"), rules=None, **scheduling):
    """The made-up academy with "one class at a time" OFF; `types` may run beside another class."""
    doc = academy.document(types={t: {"can_run_parallel": True} for t in types}, **scheduling)
    doc["coach_rules"] = {"one_class_at_a_time": False, "max_parallel_classes": 3, "max_students_at_once": None, "parallel_same_level_only": True, **(rules or {})}
    return doc


def month_of(cm, engine, people, coaches, types=("P", "POD", "M"), **rules):  # noqa: F811
    """One month built by an engine; the coaches' hours, caps and own rules come from their accounts."""
    res = build(cm(build_clevermate_config(document(types, rules), coaches)), people, engine, staff=coaches)
    assert res.accountability_passed
    return [c for c in res.scheduled_classes if not c.tournament]


def at_once(classes, minutes=60):
    """{(coach, date): the most classes at one minute, as lists} of a schedule's classes (dicts or models)."""
    rows = defaultdict(list)
    for c in classes:
        c = c if isinstance(c, dict) else c.model_dump()
        rows[(c["coach_name"], c["date"])].append((parse_time_to_minutes(c["time_slot"]), c))
    return {k: max(([c for s, c in v if s <= m < s + minutes] for m in {s for s, _ in v}), key=len) for k, v in rows.items()}


# ─────────────────────────── building a month, both engines ───────────────────────────

@pytest.mark.parametrize("engine", ["v1", "v2"])
def test_a_month_has_three_classes_at_once_and_never_a_fourth(cm, engine):  # noqa: F811
    """One coach, one hour a day, 32 Pod students who need more than there is: up to 3 classes of 5 a day, no more."""
    only, people, seats = staff(ONE_HOUR)[:1], pupils(32), {}
    for on, most in ((False, 3), (True, 1)):
        classes = month_of(cm, engine, people, only, one_class_at_a_time=on)
        busiest = at_once(classes)
        assert max(len(v) for v in busiest.values()) == most, {k: len(v) for k, v in busiest.items()}
        assert all(len(c.student_ids) <= 5 and c.batch_type == "POD" and c.time_slot == "06:00 PM" for c in classes)
        assert len({c.class_id for c in classes}) == len(classes)
        seats[on] = sum(len(c.student_ids) for c in classes)
    assert seats[True] == 24 * 5 and seats[False] >= 2.5 * seats[True], seats      # 24 days


@pytest.mark.parametrize("engine", ["v1", "v2"])
def test_one_on_one_is_never_beside_another_class(cm, engine):  # noqa: F811
    # one SOLO student: one-on-one students get the coach's hours first (owner 2026-12-20, question 120), so with 4 of them this one
    # coach would have no hour left for a POD class
    classes = month_of(cm, engine, pupils(10) + pupils(1, "SOLO", first=50), staff(ONE_HOUR)[:1], types=("P", "POD", "M", "SOLO"))
    groups = [[c["batch_type"] for c in v] for v in at_once(classes).values()]
    assert all("SOLO" not in g or len(g) == 1 for g in groups), groups
    assert ["SOLO"] in groups and ["POD", "POD"] in groups, groups


@pytest.mark.parametrize("engine", ["v1", "v2"])
@pytest.mark.parametrize("rules, own, most, students", [
    ({"max_students_at_once": 8}, {}, 3, 8),
    ({}, {"parallel_mode": "one_only"}, 1, 5),                                                   # this coach: one at a time
    ({}, {"parallel_mode": "parallel", "max_parallel_classes": 2}, 2, 10),
    ({"max_parallel_classes": 2}, {"parallel_mode": "parallel", "max_parallel_classes": 4, "max_students_at_once": 17}, 4, 17)])
def test_the_other_limits_hold_in_a_build(cm, engine, rules, own, most, students):  # noqa: F811
    groups = at_once(month_of(cm, engine, pupils(40), [dict(staff(ONE_HOUR)[0], **own)], **rules))
    sizes = {k: sum(len(c["student_ids"]) for c in v) for k, v in groups.items()}
    assert sizes and max(sizes.values()) == students and max(len(v) for v in groups.values()) <= most, sizes


@pytest.mark.parametrize("engine", ["v1", "v2"])
@pytest.mark.parametrize("same_level_only", [True, False])
def test_two_levels_at_once_only_when_the_academy_allows_it(cm, engine, same_level_only):  # noqa: F811
    """Three hours a week and two levels that need all three: one level at a time, or both beside each other."""
    hours = {d: ["18:00-19:00"] for d in ("Monday", "Wednesday", "Friday")}
    people = pupils(5, days=list(hours)) + pupils(5, level=4, first=40, days=list(hours))
    groups = at_once(month_of(cm, engine, people, staff(hours)[:1], parallel_same_level_only=same_level_only))
    assert len(groups) == 12 and {len({c["student_level"] for c in v}) for v in groups.values()} == {1 if same_level_only else 2}


def test_a_coachs_classes_in_a_row_count_a_time_once(cm):  # noqa: F811
    """Most 2 in a row: several classes at 5 PM and several at 6 PM are two in a row, and 7 PM stays free."""
    only = staff({d: ["17:00-20:00"] for d in DAYS[:6]})[:1]
    only[0]["max_in_a_row"] = 2
    per_day = defaultdict(list)
    for c in month_of(cm, "v2", pupils(40), only):
        per_day[c.date].append(c.time_slot)
    assert per_day and all(len(set(s)) <= 2 for s in per_day.values()), per_day
    assert max(len(s) for s in per_day.values()) > 3, "more than three classes, at two times"


# ─────────────────────────── the live schedule (a made-up academy behind the API) ───────────────────────────

@pytest.fixture
def api(fresh_db, monkeypatch):  # noqa: F811
    """The made-up academy with the switch OFF, TRAINER1–3, quota 4, the clock on 25 Feb 2030. api.setup(**rules) changes the rules."""
    from fastapi.testclient import TestClient
    import app.main as m
    from app.engine.suggestion_engine import ENGINE_SETTINGS
    from app.engine_v2 import waiting as W
    from app.storage.database import get_connection, save_single_coach_db
    monkeypatch.setenv("MK_FAKE_NOW", NOW)
    old, old_settings = m.CURRENT_CONFIG, copy.deepcopy(ENGINE_SETTINGS)

    def setup(types=("P", "POD", "M", "SOLO"), people=None, **rules):
        doc = document(types, rules, monthly_quota=4, quota_mode="fixed", pattern_source="latest_published")
        doc["tournaments"].update(mode="manual", every_sunday=False, coordinator_profile_id=None, coordinator_min_per_sunday=0, coordinator_max_per_sunday=0)
        conn = get_connection(fresh_db)
        conn.execute("INSERT OR REPLACE INTO active_metadata (key, value) VALUES ('clevermate_config', ?)", (json.dumps(doc),))
        conn.commit()
        conn.close()
        for c in people or staff():
            save_single_coach_db(dict(c))
        m.ensure_active_data()

    setup()
    W.sqlite_clear()
    client = TestClient(m.app)
    client.setup = setup
    yield client
    W.sqlite_clear()
    m.set_current_config(old)
    ENGINE_SETTINGS.clear()
    ENGINE_SETTINGS.update(old_settings)


def install(students, classes):
    import app.main as m
    save_month(students, classes)
    m.ensure_active_data()


def weekly(letter, members, slot="06:00 PM", who="TRAINER1", dates=TUESDAYS):
    """One weekly class; the letter makes its class ids (the engine's own ids end in _2, _3 for parallel classes)."""
    return [dict(klass(d, slot, who, members), class_id=f"CLS_{d}_{who}_{letter}") for d in dates]


def pods(how_many, each=3, start=1, **kw):
    """(students, classes): `how_many` parallel Pod classes on Tuesdays at 6 PM with TRAINER1."""
    groups = [pupils(each, first=start + 10 * n) for n in range(how_many)]
    return [s for g in groups for s in g], [c for n, g in enumerate(groups) for c in weekly("ABCD"[n], g, **kw)]


def new_class(sid, d=TUE, start="06:00 PM", who="TRAINER1"):
    return {"op": "add_class", "date": d, "start_time": start, "coach": who, "student_ids": [sid], "subtype": "normal_assignment", "reason": "Test"}


def on(api, d=TUE, who="TRAINER1"):
    return sorted(c["class_id"] for c in eff(api) if c["date"] == d and c["coach_name"] == who)


def test_parallel_classes_stay_apart_on_every_page(api):
    people, classes = pods(3)
    install(people, classes)
    assert on(api) == [f"CLS_{TUE}_TRAINER1_{x}" for x in "ABC"]
    ids = {c["class_id"]: c["student_ids"] for c in eff(api) if c["date"] == TUE}
    assert sorted(len(v) for v in ids.values()) == [3, 3, 3] and len({s for v in ids.values() for s in v}) == 9
    from app import main as m
    from app.outputs.attention_issues import schedule_rule_issues
    issues = schedule_rule_issues(MONTH, eff(api), {s["student_id"]: s for s in people}, m.CURRENT_CONFIG)
    assert not [i for i in issues if i["category"] == "COACH_OVERLAP"], issues


def test_four_at_once_is_reported(api):
    from app import main as m
    from app.outputs.attention_issues import schedule_rule_issues
    people, classes = pods(4)
    install(people, classes)
    issues = schedule_rule_issues(MONTH, eff(api), {s["student_id"]: s for s in people}, m.CURRENT_CONFIG)
    found = [i for i in issues if i["category"] == "COACH_OVERLAP"]
    assert len(found) == 1 and "already has 3 classes at the same time" in str(found[0]), found


@pytest.mark.parametrize("together", [True, False])
def test_saving_allows_the_third_class_and_refuses_the_fourth(api, together):
    """together = the fast check of several new classes at once; otherwise one request per class (the full check)."""
    people, classes = pods(1)
    extra = pupils(4, first=60)
    install(people + extra, classes)
    ops = [new_class(s["student_id"]) for s in extra]
    if together:
        bad = apply(api, ops[:3])
        assert bad.status_code == 400 and "Change 3 of 3" in bad.text and "already has 3 classes at the same time" in bad.text, bad.text
        assert len(on(api)) == 1, "nothing was saved"
        assert apply(api, ops[:2]).status_code == 200
    else:
        for op in ops[:2]:
            r = apply(api, [op])
            assert r.status_code == 200, r.text
        bad = apply(api, [ops[2]])
        assert bad.status_code == 400 and "already has 3 classes at the same time" in bad.text and "never be overridden" in bad.text, bad.text
    assert len(on(api)) == 3
    assert apply(api, [new_class(extra[3]["student_id"], start="07:00 PM")]).status_code == 200, "the next hour is free"


@pytest.mark.parametrize("together", [True, False])
def test_saving_never_doubles_a_one_on_one_class(api, together):
    people, classes = pods(1)
    solo, more = pupils(1, "SOLO", first=60), pupils(1, first=70)
    install(people + solo + more, classes)
    ops = [new_class(solo[0]["student_id"])] + ([new_class(more[0]["student_id"], start="08:00 PM")] if together else [])
    bad = apply(api, ops)
    assert bad.status_code == 400 and "can't run beside another one" in bad.text, bad.text
    ops = [new_class(solo[0]["student_id"], start="07:00 PM"), new_class(more[0]["student_id"], start="07:00 PM")]
    for batch in ([ops] if together else [ops[:1], ops[1:]]):
        last = apply(api, batch)
    assert last.status_code == 400 and "can't run beside another one" in last.text, last.text


def test_a_student_joins_only_while_the_coach_may_have_more_students_at_once(api):
    api.setup(max_students_at_once=7)
    people, classes = pods(2)
    extra = pupils(2, first=60)
    install(people + extra, classes)
    join = [{"op": "add_student", "class_id": f"CLS_{TUE}_TRAINER1_{x}", "month": MONTH, "date": TUE, "student_ids": [s["student_id"]],
             "subtype": "normal_assignment", "reason": "Test"} for x, s in zip("AB", extra)]
    bad = apply(api, join)
    assert bad.status_code == 400 and "Change 2 of 2" in bad.text and "more than 7 students" in bad.text, bad.text
    assert apply(api, join[:1]).status_code == 200
    bad = apply(api, join[1:])
    assert bad.status_code == 400 and "more than 7 students" in bad.text, bad.text


def test_the_switch_on_refuses_the_second_class(api):
    api.setup(one_class_at_a_time=True)
    people, classes = pods(1)
    extra = pupils(1, first=60)
    install(people + extra, classes)
    bad = apply(api, [new_class(extra[0]["student_id"])])
    assert bad.status_code == 400 and "already has a class" in bad.text, bad.text


def test_a_change_to_one_parallel_class_leaves_the_others(api):
    people, classes = pods(3)
    install(people, classes)
    b = f"CLS_{TUE}_TRAINER1_B"
    r = apply(api, [{"op": "move_class", "class_id": b, "month": MONTH, "date": TUE, "to_date": TUE, "to_start": "07:00 PM", "subtype": "reschedule", "reason": "Test"}])
    assert r.status_code == 200, r.text
    at = {c["class_id"]: (c["time_slot"], sorted(c["student_ids"])) for c in eff(api) if c["date"] == TUE}
    assert [at[f"CLS_{TUE}_TRAINER1_{x}"][0] for x in "ABC"] == ["06:00 PM", "07:00 PM", "06:00 PM"]
    back = apply(api, [{"op": "move_class", "class_id": b, "month": MONTH, "date": TUE, "to_date": TUE, "to_start": "06:00 PM", "subtype": "reschedule", "reason": "Test"}])
    assert back.status_code == 200 and len(on(api)) == 3, back.text
    gone = apply(api, [{"op": "delete_class", "class_id": b, "month": MONTH, "date": TUE, "subtype": "manual", "reason": "Test"}])
    assert gone.status_code == 200, gone.text
    assert on(api) == [f"CLS_{TUE}_TRAINER1_A", f"CLS_{TUE}_TRAINER1_C"]


def proposal(cls, action, to=None, students=None, affected=()):
    """A change as the Day Planner sends it (web/src/features/schedule/changes.ts)."""
    at = {"date": cls["date"], "time_slot": cls["time_slot"], "coach_name": cls["coach_name"], **(to or {})}
    after = None if action == "delete" else {**cls, **at, "student_ids": students if students is not None else cls["student_ids"]}
    return {"month": MONTH, "created_by": "Admin", **at, "class_id": cls["class_id"], "class_key": f"{cls['date']}||{cls['time_slot']}||{cls['coach_name']}",
            "action_type": action, "affected_student_ids": list(affected) or cls["student_ids"], "student_level": cls["student_level"],
            "batch_type": cls["batch_type"], "student_ids": after["student_ids"] if after else [], "before": cls, "after": after, "reason": "Test"}


def test_the_day_planner_changes_the_class_that_was_picked(api):
    people, classes = pods(3)
    late, one = pupils(3, first=60), pupils(1, first=70)
    install(people + late + one, classes + weekly("X", late, slot="07:00 PM"))

    def day():
        return {c["class_id"][-1]: c for c in eff(api) if c["date"] == TUE and c["coach_name"] == "TRAINER1"}

    def check(p):
        r = api.post("/api/schedule/exception/validate", json=p)
        assert r.status_code == 200, r.text
        return [v for v in r.json()["violations"] if v.get("severity") == "hard"], json.dumps(r.json())

    def save(p):
        bad, text = check(p)
        assert not bad, text
        r = api.post("/api/schedule/exception/apply", json=p)
        assert r.status_code == 200, r.text
    bad, text = check(proposal(day()["X"], "reschedule", {"time_slot": "06:00 PM"}))
    assert bad and "already has 3 classes at the same time" in text, text
    b = day()["B"]
    sid = one[0]["student_id"]
    save(proposal(b, "add_student", students=b["student_ids"] + [sid], affected=[sid]))
    assert {k: len(c["student_ids"]) for k, c in day().items()} == {"A": 3, "B": 4, "C": 3, "X": 3}
    b = day()["B"]
    save(proposal(b, "remove_student", students=[s for s in b["student_ids"] if s != sid], affected=[sid]))
    assert {k: len(c["student_ids"]) for k, c in day().items()} == {"A": 3, "B": 3, "C": 3, "X": 3}
    save(proposal(day()["C"], "delete"))
    assert set(day()) == {"A", "B", "X"}
    save(proposal(day()["X"], "reschedule", {"time_slot": "06:00 PM"}))
    assert {k: c["time_slot"] for k, c in day().items()} == {"A": "06:00 PM", "B": "06:00 PM", "X": "06:00 PM"}
    assert sorted(day()["X"]["student_ids"]) == [s["student_id"] for s in late]


def test_reschedule_offers_a_place_beside_two_classes_and_not_beside_three(api):
    people, classes = pods(3)
    mover = pupils(3, first=60)
    install(people + mover, classes + weekly("M", mover, slot="07:00 PM", who="TRAINER2"))
    cid = f"CLS_{TUE}_TRAINER2_M"

    def cell(start="06:00 PM", who="TRAINER1"):
        r = api.post("/api/v2/reschedule/options", json={"month": MONTH, "class_id": cid, "class_date": TUE, "to_date": TUE, "days": 0})
        assert r.status_code == 200, r.text
        return next(c for s in r.json()["starts"] if s["time_slot"] == start for c in s["coaches"] if c["coach"] == who)
    full = cell()
    assert not full["free"] and "already has 3 classes at the same time" in " ".join(full["reasons"]), full
    assert full["clash"]["class_id"].startswith(f"CLS_{TUE}_TRAINER1_")
    assert cell(who="TRAINER2")["free"] and cell("07:00 PM")["free"]
    ways = api.post("/api/v2/reschedule/clash", json={"month": MONTH, "class_id": cid, "class_date": TUE, "to_date": TUE, "to_start": "06:00 PM", "to_coach": "TRAINER1"})
    assert ways.status_code == 200, ways.text
    taking = next(w for w in ways.json()["ways"] if w["keep"] == "moving")
    assert taking["ops"] and apply(api, taking["ops"], dry=True).status_code == 200, taking      # one of the three goes to TRAINER2
    gone = apply(api, [{"op": "delete_class", "class_id": f"CLS_{TUE}_TRAINER1_A", "month": MONTH, "date": TUE, "subtype": "manual", "reason": "Test"}])
    assert gone.status_code == 200
    assert cell()["free"]


def test_handover_takes_as_many_as_the_coach_may_have_at_once(api):
    people, classes = pods(3)
    own = pupils(3, first=60)
    install(people + own, classes + weekly("M", own, who="TRAINER2"))
    pool = api.post("/api/v2/handover/pool", json={"coach": "TRAINER1", "from_date": TUE, "to_date": TUE}).json()["classes"]
    got = api.post("/api/v2/handover/evaluate", json={"coach": "TRAINER2", "classes": [{"class_id": c["class_id"], "date": c["date"]} for c in pool]}).json()
    assert sorted(v["status"] for v in got["verdicts"]) == ["clash", "ok", "ok"], got
    ops = [{"op": "move_class", "class_id": v["class_id"], "month": MONTH, "date": TUE, "to_date": TUE, "to_coach": "TRAINER2", "subtype": "reschedule", "reason": "Break"}
           for v in got["verdicts"] if v["takeable"]]
    r = apply(api, ops)
    assert r.status_code == 200, r.text
    assert len(on(api, who="TRAINER2")) == 3 and len(on(api)) == 1


def test_a_coach_absence_is_covered_by_one_coach_with_parallel_classes(api):
    people, classes = pods(3)
    install(people, classes)
    r = api.post("/api/v2/events/repair", json={"type": "coach_absent", "month": MONTH, "coach": "TRAINER1", "from_date": TUE, "to_date": TUE})
    assert r.status_code == 200, r.text
    got = r.json()
    assert {o["to_coach"] for o in got["ops"]} == {"TRAINER2"} and len(got["ops"]) == 3 and not got["decisions"], got
    assert apply(api, got["ops"]).status_code == 200
    assert len(on(api, who="TRAINER2")) == 3


def test_two_parallel_batches_are_two_vacant_batches(api):
    people, classes = pods(2)
    need = pupils(1, first=60, days=["Tuesday"])
    install(people + need, classes)
    b = api.post("/api/v2/vacant-batches/board", json={"month": MONTH}).json()["batches"]
    assert [x["key"] for x in b] == ["Tuesday|18:00|TRAINER1", "Tuesday|18:00|TRAINER1|2"]
    assert all(x["coach"] == "TRAINER1" and x["students"] == 3 and x["open_seats"] == 2 and len(x["dates"]) == 4 for x in b), b
    assert not {p["student_id"] for p in b[0]["roster"]} & {p["student_id"] for p in b[1]["roster"]}
    plan = api.post("/api/v2/vacant-batches/plan", json={"month": MONTH, "batch_key": b[1]["key"], "student_id": need[0]["student_id"], "mode": "suggested"}).json()
    assert {o["class_id"] for o in plan["ops"]} == {f"CLS_{d}_TRAINER1_B" for d in TUESDAYS}, plan
    assert apply(api, plan["ops"]).status_code == 200


def units(student, month=MONTH, group_size=1):
    from app.engine.option_builder import gather_units
    from app.engine.suggestion_engine import ENGINE_SETTINGS, _PlanContext
    from app.engine.effective_schedule_service import get_effective_schedule
    from collections import Counter
    found = gather_units(_PlanContext(student, get_effective_schedule(month)["scheduled_classes"], month), ENGINE_SETTINGS, Counter(),
                         group_size=group_size)
    return {(u["coach_id"], u["is_new_slot"]) for u in found if u["date"] == TUE and u["start_time"] == "06:00 PM"}


def test_suggestions_and_make_ups_open_a_class_beside_others(api):
    people, classes = pods(2, each=5)                     # both full: a new class is the only place at that time
    pod, solo, other = pupils(1, first=60, days=["Tuesday"]), pupils(1, "SOLO", first=70, days=["Tuesday"]), pupils(1, first=80, level=4, days=["Tuesday"])
    install(people + pod + solo + other, classes)
    eff(api)
    assert ("TRAINER1", True) in units(pod[0])
    assert ("TRAINER1", True) not in units(solo[0]) and ("TRAINER2", True) in units(solo[0])
    assert ("TRAINER1", True) not in units(other[0]), "another level"
    hour = {"Tuesday": [{"start": "18:00", "end": "19:00"}]}
    res = api.post("/api/plans/compensation-request", json={"student_id": pod[0]["student_id"], "month": MONTH, "count": 1, "windows": hour, "sunday_override": False}).json()
    assert any(s["coach"] == "TRAINER1" and s["origin"] == "new_slot" and s["date"] == TUE for s in res["suggestions"]), res
    people, classes = pods(3, each=5)
    install(people + pod, classes)
    eff(api)
    assert ("TRAINER1", True) not in units(pod[0]), "a fourth class is never offered"


def test_a_whole_class_make_up_counts_all_its_students(api):
    """Five students are there and eight at once are allowed: a new class of three fits beside them, one of four does not."""
    api.setup(max_students_at_once=8)
    people, classes = pods(1, each=5)
    pod = pupils(1, first=60, days=["Tuesday"])
    install(people + pod, classes)
    eff(api)
    assert ("TRAINER1", True) in units(pod[0], group_size=3)
    assert ("TRAINER1", True) not in units(pod[0], group_size=4)


def test_a_coachs_week_shows_the_time_as_free_until_the_limit(api):
    def free_at_six():
        r = api.get(f"/api/action-center/coach/TRAINER1/week?month={MONTH}&week_start=2030-03-04")
        assert r.status_code == 200, r.text
        day = next(d for d in r.json()["days"] if d["date"] == TUE)
        return "6:00 PM" in day["free_times"], len(day["classes"])
    install(*pods(2))
    assert free_at_six() == (True, 2)
    install(*pods(3))
    assert free_at_six() == (False, 3)


def test_capacity_counts_a_coach_as_free_until_the_limit(api):
    from app.engine_v2 import capacity as C
    from app.engine_v2 import events as E
    for n, state in ((2, "free"), (3, "busy")):
        install(*pods(n))
        eff(api)
        ctx = E.build_context(MONTH)
        assert C._coach_state(ctx, E._rule_ctx(ctx, ctx.classes), "TRAINER1", TUE, SIX, "Level 3")[0] == state
        assert C._coach_state(ctx, E._rule_ctx(ctx, ctx.classes), "TRAINER1", TUE, SIX, "Level 4")[0] == "busy", "another level"


def test_the_next_month_repeats_each_parallel_class(api):
    from tests.test_h5_events import _lock_month
    people, classes = pods(3)
    install(people, classes)
    _lock_month(MONTH)
    r = api.post("/api/schedule/run", json={"year": 2030, "month": 4})
    assert r.status_code == 200, r.text
    april = [c for c in r.json()["scheduled_classes"] if c["coach_name"] == "TRAINER1" and c["day"] == "Tuesday" and c["time_slot"] == "06:00 PM"]
    groups = defaultdict(set)
    for c in april:
        groups[c["date"]].add(tuple(sorted(c["student_ids"])))
    want = {tuple(f"MU{10 * n + k:04d}" for k in (1, 2, 3)) for n in range(3)}
    assert len({c["class_id"] for c in april}) == len(april) and groups and all(v == want for v in groups.values()), groups


def test_the_draft_for_the_next_month_keeps_each_parallel_class(api):
    """Month plans -> "create next month's draft" repeats the published month without the engine."""
    people, classes = pods(3)
    install(people, classes)
    r = api.post("/api/baseline/generate-next-month", json={"source_month": MONTH, "target_year": 2030, "target_month": 4})
    assert r.status_code == 200, r.text
    from app.storage.database import get_draft_baseline_db
    draft = get_draft_baseline_db("2030-04")
    per_date = defaultdict(list)
    for c in draft["classes_data"]:
        per_date[c["date"]].append(c)
    assert len(per_date) == 5 and all(sorted(len(c["student_ids"]) for c in v) == [3, 3, 3] for v in per_date.values()), draft["classes_data"]
    assert len({c["class_id"] for c in draft["classes_data"]}) == 15
    assert len({tuple(sorted(c["student_ids"])) for c in draft["classes_data"]}) == 3


def test_fix_all_opens_a_class_beside_a_full_one(api):
    """Two full Pod classes; four students who are short and can come only then: one new class beside them for all four."""
    from app.engine_v2 import action_center as A
    people, classes = pods(2, each=5)
    short = pupils(4, first=60, days=["Tuesday"])
    api.setup(people=staff(ONE_HOUR))
    # (TRAINER2 has two weekly classes of their own: a coach with almost no classes would be asked first)
    solo, wednesdays = pupils(2, "SOLO", first=90), [f"{d[:8]}{int(d[8:]) + 1:02d}" for d in TUESDAYS]
    install(people + short + solo, classes + weekly("X", solo[:1], who="TRAINER2") + weekly("Y", solo[1:], who="TRAINER2", dates=wednesdays))
    version = A._version()
    needs = {s["student_id"]: 4 for s in short}
    A.clear_together()
    A.compute_together(MONTH, version, needs)
    st = A.together_state(MONTH, A._version())
    assert st and st["status"] == "ready", st
    rows = st["by_student"]
    assert all(r["placed"] == 4 and all(c["coach"] == "TRAINER1" and c.get("class_id") for c in r["classes"]) for r in rows.values()), rows
    fix = A.resolve_fix(MONTH, short[0]["student_id"], "together")
    assert {o["op"] for o in fix["ops"]} == {"add_class"} and apply(api, fix["ops"], dry=True).status_code == 200, fix["ops"]


def test_the_ranking_says_who_is_free(api):
    from datetime import date
    from app import main as m
    from app.engine.coach_ranking import RankRequest, VACANT_TAKEOVER, context_from_engine, rank_coaches
    people, classes = pods(3)
    install(people, classes)
    cfg = m.CURRENT_CONFIG.model_copy(update={"coach_priority": {"Level 3": ["TRAINER1", "TRAINER2"]}})
    ctx = context_from_engine(cfg, eff(api), people, staff())

    def ask(**kw):
        return rank_coaches(RankRequest(levels=("Level 3",), date=date(2030, 3, 5), start_min=SIX, kind=VACANT_TAKEOVER, batch_type="POD", students=3, **kw), ctx)
    blocked = {b.coach_id: b for b in ask().blocked}
    assert blocked["TRAINER1"].rule == "OVERLAP" and "already has 3 classes" in blocked["TRAINER1"].reason
    assert "TRAINER1" in ask(exclude_class_ids=(f"CLS_{TUE}_TRAINER1_A",)).order()


def test_the_rule_book_finds_nothing_wrong_in_a_month_with_parallel_classes(api):
    from tests.test_h5_events import hard_breaks
    install(*pods(3))
    eff(api)
    assert hard_breaks() == []
    install(*pods(4))
    eff(api)
    assert {b[3] for b in hard_breaks()} == {"COACH_NO_OVERLAP"}

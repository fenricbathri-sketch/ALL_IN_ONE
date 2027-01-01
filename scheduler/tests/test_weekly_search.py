"""
Absolute Weekly Schedule, the search for one fixed week (app/engine_v2/weekly_search.py; docs/features/17_absolute_weekly_schedule.md,
sections 10, 14 and 15). Made-up people only.

`check` below reads nothing but the answer and the raw records of the students and coaches. It works out seats, hours, overlaps and
numbers by itself, so it also finds a mistake in the rules the search asks.
"""
import copy
import json
import random
from collections import Counter, defaultdict
from datetime import date
from types import SimpleNamespace

import pytest

import app.config as config_mod
from app.clevermate_config import build_clevermate_config
from app.engine_v2 import weekly_search as W
from app.engine_v2.prefs.models import EnginePolicy
from app.models.coach import CoachModel
from bench import golden_snapshot as golden
from bench.bench_v1 import synthetic_academy
from tests import made_up_academy as academy
from tests.test_absolute_v3_rules import fresh_db  # noqa: F401
from tests.test_clevermate_profile import coach
from tests.test_parallel_classes import document as several_at_once
from tests.test_parallel_classes import staff as trainers

DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
CAPS = ["mon_max", "tue_max", "wed_max", "thu_max", "fri_max", "sat_max", "sun_max"]
TODAY = date(2026, 12, 30)
LIMITS = {"I": 1, "L": 2, "G": 3}                    # Bathri, 2026-12-30: Individual 1, Squad 2, Group 3 classes with a second coach
PART = {0: 0, 1: 1, 2: 5, 3: 7}                      # 1st / 1st + 3rd / 1st to 3rd


# ── A made-up academy ────────────────────────────────────────────────────────

def document(quota=8, tournaments=False, minutes=60, limits=LIMITS, mixing="straight", **types):
    """The Clevermate standard with other settings. types: {engine code: {setting: value}}."""
    with open(golden.CONFIGS["current"], encoding="utf-8") as f:
        doc = json.load(f)
    doc["class_minutes"] = doc["slot_step_minutes"] = minutes
    doc["scheduling"].update(monthly_quota=quota, level_mixing=mixing)
    doc["tournaments"].update(enabled=tournaments, sunday_enabled=tournaments, mode="automatic", every_sunday=True)
    doc["tournaments_auto_from"] = "2026-01" if tournaments else None
    doc["closures"], doc["coach_breaks"] = [], []
    for b in doc["batch_types"]:
        b["cover_max_classes"] = limits.get(b["engine_code"])
        b.update(types.get(b["engine_code"], {}))
    return doc


@pytest.fixture
def use(monkeypatch):
    """Builds the configuration and makes it the active one for this test."""
    import sys

    def go(doc, coaches):
        cfg = build_clevermate_config(doc, coaches)
        monkeypatch.setattr(config_mod, "CURRENT_CONFIG", cfg)
        if "app.main" in sys.modules:
            monkeypatch.setattr(sys.modules["app.main"], "CURRENT_CONFIG", cfg)
        return cfg
    return go


def pupil(n, level=5, code="G", days=DAYS[:6], number=8, window="17:00-21:00", **extra):
    return academy.pupil(n, level, code, days, required_classes=number,
                         availability={d: ["09:00-15:00" if d == "Sunday" else window] for d in days}, **extra)


def teacher(name, days=DAYS[:6], levels=("Level 5",), window="17:00-21:00", caps=(4,) * 7, **extra):
    return {**coach(name, {lvl: 1 for lvl in levels}, general={d: ["09:00-15:00" if d == "Sunday" else window] for d in days},
                    caps=tuple(caps[i] if DAYS[i] in days else 0 for i in range(7)), monthly_max=200), **extra}


def find(records, coaches, cfg, time_limit=2.0, **more):
    return W.search(records, [CoachModel(**c) for c in coaches], cfg, TODAY, policy=EnginePolicy(), time_limit=time_limit, **more)


# ── The check of its own ─────────────────────────────────────────────────────

def _min(text):
    h, m = str(text).split(":")
    return int(h) * 60 + int(m)


def _weeks(mask):
    return [n for n in range(4) if mask & (1 << n)]


def _inside(windows, start, minutes):
    return any(_min(a) <= start and start + minutes <= _min(b) for a, b in (w.split("-") for w in windows or []))


def numbers(plan):
    """{student: classes a month} from the weeks of all their places."""
    out = Counter()
    for c in plan["classes"]:
        for p in c["students"]:
            out[p["student"]] += len(_weeks(p["weeks"]))
    return out


def with_proposals(plan):
    """The plan as it would be when every proposal of a second coach is accepted."""
    plan = copy.deepcopy(plan)
    by_key, new = {c["key"]: c for c in plan["classes"]}, {}
    for s in plan["short"]:
        for p in s["second_coach"]:
            place = {"student": s["student"], "weeks": p["weeks"]}
            if p["class_key"]:
                c = by_key[p["class_key"]]
                assert (c["weekday"], c["start"], c["coach"]) == (p["weekday"], p["start"], p["coach"]), "the proposal names another class"
                c["students"].append(place)
            else:
                at = (p["coach"], p["weekday"], p["start"])
                if at not in new:
                    new[at] = {"key": f"new{len(new)}", "kind": "regular", "batch_type": None, "weekday": p["weekday"], "start": p["start"],
                               "minutes": p["minutes"], "coach": p["coach"], "level_from": None, "level_to": None, "batch_id": None, "students": []}
                    plan["classes"].append(new[at])
                new[at]["students"].append(place)
    return plan


def one_at_a_time(doc):
    return (doc.get("coach_rules") or {}).get("one_class_at_a_time", True)


def _together(classes, minutes, doc, where):
    """A coach's classes of one weekday, [(start, type, levels, students)], when several at once are allowed: every minute on its own.
    Every coach follows the academy's rules here (no coach in these tests has own ones)."""
    rules = doc["coach_rules"]
    for minute in {start for start, *_ in classes}:                 # the number of classes can only grow where one starts
        now = [c for c in classes if c[0] <= minute < c[0] + minutes]
        if len(now) < 2:
            continue
        assert len(now) <= rules["max_parallel_classes"], ("too many classes at once", where, minute)
        assert all(kind["can_run_parallel"] and not kind["one_on_one"] for _, kind, _, _ in now), ("a class that needs the coach alone", where, minute)
        if rules["parallel_same_level_only"]:
            assert len(set().union(*(levels for _, _, levels, _ in now))) == 1, ("two levels at once", where, minute)
        if rules["max_students_at_once"]:
            assert sum(n for *_, n in now) <= rules["max_students_at_once"], ("too many students at once", where, minute)


def check(plan, records, coaches, cfg, doc, proposals=False):
    """Every hard rule, from the answer and the raw records only. proposals: the plan already holds the accepted ones. When the academy
    lets a coach have several classes at once, the proposals are not put together: two new classes at one time could be one or two."""
    minutes, mixed = doc["class_minutes"], doc["scheduling"]["level_mixing"] != "straight"
    people, staff = {r["student_id"]: r for r in records}, {c["coach_name"].upper(): c for c in coaches}
    types = {b["engine_code"]: b for b in doc["batch_types"]}
    order = [lv["number"] for lv in sorted(doc["levels"], key=lambda x: x["sort_order"])]
    alone = {lv["number"] for lv in doc["levels"] if lv["isolated"]}
    keys = [c["key"] for c in plan["classes"]]
    assert len(keys) == len(set(keys))
    student_day, coach_day, coach_week, second = Counter(), defaultdict(list), Counter(), defaultdict(Counter)
    for c in plan["classes"]:
        start, places = _min(c["start"]), c["students"]
        assert places, "a class without a student"
        assert len({p["student"] for p in places}) == len(places), "a student twice in one class"
        assert c["minutes"] == minutes and 0 <= c["weekday"] <= 6 and all(1 <= p["weeks"] <= 15 for p in places)
        for p in places:
            student_day[(p["student"], c["weekday"])] += 1
        levels = [int(people[p["student"]]["student_level"].split()[1]) for p in places]
        if c["level_from"] is not None:
            at = [order.index(n) for n in levels]
            assert (c["level_from"], c["level_to"]) == (order[min(at)], order[max(at)])
        if c["kind"] == "tournament":
            assert c["weekday"] == 6 and c["batch_type"] is None
            continue
        assert c["weekday"] != 6, "a regular class on a Sunday"
        kinds = {people[p["student"]]["batch_type"] for p in places}
        assert len(kinds) == 1 and c["batch_type"] in (None, *kinds)
        kind = types[next(iter(kinds))]
        for n in range(4):
            here = sum(1 for p in places if n in _weeks(p["weeks"]))
            assert here <= kind["max_size"], ("too many students", c)
            assert not here or kind["under_size_policy"] != "block" or here >= kind["min_size"], ("too few students", c)
        if len(set(levels)) > 1:
            assert mixed and not set(levels) & alone and max(order.index(n) for n in levels) - min(order.index(n) for n in levels) <= 1, ("levels", c)
        who, day = staff[c["coach"].upper()], DAYS[c["weekday"]]
        assert _inside(who["availability"].get(day), start, minutes), ("outside the coach's hours", c)
        for p in places:
            s = people[p["student"]]
            assert s["student_level"] in who["qualified_levels_priority"], ("the coach does not teach the level", c)
            assert _inside(s["availability"].get(day), start, minutes), ("outside the student's times", c)
            second[p["student"]][c["coach"]] += len(_weeks(p["weeks"]))
        coach_day[(c["coach"], c["weekday"])].append((start, kind, set(levels), len(places)))
        coach_week[c["coach"]] += 1
    assert max(student_day.values(), default=0) <= 1, "two classes on one day"
    for (name, day), classes in coach_day.items():
        at = sorted(start for start, *_ in classes)
        if one_at_a_time(doc):
            assert all(b - a >= minutes for a, b in zip(at, at[1:])), ("a coach in two classes", name, day)
        else:
            _together(classes, minutes, doc, (name, day))
        assert len(at) <= staff[name.upper()][CAPS[day]], ("above the coach's day", name, day)
    for name, n in coach_week.items():
        assert n <= (staff[name.upper()].get("max_per_week") or 99)
    given, short = numbers(plan), {s["student"]: s for s in plan["short"]}
    assert len(short) == len(plan["short"])
    for sid, s in people.items():
        assert given[sid] <= s["required_classes"], ("above the monthly number", sid)
        assert len(second[sid]) <= 2, ("a third coach", sid)
        if len(second[sid]) == 2 and not (proposals and short.get(sid, {}).get("second_coach")):
            limit, least = types[s["batch_type"]]["cover_max_classes"], min(second[sid].values())
            assert least < 4 and (limit is None or least <= limit), ("a second coach above the limit", sid, second[sid])
    if not proposals:
        planned = set(given) | set(short)
        for sid in planned:
            assert (given[sid] == people[sid]["required_classes"]) == (sid not in short), ("short or not?", sid)
        for s in plan["short"]:
            assert s["reason"] in ("no_time", "no_coach", "no_seat", "no_data")
            if s["second_coach"]:
                extra = sum(len(_weeks(p["weeks"])) for p in s["second_coach"])
                assert given[s["student"]] + extra == people[s["student"]]["required_classes"], "a proposal makes the week complete"
                assert len({p["coach"] for p in s["second_coach"]}) == 1
        if one_at_a_time(doc):
            check(with_proposals(plan), records, coaches, cfg, doc, proposals=True)      # all proposals fit together


def busy(use, n=40, coaches=6, seed=1, **settings):
    doc = document(**settings)
    records, staff = synthetic_academy(n, coaches, doc, seed=seed)
    return records, staff, use(doc, staff), doc


# ── Whole academies ──────────────────────────────────────────────────────────

@pytest.mark.parametrize("seed", [1, 2, 3])
@pytest.mark.parametrize("quota,tournaments", [(8, False), (12, False), (12, True), (10, True), (11, False), (15, False), (15, True)])
def test_a_busy_academy_breaks_no_rule(use, quota, tournaments, seed):
    records, staff, cfg, doc = busy(use, seed=seed, quota=quota, tournaments=tournaments)
    found = find(records, staff, cfg)
    check(found.plan, records, staff, cfg, doc)
    assert {s for s in numbers(found.plan)} | {s["student"] for s in found.plan["short"]} == {r["student_id"] for r in records}, "everybody is named"
    assert found.info["removed_by_check"] == 0, "the search built something its own last check refuses"
    assert len(found.plan["short"]) < len(records)
    assert any(c["kind"] == "tournament" for c in found.plan["classes"]) == tournaments == found.info["tournaments"]


@pytest.mark.parametrize("minutes", [60, 90, 120])
def test_every_class_length(use, minutes):
    records, staff, cfg, doc = busy(use, minutes=minutes)
    check(find(records, staff, cfg).plan, records, staff, cfg, doc)


def test_a_coach_with_limits(use):
    doc = document(quota=12)
    records, staff = synthetic_academy(40, 6, doc, seed=4)
    staff = [dict(c, max_in_a_row=2, max_per_week=8) for c in staff]
    plan = find(records, staff, use(doc, staff)).plan
    check(plan, records, staff, None, doc)
    day = defaultdict(list)
    for c in plan["classes"]:
        day[(c["coach"], c["weekday"])].append(_min(c["start"]))
    for at in day.values():
        at.sort()
        assert not any(b - a == 60 and c - b == 60 for a, b, c in zip(at, at[1:], at[2:])), "three in a row"


def test_a_type_that_starts_no_class_under_its_smallest_size(use):
    records, staff, cfg, doc = busy(use, quota=8, G={"under_size_policy": "block", "min_size": 3})
    check(find(records, staff, cfg).plan, records, staff, cfg, doc)


def test_the_order_of_the_records_changes_nothing(use):
    records, staff, cfg, _ = busy(use, quota=12)
    first, again = find(records, staff, cfg), find(records, staff, cfg)
    mixed_up, others = records[:], staff[:]
    random.Random(9).shuffle(mixed_up)
    random.Random(8).shuffle(others)
    other = find(mixed_up, others, use(document(quota=12), others))
    if not (first.info["deterministic"] and again.info["deterministic"] and other.info["deterministic"]):
        pytest.skip("the clock stopped the solver: this computer is too busy to compare")
    assert first.plan == again.plan
    assert first.plan == other.plan


def test_what_is_given_is_not_changed(use):
    records, staff, cfg, _ = busy(use, n=15, coaches=4, quota=12, tournaments=True)
    models = [CoachModel(**c) for c in staff]
    before = copy.deepcopy((records, [m.model_dump() for m in models], cfg.model_dump()))
    W.search(records, models, cfg, TODAY, policy=EnginePolicy(), time_limit=1.0)
    assert before == (records, [m.model_dump() for m in models], cfg.model_dump())


# ── Days a week and weeks, from the monthly number (17 file, section 15) ─────

@pytest.mark.parametrize("number", range(1, 29))
def test_every_number_without_tournaments(use, number):
    staff = [teacher("COACHA")]
    records = [pupil(1, code="I", number=number)]
    plan = find(records, staff, use(document(), staff), time_limit=1.0).plan
    if number > 24:                                   # six weekdays x 4 weeks
        assert plan["short"][0]["reason"] == "no_time"
        assert numbers(plan)["MU0001"] in (0, 24)
        return
    whole, rest = divmod(number, 4)
    assert sorted(p["weeks"] for c in plan["classes"] for p in c["students"]) == sorted([15] * whole + [PART[rest]] * bool(rest))
    assert plan["short"] == [] and len({c["weekday"] for c in plan["classes"]}) == len(plan["classes"])


@pytest.mark.parametrize("number", range(1, 29))
def test_every_number_with_tournaments(use, number):
    """Two students who play every Sunday: the first four classes are tournaments, below 4 only the first Sundays."""
    staff = [teacher("COACHA", DAYS), teacher("COACHB", DAYS)]
    records = [pupil(n, code="I", days=DAYS, number=number) for n in (1, 2)]
    plan = find(records, staff, use(document(tournaments=True), staff), time_limit=1.0).plan
    sundays = [c for c in plan["classes"] if c["kind"] == "tournament"]
    assert len(sundays) == 1 and sundays[0]["coach"] is None, "one tournament a week; its coach is chosen for each Sunday"
    assert {p["weeks"] for p in sundays[0]["students"]} == {{1: 1, 2: 3, 3: 7}.get(number, 15)}
    assert numbers(plan) == {"MU0001": number, "MU0002": number} and plan["short"] == []
    regular = [p["weeks"] for c in plan["classes"] if c["kind"] == "regular" for p in c["students"] if p["student"] == "MU0001"]
    whole, rest = divmod(max(0, number - 4), 4)
    assert sorted(regular) == sorted([15] * whole + [PART[rest]] * bool(rest))


def test_who_cannot_come_on_sunday_gets_regular_classes_only(use):
    staff = [teacher("COACHA", DAYS), teacher("COACHB", DAYS)]
    records = [pupil(1, code="I", days=DAYS, number=12), pupil(2, code="I", days=DAYS, number=12), pupil(3, code="I", number=12)]
    plan = find(records, staff, use(document(tournaments=True), staff)).plan
    days = {sid: sorted(c["weekday"] for c in plan["classes"] if sid in {p["student"] for p in c["students"]}) for sid in ("MU0001", "MU0003")}
    assert 6 in days["MU0001"] and len(days["MU0001"]) == 3
    assert 6 not in days["MU0003"] and len(days["MU0003"]) == 3
    assert plan["short"] == []


def test_two_tournaments_at_one_time_stay_apart_when_one_sunday_falls_away():
    """The 2nd one keeps its players also on the Sunday on which the 1st one had too few."""
    def game(day, second, *who):
        return SimpleNamespace(date=f"2027-02-{day:02d}", start_min=540, class_id=f"TRN_2027-02-{day:02d}_L5_540" + ("_2" if second else ""),
                               tournament={"levels": ["Level 5"]}, member_ids=lambda: list(who))
    games = [game(d, True, "C", "D") for d in (7, 14, 21, 28)] + [game(d, False, "A", "B") for d in (7, 14, 21)]
    found = sorted(tuple(sorted(t["students"].items())) for t in W._weekly_tournaments(games))
    assert found == [(("A", 7), ("B", 7)), (("C", 15), ("D", 15))]


# ── One coach is the aim, the second one ─────────────────────────────────────

@pytest.mark.parametrize("code,limit,number,inside", [
    ("I", 1, 5, True), ("I", 1, 6, False), ("I", 1, 8, False),
    ("L", 2, 6, True), ("L", 2, 7, False), ("L", 2, 8, False),
    ("G", 3, 7, True), ("G", 3, 8, False),
    ("I", None, 7, True), ("I", None, 8, False), ("G", 0, 5, False),
])
def test_a_second_coach_only_for_a_part_inside_the_limit(use, code, limit, number, inside):
    """Each coach works on one weekday, so one coach alone can give one weekly time."""
    doc = document(limits={**LIMITS, code: limit})
    staff = [teacher("COACHA", ["Monday"]), teacher("COACHB", ["Thursday"])]
    records = [pupil(1, code=code, number=number)]
    cfg = use(doc, staff)
    found = find(records, staff, cfg)
    check(found.plan, records, staff, cfg, doc)
    places = [(c["coach"], p["weeks"]) for c in found.plan["classes"] for p in c["students"]]
    rest = PART.get(number - 4, 15)
    if inside:
        assert found.plan["short"] == [] and sorted(w for _, w in places) == sorted([15, rest]) and len({c for c, _ in places}) == 2
        assert found.info["second_coach_parts"] == 1
    else:
        assert [w for _, w in places] == [15], "one whole time with the first coach"
        short = found.plan["short"][0]
        assert [(p["weeks"], p["class_key"]) for p in short["second_coach"]] == [(rest, None)] and short["second_coach"][0]["coach"] != places[0][0]
        assert short["reason"] == "no_coach"


def test_one_coach_when_one_can(use):
    staff = [teacher("COACHA", ["Monday"]), teacher("COACHB", ["Thursday"]), teacher("COACHC", ["Tuesday", "Friday"])]
    plan = find([pupil(1, code="I", number=8)], staff, use(document(), staff)).plan
    assert {c["coach"] for c in plan["classes"]} == {"COACHC"} and plan["short"] == []


def test_never_a_third_coach(use):
    staff = [teacher(f"COACH{n}", [d]) for n, d in enumerate(DAYS[:3])]
    records, doc = [pupil(1, code="I", number=12)], document()
    cfg = use(doc, staff)
    plan = find(records, staff, cfg).plan
    check(plan, records, staff, cfg, doc)
    assert len(plan["classes"]) == 1 and plan["short"][0]["second_coach"] == []


def _bare(records, staff, cfg):
    """An empty week and the students as the solver's model has them, to build a wrong week by hand."""
    from app.engine.coach_selector import NewPlacementCoachRules
    from app.engine.dynamic_scheduler import PlacementState
    from app.engine_v2.solver.model import build_month_model
    from app.engine_v2.solver.place import CachedRules
    coaches, days = [CoachModel(**c) for c in staff], W.model_month(TODAY, cfg)
    rules, students = CachedRules(NewPlacementCoachRules(coaches, cfg, {})), W.weekly_students(records, TODAY)
    mm = build_month_model(students, coaches, days, cfg, PlacementState([], cfg), rules, today=days[0])
    dates = defaultdict(list)
    for d in days:
        dates[d.strftime("%A")].append(d.isoformat())
    return W.Week([], dict(dates), cfg, rules), {s.sid: s for s in mm.students}


def test_the_second_coach_never_inherits_a_whole_time(use):
    """9 a month: two whole times with coach A and the 9th class with coach B. The last check takes one of A's times away (A does not
    work on Wednesday): B's part would become a whole weekly time, so it goes too."""
    staff = [teacher("COACHA", ["Monday", "Friday"]), teacher("COACHB", ["Tuesday"])]
    records = [pupil(1, code="I", number=9)]
    week, people = _bare(records, staff, use(document(), staff))
    s = people["MU0001"]
    for name, day in (("COACHA", "Monday"), ("COACHB", "Tuesday"), ("COACHA", "Wednesday")):
        week.join(week.open(name, day, 17 * 60, "I"), s)
    new, covered, out = W._checked(week, people, {"MU0001": "COACHB"})
    assert [(w.coach, w.weekday) for w in new.classes] == [("COACHA", "Monday")] and covered == {} and out == 2


def test_the_part_is_the_second_coachs_also_after_the_check(use):
    """The second coach's day comes first in the week and first in the list: the part is still theirs."""
    staff = [teacher("COACHA", ["Wednesday", "Friday"]), teacher("COACHB", ["Monday"])]
    records = [pupil(1, code="I", number=9)]
    week, people = _bare(records, staff, use(document(), staff))
    for name, day in (("COACHB", "Monday"), ("COACHA", "Wednesday"), ("COACHA", "Friday")):
        week.join(week.open(name, day, 17 * 60, "I"), people["MU0001"])
    new, covered, out = W._checked(week, people, {"MU0001": "COACHB"})
    assert out == 0 and covered == {"MU0001": "COACHB"}
    assert {(w.coach, m) for w, m in W._weeks_of_times(new, people["MU0001"], covered)} == {("COACHB", 1), ("COACHA", 15)}


def test_a_copy_keeps_the_numbers_of_its_classes(use):
    staff = [teacher("COACHA")]
    week, people = _bare([pupil(1, number=12)], staff, use(document(), staff))
    gone = week.open("COACHA", "Monday", 1020, "G")
    week.join(gone, people["MU0001"])
    week.join(week.open("COACHA", "Tuesday", 1020, "G"), people["MU0001"])
    week.leave(gone, "MU0001")
    other = week.copy()
    assert [w.seq for w in other.classes] == [w.seq for w in week.classes] == [2]
    assert other.open("COACHA", "Friday", 1020, "G").seq == 3


# ── Seats, levels, who comes first ───────────────────────────────────────────

def test_a_free_seat_comes_before_a_new_class(use):
    staff = [teacher("COACHA"), teacher("COACHB")]
    records = [pupil(n, code="G", number=8) for n in range(1, 9)]
    plan = find(records, staff, use(document(), staff)).plan
    assert [len(c["students"]) for c in plan["classes"]] == [8, 8] and plan["short"] == []


@pytest.mark.parametrize("mixing,classes,short", [("straight", 1, 1), ("mixed", 1, 0)])
def test_neighbouring_levels_share_only_with_mixed(use, mixing, classes, short):
    """One coach hour a week for two Squad students of Level 5 and 6."""
    staff = [teacher("COACHA", ["Monday"], ("Level 5", "Level 6"), "17:00-18:00")]
    records, doc = [pupil(1, 5, "L", number=4), pupil(2, 6, "L", number=4)], document(mixing=mixing)
    cfg = use(doc, staff)
    plan = find(records, staff, cfg).plan
    check(plan, records, staff, cfg, doc)
    assert (len(plan["classes"]), len(plan["short"])) == (classes, short)
    if mixing == "mixed":
        assert (plan["classes"][0]["level_from"], plan["classes"][0]["level_to"]) == (5, 6)


def test_the_range_of_levels_follows_the_academys_order(use):
    """In this academy Level 12 stands between 2 and 3."""
    doc = academy.document(level_mixing="mixed")
    doc["tournaments"]["enabled"] = False
    staff = [teacher("COACHA", ["Monday"], ("Level 12", "Level 3"), "17:00-18:00")]
    plan = find([pupil(1, 12, "POD", number=4), pupil(2, 3, "POD", number=4)], staff, use(doc, staff)).plan
    assert [(c["level_from"], c["level_to"]) for c in plan["classes"]] == [(12, 3)]


def test_individual_comes_first_when_hours_are_scarce(use):
    """One coach hour a week, three students who cannot share it."""
    staff = [teacher("COACHA", ["Monday"], window="17:00-18:00")]
    records = [pupil(1, code="G", number=4), pupil(2, code="L", number=4), pupil(3, code="I", number=4)]
    plan = find(records, staff, use(document(), staff)).plan
    assert [p["student"] for c in plan["classes"] for p in c["students"]] == ["MU0003"]
    assert {s["student"]: s["reason"] for s in plan["short"]} == {"MU0001": "no_seat", "MU0002": "no_seat"}


def test_only_the_students_own_times(use):
    staff = [teacher("COACHA")]
    records = [pupil(1, code="I", days=["Tuesday", "Friday"], window="19:00-20:00")]
    plan = find(records, staff, use(document(), staff)).plan
    assert [(c["weekday"], c["start"]) for c in plan["classes"]] == [(1, "19:00"), (4, "19:00")]
    records = [pupil(1, code="I", days=["Tuesday"])]
    assert find(records, staff, use(document(), staff)).plan["short"][0]["reason"] == "no_time"


# ── A coach with several classes at once ─────────────────────────────────────

def at_monday_six(use, people, types=("POD",), mixing="straight", **rules):
    """One coach (Level 3 and 4) with one hour a week, Monday 6 PM. people: (first number, how many, code, level), each needs that hour."""
    doc = several_at_once(types, rules, level_mixing=mixing, monthly_quota=4)
    doc["tournaments"].update(enabled=False, sunday_enabled=False)
    staff = trainers({"Monday": ["18:00-19:00"]})[:1]
    records = [pupil(n, level, code, days=["Monday"], number=4) for first, many, code, level in people for n in range(first, first + many)]
    cfg = use(doc, staff)
    found = find(records, staff, cfg)
    check(found.plan, records, staff, cfg, doc)
    assert found.info["removed_by_check"] == 0, "the search built something its own last check refuses"
    assert all((c["weekday"], c["start"]) == (0, "18:00") for c in found.plan["classes"])
    return found.plan, {r["student_id"]: r for r in records}


def _sizes(plan):
    return sorted(len(c["students"]) for c in plan["classes"])


@pytest.mark.parametrize("pods,alone,classes,covered", [
    (12, False, 3, 12), (16, False, 3, 15),                            # never a fourth class
    (12, True, 1, 5),                                                  # "one class at a time": the switch wins
])
def test_several_classes_at_once(use, pods, alone, classes, covered):
    plan, _ = at_monday_six(use, [(1, pods, "POD", 3)], one_class_at_a_time=alone)
    assert (len(plan["classes"]), sum(_sizes(plan)), len(plan["short"])) == (classes, covered, pods - covered)
    assert {s["reason"] for s in plan["short"]} <= {"no_seat"}


def test_the_most_students_at_once(use):
    plan, _ = at_monday_six(use, [(1, 12, "POD", 3)], max_students_at_once=8)
    assert sum(_sizes(plan)) == 8 and len(plan["classes"]) >= 2 and len(plan["short"]) == 4


def test_one_on_one_needs_the_coach_alone(use):
    """Also when somebody ticked "may run beside another class" for the one-on-one type. Who gets the hour is not the question here."""
    plan, people = at_monday_six(use, [(1, 10, "POD", 3), (50, 1, "SOLO", 3)], types=("POD", "SOLO"))
    kinds = {people[p["student"]]["batch_type"] for c in plan["classes"] for p in c["students"]}
    assert len(kinds) == 1, "the one-on-one class or Pod classes, never both"
    assert (len(plan["classes"]), sum(_sizes(plan))) == ((1, 1) if kinds == {"SOLO"} else (2, 10))


@pytest.mark.parametrize("same_level_only,covered", [(True, 8), (False, 10)])
def test_a_neighbouring_level_joins_no_class_beside_another_one(use, same_level_only, covered):
    """Mixed levels and several classes at once. 8 students of Level 3 need two classes and leave two free seats: a Level 4 student who
    takes one brings a second level to that hour."""
    plan, people = at_monday_six(use, [(1, 8, "POD", 3), (40, 2, "POD", 4)], mixing="mixed", parallel_same_level_only=same_level_only)
    assert sum(_sizes(plan)) == covered and len(plan["classes"]) >= 2
    levels = {people[p["student"]]["student_level"] for c in plan["classes"] for p in c["students"]}
    assert levels == ({"Level 3"} if same_level_only else {"Level 3", "Level 4"})


# ── Who is in it ─────────────────────────────────────────────────────────────

def test_breaks_left_and_later_starts(use):
    staff = [teacher("COACHA")]
    records = [pupil(1), pupil(2, breaks=[{"start_date": "2026-12-01", "end_date": "2027-02-01", "status": "active"}]), pupil(3, status="LEFT"),
               pupil(4, start_date="2027-02-01"), pupil(5, start_date="2027-01-20"),
               pupil(6, breaks=[{"start_date": "2026-11-01", "end_date": "2026-12-01", "status": "resumed", "resumed_on": "2026-12-01"}])]
    plan = find(records, staff, use(document(), staff)).plan
    assert dict(numbers(plan)) == {"MU0001": 8, "MU0005": 8, "MU0006": 8}, "who starts in January has the full number of a normal month"
    assert plan["short"] == []


def test_unknown_level_or_type_is_named_and_plays_no_tournament(use):
    staff = [teacher("COACHA", DAYS), teacher("COACHB", DAYS)]
    records = [pupil(n, days=DAYS, number=12) for n in (1, 2)] + [pupil(3, days=DAYS, level_unresolved=True), pupil(4, days=DAYS, batch_type_unresolved=True),
                                                                  pupil(5, number=0)]
    plan = find(records, staff, use(document(tournaments=True), staff)).plan
    assert set(numbers(plan)) == {"MU0001", "MU0002"}
    assert {s["student"]: s["reason"] for s in plan["short"]} == {"MU0003": "no_data", "MU0004": "no_data", "MU0005": "no_data"}


def test_an_empty_academy(use):
    cfg = use(document(tournaments=True), [])
    assert find([], [], cfg).plan == {"version": 1, "classes": [], "short": []}
    assert find([], [teacher("COACHA", DAYS)], cfg).plan["classes"] == []
    plan = find([pupil(1)], [], cfg).plan
    assert plan["classes"] == [] and [(s["student"], s["reason"], s["second_coach"]) for s in plan["short"]] == [("MU0001", "no_coach", [])]


def test_the_batch_is_the_one_most_students_are_in(use):
    staff = [teacher("COACHA", ["Monday"], window="17:00-18:00")]
    records = [pupil(n, number=4, assigned_batch_id=b) for n, b in ((1, "B2"), (2, "B2"), (3, "B1"), (4, None))]
    assert [c["batch_id"] for c in find(records, staff, use(document(), staff)).plan["classes"]] == ["B2"]


# ── The model month, the task ────────────────────────────────────────────────

def test_the_model_month_has_four_whole_weeks(use):
    doc = document()
    days = W.model_month(TODAY, use(doc, []))
    assert (days[0], days[-1], len(days)) == (date(2027, 2, 1), date(2027, 2, 28), 28)
    doc["basics"]["week_starts_on"] = 6
    days = W.model_month(TODAY, use(doc, []))
    assert days[0].weekday() == 6 and len(days) == 28 and days[-1].month == 2
    assert W.next_month(TODAY) == "2027-01" and W.last_day("2027-01") == date(2027, 1, 31)


def test_the_task_is_there_and_reads_only(fresh_db, monkeypatch):  # noqa: F811
    """As the queue runs it: from the engine's own data. The answer can be sent as JSON and holds no name."""
    from app import main as m
    from app.engine.engine_queue import engine_queue
    from app.engine_v2.api import register_tasks
    register_tasks()
    assert engine_queue._handlers["weekly_plan_search"] is W._task and "weekly_plan_search" in engine_queue._quiet_types
    staff = [teacher("COACHA")]
    cfg = build_clevermate_config(document(), staff)
    monkeypatch.setattr(m, "ensure_active_data", lambda *a, **k: None)
    monkeypatch.setattr(m, "ACTIVE_DATA", {"students": [pupil(1), pupil(2)], "coaches": staff})
    monkeypatch.setattr(m, "CURRENT_CONFIG", cfg)
    monkeypatch.setattr(config_mod, "CURRENT_CONFIG", cfg)
    out = W._task({})
    text = json.dumps(out)
    assert "Pupil" not in text and numbers(out["plan"]) == {"MU0001": 8, "MU0002": 8}
    assert out["info"]["program"] == W.PROGRAM


def test_the_address_that_starts_it(fresh_db, monkeypatch):  # noqa: F811
    """The web server's call: a queued task, nothing to send. Asked again while the first one still waits, it is the same task."""
    import queue
    from fastapi.testclient import TestClient
    from app import main as m
    from app.engine import engine_queue as module
    # A queue without a worker, so the first task surely still waits. The real one's worker looks up its queue every second:
    # it also takes a task out of a queue that was only put in its place (seen once, 2026-12-30)
    idle = object.__new__(module.EngineQueueManager)
    idle._tasks, idle._task_queue, idle._current_task = {}, queue.Queue(), None
    monkeypatch.setattr(module, "engine_queue", idle)
    web = TestClient(m.app)
    first, again = web.post("/api/v2/weekly-plan/search"), web.post("/api/v2/weekly-plan/search")
    assert first.status_code == again.status_code == 200, first.text
    assert (first.json()["task"]["task_type"], first.json()["program"]) == ("weekly_plan_search", W.PROGRAM)
    assert first.json()["task"]["task_id"] == again.json()["task"]["task_id"]

"""
Levels and batch types come from the academy's configuration (docs/PLAN_DYNAMIC_ACADEMY.md, step 2): any number of them, any code.
The golden snapshot proves that nothing changed for the Clevermate standard; these tests run an academy that has none of its types.
"""
import calendar
import io
import json
import re
from collections import Counter, defaultdict
from datetime import date

import openpyxl
import pytest

from app.clevermate_config import build_clevermate_config
from app.config import (
    SystemConfig, are_levels_compatible, batch_max_capacity, batch_type_label, batch_type_rank, is_one_on_one, level_compatibility,
    batch_type_in, main_batch_type, normalize_batch_type, shares_class)
from app.engine.scheduler import run_scheduler
from app.models.coach import CoachModel
from app.models.student import StudentModel
from bench import golden_snapshot as golden
from tests.made_up_academy import DAYS, TYPES, coaches, document, pupil, pupils
from tests.test_clevermate_profile import cm  # noqa: F401  (an own database, and the old configuration back afterwards)

SIZES = {code: (low, high) for code, _, low, high, _ in TYPES}


def build(cfg, people, engine, month=(2027, 2), staff=None):
    y, m = month
    return run_scheduler([StudentModel(**p) for p in people], [CoachModel(**c) for c in staff or coaches()], date(y, m, 1),
                         date(y, m, calendar.monthrange(y, m)[1]), cfg, engine=engine, collector={})


def seats(classes):
    return Counter(sid for c in classes for sid in c.student_ids)


# ─────────────────────────── finding a batch type ───────────────────────────

@pytest.mark.parametrize("text, code", [
    ("P", "P"), ("p", "P"), ("POD", "POD"), ("pod", "POD"), ("Pod", "POD"), ("PODS", "POD"), ("Pair", "P"), ("SOLO", "SOLO"), ("Private", "SOLO"),
    ("private lesson", "SOLO"), ("121", "SOLO"), ("BIG", "BIG"), ("Big class", "BIG"), ("hall", "BIG"), ("POD Level 3", "POD"), ("PODL3-01", "POD"),
    ("PL3-01", "P"), ("M", "M"), ("Squad of six", "M"), ("BIG-2", "BIG"),
    ("G", ""), ("S", ""), ("Group", ""), ("", ""), (None, ""), ("MIXED", ""), ("Unassigned", ""), ("tournament", ""), ("nan", ""), ("  ", "")])
def test_a_batch_type_is_found_by_code_spelling_or_name(text, code):
    assert normalize_batch_type(text, build_clevermate_config(document(), [])) == code


def old_lookup(text):
    prefix = str(text or "").strip()[:1].upper()
    return prefix if prefix in ["G", "L", "I"] else ""


@pytest.mark.parametrize("name", ["standard", "before", "test academy"])
def test_the_standard_finds_what_the_first_letter_found(name):
    """Every text the old function was ever given (the golden snapshot and the whole test suite), and every kind of batch name."""
    cfg = SystemConfig() if name == "test academy" else build_clevermate_config(json.load(open(golden.CONFIGS["before" if name == "before" else "current"],
                                                                                               encoding="utf-8")), [])
    texts = ["", None, "G", "L", "I", "MIXED", "g", " l ", "i", "Group", "Individual", "G Beginner1", "L Beginner1B", "I Intermediate 2", "GBN1-01",
             "LB2-14", "IEM2-01", "GL3-01", "LL10-02", "G Level 3", "Tournament", "Unassigned", "None", "X", "7"]
    assert [normalize_batch_type(t, cfg) for t in texts] == [old_lookup(t) for t in texts]
    if name != "test academy":
        assert [normalize_batch_type(t, cfg) for t in ("S", "Squad", "squad 2")] == ["L", "L", "L"]      # (empty before)


def test_what_the_engine_asks_about_a_type():
    cfg = build_clevermate_config(document(), [])
    assert (main_batch_type(cfg), main_batch_type(SystemConfig())) == ("BIG", "G")
    assert [c for c, *_ in TYPES if shares_class(c, cfg)] == ["P", "POD", "M", "BIG"] and [c for c, *_ in TYPES if is_one_on_one(c, cfg)] == ["SOLO"]
    assert {c: batch_max_capacity(c, cfg) for c in SIZES} == {c: high for c, (_, high) in SIZES.items()}
    assert batch_type_label("POD", cfg) == "Pod" and batch_type_label("G", cfg) == "G" and batch_max_capacity("G", cfg) == 0
    assert sorted(SIZES, key=lambda c: batch_type_rank(c, cfg)) == ["BIG", "M", "POD", "P", "SOLO"] and batch_type_rank("G", cfg) == 5
    for standard in (SystemConfig(), build_clevermate_config(json.load(open(golden.CONFIGS["current"], encoding="utf-8")), [])):
        assert [batch_type_rank(c, standard) for c in ("G", "L", "I", "")] == [0, 1, 2, 3]
    weighted = build_clevermate_config(document({"P": {"distribution_weight": 3}, "SOLO": {"distribution_weight": 2}}), [])
    assert sorted(SIZES, key=lambda c: batch_type_rank(c, weighted)) == ["P", "SOLO", "BIG", "M", "POD"]


def test_a_hidden_type_is_not_used_but_old_classes_keep_its_name_and_size():
    cfg = build_clevermate_config(document({"POD": {"active": False}}), [])
    assert "POD" not in cfg.batch_types and normalize_batch_type("pod", cfg) == "POD"
    assert batch_type_label("POD", cfg) == "Pod" and batch_max_capacity("POD", cfg) == 5 and shares_class("POD", cfg)
    assert batch_type_rank("POD", cfg) == 4


def test_neighbour_levels_follow_the_academys_order():
    cfg = build_clevermate_config(document(level_mixing="mixed"), [])
    assert cfg.student_levels[:4] == ["Level 1", "Level 2", "Level 12", "Level 3"]
    assert level_compatibility("Level 2", "Level 12", cfg) == level_compatibility("Level 12", "Level 3", cfg) == "adjacent"
    assert level_compatibility("Level 2", "Level 3", cfg) == "incompatible"
    hidden = build_clevermate_config(document(levels={12: {"active": False}}, level_mixing="mixed"), [])
    assert "Level 12" not in hidden.student_levels and level_compatibility("Level 2", "Level 3", hidden) == "incompatible"


# ─────────────────────────── a whole month, both engines ───────────────────────────

@pytest.mark.parametrize("engine", ["v1", "v2"])
def test_an_academy_with_12_levels_and_5_types_builds_a_month(cm, engine):  # noqa: F811
    people = pupils()
    level_of, type_of = {p["student_id"]: p["student_level"] for p in people}, {p["student_id"]: p["batch_type"] for p in people}
    res = build(cm(build_clevermate_config(document(), coaches())), people, engine)
    regular = [c for c in res.scheduled_classes if not c.tournament]
    for c in regular:
        types = {type_of[s] for s in c.student_ids}
        assert types == {c.batch_type} and {level_of[s] for s in c.student_ids} == {c.student_level}, c
        assert len(c.student_ids) <= SIZES[c.batch_type][1], c
    assert {c.batch_type for c in regular} == set(SIZES) and {c.student_level for c in regular} == {f"Level {n}" for n in range(1, 13)}
    got = seats(res.scheduled_classes)
    assert max(got.values()) <= 12 and all(got[p["student_id"]] == 12 for p in people), {s: got[s] for s in type_of if got[s] != 12}
    played = {type_of[s] for c in res.scheduled_classes if c.tournament for s in c.student_ids}
    assert played and "SOLO" not in played and "Level 1" not in {level_of[s] for c in res.scheduled_classes if c.tournament for s in c.student_ids}
    short = [w for c in regular for w in c.warnings if "short by" in w]
    assert all(re.search(r"(Pair|Pod|Squad of six|Big class) short by \d", w) for w in short)
    assert res.accountability_passed


# ─────────────────────────── a type that starts no class under its minimum (under_size_policy "block") ───────────────────────────

BLOCK = {code: {"under_size_policy": "block"} for code in ("POD", "M", "BIG")}


def trio(code="POD", level=3, how_many=3, first=1, days=DAYS[:6], **extra):
    return [pupil(n, level, code, days, **extra) for n in range(first, first + how_many)]


@pytest.mark.parametrize("engine", ["v1", "v2"])
def test_block_starts_no_class_under_the_minimum(cm, engine):  # noqa: F811
    people = pupils()
    res = build(cm(build_clevermate_config(document(BLOCK), coaches())), people, engine)
    got, sizes = seats(res.scheduled_classes), Counter()
    for c in res.scheduled_classes:
        if not c.tournament:
            assert len(c.student_ids) >= SIZES[c.batch_type][0] or c.batch_type in ("SOLO", "P"), c
            sizes[c.batch_type] += 1
    assert all(sizes[code] for code in SIZES) and res.accountability_passed
    assert sum(got.values()) >= 0.9 * 12 * len(people), got            # the rule costs few classes, not the month
    short = {r.student_id: r for r in res.unscheduled_records}
    assert all(p["student_id"] in short for p in people if got[p["student_id"]] < 12)


@pytest.mark.parametrize("engine", ["v1", "v2"])
def test_block_with_too_few_students_gives_a_reason_and_no_class(cm, engine):  # noqa: F811
    res = build(cm(build_clevermate_config(document(BLOCK), coaches())), trio(how_many=2) + trio("SOLO", first=3, how_many=1), engine)
    assert {s for c in res.scheduled_classes for s in c.student_ids if not c.tournament} == {"MU0003"}
    reasons = {r.student_id: r.failure_reason for r in res.unscheduled_records}
    assert all("A new Pod class starts only with 3 or more students" in reasons[sid] for sid in ("MU0001", "MU0002")), reasons
    assert res.accountability_passed


@pytest.mark.parametrize("engine", ["v1", "v2"])
def test_block_leaves_out_only_the_dates_with_too_few(cm, engine):  # noqa: F811
    """Two can come on every weekday, the third only on two of them: the class meets on those two days."""
    people = trio(how_many=2) + trio(first=3, how_many=1, days=["Tuesday", "Thursday"])
    res = build(cm(build_clevermate_config(document(BLOCK), coaches())), people, engine)
    regular = [c for c in res.scheduled_classes if not c.tournament]
    assert {c.day for c in regular} == {"Tuesday", "Thursday"} and all(len(c.student_ids) == 3 for c in regular) and len(regular) == 8
    same = build(cm(build_clevermate_config(document(), coaches())), people, engine)
    assert len([c for c in same.scheduled_classes if not c.tournament]) > 8          # "flag" opens classes for the other two


def test_block_takes_a_free_seat_in_a_class_that_exists(cm):  # noqa: F811
    """A class that was there before the build is never closed, however small, and the new student joins it."""
    from datetime import timedelta
    from app.engine.batch_builder import ClassMember, EngineClass
    from app.engine.dynamic_scheduler import place_new_students
    from app.engine_v2.solver.place import solve_new_students
    cfg, staff = cm(build_clevermate_config(document(BLOCK), coaches())), [CoachModel(**c) for c in coaches()]
    teacher = next(c.canonical_name() for c in staff if "Level 3" in cfg.coach_priority and c.canonical_name() in [n.upper() for n in cfg.coach_priority["Level 3"]])
    days = [date(2027, 2, 1) + timedelta(days=i) for i in range(28)]

    def there():
        return [EngineClass(f"OLD{d.day}", d.isoformat(), "Tuesday", 18 * 60, "06:00 PM", teacher, [ClassMember("OLD", "Old One", "Level 3", "POD")], origin="recurring")
                for d in days if d.weekday() == 1]
    new = [StudentModel(**p) for p in trio(how_many=1)]
    for place in (place_new_students, lambda *a: solve_new_students(*a, today=date(2027, 1, 15))[:2]):
        state, results = place(new, staff, days, cfg, there())
        assert [(c.class_id, c.member_ids()) for c in sorted(state.classes, key=lambda c: c.date)] == [(f"OLD{d}", ["OLD", "MU0001"]) for d in (2, 9, 16, 23)]
        assert results["MU0001"]["placed"] == 4 and "starts only with 3 or more" in results["MU0001"]["reason"]


def test_block_in_suggestions_and_make_ups(cm):  # noqa: F811
    """One student is offered no new class; a whole class that moves together has enough students."""
    from app.engine.option_builder import build_option_sets, gather_units
    from app.engine.suggestion_engine import ENGINE_SETTINGS, _PlanContext
    student = pupil(1, 3, "POD")

    def new_units(types, group_size):
        cm(build_clevermate_config(document(types), coaches()))
        return [u for u in gather_units(_PlanContext(student, [], "2027-02"), ENGINE_SETTINGS, Counter(), group_size=group_size) if u["is_new_slot"]]
    assert new_units(None, 1) and not new_units(BLOCK, 1) and not new_units(BLOCK, 2) and new_units(BLOCK, 3)
    plans = build_option_sets(student, 4, [], "2027-02")
    assert not plans["option_sets"] and not plans["levers"] and any("starts only with 3 or more students" in r for r in plans["reasons"]), plans


def test_block_in_fix_all_leaves_a_student_out_whole(cm):  # noqa: F811
    from app.engine_v2.action_center import FixError, _ops_for, _without_small_classes
    cm(build_clevermate_config(document(BLOCK), coaches()))

    def new(*people):
        return {"op": "add_class", "batch_type": "POD", "student_ids": list(people), "_names": [f"N{p}" for p in people], "label": "New class for " + ", ".join(people)}
    join = {"op": "add_student", "class_id": "X", "student_ids": ["d"], "label": "d joins"}
    full, small = new("a", "b", "c"), new("a", "d")
    assert _without_small_classes([new("a", "b", "c", "e")]) == ([new("a", "b", "c", "e")], set())
    assert _without_small_classes([full, small, join]) == ([], {"a", "b", "c", "d"})       # without a, the first class is too small as well
    ops, alone = _without_small_classes([new("a", "b", "c", "e"), new("e"), join])
    assert alone == {"e"} and [o["student_ids"] for o in ops] == [["a", "b", "c"], ["d"]] and ops[0]["label"] == "New class for Na, Nb, Nc"
    with pytest.raises(FixError) as refused:
        _ops_for(pupil(1, 3, "POD"), [{"date": "2027-02-02", "time_slot": "06:00 PM", "coach": "TRAINER1"}], {"scheduled_classes": []}, "Test")
    assert refused.value.status == 409 and "3 or more students" in str(refused.value)


# ─────────────────────────── the words ───────────────────────────

def test_a_type_called_class_is_not_followed_by_class_again():
    from app.config import class_words
    assert class_words("New Big class class with Ann") == "New Big class with Ann"
    assert class_words("Big class classes with one student") == "Big classes with one student"
    assert class_words("Group classes, a Squad class") == "Group classes, a Squad class"


def test_sentences_name_the_academys_types():
    from app.engine.reason_text import batch_type_word, type_words
    text = "{main}|{one_on_one}|{shared}|{shared_types}|{types_and}|{types_or}"
    standard = build_clevermate_config(json.load(open(golden.CONFIGS["current"], encoding="utf-8")), [])
    assert type_words(text, standard) == "Group|Individual|Group/Squad|Group / Squad|Individual, Squad and Group|Individual, Squad or Group"
    assert type_words(text, build_clevermate_config(document(), [])) == (
        "Big class|Private|Big class/Squad of six/Pod/Pair|Big class / Squad of six / Pod / Pair|"
        "Private, Pair, Pod, Squad of six and Big class|Private, Pair, Pod, Squad of six or Big class")
    assert batch_type_word("T") == "Tournament"


@pytest.mark.parametrize("text, code", [("G Beginner1", "G"), ("Beginner 1 limited", "L"), ("L Basic 2", "L"), ("basic individual", "I"), ("Intermediate 2", "I"),
                                        ("Squad 3", "L"), ("Beginner 1", ""), ("", ""), (None, "")])
def test_the_type_of_a_batch_name_in_an_uploaded_file(text, code):
    assert batch_type_in(text, build_clevermate_config(json.load(open(golden.CONFIGS["current"], encoding="utf-8")), [])) == code


def test_the_list_of_weights_names_the_academys_own_types():
    """It is made when the engine starts, before the academy is known, so it follows every new configuration (a saved copy never wins)."""
    from app.academy_defaults import STANDARD
    from app.clevermate_config import refresh_engine_settings
    from app.engine.suggestion_engine import ENGINE_SETTINGS
    for doc, words in ((STANDARD, "Group/Squad class"), (document(), "Big class/Squad of six/Pod/Pair class")):
        ENGINE_SETTINGS["objective_labels"]["solo_new_class"] = "Each new Group/Limited class that starts with one student"
        refresh_engine_settings(build_clevermate_config(doc, []))
        assert ENGINE_SETTINGS["objective_labels"]["solo_new_class"] == f"Each new {words} that starts with one student"

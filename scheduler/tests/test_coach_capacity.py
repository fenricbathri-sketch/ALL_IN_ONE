"""
Several classes of one coach at the same time (build step 3, docs/features/14_dynamic_academy_config.md §2.5): the shared check
itself, on the made-up academy of made_up_academy.py. test_parallel_classes.py takes the same rules through every path.
"""
import itertools

import pytest

from app.academy_defaults import original_form
from app.clevermate_config import build_clevermate_config
from app.engine.coach_capacity import Busy, clash, limits_of, parallel_on, too_many_students, weekly_tracks
from app.engine.rule_engine import check_intervals_overlap
from tests import made_up_academy as academy


def config(own=None, types=("P", "POD", "M"), **rules):
    """The made-up academy with "one class at a time" OFF; `types` may run beside another class; own = {coach: own rule}."""
    cm = academy.document(types={t: {"can_run_parallel": True} for t in types})
    cm["coach_rules"] = {"one_class_at_a_time": False, "max_parallel_classes": 3, "max_students_at_once": None, "parallel_same_level_only": True, **rules}
    staff = academy.coaches()
    for c in staff:
        c.update((own or {}).get(c["coach_name"], {}))
    return build_clevermate_config(cm, staff)


def at(start, code="POD", level=3, students=3, minutes=60, **extra):
    h, _, m = str(start).partition(":")
    return Busy(int(h) * 60 + int(m or 0), minutes, extra.pop("class_id", f"{code}@{start}"), (f"Level {level}",), code, students, **extra)


def kind(new, others, cfg, coach="TRAINER1"):
    found = clash(coach, new, others, cfg)
    return found.kind if found else None


def test_on_is_any_overlap_whatever_the_rest_says():
    """ON = as always, also when types may run beside others and a coach has an own rule."""
    for cfg in (config(one_class_at_a_time=True, own={"TRAINER1": {"parallel_mode": "parallel", "max_parallel_classes": 6}}),
                build_clevermate_config(academy.document(), academy.coaches())):
        assert not parallel_on(cfg) and limits_of("TRAINER1", cfg) == (1, None)
        for a, b in itertools.product(range(17 * 60, 21 * 60, 15), repeat=2):
            found = clash("TRAINER1", Busy(a, levels=("Level 3",), batch_type="POD"), [Busy(b, levels=("Level 3",), batch_type="POD")], cfg)
            assert bool(found) == check_intervals_overlap(a, b, 60)
            assert found is None or found.kind == "overlap"


def test_off_allows_three_and_refuses_the_fourth():
    cfg = config()
    three = [at(18, class_id=f"C{i}") for i in range(3)]
    assert kind(at(18), three[:1], cfg) is None
    assert kind(at(18), three[:2], cfg) is None
    assert kind(at(18), three, cfg) == "classes"
    assert kind(at(19), three, cfg) is None, "the next hour is free"


def test_a_class_where_the_coach_must_be_alone_is_never_doubled():
    cfg = config(types=("P", "POD", "M", "SOLO"), parallel_same_level_only=False)
    assert kind(at(18, "SOLO", students=1), [at(18)], cfg) == "alone"
    assert kind(at(18), [at(18, "SOLO", students=1)], cfg) == "alone"
    assert kind(at(18, "BIG"), [at(18)], cfg) == "alone", "this type may not run beside another"
    assert kind(at(18), [at(18, "BIG")], cfg) == "alone"
    assert kind(at(18), [at(18, tournament=True)], cfg) == "alone"
    assert kind(at(18, tournament=True), [at(18)], cfg) == "alone"
    assert kind(at(18), [at("17:00", tournament=True, minutes=90)], cfg) == "alone", "a tournament is longer than a class"


def test_same_level_only_unless_the_academy_allows_more():
    other = [at(18, level=4)]
    assert kind(at(18, level=3), other, config()) == "level"
    assert kind(at(18, level=3), other, config(parallel_same_level_only=False)) is None
    assert kind(Busy(18 * 60, batch_type="POD"), [at(18)], config()) == "level", "an unknown level is not the same level"


def test_the_fullest_minute_counts_not_every_class_it_touches():
    cfg = config(max_parallel_classes=2, max_students_at_once=7)
    half_past = at("18:30", students=3)
    assert kind(half_past, [at(18, students=3), at(19, students=3)], cfg) is None, "two at once, never three"
    assert kind(half_past, [at(18), at("18:45")], cfg) == "classes"
    assert kind(half_past, [at(18, students=4), at(19, students=4)], cfg) is None, "7 at once, not 11"
    assert kind(half_past, [at(18, students=3), at(19, students=5)], cfg) == "students"


def test_a_student_joining_counts_for_the_students_at_once():
    cfg = config(max_students_at_once=8)
    assert too_many_students("TRAINER1", at(18, students=5), [at(18, students=3)], cfg) is None
    assert too_many_students("TRAINER1", at(18, students=5), [at(18, students=4)], cfg).kind == "students"
    assert too_many_students("TRAINER1", at(18, students=9), [at(19, students=4)], cfg) is None, "the class size has its own rule"
    assert too_many_students("TRAINER1", at(18, students=5), [at(18, students=4)], config()) is None, "no limit set"
    on = config(one_class_at_a_time=True, max_students_at_once=2)
    assert too_many_students("TRAINER1", at(18, students=5), [at(18, students=4)], on) is None, "ON: as always"


def test_a_coachs_own_rule_wins_over_the_academys():
    cfg = config(own={"TRAINER1": {"parallel_mode": "one_only"}, "TRAINER2": {"parallel_mode": "parallel", "max_parallel_classes": 4, "max_students_at_once": 10}},
                 max_parallel_classes=2, max_students_at_once=6)
    assert sorted(cfg.coach_parallel) == ["TRAINER1", "TRAINER2"]
    assert limits_of("TRAINER1", cfg) == (1, None) and limits_of("trainer2", cfg) == (4, 10) and limits_of("TRAINER3", cfg) == (2, 6)
    one = [at(18)]
    assert [kind(at(18), one, cfg, c) for c in ("TRAINER1", "TRAINER2", "TRAINER3")] == ["overlap", None, None]
    assert [kind(at(18), [at(18), at(18)], cfg, c) for c in ("TRAINER2", "TRAINER3")] == [None, "classes"]


def test_a_coach_without_an_own_rule_changes_nothing_in_the_configuration():
    """Else every built month would turn "Out of date" with the update."""
    plain = build_clevermate_config(academy.document(), academy.coaches()).model_dump()
    assert plain["coach_parallel"] == {} and "coach_parallel" not in original_form(plain)
    staff = academy.coaches()
    staff[0].update(parallel_mode="academy_default", max_parallel_classes=None, max_students_at_once=None)
    assert build_clevermate_config(academy.document(), staff).model_dump() == plain


POD, PAIR = ("POD", "Level 3"), ("P", "Level 3")


@pytest.mark.parametrize("what, rows, tracks", [
    ("one class every week", [("a", "01", "AB", POD), ("b", "08", "AB", POD), ("c", "15", "CD", PAIR)], {"a": 1, "b": 1, "c": 1}),
    ("two classes keep their students", [("a", "01", "AB", POD), ("b", "01", "CD", POD), ("d", "08", "AB", POD), ("c", "08", "CD", POD)],
     {"a": 1, "b": 2, "d": 1, "c": 2}),
    ("the second class starts a week later", [("a", "01", "AB", POD), ("b", "08", "CD", POD), ("c", "08", "ABE", POD)], {"a": 1, "b": 2, "c": 1}),
    ("all students changed: the same kind continues", [("a", "01", "AB", POD), ("b", "01", "CD", PAIR), ("c", "08", "EF", PAIR), ("d", "08", "GH", POD)],
     {"a": 1, "b": 2, "c": 2, "d": 1}),
    ("a student who moved does not pull the class along", [("a", "01", "ABC", POD), ("b", "01", "DEF", POD), ("c", "08", "AB", POD), ("d", "08", "CDEF", POD)],
     {"a": 1, "b": 2, "c": 1, "d": 2}),
])
def test_telling_weekly_classes_of_one_time_apart(what, rows, tracks):
    assert weekly_tracks(rows) == tracks, what
    for other_order in itertools.permutations(rows):
        assert weekly_tracks(other_order) == tracks, "the order of the list changes nothing"


def test_own_limits_count_only_with_a_rule_of_their_own():
    from app.engine.coach_capacity import limits_of
    cfg = config(max_students_at_once=20, own={"TRAINER1": {"parallel_mode": "academy_default", "max_parallel_classes": 6},
                                               "TRAINER2": {"parallel_mode": "parallel", "max_parallel_classes": 6}, "TRAINER3": {"parallel_mode": "one_only"}})
    assert [limits_of(f"TRAINER{n}", cfg) for n in (1, 2, 3, 4)] == [(3, 20), (6, 20), (1, None), (3, 20)]


def test_the_rule_is_described_as_the_academy_set_it():
    from app.engine.coach_capacity import in_words
    assert in_words(config(one_class_at_a_time=True)) is None and in_words(config(types=())) is None
    name, text = in_words(config(max_students_at_once=12))
    assert name == "Classes at the same time per coach"
    assert text.startswith("A coach may teach up to 3 classes at the same time with at most 12 students together, all of the same level, only of these batch types: Pair, Pod, Squad of six.")
    assert "same level" not in in_words(config(parallel_same_level_only=False))[1]

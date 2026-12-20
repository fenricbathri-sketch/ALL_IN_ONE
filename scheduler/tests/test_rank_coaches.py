"""
The ONE coach ranking — MASTER_ENGINEERING_PROMPT Part B acceptance tests T1–T14, T20, T21 (T15–T19, T22 need the
callers and the Coaches page: Phase 7 / 8). Made-up coaches and levels only (CLAUDE.md rule 8). No database.
"""
from datetime import date

import pytest

from app.engine.coach_ranking import (ACTIVE, COORDINATOR, DEPARTED, EXCLUDED, INACTIVE, LAST_RESORT, NORMAL, PRIMARY,
                                      TOURNAMENT, VACANT_TAKEOVER, CoachSpec, LevelEntry, RankRequest, RankingContext,
                                      rank_coaches, rank_coaches_multi)

MON = date(2030, 3, 4)            # a Monday
EVENING = {"Monday": ((16 * 60, 21 * 60, 4),), "Tuesday": ((16 * 60, 21 * 60, 4),), "Sunday": ((9 * 60, 18 * 60, 3),)}
LEVELS = {f"Level {n}": n for n in range(1, 11)}


def coach(cid, **kw):
    kw.setdefault("weekly_hours", EVENING)
    return CoachSpec(coach_id=cid, **kw)


def ctx(coaches, priority, classes=(), **kw):
    return RankingContext(coaches, priority, LEVELS, classes, **kw)


def klass(coach_name, start, d=MON, cid=None, students=(), tournament=False):
    h, m = divmod(start, 60)
    return {"coach_name": coach_name, "date": d.isoformat(), "time_slot": f"{(h % 12) or 12:02d}:{m:02d} {'AM' if h < 12 else 'PM'}",
            "class_id": cid or f"{coach_name}-{d}-{start}", "student_ids": list(students), "is_tournament": tournament}


def req(levels=("Level 1",), start=17 * 60, d=MON, **kw):
    return RankRequest(levels=tuple(levels), date=d, start_min=start, **kw)


THREE = [coach("ALPHA"), coach("BRAVO"), coach("CHARLIE")]
L1 = {"Level 1": ["ALPHA", "BRAVO", "CHARLIE"]}


def test_t1_all_free_the_first_active_non_last_resort_coach_is_chosen():
    r = rank_coaches(req(), ctx(THREE, L1))
    assert r.chosen == "ALPHA"
    assert r.order() == ["ALPHA", "BRAVO", "CHARLIE"]
    assert r.ranked[0].reason.startswith("ALPHA: rank 1 for Level 1, normal tier, 0 classes this month")


def test_t2_a_class_at_4_30_blocks_a_4_00_request_by_interval_overlap():
    c = ctx(THREE, L1, [klass("ALPHA", 16 * 60 + 30)])
    r = rank_coaches(req(start=16 * 60), c)
    assert r.chosen == "BRAVO"
    assert [(b.coach_id, b.rule) for b in r.blocked] == [("ALPHA", "OVERLAP")]
    assert "4:30 PM" in r.blocked[0].reason


def test_t3_a_coach_at_the_daily_limit_is_blocked():
    tight = [coach("ALPHA", weekly_hours={"Monday": ((16 * 60, 21 * 60, 1),)}), coach("BRAVO"), coach("CHARLIE")]
    r = rank_coaches(req(start=19 * 60), ctx(tight, L1, [klass("ALPHA", 16 * 60)]))
    assert r.chosen == "BRAVO"
    assert [(b.coach_id, b.rule) for b in r.blocked] == [("ALPHA", "DAILY_CAP")]


def test_t4_outside_every_coach_hours_nobody_is_chosen_and_why_none_counts_it():
    r = rank_coaches(req(start=8 * 60), ctx(THREE, L1))
    assert r.chosen is None and r.ranked == ()
    assert {b.rule for b in r.blocked} == {"OUTSIDE_HOURS"}
    assert r.why_none == "No coach free: 3 outside hours"


def test_t5_a_last_resort_rank_1_coach_is_chosen_only_when_every_other_is_blocked():
    coaches = [coach("ALPHA", default_tier=LAST_RESORT), coach("BRAVO"), coach("CHARLIE")]
    assert rank_coaches(req(), ctx(coaches, L1)).order() == ["BRAVO", "CHARLIE", "ALPHA"]
    busy = ctx(coaches, L1, [klass("BRAVO", 17 * 60), klass("CHARLIE", 17 * 60)])
    assert rank_coaches(req(), busy).chosen == "ALPHA"
    # a per-level override does the same without touching the coach's other levels
    over = ctx(THREE, {"Level 1": [LevelEntry("ALPHA", LAST_RESORT), "BRAVO", "CHARLIE"]})
    assert rank_coaches(req(), over).chosen == "BRAVO"


def test_t6_the_student_current_coach_at_rank_3_is_chosen():
    c = ctx(THREE, L1, [klass("CHARLIE", 17 * 60, d=date(2030, 3, 5), students=["S1"])])
    r = rank_coaches(req(student_id="S1"), c)
    assert r.chosen == "CHARLIE" and r.ranked[0].continuity
    assert "the student's current coach" in r.ranked[0].reason
    # a preferred coach counts the same
    c2 = ctx(THREE, L1, student_preferred={"S2": "bravo"})
    assert rank_coaches(req(student_id="S2"), c2).chosen == "BRAVO"


def test_t7_a_continuity_coach_no_longer_qualified_is_blocked_not_chosen():
    c = ctx(THREE, {"Level 1": ["ALPHA", "BRAVO"]}, [klass("CHARLIE", 17 * 60, d=date(2030, 3, 5), students=["S1"])])
    r = rank_coaches(req(student_id="S1"), c)
    assert r.chosen == "ALPHA"
    assert ("CHARLIE", "NOT_QUALIFIED") in [(b.coach_id, b.rule) for b in r.blocked]


def test_t8_a_mixed_class_needs_both_lists_and_ranks_by_the_highest_level():
    pri = {"Level 4": ["ALPHA", "BRAVO", "CHARLIE"], "Level 7": ["CHARLIE", "BRAVO"]}
    r = rank_coaches(req(levels=("Level 4", "Level 7")), ctx(THREE, pri))
    assert r.order() == ["CHARLIE", "BRAVO"]
    assert [(b.coach_id, b.rule) for b in r.blocked] == [("ALPHA", "NOT_QUALIFIED")]
    assert r.ranked[0].reason.startswith("CHARLIE: rank 1 for Level 7")
    # Level 1 never matches Level 10 (exact names)
    pri10 = {"Level 10": ["ALPHA"], "Level 1": ["BRAVO"]}
    assert rank_coaches(req(levels=("Level 1",)), ctx(THREE, pri10)).order() == ["BRAVO"]


def test_t9_a_coordinator_is_refused_a_regular_class_and_first_for_a_tournament():
    coaches = THREE + [coach("ZULU", role=COORDINATOR)]
    pri = {"Level 1": ["ALPHA", "BRAVO", "CHARLIE"]}
    regular = rank_coaches(req(), ctx(coaches, pri))
    assert ("ZULU", "COORDINATOR") in [(b.coach_id, b.rule) for b in regular.blocked]
    sunday = date(2030, 3, 10)
    tour = rank_coaches(req(d=sunday, start=10 * 60, kind=TOURNAMENT), ctx(coaches, pri, coordinator_order=["ZULU"]))
    assert tour.order()[0] == "ZULU"
    assert tour.order()[1:] == ["ALPHA", "BRAVO", "CHARLIE"]


def test_t10_a_departed_coach_in_an_imported_list_is_stripped_everywhere():
    coaches = [coach("ALPHA", status=DEPARTED), coach("BRAVO"), coach("CHARLIE")]
    r = rank_coaches(req(), ctx(coaches, L1))
    assert "ALPHA" not in r.order() and "ALPHA" not in [b.coach_id for b in r.blocked]
    assert r.order() == ["BRAVO", "CHARLIE"]


def test_t11_an_alias_and_the_canonical_id_are_the_same_coach():
    coaches = [coach("JON", aliases=("JONATHAN",)), coach("BRAVO")]
    c = ctx(coaches, {"Level 1": ["Jonathan ", "BRAVO"]}, [klass("JON", 17 * 60)])
    r = rank_coaches(req(), c)
    assert [(b.coach_id, b.rule) for b in r.blocked] == [("JON", "OVERLAP")]
    c2 = ctx(coaches, {"Level 1": ["JON", "BRAVO"]}, [klass("jonathan", 17 * 60)])
    assert [(b.coach_id, b.rule) for b in rank_coaches(req(), c2).blocked] == [("JON", "OVERLAP")]


def test_t12_over_the_monthly_target_is_information_only():
    coaches = [coach("ALPHA", monthly_target_max=2), coach("BRAVO")]
    busy = [klass("ALPHA", 18 * 60, d=date(2030, 3, 5)), klass("ALPHA", 18 * 60, d=date(2030, 3, 12)),
            klass("BRAVO", 17 * 60)]
    r = rank_coaches(req(), ctx(coaches, {"Level 1": ["ALPHA", "BRAVO"]}, busy))
    assert r.chosen == "ALPHA"
    assert "over the monthly target (information only)" in r.ranked[0].reason


def test_t13_a_tie_on_k1_to_k6_goes_to_the_older_last_assignment_and_flips_after_a_placement():
    # One level list gives every coach a different rank, so a real K1–K6 tie is a tournament: each coach is first in
    # one of its levels (best rank 1), same tier, same load
    coaches = [coach("ALPHA"), coach("BRAVO")]
    pri = {"Level 3": ["ALPHA"], "Level 4": ["BRAVO"]}
    sunday = date(2030, 3, 10)
    c = ctx(coaches, pri, last_assigned={"ALPHA": "2030-03-01T10:00", "BRAVO": "2030-02-01T10:00"})
    ask = req(levels=("Level 3", "Level 4"), d=sunday, start=10 * 60, kind=TOURNAMENT)
    r = rank_coaches(ask, c)
    assert r.ranked[0].sort_key[:7] == r.ranked[1].sort_key[:7], "tied on K1–K6 (the wave is the third)"
    assert r.order() == ["BRAVO", "ALPHA"], "older last_assigned first"
    c.place("BRAVO", date(2030, 4, 7), 10 * 60, class_id="NEW-1", is_tournament=True)   # another month: March load unchanged
    assert rank_coaches(ask, c).order() == ["ALPHA", "BRAVO"], "flips after BRAVO is given a new class"


def test_t13b_never_assigned_counts_as_oldest_and_unplace_restores_everything():
    coaches = [coach("ALPHA"), coach("BRAVO")]
    c = ctx(coaches, {"Level 1": ["ALPHA", "BRAVO"]}, last_assigned={"ALPHA": "2030-03-01T10:00"})
    assert c.last_assigned.get("BRAVO", -1) < c.last_assigned["ALPHA"]
    before = rank_coaches(req(start=18 * 60), c)
    token = c.place("ALPHA", MON, 18 * 60, class_id="TRY-1", student_ids=["S9"])
    assert [(b.coach_id, b.rule) for b in rank_coaches(req(start=18 * 60), c).blocked] == [("ALPHA", "OVERLAP")]
    c.unplace(token)
    assert rank_coaches(req(start=18 * 60), c) == before


def test_t14_the_same_request_twice_gives_the_same_answer():
    c = ctx(THREE + [coach("DELTA", status=INACTIVE)], {"Level 1": ["DELTA", "ALPHA", "BRAVO", "CHARLIE"]},
            [klass("BRAVO", 17 * 60)])
    assert rank_coaches(req(), c) == rank_coaches(req(), c)
    r = rank_coaches(req(), c)
    assert [(b.coach_id, b.rule) for b in r.blocked] == [("DELTA", "NOT_ACTIVE"), ("BRAVO", "OVERLAP")]


def test_inactive_coach_keeps_their_place_for_reactivation():
    pri = {"Level 1": ["DELTA", "ALPHA"]}
    off = rank_coaches(req(), ctx([coach("DELTA", status=INACTIVE), coach("ALPHA")], pri))
    on = rank_coaches(req(), ctx([coach("DELTA"), coach("ALPHA")], pri))
    assert off.chosen == "ALPHA" and on.chosen == "DELTA" and on.ranked[0].rank == 1


def test_excluded_and_tournament_only_coaches():
    coaches = [coach("ALPHA", tournaments=EXCLUDED), coach("BRAVO", tournaments="ONLY"), coach("CHARLIE")]
    regular = rank_coaches(req(), ctx(coaches, L1))
    assert regular.order() == ["ALPHA", "CHARLIE"]
    assert ("BRAVO", "TOURNAMENT_EXCLUDED") in [(b.coach_id, b.rule) for b in regular.blocked]
    tour = rank_coaches(req(d=date(2030, 3, 10), start=10 * 60, kind=TOURNAMENT), ctx(coaches, L1))
    assert tour.order() == ["BRAVO", "CHARLIE"]
    assert ("ALPHA", "TOURNAMENT_EXCLUDED") in [(b.coach_id, b.rule) for b in tour.blocked]


def test_tournament_last_resort_and_best_rank_across_levels():
    coaches = [coach("ALPHA", tournament_tier=LAST_RESORT), coach("BRAVO"), coach("CHARLIE")]
    pri = {"Level 3": ["ALPHA", "CHARLIE", "BRAVO"], "Level 4": ["BRAVO"]}
    tour = rank_coaches(req(levels=("Level 3", "Level 4"), d=date(2030, 3, 10), start=10 * 60, kind=TOURNAMENT), ctx(coaches, pri))
    assert tour.order() == ["BRAVO", "CHARLIE", "ALPHA"], "best (lowest) rank across levels; last resort stays last"
    # regular classes are unchanged by the tournament tier
    assert rank_coaches(req(levels=("Level 3",)), ctx(coaches, pri)).chosen == "ALPHA"


def test_exclude_class_ids_frees_the_class_being_moved():
    c = ctx(THREE, L1, [klass("ALPHA", 17 * 60, cid="MOVING")])
    assert rank_coaches(req(), c).chosen == "BRAVO"
    freed = rank_coaches(req(exclude_class_ids=("MOVING",)), c)
    assert freed.chosen == "ALPHA" and freed.ranked[0].load == 0


def test_primary_tier_sorts_before_rank_and_continuity_before_tier():
    coaches = [coach("ALPHA"), coach("BRAVO", default_tier=PRIMARY), coach("CHARLIE")]
    assert rank_coaches(req(), ctx(coaches, L1)).order()[0] == "BRAVO"
    c = ctx(coaches, L1, [klass("CHARLIE", 17 * 60, d=date(2030, 3, 5), students=["S1"])])
    assert rank_coaches(req(student_id="S1"), c).chosen == "CHARLIE"
    off = ctx(coaches, L1, [klass("CHARLIE", 17 * 60, d=date(2030, 3, 5), students=["S1"])], continuity_beats_tier=False)
    assert rank_coaches(req(student_id="S1"), off).order()[:2] == ["BRAVO", "CHARLIE"]


def test_under_target_coaches_come_before_fuller_ones_of_the_same_rank_band():
    coaches = [coach("ALPHA"), coach("BRAVO")]
    pri = {"Level 1": [LevelEntry("ALPHA"), LevelEntry("BRAVO")]}
    busy = [klass("ALPHA", 18 * 60, d=date(2030, 3, d)) for d in (5, 6, 7, 12, 13)]
    keys = {r.coach_id: r.sort_key for r in rank_coaches(req(), ctx(coaches, pri, busy)).ranked}
    assert keys["ALPHA"][4] == 1 and keys["BRAVO"][4] == 0, "K4: below light_coach_monthly_classes (5)"


def test_duplicates_on_load_keep_the_first_place_with_a_warning():
    c = ctx(THREE, {"Level 1": ["BRAVO", "ALPHA", "bravo"]})
    assert c.priority["Level 1"] == (LevelEntry("BRAVO"), LevelEntry("ALPHA"))
    assert c.warnings and "BRAVO" in c.warnings[0]


def test_t20_a_four_date_takeover_puts_the_coach_free_on_every_date_first():
    coaches = [coach("ALPHA"), coach("BRAVO")]
    pri = {"Level 1": ["BRAVO", "ALPHA"]}                 # BRAVO ranks higher
    dates = [date(2030, 3, d) for d in (4, 11, 18, 25)]   # four Mondays
    c = ctx(coaches, pri, [klass("BRAVO", 17 * 60, d=dates[2])])
    res = rank_coaches_multi([req(d=d, kind=VACANT_TAKEOVER) for d in dates], c)
    assert res.chosen == "ALPHA"
    assert [r.coach_id for r in res.ranked] == ["ALPHA", "BRAVO"]
    bravo = res.ranked[1]
    assert len(bravo.free_dates) == 3
    assert bravo.blocked_dates == (("2030-03-18", "OVERLAP", bravo.blocked_dates[0][2]),)
    assert "5:00 PM" in bravo.blocked_dates[0][2]


def test_t21_a_level_with_an_empty_list_has_no_coach_and_says_so():
    r = rank_coaches(req(levels=("Level 9",)), ctx(THREE, {"Level 9": []}))
    assert r.chosen is None and r.why_none == "No active coach is listed for Level 9"
    only_inactive = ctx([coach("ALPHA", status=INACTIVE)], {"Level 9": ["ALPHA"]})
    assert rank_coaches(req(levels=("Level 9",)), only_inactive).why_none == "No active coach is listed for Level 9"


def test_engine_adapter_builds_a_context_from_the_configuration():
    """The adapter maps today's data (decision 3) and answers hours with the rule book's own functions."""
    from app.config import SystemConfig
    from app.engine.coach_ranking import context_from_engine
    from app.models.coach import CoachModel as Coach
    cfg = SystemConfig()
    level = next(iter(cfg.coach_priority))
    names = list(cfg.coach_priority[level])[:2]
    coaches = [Coach(coach_name=n) for n in names]
    c = context_from_engine(cfg, [], [], coaches)
    assert all(c.specs[n.strip().upper()].status == ACTIVE for n in names)
    r1 = rank_coaches(req(levels=(level,), start=18 * 60), c)
    assert r1 == rank_coaches(req(levels=(level,), start=18 * 60), c)
    assert set(r1.order()) | {b.coach_id for b in r1.blocked} >= {n.strip().upper() for n in names}

"""
Phase 7 (MASTER_ENGINEERING_PROMPT Part B2): every engine feature orders coaches the way the one coach ranking does.

T15  the same order everywhere (placer, suggestions, ranking, tournaments, solver cost)
T22  only app/engine/coach_ranking.py reads a place in config.coach_priority to order coaches
Owner rule 2026-12-13: changing the priority list never moves an existing class; only a NEW student's placement follows it.
"""
import os
import re
from datetime import date

import pytest

from app.config import SystemConfig, tournament_coach_order
from app.engine.coach_ranking import (UNLISTED, CoachSpec, RankingContext, RankRequest, class_position, cost_steps,
                                      coaches_for_levels, priority_order, priority_position, rank_coaches,
                                      tournament_position)
from app.engine.coach_selector import NewPlacementCoachRules
from app.models.coach import CoachModel
from tests.test_absolute_v3_rules import (classes_of, fresh_db, install_absolute, run_month, student,  # noqa: F401
                                          weekly)

LEVEL = "Beginner 2"


def _subsequence(seq, of):
    """seq keeps the relative order of `of`."""
    pos = [of.index(x) for x in seq]
    return pos == sorted(pos)


def test_t15_every_site_orders_coaches_like_the_ranking():
    cfg = SystemConfig()
    listed = [n.strip().upper() for n in cfg.coach_priority[LEVEL]]
    assert priority_order(cfg, LEVEL) == listed

    # the ranking itself, with every coach free and no history: K3 decides, so the list order comes back
    wide = {d: ((0, 24 * 60, 10),) for d in ("Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday")}
    ctx = RankingContext([CoachSpec(coach_id=c, weekly_hours=wide) for c in listed], {LEVEL: listed}, {LEVEL: 4})

    class Wide:
        def hours(self, spec, weekday, start_min, duration):
            return True, 10

        def leave(self, spec, d):
            return None
    ctx.facts = Wide()
    got = rank_coaches(RankRequest(levels=(LEVEL,), date=date(2030, 3, 4), start_min=18 * 60), ctx).order()
    assert got == listed

    # the v1 placer / v2 realiser (NewPlacementCoachRules): qualified coaches in the same order
    rules = NewPlacementCoachRules([CoachModel(coach_name=c) for c in listed], cfg, {})
    q = rules.qualified_coaches(LEVEL)
    assert q and _subsequence(q, listed)
    assert [rules.priority_rank(c, LEVEL) for c in q] == sorted(rules.priority_rank(c, LEVEL) for c in q)

    # solver / suggestion cost: one step per place, no cap; unlisted = one step past the last
    steps = [cost_steps(cfg, c, [LEVEL]) for c in listed]
    assert steps == list(range(len(listed)))
    assert cost_steps(cfg, "NOBODY", [LEVEL]) == len(listed)
    assert priority_position(cfg, "NOBODY", LEVEL) == UNLISTED

    # tournaments: teachers keep the list order (excluded never; last resort last)
    tour = [c for c in tournament_coach_order([LEVEL], listed, cfg, "Saturday")]
    excluded = {c.upper() for c in cfg.tournament_rules.excluded_coaches}
    lowest = {c.upper() for c in cfg.tournament_rules.lowest_priority_coaches}
    assert not (set(tour) & excluded)
    teachers = [c for c in tour if c not in lowest]
    assert _subsequence(teachers, listed) and tour[len(teachers):] == [c for c in tour if c in lowest]

    # a vacant class takeover (effective schedule): rank_coaches on the engine's own context, list order kept
    from app.engine.coach_ranking import VACANT_TAKEOVER, context_from_engine
    eng = context_from_engine(cfg, [], [], [CoachModel(coach_name=c) for c in listed])
    took = rank_coaches(RankRequest(levels=(LEVEL,), date=date(2030, 3, 4), start_min=18 * 60, kind=VACANT_TAKEOVER), eng).order()
    assert len(took) >= 2 and _subsequence(took, listed)

    # Move class (reschedule grid): with no history the qualified coaches come in the list order, the current coach first
    from app.engine_v2.reschedule import _order
    cells = [{"coach": c, "current": False, "qualified": True, "knows_students": 0, "wave": 1, "priority": class_position(cfg, c, [LEVEL])}
             for c in reversed(listed)]
    assert [c["coach"] for c in _order(cells)] == listed
    # ... and the one order for a new class: the same list while nobody is busier than 80 %
    from app.engine.coach_load import MonthLoad
    month = MonthLoad(cfg, "2030-03", [])
    assert sorted(reversed(listed), key=lambda c: month.order(c, [LEVEL])) == listed
    cells[0]["current"] = True
    assert _order(cells)[0]["coach"] == listed[-1]


def test_t15_mixed_classes_rank_by_the_highest_level_and_tournaments_by_the_best_place():
    cfg = SystemConfig()
    low, high = "Beginner 1", "Beginner 2"
    for c in set(cfg.coach_priority[low]) & set(cfg.coach_priority[high]):
        assert class_position(cfg, c, [low, high]) == priority_position(cfg, c, high)
        assert tournament_position(cfg, c, [low, high]) == min(priority_position(cfg, c, low), priority_position(cfg, c, high))
    both = coaches_for_levels(cfg, [low, high])
    assert set(both) == {n.upper() for n in cfg.coach_priority[low] + cfg.coach_priority[high]}


# ── T22: one place reads priority positions ──────────────────────────────────

APP = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "app")
# Files that keep or edit the lists themselves (no ordering): the configuration, the Clevermate builder, the in-memory
# list editors (master data, what-if capacity, sandbox, startup sync) and the coach reference (collects names).
LIST_KEEPERS = {"config.py", "clevermate_config.py", "master_data_service.py", "capacity.py", "sandbox.py", "main.py",
                "rule_engine.py"}
FORBIDDEN = [
    (re.compile(r"coach_priority[^\n]*\.index\("), "reads a coach's place with .index()"),
    (re.compile(r"\.index\([^)\n]*\)[^\n]*else\s+9{2,3}\b"), "a 99 / 999 sentinel for an unlisted coach"),
    (re.compile(r"min\(\s*\d+\s*,[^\n]*priority_rank|min\([^\n]*coach_rank\([^\n]*\),\s*\d+\)"), "a cap on the priority cost"),
]


def _app_files():
    for root, _, files in os.walk(APP):
        for f in files:
            if f.endswith(".py"):
                yield os.path.join(root, f)


def test_t22_only_the_ranking_reads_priority_positions():
    bad = []
    for path in _app_files():
        name = os.path.basename(path)
        if name == "coach_ranking.py":
            continue
        with open(path, encoding="utf-8") as f:
            text = f.read()
        for rx, why in FORBIDDEN:
            for m in rx.finditer(text):
                line = text.count("\n", 0, m.start()) + 1
                bad.append(f"{os.path.relpath(path, APP)}:{line} {why}")
        if name not in LIST_KEEPERS:
            for m in re.finditer(r"coach_priority(\.get\(|\[)", text):
                after = text[m.end():m.end() + 120].split("\n")[0]
                if re.match(r"[^\]]*\]\s*=[^=]", after):  # an assignment edits a list; it does not order coaches
                    continue
                line = text.count("\n", 0, m.start()) + 1
                bad.append(f"{os.path.relpath(path, APP)}:{line} reads a level's list (use app.engine.coach_ranking)")
    assert not bad, "\n".join(bad)


# ── owner rule: a priority change only affects NEW placements ───────────────

def _routines(res, sids):
    return sorted((c.date, c.time_slot, c.coach_name.upper(), sid) for c in res.scheduled_classes for sid in c.student_ids
                  if sid in sids)


def test_a_priority_change_keeps_every_existing_class_and_moves_only_new_students(fresh_db):  # noqa: F811
    level = "Basic 2"
    e1 = student("PW_E1", level, "I", required=4)
    e2 = student("PW_E2", level, "I", required=4)
    # (both on Tuesdays: the same number of classes each, so only the list decides between the two)
    install_absolute([e1, e2], weekly("Tuesday", "06:00 PM", "BRYN", [e1]) + weekly("Tuesday", "07:00 PM", "ABBY", [e2]))
    new = student("PW_N1", level, "I", required=4, only_days=["Wednesday"])
    coaches = [CoachModel(coach_name=n) for n in ("BRYN", "ABBY")]

    before_cfg = SystemConfig()
    assert [n.upper() for n in before_cfg.coach_priority[level]][:2] == ["BRYN", "ABBY"]
    before = run_month([e1, e2, new], coaches, 2026, 11, before_cfg)

    after_cfg = SystemConfig()
    names = list(after_cfg.coach_priority[level])
    names[0], names[1] = names[1], names[0]            # ABBY moves up, BRYN down
    after_cfg.coach_priority[level] = names
    after = run_month([e1, e2, new], coaches, 2026, 11, after_cfg)

    # existing students: every class identical (same dates, times and coach) — nobody is moved by the swap
    assert _routines(before, {"PW_E1", "PW_E2"}) == _routines(after, {"PW_E1", "PW_E2"})
    assert {c.coach_name.upper() for c in classes_of(after, "PW_E1")} == {"BRYN"}
    assert {c.coach_name.upper() for c in classes_of(after, "PW_E2")} == {"ABBY"}
    # the new student follows the list: the first-priority coach first
    got_before = {c.coach_name.upper() for c in classes_of(before, "PW_N1")}
    got_after = {c.coach_name.upper() for c in classes_of(after, "PW_N1")}
    assert got_before and got_after
    assert "BRYN" in got_before and "ABBY" in got_after


def test_removing_a_coach_from_a_level_keeps_the_classes_and_flags_them_for_review(fresh_db):  # noqa: F811
    """Owner rule + Part B2: Remove never moves a class. The existing student keeps every class with BRYN; the new
    student goes to the next coach on the list; the kept classes are flagged COACH_NOT_QUALIFIED (Action Center: Decision)."""
    from app.outputs.attention_issues import schedule_rule_issues
    from app.engine.coach_ranking import is_listed
    level = "Basic 2"
    e1 = student("PR_E1", level, "I", required=4)
    install_absolute([e1], weekly("Monday", "06:00 PM", "BRYN", [e1]))
    new = student("PR_N1", level, "I", required=4, only_days=["Wednesday"])
    coaches = [CoachModel(coach_name=n) for n in ("BRYN", "ABBY")]

    before_cfg = SystemConfig()
    before = run_month([e1, new], coaches, 2026, 11, before_cfg)
    after_cfg = SystemConfig()
    after_cfg.coach_priority[level] = [n for n in after_cfg.coach_priority[level] if n.upper() != "BRYN"]
    after = run_month([e1, new], coaches, 2026, 11, after_cfg)

    kept = _routines(after, {"PR_E1"})
    assert kept and kept == _routines(before, {"PR_E1"})              # not dropped, not moved
    assert {c.coach_name.upper() for c in classes_of(after, "PR_E1")} == {"BRYN"}
    assert "BRYN" not in {c.coach_name.upper() for c in classes_of(after, "PR_N1")}

    student_map = {s["student_id"]: s for s in (e1, new)}
    as_dicts = [{"date": c.date, "time_slot": c.time_slot, "coach_name": c.coach_name, "student_ids": list(c.student_ids)}
                for c in after.scheduled_classes]
    flagged = [i for i in schedule_rule_issues("2026-11", as_dicts, student_map, after_cfg) if i["category"] == "COACH_NOT_QUALIFIED"]
    assert len(flagged) == 1 and "BRYN" in flagged[0]["message"] and "Monday" in flagged[0]["message"]
    # a suggestion from the one ranking: a listed coach, never the unlisted one, free on the slot's dates
    msg = flagged[0]["message"]
    assert "Suggested listed coaches: " in msg
    suggested = msg.split("Suggested listed coaches: ")[1].split(".")[0]
    assert "BRYN" not in suggested
    first = suggested.split(" (")[0]
    assert is_listed(after_cfg, first, level), suggested
    assert not [i for i in schedule_rule_issues("2026-11", as_dicts, student_map, before_cfg) if i["category"] == "COACH_NOT_QUALIFIED"]


# ── Phase 8: one place edits the lists ───────────────────────────────────────

def test_the_engine_matrix_edits_are_refused_in_clevermate(fresh_db, monkeypatch):  # noqa: F811
    """Clevermate's lists live in its database (Coaches → Coach priority); an in-memory edit here would be lost."""
    from fastapi.testclient import TestClient
    import app.clevermate_config as cc
    from app.main import app
    client = TestClient(app)
    monkeypatch.setattr(cc, "clevermate_profile_active", lambda: True)
    for method, path, body in [("post", "/api/master/coaches/priority/move", {"level": "Basic 2", "coach_name": "ABBY", "direction": "up"}),
                               ("post", "/api/master/coaches/priority/add", {"level": "Basic 2", "coach_name": "ABBY"}),
                               ("post", "/api/master/coaches/priority", {"level": "Basic 2", "coach_name": "ABBY", "new_priority": 1})]:
        r = getattr(client, method)(path, json=body)
        assert r.status_code == 410, (path, r.status_code, r.text)
        assert "Coaches" in r.json()["detail"]
    r = client.delete("/api/master/coaches/priority", params={"level": "Basic 2", "coach_name": "ABBY"})
    assert r.status_code == 410

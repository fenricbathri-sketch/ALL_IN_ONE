"""Excel start, step 2 (docs/PLAN_excel_start_2026-12-21.md section 3): a student's own classes a month. Made-up people only.

The database works out which number wins (web/scripts/db/ownMonthlyClasses.test.ts); here: the Build gives exactly that number,
also when the academy counts by usual weekdays, and a month already built keeps its number until its next Build.
"""
from collections import Counter

import pytest

from tests.test_absolute_v3_rules import fresh_db  # noqa: F401
from tests.test_days_off_and_tournaments import MONTH, _lock_month, api, change_document, install, pupils, weekly  # noqa: F401


def set_own(sid, count):
    import app.main as m
    from app.storage.database import load_master_data_db, save_single_student_db
    rec = next(s for s in load_master_data_db()["students"] if s["student_id"] == sid)
    save_single_student_db(dict(rec, required_classes=count, own_monthly_classes=count))
    m.ensure_active_data()


def per_student(classes):
    return Counter(sid for c in classes for sid in c["student_ids"])


@pytest.mark.parametrize("mode", ["fixed", "usual_weekdays"])
@pytest.mark.parametrize("engine", ["v1", "v2"])
def test_the_build_gives_a_student_their_own_number(api, engine, mode):  # noqa: F811
    """Four pupils with a weekly class; one has the own number 3, another 7: April gives 3 and 7, whatever the academy counts by."""
    people = pupils(4)
    install(people, weekly("A", people))
    _lock_month(MONTH)
    change_document(lambda doc: doc["scheduling"].update(quota_mode=mode))
    less, more, *others = [p["student_id"] for p in people]
    set_own(less, 3)
    set_own(more, 7)
    r = api.post("/api/schedule/run", json={"year": 2030, "month": 4, "engine": engine})
    assert r.status_code == 200, r.text
    got = per_student(r.json()["scheduled_classes"])
    assert (got[less], got[more]) == (3, 7), got
    if mode == "usual_weekdays":
        assert {got[s] for s in others} == {5}, "the others still get their usual weekday (5 Tuesdays)"


def test_a_new_own_count_works_in_a_built_month_at_once(api):  # noqa: F811
    """Owner 2026-12-21 (replaces "keeps its number until the next Build"): this month and later ones follow the new count at once."""
    from app.engine.effective_schedule_service import get_effective_schedule
    people = pupils(4)
    install(people, weekly("A", people))
    _lock_month(MONTH)
    sid = people[0]["student_id"]
    required = lambda: next(s["required_classes"] for s in get_effective_schedule("2030-04")["student_schedules"] if s["student_id"] == sid)  # noqa: E731
    build = lambda: api.post("/api/schedule/run", json={"year": 2030, "month": 4})  # noqa: E731
    assert build().status_code == 200
    before = required()
    set_own(sid, 3)
    assert before != 3 and required() == 3, "at once, before the next Build"
    assert build().status_code == 200
    assert required() == 3

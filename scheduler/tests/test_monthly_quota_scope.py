"""
Monthly quota per batch type, a student's own number and the tournament switch (owner 2026-12-29). Made-up people only.

The database works out which number wins (web/scripts/db/monthlyQuotaScope.test.ts) and sends it with each student as
`required_classes`. Here: the engine keeps to it month after month, in both engines and in Build and Mixed.
"""
from collections import Counter, defaultdict

import pytest

from app.clevermate_config import build_clevermate_config
from app.config import tournament_eligibility
from app.engine.month_count import built_number, type_counts
from app.storage.database import save_single_coach_db
from tests import made_up_academy as academy
from tests.test_absolute_v3_rules import fresh_db  # noqa: F401
from tests.test_days_off_and_tournaments import MONTH, _lock_month, api, change_document, install, pupils  # noqa: F401
from tests.test_excel_sunday import automatic
from tests.test_parallel_classes import DAYS, staff


def scoped(scope, **numbers):
    doc = academy.document(quota_mode="fixed", monthly_quota=12)
    if scope:
        doc["scheduling"]["quota_scope"] = scope
    else:
        doc["scheduling"].pop("quota_scope", None)
    for b in doc["batch_types"]:
        b["monthly_quota"] = numbers.get(b["code"])
    return build_clevermate_config(doc, academy.coaches())


def test_a_types_number_counts_only_when_each_type_has_its_own():
    assert scoped("batch_type", POD=8).batch_types["POD"].monthly_quota == 8
    assert scoped(None, POD=8).batch_types["POD"].monthly_quota == 8, "a database without the choice yet: as before"
    one = scoped("academy", POD=8)
    assert one.batch_types["POD"].monthly_quota is None
    assert "Own number" not in next(r.description for r in one.rules_registry if r.rule_id == "RULE_STUDENT_MONTHLY_QUOTA")
    assert type_counts(one) == {} and type_counts(scoped("batch_type", POD=8))["POD"] == 8


def test_another_batch_type_with_another_number_counts_at_once():
    built = {"batch_type": "POD", "dynamic_quota": 8}
    numbers = {"POD": 8, "SOLO": 4, "P": 8}
    count = lambda student, month="2030-04", per_type=numbers: built_number(student, built, month, "2030-04", per_type)  # noqa: E731
    assert count({"batch_type": "SOLO"}) is None, "the student's number of now decides"
    assert count({"batch_type": "P"}) == 8 and count({"batch_type": "SOLO"}, per_type={}) == 8, "the same number, or one for everybody"
    assert count({"batch_type": "SOLO"}, month="2030-03") == 8, "a month that is over keeps its number"


def test_no_batch_type_plays_when_all_are_off():
    doc = academy.document()
    doc["tournaments"]["batch_types"] = []
    cfg = build_clevermate_config(doc, academy.coaches())
    assert cfg.tournament_rules.eligible_batch_types == []
    assert not any(tournament_eligibility(f"Level {n}", code, cfg)[0] for n in range(1, 11) for code in cfg.batch_types)


@pytest.mark.parametrize("engine", ["v1", "v2"])
@pytest.mark.parametrize("style", ["build", "mixed"])
def test_every_student_keeps_their_number_and_their_times_month_after_month(api, engine, style):  # noqa: F811
    """Numbers above and below the batch's (8): the extra classes get free times, and they repeat; five-week months give nobody more."""
    numbers = {1: 8, 2: 8, 3: 8, 4: 14, 5: 5}
    people = [dict(pupils(1, first=n)[0], required_classes=c) for n, c in numbers.items()]
    install(people, [])
    _lock_month(MONTH)
    change_document(lambda doc: (doc["scheduling"].update(quota_mode="fixed", monthly_quota=8),
                                 doc.update(timetable={"style": style, "new_students_policy": "engine_places"})))
    wanted = {p["student_id"]: p["required_classes"] for p in people}
    usual = {}
    for month in (4, 5, 6, 7):
        r = api.post("/api/schedule/run", json={"year": 2030, "month": month, "engine": engine})
        assert r.status_code == 200, r.text
        classes = r.json()["scheduled_classes"]
        assert dict(Counter(sid for c in classes for sid in c["student_ids"])) == wanted, (month, style)
        times = defaultdict(set)
        for c in classes:
            for sid in c["student_ids"]:
                times[sid].add((c["day"], c["time_slot"], c["coach_name"]))
        for sid in wanted:
            if sid in usual:
                assert usual[sid] & times[sid], f"{sid} has a new timetable in month {month}"
                kept = sum(1 for c in classes if sid in c["student_ids"] and (c["day"], c["time_slot"], c["coach_name"]) in usual[sid])
                assert kept >= 0.7 * wanted[sid], (month, sid, kept, wanted[sid])
        usual = times
        _lock_month(f"2030-{month:02d}")


@pytest.mark.parametrize("mode", ["fixed", "usual_weekdays"])
@pytest.mark.parametrize("engine", ["v1", "v2"])
def test_tournaments_never_pass_the_number(api, engine, mode):  # noqa: F811
    """June 2030 has five Sundays: a student with 4 classes a month plays at most four tournaments."""
    people = [dict(p, required_classes=4, own_monthly_classes=4) for p in pupils(4, code="M", days=DAYS)]
    install(people, [])
    for c in staff():
        save_single_coach_db(c)
    _lock_month(MONTH)
    change_document(lambda doc: automatic(doc, quota_mode=mode, monthly_quota=4))
    r = api.post("/api/schedule/run", json={"year": 2030, "month": 6, "engine": engine})
    assert r.status_code == 200, r.text
    classes = r.json()["scheduled_classes"]
    assert any(c.get("tournament") for c in classes), "the month has tournaments"
    assert set(Counter(sid for c in classes for sid in c["student_ids"]).values()) == {4}

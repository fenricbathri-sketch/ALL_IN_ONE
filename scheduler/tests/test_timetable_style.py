"""
Build the timetable, or follow the academy's own (build step 5, docs/features/14_dynamic_academy_config.md §2.7). "Build" is the Clevermate
standard and is proven by the golden snapshot; here: what "follow" and "mixed" lock, the free seats first, the strict upload.
"""
from collections import Counter

import pytest

from app.engine import timetable_style as style
from tests.test_absolute_v3_rules import fresh_db  # noqa: F401
from tests.test_days_off_and_tournaments import change_document, config
from tests.test_h5_events import MONTH, _lock_month
from tests.test_parallel_classes import api, install, pupils, weekly  # noqa: F401


def use(name, quota="fixed", policy="engine_places", a_month=4):
    def change(doc):
        doc["timetable"] = {"style": name, "new_students_policy": policy}
        doc["scheduling"].update(quota_mode=quota, monthly_quota=a_month)
    change_document(change)


def april(api, engine):  # noqa: F811
    r = api.post("/api/schedule/run", json={"year": 2030, "month": 4, "engine": engine})
    assert r.status_code == 200, r.text
    return r.json()["scheduled_classes"]


def test_the_standard_builds():
    cfg = config()
    assert not style.locked(cfg) and not style.seats_first(cfg)


@pytest.mark.parametrize("engine", ["v1", "v2"])
@pytest.mark.parametrize("name, quota, classes", [("build", "fixed", 4), ("mixed", "fixed", 4), ("follow", "usual_weekdays", 5)])
def test_a_locked_timetable_is_not_trimmed(api, engine, name, quota, classes):  # noqa: F811
    """April 2030 has 5 Tuesdays and the count is 4: a fixed count is never passed; Follow (usual weekdays) keeps every class."""
    people = pupils(4, required_classes=4)
    install(people, weekly("A", people))
    _lock_month(MONTH)
    use(name, quota)
    got = april(api, engine)
    per = Counter(sid for c in got for sid in c["student_ids"])
    assert set(per.values()) == {classes}, per
    if name != "build":
        assert {(c["day"], c["coach_name"]) for c in got} == {("Tuesday", "TRAINER1")}


@pytest.mark.parametrize("engine", ["v1", "v2"])
@pytest.mark.parametrize("name, quota", [("mixed", "fixed"), ("follow", "usual_weekdays")])
def test_a_class_with_too_many_students_stays_together(api, engine, name, quota):  # noqa: F811
    people = pupils(7)                                       # more than a Pod takes
    install(people, weekly("A", people))
    _lock_month(MONTH)
    use(name, quota)
    tuesdays = [c for c in april(api, engine) if c["day"] == "Tuesday"]
    assert len(tuesdays) == 5 and all(len(c["student_ids"]) == 7 for c in tuesdays)


def test_tournaments_only_fill_what_the_monthly_count_has_left():
    """Mixed, count 6: five locked classes leave room for one tournament, six for none; a student without classes plays them all."""
    from types import SimpleNamespace
    from app.engine.scheduler import _tournaments_beside_locked_classes

    class Cls:
        start_min = 540

        def __init__(self, date, *who):
            self.date, self.members = date, list(who)

        def member_ids(self):
            return list(self.members)

        def remove_member(self, sid):
            self.members.remove(sid)

    locked = [Cls(f"2030-04-{d:02d}", "FIVE", "SIX") for d in (2, 9, 16, 23, 30)] + [Cls("2030-04-04", "SIX")]
    played = [Cls(f"2030-04-{d:02d}", "FIVE", "SIX", "NEW") for d in (7, 14, 21)] + [Cls("2030-04-28", "FIVE", "SIX")]
    counts = {"FIVE": 4, "SIX": 4, "NEW": 3}
    people = {sid: SimpleNamespace(required_classes=6) for sid in counts}
    _tournaments_beside_locked_classes(played, counts, locked, people)
    assert counts == {"FIVE": 1, "NEW": 3}
    assert [(c.date[-2:], c.members) for c in played] == [("07", ["FIVE", "NEW"]), ("14", ["NEW"]), ("21", ["NEW"])]
    assert all(len(c.members) == 2 for c in locked[:5])


@pytest.mark.parametrize("engine", ["v1", "v2"])
def test_mixed_adds_what_is_missing_and_follow_does_not(api, engine):  # noqa: F811
    people = pupils(3, required_classes=8)
    install(people, weekly("A", people))
    _lock_month(MONTH)
    for name, quota, least, most in (("mixed", "fixed", 8, 8), ("follow", "usual_weekdays", 5, 5)):
        use(name, quota, a_month=8)
        got = april(api, engine)
        per = Counter(sid for c in got for sid in c["student_ids"])
        assert min(per.values()) >= least and max(per.values()) <= most, (name, per)
        assert sum(1 for c in got if c["day"] == "Tuesday" and c["coach_name"] == "TRAINER1") == 5


@pytest.mark.parametrize("engine", ["v1", "v2"])
def test_a_new_student_takes_the_free_seat_first(api, engine):  # noqa: F811
    old, new = pupils(3), pupils(1, first=9)
    install(old, weekly("A", old))
    _lock_month(MONTH)
    install(old + new, weekly("A", old))
    _lock_month(MONTH)
    use("follow", "usual_weekdays", "fill_free_seats_first")
    seats = [c for c in april(api, engine) if new[0]["student_id"] in c["student_ids"]]
    assert any(c["day"] == "Tuesday" and len(c["student_ids"]) == 4 for c in seats), seats


def test_no_swaps_are_proposed_while_the_timetable_is_locked(api):  # noqa: F811
    from app.engine_v2.reoptimise import proposals
    people = pupils(1) + pupils(2, first=11)
    install(people, weekly("A", people[:1]) + weekly("B", people[1:], slot="07:00 PM"))
    use("mixed")
    out = proposals(MONTH)
    assert out["proposals"] == [] and out["budget"]["left"] == 0 and out["budget"]["stopped"] == style.CHURN_STOPPED


ROWS = [
    ({"level": "Level 3", "batch": "Pod A", "coach": "TRAINER1"}, None),
    ({"level": "Level 3", "batch": None, "coach": "TRAINER1"}, "the batch type is missing"),
    ({"level": "Level 3", "batch": "Zebra", "coach": "TRAINER1"}, "names none of the academy's batch types"),
    ({"level": None, "batch": "Pod A", "coach": "TRAINER1"}, "the level is missing"),
    ({"level": "Level 99", "batch": "Pod A", "coach": "TRAINER1"}, "is not one of the academy's levels"),
    ({"level": "Level 3", "batch": "Pod A", "coach": None}, "the coach is missing on 2030-03-05"),
]


@pytest.mark.parametrize("row, problem", ROWS)
@pytest.mark.parametrize("name", ["build", "follow", "mixed"])
def test_the_upload_of_an_own_timetable_is_strict(api, name, row, problem):  # noqa: F811
    """Nothing is guessed in a file that IS the timetable; while the engine builds, the upload is as lenient as before."""
    from app.engine.baseline_service import generate_monthly_excel_template, parse_baseline_excel_file
    use(name, "usual_weekdays")
    rows = [{"name": "Student One", "id": "CMP1001", "level": row["level"], "batch": row["batch"], "planned": 4,
             "classes": {"2030-03-05": ("06:00 PM", row["coach"])}}]
    got = parse_baseline_excel_file(generate_monthly_excel_template(2030, 3, rows=rows), 2030, 3, master_coaches=[{"coach_name": "TRAINER1"}])
    blocking = got["validation_report"]["blocking"]
    if name == "build" or problem is None:
        assert not blocking, blocking
    else:
        assert any(b.startswith("Row 3 (Student One)") and problem in b for b in blocking), blocking


@pytest.mark.parametrize("planned, own, expected", [(None, 8, 8), ("?", 8, 8), (5, 8, 5), (None, None, 12)])
def test_an_uploaded_row_without_a_count_takes_the_students_own(api, monkeypatch, planned, own, expected):  # noqa: F811
    """The count Clevermate worked out for the student; 12 for a student it does not know. The built-in test academy always takes 12."""
    from app.config import SystemConfig
    from app.engine import baseline_service as bs
    use("build")
    rows = [{"name": "Student One", "id": "CMP1001", "level": "Level 3", "batch": "Pod A", "planned": planned,
             "classes": {"2030-03-05": ("06:00 PM", "TRAINER1")}}]
    people = [{"student_id": "CMP1001", "required_classes": own}] if own else []

    def count():
        got = bs.parse_baseline_excel_file(bs.generate_monthly_excel_template(2030, 3, rows=rows), 2030, 3, master_students=people,
                                           master_coaches=[{"coach_name": "TRAINER1"}])
        return [s["required_classes"] for s in got["students_data"]]
    assert count() == [expected]
    monkeypatch.setattr(bs, "get_active_config", lambda: SystemConfig())
    assert count() == [5 if planned == 5 else 12]

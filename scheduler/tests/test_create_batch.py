"""
Owner 2026-12-21: "Create batch" in the Action Center did not work: it said "Coach Schedule Overlap … Nothing was saved".
The idea offered a coach who was already teaching at that time, and one clash on one date refused the whole batch. Now the idea
only names a coach with a free date, and creating it opens every date that works, joins the coach's own class of that type and
level when there is one, leaves the other dates out and says which. Everything is saved in one step with its audit row.
"""
from datetime import date, timedelta

import pytest

from tests.test_absolute_v3_rules import fresh_db  # noqa: F401
from tests.test_scratch_academy import build, client, fill  # noqa: F401

MONTH = "2027-01"
URL = "/api/action-center/batch-idea/accept"


def classes(client):  # noqa: F811
    return client.get(f"/api/effective-schedule?month={MONTH}").json()["scheduled_classes"]


@pytest.fixture
def short(client, monkeypatch):  # noqa: F811
    """A built January with two students of one level and shared type who lose all their classes (so both need new ones)."""
    import app.main as m
    from app.config import active_config, shares_class
    from app.storage.database import save_exception_record_db
    monkeypatch.setenv("MK_FAKE_NOW", "2026-12-01T09:00:00")
    fill()
    build(client, MONTH)
    rows = [c for c in classes(client) if len(c["student_ids"]) >= 2 and shares_class(c["batch_type"], active_config()) and not c.get("tournament")]
    base = rows[0]
    two = base["student_ids"][:2]
    for n, c in enumerate(c for c in classes(client) if set(two) & set(c["student_ids"])):
        gone = [s for s in two if s in c["student_ids"]]
        save_exception_record_db({"id": f"EXC_OUT{n}", "month": MONTH, "date": c["date"], "start_time": c["time_slot"], "coach_id": c["coach_name"],
                                  "class_id": c["class_id"], "class_key": f"{c['date']}||{c['time_slot']}||{c['coach_name']}", "action_type": "remove_student",
                                  "affected_student_ids": gone, "before": {"student_ids": c["student_ids"]},
                                  "after": {"student_ids": [s for s in c["student_ids"] if s not in gone]},
                                  "subtype": "manual", "reason": "t", "created_by": "t", "status": "active"})
    m.ScheduleEventBus.emit_change(MONTH)
    return client, two, base


def add_class(cid, day, start, coach, sids, level, bt):
    import app.main as m
    from app.storage.database import save_exception_record_db
    save_exception_record_db({"id": cid, "month": MONTH, "date": day, "start_time": start, "coach_id": coach, "class_key": f"{day}||{start}||{coach}",
                              "action_type": "add", "affected_student_ids": sids, "before": {}, "after": {"student_level": level, "batch_type": bt, "student_ids": sids},
                              "subtype": "manual", "reason": "t", "created_by": "t", "status": "active"})
    m.ScheduleEventBus.emit_change(MONTH)


def body(base, two, start):
    return {"month": MONTH, "day": base["day"], "time_slot": start, "coach": base["coach_name"], "level": base["student_level"],
            "batch_type": base["batch_type"], "student_ids": two, "title": "New batch"}


def free_start(client, base):  # noqa: F811
    """A start of the coach on that weekday without any class."""
    taken = {c["time_slot"] for c in classes(client) if c["coach_name"] == base["coach_name"] and c["day"] == base["day"]}
    return next(t for t in ("05:00 PM", "06:00 PM", "07:00 PM", "08:00 PM", "04:00 PM") if t not in taken)


def weekdays(name):
    return [d.isoformat() for d in (date(2027, 1, 1) + timedelta(days=n) for n in range(31)) if d.strftime("%A") == name]


def test_a_date_that_clashes_is_left_out_and_the_rest_is_created(short):
    client, two, base = short
    from app.storage.database import get_audit_logs_db, get_exception_records_db
    start = free_start(client, base)
    days = weekdays(base["day"])
    other = next(c for c in classes(client) if c["student_ids"] and not set(two) & set(c["student_ids"]) and c["student_level"] != base["student_level"])
    add_class("EXC_BUSY", days[0], start, base["coach_name"], other["student_ids"][:1], other["student_level"], other["batch_type"])
    marks = {a["id"] for a in get_audit_logs_db(MONTH)}
    r = client.post(URL, json=body(base, two, start))
    assert r.status_code == 200, r.text
    got = r.json()
    assert got["created_classes"] == len(days) - 1 and got["joined_classes"] == 0
    assert [x["date"] for x in got["left_out"]] == [days[0]] and got["left_out"][0]["why"]
    made = [c for c in classes(client) if set(two) <= set(c["student_ids"]) and c["time_slot"] == start]
    assert sorted(c["date"] for c in made) == days[1:]
    assert all(e["status"] == "active" for e in get_exception_records_db(MONTH, status=None) if e["id"] in got["exception_ids"])
    rows = [a for a in get_audit_logs_db(MONTH) if a["id"] not in marks and a["action"] == "CREATE_BATCH"]
    assert len(rows) == 1 and sorted(rows[0]["after"]["exceptions"]) == sorted(got["exception_ids"])


def test_the_coachs_own_class_of_that_type_and_level_is_joined(short):
    client, two, base = short
    start = free_start(client, base)
    days = weekdays(base["day"])
    mate, day = two[1], days[1]
    add_class("EXC_MATE", day, start, base["coach_name"], [mate], base["student_level"], base["batch_type"])
    got = client.post(URL, json=body(base, two[:1], start))
    assert got.status_code == 200, got.text
    assert got.json()["joined_classes"] == 1
    joined = next(c for c in classes(client) if c["date"] == day and c["time_slot"] == start and c["coach_name"] == base["coach_name"])
    assert set(joined["student_ids"]) == {mate, two[0]}


def test_no_date_fits_says_why_and_saves_nothing(short):
    client, two, base = short
    from app.storage.database import get_exception_records_db
    start = free_start(client, base)
    other = next(c for c in classes(client) if c["student_ids"] and not set(two) & set(c["student_ids"]) and c["student_level"] != base["student_level"])
    for n, d in enumerate(weekdays(base["day"])):
        add_class(f"EXC_BUSY{n}", d, start, base["coach_name"], other["student_ids"][:1], other["student_level"], other["batch_type"])
    before = len(get_exception_records_db(MONTH))
    r = client.post(URL, json=body(base, two, start))
    assert r.status_code == 409 and "Nothing was saved" in r.json()["detail"], r.text
    assert len(get_exception_records_db(MONTH)) == before


def test_every_idea_offered_can_really_be_created(short):
    client, two, base = short
    ideas = client.get(f"/api/engine/smart-batches?month={MONTH}").json()["opportunities"]
    assert ideas, "two students of one level and type wait: there must be an idea"
    for i in ideas:
        r = client.post(URL, json={"month": MONTH, "day": i["day"], "time_slot": i["time_slot"], "coach": i["suggested_coach"], "level": i["level"],
                                   "batch_type": i["batch_type"], "student_ids": i["student_ids"]})
        assert r.status_code == 200 and r.json()["created_classes"] + r.json()["joined_classes"] > 0, r.text

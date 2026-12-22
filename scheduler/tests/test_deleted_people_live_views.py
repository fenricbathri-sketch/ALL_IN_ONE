"""
Owner 2026-12-21: what the live views say after people are deleted. All students: nothing is planned from the delete day on. All
coaches: every upcoming class stays where it is and says "Coach needed". Both: nothing is planned. Days before stay as history,
and restoring brings everything back as it was. The month is built, then people are deleted on the 13th (made-up data).
"""
import io
import json

import pytest

from app.engine import clock
from app.storage.database import delete_single_coach_db, get_connection, get_db_path, save_single_coach_db, save_single_student_db
from tests.test_absolute_v3_rules import fresh_db  # noqa: F401
from tests.test_scratch_academy import build, client, fill  # noqa: F401

MONTH, DAY = "2027-01", "2027-01-13"
NEEDED = "Coach needed"


def rows(table):
    conn = get_connection(get_db_path())
    try:
        return [json.loads(r["data_json"]) for r in conn.execute(f"SELECT data_json FROM {table}").fetchall()]
    finally:
        conn.close()


@pytest.fixture
def month(client, monkeypatch):  # noqa: F811
    """A built January, the clock early on the 13th, and the way to delete and restore people."""
    import app.main as m
    monkeypatch.setenv("MK_FAKE_NOW", "2026-12-01T09:00:00")
    fill()
    build(client, MONTH)
    monkeypatch.setenv("MK_FAKE_NOW", f"{DAY}T06:00:00")
    students, coaches = rows("students"), rows("coaches")

    class Month:
        def eff(self):
            m.ScheduleEventBus.emit_change(MONTH)
            return client.get(f"/api/effective-schedule?month={MONTH}").json()

        def students_gone(self, gone):
            for s in students:
                save_single_student_db(dict(s, status="LEFT", left_date=DAY) if gone else s)

        def coaches_gone(self, gone, inactive=False):
            for c in coaches:
                if gone and not inactive:
                    delete_single_coach_db(c["coach_name"])
                else:
                    save_single_coach_db(dict(c, is_active=False) if gone else c)

        get = staticmethod(client.get)

    return Month()


def key(c):
    return (c["date"], c["time_slot"], c["coach_name"], tuple(sorted(c["student_ids"])), bool(c.get("pending_coach_reassignment")))


def split(eff):
    classes = sorted(map(key, eff["scheduled_classes"]))
    return [c for c in classes if c[0] < DAY], [c for c in classes if c[0] >= DAY]


def test_all_students_deleted_nothing_is_planned_from_that_day_and_restore_brings_it_back(month):
    before = month.eff()
    past, ahead = split(before)
    assert past and ahead and clock.today().isoformat() == DAY
    month.students_gone(True)
    eff = month.eff()
    assert split(eff) == (past, []), "earlier days are history, the rest is empty"
    text = eff["whatsapp_plain_text"]
    assert not any(c[0] in text for c in ahead)
    assert eff["coach_summaries"] and all(sum(c[2] == s["coach_name"] for c in past) == s["classes_scheduled"] for s in eff["coach_summaries"])
    todo = month.get(f"/api/action-center?month={MONTH}").json()
    assert [i for i in todo.get("items", []) if i.get("student_id")] == [], "no open question about a deleted student"
    month.students_gone(False)
    assert split(month.eff()) == (past, ahead)


@pytest.mark.parametrize("inactive", [False, True], ids=["deleted", "inactive"])
def test_all_coaches_gone_the_classes_stay_and_say_coach_needed_and_restore_brings_them_back(month, inactive):
    past, ahead = split(month.eff())
    month.coaches_gone(True, inactive)
    eff = month.eff()
    now_past, now_ahead = split(eff)
    assert now_past == past, "classes that were given keep their coach"
    assert [c[:4] for c in now_ahead] == [c[:4] for c in ahead], "same day, time and students: nothing moved or vanished"
    assert all(c[4] for c in now_ahead)
    assert NEEDED in eff["whatsapp_plain_text"] and "Unassigned" not in eff["whatsapp_plain_text"]
    cards = [i for i in month.get(f"/api/action-center?month={MONTH}").json()["items"] if i["kind"] == "coach_reassign"]
    assert cards and all(i["title"].endswith(NEEDED) for i in cards)
    month.coaches_gone(False)
    assert split(month.eff()) == (past, ahead)
    assert NEEDED not in month.eff()["whatsapp_plain_text"]


def test_the_downloads_say_coach_needed(month):
    import openpyxl
    sid = split(month.eff())[1][0][3][0]
    month.coaches_gone(True)
    month.eff()
    sheet = openpyxl.load_workbook(io.BytesIO(month.get(f"/api/schedule/current/export-monthly-excel?month={MONTH}").content))
    cells = [str(c.value) for ws in sheet for r in ws.iter_rows() for c in r if c.value]
    assert any(NEEDED.lower() in c.lower() for c in cells)
    ics = month.get(f"/api/schedule/current/student/{sid}/export-ics?month={MONTH}").text.replace("\r\n ", "")
    assert NEEDED.lower() in ics.lower()


def test_students_and_coaches_deleted_everything_ahead_is_empty(month):
    past, ahead = split(month.eff())
    month.students_gone(True)
    month.coaches_gone(True)
    eff = month.eff()
    assert split(eff) == (past, [])
    assert eff["coach_summaries"] == [], "no coach left to show work for"
    assert NEEDED not in eff["whatsapp_plain_text"]
    items = month.get(f"/api/action-center?month={MONTH}").json()["items"]
    assert [i["title"] for i in items if i["kind"] in ("coach_reassign", "missing", "over_count")] == []
    month.coaches_gone(False)
    month.students_gone(False)
    assert split(month.eff()) == (past, ahead)

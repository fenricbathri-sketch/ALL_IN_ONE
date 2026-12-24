"""Excel start, step 3 (docs/PLAN_excel_start_2026-12-21.md): one file with students, coaches and the schedule. Made-up people only."""
import io
from datetime import date

import openpyxl
import pytest

from app.clevermate_config import build_clevermate_config
from app.ingestion.start_excel import read_birth_date, read_start_excel, read_windows
from app.outputs.start_excel_sample import sample_workbook
from tests.test_absolute_v3_rules import fresh_db  # noqa: F401
from tests.test_clevermate_profile import academy
from tests.test_days_off_and_tournaments import api, change_document, install, pupils, weekly  # noqa: F401

TODAY = date(2026, 12, 21)
MONTH = "2030-03"


@pytest.fixture()
def cfg():
    return build_clevermate_config(academy(), [])


def book(change=None, year=2027, month=2, cfg=None):
    wb = openpyxl.load_workbook(io.BytesIO(sample_workbook(year, month, cfg)))
    if change:
        change(wb)
    out = io.BytesIO()
    wb.save(out)
    return out.getvalue()


def test_the_sample_reads_back_without_a_problem(cfg):
    r = read_start_excel(book(cfg=cfg), TODAY, cfg)
    assert r["problems"] == [] and r["month"] == "2027-02"
    assert (len(r["students"]), len(r["coaches"]), len(r["schedule"])) == (10, 3, 10)
    count = {s["id"]: len(s["classes"]) for s in r["schedule"]}
    assert (count["DEMO01"], count["DEMO06"], count["DEMO08"]) == (8, 12, 4), "8 a month; two students with their own number"
    farah = r["students"][5]
    assert (farah["level"], farah["batch_type"], farah["monthly_classes"], farah["dob"]) == (3, "G", 12, "2013-06-11")
    assert r["coaches"][0]["levels"] == [1, 2] and r["coaches"][1]["free"]["0"] == [["16:00", "21:00"]]
    assert len({(c["date"], c["start"], c["coach"]) for s in r["schedule"] for c in s["classes"]}) == 44


@pytest.mark.parametrize("year, month", [(2027, 1), (2028, 2), (2026, 12)])
def test_the_year_comes_from_the_weekdays(cfg, year, month):
    assert read_start_excel(book(year=year, month=month, cfg=cfg), TODAY, cfg)["month"] == f"{year}-{month:02d}"


def stops(r):
    return [p["text"] for p in r["problems"] if p["stops"]]


def test_the_sheets_are_found_by_their_headings_not_their_place(cfg):
    def shuffle(wb):
        wb.move_sheet("3 Schedule", -3)
        wb["1 Students"].title = "Kids"
        wb.active = 3
    r = read_start_excel(book(shuffle, cfg=cfg), TODAY, cfg)
    assert not stops(r) and len(r["students"]) == 10 and sum(len(s["classes"]) for s in r["schedule"]) == 80 + 4 - 4


@pytest.mark.parametrize("change, says", [
    (lambda wb: wb.copy_worksheet(wb["3 Schedule"]), "Two sheets look like the Schedule sheet"),
    (lambda wb: wb.remove(wb["1 Students"]), "No Students sheet"),
    (lambda wb: wb["3 Schedule"].cell(3, 3, "5 o'clock"), "cannot be read"),
    (lambda wb: wb["3 Schedule"].cell(3, 4).__setattr__("value", None), "the coach is missing"),
    (lambda wb: wb["3 Schedule"].cell(3, 3).__setattr__("value", None), "the class time is missing"),
    (lambda wb: wb["3 Schedule"].cell(2, 5, "2-Mar Time"), "not all in one month"),
])
def test_a_file_that_cannot_be_right_stops(cfg, change, says):
    assert any(says in t for t in stops(read_start_excel(book(change, cfg=cfg), TODAY, cfg)))


def test_an_unclear_detail_is_said_and_does_not_stop(cfg):
    def change(wb):
        st = wb["1 Students"]
        st["C2"], st["D3"], st["E4"], st["F5"], st["G2"] = "03/04/2014", "Level 77", "Crowd", "many", "after school"
    r = read_start_excel(book(change, cfg=cfg), TODAY, cfg)
    assert not stops(r) and len(r["problems"]) == 5
    assert (r["students"][0]["dob"], r["students"][1]["level"], r["students"][2]["batch_type"], r["students"][3]["monthly_classes"]) == (None,) * 4


def test_not_an_excel_file(cfg):
    assert stops(read_start_excel(b"hello", TODAY, cfg))


@pytest.mark.parametrize("text, windows", [
    ("5 PM - 8 PM", [["17:00", "20:00"]]), ("4 - 8 PM", [["16:00", "20:00"]]), ("9 PM to 10 PM, 5:30 PM–6 PM", [["17:30", "18:00"], ["21:00", "22:00"]]),
    ("", []), (None, []), ("no", []), ("evening", None), ("8 PM - 5 PM", None)])
def test_free_times(text, windows):
    assert read_windows(text) == windows


def test_birth_dates_are_never_guessed():
    assert read_birth_date("14-Mar-2014") == ("2014-03-14", True)
    assert read_birth_date("03/04/2014") == (None, False) and read_birth_date(None) == (None, True)


# ─────────────────────────── the schedule in the engine ───────────────────────────

def seats(rows):
    return [{"date": d, "start": t, "coach": c, "student_id": s} for d, t, c, s in rows]


def put(api, rows, mode="new", month=MONTH):  # noqa: F811
    return api.post("/api/excel-start/schedule", json={"month": month, "mode": mode, "file_name": "made_up.xlsx", "seats": seats(rows)})


def month_classes(month=MONTH):
    from app.engine.effective_schedule_service import get_effective_schedule
    return {(c["date"], c["time_slot"].split("-")[0].strip()[:8], c["coach_name"].upper()): sorted(c["student_ids"]) for c in get_effective_schedule(month)["scheduled_classes"]}


def start(api, n=4):  # noqa: F811
    people = pupils(n)
    install(people, [])
    from app.storage.database import load_master_data_db
    return [p["student_id"] for p in people], sorted(c["coach_name"] for c in load_master_data_db()["coaches"])


def test_the_month_is_exactly_the_excel_and_the_next_month_follows_it(api):  # noqa: F811
    ids, coaches = start(api)
    tuesdays = ["2030-03-05", "2030-03-12", "2030-03-19", "2030-03-26"]
    r = put(api, [(d, "17:00", coaches[0], s) for d in tuesdays for s in ids[:3]])
    assert r.status_code == 200, r.text
    assert (r.json()["class_count"], r.json()["added"]) == (4, 12)
    now = month_classes()
    assert len(now) == 4 and set(map(tuple, now.values())) == {tuple(sorted(ids[:3]))}
    assert api.post("/api/schedule/month-status", json={"month": MONTH, "status": "Finalized"}).status_code == 200
    assert api.post("/api/schedule/run", json={"year": 2030, "month": 4}).status_code == 200
    april = {k: v for k, v in month_classes("2030-04").items() if set(ids[:3]) <= set(v)}
    assert {k[1:] for k in april} == {k[1:] for k in now} and len(april) >= 4, "same time, same coach"


def test_a_coach_in_two_classes_stays_and_gets_a_card(api):  # noqa: F811
    ids, coaches = start(api)
    change_document(lambda doc: doc.setdefault("coach_rules", {}).update(one_class_at_a_time=True))
    r = put(api, [("2030-03-05", "17:00", coaches[0], ids[0]), ("2030-03-05", "17:30", coaches[0], ids[1])])
    assert r.status_code == 200, r.text
    assert len(month_classes()) == 2
    board = api.get(f"/api/v2/action-center?month={MONTH}").json()
    cards = [i for sec in board["sections"] for i in sec.get("items", sec.get("cards", [])) if i.get("category") == "COACH_OVERLAP"]
    assert len(cards) == 1 and coaches[0] in cards[0]["title"]


def test_an_answered_question_adds_its_seats_once(api):  # noqa: F811
    ids, coaches = start(api)
    assert put(api, [("2030-03-05", "17:00", coaches[0], ids[0])]).status_code == 200
    more = [("2030-03-05", "17:00", coaches[0], ids[1]), ("2030-03-06", "18:00", coaches[0], ids[1])]
    assert put(api, more, "add").json()["added"] == 2
    assert put(api, more, "add").json()["added"] == 0
    now = month_classes()
    assert len(now) == 2 and sorted(map(len, now.values())) == [1, 2]
    assert api.post("/api/schedule/month-status", json={"month": MONTH, "status": "Finalized"}).status_code == 200
    assert put(api, more).status_code == 409, "a published month is not replaced"
    assert put(api, [("2030-03-07", "18:00", coaches[0], ids[1])], "add").json()["locked"] is True
    assert len(month_classes()) == 3


def test_somebody_the_engine_does_not_know_changes_nothing(api):  # noqa: F811
    ids, coaches = start(api)
    assert put(api, [("2030-03-05", "17:00", coaches[0], "NOBODY")]).status_code == 409
    assert put(api, [("2030-03-05", "17:00", "STRANGER", ids[0])]).status_code == 409
    assert put(api, [("2030-04-05", "17:00", coaches[0], ids[0])]).status_code == 400
    assert put(api, [("2030-05-07", "17:00", coaches[0], ids[0])], "add", month="2030-05").status_code == 409, "no schedule to add to"
    assert month_classes() == {}


def test_read_and_sample_over_http(api):  # noqa: F811
    s = api.get("/api/excel-start/sample?month=2030-03")
    assert s.status_code == 200 and s.content[:2] == b"PK"
    r = api.post("/api/excel-start/read", files={"file": ("x.xlsx", s.content)})
    assert r.status_code == 200, r.text
    assert r.json()["month"] == MONTH and r.json()["month_now"] == {"locked": False, "classes": 0}
    assert api.get("/api/excel-start/sample?month=nope").status_code == 400


def test_a_student_without_free_times_gets_a_card_until_they_are_added(api):  # noqa: F811
    from app.storage.database import load_master_data_db, save_single_student_db
    ids, _ = start(api)
    rec = next(s for s in load_master_data_db()["students"] if s["student_id"] == ids[0])

    def cards():
        board = api.get(f"/api/v2/action-center?month={MONTH}").json()
        return [i["student_id"] for sec in board["sections"] for i in sec.get("items", sec.get("cards", [])) if i.get("category") == "FREE_TIMES_MISSING"]
    assert cards() == []
    save_single_student_db(dict(rec, availability_missing=True))
    assert cards() == [ids[0]]
    save_single_student_db(dict(rec, availability_missing=None))
    assert cards() == []


def test_the_month_can_be_published_and_the_next_one_follows_it(api):  # noqa: F811
    """Through the real publish step (the web server's): a month from an Excel has no engine run, and still locks."""
    from app import main as m
    from app.storage.database import get_active_baseline_db, list_locked_months_db
    ids, coaches = start(api)
    seats = [(f"2030-03-{d:02d}", "18:00", coaches[0], sid) for d in (5, 12, 19, 26) for sid in ids[:4]]      # Tuesdays
    assert api.post("/api/schedule/month-status", json={"month": MONTH, "status": "Finalized"}).status_code == 404, "nothing there yet"
    assert put(api, seats).status_code == 200
    r = api.post("/api/schedule/month-status", json={"month": MONTH, "status": "Finalized"})
    assert r.status_code == 200, r.text
    assert list_locked_months_db() == [MONTH]
    before = month_classes()
    assert api.post("/api/schedule/run", json={"year": 2030, "month": 3}).json().get("protected") is True and month_classes() == before
    assert api.post("/api/schedule/run", json={"year": 2030, "month": 4}).status_code == 200
    april = [c for c in get_active_baseline_db("2030-04")["classes_data"] if c["day"] == "Tuesday" and set(ids[:4]) <= set(c["student_ids"])]
    assert april and {(c["time_slot"], c["coach_name"].upper()) for c in april} == {("06:00 PM", coaches[0].upper())}
    # unlocked again: a draft like any other, and a change of a student goes through
    assert api.post("/api/schedule/month-status", json={"month": MONTH, "status": "Draft"}).status_code == 200
    assert list_locked_months_db() == []
    m.sync_active_schedule_master_data()
    assert month_classes() == before


def test_the_same_upload_twice_and_a_month_built_again(api):  # noqa: F811
    """Its answer got lost and it is sent again: nothing doubled, nothing dropped. A month built since takes no more classes of the file."""
    ids, coaches = start(api)
    one, two = ("2030-03-05", "17:00", coaches[0], ids[0]), ("2030-03-06", "18:00", coaches[0], ids[1])
    send = lambda seats, mode="new", imp="A": api.post("/api/excel-start/schedule", json={"month": MONTH, "mode": mode, "import_id": imp, "seats": [
        {"date": d, "start": t, "coach": c, "student_id": s} for d, t, c, s in seats]})
    assert send([one, two]).status_code == 200
    assert send([one]).json()["added"] == 0 and len(month_classes()) == 2, "the late first request does not take the second class away"
    assert send([one], imp="B").status_code == 200 and len(month_classes()) == 1, "another upload replaces it"
    assert api.post("/api/schedule/run", json={"year": 2030, "month": 3}).status_code == 200
    r = send([two], "add", "B")
    assert r.status_code == 409 and "built again" in r.json()["detail"]


def test_years_birthdays_and_free_times_that_cannot_be_right(cfg):
    from datetime import datetime

    def this_year(wb):                                             # Excel makes 2026 of a typed "1-Feb"; the weekdays are of 2027
        ws = wb["3 Schedule"]
        for c in range(3, ws.max_column + 1, 2):
            ws.cell(2, c, datetime(2026, 2, int(str(ws.cell(2, c).value).split("-")[0])))
    assert any("do not fit" in t for t in stops(read_start_excel(book(this_year, cfg=cfg), TODAY, cfg)))

    def odd(wb):
        wb["1 Students"].cell(2, 3, date(2030, 1, 1))
        wb["1 Students"].cell(2, 8, "after school")
    r = read_start_excel(book(odd, cfg=cfg), TODAY, cfg)
    s = r["students"][0]
    assert s["dob"] is None and s["free_unread"] == ["1"] and "1" not in s["free"] and "0" in s["free"] and len(r["problems"]) == 2
    over = read_start_excel(book(year=2026, month=11, cfg=cfg), TODAY, cfg)
    assert any("is over" in p["text"] for p in over["problems"]) and not stops(over)


# APP-09 / SEC-10 (full fix 2026-12-23): data past the rows or columns the import reads stops the file (named), never cut off
# silently; a formatting-only tail costs nothing and stops nothing; preview and save read the same way (one parser).
from app.ingestion.start_excel import MAX_COLS, MAX_ROWS  # noqa: E402


def _past(r, what):
    return [t for t in stops(r) if what in t]


@pytest.mark.parametrize("sheet, row, col, what", [
    ("1 Students", MAX_ROWS + 1, 1, "past row"),
    ("1 Students", 2, MAX_COLS + 1, "past column"),
    ("3 Schedule", MAX_ROWS + 1, 3, "past row"),
    ("3 Schedule", 3, MAX_COLS + 1, "past column"),
])
def test_data_past_the_limits_stops_the_file_and_says_where(cfg, sheet, row, col, what):
    def far(wb):
        wb[sheet].cell(row=row, column=col, value="Extra")
    r = read_start_excel(book(far, cfg=cfg), TODAY, cfg)
    said = _past(r, what)
    assert len(said) == 1 and sheet in said[0] and "Nothing was saved" in said[0]
    assert f"{row:,}" in said[0] if what == "past row" else openpyxl.utils.get_column_letter(col) in said[0]


def test_the_last_row_and_column_read_are_not_past_the_limits(cfg):
    def edge(wb):
        wb["1 Students"].cell(row=MAX_ROWS, column=40, value="note")
        wb["1 Students"].cell(row=3, column=MAX_COLS, value="note")
    r = read_start_excel(book(edge, cfg=cfg), TODAY, cfg)
    assert not _past(r, "past row") and not _past(r, "past column")


def test_a_formatting_only_tail_stops_nothing(cfg):
    def styled(wb):
        ws = wb["1 Students"]
        ws.cell(row=MAX_ROWS * 4, column=1).fill = openpyxl.styles.PatternFill("solid", fgColor="FFFF00")
        ws.cell(row=5, column=MAX_COLS * 2).number_format = "0.00"
        ws.cell(row=MAX_ROWS + 3, column=2, value="   ")      # only spaces: empty
    r = read_start_excel(book(styled, cfg=cfg), TODAY, cfg)
    assert not stops(r) and len(r["students"]) == 10


def test_a_sheet_the_import_does_not_read_is_not_checked(cfg):
    def other(wb):
        wb.create_sheet("Notes").cell(row=MAX_ROWS + 50, column=1, value="kept for us")
    r = read_start_excel(book(other, cfg=cfg), TODAY, cfg)
    assert not stops(r) and len(r["students"]) == 10


def test_levels_keep_their_own_number_in_an_academy_with_its_own_order():
    """The made-up academy teaches Level 3 fourth: the file says Level 3, so the student is saved as Level 3, not 4."""
    from app.clevermate_config import build_clevermate_config
    from app.config import level_number
    from tests import made_up_academy as academy
    cfg = build_clevermate_config(academy.document(), academy.coaches())
    assert level_number("Level 3", cfg) == 4, "the place in the academy's order (which levels are neighbours)"

    def change(wb):
        for n, row in enumerate(wb["1 Students"].iter_rows(min_row=2), 3):
            row[3].value = f"Level {min(n, 12)}"
        wb["2 Coaches"]["D2"].value = "3, 5"
    r = read_start_excel(book(change, cfg=cfg), TODAY, cfg)
    assert [s["level"] for s in r["students"]][:4] == [3, 4, 5, 6] and r["coaches"][0]["levels"] == [3, 5]

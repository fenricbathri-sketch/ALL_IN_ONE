"""
Owner 2026-12-21, step 1 of docs/PLAN_excel_start_2026-12-21.md:
  * the sidebar badge counts exactly the open problems the Action Center shows for the month (no notes, no other list)
  * a ticked card vanishes; it stays away while nothing about it changes (a passing day is no change) and comes back with news
  * a tick hides the card only: the student is still short for the vacant batches and the capacity page
  * an empty vacant-batch card says why nobody fits
Made-up academies only.
"""
import pytest

from tests.test_h6_action_center import MONTH, board, by_id, cards, month  # noqa: F401
from tests.test_h5_events import apply, eff, h5, install, stu, weekly  # noqa: F401
from tests.test_absolute_v3_rules import api, fresh_db  # noqa: F401
from tests.test_j3_vacancies import KEY, batch
from tests.test_j3_vacancies import board as vacant


@pytest.fixture(autouse=True)
def no_grace(monkeypatch):
    """A tick younger than two minutes is never dropped (a slow read could take it for an old one); the tests do not wait."""
    from app import ticks
    monkeypatch.setattr(ticks, "GRACE_S", 0)


def tick(api, card, ok=200, month=MONTH, **kw):
    r = api.post("/api/action-center/tick", json={"month": month, **card["tick"], "title": card.get("title") or card.get("key"), **kw})
    assert r.status_code == ok, r.text


def count(api):
    r = api.get(f"/api/action-center?month={MONTH}&count_only=1")
    assert r.status_code == 200, r.text
    return r.json()["open_problems"]


def ids(b):
    return {c["id"] for c in cards(b)}


def problems(b):
    return [c for s in b["sections"] if s["id"] in ("this_week", "needs_you", "fix_now") for c in s["cards"]]


def test_the_badge_is_the_number_of_open_problems_on_the_page(month):
    b = board(month)
    assert len(cards(b, "fyi")) > 0, "there are notes, and they are not counted"
    assert count(month) == len(problems(b)) == b["counts"]["open_problems"] > 0
    before = count(month)
    tick(month, problems(b)[0])
    assert count(month) == before - 1 == board(month)["counts"]["open_problems"], "one less to do: the number goes down"
    for c in problems(board(month)):
        tick(month, c)
    done = board(month)
    assert count(month) == 0 and not problems(done), "all done: no badge"
    assert "need" not in done["health"]["line"]


def test_the_badge_never_starts_the_plans(month, monkeypatch):
    from app.engine import plan_cache
    monkeypatch.setattr(plan_cache, "warm_month", lambda *a, **k: (_ for _ in ()).throw(AssertionError("the badge only looks")))
    assert count(month) > 0


def test_a_ticked_card_stays_away_on_the_next_day_and_comes_back_with_news(month, monkeypatch):
    p1 = by_id(board(month), "MISSING-P1")
    tick(month, p1)
    b = board(month)
    assert p1["id"] not in ids(b) and [t["key"] for t in b["ticked"]] == [p1["tick"]["key"]]
    old = month.get(f"/api/action-center?month={MONTH}").json()
    assert p1["id"] not in {i["id"] for i in old["items"]}, "the detailed view hides it too"
    for day in ("2030-03-11", "2030-03-13", "2030-03-20"):
        monkeypatch.setenv("MK_FAKE_NOW", f"{day}T09:00")
        assert p1["id"] not in ids(board(month)), f"{day}: a passing day is no news"
    monkeypatch.setenv("MK_FAKE_NOW", "2030-03-10T09:00")
    # news: P1 loses the one class they had
    c = next(x for x in eff(month) if "P1" in x["student_ids"])
    assert apply(month, [{"op": "remove_student", "class_id": c["class_id"], "month": MONTH, "date": c["date"], "student_ids": ["P1"],
                          "subtype": "manual", "reason": "test"}]).status_code == 200
    b = board(month)
    assert by_id(b, p1["id"])["needed"] == p1["needed"] + 1 and not b["ticked"]


def test_a_fresh_tick_is_not_dropped_by_a_read_that_began_before_it(month, monkeypatch):
    from app import ticks
    monkeypatch.setattr(ticks, "GRACE_S", 120)
    new = ticks.make("AC", "missing", "P1", facts=("new",))
    ticks.save(MONTH, new, "ticked just now")
    shown, _ = ticks.split(MONTH, [{"tick": dict(new, facts="old")}], "AC")
    assert len(shown) == 1 and new["key"] in ticks.load(MONTH)
    assert ticks.split(MONTH, [{"tick": new}], "AC")[0] == []


def test_texts_that_change_by_themselves_never_bring_a_card_back():
    from app.action_center import _issue_tick
    def t(cat, msg):
        return _issue_tick([{"id": "X", "category": cat, "coach": "C", "message": msg}])
    text = "Tuesday 06:00 PM class with C (3, 10 Mar): C is not listed for Level 3"
    tail = ". Kept as generated; fix it through the exception flow."
    plain = t("COACH_NOT_QUALIFIED", text + tail)
    assert plain == t("COACH_NOT_QUALIFIED", text + ". Suggested listed coaches: D (free for 3 of 4)" + tail)
    assert plain == t("COACH_NOT_QUALIFIED", text + ". No listed coach is free at that time" + tail)
    assert plain != t("COACH_NOT_QUALIFIED", text.replace("10 Mar", "10, 17 Mar") + tail), "another date is news"
    assert t("INACTIVE_STUDENT_SCHEDULED", "still in 4 upcoming class(es)") == t("INACTIVE_STUDENT_SCHEDULED", "still in 3 upcoming class(es)")


def test_a_ticked_waiting_list_offer_stays_away_when_its_dates_move_on(month, monkeypatch):
    from app.engine_v2 import waiting
    offer = {"offer_id": "OFF_1", "entry_id": "E1", "student_id": "S3", "student_name": "Student S3", "weekday": "Tuesday", "start": "19:00",
             "coach": "COACH ALPHA", "summary": "Offer S3 the free seat", "dates": ["2030-03-12", "2030-03-19"]}
    monkeypatch.setattr(waiting, "waiting_board", lambda m: {"offers": [offer], "swaps": []})
    b = board(month)
    n = count(month)
    card = cards(b, "waiting")[0]
    tick(month, card)
    assert not cards(board(month), "waiting") and count(month) == n
    offer.update(offer_id="OFF_2", dates=["2030-03-19", "2030-03-26"])
    assert not cards(board(month), "waiting"), "a class day has passed, the seat is the same"
    offer.update(start="18:00")
    assert len(cards(board(month), "waiting")) == 1, "another time is another offer"


def test_a_ticked_student_stays_in_the_joint_plan(month, monkeypatch):
    from app.engine_v2 import action_center as A
    tick(month, by_id(board(month), "MISSING-N1"))
    asked = {}
    monkeypatch.setattr(A, "request_together", lambda m, v, needs: asked.update(needs) or "queued")
    board(month)
    assert "N1" in asked, "Show again finds the plan ready"


def test_every_card_can_be_ticked_and_only_its_own_problem_goes(month):
    b = board(month)
    for c in cards(b):
        assert set(c["tick"]) == {"key", "facts", "parts"}, c["id"]
    keys = [c["tick"]["key"] for c in cards(b)]
    assert len(keys) == len(set(keys)), "one tick, one card"
    note = cards(b, "fyi")[0]
    tick(month, note)
    assert ids(board(month)) == ids(b) - {note["id"]}


def test_show_again_and_bad_ticks(month):
    c = by_id(board(month), "MISSING-N1")
    tick(month, c)
    assert month.post("/api/action-center/untick", json={"month": MONTH, "key": c["tick"]["key"]}).status_code == 200
    assert c["id"] in ids(board(month))
    assert month.post("/api/action-center/untick", json={"month": MONTH, "key": c["tick"]["key"]}).status_code == 404
    tick(month, {"tick": {"key": "something else", "facts": "", "parts": []}}, ok=400, title="x")


def test_a_problem_that_was_solved_and_comes_back_is_shown_again(month):
    c = by_id(board(month), "MISSING-P1")
    tick(month, c)
    cls = next(x for x in eff(month) if x["day"] == "Tuesday" and x["date"] == "2030-03-19" and "P1" not in x["student_ids"])
    op = {"op": "add_student", "class_id": cls["class_id"], "month": MONTH, "date": cls["date"], "student_ids": ["P1"], "subtype": "manual", "reason": "t"}
    r = apply(month, [op])
    assert r.status_code == 200, r.text
    assert c["id"] in ids(board(month)), "one class less missing: news"
    assert month.post("/api/exceptions/revert-many", json={"exception_ids": r.json()["exception_ids"], "months": [MONTH]}).status_code == 200
    assert c["id"] in ids(board(month)), "as before the tick, but the tick is used up"


def test_a_tick_never_hides_that_the_student_is_short(month):
    from app.engine_v2.capacity import open_problems
    before = open_problems(MONTH)
    b = vacant(month)
    tick(month, by_id(board(month), "MISSING-P1"))
    assert open_problems(MONTH) == before
    assert vacant(month)["batches"] == b["batches"]


# ── Vacant batches ───────────────────────────────────────────────────────────

def test_a_ticked_vacant_batch_comes_back_only_with_news(h5, monkeypatch):
    x = [stu(f"X{i}") for i in range(2)]
    install(x + [stu("NEW1")], weekly("Tuesday", "06:00 PM", "COACH BETA", x))
    v = batch(vacant(h5))
    assert [s["student_id"] for s in v["suggestions"]] == ["NEW1"] and v["nobody"] is None
    tick(h5, v)
    b = vacant(h5)
    assert batch(b) is None and b["summary"]["batches"] == 0 and [t["key"] for t in b["ticked"]] == [v["tick"]["key"]]
    monkeypatch.setenv("MK_FAKE_NOW", "2030-03-06T09:00")
    assert batch(vacant(h5)) is None, "a class that has passed is no news"
    c = next(c for c in eff(h5) if c["date"] == "2030-03-19")
    assert apply(h5, [{"op": "remove_student", "class_id": c["class_id"], "month": MONTH, "date": c["date"], "student_ids": ["X0"],
                       "subtype": "manual", "reason": "test"}]).status_code == 200
    b = vacant(h5)
    assert batch(b) is not None and not b["ticked"], "a seat was freed: shown again"


def test_an_empty_vacant_batch_says_why(h5):
    x = [stu(f"X{i}") for i in range(2)]
    fri = weekly("Friday", "07:00 PM", "COACH GAMMA", x)
    tue = weekly("Tuesday", "06:00 PM", "COACH BETA", x)
    full = [dict(s, required_classes=len(tue) + len(fri)) for s in x]
    install(full, tue + fri)
    assert batch(vacant(h5))["nobody"] == {"text": "No student is short of classes this month.", "near": [], "more": 0}
    other = stu("L4", level="Level 4") if "level" in stu.__code__.co_varnames else dict(stu("L4"), student_level="Level 4")
    install(full + [other], tue + fri)
    n = batch(vacant(h5))["nobody"]
    assert n["text"].startswith("No Level") and "1 other student is short" in n["text"] and n["near"] == []
    late = stu("LATE", window="19:00-20:00", days=["Tuesday"])
    install(full + [late], tue + fri)
    n = batch(vacant(h5))["nobody"]
    assert [p["student_id"] for p in n["near"]] == ["LATE"] and "outside the student's times" in n["near"][0]["why"], n

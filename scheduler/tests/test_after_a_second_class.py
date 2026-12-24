"""
What comes after an admin's own change (review 2026-12-24, docs/features/15_class_kind.md §7a): a second class that day which the admin gave
with a reason must not stop a handover or a restore, a Build or an Undo must never leave anybody in two classes at one time, "Give the class
to X" leaves the past and X's own classes alone, and a day that has passed asks for a reason. All data is made up.
"""
import pytest

from tests.test_absolute_v3_rules import fresh_db  # noqa: F401
from tests.test_makeup_any_rule import ONE_A_DAY, TYPES, by_day_planner, guest, month, planner, save  # noqa: F401
from tests.test_parallel_classes import TUE, TUESDAYS, api, eff, install, new_class, pods, pupils, weekly  # noqa: F401

MONTH, WEDNESDAY = TUE[:7], "2030-03-06"
AGREED = {"violated_rules": [{"rule_name": ONE_A_DAY}], "reason": "Agreed with the family"}


def second_class(api, sid, start="04:00 PM", coach="TRAINER2"):  # noqa: F811
    """The admin gives `sid` another class on TUE, with the reason that names the rule. Returns its class id."""
    r = planner(api, "apply", dict(by_day_planner({"date": TUE, "time_slot": start, "coach_name": coach}, sid), **AGREED))
    assert r.status_code == 200, r.text
    return f"CLS_{r.json()['exception_id']}"


def of(api, sid, day=TUE):  # noqa: F811
    """{start: coach} of the student's regular classes that day."""
    return {c["time_slot"]: c["coach_name"] for c in eff(api) if c["date"] == day and sid in c["student_ids"] and not c.get("tournament")}


def move(cls, start=None, coach=None, day=None):
    """The Day planner's own move of a class."""
    to = {"date": day or cls["date"], "time_slot": start or cls["time_slot"], "coach_name": coach or cls["coach_name"]}
    return {"month": MONTH, **to, "class_id": cls["class_id"], "action_type": "reschedule", "affected_student_ids": cls["student_ids"],
            "student_ids": cls["student_ids"], "student_level": "Level 3", "batch_type": "POD", "subtype": "manual", "reason": "Test",
            "before": {k: cls[k] for k in ("date", "time_slot", "coach_name", "student_ids")}, "after": {**to, "student_ids": cls["student_ids"]}}


def cancel(cls):
    return {**move(cls), "action_type": "delete", "student_ids": [], "before": dict(cls), "after": {}}


def restore(api, exception_id):  # noqa: F811
    return api.post(f"/api/deleted-classes/{exception_id}/restore", json={"month": MONTH})


# ─────────────────────────── a Build ───────────────────────────

@pytest.mark.parametrize("plan, kept", [("04:30 PM", False), ("05:00 PM", True)])
def test_a_build_keeps_an_approved_second_class_only_at_another_time(api, month, plan, kept):  # noqa: F811
    """Approved at 4 PM beside the 6 PM class. The new plan puts the student at 4:30 PM: two places at once, never "approved"."""
    from app.engine.clashing_changes import classify_clashing_changes
    second_class(api, month["cls"]["student_ids"][0])
    install(*pods(1, slot=plan))
    aside, left = classify_clashing_changes(MONTH)
    assert ([x["reason"] for x in aside], [x["reason"] for x in left]) == (([], ["approved"]) if kept else (["second_class"], [])), (aside, left)


def test_a_build_looks_at_the_joined_class_too(api, month):  # noqa: F811
    """The admin put the student into another class of that day (a seat, not a class of its own)."""
    from app.engine.clashing_changes import classify_clashing_changes
    people, classes = pods(1)
    others = pupils(2, first=60)
    beside = weekly("X", others, slot="04:00 PM", who="TRAINER2", dates=[TUE])
    install(people + others, classes + beside)
    sid = people[0]["student_id"]
    seat = by_day_planner(next(c for c in eff(api) if c["class_id"] == beside[0]["class_id"]), sid)
    assert planner(api, "apply", dict(seat, **AGREED)).status_code == 200
    assert [x["reason"] for x in classify_clashing_changes(MONTH)[1]] == ["approved"]
    install(people + others, pods(1, slot="03:30 PM")[1] + beside)
    aside, left = classify_clashing_changes(MONTH)
    assert [x["reason"] for x in aside] == ["second_class"] and not left, (aside, left)


# ─────────────────────────── a pair the admin approved ───────────────────────────

def test_another_coach_takes_a_class_whose_student_has_an_approved_second_one(api, month):  # noqa: F811
    """A break handover sends the coach only: the second class that day was there before, so nothing new is broken."""
    sid, cls = month["cls"]["student_ids"][0], month["cls"]
    second = second_class(api, sid)
    give = {"op": "move_class", "month": MONTH, "date": TUE, "class_id": cls["class_id"], "to_date": TUE, "to_start": "06:00 PM", "to_coach": "TRAINER2",
            "subtype": "reschedule", "reason": "Coach on break"}
    assert save(api, give, dry_run=True).status_code == 200, save(api, give, dry_run=True).text
    assert save(api, give).status_code == 200
    assert of(api, sid) == {"04:00 PM": "TRAINER2", "06:00 PM": "TRAINER2"}
    onto_it = save(api, {**give, "to_start": "04:30 PM", "to_coach": "TRAINER1"})
    assert onto_it.status_code in (400, 409) and "same time" in onto_it.json()["detail"], "two places at once is always new"
    other_day = {**give, "class_id": second, "to_date": TUESDAYS[1], "to_start": "04:00 PM"}
    assert save(api, other_day).status_code in (400, 409), "a second class on another day is a new one: its own reason"
    assert save(api, {**other_day, **AGREED}).status_code == 200


def test_a_deleted_class_of_an_approved_pair_comes_back(api, month):  # noqa: F811
    """Each of the two, and the regular class beside the extra tournament of that evening."""
    sid = month["cls"]["student_ids"][0]
    second = second_class(api, sid)
    for cid in (second, month["cls"]["class_id"]):
        cls = next(c for c in eff(api) if c["class_id"] == cid)
        gone = planner(api, "apply", cancel(cls))
        assert gone.status_code == 200 and cls["time_slot"] not in of(api, sid), gone.text
        back = restore(api, gone.json()["exception_id"])
        assert back.status_code == 200, back.text
        assert set(of(api, sid)) == {"04:00 PM", "06:00 PM"}


def test_a_restore_never_puts_a_student_in_two_places(api, month):  # noqa: F811
    sid, cls = month["cls"]["student_ids"][0], month["cls"]
    gone = planner(api, "apply", cancel(cls)).json()["exception_id"]
    second_class(api, sid, start="06:30 PM")
    r = restore(api, gone)
    assert r.status_code == 409 and "same time" in r.json()["detail"], r.text
    assert set(of(api, sid)) == {"06:30 PM"}


def test_a_restore_still_asks_about_a_second_class_nobody_approved(api, month):  # noqa: F811
    sid, cls = month["cls"]["student_ids"][0], month["cls"]
    gone = planner(api, "apply", cancel(cls)).json()["exception_id"]
    assert save(api, new_class(sid, start="05:00 PM", who="TRAINER2")).status_code == 200      # (free that day: no reason was needed)
    r = restore(api, gone)
    assert r.status_code == 409 and list(r.json()["conflicts"]["students"]) == [sid], r.text


# ─────────────────────────── Undo ───────────────────────────

def test_an_undo_never_puts_a_student_in_two_places(api, month):  # noqa: F811
    """6 PM → 5 PM, then a second class at 6 PM with a reason. Undo of the move would make it two classes at 6 PM."""
    sid, cls = month["cls"]["student_ids"][0], month["cls"]
    moved = planner(api, "apply", move(cls, start="05:00 PM"))
    assert moved.status_code == 200, moved.text
    second_class(api, sid, start="06:00 PM")
    exc = moved.json()["exception_id"]
    single = api.post(f"/api/schedule/exception/{exc}/revert", params={"month": MONTH})
    many = lambda **kw: api.post("/api/exceptions/revert-many", json={"exception_ids": [exc], "months": [MONTH], **kw})
    for r in (single, many(check=True), many(check=True, dry_run=True)):
        assert r.status_code == 409 and "same time" in r.json()["detail"] and "Nothing was" in r.json()["detail"], r.text
    assert of(api, sid) == {"05:00 PM": "TRAINER1", "06:00 PM": "TRAINER2"}, "nothing changed"
    assert many().status_code == 200, "the server's own clean-up after a failed save is never stopped"


def test_an_undo_never_double_books_a_coach(api):  # noqa: F811
    api.setup(one_class_at_a_time=True)
    people, classes = pods(1)
    late = pupils(2, first=60)
    install(people + late, classes)
    cls = next(c for c in eff(api) if c["date"] == TUE)
    exc = planner(api, "apply", move(cls, start="05:00 PM")).json()["exception_id"]
    assert save(api, new_class(late[0]["student_id"])).status_code == 200          # TRAINER1's 6 PM is free now
    r = api.post(f"/api/schedule/exception/{exc}/revert", params={"month": MONTH})
    assert r.status_code == 409 and "TRAINER1" in r.json()["detail"], r.text


def test_an_undo_that_adds_no_clash_goes_through(api, month):  # noqa: F811
    """Also in a month that already has two classes at one time (an uploaded schedule): Undo is about its own classes."""
    people, classes = pods(1)
    install(people, classes + weekly("Z", people[:1], slot="06:30 PM", who="TRAINER2", dates=[TUESDAYS[2]]))
    cls = next(c for c in eff(api) if c["date"] == TUE and not c.get("tournament"))
    exc = planner(api, "apply", move(cls, start="05:00 PM")).json()["exception_id"]
    dry = api.post("/api/exceptions/revert-many", json={"exception_ids": [exc], "months": [MONTH], "check": True, "dry_run": True})
    assert dry.status_code == 200 and dry.json()["reverted"] == [], dry.text
    assert "05:00 PM" in of(api, people[0]["student_id"]), "a check changes nothing"
    r = api.post(f"/api/schedule/exception/{exc}/revert", params={"month": MONTH})
    assert r.status_code == 200, r.text
    assert "06:00 PM" in of(api, people[0]["student_id"])


# ─────────────────────────── Give the class to X ───────────────────────────

def give_to(api, coach, **kw):  # noqa: F811
    return api.post("/api/schedule/reassign-batch-coach", json={"month": MONTH, "old_coach_name": "TRAINER1", "new_coach_name": coach, **kw})


def test_give_the_class_leaves_the_past_and_the_coachs_own_classes(api, monkeypatch):  # noqa: F811
    """13 March: two Tuesdays are over, on the 19th TRAINER2 teaches at 6 PM, so only the 26th moves."""
    api.setup(one_class_at_a_time=True)
    people, classes = pods(1)
    own = pupils(2, first=60)
    install(people + own, classes + weekly("X", own, slot="06:30 PM", who="TRAINER2", dates=[TUESDAYS[2]]))
    monkeypatch.setenv("MK_FAKE_NOW", "2030-03-13T09:00")
    r = give_to(api, "TRAINER2")
    assert r.status_code == 200, r.text
    assert (r.json()["reassigned_classes_count"], r.json()["busy_classes_count"]) == (1, 1), r.json()
    sid = people[0]["student_id"]
    assert [of(api, sid, d)["06:00 PM"] for d in TUESDAYS] == ["TRAINER1", "TRAINER1", "TRAINER1", "TRAINER2"]


def test_give_the_class_says_when_the_coach_is_never_free(api, monkeypatch):  # noqa: F811
    api.setup(one_class_at_a_time=True)
    people, classes = pods(1)
    own = pupils(2, first=60)
    install(people + own, classes + weekly("X", own, who="TRAINER2"))
    r = give_to(api, "TRAINER2")
    assert r.status_code == 409 and "TRAINER2" in r.json()["detail"], r.text
    monkeypatch.setenv("MK_FAKE_NOW", "2030-03-27T09:00")
    late = give_to(api, "TRAINER3", class_ids=[classes[0]["class_id"]])
    assert late.status_code in (400, 404, 409), "a class that has happened keeps its coach"
    assert of(api, people[0]["student_id"]) == {"06:00 PM": "TRAINER1"}


# ─────────────────────────── several changes at once ───────────────────────────

def test_a_batch_of_changes_asks_about_every_wrong_type(api, month):  # noqa: F811
    """The class is mixed already, with a reason for ONE student. The next one is a new question, as when saved alone."""
    first, second, free = guest(code="M"), pupils(1, code="M", first=91)[0], pupils(1, first=92)[0]
    from app.storage.database import save_single_student_db
    for s in (second, free):
        save_single_student_db(s)
    seat = lambda sid, **kw: {"op": "add_student", "class_id": month["cls"]["class_id"], "month": MONTH, "date": TUE, "student_ids": [sid], "reason": "Test", **kw}
    assert save(api, seat(first, violated_rules=[{"rule_name": TYPES}])).status_code == 200
    alone = save(api, seat(second["student_id"]), dry_run=True)
    both = api.post("/api/exceptions/apply-many", json={"ops": [seat(second["student_id"]), new_class(free["student_id"], d=WEDNESDAY, who="TRAINER2")], "dry_run": True})
    assert alone.status_code == both.status_code == 400, (alone.text, both.text)
    fine = api.post("/api/exceptions/apply-many", json={"ops": [seat(free["student_id"]), new_class(second["student_id"], d=WEDNESDAY, who="TRAINER2")], "dry_run": True})
    assert fine.status_code == 200, "a class that already broke a rule still takes a student who fits: " + fine.text


def test_a_long_tournament_keeps_its_coach_until_it_ends(api, month):  # noqa: F811
    """5:00 to 6:30: a class of that coach at 6 PM is refused, also in a batch of changes; at 7 PM it is fine."""
    api.setup(one_class_at_a_time=True)
    long = {"kind": "by_hand", "label": "Level 3 Tournament", "levels": ["Level 3"], "duration_minutes": 90, "extra": True}
    cup = by_day_planner({"date": WEDNESDAY, "time_slot": "05:00 PM", "coach_name": "TRAINER1"}, month["cls"]["student_ids"][0])
    cup["after"]["tournament"] = long
    assert planner(api, "apply", cup).status_code == 200
    a, b = pupils(2, first=80)
    from app.storage.database import save_single_student_db
    for s in (a, b):
        save_single_student_db(s)
    two = lambda start: api.post("/api/exceptions/apply-many", json={"dry_run": True, "ops": [
        new_class(a["student_id"], d=WEDNESDAY, start=start), new_class(b["student_id"], d=WEDNESDAY, start="06:00 PM", who="TRAINER2")]})
    assert two("06:00 PM").status_code == 400, two("06:00 PM").text
    assert two("07:00 PM").status_code == 200, two("07:00 PM").text


# ─────────────────────────── a day that has passed ───────────────────────────

def test_a_past_day_asks_for_a_reason(api, month, monkeypatch):  # noqa: F811
    """The Day planner saved a change to yesterday without a word. The admin may still correct it, with a warning and a reason."""
    monkeypatch.setenv("MK_FAKE_NOW", f"{WEDNESDAY}T09:00")
    cls, other = month["cls"], guest()
    changes = {"new class": by_day_planner({"date": TUE, "time_slot": "03:00 PM", "coach_name": "TRAINER2"}, other), "seat": by_day_planner(cls, other),
               "to the past": move(next(c for c in eff(api) if c["date"] == TUESDAYS[1]), day=TUE, start="03:00 PM", coach="TRAINER2"),
               "from the past": move(cls, day=WEDNESDAY), "cancelled": cancel(cls)}
    for what, body in changes.items():
        said = [v for v in planner(api, "validate", dict(body, student_ids=body["student_ids"] or cls["student_ids"])).json()["violations"] if v["rule_name"] == "Past Date"]
        assert len(said) == 1 and said[0]["severity"] == "hard" and said[0]["overridable"], (what, said)
        r = planner(api, "apply", dict(body, violated_rules=[], subtype="manual"))
        assert r.status_code == 400 and "Past Date" in r.json()["detail"], (what, r.text)
    kept = planner(api, "apply", dict(changes["seat"], violated_rules=[{"rule_name": "Past Date"}], reason="Came to this class, forgotten"))
    assert kept.status_code == 200, kept.text
    today = planner(api, "validate", by_day_planner({"date": WEDNESDAY, "time_slot": "03:00 PM", "coach_name": "TRAINER2"}, other)).json()
    assert "Past Date" not in [v["rule_name"] for v in today["violations"]], "today is not past"

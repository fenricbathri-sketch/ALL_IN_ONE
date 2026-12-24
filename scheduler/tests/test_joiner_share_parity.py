"""
SCH-04 (2026-12-23): the engine and the database give a late joiner the same number of classes, from one shared table
(tests/data/joiner_share_parity.json, also read by web/scripts/db/ownMonthlyClasses.test.ts). Each student is given to
the engine the way the database view scheduler.students sends it: free hours by day name, the day preferences, and
`availability_missing` for a student with no free time saved (the view then marks every day "Not Available").
"""
import json
from pathlib import Path

import pytest

DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
PREFS = ["mon_pref", "tue_pref", "wed_pref", "thu_pref", "fri_pref", "sat_pref", "sun_pref"]
CASES = json.loads((Path(__file__).parent / "data" / "joiner_share_parity.json").read_text(encoding="utf-8"))["cases"]


def as_the_view_sends_it(case):
    free = {"all": DAYS, "mondays": ["Monday"], "sundays": ["Sunday"], "none": [], "explicit_empty": []}[case["days"]]
    s = {"student_id": "ZZ001", "start_date": case["start"], "availability": {d: ["17:00-21:00"] for d in free}}
    s.update({p: ("Available" if d in free else "Not Available") for d, p in zip(DAYS, PREFS)})
    if case["days"] == "none":
        s["availability_missing"] = True
    return s


@pytest.mark.parametrize("case", CASES, ids=[f"{c['start']}-{c['days']}-{c['count']}" for c in CASES])
def test_engine_share_matches_the_shared_table(case):
    from app.engine.student_status import mid_month_fit_quota
    assert mid_month_fit_quota(as_the_view_sends_it(case), case["month"], case["count"]) == case["want"]

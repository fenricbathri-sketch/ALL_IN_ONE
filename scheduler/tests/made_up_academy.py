"""
A made-up academy that has nothing of the Clevermate standard's levels and batch types: 12 levels in an order of its own and
5 types. The codes are chosen to catch code that looks at a first letter: P and POD, a one-on-one type (SOLO) whose name
starts with P, and no type called G, S, L or I. Used by test_levels_and_types.py; made-up people only.
"""
import json

from bench import golden_snapshot as golden
from tests.test_clevermate_profile import DAYS, coach

LEVEL_ORDER = [1, 2, 12, 3, 4, 5, 6, 7, 8, 9, 10, 11]   # Level 12 was added later, between 2 and 3
TYPES = [
    # code, name, min, max, other spellings
    ("SOLO", "Private", 1, 1, ["121"]),
    ("P", "Pair", 2, 2, []),
    ("POD", "Pod", 3, 5, ["PODS"]),
    ("M", "Squad of six", 4, 6, []),
    ("BIG", "Big class", 6, 12, ["HALL"]),
]


def document(types=None, levels=None, **scheduling):
    """The academy's configuration as public.engine_config_json() gives it; types = {code: {setting: value}}."""
    with open(golden.CONFIGS["current"], encoding="utf-8") as f:
        cm = json.load(f)
    like = cm["batch_types"][0]
    cm["batch_types"] = [{**like, "code": code, "engine_code": code, "name": name, "min_size": low, "max_size": high, "one_on_one": high == 1,
                          "aliases": aliases, "sort_order": i, "cover_max_classes": None if high == 1 else 3, **(types or {}).get(code, {})}
                         for i, (code, name, low, high, aliases) in enumerate(TYPES, 1)]
    level = cm["levels"][-1]
    cm["levels"] = [{**level, "number": n, "name": f"Stage {n}", "short_code": f"L{n}", "sort_order": place, "isolated": n == 1,
                     "tournament_day": "none" if n == 1 else "sunday", **(levels or {}).get(n, {})} for place, n in enumerate(LEVEL_ORDER, 1)]
    cm["tournaments"]["batch_types"] = ["P", "POD", "M", "BIG"]
    cm["scheduling"].update(scheduling)
    return cm


def coaches():
    """8 coaches; every level has at least two."""
    out = []
    for i in range(8):
        levels = {f"Level {1 + (i * 3 + k) % 12}": 1 + k % 3 for k in range(6)}
        out.append(coach(f"TRAINER{i + 1}", levels, caps=(4, 4, 4, 4, 4, 4, 3), monthly_max=110))
    return out


def pupil(n, level, code, days=DAYS[:6], **extra):
    rec = {"student_id": f"MU{n:04d}", "student_name": f"Pupil {n}", "student_level": f"Level {level}", "batch_type": code, "batch": code,
           "required_classes": 12, "requirement_mode": "fixed", "level_unresolved": False, "batch_type_unresolved": False,
           "availability": {d: ["09:00-15:00" if d == "Sunday" else "17:00-21:00"] for d in days}, "status": "ACTIVE", "clevermate_student_id": f"id-{n}",
           "time_preference": "none", "start_date": None}
    rec.update({f"{d[:3].lower()}_pref": "Available" if d in days else "Not Available" for d in DAYS})
    rec.update(extra)
    return rec


def pupils():
    """Every level has students, every type has several classes, every third student can come on Sunday."""
    out, n = [], 0
    for code, each_level, how_many in (("BIG", (1, 4, 8, 12), 8), ("M", (2, 5, 9), 5), ("POD", (3, 6, 12), 4), ("P", (7, 10, 11), 3), ("SOLO", (2, 8, 12, 11, 5, 9), 1)):
        for level in each_level:
            for _ in range(how_many):
                n += 1
                out.append(pupil(n, level, code, DAYS[:6] if n % 3 else DAYS[:4] + ["Saturday", "Sunday"]))
    return out

"""
Dynamic academy configuration, step 1 (docs/features/14_dynamic_academy_config.md): the engine's side of the model.
The fingerprint pins were taken with the engine as it was before this work: a month built then must not turn "out of
date" because the engine was updated, only because somebody changed the academy's data or settings.
"""
import copy
import json
import os

import pytest

from app.academy_defaults import BATCH_TYPE_RULES, STANDARD, original_form
from app.clevermate_config import TOURNAMENT_NO_CAP, build_clevermate_config
from app.config import SystemConfig
from bench import golden_snapshot as golden

PG_URL = os.environ.get("SCHEDULER_TEST_PG_URL")
on_postgres = pytest.mark.skipif(bool(PG_URL), reason="reads an empty SQLite database")


def document(name="current", change=None):
    with open(golden.CONFIGS[name], encoding="utf-8") as f:
        cm = json.load(f)
    return golden.changed(cm, change)


def coaches():
    with open(golden.ACADEMIES, encoding="utf-8") as f:
        return json.load(f)["small"]["coaches"]


@pytest.fixture
def fingerprint(tmp_path, monkeypatch):
    """The real fingerprint of a configuration, with no students, coaches or batches in the database."""
    monkeypatch.setenv("CHESS_DB_PATH", str(tmp_path / "empty.db"))
    from app.storage.database import compute_master_data_fingerprint, init_db
    init_db(str(tmp_path / "empty.db"))
    return lambda cfg: compute_master_data_fingerprint(config_dict=cfg.model_dump())


# academy settings (as in the golden snapshot's builds) -> the fingerprint before this work
PINS = {
    "standard": (None, "1e7ff7f0fc12bcbac3e50d0b2a0c042b30f6de1f427325a7a022b428997bc19e"),
    "morning": (golden._morning_on, "224926ef8535a164969d94a288bfe6f805d6d644de2ba3e65f0f920ae416d746"),
    "mixed": (golden._mixed, "0192a27c4ee0f480bb4a246c3ca2a3e136e205422d08f7df4faf19599b279a26"),
    "groups": (golden._groups_and_staff, "2e0776fe1d7cb942afbd19bda38b2cf7b307dfee553b2c09b8d41d06033220dd"),
    "weekdays": (golden._usual_weekdays, "ec299a9216801e215874ceeab09eeeb1ad3f984b0bd84d5a036e00701595ced1"),
}


@on_postgres
@pytest.mark.parametrize("name", list(PINS))
@pytest.mark.parametrize("recorded", ["before", "current"])
def test_a_month_built_before_this_work_is_not_out_of_date(fingerprint, name, recorded):
    change, pin = PINS[name]
    cfg = build_clevermate_config(document(recorded, change), coaches())
    assert fingerprint(cfg) == (pin if recorded == "before" else CLASS_KIND_PINS[name])


# The owner's limit for a second coach (2026-12-20: Squad 2, Group 3, Individual no limit) changes the schedule on purpose: a month
# built before it is out of date once the academy has the limit. Only that setting differs from the pins above.
COVER_PINS = {
    "standard": "692f9dc976ed53d11c55eb0996211a4a951bddbe47abe0b9232d694b0b7e1810",
    "morning": "905f3bc9cb9b9d0bb0d328bbb7b8666360516b59993be4577f55780a0e9e4582",
    "mixed": "a254e13f496087886df90b2e0cd6ec45bd8bd09054dd65da5869b4b2529d961e",
    "groups": "8d49072c2a40419b1da1a5dc7ab7fd315c03f60a95e608132c626b75af5d09ab",
    "weekdays": "7e7b4930f8e4151457d496c70624da45395d3392673ccb9453d70da81aa47eda",
}

# Class kind (owner 2026-12-23, docs/features/15_class_kind.md, migration 20261231250000): the Sunday tournaments go in pairs of
# levels (3&4, 5&6, 7&8, 9&10) and have no player limit (the tournament rule's text says "2 or more players"). That changes the
# schedule on purpose, so a month built before it is out of date once the academy has it. Only those settings differ from
# COVER_PINS (test_a_setting_the_configuration_does_not_have_is_the_standard names each one).
# 2026-12-24: the same rule's text also says who runs a tournament ("the coach with the fewest classes of the month"); nothing else moved.
CLASS_KIND_PINS = {
    "standard": "5b3f1cd847073ef7cf408e531e0ffc3b7f6f9a6a8e2b54ea7f78756a6143306e",
    "morning": "6a830f13cfcf9f38df95ae2b7703fff94c2b5cba60706855ad41841d73a7a46e",
    "mixed": "82bf044151b7b114385e8e84ae09ad010dde96eaad01d22ebcc7cb24bbed0574",
    "groups": "eaba6f36099edfca66efeeb78970e04d3c2023501949c12a4ea59756e30e795f",
    "weekdays": "d90f8121a97052277a5bfc3dafda4a5ae6706b999e9f448f38284033b0b752c7",
}


@on_postgres
def test_the_test_academy_keeps_its_fingerprint_too(fingerprint):
    cfg = SystemConfig()
    cfg.sync_to_rules_registry()
    assert fingerprint(cfg) == "3c379da96a6ed52d9bc7ea10666e0592f271472f442fcc6490f1f33e937713f4"


# ─────────────────────────── the standard, and settings of one's own ───────────────────────────

TEMPLATE = os.path.join(golden.SCHEDULER_DIR, "..", "web", "shared", "academyTemplates", "clevermate_standard.json")


def test_the_engine_and_the_web_have_the_same_standard():
    with open(TEMPLATE, encoding="utf-8") as f:
        template = json.load(f)

    def same(mine, theirs, at):
        if isinstance(mine, dict):
            for k, v in mine.items():
                assert k in theirs, f"{at}.{k} is not in the template"
                same(v, theirs[k], f"{at}.{k}")
        elif isinstance(mine, list) and mine and isinstance(mine[0], dict):
            assert len(mine) == len(theirs), at
            for i, (a, b) in enumerate(zip(mine, theirs)):
                same(a, b, f"{at}[{i}]")
        else:
            assert mine == theirs and type(mine) is type(theirs), f"{at}: {mine!r} here, {theirs!r} in the template"
    same(STANDARD, template, "standard")


def test_a_setting_the_configuration_does_not_have_is_the_standard():
    old, new = document("before"), document("current")
    assert "coach_rules" not in old and "coach_rules" in new
    before, now = build_clevermate_config(old, coaches()).model_dump(), build_clevermate_config(new, coaches()).model_dump()
    # the one setting that differs: the limit for a second coach the owner set (2026-12-20); without it, no limit
    assert {c: (b.pop("cover_max_classes"), now["batch_types"][c].pop("cover_max_classes")) for c, b in before["batch_types"].items()} == \
        {"I": (None, None), "L": (None, 2), "G": (None, 3)}
    # class kind (owner 2026-12-23, migration 20261231250000): Sunday pairs 3&4 / 5&6 / 7&8 / 9&10 and no player cap, nothing else
    pairs = [{"group_id": f"T{n}", "levels": [f"Level {n}", f"Level {n + 1}"]} for n in (3, 5, 7, 9)]
    assert [g["levels"] for g in before["tournament_rules"]["groups"]] == [[f"Level {n}"] for n in range(3, 11)]
    assert now["tournament_rules"]["groups"] == pairs
    assert (before["tournament_rules"]["max_size"], now["tournament_rules"]["max_size"]) == (20, TOURNAMENT_NO_CAP)
    for side in (before, now):
        side["tournament_rules"].pop("groups"), side["tournament_rules"].pop("max_size")
    rule = {s: next(r for r in side["rules_registry"] if r["rule_id"] == "RULE_TOURNAMENT_SYSTEM") for s, side in (("before", before), ("now", now))}
    assert rule["before"]["description"].startswith("Each eligible level plays its own Sunday tournament") and "2–20 players" in rule["before"]["description"]
    assert rule["now"]["description"] == rule["before"]["description"].replace("2–20 players", "2 or more players") \
        .replace("run by that level's coach", "run by the coach with the fewest classes of the month")      # (owner 2026-12-24)
    for r in rule.values():
        r.pop("description"), r["params"].pop("groups"), r["params"].pop("max_size")
    assert before == now
    # nothing but the levels: everything else is the standard (a weekday without hours is closed)
    bare = build_clevermate_config({"levels": new["levels"]}, [])
    assert (bare.class_duration_minutes, bare.batch_types["L"].max_capacity, bare.level_mixing) == (60, 4, "straight")
    assert bare.tournament_rules.sunday_slots == ["09:00 AM", "10:00 AM", "11:00 AM"] and not any(bare.weekday_slot_table.values())
    empty = document("current", lambda cm: cm["coach_rules"].update(max_parallel_classes=None, max_students_at_once=None))
    assert build_clevermate_config(empty, []).coach_rules.model_dump() == STANDARD["coach_rules"]


def own(cm):
    """Every setting of step 1 the engine uses, at a value that is not the standard."""
    cm["coach_rules"] = {"one_class_at_a_time": False, "max_parallel_classes": 3, "max_students_at_once": 12, "parallel_same_level_only": False}
    cm["timetable"] = {"style": "mixed", "new_students_policy": "fill_free_seats_first"}
    cm["scheduling"].update(max_classes_per_student_per_day=2, regular_classes_on_sunday=False, quota_scope="batch_type")
    cm["tournaments"].update(enabled=False, sunday_enabled=False, per_student_per_month=2)
    next(b for b in cm["batch_types"] if b["code"] == "S").update(monthly_quota=8, class_minutes=90, level_mixing="any", can_run_parallel=True,
                                                                  distribution_weight=1.5, fill_order="balance_sizes",
                                                                                  under_size_policy="block", cover_max_classes=1)


def test_the_academys_own_settings_reach_the_engine():
    cfg = build_clevermate_config(document("current", own), coaches())
    assert cfg.coach_rules.model_dump() == {"one_class_at_a_time": False, "max_parallel_classes": 3, "max_students_at_once": 12, "parallel_same_level_only": False}
    assert (cfg.timetable.style, cfg.timetable.new_students_policy) == ("mixed", "fill_free_seats_first")
    assert (cfg.max_classes_per_student_per_day, cfg.regular_classes_on_sunday) == (2, False)
    t = cfg.tournament_rules
    assert (t.enabled, t.sunday_enabled, t.per_student_per_month) == (False, False, 2)
    squad = cfg.batch_types["L"]
    assert (squad.name, squad.max_capacity) == ("Squad", 4)
    assert (squad.monthly_quota, squad.class_minutes, squad.level_mixing, squad.can_run_parallel, squad.distribution_weight, squad.fill_order,
            squad.cover_max_classes) == (8, 90, "any", True, 1.5, "balance_sizes", 1)
    from app.engine.coach_load import cover_limit
    assert (cover_limit("I", cfg), cover_limit("L", cfg), cover_limit("G", cfg)) == (None, 1, 3)
    assert cfg.batch_types["G"].monthly_quota is None
    # saved and read again, as the engine's settings page does
    again = SystemConfig(**cfg.model_dump())
    again.sync_from_rules_registry()
    again.sync_to_rules_registry()
    for code in ("G", "L", "I"):
        assert {k: getattr(again.batch_types[code], k) for k in BATCH_TYPE_RULES} == {k: getattr(cfg.batch_types[code], k) for k in BATCH_TYPE_RULES}
    assert again.tournament_rules == t and again.coach_rules == cfg.coach_rules and again.timetable == cfg.timetable


def settings_of(dump, at=()):
    """Every single value of a configuration with its place."""
    if isinstance(dump, dict):
        return {p: v for k, x in dump.items() for p, v in settings_of(x, at + (k,)).items()}
    return {at: dump}


@on_postgres
def test_every_changed_setting_counts(fingerprint):
    """Only the standard is left out of the fingerprint: each setting of step 1, changed alone, makes a built month out of date."""
    standard = fingerprint(build_clevermate_config(document(), coaches()))
    before, after = document(), document("current", own)
    changed = [p for p, v in settings_of({k: after[k] for k in ("coach_rules", "timetable", "scheduling", "tournaments")}).items()
               if settings_of(before).get(p) != v and p != ("scheduling", "quota_scope")]    # (counts through the types' numbers and the students)
    changes = [(p, lambda cm, p=p: cm[p[0]].update({p[1]: after[p[0]][p[1]]})) for p in changed]
    squad = next(b for b in after["batch_types"] if b["code"] == "S")
    changes += [(("batch_types", k), lambda cm, k=k: (cm["batch_types"][1].update({k: squad[k]}), cm["scheduling"].update(quota_scope="batch_type"))) for k in BATCH_TYPE_RULES]
    assert len(changes) == 4 + 2 + 2 + 3 + len(BATCH_TYPE_RULES)
    seen = {standard}
    for place, change in changes:
        one = fingerprint(build_clevermate_config(document("current", change), coaches()))
        assert one not in seen, f"{place} changed, but the month would not be out of date"
        seen.add(one)


def test_the_original_form_takes_out_only_the_standard():
    cfg = build_clevermate_config(document(), coaches())
    plain = original_form(cfg.model_dump())
    assert original_form(plain) == plain
    for gone in ("coach_rules", "timetable", "max_classes_per_student_per_day", "regular_classes_on_sunday"):
        assert gone not in plain
    assert set(plain["batch_types"]["G"]) == {"symbol", "name", "min_capacity", "max_capacity", "cover_max_classes"}  # 3: not the standard
    assert "enabled" not in plain["tournament_rules"] and all("enabled" in r for r in plain["rules_registry"])
    cfg.coach_rules.max_parallel_classes = 3
    assert original_form(cfg.model_dump())["coach_rules"] == {"max_parallel_classes": 3}
    assert original_form({}) == {} and original_form(None) is None


@pytest.mark.skipif(not PG_URL, reason="Postgres mode only")
def test_the_engine_reads_the_new_settings_through_the_database_view():
    """As on the live server: its own limited role, the view scheduler.clevermate_config, no configuration from a file."""
    import psycopg
    from app.storage.database import load_clevermate_config_db

    def as_owner(sql):
        with psycopg.connect(PG_URL, autocommit=True) as c:        # (one backend serves every connection: put the role back)
            c.execute("reset role")
            c.execute(sql)
            c.execute('set role "scheduler_engine"')

    as_owner("delete from scheduler.active_metadata where key = 'engine_profile'")
    plain = lambda cm: {k: v for k, v in cm.items() if k not in ("version", "updated_at")}
    recorded, read = document(), load_clevermate_config_db()
    assert plain(read) == plain(recorded)
    assert build_clevermate_config(read, coaches()).config_version == read["version"]
    as_owner("update public.academy_settings set max_parallel_classes = 4, regular_classes_on_sunday = false, version = version + 1")
    try:
        changed = load_clevermate_config_db()
        cfg = build_clevermate_config(changed, coaches())
        assert (cfg.coach_rules.max_parallel_classes, cfg.regular_classes_on_sunday) == (4, False)
        assert cfg.config_version == read["version"] + 1
    finally:
        as_owner("update public.academy_settings set max_parallel_classes = 2, regular_classes_on_sunday = null, version = version - 1")


# ─────────────────────────── the version a month was built with ───────────────────────────

def test_the_version_travels_with_the_configuration_but_is_no_setting():
    cfg = build_clevermate_config(document(change=lambda cm: cm.update(version=41)), coaches())
    assert cfg.config_version == 41
    assert cfg.model_copy(update={"level_mixing": "mixed"}).config_version == 41 and cfg.model_copy(deep=True).config_version == 41
    assert "config_version" not in cfg.model_dump() and "config_version" not in json.loads(cfg.model_dump_json())
    assert SystemConfig().config_version is None


@pytest.mark.parametrize("engine", ["v1", "v2"])
def test_a_build_records_the_version_it_used(tmp_path, monkeypatch, engine):
    monkeypatch.setenv("CHESS_DB_PATH", str(tmp_path / "build.db"))
    monkeypatch.setenv("MK_FAKE_NOW", "2027-01-12T10:30")
    import app.main as main
    from app.storage.database import get_connection, get_latest_schedule_for_month_db, init_db, save_single_coach_db, save_single_student_db
    init_db(str(tmp_path / "build.db"))
    with open(golden.ACADEMIES, encoding="utf-8") as f:
        people = json.load(f)["small"]
    for c in people["coaches"]:
        save_single_coach_db(dict(c))
    for s in people["students"][:8]:
        save_single_student_db(dict(s))
    conn = get_connection(str(tmp_path / "build.db"))
    conn.execute("INSERT OR REPLACE INTO active_metadata (key, value) VALUES ('clevermate_config', ?)",
                 (json.dumps(document(change=lambda cm: cm.update(version=41))),))
    conn.commit()
    conn.close()
    summary = main._handle_month_build({"year": 2027, "month_num": 2, "engine": engine, "level_mixing": "mixed"})
    assert summary["classes"] > 0 and summary["config_version"] == 41
    assert get_latest_schedule_for_month_db("2027-02")["config_version"] == 41
    assert "config_version" not in main.build_summary({"scheduled_classes": [], "config_version": None})


# ─────────────────────────── the golden snapshot tool ───────────────────────────

def test_the_golden_tool_takes_nothing_out_of_the_recording():
    """What is taken out of the engine's answers before comparing was never recorded, so no recorded value can be hidden."""
    for value in golden.load_snapshot()["answers"].values():
        assert golden.as_recorded(value) == value


def test_the_golden_tool_shows_a_new_setting_that_is_not_the_standard():
    cfg = build_clevermate_config(document(), coaches())
    recorded = {"case": {"config": {"body": original_form(cfg.model_dump())}}}
    snap = golden.pack(recorded)
    answer = {"case": {"config": {"body": copy.deepcopy(cfg.model_dump()), "config_version": 3}}}
    assert golden.compare(snap, answer) == {}
    answer["case"]["config"]["body"]["coach_rules"]["max_parallel_classes"] = 3
    assert golden.compare(snap, answer) == {"case/config": [".body.coach_rules: (missing) -> {'max_parallel_classes': 3}"]}

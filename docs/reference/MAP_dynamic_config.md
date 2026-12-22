# Map: fixed values the dynamic configuration replaces

Research for `docs/PLAN_DYNAMIC_ACADEMY.md`, done on 2026-12-16 at commit 168b228. Line numbers are from that commit; what step 1 changed is
marked. Use it to find what a step has to change; the checklist of pages, routes and endpoints is `docs/CONFIG_COVERAGE.md`.

## 1. How a setting travels

`public.academy_config_json()` → `public.engine_config_json()` (adds the coaches' keys and the closures) → view
`scheduler.clevermate_config` → `load_clevermate_config_db` → `build_clevermate_config(cm, coaches, base)` → `SystemConfig`.
In SQLite (tests) the same document is in table `active_metadata`, key `clevermate_config`; which engine builds is under `engine_policy`, as are the rules when the
document has no `engine_rules`.

`SystemConfig` has two profiles: `clevermate` (live) and `reference` (the old academy the early tests use). The academy's name is not part of
it: `app_settings.academy_name`, saved by `update_academy_settings`.

## 2. Database

**Latest bodies** (copy from here when a function is created again):

| Function | File |
|---|---|
| `academy_config_json` | `20261126000000_tournaments.sql:51` |
| `engine_config_json` | `20261231243000_breaks_stop_new_classes.sql` |
| `academy_config_errors` / `_impact` / `_save` / `_preview` | `20261123000000_academy_config.sql:187` / `:373` / `:508` / `:613` |

Since step 1 the latest bodies of `_json`, `_errors`, `_save` and `_preview` are in `20261231180000_dynamic_config_model.sql`, made of one
function per topic (`app_private.cfg_read_*`, `cfg_check_*`, `cfg_write_*`); `cfg_complete` fills in what an older page leaves out.
`engine_config_json` is still the one in the table. The latest bodies of `cfg_read_hours`, `cfg_check_hours`, `cfg_write_hours`, `cfg_complete` and
`academy_config_impact` are in `20261231210000_slot_windows.sql` (step 4b), except `cfg_complete`: that one, `cfg_json`, the three functions of
`scheduling`, `academy_config_save`, `engine_policy_*` and `engine_churn_check` are in `20261231220000_engine_rules.sql` (step 4c), and
`academy_config_errors` and `academy_config_impact` are in `20261231233000_timetable_style.sql` (step 5); `20261231234000_settings_pages.sql` (step 6) only takes the document away from the browser. Always copy from the newest file: an older copy of the save function calls helpers that are gone.

**Rights.** `academy_config_errors` is for the server only since step 1 (it tells whether an account is active). `app_private` is closed to public, anon and authenticated, so a function that uses a helper there must be `security definer`.

**Who reads a setting directly:**

| Setting | Read by |
|---|---|
| `academy_slot_windows` | cfg_read_hours, cfg_open, the integrity check `outside_hours` |
| `academy_hours` (a copy of the windows since step 4b) | availability_errors, scheduler.students_view_write |
| `morning_*` | academy_config_impact / json / save, availability_errors, coach_scheduling_save, demo_remove, demo_seed, students_view_write |
| `academy_engine_rules` | cfg_read_engine_rules, engine_policy_json (the old shape), engine_churn_check; the engine: `app/engine_rules.py` |
| `engine_policy` (only which engine builds) | engine_policy_json, engine_policy_save |

**Since step 2** (`20261231190000_dynamic_levels_and_types.sql`) the two lists below check only the form (levels 1–50, codes of 1–4 letters).
Whether a level or type exists is checked where it is written. `public.batch_type_code(text)` finds a type; `academy_config_impact` blocks
hiding one that is in use. The lists stay here to show which tables hold a level or a type.

**Levels fixed to 1–10 before step 2** (CHECK): batch_topics, class_handovers, class_sessions, coach_attendance_records, compensation_requests,
curriculum_levels, level_names, student_level_history, student_topic_marks, students (`student_id_counters` allows 1–99).
In functions: level_history_backfill, students_level_history.

**Batch letters I / S / G before step 2** (CHECK): academy_batch_types (`code`, `engine_code`), class_sessions (also L), coach_attendance_records,
compensation_requests, student_id_counters, students. In functions: academy_config_errors, academy_config_impact, coach_attendance_sync,
demo_seed, next_clevermate_id (`'CM' || letter || level || 3 digits`), student_converted, student_save, students_before_write,
scheduler.students_view_write.

**Weekday 0–5 only** (CHECK): `engine_waiting_list`.

**India time:** absence_case_list, academy_config_impact, att_today, attendance_review, coach_scheduling_save, contact_errors, demo_seed,
fees_record_payment, ist_today, level_history_backfill, student_class_statuses, student_save, students_before_write, students_past_list,
students_restore, and several views.

**One academy:** `academy_settings` has one row (`id = 1`); keys without the academy are `academy_batch_types.code`, `academy_hours.weekday`
and `curriculum_levels.level_number`. `default_academy()` gives the one academy's id.

## 3. Web

| What | Where |
|---|---|
| The reader | `web/server/core/config.ts` (`getAcademyConfig()`) |
| Routes | `web/server/routes/academyConfig.ts`: GET for staff (open while Settings is locked), preview, PUT and versions behind page lock `settings`. Unknown keys pass through |
| A coach gets the whole configuration | `web/server/routes/accounts.ts:683`; split off a coach-safe part in step 6 |
| Batch types (step 2) | Look-ups in `web/shared/academyConfig.ts` (`findBatchType`, `allBatchTypes`, `sharedBatchTypes`, `nameList`); screens use `useBatchTypes()` and `<BatchTypeName>` from `web/src/features/academy/batchTypes.tsx`. `STANDARD_BATCH_TYPES` is used only until the academy's own types have loaded |
| Presets | `web/shared/academyConfig.ts`: Monday–Saturday and Sunday presets, `batchTypeName`, `tournamentEligibility` (Friday removed in step 1). The new fields are optional |
| Templates (step 8) | `web/shared/academyTemplates/`: six files and `configFromTemplate()`; `clevermate_standard.json` is the configuration of a migrated database, checked by a test |
| Setup wizard (step 8) | `web/src/pages/SetupPage.tsx`, `web/src/features/setup/SetupFirst.tsx`; routes `GET` / `POST /api/academy-setup`; `academy_setup_apply()` |
| Settings pages | `web/src/features/settings/`: `AcademyConfigSettings.tsx` (day Open / Closed switches exist; Friday removed in step 1), `EnginePolicySettings.tsx`, `EngineExplained.tsx` (hand-written, with "12"), `EngineSettings.tsx`, `LearningSuggestions.tsx` |
| Levels (step 2) | `levelList(names, used)` in `web/src/types.ts` (the academy's levels and those students still have); `levelSpan`, `MAX_LEVEL` in `web/shared/levels.ts` |
| Level names (step 7) | `levelLabel`, `levelText`, `levelCode`, `levelTitle` in `web/shared/levels.ts` follow `basics.level_display`; never write "Level " + number in a page |
| Basics (step 7) | `web/shared/basics.ts` sets time zone, week, level names and "has tournaments" in one go |
| Chart colours | 8 slots, `web/src/components/charts/core.ts:8` |
| Tournaments | `web/server/routes/tournaments.ts:40-49` |

**Time zone (step 7a):** `web/shared/zone.ts` (`academyToday`, `academyMonth`, `academyMinutes`, `dayStart`, `zoned`, `zoneLabel`). The server
loads it in `ensureAcademyBasics` (`server/core/config.ts`, called by `handleApiRequest`), the browser in `src/features/academy/basics.ts` at
sign-in. Database: `public.academy_tz()` (`20261231235000_time_zone.sql` has the latest bodies of the 15 functions and 5 views that use it).

## 4. Engine (`scheduler/app`)

**Standard values** are in one file since step 1: `academy_defaults.py` (`STANDARD`, `BATCH_TYPE_RULES`, `with_standard`, `ADDED_SETTINGS`,
`original_form`). `clevermate_config.py` starts with `with_standard(cm)`. `SystemConfig` has the new `coach_rules`, `timetable`,
`max_classes_per_student_per_day`, `regular_classes_on_sunday`, the batch type rules and the tournament switches; **some wait for
their step** (batch types: step 2, `coach_rules` and `coach_parallel`: step 3, the rest: steps 4 and 5). Not sent on to the engine's configuration until a step needs them: time zone and first weekday. Never: `mode`,
`template_key`, `setup_done`, `level_display`, ratings, short names, the ID prefix.

### Shown in Settings but never read by the engine

`every_sunday`, `tournaments_count_in_quota`, and the `weights` list of the engine policy. (`under_size_policy` works since step 2.)

### Levels, batch types and the old academy

**Since step 2** everything about a type is asked in `config.py`: `normalize_batch_type`, `batch_type_config`, `is_one_on_one`, `shares_class`,
`main_batch_type` (the biggest shared type: a class without one, golden hour), `batch_type_rank` (who is placed first), `may_start_class`
(`under_size_policy`), `batch_type_label`, `batch_type_in` (uploaded files). Sentences with type names: `reason_text.type_words`.
`tests/test_fixed_values.py` counts what is still fixed. The list below is how it was before.

**Where a class is started** (each asks `may_start_class`): `dynamic_scheduler.py` `_options_on` and `open_together`; `solver/cpsat.py` (the model),
`solver/place.py` `_fill` and `_close_small`; `option_builder.py` `gather_units` (suggestions, make-ups, Action Center);
`suggestion_engine.py` `generate_new_slot_candidates` and `generate_smart_batch_opportunities`; `engine_v2/action_center.py` `_ops_for` and
`_without_small_classes`.

- `config.py` holds the old academy as defaults; its Sunday times 10:00 / 11:00 / 1:30 PM are at line 163, in the comment at
  `engine/rule_engine.py:558` and in `scheduler/tests/test_clevermate_profile.py:42`.
- `clevermate_config.py` always adds G / L / I, turns S into L, and reads `tournament_day`, the Friday levels, the closures and the morning.
- `normalize_batch_type` takes the first letter and accepts G, L and I only. `sync_from_rules_registry`, `to_rules_registry` and
  `_describe_rules` use `batch_types["G"]`, `["L"]` and `["I"]`.
- More fixed letters: `models/student.py` (validator, also Friday), `models/batch.py` `default_capacity`, `engine/scheduler.py`
  (`_class_capacity`, `_is_tournament_class`, `_split_oversized_tournaments`), `main.py` (request defaults, `accept_suggestion`,
  `register_baseline_people`), `routers/clevermate.py` TournamentPlanRequest, `routers/schedule.py` `one_student_groups`,
  `action_center.py` `student_week_api`, `constants/levels.py`, `constants/batch_naming.py`.

### Sunday

`engine_v2/solver/model.py:39` `PLAN_DAYS`, `engine_v2/capacity.py:28`, `engine_v2/smallest.py:31`, rule `SUNDAY_TOURNAMENTS_ONLY`
(`engine_v2/rules/families.py:379` and `:508`), `engine_v2/reschedule.py`, `engine_v2/switchover.py`, `engine/tournaments.py`.
Engine v1 does place regular Sunday classes (27 of 619 in the recorded month); v2 never does (Q78).

### "One class at a time" is written in all of these

**Since step 3** they all ask `engine/coach_capacity.py` while the switch is off (`parallel_on`), and keep their own line for one class at a
time, so the standard runs the same code as before. The solver's version is `engine_v2/solver/parallel.py`; the integrity check repeats the
rule in SQL. A new place that starts or moves a class has to ask it too. The table is how it was before (line numbers of step 0).

| File | Where |
|---|---|
| `engine/rule_engine.py` | `check_intervals_overlap` 298, the coach check from 838, `NON_OVERRIDABLE_RULE_PREFIXES` 496 |
| `engine/dynamic_scheduler.py` | `coach_overlap` 133, used at 226 and 272 |
| `engine/scheduler.py` | `validate_schedule_integrity`, `validate_new_placements` |
| `engine/suggestion_engine.py` | 598–654 |
| `engine/validator.py` | 251–268, text at 338 |
| `engine/coach_availability_service.py`, `engine/coach_ranking.py` | 421–441; 355 |
| `action_center.py`, `main.py`, `routers/clevermate.py` | 818 and `COACH_OVERLAP`; `check_exception_against_rules`; `_fast_check` |
| `engine_v2/rules/families.py` | `_overlap`, `COACH_NO_OVERLAP` |
| `engine_v2/solver/model.py`, `solver/place.py`, `explain/explain.py` | 394; 325 and 527; 103 |
| Others | `engine/deleted_classes.py`, the rule lists of handover, reschedule and events, `web/scripts/integrity/checks.ts` |

A class is identified by `date||start||coach` (exception `class_key`) and `CLS_<date>_<COACH>_<slot>`. Two parallel classes are told apart by
the class id (`…_2`), in the effective schedule by `date||start||coach||class id`, and as weekly classes by `COACH|2`
(`coach_capacity.weekly_names`). A saved change that names only date, start and coach means the class with most of its students.

### Engine rules (numbers in the code)

| File | Values |
|---|---|
| `engine/objective.py` | `DEFAULT_WEIGHTS` (15), `WEIGHT_LABELS` |
| `engine_v2/solver/model.py` | `DEFAULT_COSTS` |
| `engine_v2/prefs/models.py` `EnginePolicy` | golden hour 19:00 Monday–Saturday, premiums 0 / 30 / 200 / 100, 1 seat held and released 7 days before or below 4, quiet time 60 × 0.5, waiting × 1.5, at most 3 moves and 3 students, fair across months off with a look-back of 2, make-up within the month, engine version v1 / shadow / v2 |
| `engine_v2/golden.py` | `ORDER_COSTS` [0, 10, 25], `OTHER_TIME_COST` 40 |
| `engine_v2/horizon.py` | `OWED_CAP` 8, `MAX_MONTHS` 3 |
| `engine_v2/action_center.py` | `GLOBAL_MAX` 40, `GLOBAL_LIMIT` 6.0 |
| `engine_v2/capacity.py` | `MAX_STUDENTS` 40, `SOLVE_LIMIT` 4.0 |
| `engine_v2/events.py` | `SOLVE_LIMIT` 0.8, `TIME_TARGET` 1.5, `CAPACITY_BATCH` 6 |
| `engine_v2/forecast.py`, `learning.py`, `solver/cpsat.py` | their own limits |

### India time and one academy in memory

The zone is in `engine/clock.py` (`set_zone`, step 7a); nothing else may ask for the date or the time. One academy is kept in shared memory by `main.py`:
`ACTIVE_DATA`, `CURRENT_CONFIG`, `set_current_config`, `ensure_active_data` (step 9).

### Where a build's summary is kept

`main.py:1897` `build_summary(res)` → web `schedule_month_record_build(p_summary)` → `schedule_months.build_summary` and the audit entry
`schedule.built`. Since step 1 it has `config_version`. Shown by `BuildSummaryCard` (`MonthPlans.tsx`, `today/ScheduleCard.tsx`); engine v2's answer is in
`web/server/routes/enginePrefs.ts:42` `applyResult`.

### Removed levels: what was checked (sweep 2026-12-22, `docs/LEVELS_CUSTOMIZABLE_PLAN_2026-12-22.md`)

Rule: a list shows the levels in use in the Settings order, plus a removed level only while a shown record has it ("(removed)");
a name look-up keeps every level.

**Database** (newest bodies; migration `20261231245000_custom_levels.sql` changed the first five):
- changed: `student_progress` (next / previous level in use by `sort_order`), `tournament_targets_get` / `_save` (in use only),
  `students_before_write` (nobody new or coming back onto a removed level), `scheduler.students_view_write` (removed = unresolved),
  `next_clevermate_id` (ID start), `excel_student` (new ID, file ID kept as an old ID), `academy_setup_apply` (ID start, erases unused
  removed levels), new `academy_level_delete`, `level_used_by`, `level_erase`, `academy_id_start_save`.
- checked, no change (look-ups of one person or one record): `syllabus_json`, `student_header_json`, `student_timeline_json`,
  `people_search` (coach by level), `excel_who` / `excel_people` (the web marks removed levels), `tournament_age_roster`,
  `level_from_name`, `fees_year_grid`, `academy_config_impact` (already blocks removing a level with current students),
  `coach_level_priority_effective` and `scheduler.coaches` (filtered by the web server and the engine).
- `cfg_read_levels` / `academy_config_json` give the levels in `sort_order`, so every form built from the configuration follows it.

**Web and server:**
- `shared/levels.ts`: `rememberLevels`, `isLevelRemoved`, `compareLevels`, `sortLevels`, `levelRank`, `levelsInUse`, `shownLevels`,
  `removedMark`; `src/types.ts` `levelList`; `src/lib/curriculum.ts` `inUseLevels` (both fetchers read `active`, `sort_order`).
- Lists that follow it: Students page level filter and sort (per tab), Students by level chart, Curriculum page (counts, chart,
  cards, search), topic picker (class form, Finish class, batch form), "Mark as learned", Batches page level rows, the coach's
  "My students by level" (a bar per level in use, also 0), Age groups filter, Coach attendance "By level", Excel "Who is who",
  Coach drawer, Coach rules badges, Coach attendance "Teaches …", Edit coach, Action Center trainer finder, Coach priority page.
- Server: `levelsNow()` (`server/core/config.ts`) for `/api/coaches/scheduling` and `/api/coaches/:id/classes`; `/api/coach-priority`
  in `sort_order`; Delete and ID start routes in `server/routes/academyConfig.ts`.
- Refresh: `AuthContext` reloads the levels on a `config` or `curriculum` change and on One Refresh.

**Engine:** a removed level is not in `level_groups` and keeps its place (`clevermate_config.py`); `engine_v2/forecast.py` gives it
no share of the expected joins (`levels_in_use`); coach rules naming a deleted level match nobody (`tests/test_custom_levels.py`).

**Deleting a batch type (2026-12-22, same migration):** `public.academy_batch_type_delete(p_actor, p_code, p_expected_version)`;
`app_private.batch_type_spellings` (code, engine code, name, other spellings: every word means one type only) and
`app_private.batch_type_used_by` look in `students` (any status), `class_sessions`, `scheduler.batches`, `student_id_counters`,
`compensation_requests`, `coach_attendance_records.class_type_code`, `class_handovers`, `tournaments.batch_types`. It strips
`academy_slot_windows.batch_types` and `academy_settings.tournament_batch_types` (a window only for the type blocks). Route
`POST /api/academy-config/batch-types/:code/delete`; screen `BatchTypesCard` + `AcademyConfigSettings.doSave` (`typesToDelete`).
Test: `web/scripts/db/customLevels.test.ts` "Batch type Delete" (also: a Settings save right after works). A new type must have
engine code = code; the code `T` is kept for something else.

## 5. Tests that depend on the configuration

| Test | What it expects |
|---|---|
| `web/scripts/db/foundation.test.ts` | the configuration versions after migrating and after one save (lines 47 and 81), the error keys `batch_types.I.size`, `hours.0`, `scheduling.monthly_quota` |
| `web/scripts/db/purge.test.ts:249` | every configuration table is in its KEEP list |
| `web/scripts/db/perfRls.test.ts` | every foreign key has an index; no bare `auth.*()` in an access rule |
| `web/scripts/db/dynamicConfig.test.ts` | the new settings: read, saved, kept, refused, audited, rights; the template file; an academy with its own settings |
| `web/scripts/db/academySetup.test.ts`, `web/server/lib/academyTemplates.test.ts`, `scheduler/tests/test_templates.py` | step 8: every template is saved and builds a month; rights; refused with students |
| `web/scripts/db/dryRun.test.ts` | `npm run db:migrate:dry` says what the migration really does and keeps nothing |
| `web/scripts/db/levelsAndTypes.test.ts` | step 2: same rows for the engine and same IDs as before; levels and types added, ordered, hidden; nothing in use is hidden |
| `web/scripts/db/slotWindows.test.ts` | step 4b: windows from today's hours and morning, pages that know only those, breaks, refusals, rights |
| `scheduler/tests/test_slot_windows.py` | step 4b: start times per window, breaks, windows for some types and levels, in both engines |
| `web/server/lib/levelsAndTypes.test.ts` | the look-ups and sentences with made-up types |
| `web/server/lib/fixedValues.test.ts`, `scheduler/tests/test_fixed_values.py` | the guards: fixed values left in the code, may only go down |
| `scheduler/tests/test_levels_and_types.py` (academy: `made_up_academy.py`) | 12 levels and 5 types build a month in both engines; the rule `block` |
| `scheduler/tests/test_dynamic_config.py` | engine defaults = template; the fingerprint of built months stays the same; `config_version` |
| `web/scripts/db/engineConfig.test.ts` | `scheduler/bench/golden/config_current.json` is up to date (`npm run db:engine-config`) |
| `web/server/lib/shared.test.ts` | a made-up configuration, so new TypeScript fields are optional |
| `scheduler/tests/test_scratch_academy.py` | no October 2026 and no old-academy names in `scheduler/app` |

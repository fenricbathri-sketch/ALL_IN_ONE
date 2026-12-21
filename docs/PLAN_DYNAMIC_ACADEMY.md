# Plan: dynamic academy configuration

Written 2026-12-16 from `prompts/DYNAMIC_ACADEMY_ENGINE_PROMPT.md`, after reading the code and the migrated database.
**Status: approved by the owner on 2026-12-16; being built step by step (progress in section 3).** Checklist of every page, route and
endpoint: `docs/CONFIG_COVERAGE.md`.

## 1. What exists already

| Area | Today | Missing |
|---|---|---|
| Settings storage | `academy_settings` (one row), `academy_batch_types`, `academy_hours`, `curriculum_levels`, with preview, versions and audit | Any number of types, levels and windows; undo; the new settings |
| Batch types | Names and sizes can be edited | Types are fixed to I / S / G in the database, the engine and the screens |
| Levels | Isolated, tournament and active per level | The number 10 is fixed in database rules and shared code |
| Engine rules | Golden hour, weights and move limits in `engine_policy`; older weights in the engine's own settings | One store with default, min, max and version; the remaining constants |
| Coach overlap | "One class at a time" is written separately in both engines, the validator, the edit checks and the handover | One shared capacity check |
| Timetable style | Protected months are never moved | The Build / Follow / Mixed choice |
| Academies | `academy_id` on 29 of 97 tables; no access rule uses it; the engine holds one academy in memory | Real separation |

The prompt names `academy_profile`, `academy_tournament_settings`, `academy_scheduling_settings` and `academy_morning`. Their
settings already live in `academy_settings`, so the columns are added there instead of creating second copies.

## 2. Proving that nothing changes for Clevermate

The KPI gate is not enough: it switches Sunday tournaments off and compares totals, not classes. Step 0 therefore records a
**golden snapshot** before any change, from the configuration the migrations produce and made-up students (no real data):

- both engines, five full month builds each, tournaments automatic: morning hours on and off, straight and mixed levels, tournament
  groups, holidays, usual-weekday quota
- every answer of all 153 engine endpoints: classes, Action Center, plans, every kind of saved change, exports, uploads
- 547 answers in all, for the configuration of before the work and for the current one
- compared after every step; any difference stops the work, and neither `--record` nor the KPI gate's `--update` hides one

Run it with `cd scheduler && python -m bench.golden_snapshot` (about 90 seconds); it is also part of the scheduler tests. After a migration
that changes the configuration: `cd web && npm run db:engine-config` first (a database test fails if that was forgotten).

After each step: scheduler tests (with the golden snapshot and the KPI gate), `npm run lint`, `npm run test:offline`. After each step that
touches what the engine reads from the database: the scheduler tests on Postgres too.

## 3. Steps (one commit each, in this order)

| # | Step | Main work | Done when |
|---|---|---|---|
| 0 ✅ | Safety net | Golden snapshot tool and its recorded result | Two runs give the same result |
| 1 ✅ (live database: waiting for the owner) | Configuration model and reader (Parts 1, 2, 7) | New columns and tables, all with `academy_id`; current settings saved as Clevermate standard; one reader for web, database and engine; the engine records the version it used | No behaviour change; dry run and before/after counts match |
| 2 ✅ (live database: waiting for the owner) | Levels and batch types (3.1, 3.2) | Any number of levels; codes of 1–4 letters looked up in the configuration instead of reading the first letter; database rules check the configuration | Golden snapshot equal; a made-up academy with 12 levels and 5 types builds a month |
| 3 | Coach capacity switch (3.3) | One check used by both engines, manual edits, Reschedule, handover, vacant batches, compensation and the integrity check | ON = today; OFF = 3 allowed, 4th refused, one-on-one never doubled |
| 4 | Hours, tournaments, engine rules (3.4–3.6, 3.8) | Named windows per day; weekly days off; "Regular classes on Sunday"; the three tournament switches; manual tournament class; one store for engine rules | Golden snapshot equal; nothing planned outside the windows |
| 5 | Timetable style (3.7) | Build / Follow / Mixed; stricter Excel import | Locked classes never move |
| 6 | Settings pages (Part 4) | Academy setup and Engine rules, from the database | Coach refused, Admin without PIN refused, mobile checked |
| 7 | Every page, route and endpoint (Part 10) | Row by row through the checklist, in groups, each group its own commit | No row says `not checked` |
| 8 | Setup wizard and 6 templates (Part 5) | Six steps, each can be skipped | Every template builds a month without errors |
| 9 ✗ | Many academies (Part 6) | **Not in this project (owner, 2026-12-18):** Clevermate is one academy; data for several academies belongs to the separate multi-branch project | — |
| 10 (tested 2026-12-18: 9 of 9 checks green; walk of the 19 new pages pending, `.mockcheck/STEP10B_WALK_TEST.md`; per-route tests wait for the owner, `OPEN_QUESTIONS.md` 118) | Final proof and docs (Parts 9, 10.3) | Hard-code guard, two-configuration tests, browser run over every page, docs | All suites green |

## 4. Riskiest parts

1. **Batch codes (step 2).** The engine reads a batch type from the first letter of a code or batch name and accepts only G, L and I.
   Two types such as `P` and `POD` would be confused. Clevermate keeps its internal codes, so stored classes stay valid.
2. **Many academies (step 9, not in this project: see step 9 above).** The engine keeps the configuration, students and coaches of one academy in shared memory. Two academies
   at once would mix unless every run carries its own.
3. **Live database.** Built and tested on throw-away databases only. Each migration reaches the live database only after the owner's OK.

## 5. Decisions

Answered by the owner on 2026-12-16 (`DECISIONS.md`):

| # | Question | Answer |
|---|---|---|
| D1 | No setting says whether Sunday is a class day. | Add an on/off button "Regular classes on Sunday" (OFF = kept for tournaments, as today), and let each academy choose its weekly days off |
| D2 | A level can be set to a Friday tournament today. | Remove it. A tournament on another day is added by hand |
| D3 | Which Sunday tournament times are right? | 9 AM to 12 noon only (starts 9:00, 10:00, 11:00). The old academy's 10:00 / 11:00 / 1:30 PM are removed everywhere |
| D4 | Stop before step 9, which changes the keys of live tables? | **Answered 2026-12-18: step 9 is not built here.** Clevermate is one academy; many academies belong to the multi-branch project |

Correction to what this plan said before: only engine v2 leaves Sundays to tournaments. Engine v1 places regular classes on Sundays when
the student and the coach are free then (27 of 619 in the recorded month). The button therefore has three states: **not pressed yet** = each
engine as it is today (Clevermate now), **OFF** = no regular Sunday class in either engine, **ON** = both plan Sundays.

Chosen already (safe and reversible; recorded in `DECISIONS.md`):

- Levels 1–50 and up to 6 parallel classes, as in the prompt (the design doc says 20 and 4).
- Time zone follows the configuration. India time is fixed in about 20 places in the web app, 15+ database functions and the engine.
- `engine_policy` and the older weights move into `academy_engine_rules`; no third copy.
- The made-up academy the old tests use moves to one file, the only one the hard-code guard skips besides the defaults file.
- Parallel classes: same level only by default; each counts as a normal class for pay until the owner says otherwise.

## 6. Before-results (2026-12-16, commit 168b228)

The numbers every later step is compared with:

| Check | Result |
|---|---|
| Web lint | Clean |
| Offline security | 54 passed, 0 failed |
| Server unit tests | 226 passed, 0 failed |
| Database tests | 366 passed, 0 failed |
| Scheduler tests | 739 passed, 1 skipped, 0 failed |
| KPI gate | 3 of 3 scenarios pass (v1, v2, v2 with coach limits) |

## 7. Where it stands (2026-12-17): steps 1, 2, 3 and 4 built

Read before continuing: the prompt, `docs/features/14_dynamic_academy_config.md` (the model) and `docs/reference/MAP_dynamic_config.md`
(where every fixed value is, and section 4: every place where a class is started).

**Step 1, built:** migration `20261231180000_dynamic_config_model.sql`; the template file; types in `web/shared/academyConfig.ts`; the
engine's defaults file and new settings; `config_version` in every build; `npm run db:migrate:dry`. No new page or route: the new settings
get their pages in step 6.

**Step 2, built:** migration `20261231190000_dynamic_levels_and_types.sql`. Levels (1 to 50, any order) and batch types (codes of 1 to 4
letters) come from the configuration in the database, the engine and every screen. A type is found by one function on each side, never by its
first letter. Hidden levels and types stay readable on old records and are not offered for anything new. `under_size_policy` works in both
engines: `flag` (Clevermate), `allow`, and `block` (the engine starts no class under the minimum, on every path). Two guards count the fixed
values that are left: `web/server/lib/fixedValues.test.ts` and `scheduler/tests/test_fixed_values.py`.

**Results of step 2** (the next step is compared with these; step 1's in brackets):

| Check | Result |
|---|---|
| Golden snapshot, run alone | 547 of 547 identical for both configurations |
| Scheduler tests on SQLite | 827 passed, 2 skipped (764, 1) |
| Scheduler tests on Postgres | 815 passed, 14 skipped (749, 16) |
| KPI gate | passes, baseline not changed |
| Web lint; offline security; unit tests | clean; 54 passed; 237 passed (226) |
| Database tests | 388 passed (381) |
| Browser, made-up academy (12 levels, 5 types) and the standard, computer and phone, owner and coach | 20 checks and 23 pages. Two leftovers found and fixed: the word "Group" on the engine rules page, no "Hidden" mark on a hidden type |

**Whole-app check after step 2** (every page, computer and phone, owner, admin and coach, on made-up data): 9 issues, none serious, all fixed
in one commit of their own, with what was found while fixing them (`docs/DECISIONS.md`, 2026-12-16, "Whole-app check"). Web unit tests are
240 since then and the scheduler tests on SQLite 828 passed, 2 skipped. The tests on Postgres were not repeated: the engine
change is only wording (golden snapshot identical), so the number in the table is from before it.

Run the golden snapshot with nothing else running: engine v2 stops at a wall-clock limit, so a busy machine shows false differences.

**Waiting for the owner:** the dry run and the migrations of steps 1 and 2 on the live database. Both were rehearsed on throw-away databases
only. Order and what a correct report looks like: `docs/DEPLOYMENT.md`, "Dynamic academy, step 1" and "step 2". Also
`docs/OPEN_QUESTIONS.md` 115: the month checks called Squad "Limited" (corrected 2026-12-21).

**Step 3, built:** migration `20261231200000_coach_capacity.sql` (one view); `engine/coach_capacity.py`, the one check for
both engines, manual changes, Reschedule, handover, vacant batches, make-ups and suggestions; `solver/parallel.py` for engine v2; the same
rule in SQL in the integrity check. How it works: `docs/features/14_dynamic_academy_config.md` §2.5. The button gets its page in step 6.

**Results of step 3** (2026-12-17, step 2's in brackets):

| Check | Result |
|---|---|
| Golden snapshot, run alone | 547 of 547 identical for both configurations |
| Scheduler tests on SQLite | 882 passed, 2 skipped, 1 failed: the golden snapshot, because 16 answers named the real date; fixed, see below (827, 2) |
| Scheduler tests on Postgres | 871 passed, 14 skipped (815, 14) |
| Web lint; offline security; unit tests | clean; 54 passed; 240 passed (54, 237) |
| Database tests; the engine's configuration file | 390 passed (388); unchanged |

`bench/golden_snapshot.py` now holds those two answers (a break's `applied_on`, the day completed classes are counted to) to the day of the
recording; nothing was recorded again. The golden run in the table is from after that fix; the whole SQLite suite was not repeated after it.

**Step 4a, built:** weekly days off, "Regular classes on Sunday" and the tournament switches (`engine/closures.py`, `engine/tournaments.py`). Results
(2026-12-17): golden snapshot 547 of 547 for both configurations; scheduler tests on SQLite 908 passed, 2 skipped; lint clean; offline security 54,
unit 240, database 390. Not run: the scheduler tests on Postgres. On the way the golden case `weekdays` caught engine v1 spreading classes
differently when it doesn't get the dates of a day off, so it still gets them.

**Step 4b, built:** migration `20261231210000_slot_windows.sql` (one table). The windows are the one place for opening times; hours and morning
are worked out from them, so pages, older versions and "undo" keep working. Breaks, own start times, and windows for some batch types and levels
work in both engines; the page for them comes with step 6. Model: `docs/features/14_dynamic_academy_config.md` §2.4. Results: golden snapshot 547 of
547 for both configurations; lint clean; the 10 related database test files 66 passed; the 5 related scheduler test files 123 passed, 1 skipped.
Not run: the whole suites (they come with 4c).

**Step 4c, built:** migration `20261231220000_engine_rules.sql`: the engine rules in one table (golden hour, moves, costs, weights, limits) and the
switch "Move classes to another day when a weekday closes", ON by default (owner, 2026-12-17, `docs/OPEN_QUESTIONS.md` 116). Model:
`docs/features/14_dynamic_academy_config.md` §2.8. Results: golden snapshot 547 of 547 for both configurations; lint clean; the related
database and scheduler test files pass. Not run: the whole suites, and the scheduler tests on Postgres for 4a, 4b and 4c.

**Step 4d, built:** migration `20261231230000_not_built_yet.sql`: own class lengths (batch type, window) and more than one class a day for a
student are refused with a clear message until they are built (`docs/features/14_dynamic_academy_config.md` §2.9, `docs/OPEN_QUESTIONS.md` 117).
The migration was applied to a throw-away database and the engine's configuration file stayed the same; its tests are written, not run.

**Step 5, built:** Build / Follow / Mixed (`engine/timetable_style.py`, migration `20261231233000_timetable_style.sql`; model:
`docs/features/14_dynamic_academy_config.md` §2.7). `build` runs the code of before. The SQL was run once on a throw-away database; the new tests
(`tests/test_timetable_style.py`) and the golden snapshot were NOT run.

**Step 6, built:** the Settings pages (model: `docs/features/14_dynamic_academy_config.md` §2.10, migration `20261231234000_settings_pages.sql`).

**Step 7a, built (time zone):** engine `app/engine/clock.py`, database `public.academy_tz()` (migration `20261231235000_time_zone.sql`), web
`web/shared/zone.ts` (the one place for dates, days and labels; the server loads the zone before a request, the browser at sign-in), and the
field in Settings → Opening hours.

**Steps 7b–7d, built:** levels by number or name and short names (`web/shared/levels.ts`), first day of the week (`web/shared/week.ts`,
`scheduler/app/engine/weeks.py`), the grand tournament's usual date, rating ranges, tournament pages hidden when tournaments are off. What
every page needs before it prints anything is loaded once at sign-in (`web/shared/basics.ts`).

**Step 8, built:** setup wizard `/setup` and six templates (model: `docs/features/14_dynamic_academy_config.md` §3, migration
`20261231236000_academy_setup.sql`). Creating an academy and inviting its owner belong to the multi-branch project, not here.

**Step 7e, built:** a new scan of web, engine and database; the eight fixed values still in use now follow the configuration (listed at the top of
`CONFIG_COVERAGE.md`; migration `20261231237000_sunday_waiting_list.sql`).

**Continue here (steps 0 to 8 are built, 2026-12-17):**

1. Done (2026-12-18): `web/.mockcheck/STEPS4_8_REPORT.md`. Every built month identical; golden snapshot 530 of 547 (16 answers with the real
   date, one reworded rule), scheduler tests SQLite 982 passed 4 failed, Postgres 970 passed 3 failed, KPI gate, offline security 57, unit 255,
   database 417 and `dynamicConfig` 9 passed, lint 6 errors, browser: one page too wide and levels by number on four schedule views. All fixed
   (the list: `web/.mockcheck/egm_lite_checklist.md`).
   Retest (2026-12-18, `STEPS4_8_RETEST_REPORT.md`): golden 547 of 547, lint 0, unit 255, browser all OK; scheduler SQLite 986 passed
   1 failed, Postgres 973 passed 1 failed, both `test_8_tournament_coach` again. The first fix was incomplete: `test_fixplan_step2.py`
   also builds a configuration with a setter that does nothing, and `tests/conftest.py` put the engine settings back only while the
   Clevermate profile was active. Now it puts them back after every test (9d55a90).
   Second retest (2026-12-18, `STEPS4_8_RETEST2_REPORT.md`, at 9d55a90): the failing test fails at d3366c3 and passes at 9d55a90;
   scheduler SQLite 987 passed 2 skipped, Postgres 974 passed 15 skipped. Lint, unit, golden and browser were not run again (the commit
   changes only `scheduler/tests/conftest.py` and this plan); database 417 and offline security 57 are from the first report, and no
   migration or route changed after it.
2. Done (2026-12-18): every `built` row in `CONFIG_COVERAGE.md` is now `fixed` (451 rows).
3. Dry run of the migrations `20261231180000` to `20261231237000` on the live database, with the owner's OK.
   Done (2026-12-18, owner's OK): exactly these 11 files were pending, none failed, everything rolled back. 101 tables, 1020 → 1109 rows:
   the two new tables (`academy_slot_windows`, `academy_engine_rules`), one configuration version (3 → 4) and one audit row. Values changed
   only in `academy_settings` (version) and `scheduler.data_version`. New columns as in `docs/DEPLOYMENT.md`. The engine's configuration:
   only `version` changed, every other line new, with today's values (week starts Monday, Sunday classes `null` = as today, style
   `build`, one class at a time). Settings would refuse nothing. Next: the owner's OK to apply (`npm run db:migrate`), then deploy the
   scheduler, then the web app, then `npm run check:integrity`.
   **Applied to the live database (2026-12-18, owner's OK):** all 11 files `done`; a dry run afterwards finds nothing left. Integrity check right
   after (old scheduler and web still deployed): the live academy has 0 current students and no published month; every database rule passes;
   FEATURE_MAP 400 ✅, 2 ⚠️ (I1, I2). Two engine ↔ Clevermate findings, all dated 2026-12-15 (the day the old data was deleted), not from these
   migrations: 9 students the engine marks as left without a Student left record, 13 changes shown as applied whose classes the engine no
   longer holds. `npm run repair:engine-sync` says "repair by hand" for both; waiting for the owner. Looked into (2026-12-18, read only): the 9
   students are all in the Trash (deleted from the Students page on 2026-12-15, nothing open), so the check now skips the Trash (test
   prompt `web/.mockcheck/LEFTOVER_CHECK_TEST.md`). The 13 changes (December 2026) point at engine records that are all gone (the engine
   holds none at all); `change_set_undone` for each, rehearsed and rolled back, marks them undone with one audit row each and touches
   nothing else. Done on the live database with the owner's OK (2026-12-18): 13 undone, 13 `change_set.undone` audit rows, nothing else
   changed. `npm run check:integrity` afterwards: every rule holds; FEATURE_MAP 400 ✅, 2 ⚠️ (I1, I2, open before). Next: the owner pushes and deploys the
   scheduler, then the web app; then `npm run check:integrity` again.
4. Step 9 (many academies) is not built here (owner, 2026-12-18): Clevermate is one academy; that work belongs to the multi-branch project.
5. **Step 10, built and tested (2026-12-18).** Gemini: Postgres pytest 976 passed, golden 547 of 547, SQLite pytest 989 passed, KPI gate 3 of 3, lint clean, security offline 58, unit 256, db 418, all with the new tests. The walk ran only the old 23 pages (its split scripts had the old list); the 19 new pages are in `.mockcheck/STEP10B_WALK_TEST.md`. The 75 `step 9` rows of `CONFIG_COVERAGE.md` are `not affected`, so no row is left
   open. Each template's month is now also checked for classes a day, opening hours, classes at one time and Sunday-only tournaments
   (`tests/test_templates.py`). The guards count golden-hour and tournament times too (`test_fixed_values.py`, `fixedValues.test.ts`). The
   offline security suite covers every configuration route (no Coach, Settings PIN). The page walk (`web/.mockcheck/walk.js`) opens 42
   pages with both academies. Docs: `ARCHITECTURE_PLAN.md` §5.x, `DEPLOYMENT.md`; the security matrix had no change. Not done, waiting for the owner (`OPEN_QUESTIONS.md` 118):
   one test per route file with two configurations. The two-configuration proof is the golden snapshot, the template builds, the database
   tests of the configuration and the page walk. Next: the owner gives `web/.mockcheck/STEP10_TEST.md` to Gemini (it includes the
   leftover-check test); read `STEP10_REPORT.md`. `walk.js` is in the git-ignored `.mockcheck` folder.

**Measured for step 4: what happens on a closed weekday today** (made-up academy, January published, then the weekday closed, February built)

| | Engine v1 | Engine v2 |
|---|---|---|
| Closed Sunday, no published month | nothing | nothing |
| Closed Wednesday after a published month | 44 of 46 classes stay | all 52 classes stay |
| Closed Sunday after a published month | all 8 regular classes stay, no tournament | no tournament (it has no regular Sunday class) |

All classes that stay are exact repeats from the published month (same time, coach and students); nothing new is placed there. Step 4 has to
stop them, which is a change of behaviour with its own test: the golden snapshot can't notice it: the Clevermate standard has every
day open, and its one case with a closed weekday (`weekdays`) has no published month before it.

**For every step that takes a field out of the engine's configuration** (step 4: `friday_levels`, `friday_slot`): `original_form` must put
the old value back, or every built month turns "Out of date".

**Seen, not changed:** the fingerprint of a build is worked out when the build ends. A setting changed during the 10–30 seconds of a build
makes the month look up to date although it was built with the earlier settings. This was so before; `config_version` now tells them apart.

**Design rules agreed for this and the later steps:**

- One place to write each setting at any time. `academy_hours` and the morning columns stay the source until step 4 brings named windows and
  the engine rules table. The fixed lists (levels 1–10, I / S / G) are opened in step 2, not before.
- Each step has its own migration file, named after the previous one: a migration runs once, by name, so a file that may already have run is
  never edited. Going live is always database, then engine, then web. So keys are only added, and the engine must accept both
  `config_before.json` and the new document.
- One key per fact: `tournament_day` says whether a level plays, `tournaments.batch_types` which types play, the engine rule `makeup_policy`
  how make-up classes work. The academy's name stays in `app_settings`.
- New tables have `academy_id` in their unique keys from the start.
- The template is a file checked by a test; configuration version 1 is never rewritten.
- Step 2: a batch type is found by its exact code, engine code, other spelling or name, then by the first word, then by the longest code the
  text starts with. Codes and spellings are unique across types. From step 2 on a guard counts the remaining fixed values, and the number may
  only go down.
- Step 3: the columns for a coach's own rule came with the migration of step 1. Two parallel classes are told apart by the class id (`…_2`).
- Step 6: undo merges an older version over the current one (keys it does not have keep their value; newer levels and types are hidden). A
  coach gets only a safe part of the configuration; Settings use their own route.

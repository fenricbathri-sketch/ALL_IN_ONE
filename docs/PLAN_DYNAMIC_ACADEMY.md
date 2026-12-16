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
| 1 | Configuration model and reader (Parts 1, 2, 7) | New columns and tables, all with `academy_id`; current settings saved as Clevermate standard; one reader for web, database and engine; the engine records the version it used | No behaviour change; dry run and before/after counts match |
| 2 | Levels and batch types (3.1, 3.2) | Any number of levels; codes of 1–4 letters looked up in the configuration instead of reading the first letter; database rules check the configuration | Golden snapshot equal; a made-up academy with 12 levels and 5 types builds a month |
| 3 | Coach capacity switch (3.3) | One check used by both engines, manual edits, Reschedule, handover, vacant batches, compensation and the integrity check | ON = today; OFF = 3 allowed, 4th refused, one-on-one never doubled |
| 4 | Hours, tournaments, engine rules (3.4–3.6, 3.8) | Named windows per day; weekly days off; "Regular classes on Sunday"; the three tournament switches; manual tournament class; one store for engine rules | Golden snapshot equal; nothing planned outside the windows |
| 5 | Timetable style (3.7) | Build / Follow / Mixed; stricter Excel import | Locked classes never move |
| 6 | Settings pages (Part 4) | Academy setup and Engine rules, from the database | Coach refused, Admin without PIN refused, mobile checked |
| 7 | Every page, route and endpoint (Part 10) | Row by row through the checklist, in groups, each group its own commit | No row says `not checked` |
| 8 | Setup wizard and 6 templates (Part 5) | Six steps, each can be skipped | Every template builds a month without errors |
| 9 | Many academies (Part 6) | `academy_id` on the other 68 tables, keys, access rules, server filters, engine memory per academy | Academy A gets nothing from academy B |
| 10 | Final proof and docs (Parts 9, 10.3) | Hard-code guard, two-configuration tests, browser run over every page, docs | All suites green |

## 4. Riskiest parts

1. **Batch codes (step 2).** The engine reads a batch type from the first letter of a code or batch name and accepts only G, L and I.
   Two types such as `P` and `POD` would be confused. Clevermate keeps its internal codes, so stored classes stay valid.
2. **Many academies (step 9).** The engine keeps the configuration, students and coaches of one academy in shared memory. Two academies
   at once would mix unless every run carries its own.
3. **Live database.** Built and tested on throw-away databases only. Each migration reaches the live database only after the owner's OK.

## 5. Decisions

Answered by the owner on 2026-12-16 (`DECISIONS.md`):

| # | Question | Answer |
|---|---|---|
| D1 | No setting says whether Sunday is a class day. | Add an on/off button "Regular classes on Sunday" (OFF = kept for tournaments, as today), and let each academy choose its weekly days off |
| D2 | A level can be set to a Friday tournament today. | Remove it. A tournament on another day is added by hand |
| D3 | Which Sunday tournament times are right? | 9 AM to 12 noon only (starts 9:00, 10:00, 11:00). The old academy's 10:00 / 11:00 / 1:30 PM are removed everywhere |
| D4 | Stop before step 9, which changes the keys of live tables? | **Still open**: the answer was about closing times. The build stops there and asks again |

Correction to what this plan said before: only engine v2 leaves Sundays to tournaments. Engine v1 places regular classes on Sundays when
the student and the coach are free then (27 of 619 in the recorded month). "OFF" therefore keeps each engine as it is today; "ON" lets both
plan Sundays.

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

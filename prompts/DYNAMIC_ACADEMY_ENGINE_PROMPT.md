# Build Prompt: Dynamic Academy Configuration & Fully Configurable Engine

> **Recommended Claude Code setting: effort `max` (or `xhigh` if max is not available), on the strongest model, with Plan mode first.**
> This touches the database, the whole scheduling engine (153 scheduler endpoints, ~110 hard-coded batch-type checks), 38 API route files and every page. Think before each part, list what you will change, then change it. Work in the order of Part 8, one part per commit, and keep all tests green after every part. Do not stop at "the engine works": the job is done only when every page, route and endpoint in Part 10's inventory has been checked against the configuration.

> Read `CLAUDE.md`, `docs/ARCHITECTURE.md`, `docs/ARCHITECTURE_PLAN.md` (§3.2 Academy configuration, §5.3–5.4), `docs/DECISIONS.md` and `docs/OPEN_QUESTIONS.md` first.
> The design and diagrams this prompt builds are in the Claude Doc "Customizable academy configuration" (16 Dec 2026).

## 0. The goal in one paragraph

Any academy that signs up to Clevermate must be able to describe **how it works** (its levels, batches, hours, coaches, tournaments, holidays and engine rules) in Settings, and the scheduling engine must then run **only from that description**. Nothing about our own academy may be hard-coded any more: not "10 levels", not "Individual / Squad / Group", not "a coach teaches one class at a time", not "tournaments on Sunday at 10:00, 11:00, 13:30", not "quota 12", not "golden hour 7 PM". Our own academy becomes just one saved configuration, the **Clevermate standard** template.

## 1. Non-negotiable rules for this work

1. **Zero change for our academy.** With the Clevermate standard configuration loaded, every engine output must be identical to today's (same classes, same coaches, same Action Center items). Prove it: run the KPI gate (`cd scheduler && python -m bench.kpi_gate`) and a golden-output comparison of a full month build before and after. Never use `--update` to hide a difference.
2. **Everything comes from configuration.** After this work, the engine and the web app read every academy rule through one config reader (`server/core/config.ts` → `getAcademyConfig()`, SQL `academy_config_json()`, scheduler `app/clevermate_config.py`). No literal level numbers, batch-type letters, weekdays, times, sizes or quotas in engine or page code. Add an offline test that fails if new literals appear (see Part 9).
3. **Server-side security, as today.** Config tables: RLS select for active staff of that academy only, no direct writes, changes only through `SECURITY DEFINER` functions called by the server after role + PIN checks. Super Admin / Admin with the Settings PIN may change configuration; Coaches never can and never see fee/contact data.
4. **Every config change is previewed, versioned and audited.** Preview ("what this change affects": classes moved, students losing a slot, coaches over a limit) → confirm → write a new row in `academy_config_versions` + an audit row in the same transaction. Undo = apply an older version through the same preview. Published months are never re-published inside the request: call `queueResync()`.
5. **Validate before saving.** A configuration that cannot work is refused with a plain message, e.g. "Squad: smallest size (5) is bigger than biggest size (4)", "Tournaments are ON but Sunday has no opening hours", "Level 11 has no coach who teaches it" (warning, not a block), "A batch type that can run beside another class needs 'One class at a time' OFF".
6. **Existing data survives.** Removing a level or batch type that students or classes still use is not a delete: it becomes **hidden** (`active = false`) and the preview lists who must move first. Old IDs (`student_code`, `CMI1001`-style IDs) never change.
7. **Each academy sees only its own configuration and data.** Every new table carries `academy_id`; every query, RLS policy and engine run filters by it.
8. Follow the Definition of Done in `CLAUDE.md` for every part: migration + RLS + endpoint + UI + audit + role checks + empty/loading/error states + mobile layout + security test (Coach refused, Admin without PIN refused) + `npm run lint` + scheduler tests green + `docs/` updated.
9. Ambiguity: pick the safest reversible option, write it in `docs/DECISIONS.md`, keep going.

---

## Part 1: The configuration model (database)

Extend the existing Step 1 tables (`20261123000000_academy_config.sql`) in a new idempotent migration. Do not rename existing columns that work.

### 1.1 Academy basics — `academy_profile`
`academy_id`, `name`, `mode` (`online` / `offline` / `hybrid`), `timezone`, `default_class_minutes` (45 / 50 / 60 / 90 / custom), `slot_step_minutes`, `week_starts_on`, `template_key` (which template it started from).

### 1.2 Levels — `curriculum_levels` (already exists, extend)
- Any number of levels, **1 to 50**, added, renamed, re-ordered, hidden. Not limited to 10.
- Columns: `level_number` (stable key), `name`, `short_code` (shown as `L11` etc.), `sort_order`, `rating_min`, `rating_max` (optional, used to suggest a level for a new student), `isolated` (never shares a class), `tournaments_allowed`, `tournament_group`, `active`.
- Curriculum / syllabus per level already exists and stays as it is; a new level starts with an empty syllabus.
- Remove every assumption of 10 levels (`range(1, 11)`, `L1–L10` labels, 1–10 checks in SQL and TypeScript, the 10-colour lists).

### 1.3 Batch types — `academy_batch_types` (already exists, extend)
- Any number of batch types, added, renamed, hidden. Codes 1–4 letters (unique per academy). Keep `L` → `S` alias.
- Columns: `code`, `name`, `min_size`, `max_size`, `one_on_one`, `under_size_policy` (`flag` / `block` / `allow`), `default_monthly_quota`, `class_minutes` (null = academy default), `level_mixing` (`same_level` / `neighbour_levels` / `any`), `can_run_parallel` (may a coach take this class at the same hour as another class), `distribution_weight` (how strongly the engine fills this type first when distributing students), `fill_order` (`fill_existing_first` / `balance_sizes`), `student_id_prefix`, `tournament_eligible`, `sort_order`, `active`.
- "Batch types never mix" stays a rule.
- The student-ID counter (`student_id_counters`) works for any code.

### 1.4 Hours and slots — `academy_hours`, `academy_slot_windows`
- **Working days**: each weekday on/off.
- **Any number of named windows per day**: Morning, Afternoon, Evening, or the academy's own names, each with `opens`, `closes`, `class_minutes`, `slot_step_minutes`, `kind` (`standard` / `permission_only` like today's morning slots) and optional `batch_types` / `levels` allowed in it.
- An academy that runs only at fixed times (e.g. Mon/Wed 17:00 only) is just a configuration with one window.
- Replace the special-case `academy_morning` table by a window of kind `permission_only` (migrate its row; keep reading the old table until the migration has run).

### 1.5 Coach rules — `academy_coach_rules` + per coach in `coach_scheduling`
- Academy switch **`one_class_at_a_time`** (default ON = today).
- When OFF: `max_parallel_classes` (2–6), `max_students_at_once`, `parallel_same_level_only` (default ON, safest), and only batch types with `can_run_parallel = true` may be doubled up. A `one_on_one` class always has the coach alone.
- Per coach override in `coach_scheduling`: `parallel_mode` (`academy_default` / `one_only` / `parallel`), `max_parallel_classes`, `max_students_at_once`.
- Keep and expose what exists: eligible levels, monthly min / max classes, daily caps, day windows, tournament role, trainer priority / qualification matrix.
- Coach attendance, compensation and pay count each parallel class as its own class (note in `docs/OPEN_QUESTIONS.md` that the owner may want a different rate).

### 1.6 Tournaments — `academy_tournament_settings` (already exists, extend)
Three independent switches, so an academy can turn off any part:
1. **`tournaments_enabled`** — master switch. OFF = no tournaments of any kind, no tournament screens in menus, no quota deduction for tournaments.
2. **`sunday_tournaments_enabled`** — the regular tournaments. **Always on Sunday** (fixed rule); configurable: Sunday time slots, min / max size, eligible levels and batch types, per-student-per-month, coordinator and exclusions (fields already exist).
3. **`monthly_grand_tournament_enabled`** — the one-a-month grand tournament, separately on/off; configurable level groups (today 3–6 / 7–10), time, date rule (date per month).
- **Manual tournament class**: Admins can always add a class on **any day, any level** and mark it **"Tournament class"** explicitly (only when the master switch is ON). It is audited and counts in the quota per `tournaments_count_in_quota`.

### 1.7 Quota and money-free scheduling settings — `academy_scheduling_settings` (exists, extend)
`monthly_quota` default, `quota_mode` (`fixed` / `usual_weekdays`), per batch-type default quota, `level_mixing` default (`straight` / `mixed`), `tournaments_count_in_quota`, `make_up_classes` rules, `max_classes_per_student_per_day` (today 1).

### 1.8 Timetable style — `academy_timetable_settings`
`style`: `build` (engine builds everything, today) / `follow` (the master Excel timetable is locked and replicated every month) / `mixed` (some batches locked, rest built). Plus `new_students_policy`: `fill_free_seats_first` / `engine_places`.
- For `follow`, the master Excel import must capture **batch, batch type, size, level, coach, weekday, time** for every row; rows missing a batch type or level are refused with the row number. Locked classes are **protected schedules** (reuse the existing protection), never moved by the engine.

### 1.9 Holidays, validation, PINs, dashboard links, archive, import
Already customizable — keep them, but make them read the new config: holidays per academy; validation (required fields) per academy; PINs unchanged; dashboard links per academy; deletion / archive unchanged; master data import accepts any level and batch-type code that exists in the configuration (refuses unknown codes with the row number).

### 1.10 Engine rules — `academy_engine_rules` (one row per rule, versioned)
Every number the engine uses becomes a stored, named, documented setting with default = today's value, min, max, and a one-line plain explanation. At least:

| Group | Settings (defaults = today) |
|---|---|
| Golden hour | on/off, days, times (7 PM Mon–Sat), premium costs (strict 0 / prefers 30 / flexible 200·100·0), quiet-weekday rule (days 60, cost ×), held seats per golden Group class (1) |
| Working days and hours | from 1.4 (no separate copy) |
| Trainer priority | the priority / qualification matrix per level and coach; tie-break order |
| Objective table | every weight of the solver's objective (fairness, keep same coach, keep same time, fill smallest classes, travel/idle gaps, someone waiting cost ×, quiet weekday cost ×, fair across months on/off + look-back months) |
| Classes and budgets | monthly quota, coach monthly min / max, daily caps, max classes per student per day, owed-class cap (8), months ahead (3) |
| Tournament timings | from 1.6 |
| Level purity | `straight` / `mixed`, isolated levels, neighbour-level fallback needs admin OK |
| Batch weights and distribution | from 1.3 (`distribution_weight`, `fill_order`, min / max sizes, minimum Squad, Individual one-on-one) |
| Flexible-student protection | "Flexible students: try these times first", protection level |
| Performance limits | solver time limits and batch sizes (`GLOBAL_MAX`, `SOLVE_LIMIT`, …) — Super Admin only, under "Advanced" |

The **Settings → Engine rules** page shows every rule as a card: name, plain meaning, current value, default, "reset to default", and the same preview → confirm → version flow. The rule book (`EnginePolicySettings.tsx`) and the explanation page (`EngineExplained.tsx`) must list exactly these rules from the database, not a hand-written list.

---

## Part 2: One config reader everywhere

1. `academy_config_json(academy_id)` returns the full configuration (Parts 1.1–1.10) as one JSON document with a `version`.
2. Web: `GET /api/academy-config` (staff) returns the coach-safe parts; `GET /api/admin/academy-config` (Admin/Super Admin + page lock) returns all. Both declared in `server/routes/*` with `auth` and `page`.
3. Scheduler: `app/clevermate_config.py` loads that JSON into one typed `AcademyConfig` object passed to engine v1, engine v2, the Action Center, capacity, forecast, handover, vacancies and tournaments. No module reads a constant for an academy rule any more.
4. Every engine run records the config `version` it used (shown in Changes / event log), so a plan can be explained later.

## Part 3: Make the engine dynamic

Work module by module; after each, run the scheduler tests and the KPI gate.

1. **Levels**: replace fixed level loops / lists with `config.levels` (active, sorted). Isolated levels and tournament eligibility from config.
2. **Batch types**: replace every `'I' / 'S' / 'G' / 'L'` literal (about 110 places in `scheduler/app`, a few in `web/`) with config lookups: `one_on_one`, `min_size`, `max_size`, `can_run_parallel`, `level_mixing`, `distribution_weight`. Under-size categories use the configured name ("Pair short by 1").
3. **Coach overlap → coach capacity**: the double-booking check (`check_intervals_overlap`, "Coach Schedule Overlap" in `scheduler/app/main.py`, `COACH_OVERLAP` in the Action Center, the CP-SAT no-overlap constraint in `engine_v2/solver`) becomes: with `one_class_at_a_time` ON → unchanged; OFF → at any minute the coach's overlapping classes ≤ `max_parallel_classes`, their students ≤ `max_students_at_once`, all of them `can_run_parallel`, and same level when `parallel_same_level_only`. Manual edits, drag-and-drop, Reschedule, Break handover and the integrity check use the same rule. `COACH_OVERLAP` fires only when a limit is passed.
4. **Hours and slots**: the slot table is generated from the windows in 1.4 per weekday; `ENDS_AFTER_HOURS` uses the window's closing time; per-window batch-type / level limits respected.
5. **Tournaments**: the three switches in 1.6; Sunday-only for regular tournaments; grand tournament separate; manual "Tournament class" on any day.
6. **Engine rules**: every number in 1.10 read from config (golden hour, objective weights, budgets, limits).
7. **Timetable style**: `follow` = copy the locked master timetable into each month first, then place only new / unplaced students per `new_students_policy`; `mixed` = locked batches first, then build the rest.
8. **Integrity check** (`npm run check:integrity`): every rule it checks reads config (sizes, overlap, hours).

## Part 4: Settings pages (UI)

Use the existing design system (tokens, Button, Card, Table, Modal, Drawer, Badge, Toggle, EmptyState, PageHeader, LockedScreen). No hard-coded colours. Mobile layout for every card.

**Settings → Academy setup** (structure), one card each:
1. Academy basics
2. Levels — table with add / rename / re-order (drag) / hide, rating range, isolated, tournaments allowed
3. Batch types — table with add / rename / hide and every column of 1.3, plain helper text per column
4. Hours and slots — per weekday on/off and windows (add Morning / Afternoon / Evening / custom), with a small week preview
5. Coach rules — the **"A coach teaches one class at a time"** toggle, and when OFF the limits; link to per-coach overrides on the coach page
6. Tournaments — the three switches + their settings
7. Quota
8. Timetable style — Build / Follow my timetable / Mixed, with the master Excel upload for Follow
9. Holidays, validation, dashboard links (existing cards, kept)

**Settings → Engine rules** (behaviour): the cards of 1.10, grouped as in the table, each with default and reset.

**Respective pages follow the config**: Students, Batches, Coaches, Coach priority, Schedule (Day / Week / Month), Action Center, Capacity, Attendance, Tournaments, Student profile, Age segregation, Vacant batches, filters and badges all list the configured levels and batch types and hide tournament features when the master switch is OFF.

## Part 5: New academy setup wizard and templates

First login of a new academy (Super Admin) opens a 6-step wizard: basics → levels → batch types → hours → coach rules → tournaments & timetable style. Each step pre-filled from the chosen template; "Skip, use template" on every step. Templates (stored as JSON in the repo, applied through the same config functions):

| Template | Levels | Batch types | One class at a time | Timetable |
|---|---|---|---|---|
| Clevermate standard | 10 numbered | Individual 1, Squad 4, Group 7–8 | ON | Build |
| Offline club, one big group | 3 named | Group up to 15 | OFF, 3 classes / 20 students | Follow |
| Online rating batches | 7 rating bands | Group 5–12, Individual 1 | ON | Follow, 2 fixed days |
| Private coaching | 4 named | Individual 1, Pair 2, Pod 3–4 | ON | Build |
| Club with practice hall | 4 named | Group 6–10, Supervised play up to 30, Individual 1 | OFF, only Supervised play doubles | Mixed |
| Blank | 1 | 1 named by the user | ON | Build |

## Part 6: Many academies, separate data

- Every table touched here (and every existing business table) carries `academy_id`; RLS policies compare it with the signed-in user's academy (`app_private.current_academy_id()`); server routes filter by it; the scheduler receives it on every call and refuses a run without it.
- The invite link creates a new academy with its own Super Admin and runs the wizard.
- Security test: a user of academy A gets nothing (not even counts) from academy B through any route.

## Part 7: Migration of today's data

- Our current academy becomes `academy_id = default`, its settings saved as version 1 = Clevermate standard. Golden-output comparison must show no difference.
- Idempotent, dry-run first, reconciliation report (counts before / after) in `scripts/` as usual.

## Part 8: Order of work

1. Part 1 migrations + Part 2 config reader (no behaviour change; tests green).
2. Part 3.1–3.2 levels and batch types dynamic (tests + KPI gate green).
3. Part 3.3 coach capacity switch (new tests: ON = old behaviour; OFF = 3 parallel classes allowed, 4th refused; one-on-one never doubled).
4. Part 3.4–3.6 hours, tournaments, engine rules.
5. Part 3.7 timetable style.
6. Part 10.1 inventory (`docs/CONFIG_COVERAGE.md`), then Part 4 Settings pages.
7. Part 10.2 every other page, route and endpoint, row by row through the inventory.
8. Part 5 wizard + templates.
9. Part 6 multi-academy isolation.
10. Part 9 and Part 10.3 tests and docs.

## Part 9: Tests and docs

- **Scheduler**: each template builds a month on a temp DB without errors; property tests: class size never over the batch type's max; coach never over the configured parallel limits; a student never in two classes a day (or over `max_classes_per_student_per_day`); tournaments only on Sunday unless a manual tournament class; nothing scheduled outside the configured windows; locked classes never move.
- **Hard-code guard** (offline suite): fails if engine or page code adds a literal batch-type letter comparison, `range(1, 11)`, or a fixed weekday/time for tournaments or golden hour outside the defaults file.
- **Security**: Coach refused on every config route; Admin without PIN refused; academy A cannot read academy B.
- **Web**: `npm run lint`, `npm run test:offline`, `npm run test:security`, `npm run docs:security-matrix`.
- **Docs**: new `docs/features/14_dynamic_academy_config.md` (every setting, default, meaning), update `ARCHITECTURE_PLAN.md`, `NAVIGATION.md`, `DECISIONS.md`, `OPEN_QUESTIONS.md`, `DEPLOYMENT.md` (migration + deploy order: database → engine → web).

## Part 10: Every page, every route, every endpoint follows the configuration

The configuration is only useful if **every** feature obeys it. The other pages are not being redesigned: they keep their features and only stop assuming our academy's shape. Clevermate (our academy) must look and behave exactly as today on every page.

### 10.1 Build the inventory first
Before changing pages, write `docs/CONFIG_COVERAGE.md`: one row per page, API route file and scheduler router, with the settings it depends on and its status (`not checked` / `fixed` / `not affected`). Start from:

- **Web API routes** (`web/server/routes/`, 38 files): absences, academyConfig, accounts, actionCenter, ageSegregation, attendance, audit, coachAttendance, coachPriority, coachProfile, compensationRequests, contacts, dashboardLinks, engineEvents, enginePrefs, export, fees, forceDelete, handover, holidays, locks, nav, notes, overview, people, planning, records, schedule, security, sessions, settings, studentLifecycle, studentTrash, system, tournaments, vacantBatches, waitingLists (+ the Netlify functions `api.mts`, `resync-background.mts`).
- **Scheduler routers** (`scheduler/app/routers/`): attention, clevermate, engine, master, messages, month_plans, schedule, settings; plus `engine_v2/` (action_center, capacity, events, forecast, golden, handover, horizon, learning, proposal, reoptimise, reschedule, sandbox, shadow, smallest, switchover, vacancies, waiting, solver, rules).
- **Pages** (`web/src/pages/` and `web/src/features/`): Today, Students, Student profile, Batches, Coaches, Coach priority, Coach work, Coach attendance, Coach student, Attendance, Absences and holidays, Tournaments, Age segregation, Vacant batches, Break handover, Compensation, Approvals, Month end, Fees, Contacts, Messages, Achievements, Audit, Schedule (Day / Week / Month plans / Action Center / Waiting lists / Changes / Capacity), Settings (every card), Search, Exports (Excel / PDF / .ics / WhatsApp texts), the coach workspace pages and the PWA.

Find the rest with searches, not memory: `grep` for level numbers (`1..10`, `L10`, `range(1, 11)`, `levels.length === 10`), batch-type letters (`'I'`, `'S'`, `'G'`, `'L'`, `Individual`, `Squad`, `Group`), weekdays and times (`Sunday`, `sunday`, `weekday() == 6`, `19:00`, `10:00`, `17:00`, `21:00`), sizes (`8`, `4`, `7`, `12` next to size/quota/capacity words), and `one class` / overlap checks. Every hit is fixed or written down as "not affected" with the reason.

### 10.2 What "follows the configuration" means on each page and route
- **Lists, filters, dropdowns, badges, colours, legends and charts** show the configured levels and batch types (any number, their names and order), never a fixed list. Level / batch colours come from tokens assigned by `sort_order`, so level 11, 12, … get colours too.
- **Forms and validation** (add / edit student, coach, class, batch; imports) accept exactly the active levels, batch types, windows and sizes; the server refuses anything else with a plain message.
- **Times and days** everywhere (day planner ribbon, week view, coach day windows, availability presets, morning slots, WhatsApp texts) come from the configured working days and windows.
- **Coach rules** everywhere a class is created or moved (day planner drag-and-drop, edit drawer, Reschedule, Break handover, Compensation, Vacant batches, waiting lists, Action Center fixes, imports) use the same capacity check from Part 3.3.
- **Tournaments**: with the master switch OFF, tournament menus, cards, counters, quota deductions and exports disappear on every page and the routes return "Tournaments are turned off for this academy"; Sunday-only and grand-tournament switches act the same way on their parts.
- **Reports and exports** (Excel, PDF, .ics, WhatsApp, month-end, coach workload, statistics) group and label by the configured levels and batch types.
- **Coach-safe responses** stay coach-safe: no new field exposes fee or contact data.

### 10.3 Proof
- Each route file gets at least one test that runs with **two configurations**: Clevermate standard (output identical to today) and a different template (e.g. "Offline club": 3 levels, one batch type, parallel coaches, no tournaments). Same for the scheduler routers.
- A Playwright smoke run opens every page with both configurations and fails on errors, empty pages that should have data, or a label like "Level 10" / "Squad" that the other configuration does not have.
- `docs/CONFIG_COVERAGE.md` ends with every row `fixed` or `not affected`. No row is left `not checked`.

## Open questions (do not block; safest default chosen)

1. Parallel classes must be the same level? → default ON (`parallel_same_level_only`), configurable.
2. Coach pay for a parallel class? → counted as a normal class; owner to confirm.
3. Multi-academy (Part 6) before or after Parts 1–5? → after, but `academy_id` columns added in Part 1 so nothing needs re-work.

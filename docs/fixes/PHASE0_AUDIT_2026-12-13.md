# Phase 0 audit — MASTER_ENGINEERING_PROMPT.md (2026-12-13)

Read-only audit. No code, migration or commit was made. Evidence is `file:line` at the time of writing.
**V** = verified by reading the code; **S** = suspected (code behaviour read, trigger not reproduced).

---

## 1. Reschedule flow (Part A1)

**Root cause (V): no Reschedule path can attach one student to an existing class.** The Reschedule button moves a
*whole class*; "join an existing batch" does not exist as an operation.

| Hop | Evidence |
|---|---|
| Day Planner → Reschedule opens a dialog for a whole class: "a WHOLE class (every student in it) to another date, time or coach" | `web/src/features/schedule/RescheduleDialog.tsx:2-3`, `DayPlanner.tsx:265` |
| Preview/apply builds exactly one op `{op:'move_class', class_id, to_date, to_start, to_coach}`; no target-class field | `web/server/routes/engineEvents.ts:176,200` |
| `apply-many` → `_build_move`: same month = one `move` record (source class id, `after={date,time,coach,student_ids}`); other month = `delete` + `add` | `scheduler/app/routers/clevermate.py:400-457, 599` |

How the two reported symptoms arise:
- **"Creates a new individual class" (V):** pointing A's class at 11:00 with any coach other than Batch B's is a legal
  move to a free cell (`engine_v2/reschedule.py:132-147`), so a parallel 1-student class appears beside Batch B.
- **"Corrupts Batch B" (V):** pointing it at Batch B's own coach hits `COACH_NO_OVERLAP` → 409 + clash card
  (`engineEvents.ts:179-193`). `clash_options` "keep moving" (`reschedule.py:306-312`) adds a `move_class` on **Batch B**,
  handing Batch B to a substitute coach, while A still is not in Batch B. `tests/test_h6_action_center.py:297` asserts
  this behaviour, so the test codifies the bug.

Related gaps:
- The attach primitive exists (`add_student` by `class_id`, `clevermate.py:364-383`, used by `studentLifecycle.ts:195`)
  but Reschedule never uses it. The Day Planner *student drag* uses `remove_student` + `add_student` but validates both
  steps in parallel against the current month (`ChangeDialog.tsx:26`), so a same-day move always fails the
  non-overridable "one class per student per day" rule (`rule_engine.py:472,880-895`). On other days it saves the two
  steps as separate calls (`ChangeDialog.tsx:39`): if the add fails, the student is left with no class.
- **Not atomic (V):** `save_exception_record_db` commits each record on its own connection (`storage/database.py:1612-1649`);
  `apply-many` undoes earlier saves by hand on failure (`clevermate.py:617-625`); `/schedule/exception/apply` saves the
  companion and main record with no undo between them (`routers/schedule.py:1107-1110`).
- **Emptied source class (S):** after `remove_student` empties a 1-student class, nothing drops the class from the
  effective schedule (`effective_schedule_service.py:505-517` only drops classes vacated by students who left), so the
  coach can still show as booked.
- **Overlay matching (S, latent):** `_matches` (`effective_schedule_service.py:323-335`) matches by date+coach+shared
  student ignoring start time, and `effective_classes_map[new_key] = …` (`:432`, `:465`) overwrites any class already at
  that key. Only the save-time exact-key guard (`main.py:1744-1771`) prevents a move from replacing the destination class.
  No user-reachable trigger was found; this is not presented as the reported bug's cause, but the fix closes it.

**Fix shape:** a "Join this batch" target in Reschedule emitting one change set
`[remove_student(src) | delete_class(src) when A is its only student, add_student(B)]` through `apply-many` (which
already checks ops sequentially with earlier ops applied), plus a single-transaction batch save in storage; drop emptied
classes; make `_matches` prefer `class_id`/old key and refuse to overwrite an occupied key; rewrite the h6 test.

---

## 2. Class and student deletion (Part A2)

**Root cause (V): there are two separate stores.** Class deletes write an *exception record* (`action_type:'delete'`,
full class in `before`). "Action Center → More → Deleted & restored" lists a *different* table, `deleted_records`
(`database.py:2234`, unfiltered), written only by batch / student / coach deletes (`routers/master.py:269, 511, 1004`).
No class delete ever writes there, and the panel text "removed students, trainers and batches" (`MoreSections.tsx:111`)
says so.

| Entry point | API → storage | In Deleted & restored? | Undo? |
|---|---|---|---|
| ClassEditor "Delete this class" (Full Schedule, Day Planner, PersonSchedule, CoachWorkload) | `applyException` `delete` → exception record (`changes.ts:74-88`, `schedule.py:1030`) | No | Only via Action Center → More → Approved exceptions → Revert |
| `engine.deleteClass` → `DELETE /schedule/{id}/class/{cid}` | exception + permanent removal from stored run (`schedule.py:894, 950-955`); no audit row | No | Partial; **no UI caller** (dead) |
| Holiday / tournament / compensation removals | change-set `delete_class` → `apply-many` | No | `changeSets.undo` |
| Batches → Archive | `deleteBatch` → status ARCHIVED + `deleted_records` | **Yes** | Restore |
| Engine student / coach delete | `master.py:432 / 959` | Yes (writer exists) | Proxy refuses both (`web/server/routes/schedule.ts:67,71`) |
| Students page delete (single/bulk) | `students_force_delete` — permanent, snapshot in hidden `app_private.purge_snapshots` | No | **No** (owner design 2026-12-04) |
| Student left | soft (`LEFT`/past) | No | Reactivate (seat + classes not restored) |
| Manager-era class logs (AdminClasses, WeeklyReports, MonthDeleteModal) | soft `deleted_at` on `public.batches` | No (own Archive tab) | `restore_batches` (idempotent) |
| Today page, timetables | no delete path | — | — |

Quota behaviour on delete is already right (V): the effective schedule drops the class and recounts, so affected
students fall into the Action Center shortfall list on the next read (§4).

**Fix shape:** "Deleted Classes" = the active `delete` exception records (they already hold the full snapshot), shown in
the Action Center with its own section; route every class-delete UI through one endpoint; delete the dead
`deleteClass` path or make it the one endpoint, with audit.

---

## 3. Undo and restore (Parts A3, A5)

- **Revert of a deleted class (V)** only sets `status='reverted'` with no current-status guard
  (`database.py:1694`), so "already reverted" never fires (not idempotent). The class comes back from the *baseline*,
  not from the saved `before` snapshot, and no rule or conflict check runs (`schedule.py:1140-1164`), so a revert can
  double-book a coach or a student.
- **Undo hints point nowhere (V):** `DayPlanner.tsx:280` and `RescheduleDialog.tsx:75` say "Undo is in Recent
  changes", but `RecentChanges.tsx` has no Undo; `ClassMarkers.tsx:78` "Revert" never shows on a deleted class because
  the class is gone (`effective_schedule_service.py:348-354`).
- **Restore from deleted_records (V):** the `else` branch restores nothing, only flips the scope
  (`master.py:1161-1164`); Restore shows on already-restored rows and a second click overwrites the live student/batch
  with the stale snapshot (`master.py:1125-1131, 1153-1157`); no transaction; no `?month=`, so published months are never
  re-synced (`engineApi.ts:174`, `schedule.ts:96-107`); rows sort by a 12-hour time string (`database.py:2218`).
- **Student restore (V):** the engine student delete removes them from upcoming draft classes for good
  (`master.py:493-506`); restore only re-joins the batch.
- Possible bypass (S): Approved exceptions → Revert accepts exceptions created by holiday/tournament change sets,
  skipping the change-set bookkeeping and the "already attended" check.

**Fix shape:** one `restore_deleted_class(exception_id)` engine operation: lock the row, refuse if not active
(idempotent), rebuild from the `before` snapshot, run the rule book for conflicts (report per-student/slot conflicts,
never drop silently), and save in one transaction; front end sends `?month=` so the published month re-syncs.

---

## 4. Action Center, quota and completion % (Part A4)

**The engine side is dynamic (V):** attention items, quota shortfalls and scheduled counts are recomputed from the
live effective schedule on every read (`effective_schedule_service.py:593-678`, `action_center.py:370-396`,
`main.py:1549-1589`). The effective-schedule cache key includes `cache_token()` (data version + commit count), so it
follows every write (`effective_schedule_service.py:117-123`, `database.py:180-186`). Schedule completion % is computed
in the browser from the engine's counts (`timetables.ts:30-48`).

**Staleness comes from elsewhere (V):**
1. The SSE stream is blocked by the proxy (`schedule.ts:55`); the only signal is a 30 s poll of `live_version()`
   (`useLiveVersion.ts`), plus an immediate poll after the browser's own write (`lib/api.ts:65`).
2. Published months keep a **snapshot** in Supabase (`class_sessions`, `monthly_quotas`) that is re-published by the
   queue (`server/core/resync.ts:43-56`) about a minute later. Nothing bumps a live counter when that finishes (no
   trigger on those tables; `ResyncNotice.tsx:76-95` stops polling without telling screens). So Today (staff),
   CoachToday, MySchedulePage and the attendance quota view show old data until the next change or a remount.
3. `monthly_quotas` is seeded only on publish (`server/core/publish.ts:46-51`); never deletes rows for students who
   left; draft months are never seeded.
4. Today → Schedule card shows build-time `build_summary` (`schedule.ts:219`), never updated by mutations.
5. Restore sends no month → no re-sync (see §3).
6. Deleted & restored and Approved exceptions lists refresh only on mount (`MoreSections.tsx:96-97,141-142`).
7. The v2 Action Center caches its joint-solve on the in-process `_version_counter`, which only `emit_change` bumps;
   break / resume / leave / reactivate / review / deleted-records endpoints in `master.py:537-750,1076-1167` write data
   without it (V code, S effect).

**Interpretation for "recompute inside the same transaction":** CLAUDE.md forbids re-publishing a published month
inside a request (`queueResync()`). So the *engine* values are recomputed on read (already true); the Supabase snapshots
catch up through the queue, and the fix is to make every screen reload when the re-sync finishes (bump
`schedule_version` from the publish function, or a `resync` counter). A new live counter must also update the pinned
key list in `web/scripts/db/roles.test.ts`. To be recorded in `docs/DECISIONS.md`.

---

## 5. Coach ranking — every place that orders coaches (Part B, "annexed with the engine")

The engine has **no single ranking function**. Qualification has one rule (`rule_engine.is_coach_qualified`,
membership of `config.coach_priority`), but ordering is re-implemented in at least 15 places with different
sentinels, caps and multi-level rules. These are the exact patterns the spec forbids:

| # | Where | How it orders | Spec violation |
|---|---|---|---|
| 1 | `engine/coach_selector.py:70-78` `NewPlacementCoachRules.priority_rank` | index, **999** if missing | sentinel |
| 2 | `engine/dynamic_scheduler.py:186-188, 298, 435-438` v1 placer `_coach_rank` / `_best` / `place_student` | (preferred, rank, name) inside a larger key; then `below monthly min`, **name** | own sort, name tie-break before last_assigned |
| 3 | `engine/suggestion_engine.py:399-415` `_PlanContext.coach_rank` / `eligible_coaches` | preferred first, then list; **99** if missing | sentinel 99 vs 999 |
| 4 | `engine/option_builder.py:130, 534, 648-655, 766` | iterates `eligible_coaches`, scans other levels' lists | parallel logic |
| 5 | `engine/plan_cache.py:53-56` | reads lists of adjacent levels | reads positions |
| 6 | `engine/objective.py:224` | `min(rank, 12) * weight` | **cap 12** |
| 7 | `engine_v2/solver/model.py:568` | `min(10, rank)` × cost | **cap 10** |
| 8 | `engine_v2/solver/place.py:519, 533` | rank inside a placement key | own sort |
| 9 | `engine_v2/events.py:623-626` `substitutes` | (−students known, **min** rank over levels, name) | min not highest-level |
| 10 | `engine_v2/reschedule.py:143`, `_order` | min rank over levels, **999** | sentinel, min |
| 11 | `config.py:361-402` `tournament_coach_order` | **sum** of ranks across levels; `lowest` list last | summed ranks, special list |
| 12 | `engine/tournaments.py:117-121` | concatenated level lists | own sort |
| 13 | `engine/scheduler.py:249-262` `_split_oversized_tournaments` | via #11 | — |
| 14 | `engine/effective_schedule_service.py:797-853` replacement coach | ad-hoc points (40/30/20/45…), **99**, cap ≤10 | invented weights |
| 15 | `engine/compensation.py:56` `_rank`, `engine/compensation_request.py:196` | own keys incl. `coach_rank` | own sort |
| 16 | `clevermate_config.py:126` | `int(rank or 999)` when building lists | sentinel |

Not selection (allowed by T22): read-only display of a level's list in `web/src/features/settings/EngineSettings.tsx:174`
and the level badges in `features/coaches/CoachRules.tsx:92`.

**Hard filters already exist in the engine v2 rule book** (`engine_v2/rules/families.py:436-487`): COACH_ACTIVE,
COACH_QUALIFIED, COACH_NO_OVERLAP (interval overlap), COACH_ON_LEAVE, COACH_WORKING_HOURS, COACH_DAILY_CAP,
COACH_IN_A_ROW, COACH_WEEKLY_CAP (hard) and COACH_MONTHLY_NUMBER (soft). **Plan:** `rank_coaches` uses these rule
functions as H1–H7 (plus leave / in-a-row / weekly cap, which must stay), so ranking and validation can never disagree.
All 16 sites call it; solver cost = 0-based index × step, no cap.

**Monthly max is inconsistent today (V):** soft in the rule book, validator and suggestions, but **hard** in
`time_utils.check_coach_new_placement:531` (v1 placer, tournaments) and in coach availability records. The spec makes it
soft everywhere. Also `scheduler.coaches` turns an unset max into **100** (`coalesce(cs.monthly_max, 100)`,
`20261218000000_coach_fairness.sql`), so "no target" cannot be told from "target 100".

### Data model: spec vs what exists

| Spec | Exists today | Gap |
|---|---|---|
| `LevelPriority{level, entries}` | `public.coach_level_priority(level, profile_id, rank)`, audited `coach_priority_set` | add `tier_override`; enforce contiguous ranks |
| `Level{name, number}` from Settings | `public.curriculum_levels` (1–10), Settings toggles `active` | levels are capped 1–10 (see decision 4) |
| `Coach.id` canonical, `aliases` | `coach_scheduling.engine_key` (unique upper), `aliases text[]`; engine `resolve_coach_canonical_name` (has real-name substring hacks `rule_engine.py:77,209-212`) | one `canonical_coach_id`; remove hacks |
| `status ACTIVE/INACTIVE/DEPARTED` | `coach_profiles.coach_status` + `profiles.account_status` | no DEPARTED |
| `role TEACHER/COORDINATOR` | `academy_settings.coordinator_profile_id` + `tournament_role='tournament_only'` | derive role; no column |
| `default_tier`, `tournaments`, `tournament_tier` | one field `tournament_role ∈ {regular_and_tournament, tournament_only, last_resort, excluded}` + Settings lists `tournament_lowest_profile_ids`, `tournament_excluded_profile_ids` | split into tier + tournaments; `last_resort` today affects tournaments only |
| `monthly_target_min/max` | `monthly_min/max` | soft everywhere; stop coalescing to 100 |
| `weekly_hours{weekday:[{start,end,daily_max}]}` | `general_availability` windows + `daily_caps[7]` per weekday | daily max per weekday, not per window (equivalent; keep) |
| `last_assigned` | **does not exist** | new column, set by the engine when it assigns a NEW class |
| Priority table on Coaches page | It is in **Settings → Engine rules** (`EngineSettings.tsx:157`), PUT locked by the Settings PIN (`people.ts:172-176`, `page:'settings'`) and hard-codes `level 1–10` (`people.ts:179`) | move; lock decision 6 |
| Scheduler-side matrix edit endpoints | `routers/master.py:851-936` mutate `cfg.coach_priority` in memory only; in the Clevermate profile the config is rebuilt from the DB on each request, so these edits are overwritten | retire them (second source of truth) |

---

## 6. UI touchpoints (Part C)

- **Time windows (C1):** one shared component already: `web/src/components/people/AvailabilityEditor.tsx:14`, with
  from/to `<Select>`s at `:95/:105`, values `HH:MM` (`web/shared/academyConfig.ts:93-106`). Used by Student form
  (`features/students/StudentForm.tsx:252`), PreferredTimes, Coach rules drawer (`features/coaches/CoachRules.tsx:202-211`)
  and the coach's own profile (`pages/coach/ProfilePage.tsx:62`). One change there covers every form. The +1 h value must
  be clamped to the academy's closing time (the option list ends there).
- **Fees (C2):** `web/src/pages/FeesPage.tsx:168-208` grid (students × Jan–Dec), no totals row. `fees_summary`
  (`migrations/20261120000000_fees.sql:274`) already returns `collected` per month and per year. Rule 7 (money math in
  the DB): footer reads these, no browser sums.
- **Scheduling Rules box (C3):** the only render is `<CoachRules/>` placed *after* `<AdminDashboard>` in `CoachesRoute`
  (`web/src/pages/managerPages.tsx:86-88`), so it shows under every tab of `/coaches`: Overview, Coaches
  (Current/Past/All), Admins, Classes, Archive. "Admin / Classes / Archive pages" are tabs of that same route
  (`components/admin/AdminDashboard.tsx:449-457`). Fix: render it only in the Overview tab.
- **Account types card (C3):** `roleLegend` `AdminDashboard.tsx:375-385` (text from `web/shared/roles.ts:9,19-25`),
  rendered at `:548` (Coaches tab) and `:566` (Admins tab).
- **Coach Workload (C4):** `SCHEDULE_TAB_LIST` `web/src/lib/navigation.ts:19-23`, `ROUTES` `:32-52`,
  `pages/SchedulePage.tsx:22,72`, only inbound link `features/today/StaffToday.tsx:320`; component
  `features/schedule/CoachWorkload.tsx:40`. Coaches sub-views are local state in `AdminDashboard` (not URLs) — the new
  "Coach Work" tab needs a URL (`/coaches/work`) so the old link can redirect.
- **Coach Profile (C5):** none exists. Student pattern to copy: `StudentPanelProvider`
  (`features/students/StudentPanel.tsx:22`, mounted `app/AppShell.tsx:188`) with `StudentName`/`StudentNames`.
  Coach names are plain text via `displayCoachName` (~133 uses). Attendance: `coach_attendance_records` (one row per
  class), API `web/server/routes/coachAttendance.ts:102-162` (`auth:'staff'`), client `features/coachAttendance/api.ts:32`,
  panels `KpiCards`/`PerformancePanel`. Security rule 5: the coach profile must not expose coach contact data; what a
  *coach* may see of another coach's profile is a decision (default: staff only, coaches see only their own).
- **Settings levels (B1):** `public.curriculum_levels` → `academy_config_json` → `engine_config_json()` →
  `scheduler.clevermate_config` → `build_clevermate_config` (`clevermate_config.py:60-63`). Single source already;
  Settings edits `active`/isolated/tournament day (`features/settings/AcademyConfigSettings.tsx:146-175`). Hard-coded
  1–10 copies: `web/src/types.ts:218`, `TournamentsPanel.tsx:194`, `StudentInsights.tsx:27`, `people.ts:179`, DB checks
  in ~5 migrations.

---

## 7. Conflicts and decisions needed (owner)

1. **Student delete (A5) vs the 2026-12-04 Force delete.** Today the Students-page delete *is* the permanent Force
   delete (rule 6 exception). Proposal: the Students-page Delete becomes a reversible soft delete (student hidden, class
   links and exception records kept, restorable with Undo / Deleted items); Force delete stays a separate Super Admin +
   PIN action that cannot be undone.
2. **KPI gate.** `bench/kpi_gate.py` requires v1 output to match exactly. The single `rank_coaches` (8-key sort,
   last_assigned tie-break, highest-level ranking, uncapped solver cost) and making monthly max soft everywhere **will**
   change v1 and v2 schedules. Needs approval to re-baseline with `kpi_gate --update --reason "…"` after review of the
   before/after numbers (MUST_BE_ZERO metrics stay zero).
3. **Tier model migration.** Split `tournament_role` into `default_tier` (PRIMARY/NORMAL/LAST_RESORT) and `tournaments`
   (ALLOWED/ONLY/EXCLUDED); today's `last_resort` affects tournaments only — map it to `tournament_tier = LAST_RESORT`
   (no change to regular classes) unless you want it to apply to regular classes too. Settings lists
   `tournament_lowest/excluded_profile_ids` fold into the same fields.
4. **"Add L11".** Levels are fixed at 1–10 by DB checks and constants. Proposal: "dynamic" = Settings activates /
   deactivates levels 1–10 (fully data-driven inside that range); raising the cap is a separate change.
5. **DEPARTED.** Proposal: a new coach status `departed` (distinct from inactive): strips the coach from all priority
   lists, flags future classes, keeps history.
6. **Priority table page lock.** Moving it from Settings to Coaches: keep it behind the Settings PIN (today), or plain
   staff access (Admin + Super Admin) with audit?
7. **Atomicity scope.** Engine storage gets a real single-transaction batch save for change sets; Supabase snapshots
   (`class_sessions`, `monthly_quotas`) keep catching up through the queue (CLAUDE.md forbids re-publishing inside a
   request) and screens reload when it finishes.

---

## 8. Proposed order of work

1. **Part A** (data integrity): join-batch reschedule; atomic change-set save; Deleted Classes from delete exceptions;
   guarded idempotent restore with conflict check; staleness fixes (reload after re-sync, month on restore, lists
   live); student soft delete (after decision 1). Tests: the 5 Part A scenarios.
2. **Part B** (after decision 2): `rank_coaches` + `ScheduleContext` in the engine using the rule book, then route all
   16 sites through it; DB migration for tiers / tournaments / departed / last_assigned / tier_override; Coach Priority
   Table on the Coaches page with audited operations. Tests T1–T22 (T22 as a grep test in pytest).
3. **Part C**: +1 h in `AvailabilityEditor`; Fees footer from `fees_summary`; rules box only on Overview + compact
   account-types strip; Coach Work tab with redirect; global Coach Profile drawer with attendance.

Each part: migration (not applied without your approval), server + engine + UI, audit rows, security test (Coach and
Admin-without-PIN refused), `npm run lint`, scheduler tests, docs.

**Baseline (before any change, 2026-12-13):** scheduler suite on SQLite — `556 passed, 1 skipped` (9 min), pytest exit 0.

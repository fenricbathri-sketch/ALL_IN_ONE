# Plan — MASTER_ENGINEERING_PROMPT.md (Parts A, B, C), 2026-12-13

**Primary goal:** an Admin can reschedule, delete, undo and restore classes and students and every screen shows the
right classes, quotas and completion at once; new students get the right coach from one priority list that the Admin
manages on the Coaches page, while every existing class keeps its coach; and the Coaches, Students and Fees pages get
the small UI upgrades asked for.

Inputs: `MASTER_ENGINEERING_PROMPT.md`, `docs/fixes/PHASE0_AUDIT_2026-12-13.md` (root causes, file:line), owner decisions
in `docs/DECISIONS.md` (2026-12-13, two entries). Ground rules: no migration applied and no commit without the owner;
`legacy/` read-only; every write audited in the same transaction; coaches never get contacts/fees.

**Owner rule for Part B:** a priority edit only changes NEW placements (new student / new class / make-up / takeover).
Existing routines keep their coach: month builds keep replaying / projecting current patterns, continuity (K1) keeps a
student's current coach, and nothing re-optimises existing classes because of a priority edit.

---

## Phase 0 — Documentation discovery (done)

> **How this serves the primary goal:** every later phase changes a code path the audit traced to a root cause, so
> fixes land where the bugs are and nothing is invented.

Output: `docs/fixes/PHASE0_AUDIT_2026-12-13.md`. Baseline: scheduler suite `556 passed, 1 skipped`.

**Allowed APIs (exist today, read in code):**
- Engine change sets: `POST /api/exceptions/apply-many` (`scheduler/app/routers/clevermate.py:582`), ops built by
  `_build` / `_build_move` (`:342`, `:400`), sequential check `_student_free` + `check_exception_against_rules`
  (`main.py:1704`), `revert-many` (`:643`). Ops in use: `move_class`, `delete_class`, `add_class`, `add_student`,
  `remove_student` (`:342-398`).
- Storage: `save_exception_record_db`, `revert_exception_record_db` (`storage/database.py:1612`, `:1688`),
  `get_connection`, `note_local_write`, `cache_token` (`:180-186`), `log_audit_event_db`.
- Live month: `effective_schedule_service.get_effective_schedule`, `ScheduleEventBus.emit_change`.
- Rule book (engine v2): `engine_v2/rules/__init__.py` `check(ctx, placement, only=…)`, `context_for_month`,
  `placement_for_class`; coach rules in `engine_v2/rules/families.py:436-487`.
- Web: route registry `web/server/routes/*.ts` (`auth`, `page`), `rpc()`, `queueResync()` (`web/server/core/resync.ts`),
  `useLiveVersion` (`web/src/lib/useLiveVersion.ts`), `engineApi.ts`, `changeSets.ts`, `StudentPanel.tsx` pattern,
  `AvailabilityEditor.tsx`, `fees_summary` SQL.
- Tests: `scheduler/tests/conftest.py` fixtures; web PGlite `createTestDb()` (`web/scripts/db/*.test.ts`);
  `npm run test:offline`, `npm run test:security`, `python -m bench.kpi_gate`.

**Anti-patterns:** no new parallel sort of coaches anywhere; no re-publish inside a request (use `queueResync`); no
browser money math; no editing an applied migration (new file instead); no `monkeypatch.undo()` in helpers; recreate
`live_version()` / `purge_tables()` only by copying their latest body in full.

---

## Phase 1 — One transaction for engine change sets

> **How this serves the primary goal:** reschedule, delete and restore all write several records; if they are not
> saved together a failure leaves a student classless or a batch half-moved.

- Add `save_exception_records_db(recs, audit=None)` in `storage/database.py`: one connection, all `INSERT OR REPLACE`
  rows + the audit row, one `commit`, `rollback` on any error, then `note_local_write()`. Copy the body of
  `save_exception_record_db` (`:1612-1649`); copy the audit insert from `log_audit_event_db`.
- `apply_many_api` (`clevermate.py:625-640`) uses it instead of the save loop + manual compensation.
- `revert_exception_record_db`: `WHERE id = ? AND status = 'active'` (idempotent); `revert-many` reports already-reverted ids.
- Verify: new tests — a failing second insert keeps nothing; reverting twice returns `already_reverted`. Suite green.

## Phase 2 — Reschedule into an existing batch (A1)

> **How this serves the primary goal:** moving a student into a batch must attach them to that exact batch, never
> recreate or hijack it.

- Engine: new op `move_student {student_id, from_class_id, to_class_id, month}` in `_build` that expands to
  `remove_student(src)` (or `delete_class(src)` when the student is its only member) + `add_student(dst)`, checked
  sequentially (copy the `add_student` / `remove_student` branches `clevermate.py:364-398`). Duplicate enrolment refused.
  Destination class id, type, coach, date, time and roster untouched apart from the appended student.
- `engine_v2/reschedule.py`: cells that hold a class with a free seat (same batch type, compatible level) are offered as
  **Join** instead of a clash; `/api/v2/reschedule/check` returns them.
- Web: `engineEvents.ts` accepts `target_class_id` and emits `move_student`; `RescheduleDialog.tsx` gets a per-student
  mode ("Move one student → join this batch"); `ChangeDialog.tsx` student drag sends one change set via apply-many (no
  parallel validate, no two separate saves).
- `effective_schedule_service._matches`: prefer `class_id` / old key; never overwrite an occupied key on `move`/`add`
  (raise instead). Drop a class whose roster became empty through `remove_student`.
- Tests: Part A tests 1 and 2 (engine level + `web/scripts` route test); rewrite `test_h6_action_center.py:297`.

## Phase 3 — Deleted Classes and restore (A2, A3, A5 for classes)

> **How this serves the primary goal:** every deleted class shows up in one place and comes back whole, once,
> without double-booking anyone.

- Engine: `GET /api/deleted-classes?month=` = active `delete` exception records with their `before` snapshot (students,
  coach, date, start/end, batch id/type/level, deleted at/by). `POST /api/deleted-classes/{id}/restore`: lock the row,
  refuse unless active (idempotent), rebuild the class from `before`, run the rule book for the snapshot's slot and
  each student; conflicts are returned per student/slot (restore the rest only if the Admin confirms; never drop
  silently); save revert + audit in one transaction (Phase 1).
- All class-delete UIs go through the change-set path; remove the dead `engine.deleteClass` / `DELETE
  /schedule/{id}/class/{cid}` route (or make it call the same code) — audited either way.
- Action Center → **Deleted classes** section (own tab in More, live via `useLiveVersion`), Restore button only on
  restorable rows; an **Undo** toast after every class delete calls the same restore. Fix the "Undo is in Recent
  changes" hints.
- `deleted_records` restore: refuse a second restore; restore sends `?month=`; sort by timestamp.
- Tests: Part A tests 3 and 4.

## Phase 4 — Student soft delete and restore (A5 for students)

> **How this serves the primary goal:** deleting a student by mistake can be undone with their classes intact.

- Migration (new file, not applied): `students.deleted_at`, `deleted_by`; `student_soft_delete(actor, ids)` /
  `student_restore(actor, ids)` SECURITY DEFINER, audited, staff only; the engine view treats soft-deleted like archived
  (hidden, exception records kept). Force delete unchanged (permanent, PIN).
- Students page: Delete = soft delete with Undo toast; a "Deleted students" filter with Restore; Force delete stays a
  separate action.
- Engine: restore re-joins classes from kept baselines/exceptions (nothing was removed); resync queued for touched months.
- Tests: Part A test 5 (PGlite + engine); security test: Coach refused.

## Phase 5 — Every screen in sync (A4)

> **How this serves the primary goal:** after any change, quotas, completion % and schedules match on every page
> without a hard refresh.

- `publish_class_sessions` / `seed_monthly_quotas` bump `schedule_version` when they change rows (new migration copying
  the latest bodies) so Today, CoachToday, MySchedule and the quota view reload after the queued re-sync.
- `ResyncNotice`/`useResync` triggers a reload when its month finishes.
- `MoreSections` lists use `useLiveVersion`; Action Center tab counts reload on version change; Today schedule card
  recomputes from the live month instead of `build_summary`.
- Engine endpoints that write without `emit_change` (`master.py:537-750,1076-1167`) call it for the affected month.
- `seed_monthly_quotas` removes rows of students no longer in the month (non-manual only).
- Tests: Part A tests 1–5 assert the engine numbers; a PGlite test asserts the version bump; update the pinned list in
  `roles.test.ts` if a counter is added.

## Phase 6 — `rank_coaches`, the one ranking function (B2 core)

> **How this serves the primary goal:** one function decides which coach a new student gets, so every screen and the
> engine agree.

- New `scheduler/app/engine/coach_ranking.py`: `RankRequest`, `RankResult`, `ScheduleContext` (built once per run:
  `(coach,date)→sorted intervals`, month loads, level numbers, priority positions, tiers, last_assigned; `place()` /
  `unplace()` update in place), `canonical_coach_id()`, `rank_coaches()` — pure, no DB.
- Hard filters H1–H7 reuse the rule-book functions (`families.py` `_coach_active`, `_coordinator`, `_qualified`,
  `_working_hours`, `_daily_cap`, `_overlap`) plus the existing ON_LEAVE / IN_A_ROW / WEEKLY_CAP (kept; recorded with
  their own rule ids). Monthly min/max never filter.
- Sort key K1–K8 exactly as the spec; mixed levels use the highest level number; `reason` and `why_none` texts.
- Tests `scheduler/tests/test_rank_coaches.py`: T1–T14, T20, T21 on synthetic data (no real names).

## Phase 7 — Wire every caller to `rank_coaches` (B2 integration)

> **How this serves the primary goal:** placement, suggestions, make-ups, takeovers, tournaments and the solver all
> offer coaches in the same order, and existing classes are not moved.

- Replace the 16 sites in audit §5 (v1 placer, coach_selector, suggestion_engine, option_builder, plan_cache, objective,
  solver model/place, events.substitutes, reschedule cells, tournament_coach_order, tournaments, oversized split,
  replacement scoring, compensation, compensation_request, clevermate_config sentinel). Solver cost =
  `index × step`, no cap. Tournaments: coordinators first, then best rank across levels, LAST_RESORT last.
- Existing classes: recurring/protected projection keeps its coach (no call to ranking); ranking only runs for new
  placements. A test proves a priority swap leaves an existing month's routines identical.
- `time_utils.check_coach_new_placement`: monthly max becomes soft (spec + decision 2).
- T15 (same order everywhere) and T22 (grep test: only `coach_ranking.py` reads priority positions to sort).
- KPI gate: run before/after, write the numbers to the plan; **stop and show the owner** before `--update`.

## Phase 8 — Coach data model and Coach Priority Table (B1, B2 §5)

> **How this serves the primary goal:** the Admin manages qualification, order and tiers in one table on the Coaches
> page, and new coaches slot in at the end without disturbing anyone.

- Migration (new file, not applied): `coach_scheduling.default_tier`, `tournaments`, `tournament_tier`, `last_assigned_at`;
  `coach_level_priority.tier_override`; coach status `departed`; backfill from `tournament_role` (+ Settings lists)
  per decision 3; `scheduler.coaches` passes the new fields and stops coalescing an unset max to 100; contiguous ranks.
- SQL functions (audited, staff + Settings PIN at the route): `coach_priority_move`, `_add` (rejects coordinators,
  departed, duplicates), `_remove` (returns future classes flagged COACH_NOT_QUALIFIED with `rank_coaches` suggestions,
  touches no class), `coach_tier_set`, `coach_tier_override_set`, `coach_depart`, `coach_alias_add`. New `ACTIVE`
  teacher with levels → appended last, NORMAL (T18).
- Engine reads them in `build_clevermate_config`; retire the scheduler's in-memory matrix endpoints
  (`routers/master.py:851-936`).
- Web: Coaches page tab **Priority** (table per level: move up/down/to position, add, remove with flagged-classes
  review, tier, override); Add/Edit Coach gets an **Eligible levels** multi-select from active `curriculum_levels`;
  remove hard-coded 1–10 lists (`people.ts:179`, `types.ts:218`, `TournamentsPanel.tsx:194`, `StudentInsights.tsx:27`).
- Tests: T16–T19 (PGlite), security: Coach and Admin-without-PIN refused.

## Phase 9 — UI upgrades (Part C)

> **How this serves the primary goal:** the everyday forms and pages the owner named work the way they asked.

- C1: `AvailabilityEditor` — choosing From sets To = From + 60 min (clamped to the day's last option), To stays
  editable; covers Student and Coach forms. Unit test of the helper.
- C2: Fees footer — Monthly total (selected month) and Yearly total from `fees_summary` (DB math), reloads on fee change
  and month/year switch.
- C3: `<CoachRules/>` rendered only in the Overview tab; one compact `AccountTypesStrip` (collapsible pills) replacing
  `roleLegend` in both tabs.
- C4: Coach Work tab on Coaches (`/coaches/work`), removed from Schedule tabs; `/schedule/workload` redirects; update
  `navigation.ts`, `StaffToday.tsx` link, `docs/NAVIGATION.md`.
- C5: `CoachPanelProvider` + `CoachName` (copy `StudentPanel.tsx`): overview + priority metadata (from `rank`
  data), classes/batches/students (clickable `StudentName`), attendance KPIs/history (`coachAtt.month`). Staff only;
  no contact data. Replace plain coach names on Full Schedule, Today, Coaches list, Coach Work, Action Center.

## Phase 10 — Verification

> **How this serves the primary goal:** proves every scenario in the prompt works and nothing that worked broke.

- Scheduler suite (SQLite; Postgres mode if time allows), `npm run lint`, `npm run test:offline`, `npm run test:security`,
  `npm run build`, KPI gate (after owner OK), `npm run docs:security-matrix`.
- Part A tests 1–5, T1–T22, Part C 1–6 — results table in this file.
- Playwright pass on the dev server (port 3000) for C1–C6 and the Reschedule/Delete/Restore flows, using demo data only.
- Docs: `docs/features/11_master_engineering.md`, DECISIONS, NAVIGATION, SECURITY_MATRIX; report of files changed.

## Results (filled in as phases finish)

| Phase | Status | Evidence |
|---|---|---|
| 0 | done | audit doc; baseline 556 passed, 1 skipped |
| 1 | done | `save_exception_records_db` (records + audit, one transaction), idempotent reverts; `tests/test_master_part_a.py` |
| 2 | done | `move_student` op, `join_options` + `/api/v2/reschedule/join`, web join-options/join-preview, RescheduleDialog join mode, MoveStudentDialog; Part A tests 1, 2 |
| 3 | done | `engine/deleted_classes.py` list + restore (409 already restored, per-student conflicts, Restore without); Action Center → Deleted classes; Undo toast after a class delete; deleted-records restore runs once, never invents a coach, sorted by real time; Part A tests 3, 4; full scheduler suite 562 passed, 1 skipped; offline web 340/0; tsc clean |
| 4 | done (migration applied 2026-12-13) | `20261231090000_student_soft_delete.sql`; `/api/student-trash` (Super Admin); Students page Delete + Undo + Deleted tab; `scripts/db/studentSoftDelete.test.ts` 3/3, `server/lib/studentTrashRoutes.test.ts` 6/6, security-offline check; engine Part A test 5 round trip; lint clean; offline 181 unit + 343 db pass |
| 5 | done (migration applied 2026-12-13) | `20261231100000_sessions_live_counter.sql` (sessions counter; roles.test pinned keys + publish/quota bump asserts, 19/19); screens follow `sessions`; ResyncNotice refreshes on finish; ScheduleCard live; Exceptions list live; batch seat change emits change; break/leave/reactivate already emitted (audit §4.7 partly wrong) |
| 6 | done (additive: no caller changed yet) | `scheduler/app/engine/coach_ranking.py` (`CoachSpec`, `RankingContext` with place/unplace + logical last-assigned clock, `rank_coaches`, `rank_coaches_multi`, `specs_from_config` / `context_from_engine` adapter using the rule book's `coach_day_limits` and `closure_for`); `tests/test_rank_coaches.py` 25/25 (T1–T14, T20, T21 + edge cases); Phase 4 gap closed (deleted student: `student_action_context` refuses, status guard trigger; db test 4/4) |
| 7 | done — KPI re-baselined with the owner's OK 2026-12-13 | Every coach-ordering site goes through `coach_ranking.py` (readers `priority_position` / `class_position` / `cost_steps` / `priority_order` / `coaches_for_levels`, `tournament_order` = `rank_coaches` kind TOURNAMENT; vacant-class replacement = `rank_coaches` VACANT_TAKEOVER); no 99/999 sentinels, no caps (objective 12, solver 10 removed); old `CoachSelector` free-text "substitute" tier removed; rule book H3 = `is_listed`; monthly maximum soft (K5, after continuity / tier / place); `tests/test_rank_wiring.py` (T15 ×2 incl. VACANT_TAKEOVER via `context_from_engine` and the Move-class grid order, T22, owner rule: priority swap keeps every existing class, removing a coach keeps the classes and the Action Center flags them COACH_NOT_QUALIFIED, matrix edits refused); full scheduler suite 595 passed, 2 failed = the KPI gate (numbers below) |
| 8 | done (migration applied 2026-12-13) | `20261231110000_coach_priority_table.sql` (default_tier, tier_override, `coach_level_priority_effective`, `coach_priority_op` move/add/remove/tier — row-locked, contiguous, audited, remove touches no class and returns flagged COACH_NOT_QUALIFIED items; `coach_default_tier_set`; `scheduler.coaches` reads the effective order); routes GET `/api/coach-priority`, POST `/api/coach-priority/:level/op`, PATCH `/api/coaches/:id/tier` (staff + Settings PIN); Coaches → Coach priority page; Add/Edit Coach **Eligible levels** from Settings (appends last, NORMAL); Settings → Engine rules points to the new page; hard-coded 1–10 lists replaced (Students filter, student charts, tournament levels, priority PUT); engine matrix edit endpoints refuse in Clevermate (410); db tests `coachPriority.test.ts` 6/6 (T16–T19 + Coach refused + tiers); security-offline check (4 routes staff + Settings); routes live in `server/routes/coachPriority.ts` and work BEFORE the migration (move / add / remove through the audited `coach_priority_set`; tiers answer 503 not_ready), route unit test 11/11. Coach departure built (`coach_depart` + route + "Coach left" on the page + db test); flagged classes carry suggested listed coaches (`rank_coaches_multi`). Kept as they are, with reasons in DECISIONS: aliases (existing Coach rules editor, T11), derived `last_assigned` (T13), the 100 default for a missing monthly number |
| 9 | done | C1 `endAfterStart` (From → To + 1 h, clamped) in `AvailabilityEditor` + unit test; C2 Fees totals row per month + Monthly / Yearly totals from `fees_summary` (no browser sums); C3 Scheduling Rules only on Coaches → Overview, compact account-types card; C4 Coach work at `/coaches/work`, `/schedule/workload` redirects with its query; C5 `CoachPanel` (staff only, no contact data): status / role / tier, levels with place and tier, weekly hours and daily caps, classes this month against the target, classes by weekly slot with batch, type, level, dates and clickable students (`GET /api/coaches/:id/classes`, unit test), attendance KPIs and history; clickable on Coaches list, Coach work, Day Planner, Today, Full schedule, person schedules, Action Center, Batches |

### Phase 7 — KPI gate before / after (re-baselined with the owner's OK, 2026-12-13)

`python -m bench.kpi_gate` numbers. Column **ranking only** = Phase 7 with the monthly maximum still hard (monkeypatched
in a scratch run); **ranking + soft max** = Phase 7 as written (owner decision 2). The ranking alone changes nothing.

| Scenario / number | baseline | ranking only | ranking + soft max |
|---|---:|---:|---:|
| v1 classes placed (of 1200) | 919 | 919 | 958 |
| v1 students with every class | 63 | 63 | 63 |
| v1 students with no class | 8 | 8 | 6 |
| v1 one-student Group/Squad classes | 268 | 268 | 274 |
| v1 classes under their minimum | 473 | 473 | 476 |
| v2 classes placed | 967 | 967 | 975 |
| v2 students with every class | 69 | 69 | **56** |
| v2 students with no class | 11 | 11 | 2 |
| v2 one-student Group/Squad classes | 156 | 156 | 129 |
| v2 classes under their minimum | 348 | 348 | 316 |
| v2 with coach limits (all numbers) | = | = | = |
| hard-rule findings / coach over in-a-row / over week max | 0 | 0 | 0 |

Gate verdict with the soft maximum: v1 fails on +6 one-student classes and +3 under-minimum classes, v2 fails on
students with every class (69 → 56); everything else improves. Owner choice: accept (`kpi_gate --update --reason
"Phase 7: one coach ranking + soft monthly maximum (owner 2026-12-13)"`) or keep the maximum hard (revert the two
`check_*` lines; the ranking stays and the gate passes unchanged).

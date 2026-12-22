# Customizable levels: remove a level and have it gone everywhere (plan, 2026-12-22)

Owner request 2026-12-22: an academy must be able to keep only the levels it uses (for example 3 or 4 of the 10), add more later,
and the change must show on every screen. Nothing is built yet: this plan waits for the owner's answers to the questions at the end.

## What exists today

- Settings → Academy configuration → Levels (`web/src/features/settings/academySetup/LevelsCard.tsx`) can add, reorder, and
  switch a level between *In use* and *Hidden*. Saving blocks hiding a level that still has current students
  (`academy_config_impact`, migration `20261231233000`).
- The engine already ignores hidden levels, and a hidden level keeps its place in the order, so hiding Level 2 never puts
  Levels 1 and 3 next to each other (`scheduler/app/clevermate_config.py:100-105`).
- The student form, class editor, batches, coach eligible levels, coach priority matrix and tournament level buttons already
  show only levels in use.

## The problem

A hidden level still appears on many screens. Five sources cause this:

| # | Source | Screens that still show hidden levels |
|---|---|---|
| R1 | `fetchLevelNames()` in `web/src/lib/curriculum.ts:128` (no `active`) | Students page level filter and sort label; "Students by level" chart |
| R2 | `fetchCurriculum()` in `web/src/lib/curriculum.ts:99` (no `active`) | Curriculum page (counts, chart, level cards, search); topic picker in class form and Finish class; "Mark as learned" in the student syllabus card |
| R3 | SQL `tournament_targets_get` (`20261205000000`) | Settings → Tournament targets |
| R4 | SQL `student_progress` (`20261204000000`): no `active` filter, and `least(level + 1, 10)` | Student profile progress cards (the "next level") |
| R5 | `coach_level_priority` read with no `active` filter | Coach drawer, Coach rules badges, Coach attendance "Teaches …", Action Center "students of this trainer's levels", Edit coach |

Smaller points: the topic picker writes `L3` without the level's short name; most lists sort by number, not by the order set in Settings;
`students_view_write` (the engine's upload path) checks that a level exists but not that it is in use;
`scheduler/app/constants/levels.py` holds an old fixed list of 8 level names (used only for reading uploaded batch names).

## Plan

1. **One rule for every list.** Pickers, filters, charts and counts show *the levels in use, in the Settings order*, plus a hidden
   level only while a shown record still has it. Name look-ups keep every level, so old reports, history and classes still show
   the right name.
2. **Fix the five sources** (R1–R5), not page by page. Coach level rows are filtered when read, not deleted, so bringing a level
   back brings its coaches back.
3. **Next level** in `student_progress` = the next level in use in the academy's order, not number + 1 capped at 10.
4. **Upload path** (`students_view_write`): a student cannot land on a hidden level.
5. **Settings Levels card:** hidden levels move to a folded "Removed levels" list with *Bring back*. Delete (question 1).
6. **New migration** with the newest function bodies; `db:migrate:dry` only; applied live only with the owner's OK.
7. **Tests:** a PGlite test that hides Levels 4–10 and checks that progress, tournament targets, coach rules and the save block
   return only 1–3; a scheduler test with a hidden middle level; a security test for Delete (Coach and Admin without PIN refused,
   audit row written). Then lint, `test:offline`, scheduler pytest, KPI gate and golden snapshot (must stay identical while all 10 levels are in use).
8. **Docs:** `docs/reference/MAP_dynamic_config.md`, `docs/DECISIONS.md`, `docs/features/14_dynamic_academy_config.md`.

## Owner decisions (2026-12-22)

Context: Clevermate itself keeps its 10 levels and everything as it is. This is for other academies that use the software; they
mostly set their levels at the start (setup), before students, coaches and curriculum exist.

1. **Remove = hide; erase only if never used.** A removed level disappears from every list, picker, filter, chart and count; old
   records keep its name; *Bring back* restores it. A real **Delete** erases the level (with its topics, coach rows and tournament
   target) only when nothing has ever used it: no student of any status, no level history, class, class report, topic mark,
   handover, attendance or compensation row. A fresh academy that drops Levels 4–10 gets them erased, so its next new level is Level 4.
2. **Students still on a level:** removing is blocked and their names are listed (as today); the admin moves each student on the
   Students page, then removes the level.
3. **Curriculum page:** shows only levels in use.
4. **Order:** every list follows the order set in Settings (`sort_order`), not the level number.
5. **Student IDs never change** after they are given (owner Q55 stands), not even when a student moves level.
6. **ID start from the academy name:** an academy-wide *ID start* (`CM` for Clevermate, so nothing changes here). Setup fills it in
   from the initials of the academy name ("Royal Chess Academy" → `RCA`, IDs like `RCAG3001`); the admin can edit it in Settings;
   renaming the academy never changes an ID already given. A batch type's own prefix still wins when it is set.
7. **Master Excel import:** a student who is not in the app yet always gets an automatic ID with the academy's start. An ID written
   in the file is saved as an *old ID* (`previous_codes`), so search and later uploads still find the student. Students already in
   the app keep their ID.

## Build steps (in this order)

A. Migration `20261231245000_custom_levels.sql` (newest bodies copied): `student_progress` next level by order and in use;
   `tournament_targets_get` in use only; `students_view_write` refuses hidden levels; `academy_settings.student_id_start`
   (`CM` for the existing database) used by `next_clevermate_id`; Excel start: new ID + file ID kept as old ID;
   `academy_level_delete(p_actor, p_level)` (Super Admin / Admin with the Settings PIN on the server, audited, refuses a used level).
B. Web: `fetchLevelNames` / `fetchCurriculum` return `active` + `sort_order`; `levelList` = levels in use in order ∪ levels on shown
   records; coach level lists drop hidden levels when read; TopicPicker uses `levelCode`; LevelsCard gets the folded
   "Removed levels" list with *Bring back* and *Delete*; Settings and setup get the *ID start* field.
C. Tests (PGlite + scheduler + security), docs, lint, KPI gate, golden snapshot.

## Progress and "done" checklist (2026-12-22)

**Step A is built and tested, but not committed and not applied live:** migration `web/supabase/migrations/20261231245000_custom_levels.sql`, test
`web/scripts/db/customLevels.test.ts`; full `npm run test:offline` green; live dry run clean (no row changes, engine configuration unchanged).

**Steps B and C are built and tested too (2026-12-22, session 3), not committed, migration not applied live.** Status of the checklist:
1 ✔ database sweep (list in `docs/reference/MAP_dynamic_config.md` → "Removed levels: what was checked") · 2 ✔ web and server sweep ·
3 ✔ coach rows filtered when read, Edit coach saves only the difference, gone after a Delete (database test) · 4 ✔ engine test
`scheduler/tests/test_custom_levels.py`, pytest on SQLite 1141 passed, golden snapshot + KPI gate identical (9 passed); on Postgres
1128 passed, 15 skipped · 5 ✔ live listener in `AuthContext`, server cache renewed after Delete, Settings save after Delete tested ·
6 ✔ `web/scripts/db/customLevels.test.ts` (5 tests) · 7 ✔ routes `staff` + `settings`, offline security 62 passed, audit rows tested ·
8 ✔ 10 levels and `CM` IDs unchanged in the tests; `npm run check:integrity` waits for going live · 9 ✔ docs · 10 ✔ dashboards and
lists follow the levels, the past marks "(removed)". Web offline: unit 287, database 447, all passed; lint clean.

The feature is done only when every line below (1–10) is checked (owner 2026-12-22: "it should be completed everywhere, no problem in the future"):

1. **Full sweep of the database.** Check the newest body of every function and view that reads `curriculum_levels`, `coach_level_priority`
   or a level number, for example the dashboard and "students by level" counts, weekly and class reports, Action Center cards, coach
   lists, `excel_who` / `excel_people` and live counters. A list a screen shows must keep only the levels in use, in the Settings order,
   plus levels on the shown records. Name look-ups keep every level. List each one checked in `docs/reference/MAP_dynamic_config.md`.
2. **Full sweep of the web and server:** every picker, filter, chart, count and coach level list (`grep` for `level`, `levelLabel`,
   `levelCode`, `curriculum_levels`). Only levels in use are shown; the counts drop when a level is removed or deleted.
3. **Coaches:** hidden coach-level rows come back with *Bring back*; Edit coach never deletes them (it saves only the added and removed
   levels); after a Delete they are gone.
4. **Engine:** a scheduler test with a removed middle level (nobody placed on it, Levels 1 and 3 stay apart). Check that the engine's
   own coach rules (`scheduler.coach_rules.levels_handled_json`) don't break when they name a deleted level. Run pytest on SQLite and on
   Postgres, the KPI gate and the golden snapshot (must be identical).
5. **After a Delete or Bring back,** every open screen refreshes (live counters / One Refresh), the server's configuration cache is
   renewed, and the next Settings save still works.
6. **Rare cases have tests:** an academy with one level can't remove or delete it; all levels but one removed; a level removed, then
   brought back, then removed again; deleting a level, then adding a new level with the same number (no old topics); a past or
   deleted student on a removed level; an Excel file naming a removed level; a slot window and the grand tournament groups naming the
   level.
7. **Security:** the new routes declare `auth: 'staff'` + `page: 'settings'`. A security test shows a Coach, and an Admin without the
   Settings PIN, are refused. Every change writes an audit row.
8. **Clevermate itself:** 10 levels, IDs starting `CM`, the same timetable (golden snapshot); `npm run check:integrity` clean after
   going live.
10. **Every dashboard follows the levels (owner 2026-12-22).**
   - Adding a level gives it a line or bar on every dashboard at once, also with 0 students.
   - Removing a level takes it off every screen about today.
   - The Settings order is used everywhere.
   - Open screens update by themselves where the app already updates live; Refresh (the whole page or one panel) always shows the
     change.
   - **Owner answer:** screens and reports about the past (old months, students who left, old classes) keep a removed level's old
     numbers under its name marked "(removed)", so the totals of the past stay correct.
9. **Docs:** `docs/DECISIONS.md` (the choices approved 2026-12-22, see the memory note), `docs/features/14_dynamic_academy_config.md`,
   `docs/reference/MAP_dynamic_config.md`. Go live in this order: apply the migration, then deploy the web.

**Added 2026-12-22 (owner): Delete for a batch type nothing ever used**, built into the same migration before it went live:
`academy_batch_type_delete` + route + Settings buttons (Remove / Delete / Undo / Bring back, like levels) + DB test + security
check + docs (features/14, MAP_dynamic_config, DECISIONS).

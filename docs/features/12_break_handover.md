# 12 — Coach break handover (BREAK_HANDOVER_BUILD_PROMPT.md, 2026-12-14)

Coaches → **Break handover** (`/coaches/handover`, Admin / Super Admin). Hand a coach's classes to other coaches while they
are away, without touching the weekly routine. Owner answers 2026-12-14: see `docs/DECISIONS.md`.

## Modes

| Mode | What it records | Window |
|---|---|---|
| A — Break | `coach_breaks` row (audited `coach.break_created`; also a "Coach away" engine event when the coach has scheduling rules) | first – last day, at most 62 days, not in the past, no overlap with another active break of the coach |
| B — Short leave | nothing but the hand-overs | 1–2 days (`SHORT_LEAVE_MAX_DAYS`) |

Entry points: the Coaches page header, the coach panel ("Hand over classes") and the Day Planner ("Cover" on a class
opens a short leave for that coach and day). A class of today that has already started is never in the pool.

Both open the same workspace: **Break classes pool** (left: Unassigned / Matched / Assigned), **Coach compatibility
tester** (right), **Remaining classes** (below) and **Hand-overs made** (history with Undo).

## A break also stops new classes (owner 2026-12-21, `OPEN_QUESTIONS.md` 112)

From the first to the last day of a recorded break, the engine puts **nothing new** with that coach: no new student (not even on a
free seat of their own class), no new class, make-up, vacant-batch fill or automatic Sunday tournament. They also cannot be chosen
as the cover coach on those days. For the engine the days work like the coach's leave, with one difference: **the classes the coach
already has stay with them**, also when the month is built again, so there is something to hand over. (Their weekly classes, that is:
a student who is new in a month not published yet is planned afresh by every build, so inside the break they go to another coach.) Before and after the break, and
once it is ended, the coach gets new students as always. A person can still add a class by hand.
"Give the class to …" (Action Center) leaves out the days the new coach is away; those classes keep their card.

Known and harmless: the capacity page and the week lists still count free seats in the classes of a coach on a break (as they do for
a leave); nobody is placed there.

A **short leave** (Mode B) records nothing, so it stops nothing: enter the coach's leave, or record a break.

How: `engine_config_json()` gives the active breaks as `coach_breaks` (`[{coach, from, to}]`, never the note; migration
`20261231243000_breaks_stop_new_classes.sql`) → `SystemConfig.coach_breaks` → `scheduler/app/engine/closures.py`
(`coach_closed`; `breaks=False` only where a build repeats the classes a coach already has). Tests:
`scheduler/tests/test_coach_break_new_classes.py`, `web/scripts/db/handover.test.ts`.

## Rules (engine, `scheduler/app/engine_v2/handover.py`)

* **Not takeable** (hard): a clash with the cover coach's own class (`COACH_NO_OVERLAP`), a level the coach is not listed
  for (`COACH_QUALIFIED`), the coach on leave or inactive. Classes taken in the same batch are also checked against each
  other (two at the same time → clash).
* **Takeable with a warning** (soft): outside the coach's Availability (`COACH_WORKING_HOURS`) or Preferred timing
  (`COACH_PREFERRED_HOURS`), or over the daily cap counted cumulatively. The screen shows "Violates Coach Preference Time"
  and asks for an **override reason**; the reason goes to the engine as a rule exception (`violated_rules`) and onto the
  hand-over row and audit row. The coach's saved times are never written.
* Match % = takeable / total × 100, coloured by the one percentage scale (`shared/percentScale.ts`).
* Suggestions (Remaining classes) are strictly level-eligible and clash-free, sorted no-warning first, then coaches who
  already know the students, then the priority list. None → "No eligible coach available for this class (running out of
  coaches)."; a manual pick of any coach is still checked by the server.

## Saving (`POST /api/handover/assign`)

1. The server re-reads the pool from the engine (classes must still be with the coach away → else 409 stale).
2. Every cover coach is evaluated again by the engine — the browser's verdict is never trusted (clash / level → 409,
   warning without reason → 400 `reason_required`).
3. Ops: `move_class` to the **same date and time**, cover coach, `subtype` `reschedule` or `rule_exception`; never
   `permanent` — the routine after the break is unchanged.
4. One change set (`kind = coach_handover`): engine dry run → apply → `coach_handover_change_applied` (rows in
   `class_handovers` + one audit row `coach.handover_applied`) in one transaction; published months re-sync in the
   background (`queueResync`). Undo = `undoChangeSet` (refused once a class took place or has a non-withdrawn,
   non-rejected attendance request) → `coach.handover_undone`.

## Attendance (Part 6)

* The class leaves the original coach's published schedule (the Attendance Approver shows the cover coach).
* `coach_attendance_sync` marks the original coach's class **Absent (Break)** / **Absent (Leave)** (`ABSENT`,
  `SCHEDULE_SYNC`, summary `{leave, cover_coach}`) — no credit; the cover coach's class is `EXTRA`.
* Three numbers on Coach attendance and Coach work (`attendanceMetrics`):
  Absolute = own regular classes only; **+N Additional / Cover** with the cover list (date, day, time, batch type,
  level, coach covered for, status); **Total %** = (own taken + additional taken) / baseline × 100, shown as
  "87 / 70 classes". Baseline = the coach's non-cancelled regular classes at the first coach-attendance sync on or
  after the month's 1st (`coach_month_baselines`, write-once; a month published ahead is not captured early).

## Privacy

"Copy Schedule Request" is built by `shared/handover.ts` from a whitelist — Date, Day, Time, Batch Type only (test:
`server/lib/handoverRoutes.test.ts`). Student names appear only in the Remaining classes table for staff. No fee or
contact data in any handover response. All `/api/handover/*` routes are `auth: 'staff'` (Coach → 403, checked by
`scripts/security-offline.ts`); all database functions are granted to `service_role` only.

## Live sync (Part 7)

Engine pages (Day planner, Week, Month, Action Center, Person schedule) follow `schedule`; published-copy pages (Today,
My schedule, Approvals, Attendance) follow `sessions`; Coach attendance / Coach work / the coach panel / this page also
follow `coach_attendance`. After a hand-over or Undo the page runs extra live checks at 2, 5, 10 and 20 s
(`settleLiveVersion`) so the background re-publish shows in this tab within seconds; other tabs follow on their next check.

## Files

`web/supabase/migrations/20261231120000_coach_break_handover.sql` (applied to live 2026-12-14) · `web/server/routes/handover.ts` ·
`web/shared/handover.ts`, `levels.ts`, `percentScale.ts` · `web/src/pages/BreakHandoverPage.tsx` ·
`web/src/features/handover/*` · `web/src/features/coachAttendance/Metrics.tsx` · `web/src/components/ui/Percent.tsx`
(ProgressLoader, MatchDonut, PercentBadge, PercentFigure) · tests: `scheduler/tests/test_handover.py`,
`web/scripts/db/handover.test.ts`, `web/server/lib/handoverRoutes.test.ts`, `web/server/lib/percentScale.test.ts`.

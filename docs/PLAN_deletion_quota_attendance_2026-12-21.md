# Plan: deletion sync, Messages refresh, class-count limit, own class counts, attendance circle (owner 2026-12-21)

Status: **built 2026-12-22, not committed, not live** (answers in section 4, state and go-live steps in section 6). Break + Squad work is commit 28d6a68 (local; not
pushed, migration 20261231243000 not on live; the owner wants to push later).

## 1. What the owner asked (condensed; think through every role, page, undo path and empty state for each)
1. **Deleting students or coaches.** Students deleted, class has nobody left: the class vanishes from every live view (Today, Day planner, Week,
   Full schedule incl. coach rows and level labels, Coach schedule, Coach work = 0, Month plan, Tournament ages). Coach deleted, students
   remain: the class stays as **Unassigned / Needs coach**; Today updates. Both deleted: everything live is 0 / empty. Restore and undo work.
   Keep working: Student schedule, Students, Action Center (vacant, issues, absents, waiting, tournaments, holidays), Classes, Admin, Archive.
   **Never touched:** Approvals, Coach attendance, Class report, Attendance, Quota (history), Month close, Fees, Achievements, Contacts,
   Coaches (profiles, preferences, times, priority, Break handover), Curriculum.
2. **Messages.** Texts do not change by themselves during edits; a **Refresh** button loads the latest saved schedule (or the empty state).
3. **Engine never gives more than the student's monthly count** (seen: 17 for a count of 12). An admin may still add extra by hand.
4. **Any own monthly count, live.** Set at creation or changed later: applies at once to this month and later ones on Attendance & Quota,
   Student schedule and the engine. Lowered below what is booked: show `scheduled / new count`, delete nothing; the admin picks the classes.
5. **Attendance circle with demo data.** Coach submits -> Approvals -> approve / reject / edit -> Attendance & Quota and Coach attendance.
   On break = not in the coach's list, still in Students with the break status. Deleted / inactive not in future lists, approved history stays.
   Double click / refresh never counts twice. A cover coach can submit; student count and the cover coach's attendance are credited.

## 2. Found while reading the code (to be proven with a failing test first)
- **17 of 12, likely cause:** Build makes a plan of 12 but leaves earlier added classes switched on when they are on *another* day
  (`scheduler/app/engine/clashing_changes.py` sets aside only same-day clashes). 12 + 5 earlier adds = 17. Other ways above the count: a locked
  timetable (`_fit_recurring_to_quota(trim=False)`), "count by usual weekdays", and accepting fixes (`FAST_SKIP` skips the count rule).
- **Own count:** a month already built keeps the old number until the next Build (decision in 20261231241000; `dynamic_quota` in
  `effective_schedule_service.py`), and a number typed in Attendance for the current month wins. Item 4 replaces that decision.
- **Messages has no Refresh button**, and a coach's text is loaded only when the coach is picked (`web/src/pages/MessagesPage.tsx`), so it stays old.
- **Attendance:** `attendance_submit` refuses only students who are not `current`; it does not look at breaks. It also refuses a student deleted
  *after* the class took place. Double approval is already tested (`web/scripts/db/attendance.test.ts`); `over quota` is allowed and flagged.
- **Deletion:** emptied classes already leave the live views from the delete day (08376a9, `emptied_by_roster`; earlier days stay as history), and a
  deleted coach's class shows the crossed-out name + "Needs a coach". Still to check: Full schedule labels, Today, Coach work, Month plan, bulk
  delete, delete + restore, and what a page shows until the background re-sync has run.

## 3. How to build
One item at a time, each: failing test -> fix -> related tests. Order: 3, 4, 1, 5, 2. Then one walk with made-up data over all pages, one fresh
reviewer on the diff, the full suites, docs. Month builds in the golden snapshot must stay the same unless the owner agrees. No commit to
`main`, no live migration, no push without the owner's OK.

## 4. Questions to the owner (answers go here)
See the chat of 2026-12-21; suggested answers in brackets.
1. Where were the old entries seen: live site or own computer, which pages, all students or some deleted, gone after Refresh?
2. A read-only look at the live data (counts, no names) to prove the 17-of-12 cause? [yes]
3. Build again: switch off earlier "Fix all" / Action Center adds that would put a student over the count, keep classes added by hand and make-ups? [yes]
4. Students already over their count: list them in the Action Center, remove nothing? [yes]
5. Adding above the count by hand: a short warning ("13 of 12"), then allowed? [yes]
6. Count raised mid-month: show the missing classes in the Action Center instead of adding them automatically? [yes]
7. A student who joins mid-month with own count N: the full N at once, or a smaller share for the days left (as today)? [as today]
8. Deleted coach: one "Unassigned" row instead of the crossed-out name? [yes, old name in small text]
9. Class taught before the student was deleted or went on a break: attendance can still be submitted and approved? [yes, by class date]

### Answers (owner, 2026-12-21)
1. Page not named. Past classes (taken and attended) stay as records. After a delete, every **upcoming** class of that person is gone; all
   students deleted = the upcoming schedule is completely empty. Only if "upcoming only" is hard: clear the whole month instead.
2. Yes, read-only.
3. Yes. A student only ever gets the monthly count.
4. Yes, listed; the owner deletes those classes by hand.
5. Yes, warn in the admin's action only, **no label on the schedule** afterwards. Once the admin confirms, it is a normal class. Classes added
   by hand and compensation (make-up) classes **never repeat** in the student's following months.
6. Show **recommended combinations** in the Action Center; the owner accepts them.
7. Smaller share by weeks left. **The formula: 4 weeks a month, each week 2 classes + 1 Sunday tournament = 3 a week = 12.** Half a month left
   = 6, one week left = 3. Holds for every student.
8. No "Unassigned" row. The class says **"Coach needed"**, in all schedules and in the Action Center.
9. Yes.
10. New: the Action Center option that suggests **creating a class** does not work. Fix it too.

**Second round (same day).** (a) Joining late: **full weeks only**: whole weeks left x count / 4 (January, count 12: joins 11th = 9, 16th = 6,
20th = 3, 25th = 3, 28th = 0). (b) The broken "create a class" is **"Create batch"** on a new-batch card. (c) Live check, read-only: in January
10 students have a plan of 12 + 5 earlier Action Center classes = 17; both months are drafts, timetable "mixed", count "fixed".

Rules for this build: advisor before building, one fresh EGM reviewer at the end, no push and no live change until the owner says OK.

## 5. Taken as given unless the owner objects
Days before a deletion stay as history. Coach work still lists every active coach, at 0. Tournaments count inside the monthly count, make-ups
do not (as today). Closed and past months never change. Messages shows "The schedule changed, press Refresh". A student on a break who comes to a
class anyway is entered by an admin.

## 6. Build state (2026-12-22): all steps built, NOT committed. Base commit 28d6a68, branch `integration-expansion`.

Nothing is pushed and the live database is unchanged. The decisions are in `docs/DECISIONS.md` (nine rows, 2026-12-21).

**Built**
- **Count limit, over-count card, late joiners, "13 of 12", "Create batch", "Coach needed"** (engine + pages).
- **Own class count at once:** migration `20261231244000_own_count_now_and_class_date.sql` (trigger, `student_month_share`, `attendance_quota_rows`,
  `student_month_json`); `server/routes/people.ts` queues the published months when the count or the start date really changes.
- **Deletion:** `scheduler/tests/test_deleted_people_live_views.py` (all students / all coaches / both, then restored). Found and fixed: with no active
  coach left the engine used an old list of names. `server/routes/accounts.ts` `followCoach()` queues the published months when a coach stops or
  starts teaching.
- **Attendance by class date:** same migration (`attendance_submit`, `student_on_break`); tests in `web/scripts/db/attendanceClassDate.test.ts`.
- **Messages:** `useChangedAt` (`web/src/lib/useLiveVersion.ts`); all four texts wait for Refresh.

**Review (2026-12-22, one fresh EGM Goldfish reviewer on the whole diff + new files).** Checks passed: only migration 244000 is new, none
≤ 241000 edited; new functions SECURITY DEFINER with `search_path = ''`, execute revoked; route `auth` unchanged; engine writes serialized;
audit rows in the same transaction; published months via `queueResync`; no UNVERIFIED / ACK / TODO tags. Four findings, all fixed:
1. *(medium)* After a holiday cancelled a class, the engine's own repairs (new coach, back from break, new student) and waiting-list offers
   counted one class too few, proposed it back, and the count check refused the whole repair (409). Now they count like
   `app/engine/month_count.py` (holiday-cancelled counts, a make-up does not): `engine_v2/events.py` `_holiday`, `engine_v2/waiting.py`
   `_Board.count`. Test: `scheduler/tests/test_h5_events.py` `test_a_class_a_holiday_cancelled_counts_…` (red before, green after).
2. *(low)* Month plan → Class timetable showed the old coach instead of "Coach needed": `web/src/features/schedule/MonthPlans.tsx`.
3. *(low)* A new start date did not replace a number typed in Attendance (the decision of 2026-12-21 says it does): the trigger
   `students_monthly_classes_quota` now also fires on `start_date` (migration 244000, audit reason `start_date_changed`). Test:
   `web/scripts/db/ownMonthlyClasses.test.ts` (red before, green after; related database files 56/56).
4. *(low)* Two guards had no test: `scheduler/tests/test_month_count_limit.py` `test_accepting_a_suggestion_never_goes_above_the_count`
   (written, not run yet); Today's check moved to `coachNeededToday()` in `web/server/routes/overview.ts`, its test is for Gemini.
The remaining test runs are handed to Gemini: `docs/GEMINI_TESTS_2026-12-22.md`.

### Go-live, in this order (each step only after the owner's OK)
0. **Done 2026-12-22:** Gemini's Results in `docs/GEMINI_TESTS_2026-12-22.md` are all green: engine 1137 passed (2 skipped), golden
   555/555, KPI 3/3, `tsc` clean, security offline 59, unit 283, database 442. Two notes, neither a code fault: the golden test timed out
   only while seven parts ran at once (passed alone), and PGlite ran out of memory only while the Python parts ran too (442/442 alone).
   The golden recording in the working tree is this round's (reason: the owner's rules of 2026-12-21). Browser check of "Coach needed"
   not run (disk C: full); the code was read instead: the active month reads the live schedule, which carries `pending_coach_reassignment`.
   Open: ask the owner before deleting the two Excel sample files in `.playwright-mcp/`.
1. **Done 2026-12-22:** committed d7db4f7 and pushed to origin `integration-expansion`, origin `main` and the Railway repo `main`.
   Break + Squad (28d6a68) went along. The two Excel samples in `.playwright-mcp/` were deleted (owner OK).
2. **Done 2026-12-22:** dry run (2208 rows before and after, no value changed, new setting `coach_breaks` only), then
   `npm run db:migrate`: 20261231243000 and 20261231244000 applied on live.
3. Deploy the scheduler, then the web app.
4. Before Build on January: list, read-only, January's active suggested classes (exception records with action `add` or `add_student` and subtype
   `normal_assignment` or `repair`). The Build sets the ones above the count aside; the Build window lists them.
5. Build January: the 10 students with 17 classes come to 12.

### Live facts (read-only, counts only; Supabase project "Clevermate")
January 2027: 10 students have a plan of 12 + 5 earlier Action Center classes = 17 (cause proven). December and January are drafts, nothing is
published. Count mode "fixed", timetable "mixed", academy count 12, 52 students, 2 with an own count. After go-live, Build on January brings the 10 to 12.
December was built with the old late-joiner rule and keeps its numbers. Break + Squad commit 28d6a68 is not pushed; migration 243000 is not on live.

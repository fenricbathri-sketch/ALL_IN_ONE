# Absolute Weekly Schedule: the one file to build it from

**Status 2026-12-30 (cycle 18): L0, L1, L2a, L2b, L2c done. L2c2 (calendar file), L2d (the search) and L2e (the numbers) are written and wait for Gemini's report; the search and the numbers have never run. All on the branch `absolute-week`, nothing is live. Next: the report when it is there, else L2f (section 5).** This file holds the order of work and the progress (section 5). Tick a step here when it is done, and correct "Where we are now" in `HANDOVER.md`.

**Read:** `HANDOVER.md`, then this file. The two design files are long; read only the parts a step names: `docs/features/17_absolute_weekly_schedule.md` (sections: 2 place, 3 heatmap, 4 numbers, 5 changing, 8 tables, 10 search, proposal, routes and the tab, 11 rows and covered, 13 vacant batches, 14 the switch and the order of suggestions, 15 second coach and days a week) and `docs/PLAN_absolute_weekly_schedule_2026-12-29.md` (rules 5.2, example month 5.3, points for the builder 5.8, ten answers 7.1, 18 accepted defaults 7.3; needed for L3 and L4).
If two files do not agree: Bathri's own words win, then this file, then the 17 file, then the plan file. Never ask again what is decided there.

## 1. In five sentences

1. Every student has one fixed week; every week and every month follows it by itself, exactly up to the monthly quota.
2. It is shown as a heatmap in a tab of the Action Center page (Bathri 2026-12-30; before: a drawer): time slots × seven days, filter by any batch types; a click shows the details below, and they can be changed there.
3. "Absolute schedule" ON = the class goes into the fixed week. OFF = one single class, like a compensation class.
4. The month stays: it is the fixed week written on real dates, and it is used to **find problems**, which go to Action Center.
5. Every change is seen everywhere, without pressing Refresh.

## 2. What Bathri added on 2026-12-29 (word for word, the parts that say what to build)

> make sure this upgrade schedule is adding things which works perfectly along with the already action center. […] we are just completely follow this upgrade weekly schedule, but even though we have a monthly schedule, right? So we can just use the monthly schedule for the checking the if anything problem is there or not. So you can use it for the action center. […] Only there is a 1 or 2% is the problem. We will fix that those issues. Okay, once we know the exceptions, we will fix based on the things.

> we are changing most of the things because those changes should be connected with everything. So everything should work like a real-time thing. When we add something, we should spread on everywhere that actually connected, interlinked, dependent. Even if it is independent, it should change perfectly and updated everywhere. So everything is a real-time. […] for every single thing.

## 3. The week leads, the month checks, Action Center solves

**What Bathri answered on 2026-12-30** (word for word: "yes approve and i confirm and design even more good and attractive , i just said some academy may even run a slot as 2 hours or 1.30hrs. yes thats a flexible and customizable. but 99% academy will go with only 1 hour." / "set this absolute schedule in already existing page, i suggest to put in Action center page. ok? make sure everything will work and efficiently like a real time."):
- The look is approved; make it still better (L2g, part 1). The calendar file may be corrected and the golden snapshot recorded again (L2c2).
- **Class length:** one length for the whole academy, set in Settings, 30 to 180 minutes, is enough. Design and try it first with 1 hour; 1 h 30 and 2 h must work just as well. A length of its own for each batch type is **not** built.
- **Place:** a tab of the Action Center page (17 file, section 2).
- **Real time and quick:** section 4 counts for every change and is measured, not guessed.

- **The fixed week is the only truth.** Nobody builds, checks or publishes a month by hand (answer 9). The month is made from the week and is never a second plan of its own.
- **The month is the test.** When the week is written on real dates, the app sees what a week cannot show: a holiday, a coach on leave, a break, a clash with a single class, a missing 5th date, a student below the monthly number. Today's rule checks run on this month (plan 5.8, point 4). Bathri does not have to look at it; only problems are shown.
- **Every problem becomes one card in the Action Center that is there today,** not in a new place. The same problem never makes two cards; a solved problem closes its card by itself.

| Problem | Found by | Card in Action Center, ready proposal |
|---|---|---|
| No complete week ("not covered") | week | the best free times; saved as "Absolute schedule" ON |
| A time no longer fits (level, type, hours, coach left) | week | another time or coach |
| Holiday or coach away, no free 5th date | month | another date, only this one |
| Clash on one date, or a rule broken on one date | month | another date or a substitute, only this one |
| Below the monthly number this month | month | an extra date, only this month |
| A single class whose fixed class stopped or moved | both | keep it, move it or cancel it |
| Absence, compensation | attendance, as today | as today, only this date |

- The cards of today that ask about a month ("missing 4 of 12") stay for what happens inside a month. Their proposals "Best fit" and "Finish soonest" only give single dates; "Same routine" becomes the proposal for the fixed week.
- **Expected share of problems.** Bathri expects 98 to 99 % to work and wants the exceptions solved one by one. What was measured on **made-up, very busy** data says more at the **start**: 95 % of the students with two weekday times get a complete week, 68 to 82 % of those with three (plan 3.9). The rest needs an Admin once: ask for another day, a second coach. After that the week stays solved. L2 gives the true number; tell Bathri. New kinds of exceptions are written into the list below.

**Exceptions found while building** (add here: date, what happened, how it was solved): none yet.

## 4. Everything updates everywhere

**How it works today, keep it.** One system: change counters (`public.live_version()`, `web/src/lib/useLiveVersion.ts`) are read right after an own change, on returning to the window, and every 30 seconds. Each screen says which counters it follows. Refresh buttons use `refreshAll()`. **No second system and no own timer in a screen.**
**What "real time" means here:** the window of the person who changes something is right **at once**. Every other open window follows by itself, **within 30 seconds** (less often when nobody uses it, then on return). Months are written in the background after the change (the queue of `web/server/core/resync.ts`); until that is ready the page says "updating the month", never old numbers without a word.

**One change, one transaction:** the week, the audit row and the counter change together or not at all. Then the maker writes this month and the next one, then the counters `schedule` and `sessions` move. When the maker fails: old month stays, red card on Today, tries again.

| When this changes … | … these must follow by themselves |
|---|---|
| a fixed time: added, moved, ON / OFF, deleted, other coach, other weeks | heatmap and all its numbers · covered 49 / 50 · Action Center (open and solved cards) · Day Planner, week and month views · student's and coach's timetable · My classes, My schedule, My students · calendar file · vacant batches, waiting list, coach workload · Batches (days, coach) · Attendance and its quota · class sessions and coach attendance · Today · tournaments of a Sunday · family app (next class, alerts) · audit log |
| a single class ("Absolute schedule" OFF), a compensation class, an absence | the same, only for this date; the heatmap's week does not change |
| a student: new, level, batch type, own number, times, break, left, back | the fixed week and covered number · seats · every line above |
| a coach: hours, leave, level, stopped, back | the times of this coach (mark "Coach needed") · substitutes · every line above |
| Settings: quota, batch type, size, class length, opening times, levels, tournaments, holidays | the rows and colours of the heatmap · covered number · what no longer fits · all forms that show these values |
| attendance given or approved | the four numbers · student profile · coach's page · family app; the week does not change |

- **"Independent" things too:** names, colours, levels and types are read from one place and never copied into a schedule record as text that can grow old (what a held class keeps as history stays as it was).
- **Two people at the same time:** the second one gets "the week has changed, look again"; nothing is overwritten.
- **Undo** goes the same way back, and updates the same list.
- **Never changed by this:** past dates, started classes, classes with attendance.

**Test for each change (part of "done"):** two browser windows with different people (Admin and coach). Change in one; without a reload the other shows it within 30 seconds, and each place of the row above has the new value. Write the table of results into this file.

## 5. The steps

**Each step is done when:** migration (new file, next free number), checks on the server and in the database, page with loading / empty / error states, audit row, Undo where something changes, a security test (a coach is refused), docs, all suites green, the live-update table (section 4) checked with two open windows, golden snapshot identical, a look in a real browser with made-up data (1440, 768 and 390 wide, light and dark).
**Skills:** L1 `egm-draft` (read its `SKILL.md`, see the table in `HANDOVER.md`, section 4), `design:accessibility-review` for the sample page; `advisor` before L2 and at the end of each step; `security-review` for L2 and L4; `code-review` before each release.

- [x] **L0. Work on a branch** (2026-12-29: `absolute-week` made from `5e3fd2c`, after the release of task J.) The task was: `absolute-week`, made after the release of task J. Then `main` stays equal to the live site and a small fix can go live any time. Task L comes back to `main` only for a release.
- [x] **L1. Design.** 2026-12-29 (cycle 14): done; Bathri said yes to the look on 2026-12-30. The task was: (a) Finish the tables and functions in the 17 file: weekly class, weekly time with its weeks and from / to date, stored choices, from which state a month was written; settle 5.8, points 1 to 3, first. Code name `weekly_plan`, never "absolute". (b) Make **one sample page** (`docs/absolute_schedule_sample.html`, made-up data) of the heatmap drawer that can be clicked: filter by type, slots of 60, 90 and 120 minutes, numbers of cell / day / week / month, 49 / 50, details below, phone width.
  Show it to Bathri and ask only: "Is the look right?" Go on with L2's tables while waiting.

  **L1 (b)** is done completely; its points stand in the archive (`docs/HANDOVER_ARCHIVE_2026-12-30.md`).
- [ ] **L2, cut into parts (cycle 13). Do them in this order, commit after each; the full task is in the next point.**
  - [x] L2a. **2026-12-30 (cycle 14): done.** The advisor and three reviewers (`egm-design`, `egm-codebase-details`, `egm-implementation-readiness`) read it; all points are worked into the 17 file, sections 8 to 11. The task was: Call the `advisor` about the design (17 file, sections 8 to 12) before the first table. Correct the design first.
  - [x] L2b. Migration `20261231257000_weekly_plan.sql` (the next free number): the seven tables of 17 file section 8, row security without a policy, no grants for signed-in users, the read function, `weekly_plan_state` with one row, the four functions of a search (17 file, section 10), the counter `weekly_plan`, the limit of the start step from 120 to 180 minutes. The new tables must also be known to *Clear all data* and the Force deletes (`20261227000000_force_delete.sql`, `20261231254200_family_clear_all.sql` show how). Database tests on the in-memory database. **Never run it on the live database without a new yes.** *(Done 2026-12-30: tests in `web/scripts/db/weeklyPlan.test.ts`; not live.)*
  - [x] L2c. The five places in the engine that take 60 minutes when only a start is given: `scheduler/app/engine/coach_availability_service.py:37`, `:137`; `scheduler/app/engine/time_utils.py:66`; `scheduler/app/outputs/attention_issues.py:546`; `scheduler/app/outputs/coach_ics.py:24`. Tests for 90 and 120 minutes; golden snapshot identical. *(Done 2026-12-30, with two more places: the check "coach already teaches" and a coach's free times. In `coach_ics.py` only the fallback; the rest is an open question, section 7.)*
  - [ ] L2c2. **BUILT and recorded 2026-12-30 (cycle 15, commit `4c22f03`), tick it after Gemini's report (`docs/GEMINI_TESTS_2026-12-30.md`).** Old and new recording compared value by value: 12 calendar answers differ, 427 end times, each exactly 60 minutes later; 16 more differ only in the day of the recording (24 → 30 December). The recording runs only the configuration of now; the one of before is checked by Gemini. The task was: **Calendar file, allowed by Bathri on 2026-12-30.** In `scheduler/app/outputs/coach_ics.py`, `parse_time_slot`: with a start alone the class ends one class length later (`class_length()`); a tournament with a length of its own (`tournament.duration_minutes`) uses that. Take the note about the known mistake out of the function, put the test for 60, 90 and 120 minutes back into `scheduler/tests/test_class_length_from_start.py`. Then `python -m bench.golden_snapshot`: exactly 12 answers of `api/plans/coach_ics` and `student_ics` may differ in each of the two configurations, and only in `DTEND` (end of tournaments also allowed). Anything else: stop and look. Then record: `python -m bench.golden_snapshot --record --reason "owner 2026-12-30: a class in the calendar file ends one class length after its start"`, run the test alone, line in `docs/DECISIONS.md`. It goes live only with the release of L2, or earlier when Bathri says so.
  - [ ] L2d. The search "fixed weekly times only", exactly as in the 17 file, section 10, "The search", with the order of suggestions of section 14, and second coach (1 / 2 / 3), weights and test cases of section 15 (quota 8 without tournaments first): the new file `scheduler/app/engine_v2/weekly_search.py`, never through `place.py`; one coach first, a second coach only as a proposal (7.3, question 1). It must not change today's Build. Tests with made-up academies; compare with the numbers of plan 3.9.
    **State on 2026-12-30 (cycle 18): written, corrected, connected, with tests, bench and test file. NOTHING OF IT HAS EVER RUN. Waits for `docs/fixes/GEMINI_REPORT_2026-12-30.md`** (test file: `docs/GEMINI_TESTS_2026-12-30.md`). What the search does stands at the top of `weekly_search.py`. The long list of what was corrected before is in the archive.
    - [x] Points 1 to 3: seven mistakes corrected by reading, registered as a task `weekly_plan_search`.
    - [x] Point 4: one more mistake corrected (Mixed levels with several classes at once); a: `check()` knows several classes at once; b: its test cases; c: `scheduler/bench/weekly_week.py`.
    - [x] Point 5: the test file and the prompt for Gemini (`HANDOVER.md`, section 4).
    - [x] For L2f: the engine's address `POST /api/v2/weekly-plan/search` (nothing to send; answers `{ task: { task_id, … }, program }`). It is read-only, so it does not wait behind a running Build as the general `/api/engine/tasks/enqueue` would.
    - [ ] Point 6, only after Gemini's report and only when the numbers are below 89 / 107 / 123 / 124: a pass of its own inside `weekly_search.py` that puts complete students first (CP-SAT over the same month model). Do not touch `cpsat.py`, today's Build uses it.
    **For working in the report read:** the report, then `weekly_search.py` and `tests/test_weekly_search.py` at the places it names; the solver only when needed (`engine_v2/solver/model.py`, `cpsat.py`).
    **Decided while writing it:** no golden-hour seats are held in the search (everybody is placed at once); a weekly time needs its weekday free in all four weeks; the solver gets no spare weekly time (`max_slots = k`), so nothing has to be trimmed; the answer has the engine's codes, the server turns them into ids (L2f).
    **Known limit, accepted:** when a batch type starts no class under its smallest size (`block`, not the standard) and one student with fewer weeks leaves a week too small, the whole class is taken out, not only this student. Those students are short and an Admin sees them.
  - [ ] L2e. **WRITTEN 2026-12-30 (cycle 18, `f2a478d`), types checked, its tests have never run: tick it after Gemini's report (step 5 there).** `web/shared/weeklyPlan.ts` with `web/server/lib/weeklyPlan.test.ts`: `rowsOf`, `cellsOf`, `totalsOf`, `coverageOf`, `monthOf`, `shownClasses` (filter by type, coach, level), `summaryOf` (the numbers of a proposal), `weekNeed` and `weekNeedText` ("2 days a week"). The types of a plan stand at its top; L2f and L2g use them.
    Decided while writing: with a type filter a tournament's month counts the Sundays on which a student of the chosen types plays; a Sunday without regular classes is open only at its tournament times; rows with an own start (outside the opening hours) reach to the next row; a monthly number of 0 or none is never "covered".
  - [ ] L2f. **NEXT.** The routes `GET /api/weekly-plan` and `POST /api/weekly-plan/search` (`auth: 'staff'`), audit row for the search, security tests (a coach is refused, no contact data), `npm run docs:security-matrix`.
    **Read for it, nothing more:** 17 file, section 10 from "### A proposal" to "### The tab in L2" (tables and routes, `input_hash`, life of a search); the functions `weekly_plan_…` in `web/supabase/migrations/20261231257000_weekly_plan.sql`, lines 158 to 243; `web/server/routes/planning.ts` (the form of a route with an engine task; `enginePost`, `schedulerFetch`); the top 60 lines of `web/shared/weeklyPlan.ts`; one short neighbour for the form of a route test (search in `web/server/lib/*.test.ts` for a stand-in database).
    **In this order, commit after each:**
    1. `web/server/core/weeklyPlan.ts`: the engine's answer turned into the app's ids. The engine names `student` (student code), `coach` (engine key), `batch_type` (engine code, Squad is `L`): `student_id`, `coach_id`, the academy's code with `academyBatchCode`. Also inside `short[].second_coach`. A student without a code is added to `short` with `no_data`. A code the app does not know: the search failed, with a message, never half a plan. The summary: `summaryOf` plus `solver_status` and `seconds` from the engine's `info`.
    2. `input_hash` (SHA-256) from what the search reads (list in the 17 file), sorted, without a version counter and without today's date; the program's number as a constant in the web, with a unit test that compares it with `PROGRAM` in `scheduler/app/engine_v2/weekly_search.py`.
    3. The two routes: `POST` saves the row first (`weekly_plan_search_start`: one at a time, 409), then starts the engine's task, saves its number; the engine refuses = the row is `failed`, 502. `auto: true` does nothing when a row with this hash is there. `GET` looks a running task up (`/api/engine/tasks/{id}`), saves its answer; unknown to the engine or older than 10 minutes = `failed`. `GET` never starts a search. No contact data in the answer.
    4. Tests with stand-ins: the whole life of a search, the failures of point 3, two searches at once, a coach and a family refused, no phone / e-mail / address in the answer. Database tests only where the functions are not covered yet (`web/scripts/db/weeklyPlan.test.ts` has 12).
    5. `npm run docs:security-matrix` and `npm run lint` (both allowed), `security-review` over the change, then a new test file for Gemini.
  - [ ] L2g. The tab "Absolute Schedule" in the Action Center page, only to look at (17 file, section 2). **Part 1, the look:** make `docs/absolute_schedule_sample.html` more attractive, with the view "Absolute vacant batches" (17 file, section 13) as a second tab of the sample, and show it inside the Action Center page (tabs, header, the app's own tokens and looks), 1 hour as the normal case; skills `unslop:unslop` and `frontend-design` (both named by Bathri, 2026-12-30; they must keep the app's tokens and looks), `dataviz`, then `ui-design-review:ui-review`; keep everything it can do and its contrast, letter and number on each strip. Save pictures before and after, show Bathri at the end of the session, do not wait. **Part 2, in the app:** the tab with its own address, links from the student's profile and timetable and Today; loading, empty, error; follows the counters `schedule`, `config`, `students` through `useLiveVersion`; 1440, 768, 390, light, dark, all looks; two open windows; 200 students stay quick (numbers in the 17 file, section 10); measure how long a second window needs to follow, and ask the advisor whether the one shared check (30 seconds, `useLiveVersion.ts`) can be made faster for everybody without waking the server too often. No timer of its own.
  - [ ] L2h. All suites, golden snapshot, docs. Tell Bathri the two numbers (complete fixed weeks, half times needed), ask for the release.
- [ ] **L2. The week, only to look at (the task as Bathri got it).** Tables; the search "fixed weekly times only" for the whole academy; the drawer with heatmap, filters, numbers, coverage and the details (without changing); the five 60-minute places of the engine. Then tell Bathri two numbers from the demo data: how many students get a complete fixed week, how many need a half time. Ask for a yes, then release.
- [ ] **L3. The maker as a trial run:** the four checks (5.8, point 4), merging / splitting / trimming off, every case of 5.3 as a test, compared with the old way, nothing saved. Also the monthly check (section 3): the month the maker makes goes through today's rule checks, and what they find becomes cards in Action Center.
- [ ] **L4. Changing it.** Section 3 (Action Center) and section 4 (everything updates) are tested here for every single change. The changes below the heatmap (17 file, section 5); the switch "Absolute schedule" **in every place of the table in the 17 file, section 14** (Add class, Action Center, Change, Move student, Reschedule, Vacant batches, Waiting list, taking a student out); the Day Planner first moves onto change sets; everything of 5.8, point 5 writes the week; what hangs on Build gets its new place; weights (0.25, 0.50, 0.75) for certain, 17 file, section 15. This is the biggest step: cut it into L4a, L4b … here before starting.
- [ ] **L4v. Absolute vacant batches** (17 file, section 13), right after the week can be changed: choose batch type and level, free times of the fixed week in two colours, copy, add. Today's Vacant batches stays as it is.
- [ ] **L5. The four attendance numbers** (rule 14).
- [ ] **L6. Turn it on for a real month:** only with a yes from Bathri. Removing old parts (section 8, step 5) only after two good months, with a yes of its own.

## 6. Models and effort

(Claude's recommendation, not measured; Bathri chooses with `/model` and `/effort`):

| Step | Model | Effort | Size |
|---|---|---|---|
| J7, J8, J9 release and live test | Opus 5.6 | medium | small |
| L0, L1 design and sample page | Opus 5.6 | high | medium |
| L2 tables, search, heatmap | Opus 5.6 | high | large |
| L3 the maker | Opus 5.6 | xhigh | large |
| L4 changing and the switch | Opus 5.6 | high | very large, several sessions |
| L5 attendance numbers | Opus 5.6 | medium | medium |
| L6 turning it on | Opus 5.6 | high | small |
| Small corrections, texts, running tests again | Sonnet 5.6 | medium | small |

Claude cannot change its own model or effort: Bathri sets them before the prompt is sent. At the end of each session Claude writes the right line into the prompt.

## 7. Findings while building

(date, step, what was found)

- **2026-12-30, L2d (cycle 18):** the bench program of the made-up academy prints an arrow; on Windows it can stop with `UnicodeEncodeError` when its output goes into a file. The test file sets `PYTHONUTF8=1` for it.
- **2026-12-30, L2d (cycle 17), for L2f and L4:** a proposal with `class_key: null` means a new class. When a coach may have several classes at once, two such proposals with the same coach, day and start can mean one class or two. Before an Admin can accept proposals (L4) each new class needs a mark of its own in the answer (for example `new_key`). With one class at a time, the normal case, there is no doubt.
- **2026-12-30, L2d (cycle 17), today's Build, not changed:** with several classes at once, "same level only" and Mixed levels together, today's Build can also let a student one level apart join one of two classes at the same time (`engine/dynamic_scheduler.py:280` asks only for the number of students). Found by reading, not tried. All three settings are not the standard. Correct it only when Bathri asks: it is part of the live engine.
- **2026-12-30, for L2g and L4:** the test "two open windows, every kind of change, how long it takes" cannot be written before there is a page (L2g) and changes (L4). It belongs into the Gemini test file of those two steps, with the table of section 4 as its list. Do not forget it.

- **2026-12-30, L2d (cycle 16):** the search was read against the design before its first run and six more mistakes were found by reading alone (list in L2d). All are corrected and most have a test. None of it was run: the tests can still show others.

- **2026-12-30, L2c2 (cycle 15):** a recording of the golden snapshot also moves the day it was made (16 answers name it). So after a recording compare the old and the new file value by value, never only the number of different answers.

- **2026-12-29, L1 (a):** tables, keys, routes, row rules and 5.8 points 1 to 3 are in the 17 file, sections 8 to 12. `egm-draft` was read and followed, but without its approval question after each section: Bathri decided these points already (plan 7.1, 7.3).
- **2026-12-29, L1 (b):** `docs/absolute_schedule_sample.html` is written (heatmap, filters, numbers, details, ON / OFF, Move, Delete, Add class with the switch, Undo, dark, keyboard), not looked at in a browser. The skill `dataviz` was read for it: the colour stays with the type when the filter changes, every strip also has its letter and number, text is never in the type colour.
- **2026-12-29, L1 (b), cycle 14:** the sample page was tried and completed. Learned for the drawer (L2g): (1) a class whose last student is OFF must stay in the details, otherwise nobody can switch it ON again; (2) after each redraw the keyboard focus must stay where it was; (3) one tab stop for the whole heatmap, arrow keys inside; (4) a time that needs a coach does not count as covered, and its box has a mark; (5) the row "Day, month" follows what the colour shows (students: places a month; free seats: free places a month), only the two numbers at the top always count classes; (6) a switched-off row must not be made pale (contrast), the word OFF says it.
- **2026-12-30, L2a:** what the reviewers found in the code and what follows from it:
  - **A class length of its own for each batch type cannot be saved today** (`20261231230000_not_built_yet.sql` refuses it) and the engine knows one length for the whole academy. So "Individual 1 hour, Group 2 hours" in one academy is drawn and counted right, but not planned. Any one length for the whole academy (30 to 180 minutes) works. To follow it in the engine would be a step of its own. **Bathri was told, 2026-12-30: one length for the academy is enough.**
  - The weekly solver gives whole weekly times, but it can give one too many, mixes levels only when joining a class, and offers no second coach. The search does these three itself.
  - The engine's queue is in memory and joins only waiting tasks: "one search at a time" must be kept by the database.
  - A month that was written must stay visible when a later run fails, and an exception an Admin allowed must be stored, or its card comes back for ever.
  - A monthly number that changes in the middle of a month needs a small dated table of its own in L4.
- **2026-12-30, tests:** golden snapshot and another group of scheduler tests side by side ended with "Memory allocation still failed": too little memory, not a difference. One after the other.
- **2026-12-30, L2b:** the migration was tried only on the in-memory database (12 tests of its own, 97 with the neighbours; it may run twice). Its rewritten functions were compared line by line with the ones before: only the lines of this step differ. The browser side of the start step is `HoursCard.tsx` (now also 180).
- **2026-12-30, L2c, answered by Bathri with yes on the same day, see L2c2:** in the calendar file (`outputs/coach_ics.py`, coach and student download) a class saved with a start time only **ends at its start time**: length zero in the phone's calendar. The mistake is older than task L and is live. The right answer (one class length) is one line, but it changes 12 recorded answers of the golden snapshot, and recording again needs Bathri's yes. So it is left as it was; only the fallback for a time that cannot be read uses the class length now.
- **2026-12-30, L2c, found by the advisor:** a search for free times may step by one class length only after a **free** time. After a taken one it must look again soon, or it misses the free time behind a class (90 minutes, class from 4:30 PM: 6:00 PM was missed). Corrected and tested; the search in L2d must not make the same mistake.

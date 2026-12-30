# Absolute Weekly Schedule: the one file to build it from

**Status 2026-12-30 (cycle 16): L0, L1, L2a, L2b and L2c done, L2c2 (calendar file) built, L2d (the search) corrected, connected and its tests written, but nothing of it has ever run. All on the branch `absolute-week`, nothing is live. Go on at L2d, "What is missing", in section 5. Newest wishes of Bathri: 17 file, sections 2 and 13 to 15.** This file holds the order of work and the progress (section 5). Tick a step here when it is done, and correct "Where we are now" in `HANDOVER.md`.

**Read in this order:** `HANDOVER.md` → this file → `docs/features/17_absolute_weekly_schedule.md` (how it looks: heatmap drawer, slots, numbers, checklist) → `docs/PLAN_absolute_weekly_schedule_2026-12-29.md` (rules 5.2, example month 5.3, points for the builder 5.8, ten answers 7.1, 18 accepted defaults 7.3, both design texts of Bathri).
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
**Skills:** L1 `egm-draft` (read its `SKILL.md`, see the table in task K), `design:accessibility-review` for the sample page; `advisor` before L2 and at the end of each step; `security-review` for L2 and L4; `code-review` before each release.

- [x] **L0. Work on a branch** (2026-12-29: `absolute-week` made from `5e3fd2c`, after the release of task J.) The task was: `absolute-week`, made after the release of task J. Then `main` stays equal to the live site and a small fix can go live any time. Task L comes back to `main` only for a release.
- [x] **L1. Design.** 2026-12-29 (cycle 14): done; Bathri said yes to the look on 2026-12-30. The task was: (a) Finish the tables and functions in the 17 file: weekly class, weekly time with its weeks and from / to date, stored choices, from which state a month was written; settle 5.8, points 1 to 3, first. Code name `weekly_plan`, never "absolute". (b) Make **one sample page** (`docs/absolute_schedule_sample.html`, made-up data) of the heatmap drawer that can be clicked: filter by type, slots of 60, 90 and 120 minutes, numbers of cell / day / week / month, 49 / 50, details below, phone width.
  Show it to Bathri and ask only: "Is the look right?" Go on with L2's tables while waiting.

  **L1 (b), what is left, in this order:**
  - [x] 1. **2026-12-29 (cycle 14): opened, no error in the console.** The task was: Open `docs/absolute_schedule_sample.html` in a real browser (in `docs/`: `python -m http.server 5190 --bind 127.0.0.1`, then `http://127.0.0.1:5190/absolute_schedule_sample.html`; stop the server afterwards). **It was only written and served once (answer 200), never looked at:** expect mistakes, also in the script. No error in the console.
  - [x] 2. **2026-12-29 (cycle 14): every control tried by a program, 655 checks (every class length, filter mix, row size, what the colour shows; numbers counted a second time from the raw data), all right.** The task was: Try everything in it: class length 1 h, 1 h 30, 2 h and mixed; every filter mix; coach, level; colour shows classes / students / free seats; every row size; click a box, a day, a time, a student, "not covered"; ON / OFF; Move; Delete; Add class with the switch ON and OFF; Undo; Find a student; arrow keys. Check by counting that cell, day, row, week and month numbers fit together, that a class is counted once, and that "covered" is right.
  - [x] 3. **2026-12-29 (cycle 14): all added; also "Coach needed", "Which time does it replace?", first day of the week.** The task was: Add what I know is missing in it: a class outside the opening hours gets its own row with the mark (17 file, 11.3; today it falls into the nearest row); change the weeks of a time (every week, 1st, 2nd, 3rd, 4th); change the coach; hide empty rows; 12 or 24 hours. The number of not covered students should be small, about 1 to 3 of 50.
  - [x] 4. **2026-12-29 (cycle 14): 1440, 768, 390, light and dark, zoom 200 %. Lowest contrast 5.28 : 1. Palette: no check fails; orange, green and yellow are below 3 : 1 on white, so the letter and number on each strip must always stay.** The task was: Look at it at 1440, 768 and 390 wide, light and dark. Then `design:accessibility-review` (contrast of numbers on every tint, keyboard, names for screen readers) and correct what it finds. The colours are the app's chart colours 1 to 4; run `validate_palette.js` of the skill `dataviz` for four types, light and dark.
  - [x] 5. **Answered 2026-12-30: yes, and make it still more attractive (L2g, part 1).** Give Bathri the file and ask only: "Is the look right?" Do not wait: go on with L2a.
- [ ] **L2, cut into parts (cycle 13). Do them in this order, commit after each; the full task is in the next point.**
  - [x] L2a. **2026-12-30 (cycle 14): done.** The advisor and three reviewers (`egm-design`, `egm-codebase-details`, `egm-implementation-readiness`) read it; all points are worked into the 17 file, sections 8 to 11. The task was: Call the `advisor` about the design (17 file, sections 8 to 12) before the first table. Correct the design first.
  - [x] L2b. Migration `20261231257000_weekly_plan.sql` (the next free number): the seven tables of 17 file section 8, row security without a policy, no grants for signed-in users, the read function, `weekly_plan_state` with one row, the four functions of a search (17 file, section 10), the counter `weekly_plan`, the limit of the start step from 120 to 180 minutes. The new tables must also be known to *Clear all data* and the Force deletes (`20261227000000_force_delete.sql`, `20261231254200_family_clear_all.sql` show how). Database tests on the in-memory database. **Never run it on the live database without a new yes.** *(Done 2026-12-30: tests in `web/scripts/db/weeklyPlan.test.ts`; not live.)*
  - [x] L2c. The five places in the engine that take 60 minutes when only a start is given: `scheduler/app/engine/coach_availability_service.py:37`, `:137`; `scheduler/app/engine/time_utils.py:66`; `scheduler/app/outputs/attention_issues.py:546`; `scheduler/app/outputs/coach_ics.py:24`. Tests for 90 and 120 minutes; golden snapshot identical. *(Done 2026-12-30, with two more places: the check "coach already teaches" and a coach's free times. In `coach_ics.py` only the fallback; the rest is an open question, section 7.)*
  - [ ] L2c2. **BUILT and recorded 2026-12-30 (cycle 15, commit `4c22f03`), tick it after Gemini's report (the test file is not written yet, see L2d, point 5).** Old and new recording compared value by value: 12 calendar answers differ, 427 end times, each exactly 60 minutes later; 16 more differ only in the day of the recording (24 → 30 December). The recording runs only the configuration of now; the one of before is checked by Gemini. The task was: **Calendar file, allowed by Bathri on 2026-12-30.** In `scheduler/app/outputs/coach_ics.py`, `parse_time_slot`: with a start alone the class ends one class length later (`class_length()`); a tournament with a length of its own (`tournament.duration_minutes`) uses that. Take the note about the known mistake out of the function, put the test for 60, 90 and 120 minutes back into `scheduler/tests/test_class_length_from_start.py`. Then `python -m bench.golden_snapshot`: exactly 12 answers of `api/plans/coach_ics` and `student_ics` may differ in each of the two configurations, and only in `DTEND` (end of tournaments also allowed). Anything else: stop and look. Then record: `python -m bench.golden_snapshot --record --reason "owner 2026-12-30: a class in the calendar file ends one class length after its start"`, run the test alone, line in `docs/DECISIONS.md`. It goes live only with the release of L2, or earlier when Bathri says so.
  - [ ] L2d. The search "fixed weekly times only", exactly as in the 17 file, section 10, "The search", with the order of suggestions of section 14, and second coach (1 / 2 / 3), weights and test cases of section 15 (quota 8 without tournaments first): the new file `scheduler/app/engine_v2/weekly_search.py`, never through `place.py`; one coach first, a second coach only as a proposal (7.3, question 1). It must not change today's Build. Tests with made-up academies; compare with the numbers of plan 3.9.
    **State on 2026-12-30 (cycle 16, stopped by Bathri): the search is written, read against the design, corrected and registered as a task (`scheduler/app/engine_v2/weekly_search.py`, `7db9827`). Its tests are written (`scheduler/tests/test_weekly_search.py`). Both passed only a syntax check: NEITHER HAS EVER RUN. No route starts the task yet (L2f).** What the search does stands at the top of its file.
    **Done in cycle 16:**
    - [x] 1. The mistake with the second coach's part: the second coach is remembered for each student (`covered` = `{student: coach}`), never by a place in a list.
    - [x] 2. The whole file read against the 17 file, sections 10, 14, 15, and against the solver. The advisor read it too. Corrected besides point 1:
      - When the last check (`_checked`) takes a time of the first coach away, the second coach's part would have become a whole weekly time. Now that part goes too, and the student is short.
      - Two tournaments at the same time: when one Sunday fell away, players landed in the other one. Now a tournament is recognised by its id without the date.
      - A proposal could name the wrong class when a coach has several at once: a class keeps its number in a copy (`Week.copy`).
      - A student with an unknown level or batch type is "no data" and now also plays no tournament.
      - The coach a student asked for comes first when a student is completed.
      - `level_from` / `level_to` follow the academy's order of levels, not the number (Level 12 can stand between 2 and 3).
      - With nobody to place, the solver is not asked.
      - Read and left as they are: `_complete` (putting a student back) and `Week.join` for a closed class.
    - [x] 3. Connected: `register_tasks()` in `app/engine_v2/api.py` calls the search's own. The route belongs to L2f.
    **What is missing, in this order:**
    4. **Half done.** The test file is written; read it through once for mistakes of its own (it was only compiled). Its `check` works from the answer and the raw records alone. It covers every case that was asked for, **except** several classes at once for one coach (switch "one class at a time" OFF: `document()` in `tests/test_parallel_classes.py` shows how): add that one.
       **Not started: `scheduler/bench/weekly_week.py`.** Do not build the `busy` academy again by hand (its lists of coaches are mixed twice): use `python -m bench.schedule_quality --make busy --out <outside the repo>/busy.db` and load the file as `run()` does there (`refuse_unsafe`, `throwaway_copy`, `prepare_env` with `BEFORE`, `m.startup_event()`), then call `weekly_search.search` with `m.ACTIVE_DATA` and `m.CURRENT_CONFIG`.
       Two rows: `required_classes` 12 = three weekday times (compare with 89 covered, 107 with a second coach); the same students with 8 and no Sundays built = two weekday times (123 / 124). Print each row twice: with the academy's own limits for the second coach (`cover_max_classes`) and with Bathri's 1 / 2 / 3. Count "covered" from the plan's weeks, not from the search's own score; "with a second coach" = covered + those in `short` with a proposal. Print also seconds (under 60), solver status, `removed_by_check` (must be 0), half times.
    5. Write `docs/GEMINI_TESTS_<date>.md` for L2c2 and L2d together (`docs/GEMINI_TESTS_2026-12-22.md` is an older one to copy the form from) and give Bathri one prompt that points to it. Order: golden snapshot in both configurations (must be identical, never `--record`; about 4 minutes, alone) → `tests/test_class_length_from_start.py` → one run of the search only to see whether it crashes (full error text into the report) → `tests/test_weekly_search.py` → the numbers of the bench. One after the other, because the computer has little memory. Give for each step: folder, exact command, what must come out, what to write down when it does not. Forbidden for Gemini: changing code, `--record`, push, `db:migrate`, `.env`, the live database, `legacy/`. Report file: `docs/fixes/GEMINI_REPORT_<date>.md` (`docs/qa/` is not ours).
    6. Only after Gemini's report, when the numbers are below 89 / 107 / 123 / 124: a pass of its own inside `weekly_search.py` that puts complete students first (CP-SAT over the same month model). Do not touch `cpsat.py`, today's Build uses it.
    **While Gemini tests, go on with L2e** (a file of its own, needs no result of L2d).
    **Decided while writing it:** no golden-hour seats are held in the search (everybody is placed at once); a weekly time needs its weekday free in all four weeks; the solver gets no spare weekly time (`max_slots = k`), so nothing has to be trimmed; the answer has the engine's codes, the server turns them into ids (L2f).
    **Known limit, accepted:** when a batch type starts no class under its smallest size (`block`, not the standard) and one student with fewer weeks leaves a week too small, the whole class is taken out, not only this student. Those students are short and an Admin sees them.
  - [ ] L2e. `web/shared/weeklyPlan.ts`: rows, cells, all numbers, covered (17 file, sections 4 and 11), with unit tests for 30, 60, 90, 120, 180 minutes, mixed lengths, half weeks, own types.
  - [ ] L2f. The routes `GET /api/weekly-plan` and `POST /api/weekly-plan/search` (`auth: 'staff'`), audit row for the search, security tests (a coach is refused, no contact data), `npm run docs:security-matrix`.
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

# Absolute Weekly Schedule: the one file to build it from

**Status 2027-01-01 (cycle 40): L0 to L2 done; L2, the tab only to look at, is LIVE. L3 is cut into L3a to L3f. L3a to L3d are done (run 13: all passed). L3e: a to c done, d written, never started. Go on with L3e, point d (section 5). In a branch as before (`absolute-week`); each later release needs its own yes.** This file holds the order of work and the progress (section 5). Tick a step here when it is done, and correct "Where we are now" in `HANDOVER.md`.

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

### What Bathri decided for task L (never ask again)

- One coach for each student is the aim. A second coach only when it is impossible otherwise: Individual 1 class, Squad 2, Group 3 a month. First Individual, then Squad, then Group.
- A place is found in this order: the student's own times, a free seat in an existing batch (Squad, Group), a new slot with a free coach, else the Admin asks the parent.
- Monthly quota: most academies 8, some 12, some 10, 11 or 15 (then the weightage). Tournaments on or off. The days a week are worked out from that and shown beside the monthly quota.
- Class length: one for the whole academy (1 h, 1 h 30, 2 h); 1 hour is the normal case.
- The Absolute Schedule is a tab in the existing Action Center page. No new page.
- The "Absolute schedule" button is at every change of a class. OFF = compensation class.
- Absolute vacant batches are added (choose batch type and level, green = the coach's preferred time, another colour = ask the coach first, copy the free times). Today's Vacant batches and the monthly scheduler stay.
- The look: the sample page is agreed; the tab must look like it, in the app's own tokens, looks and components. New wishes go into the sample page first. The heatmaps must be easy to read in dark mode too, in every look, also when somebody switches while the page is open: after a change of a colour, check it again in the app.
- Real time: L4 needs a test for Gemini with two open windows, every kind of change, and how long it takes (section 4).
- The golden snapshot is recorded; nobody records it again without a new yes. Putting any part live and turning it on for a real month need a yes each.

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

**How it works today, keep it.** One system: change counters (`public.live_version()`, `web/src/lib/useLiveVersion.ts`) are read right after an own change, on returning to the window, and every 10 seconds while the window is used (30 after a quiet minute, then 2 and 5 minutes). Each screen says which counters it follows. Refresh buttons use `refreshAll()`. **No second system and no own timer in a screen.**
**What "real time" means here:** the window of the person who changes something is right **at once**. Every other open window follows by itself, **within 10 seconds while somebody uses it, 30 after a quiet minute** (since cycle 21) (less often when nobody uses it, then on return). Months are written in the background after the change (the queue of `web/server/core/resync.ts`); until that is ready the page says "updating the month", never old numbers without a word.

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

**Results, the week only to look at (L2g; Gemini in the stand-in, 2026-12-30; seconds after the save).** The old week stayed on the screen every time. Limit: noticed within 12.

| Change in window A | Window B noticed | New week in B |
|---|---|---|
| Level of a student | 8.0 | 14.6 |
| Monthly quota of one student | 8.2 | 14.9 |
| A student's time taken out | 5.9 | 12.5 |
| A new name of a student | no search, right | – |
| Hours of a coach | 0.7 | 7.3 |
| Monthly quota of the academy | 8.1 | 14.6 |
| Class length and step 90 minutes | 6.8 | 13.3 |

**The other changes (L2h; Gemini in the stand-in, 2026-12-30; noticed / new week):** new student 3.8 / 11.5 · coach stopped 9.2 / 16.3 · coach back 8.1 / 15.7 · coach taken out of a level 4.6 / 11.6 · batch type, largest size 6.4 / 14.3 · opening hours 5.1 / 12.7 · tournaments off 8.9 / 16.7 · on again 4.5 / 12.1. All within 12 seconds, the old week stayed every time.

Not proven yet: a break, a student who leaves, holidays, coach leave (the stand-in has no real engine: L4); every change of the fixed week itself (L4).

## 5. The steps

**Each step is done when:** migration (new file, next free number), checks on the server and in the database, page with loading / empty / error states, audit row, Undo where something changes, a security test (a coach is refused), docs, all suites green, the live-update table (section 4) checked with two open windows, golden snapshot identical, a look in a real browser with made-up data (1440, 768 and 390 wide, light and dark).
**Skills:** L1 `egm-draft` (read its `SKILL.md`, see the table in `HANDOVER.md`, section 4), `design:accessibility-review` for the sample page; `advisor` before L2 and at the end of each step; `security-review` for L2 and L4; `code-review` before each release.

- [x] **L0. Work on a branch** (2026-12-29: `absolute-week` made from `5e3fd2c`, after the release of task J.) The task was: `absolute-week`, made after the release of task J. Then `main` stays equal to the live site and a small fix can go live any time. Task L comes back to `main` only for a release.
- [x] **L1. Design.** 2026-12-29 (cycle 14): done; Bathri said yes to the look on 2026-12-30. The task was: (a) Finish the tables and functions in the 17 file: weekly class, weekly time with its weeks and from / to date, stored choices, from which state a month was written; settle 5.8, points 1 to 3, first. Code name `weekly_plan`, never "absolute". (b) Make **one sample page** (`docs/absolute_schedule_sample.html`, made-up data) of the heatmap drawer that can be clicked: filter by type, slots of 60, 90 and 120 minutes, numbers of cell / day / week / month, 49 / 50, details below, phone width.
  Show it to Bathri and ask only: "Is the look right?" Go on with L2's tables while waiting.

  **L1 (b)** is done completely; its points stand in the archive (`docs/HANDOVER_ARCHIVE_2026-12-30.md`).
- [x] **L2, cut into parts.**
  - [x] L2a. **2026-12-30 (cycle 14): done.** The advisor and three reviewers (`egm-design`, `egm-codebase-details`, `egm-implementation-readiness`) read it; all points are worked into the 17 file, sections 8 to 11. The task was: Call the `advisor` about the design (17 file, sections 8 to 12) before the first table. Correct the design first.
  - [x] L2b. Migration `20261231257000_weekly_plan.sql` (the next free number): the seven tables of 17 file section 8, row security without a policy, no grants for signed-in users, the read function, `weekly_plan_state` with one row, the four functions of a search (17 file, section 10), the counter `weekly_plan`, the limit of the start step from 120 to 180 minutes. The new tables must also be known to *Clear all data* and the Force deletes (`20261227000000_force_delete.sql`, `20261231254200_family_clear_all.sql` show how). Database tests on the in-memory database. **Never run it on the live database without a new yes.** *(Done 2026-12-30: tests in `web/scripts/db/weeklyPlan.test.ts`; not live.)*
  - [x] L2c. The five places in the engine that take 60 minutes when only a start is given: `scheduler/app/engine/coach_availability_service.py:37`, `:137`; `scheduler/app/engine/time_utils.py:66`; `scheduler/app/outputs/attention_issues.py:546`; `scheduler/app/outputs/coach_ics.py:24`. Tests for 90 and 120 minutes; golden snapshot identical. *(Done 2026-12-30, with two more places: the check "coach already teaches" and a coach's free times. In `coach_ics.py` only the fallback; the rest is an open question, section 7.)*
  - [x] L2c2. Calendar file: a class ends one class length after its start; golden snapshot recorded for it. *(Done 2026-12-30, `4c22f03`; Gemini: 555 of 555 before and now, 36 tests, 62 neighbours.)*
  - [x] L2d. The search "fixed weekly times only", `scheduler/app/engine_v2/weekly_search.py` (what it does stands at its top), its bench `scheduler/bench/weekly_week.py`, its address `POST /api/v2/weekly-plan/search`. *(Done 2026-12-30; Gemini: 122 tests, all passed. Bench: 12 classes 124 of 130 complete, 126 with a second coach; 8 classes 130 of 130; 10 classes 127. About 2.5 seconds. Better than the plan's 89 / 107 / 123 / 124, so point 6, a pass of its own for complete students, is **not needed**.)*
    Known limit, accepted: with a batch type that starts no class under its smallest size (`block`, not the standard), one student with fewer weeks can take a whole class out. Those students are short and an Admin sees them.
  - [x] L2e. All numbers in `web/shared/weeklyPlan.ts` (`rowsOf`, `cellsOf`, `totalsOf`, `coverageOf`, `monthOf`, `shownClasses`, `summaryOf`, `weekNeed`, `weekNeedText`; types at its top). *(Done 2026-12-30, `f2a478d`; Gemini: types and 16 tests passed.)*
  - [x] L2f. The two routes `GET` and `POST /api/weekly-plan`, the fingerprint, migration `20261231258000_weekly_plan_routes.sql`. *(Done 2026-12-30, `948aaf8`, `4038722`, `491bee3`; Gemini: types, security registry and all 104 tests passed, nothing skipped. `web/` is free again.)* What the page has to do with them: 17 file, section 10, "Built in L2f".
  - [x] L2g part 1, the look. *(Done 2026-12-30, cycle 20: `docs/absolute_schedule_sample.html`, new inside the Action Center page, in the app's own tokens and all seven looks, with the view "Absolute vacant batches". Rules of the look: 17 file, section 10, "The look". Pictures: `docs/samples/absolute_schedule/`.)*
  - [x] L2g part 2, the tab "Absolute Schedule" in the app, only to look at. *(Done 2026-12-30, cycle 24; Gemini: two reports, no failure.)* What was built and why: 17 file, section 10, "Built in L2g part 2" and "The look"; code: `web/src/features/weeklyPlan/`. The view "Absolute vacant batches" is not in it: it is L4v.
  - [x] L2h. *(Done 2026-12-30, cycle 26. Docs, code review, all suites, golden snapshot and KPI gate done; Gemini's report worked in, no failure (cycle 26). Eight small corrections after it: Gemini's short test passed completely. The two numbers are known: section 7.)* All suites, golden snapshot, docs. Tell Bathri the two numbers (complete fixed weeks, half times needed), ask for the release.
- [x] **L2. The week, only to look at.** *(Released 2026-12-30, cycle 27; the numbers: section 7.)*
- [ ] **L3, cut into parts (cycle 28). In this order, one part for each chat, commit after each; nothing of it is saved or seen by coaches and families.** Design: 17 file, section 16.
  - [x] L3a. **The week written on the dates of one month.** *(Done 2026-12-31, cycle 31; Gemini: 133 of 133 new tests, golden snapshot 4 of 4.)* `scheduler/app/engine_v2/weekly_maker.py`, a function that only calculates; nothing calls it. The advisor was asked twice (do not ask again about the design). Its five points: archive, "Moved here in cycle 37". Still needed from them:
    - **How to check types:** syntax with `py_compile` and `pyflakes`. Types without changing Bathri's Python: a venv in the temporary folder with `mypy` in it, then in `scheduler/`: `<venv>/Scripts/python -m mypy --explicit-package-bases --follow-imports=silent --ignore-missing-imports --check-untyped-defs --cache-dir <temporary folder> app/engine_v2/weekly_maker.py tests/test_weekly_maker.py`. pyflakes says two things about the fixture `use` in the test file: normal, the same as in other test files.
    - **Learned in cycle 29, for L3b to L3f:** no file in `scheduler/app` may have a written month in quotes like "20xx-01" (`tests/test_scratch_academy.py`), a batch type's name or letter, or "19:00" / "11:00" as text (`tests/test_fixed_values.py`), not even in a description. A person's date and an app's date must be told apart from a normal ticked date (`_settle_held`). What the outside research recommends and is not tested yet: a class moved over the end of the month (not possible today, on purpose), and a random test of holidays that come and go.
  - [x] L3b. **Sundays, and a seat in another class.** *(Done 2027-01-01, cycle 34, `420ad25`; Gemini's run 11: 170 of 170, golden snapshot 4 of 4.)* What it does and every decision: 17 file, section 16, "Built in L3b". 37 new cases (170 in the file). The advisor was asked; a helper traced the code by hand and found four mistakes, corrected, each with a test.
  - [x] L3c. **The four checks** (plan 5.8, point 4). *(Done 2027-01-01, cycle 36, `be63075`, `af690c8`, `332e7ab`; Gemini's run 12: 82 of 82, golden snapshot 4 of 4.)* (a) and (b) leave out one class or one seat, (c) and (d) let no month out, so the old one stays. What it does and every decision: 17 file, section 16, "Built in L3c"; picture `docs/samples/absolute_schedule/checks.svg`. A made-up academy with every number from 1 to 28, tournaments on and off, is in `scheduler/tests/test_weekly_checks.py`; every month of the maker's tests goes through the checks too.
  - [x] L3d. **The way in: a proposal as one month, as a trial run.** *(Done 2027-01-01, cycle 40; Gemini's run 13: trial 78, maker 198, checks 91, changes 47, neighbours 168, golden snapshot 4 without recording; web types, security 77, routes 35, unit 520, build; six widths: nothing failed.)* Nothing is saved, nothing shows in Action Center. What it does and every decision: 17 file, section 16, from "Decided for L3d" on; picture `docs/samples/absolute_schedule/trial.svg`. Commits: `89ccc60`, `8e8d236`, `f244fa6`, `f1467a4`, `a64f77a`.
  - [ ] L3e. **Side by side with the old way:** who is complete, which times differ; shown in the tab "Absolute Schedule". Numbers from the demo data only after a yes from Bathri. What others do (read in cycle 39, do not research it again): 17 file, section 16, "For L3e". The page must also show `out_of_date` of the proposal.
    Cut by Claude at the end of cycle 39 from what is known; correct it after the advisor. Commit after each point.
    - [x] a) *(Done 2027-01-01, cycle 40: the advisor was asked, every decision stands in the 17 file, section 16, "Decided for L3e". Do not ask again.)* The task was: 17 file, section 16, "For L3e" and "Decided for L3d", and section 10, "The look". Then ask the advisor: what is compared with what, where it is worked out (the engine has both months: `try_month` in `weekly_trial.py` gives the new one with its classes, the old one is the saved month), which names may go out (Admins only), how much fits on the page. Write the decisions into the 17 file, "Decided for L3e".
    - [x] b) Engine. *(Written 2027-01-01, `6c49f62`; syntax and types clean, **never run**.)* `scheduler/app/engine_v2/weekly_compare.py`, called by the task in `weekly_trial.py`; tests `tests/test_weekly_compare.py` (23 cases, new) and `tests/test_weekly_trial.py` (79, one is new, two changed).
    - [x] c) Web server. *(Written 2027-01-01, `4173e42`; types clean, **never run**.)* `comparisonFrom` and `trialResult` in `web/server/core/weeklyPlan.ts`, types at the end of `web/shared/weeklyPlan.ts`, four new tests in `server/lib/weeklyPlanRoutes.test.ts` (39 then), `docs/SECURITY_MATRIX.md` is renewed.
    - [ ] d) **GO ON HERE.** The stand-in knows the trial run: written (`7c860e6`), types clean, **never started**. Left: start it (`cd web && npx tsx scripts/stand-in.ts`), sign in as `zz_owner`, let a search finish, then in the browser's console `POST /api/weekly-plan/trial {month}` and `GET …/trial/:id`: 200 with `side_by_side`, no code of a student in it. Once each with `/__trial?is=same`, `refused`, `unbuilt`, and `/__engine?is=slow`, `fail`, `sleep`, `restart`. Correct it, tick, commit. It can be done together with e).
    - [ ] e) **The page. Nothing of it is written.** First read: 17 file, section 16, "Decided for L3e", "Built for L3e", "How others lay out such a page", and section 10, "The look". Then, in this order:
      1. `web/src/features/weeklyPlan/trialLogic.ts`, without React and without `display.ts`: the four groups (`loses > 0`; still short: `new < number`; changed: any pair that is not `same` or `sunday_coach`; unchanged), the next step of the page (wait, ask again, rest), when a report is old (`out_of_date`, `report.plan` is not the newest proposal's id, or a counter has moved since), words for `why`, for the warnings and for each difference.
      2. `web/src/features/weeklyPlan/useTrial.ts`: start, ask every 3 seconds and only after the last answer, a lost request goes on (`repeatIn` in `logic.ts`), 503 and 504 = waking up (as in `useWeeklyPlan.ts`), 404 = forgotten, 409 `no_proposal` / `proposal_old`, failed, refused. Follows `students`, `config`, `schedule`, `accounts` only to mark the report as old. Called in `WeeklySection` above the views, so the report stays when the view changes.
      3. `web/src/features/weeklyPlan/TrialView.tsx` and a switch "Fixed week" / "Try as a month" under the notes in `WeeklySection.tsx`; in the address `w_view`, and that name into the list in `web/src/features/schedule/ActionCenter.tsx:123`. Month: this one or the next (usual: the next; for this one "made as if nothing were held"). Names from `data.students` and `data.coaches` as in `WeekDetails.tsx`. Order on the page: old or not, totals of both sides with zeros, rules of both months (and what was left out of the new one), who loses, still short, changed, button "Show n unchanged", not compared, when the old month was built and whether it is published.
      4. States: nothing tried yet, waiting behind a search, running, refused, failed, forgotten, waking up, lost request, never built, no difference at all. No rights and no proposal are there already. Styles begin with `wk-`, only tokens.
      5. Tests `web/server/lib/weeklyPlanTrial.test.ts` (new) for everything in `trialLogic.ts`.
      6. Look at it in the stand-in at 1440, 768 and 390, light and dark, every state once; types; then tick and commit.
    - [ ] f) 17 file ("Built for L3e, the page") and the top of `WeeklySection.tsx`; `archify`: a picture `docs/samples/absolute_schedule/side_by_side.svg`; one helper traces b) and c) by hand; then Gemini's file `docs/GEMINI_TESTS_<date>_RUN14.md` after the pattern of run 13: engine compare 23, trial 79, maker 198, checks 91, changes 47, neighbours 168, golden snapshot 4 without recording; web types, routes 39, security 77, unit 524 and the new page tests, build; the page in the stand-in, every state and three widths. Two helpers read it (`egm:egm-comprehension`, `egm:egm-implementation-readiness`), the advisor at the end. Then stop: L3f is a chat of its own.
    - [ ] g) Only after a yes from Bathri: one trial run with the demo data; then set the limits of the warnings again (`MUCH_LEFT_OUT`, `MUCH_DIFFERENT` in `weekly_trial.py`).
  - [ ] L3f. The view `scheduler.weekly_plan` (migration `20261231260000`; `259000` is taken by the corrections of run 9), all suites by Gemini, docs. Then ask Bathri about a release.
- [ ] **L3, the task as it was written:** the four checks (5.8, point 4), merging / splitting / trimming off, every case of 5.3 as a test, compared with the old way, nothing saved. Also the monthly check (section 3): the month the maker makes goes through today's rule checks, and what they find becomes cards in Action Center.
- [ ] **L4. Changing it.** **The migration that first saves choices must add the column `nr` to `weekly_choices`** (the order in which they were made; 17 file, section 16, "Decided in cycle 30"): without it an Admin's decision can fall out in the next run. Section 3 (Action Center) and section 4 (everything updates) are tested here for every single change. The changes below the heatmap (17 file, section 5); the switch "Absolute schedule" **in every place of the table in the 17 file, section 14** (Add class, Action Center, Change, Move student, Reschedule, Vacant batches, Waiting list, taking a student out); the Day Planner first moves onto change sets; everything of 5.8, point 5 writes the week; what hangs on Build gets its new place; weights (0.25, 0.50, 0.75) for certain, 17 file, section 15. This is the biggest step: cut it into L4a, L4b … here before starting.
- [ ] **L4v. Absolute vacant batches** (17 file, section 13), right after the week can be changed: choose batch type and level, free times of the fixed week in two colours, copy, add. Today's Vacant batches stays as it is. How it looks and what not to do: 17 file, section 10, "The look", points 6, 7 and 10; tried in the sample page.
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

(date, step, what was found; older ones: the archive, "Findings of L1 to L2g" and "… L1 (b) to L2h": read the L1 (b) one again before L4; "Moved here in cycle 40": how to stop or shorten a long search, and a small finding about today's Build)

- **2027-01-01, for L4, found by a helper in older code, read but not tried (cycle 39):** (1) a compensation class that is moved into **another month** is saved there as an ordinary added class without `compensation_for` (`routers/clevermate.py`, `_build_move`, takes only `batch_name` and `tournament` along): the trial run then sets it aside. Look whether the compensation case on the live site loses its class too. (2) Two older ways save `add_student` without the class id (`app/main.py`, about line 1313; `routers/schedule.py`, about line 762): for a `wk:` class it would count as a change of the old plan.
- **2027-01-01, open for L4, decide before a substitute can be saved (cycle 39):** (1) the substitute of a class that was **moved** cannot come: today the students then get that date one by one with the usual coach. This does not fit the rule "the app never goes back to the usual coach by itself". (2) A substitute on a recorded break is accepted on a normal date and refused on a moved one.
- **2027-01-01, for L4, found while building the substitute (cycle 37):** (1) a saved move of a class also saves its students of that day (`after.student_ids`). Put on a month that was written again, it throws out who joined later. Tournaments are protected (`engine/effective_schedule_service.py`, "A tournament's players come from the month as it is built now"); `wk:` classes need the same. (2) When a leave is taken back, ask the Admin whether its substitutes go too; by itself they stay. (3) Another time on the same day is a person's `other_date` with the same day, no substitute.
- **2026-12-30, L2 live (cycle 27), the first two searches on the live site:** 32 seconds from start to end right after the release (12 of them the search), 15 seconds the second time (13 the search). So not slower than Bathri's computer (18). 39 of 52 covered, 0 half times, 86 classes a week, 344 a month (81 and 324 on the computer: the solver is stopped by the clock, so the number of classes can differ from run to run; the covered students did not). Setting Individual = 1 changed none of these numbers.
- **2026-12-30, L2h, the two numbers from the demo data** (Bathri's yes in the chat, read once, read-only, copy deleted): **39 of 52 students (75 %) get a complete fixed week, all with one coach. Nobody needs a half time.** The other 13 all have the same reason, `no_time`: their own times give too few days a week for their number (50 students have 12 a month, 2 have 8; tournaments on). No coach is missing and no class is full; a second coach helps nobody. 81 classes a week, 324 a month. Solver "feasible", so not proven to be the best possible. **The search took 18 seconds** on Bathri's computer; not measured on the live server.
- **2026-12-31, for L4, solved (cycle 32):** a page whose load failed once stayed old until the next change; Gemini saw it on Today. Now the shared check repeats it for every page (`web/src/lib/missedReloads.ts`). Left for L4: `useWeeklyPlan.ts` has its own five repeats beside it; one of the two is enough.
- **2026-12-31, for L4 and L4v, from Gemini's run 9** (`docs/fixes/GEMINI_REPORT_2026-12-31_BIG.md`): tables B and C (sections 3 and 4) list every place that changes a class and how fast other windows follow; section 5, step 6 has eight wishes. The useful ones: "Move / Edit / Add class here" as buttons of their own in Details; clashes, free seats and the student's times shown **before** confirming; the students "not covered" as a filter beside the grid; Details filtered by coach and level; undo and a draft before it counts; classes of each coach beside the grid; "Updating…" as soon as a change is seen; what is different from the current week. Ask Bathri only where they contradict section 2.
- **2026-12-31, for L4:** a form that changes a class sends only what was changed and what it was before, and the database compares under the row's lock: the pattern is `student_save_checked` (migration `20261231259000`) with `web/src/features/students/studentChanges.ts`. A batch's student list (`BatchesPage.tsx`) still overwrites silently.
- **2026-12-30, for L4v:** a chosen time must be checked once more before saving, and the text to copy has days and times only. Both are tried in the sample (`doFree`, `freeText`).
- **2026-12-30, L2d (cycle 17), for L2f and L4:** a proposal with `class_key: null` means a new class. When a coach may have several classes at once, two such proposals with the same coach, day and start can mean one class or two. Before an Admin can accept proposals (L4) each new class needs a mark of its own in the answer (for example `new_key`). With one class at a time, the normal case, there is no doubt.
- **2026-12-30, for L2g and L4:** the test "two open windows, every kind of change, how long it takes" cannot be written before there is a page (L2g) and changes (L4). It belongs into the Gemini test file of those two steps, with the table of section 4 as its list. Do not forget it.
- **2026-12-30, L2a:** what the reviewers found in the code and what follows from it:
  - **A class length of its own for each batch type cannot be saved today** (`20261231230000_not_built_yet.sql` refuses it) and the engine knows one length for the whole academy. So "Individual 1 hour, Group 2 hours" in one academy is drawn and counted right, but not planned. Any one length for the whole academy (30 to 180 minutes) works. To follow it in the engine would be a step of its own. **Bathri was told, 2026-12-30: one length for the academy is enough.**
  - The weekly solver gives whole weekly times, but it can give one too many, mixes levels only when joining a class, and offers no second coach. The search does these three itself.
  - The engine's queue is in memory and joins only waiting tasks: "one search at a time" must be kept by the database.
  - A month that was written must stay visible when a later run fails, and an exception an Admin allowed must be stored, or its card comes back for ever.
  - A monthly number that changes in the middle of a month needs a small dated table of its own in L4.

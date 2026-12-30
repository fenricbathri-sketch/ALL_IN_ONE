# Absolute Weekly Schedule: the one file to build it from

**Status 2026-12-30 (cycle 26): L0 to L2g done, all suites tested by Gemini without a failure; the two numbers are known (39 of 52 complete, 0 half times); L2h waits only for Gemini's short test of eight small corrections. All on the branch `absolute-week`, nothing is live. Next: `HANDOVER.md`, section 4, point 2.** This file holds the order of work and the progress (section 5). Tick a step here when it is done, and correct "Where we are now" in `HANDOVER.md`.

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
- [ ] **L2, cut into parts (cycle 13). Do them in this order, commit after each; the full task is in the next point.**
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
  - [ ] L2h. *(Docs, code review, all suites, golden snapshot and KPI gate done; Gemini's report worked in, no failure (cycle 26). Open: Gemini's short test of eight small corrections (`docs/GEMINI_TESTS_2026-12-30_L2h2.md`). The two numbers are known: section 7.)* All suites, golden snapshot, docs. Tell Bathri the two numbers (complete fixed weeks, half times needed), ask for the release.
- [ ] **L2. The week, only to look at (the task as Bathri got it).** Tables; the search "fixed weekly times only" for the whole academy; the drawer with heatmap, filters, numbers, coverage and the details (without changing); the five 60-minute places of the engine. Then tell Bathri two numbers from the demo data: how many students get a complete fixed week, how many need a half time. Ask for a yes, then release.
- [ ] **L3. The maker as a trial run:** the four checks (5.8, point 4), merging / splitting / trimming off, every case of 5.3 as a test, compared with the old way, nothing saved. Also the monthly check (section 3): the month the maker makes goes through today's rule checks, and what they find becomes cards in Action Center.
- [ ] **L4. Changing it.** Section 3 (Action Center) and section 4 (everything updates) are tested here for every single change. The changes below the heatmap (17 file, section 5); the switch "Absolute schedule" **in every place of the table in the 17 file, section 14** (Add class, Action Center, Change, Move student, Reschedule, Vacant batches, Waiting list, taking a student out); the Day Planner first moves onto change sets; everything of 5.8, point 5 writes the week; what hangs on Build gets its new place; weights (0.25, 0.50, 0.75) for certain, 17 file, section 15. This is the biggest step: cut it into L4a, L4b … here before starting.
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

(date, step, what was found; older ones: the archive, "Findings of L1 to L2g")

- **2026-12-30, L2h, the two numbers from the demo data** (Bathri's yes in the chat, read once, read-only, copy deleted): **39 of 52 students (75 %) get a complete fixed week, all with one coach. Nobody needs a half time.** The other 13 all have the same reason, `no_time`: their own times give too few days a week for their number (50 students have 12 a month, 2 have 8; tournaments on). No coach is missing and no class is full; a second coach helps nobody. 81 classes a week, 324 a month. Solver "feasible", so not proven to be the best possible. **The search took 18 seconds** on Bathri's computer; not measured on the live server.

- **2026-12-30, L2h (cycle 26), Gemini's report worked in** (`docs/fixes/GEMINI_REPORT_2026-12-30_L2h.md`; its numbers compared with its own logs, all right):
  - No failure. Skipped tests are explained: the two "Postgres mode only" ran in the Postgres part, the 12 there read an empty SQLite database. So nothing had to be compared with `main`.
  - Database part 2 ran out of memory once with three files side by side, then 218 of 218 one by one: the computer, not the app.
  - "T still in the legend with tournaments off" was a mistake of the test script (it found any text that ends in T). Looked at in the stand-in: off = no T, on = T.
  - **Not proven:** coming back to the window with a real mouse click after the last repeat (section 9 B of the test file). It needs the real mouse of this computer. Only imitated in cycle 24, there it worked; "Search again" helps in any case. It does not stop the release.
  - The order of the release as a picture: `docs/samples/absolute_schedule/release_order.svg`.
  - **Eight small corrections on the page** (`3f87869`; a helper read the files left out in cycle 25, each point was checked in the code, then seen in the stand-in): letters of batch types were cut off in narrow boxes (measured: 11 px hidden at 470 px, now nothing, also with 8 types); a filter made a box say "open, no class" although the filter hid one; the keyboard focus was lost after a name in "not covered"; Alt + Left did not go back; a screen reader did not hear a student's batch type; false gaps between rows when a window has its own longer step; "not in the proposal yet" for a student who is in it; "5 of 5 seats" above six names. The last three were not seen in the browser, only covered by unit tests.
  - Left as it is: "not open" is written only when the class has a row of its own; otherwise the tooltip says it, as in the agreed sample.
  - **Small research about the long search (38 s), for the time before the release and for L4, nothing built:** a CP-SAT run can be stopped from another thread (`stop_search`, about 0.01 s in a small trial) and lets other Python work go on meanwhile. Order to try, cheapest first: one shared time budget for both runs of the solver; wait a moment after a change and search only for the newest data; a queue with priorities that stops the preview for urgent work; a program of its own only when that is not enough. Repeatable answers need one worker and a *deterministic* limit; a result cut off by the clock is not repeatable. Sources: OR-Tools `sat_parameters.proto`, `cp_model.py`, `cp_model_helper.cc`. Decide after the seconds of the demo data are known.
- **2026-12-30, L2h (cycle 25):**
  - **The two numbers:** `cd scheduler && python -m bench.weekly_demo --env-file ../web/.env` (`scheduler/bench/weekly_demo.py`). It copies the engine's data in a read-only transaction, runs the new search on the copy, prints only numbers and deletes the copy. The engine itself was not pointed at the live database, because its start could write. It stops when the configuration or the number of people does not agree. Tried on a made-up academy only.
  - **How long a search takes:** 38 seconds for 67 made-up students on Bathri's computer, when some students stay short (the solver then uses its full time, twice). The bench took 2.5. Look at the seconds of the demo data before the release: the engine has one worker (`engine_queue.py`), so a task in its queue waits while a search runs, and the page starts a search by itself after each change of data. The stand-in answers after a fixed 4 seconds: the times "new week" in section 4 say nothing about the real engine, only "noticed" does.
  - **Code review before the release** (`main...HEAD`): nothing that must be corrected. Read: the engine, both migrations, the server, the shared numbers, the page's logic. `WeekHeat.tsx`, `WeekDetails.tsx`, `parts.tsx` and the CSS were not read again (tested in L2g).

- **2026-12-30, L2g part 2 (cycle 24), Gemini's report worked in:** everything passed. Behind one remark ("Too many requests", then it recovered) was a real mistake, tried in the stand-in: when a load or an automatic search was refused or lost while no search ran, the window stayed on the old week until a click. Corrected, only on this page: `web/src/features/weeklyPlan/useWeeklyPlan.ts`, how it works: 17 file, "Built in L2g part 2". Tried after the correction: a load refused once, a search refused once, the connection cut twice, refused every time, a failing engine (one search, no circle), somebody who comes back after the last repeat, a click while a repeat waits, access removed during a search (before: it asked for ever). The first version of "coming back" did not work; found by trying it and by the reviewer who compared the test file with the code. A small research (SWR, TanStack Query, AWS, Google) says the same: keep the old data, wait longer each time, stop, start again when somebody comes back.
  - The other remarks are right as they are: 9:00, 10:00 and 11:00 AM with 90 minutes are Sunday's tournament times; "read 0 of unknown rows" comes from the stand-in, which sends no number of rows for functions; a search somebody asks for by a click may pop up in other windows.
- **2026-12-30, for L4, found by reading, not tried:** the other pages have the same gap. The shared check (`useLiveVersion.ts`, `check`) remembers the new counters before the pages have loaded, so a page whose load fails at that moment stays old until the next change or Refresh. "Everything updates everywhere" needs one repeat for all pages there, not one in each page.

- **2026-12-30, L2g part 2 (cycle 23), corrected, tests still to run:**
  - Only a `GET` saves the engine's answer. When the load right after the question failed, the window stopped asking and the search stood on "running" until somebody clicked. Now it goes on asking (tried: the load was cut off once, the new week came by itself).
  - A window that met another window's search could rest on "out of date", because that search may have had older data. Now one more automatic search is allowed after it; the server refuses the same data.
  - "Within 10 seconds" was not true after a check on focus or after an own save: up to 19 s. Now 10.4 s measured.
  - The stand-in sent dates with a time of day; the Break form ended in an empty page there. Not a mistake of the app.
  - The jump to "Schedule issues": the code changes the address only after a click. A click on the open tab "Action Center" at the top does it, the same in every section. Left as it is; Gemini watches for it.
  - **Two windows, tried once by Claude** (seconds after the save: noticed / new week): level 3.0 / 9.6 and 6.3 / 12.9; own monthly quota 1.2 / 7.8; a student's time taken out 10.1 / 16.8; coach hours 0.9 / 7.5; academy's quota 7.9 / 14.5; class length 90 minutes 8.8 / 15.5; a new name: no search, right. Gemini's table comes into section 4.

- **2026-12-30, L2g part 2 (cycle 21):** in the dark sample 1, 2 and 3 classes had almost the same colour, and closed boxes looked like empty ones. Now four fixed steps, brighter = more in dark, dark numbers on the last one. The grey of tournaments was too weak in the High contrast look (3.8 : 1), corrected (5.5 : 1).
- **2026-12-30, L2g part 2:** the keys of the Action Center (Enter = use the best fix, U = undo) also worked while another section was open, on a list nobody saw. Enter on a box of the heatmap could have opened a plan. Now they work only while "All plans" is on the screen.
- **2026-12-30, L2g part 2:** "out of date" does not always mean that a new search runs (data changed and changed back, or the last search failed). The page says "is being searched" only when a search really runs, else it offers "Search again".

- **2026-12-30, for L4v:** a chosen time must be checked once more before saving, and the text to copy has days and times only. Both are tried in the sample (`doFree`, `freeText`).

- **2026-12-30, bench (cycle 19), tell Bathri with the release:** in the made-up, very busy academy 95 % (three weekday times) and 100 % (two) of the students get a complete fixed week, all but a few with one coach. The two numbers from the **demo data** are still open (L2h). With three times six students stay short, because their coaches are full (`no_seat`); for two of them a second coach helps.
- **2026-12-30, L2f (cycle 19):** a search row is written only after the engine has answered once. A sleeping engine would otherwise use up the one automatic search for this data.

- **2026-12-30, L2d (cycle 18):** the bench program of the made-up academy prints an arrow; on Windows it can stop with `UnicodeEncodeError` when its output goes into a file. The test file sets `PYTHONUTF8=1` for it.
- **2026-12-30, L2d (cycle 17), for L2f and L4:** a proposal with `class_key: null` means a new class. When a coach may have several classes at once, two such proposals with the same coach, day and start can mean one class or two. Before an Admin can accept proposals (L4) each new class needs a mark of its own in the answer (for example `new_key`). With one class at a time, the normal case, there is no doubt.
- **2026-12-30, L2d (cycle 17), today's Build, not changed:** with several classes at once, "same level only" and Mixed levels together, today's Build can also let a student one level apart join one of two classes at the same time (`engine/dynamic_scheduler.py:280` asks only for the number of students). Found by reading, not tried. All three settings are not the standard. Correct it only when Bathri asks: it is part of the live engine.
- **2026-12-30, for L2g and L4:** the test "two open windows, every kind of change, how long it takes" cannot be written before there is a page (L2g) and changes (L4). It belongs into the Gemini test file of those two steps, with the table of section 4 as its list. Do not forget it.

- **2026-12-29, L1 (b), cycle 14:** the sample page was tried and completed. Learned for the drawer (L2g): (1) a class whose last student is OFF must stay in the details, otherwise nobody can switch it ON again; (2) after each redraw the keyboard focus must stay where it was; (3) one tab stop for the whole heatmap, arrow keys inside; (4) a time that needs a coach does not count as covered, and its box has a mark; (5) the row "Day, month" follows what the colour shows (students: places a month; free seats: free places a month), only the two numbers at the top always count classes; (6) a switched-off row must not be made pale (contrast), the word OFF says it.
- **2026-12-30, L2a:** what the reviewers found in the code and what follows from it:
  - **A class length of its own for each batch type cannot be saved today** (`20261231230000_not_built_yet.sql` refuses it) and the engine knows one length for the whole academy. So "Individual 1 hour, Group 2 hours" in one academy is drawn and counted right, but not planned. Any one length for the whole academy (30 to 180 minutes) works. To follow it in the engine would be a step of its own. **Bathri was told, 2026-12-30: one length for the academy is enough.**
  - The weekly solver gives whole weekly times, but it can give one too many, mixes levels only when joining a class, and offers no second coach. The search does these three itself.
  - The engine's queue is in memory and joins only waiting tasks: "one search at a time" must be kept by the database.
  - A month that was written must stay visible when a later run fails, and an exception an Admin allowed must be stored, or its card comes back for ever.
  - A monthly number that changes in the middle of a month needs a small dated table of its own in L4.
- **2026-12-30, L2c, found by the advisor:** a search for free times may step by one class length only after a **free** time. After a taken one it must look again soon, or it misses the free time behind a class (90 minutes, class from 4:30 PM: 6:00 PM was missed). Corrected and tested; the search in L2d must not make the same mistake.

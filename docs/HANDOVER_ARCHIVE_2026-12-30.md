# Handover archive, 2026-12-30

Finished work, moved here word for word from `HANDOVER.md` and `ABSOLUTE_WEEKLY_SCHEDULE.md` in cycle 18, because those two are read completely at the start of every session and had become too long. **Do not read this file at the start.** Search in it when a question about older work comes up (what was tested, how it was released, why something was decided).

# From HANDOVER.md

## 3. What is done

State on 2026-12-29 (cycle 13): last code commit `19e82f1`, live. `main` on both GitHub copies: `79f54c5` (web and engine). Live database: all migrations up to `20261231256000`. Newer commits on local `main` change only documents. The branch `absolute-week` has the first code of task L since 2026-12-30: `40f1732` (migration `20261231257000`, **not live**) `611c6b3` (class length in the engine), `4c22f03` (calendar file, golden snapshot recorded) and the search: first version `504a17a`, corrected and registered as a task `7db9827`, its tests `34eec3c`, one more correction in cycle 17 (`Week.can_join`, the commit after `9ed3866`) (none of this has ever run, no route starts it); nothing of it is pushed. **The tests named next were run before `4c22f03`;** after it only the old and new recording were compared. **Tests on this branch, 2026-12-30:** types, offline security 77, unit 439, all 83 database test files (97 + 452 tests), golden snapshot identical, 48 affected engine test files (875 passed, 1 skipped); after them one line in `coach_availability_service.py` was corrected, and only the new test file, the coach-availability files (112 passed) and the golden snapshot were run again. Not run: the other engine test files, KPI gate, contrast, build, live security test (all of them belong to L2h).

| # | Work | Commit | State |
|---|---|---|---|
| 1 | Family app + family code merged from `origin/family-app`: the same 6 commits, last one `e2ceda6`, no squash | `e2ceda6` | live |
| 2 | Live database: `20261231254000`, `254100`, `254200` applied after a clean dry run (18 new empty tables, no existing row changed) | | live |
| 3 | `FAMILY_TOKEN_PEPPER` set by Bathri in Railway. `/api/family/v1/meta` answers `success: true`; the made-up code `CLEV-AAAA-AAAA` gets 401 | | live |
| 4 | Docs: Clevermate goes first and is the main place for the family server and staff screens | `fffde60`, `9d5fd20`, `a895bf6` | done |
| 5 | "No access" no longer flashes while a page loads (before: 6 of 10 reloads; after: 0 of 13) | `4422cc9` | live |
| 6 | **My coaching** menu for Admin + Coach and Super Admin + Coach: My classes (Finish class, Log a class), My workspace, My students, My schedule, My requests; own classes and students only. Tab titles for the family pages | `cd7a031` | live |
| 7 | Live test of My coaching and the family app (tasks A and B): all passed, three wrong texts found | | done |
| 8 | Those three texts fixed, with a test; migration `20261231255000_account_delete_message.sql` (a message only) | `80bb939` | live |
| 9 | Finish class on a scheduled class tested on the live site as Admin + Coach (task E) | | done |
| 10 | Bug found by it and fixed: **Edit** of a waiting class opened blank (absent student ticked again, homework, note and syllabus empty), and Submit saved that over the real one. It now opens with what was submitted; when that cannot be loaded, Submit is blocked. No migration | `c90869a`, `e205315` | live |
| 11 | Workspace follows the account type (Bathri, 2026-12-29). It already did since row 6; two gaps closed: a coaching switch the database did not save was reported as done, and a plain Admin saw "My requests waiting" on Today with a link they may not open. No migration | `e062ddb` | live |
| 12 | Nothing behind a card may be seen (task H): one shared layer `web/src/components/ui/Overlay.tsx` for every box, full colour, page behind locked; the browser's yes/no boxes became the app's; Back on a phone returns to the old place; the offline message shows above a box. No migration | `251c926`, `dd76f2d` | live |
| 13 | Change role says what happens to classes when coaching stops (task G) | `bb11a17` | live |
| 14 | **Monthly quota per batch type**, tournament switch per type, own number per student (task J); migration `20261231256000_monthly_quota_scope.sql` | `1156c3c`, `e964989`, `19e82f1` | live |

**Tests of the last version (`dd76f2d`), all run again on 2026-12-29 (cycle 6), all pass:** type check, 77 offline security checks, 438 unit tests, 526 database tests,
1337 scheduler tests (2 skipped), contrast check. The live page files are identical to the tested build; `/api/health` 200 and the family address answers.
Since then (cycle 7) no app code changed. New: `scripts/db/lastSuperAdmin.test.ts` (3 database tests), pass; type check passes; the other suites were not run again.
**The live part of `npm run test:security` ran on 2026-12-29: 316 passed, 0 failed**, 9 skipped because they need the deletion PIN (those pass on the stand-in of section 5 with a made-up PIN). Without a server on port 3000 that
command ends with an error; that is not a fault of the app.

**Tested on 2026-12-29, the boxes (task H), in a real browser with made-up data (section 5, "Testing without live data"):**
- 18 boxes at 1440 wide in light, 12 at 390 in dark, 5 at 768, and one box in each of the other five looks: full colour, whole window covered, the page not reachable and not moving
  (wheel, keys, finger), same place after closing. Before the change the page behind moved by up to 1127 pixels.
- Two boxes: Escape closes only the top one, typed text stays. Saving, toasts above a box, printing the Dispatch text, the phone menu with Back: all work.
- The "Forgot" card is most likely "Settings PIN needed" (Coaches → Create / Edit account while Settings is locked): the only box of the app with "Forgot PIN?" in it. The PIN screen
  of a locked page is a page, not a box: menu and header stay, no data of the page shows. A browser's own password box cannot be changed by the app.
- **Live site after the release:** Add student at 1440 and 390, search, phone menu: the same result, no new console errors. The "Forgot" card not there, because the Settings lock is off.
- **Not tested:** a real iPhone or Android phone (Safari on iPhone has known faults with locking a page; there is a second guard for it in the code).

**Tested on the live site on 2026-12-28, with `zz_test_` records:**
- **My coaching** as a real Admin + Coach: first sign-in and new password, the menu, all five pages (also at phone width), Log a class,
  "Pending approval", Approve by the Super Admin, the count going up, Withdraw, only its own student and requests. Approving its own request: 403.
- **Family app:** code, sign-in, consent (403 before it), home, profile, attendance, homework, syllabus, events, alerts, leave notice
  (sent twice = one), token refresh, sign out, new code (the old one stops), account deletion and Delete now,
  the web deletion form and closing its request. With the family off, or the app's switch off, sign-in and an open session are refused.
- **Staff side:** answer to a leave notice, a message, an achievement with a picture (preview, publish, take down, delete), app settings.
- **Refused as it should be:** another family's child 404, a student's internal id 404, a staff sign-in on family routes 401, a family token on staff
  routes 401. No admin note and no internal id of a student or coach in 47 answers, and no field for fees (no fee record was made to look for).

**Tested on 2026-12-29 with `zz_test_` records:**
- **Live site, Admin + Coach:** a scheduled class shows in My classes with Finish class; one student unticked; Pending approval; the approver sees
  "1 absent" and the coach's note; approved; the present student +1, the absent one 0 and one open case under Action Center → Absences; no button any
  more after the approval; Cancel of the case; Reverse.
- **The fixed Edit:** the local app (`npm run dev`) with the same test records: opens as submitted, saves a change, and the blocked / Try again case.
- **Super Admin + Coach:** the same path in the in-memory database (a permanent test) and on the live site (task I3), without the approval.
- The class was one row put straight into `class_sessions`, shaped as publishing writes it, because **no month is published** on the live site.
  Publishing itself was not tested there.

**Tested on 2026-12-29, the workspace by account type:**
- **In the browser** (the local app with the new code, the live database, account `zz_test_h8kf8`, its window left open): Admin + Coach has My coaching with
  all five pages. Changed to Admin: the menu went by itself after 40 seconds, the open workspace page closed ("for accounts with the Coach role"), no "My requests waiting" on
  Today. Changed back to Admin + Coach: the menu came back after 6 seconds, with the 5 old classes.
- **By a permanent test** (`web/server/lib/accountTypes.test.ts`, the real route with a stand-in database): new accounts of all five types; Admin ↔ Admin + Coach; Super Admin ↔
  Super Admin + Coach; Admin + Coach ↔ Super Admin + Coach; Coach → Admin; name and coach profile kept, nothing deleted, the published months asked to follow.
- **Super Admin + Coach** in a browser on the live site: task I3. Super Admin without Coach: Bathri's kind of account, used in every live test.

**Tested on the live site on 2026-12-29 after the release of task J (J8), with `zz_test_` students:** switch OFF with 8 / 10 / 6 and tournaments off for Individual; the form fills 8 / 10 / 6, a typed 5 stays;
February 2027 built as a draft: of 56 students nobody above their number, own number 5 = exactly 5, no Individual in a tournament, nobody twice on one day; Attendance of February shows the same numbers; the old
settings taken back through History (version 14, saved as 16) and compared value by value; no console errors.

**Not tested yet:** Publish on the live site (left to Bathri); real phones; phone notifications.

---


## 4. What to do next, in this order

**Open: task L.** Tasks J, K and all other tasks in this section are done.

### Task K (Bathri, 2026-12-29): Absolute Weekly Schedule, thinking. DONE

**What Bathri asked:** read their two design texts, compare them with today's scheduler, check the logic and tell them an opinion. In their words: "just think and check. same dont build anything until
get my permission to build."

**Read first, completely:** `docs/PLAN_absolute_weekly_schedule_2026-12-29.md`, called "the plan file" below. It has both texts word for word (appendix), everything found so far with file and line, the first opinion, the corrections,
**Bathri's ten decisions (section 7.1)**, what is still open with a default each (7.3), the answers of K1 (3.7), K3 (3.8) and K2 (9.1).

**Allowed:** reading code and documents; writing the plan file, this file and the files named in the steps; the skills and helper agents named below (Bathri asked for them). **Not allowed:** any change in `web/`, `scheduler/`, a database, a
setting or the live site; a push; starting task J. No test run is needed, because no code changes.

- [x] **K0. First reading, first opinion.** 2026-12-29: engine, solver, tournaments, quota and attendance read. Found: three separate causes of the "random" days, which changes the next month remembers and which it forgets, what is missing for
  the "Absolute" switch. First opinion: the idea fits, with corrections. The advisor was asked once (about these findings, not about a final opinion). Stopped here by Bathri.
- [x] **K0b. The doubts first.** 2026-12-29: ten asked, all ten answered by Bathri (plan file, section 7.1). The most important: it goes by the weekday; no odd dates, the Admin sets another day; a change counts in the same month; **no Build, no check, no publish:
  every month follows the weekly schedule by itself**; the 5th weekday is used when a class was lost.
- [x] **K1. What depends on publishing today?** 2026-12-29, plan file section 3.7. The classes that coaches, families and Attendance see are made in one place only, by publishing (`web/server/core/publish.ts`), and about a dozen screens need them. A re-publish never writes later changes
  into the locked month, so the next month forgets them. The chain can stay; what must be new: one maker that writes this month and the next from the week, never a date before today, with a fixed key for each class, and a nightly run (there is no timer today). Six things hang on Build itself.
- [x] **K2. Read the rest.** 2026-12-29, plan file section 9.1 (seven answers with file and line) and section 6 (who uses each part that could go). Most important: **what an Admin solves in Action Center is forgotten by the next month's Build**; "Same routine" there already looks for a weekly time, the
  other two plan kinds do not; the switch belongs into the change sets; fees never use the quota; **conflict: a Squad or Group student may have only 2 or 3 classes a month with a second coach, but one weekly class is 4**. Eight new questions with a default: section 7.3 (numbers 16 to 23 then; since cycle 11 the list is one, 1 to 18).
- [x] **K3. One number.** 2026-12-29, plan file section 3.8, made-up data: 78 of 1542 classes (5 %) were away from the student's usual time and they touch 47 of 130 students; with a published month before, almost everything repeats. How many students lack enough free days: not measured (the made-up students always have enough).
- [x] **K2b. The short rest.** 2026-12-29, plan file section 9.1, point 8. Several compensation requests a month are allowed already; Convert, level, preferred times and return from a break also place for one month only; a class that has started or has attendance must stay; the week by weekday can put both alternating days into one real week.
- [x] **K4. Ask the `advisor`** 2026-12-29: answered, plan file section 9.2; all points followed. The direction stays; six rules had gaps, two defaults were wrong (joiner, new student). The task was: before the opinion is changed. It takes no text and sees only the current chat: so read the whole plan file in this chat first, then write these questions into the chat, then call it: (a) Are the three causes of the "random" days right, in this order? (b) Is the maker without publishing
  (3.7, points 4 to 6) complete, what is missing? (c) The second coach (7.3, question 16, now 1): is the default good? (d) The defaults 16 to 23 (old numbers). (e) **Is there a smaller way** that gives Bathri the same, for example the existing mark `permanent` on every change plus months that publish themselves, instead of a new stored week?
  Write the answer in short form into the plan file (new section 9.2), also where I do not follow it and why.
- [x] **K5. Research outside.** 2026-12-29, plan file section 10; the report with all sources: `docs/research/reports/Fixed weekly lessons per month.md` (the notes are deleted). Nothing found speaks against the idea and no default had to change. A music school in Singapore has Bathri's own rule for the 5th week; about as many schools teach in it for the same fee.
  Made sharper by it: seats are counted for each of the 4 weeks, a cancelled date must not come back, families see dates instead of a rule.
- [x] **K6. Finish the plan file.** 2026-12-29: done, also a third measurement in 3.9 (with 100 and 70 students instead of 130: 75 % and 83 % have a complete fixed week with one coach). The task was: first bring the findings of 9.1 and 9.2 into sections 2, 4 and 5 and make 7.3 one list (16 to 23 are new; leave out what the ten answers already decide). The final opinion in section 2; the exact rules of the new way in simple words, proven on one example month (quota 12; quota 10 with a 0.50; a joiner on the 15th; a holiday with and without a 5th weekday;
  a change on the 10th; the four attendance numbers); every [not checked] answered or clearly left open; and the points Bathri listed answered one by one under their own headings: "What I Need From You Right Now" (text A, 3 points)
  and "What to Verify & Report Back" (text B, 3 points).
- [x] **K7. Review the plan file** 2026-12-29: six reviewers (scope, contradictions, comprehension, design, structure, style), no blocker, all important points worked in: new section 5.8, rules 1, 4, 5, 7, 10, 11, 13, section 8 (steps 2 and 3 go live together). Bathri asked to finish fast, so the stages ran at the same time and the second scope review at the end was left out (done in cycle 12). The task was: with `egm-review` (how to use it: the table below): target = the plan file, step = `uninterrupted`, context = `docs/reference/MAP_scheduler_engine.md` (give all three, then it asks nothing). It has no implementation plan, so stage 9 is left out. Work the findings in as `egm-resolve` describes. The reports are working papers: delete them afterwards, do not
  commit them.
- [x] **K8. One picture** 2026-12-29: `docs/absolute_weekly_schedule.html`, looked at. The task was: with `archify` (type workflow): today's way and the new way, from "a student joins" to "the next month". Save it as `docs/absolute_weekly_schedule.html`, open it in the browser and look at it before giving it to Bathri.
- [x] **K9.** 2026-12-29: done. **Commit, then ask the `advisor` again** and correct what it finds.
- [x] **K10. Give Bathri the opinion** (given 2026-12-29, six questions to look at and twelve small ones, plan file 7.3) in the chat, in simple words, exactly as section 11 of the plan file says. Then stop and wait for the answer.
- [x] **K11. The answer.** 2026-12-29: "all 18 accepted , and Build B also". Written into `docs/DECISIONS.md` and the plan file (7.3, also what the Absolute button means). The building steps are task L.

**The skills Bathri named for this task** (the same list again in cycles 10 and 11). Used in cycle 11: `advisor` (K4), `deep-research` (K5), the questions of `egm-brainstorm` (K6), `egm-review` and `egm-resolve` (K7), `archify` (K8). If one is missing in a new session, skip that step and say so in the answer.

| Named | What to do |
|---|---|
| `advisor` | a tool, not a skill: K4 and K9 |
| `deep-research` | K5 |
| `egm-review`, `egm-review-loop`, `egm-resolve` | K7. Claude cannot start any `egm` skill itself: all are marked so that only a person can type them (checked in cycle 10). Bathri asked for them, so read `SKILL.md` in `C:\Users\Bathrinath\.claude\plugins\cache\egm\egm\0.1.1\skills\<name>\` and follow it with the helper agents `egm:egm-…` (those can be started) |
| `egm-brainstorm` | K6, read and followed in the same way: use its lenses as a check (is it needed, cost, easy to use, moving old data, later upkeep). It asks many open questions before it goes on; the questions for Bathri are in the plan file already |
| `egm-draft`, `egm-lite` | only after K10: `egm-draft` for the design of task L, `egm-lite` for small corrections |
| `archify` | K8 |
| `egm-bootstrap` | left out: it writes README files all over the project, and nothing may be built |
| `/godmode`, `/debug`, `/run-skill-generator`, `/skill-finder` (also as `/anthropic-skills:skill-finder`) | not there as skills that Claude can start; Bathri was told on 2026-12-29 |
| `/skill-doctor` | only Bathri can type it |

### Task J (Bathri, 2026-12-29): monthly quota per batch type, tournament switch per type, own number per student. DONE, live since 2026-12-29

**What Bathri asked for** ("batch" is read as **batch type**: Individual, Squad, Group and own ones)
1. Settings: a switch. ON = one monthly quota for the whole academy. OFF = every batch type has its own monthly quota.
2. Every batch type, also new ones: a monthly quota (any valid number, here 1 to 31, nothing fixed in the code), shown beside its size, and Tournament eligible ON / OFF.
3. Student form, new and edit: the field Monthly quota fills itself when the batch type is chosen; an Admin can type another number for one student.
   The schedule gives exactly that number, extra classes go into free valid times, and both repeat month after month.
4. One order everywhere (engine, timetables, attendance, percentages, Action Center): student's own number, then batch type, then academy.
5. Nothing that works today may break.

- [x] **J1 Database.** 2026-12-29. Migration `web/supabase/migrations/20261231256000_monthly_quota_scope.sql`, not applied live: column `academy_settings.quota_scope`
  (`academy` | `batch_type`), the one rule `app_private.monthly_count`, used by the engine's view, publishing, Attendance and the student's month. Nobody's number changes by it.
- [x] **J2 Engine.** 2026-12-29. A type's number counts only with that scope (a database without the column: as before). With a fixed number, Mixed no longer
  gives more than the number in a five-week month (before: 13 to 19 for 12) and tournaments stop at it too. This changes the rule of 2026-12-17; written in `docs/DECISIONS.md`. **Tell Bathri.**
- [x] **J3 Settings.** 2026-12-29. Switch and numbers in Settings → Academy configuration → Monthly classes; quota and Tournament eligible on each batch type; quota also on the
  Batches page and in the setup wizard. The tournament switch edits the same list as Tournaments → Batch types that play.
- [x] **J4 Student form.** 2026-12-29. Fills itself, keeps a typed number when the type changes, "Use 8, the number of Group" goes back. Only a typed number is saved.
- [x] **J5 Finish the tests.** 2026-12-29: all done, all pass. What was asked, with the results:
  1. **Done 2026-12-29 (`f7e228c`), it was the cause named here.** `web/scripts/db/engineRules.test.ts`, the test "values saved before this step are taken over, once…" fails: its comparison has no `quota_scope: 'academy'`.
     Most likely it runs an older migration file again, like `dynamicConfig.test.ts` did: take the key out of the expected value there in the same way
     (look at `delete older.scheduling.quota_scope` in that file). Check first that this is really the cause; do not change the app for it.
  2. **Done 2026-12-29:** 537 tests; four more outdated comparisons in `levelsAndTypes.test.ts` and `slotWindows.test.ts` corrected (no fault of the app), those files pass again. The whole database suite again, **alone**, in three parts one after the other: `npx tsx --test --test-concurrency=2 --test-shard=1/3 scripts/db/*.test.ts`, then 2/3, 3/3. It was
     stopped. About 15 files "failed" because Node ran out of memory with the scheduler tests beside it ("Zone Allocation failed"), that is no fault of the app. Never run it beside pytest.
  3. **Done 2026-12-29: golden snapshot identical (4 passed), KPI gate 5 passed, all other files 1339 passed, 2 skipped** (two groups side by side, 15 minutes). The scheduler suite was stopped at about half, and golden snapshot and KPI gate had not finished: run `tests/test_golden_snapshot.py` and `tests/test_kpi_gate.py` first (golden must be identical;
     never record it again without Bathri), then the other files of `scheduler/tests` in three groups side by side. Failures seen until then: `test_action_center.py::test_plans_are_fast_enough`
     (too slow only because of the load, passes alone) and two in `test_dynamic_config.py` (fixed, the file passes: 21 passed, 1 skipped).
  4. **Done 2026-12-29: all pass** (77 security checks, 439 unit tests, contrast, build). `npm run lint`, `npx tsx scripts/security-offline.ts`, `npx tsx --test server/lib/*.test.ts` and `npm run build` once more: small changes were made after they last ran.
  5. **Done 2026-12-29 in a real browser with made-up data:** all four work. A wrong academy number behind the switch is refused at Save and its field comes back with the message. One text fixed: the batch types no longer say "tournaments on" when the academy has no tournaments. The points were: the Batches page (needs the engine), the setup wizard, the Batch types card at phone width, and the academy field that stays visible when its number is wrong
     (Monthly classes, clear the number, then switch OFF). Use the stand-in (section 5).
- [x] **J6 Small decision.** 2026-12-29: left as it is, noted in `docs/DECISIONS.md`. The task was: The engine's `reschedule_student_ids` option ignores the fixed number (`scheduler/app/engine/scheduler.py`, `kind == "reschedule"`). It was so before, and no page
  of the app sends it. Fix it only if it is simple and golden stays identical; otherwise leave it and note it in `docs/DECISIONS.md`.
- [x] **J7 Release.** 2026-12-29, cycle 13: dry run as expected (one new column, no row changed), migration `20261231256000` applied, `79f54c5` pushed to both copies, live page file identical to the build, `/api/health` 200, engine live on `79f54c5`. The task was: Both copies were looked at that day: nobody else had pushed (`2e353dd`). If the dry run shows anything else than expected here, stop and ask. Order: `git fetch` checks of section 5 point 2 → `npm run db:migrate:dry` and read the report
  (expected: one new column, no student or batch type row changed) → `npm run db:migrate` → push `main` to both copies → `npm run engine:live`. The migration may go before the code: the old
  engine and the old pages work with it. Web and engine are in one commit, so the "push only the scheduler commit" step of section 5 is not needed here.
- [x] **J8 Live test after the release.** 2026-12-29: everything works (section 3). Built was February 2027, which did not exist, so January was not touched. The task was: with `zz_test_` records, then remove them: switch OFF, three different numbers, one student with an own number, tournaments off for one type, a
  Build of a draft month (nobody above their number), Attendance shows the same numbers; then put the settings back exactly as they were. Do not publish January.
- [x] **J9** 2026-12-29: done. Add this work to section 3, section 6 (Multi-Branch text) and `docs/PROGRESS.md`.

**Tested so far (2026-12-29):** 8 new database tests (`monthlyQuotaScope.test.ts`) and 11 new engine tests (`test_monthly_quota_scope.py`: both engines, Build and Mixed, four months in a row, exact numbers and
repeating times); 439 unit tests and 77 security checks passed. In a real browser with made-up data: a missing number is refused, a new type is saved with its number, the form fills 4 / 16 / 8 / 10, a typed number
stays when the type changes, Attendance shows the same numbers. A second reviewer read the change: one real bug (usual weekdays with a changed batch type) fixed and tested.

### Task L (Bathri, 2026-12-29): build the Absolute Weekly Schedule. OPEN

**It has its own file: `ABSOLUTE_WEEKLY_SCHEDULE.md`** (in this folder). Read it completely; the steps L0 to L6, what is ticked, the connection with Action Center, "everything updates everywhere" and the models are there. Here only the next step is named.

- [ ] **Next step of task L: finish L2d, the search, from its list "What is missing" (point 4 a, b, c, then 5 and 6; 1 to 3 and the reading of the test file are done) in `ABSOLUTE_WEEKLY_SCHEDULE.md`, section 5.** L1, L2a, L2b, L2c done 2026-12-30 (cycle 14); L2c2 built (cycle 15), ticked only after Gemini's report. Before going on, read: `scheduler/app/engine_v2/weekly_search.py` and `scheduler/tests/test_weekly_search.py` completely; for 4 a and b `scheduler/tests/test_parallel_classes.py` (first 120 lines), `scheduler/tests/made_up_academy.py` and `scheduler/app/engine/coach_capacity.py`; the 17 file, sections 10, 14, 15; for a question about the solver `scheduler/app/engine_v2/solver/model.py` and `cpsat.py`; for the bench `scheduler/bench/schedule_quality.py` and plan file 3.9. The look (L2g) belongs into a fresh chat.
- [x] **Bathri's answers of 2026-12-30** are in `ABSOLUTE_WEEKLY_SCHEDULE.md`, section 3 (top): look approved, make it more attractive; calendar file yes; one class length for the academy is enough, 1 hour is the normal case; the Absolute Schedule becomes **a tab of the Action Center page**, no drawer, no new page; everything quick and by itself. No question is open: the second coach (Individual 1, Squad 2, Group 3 classes a month, only when nothing else works), days a week and weights are settled in the 17 file, section 15. Later the same day they asked for **Absolute vacant batches** (free times by batch type and level, two colours, copy): 17 file, section 13; design in L2g part 1, building in L4v. Skills for the look: `unslop:unslop` and `frontend-design`. Also new: the switch in every place, all students on the page, the order of suggestions (17 file, section 14).

Mark each task `[x]` with the date and one line of result.

- [x] **A. Test My coaching on the live site.** 2026-12-28: everything works (section 3).
- [x] **B. Test the family app on the live site.** 2026-12-28: everything works (section 3). The switch is off again, as it was.
- [x] **C. Fix what A and B found.** 2026-12-28: three wrong texts, `80bb939`, live and checked again.
- [x] **D. The Multi-Branch sync text** (section 6) was given to Bathri on 2026-12-28. It has grown since: the text in section 6 is the one to run.

- [x] **E. Finish class on a scheduled class.** 2026-12-29: works on the live site as Admin + Coach; one bug found (Edit opened blank) and fixed. Super Admin
  + Coach passed in the in-memory database only (section 3). All undone.
- [x] **F. Release the Edit fix.** 2026-12-29: pushed to both, live; the live page files are identical to the tested build, `/api/health` 200.

- [x] **H. Nothing behind a card may be seen.** 2026-12-29: built, tested, live and looked at again on the live site (section 3, row 12).
- [x] **G. Workspace by account type.** 2026-12-29: text corrected, released to both, live files identical to the tested build, `/api/health` 200. On the live site with `zz_test_h8kf8`:
  Admin + Coach has all five My coaching pages; changed to Admin they went after 29 seconds and the open page closed; changed back they returned after 27 seconds. Undone.

**Asked by Bathri on 2026-12-29: test the rest yourself through the Playwright MCP, on the live site.** Test records `zz_test_`, undo afterwards, write each result here.
- [x] **I1. Edit** of a waiting class. 2026-12-29: passed on the live site at phone size as Admin + Coach: opens with the absent student, topic, homework and note as submitted; a change is saved and
  shows when opened again; Withdraw works. The class was one row put into `class_sessions` (removed again).
- [x] **I6. Phones** in Playwright. 2026-12-29, live site, sign-in, Today and the five My coaching pages, iPhone 13 (Safari engine) and Pixel 7 (Chrome), with touch: nothing too wide, no errors, the menu hides the
  whole page and the page stays in place. A real phone and its notifications (Firebase key) cannot be tested from here.

**Agreed by Bathri and done on 2026-12-29 (cycle 7):**
- [x] **I5. The one-time code by e-mail** (family app). 2026-12-29, live site: the mail arrived, Bathri read the code out. A wrong code is refused (401), the right one signs in, the same one again is refused,
  `/me` works with the session and gives 401 without it. Undone: the address taken out, the test family deleted through its own deletion request (Delete now), sign-in off, the settings as they were (when_email, 30 days, 10 sign-ins, 2026-12).
- [x] **I3. My coaching as Super Admin + Coach.** 2026-12-29, live site, `zz_test_h8kf8`, Super Admin rights for about 2.5 minutes: all five pages open without errors and show only its own classes, students and requests;
  Finish class with one absent, Edit opens as submitted and keeps a change, Withdraw. Undone at once: Admin + Coach again, inactive (its open window is locked out), class row removed, both students deleted again (52 current, 2 deleted).
- [x] **I4. The live part of `npm run test:security`.** 2026-12-29, two runs on the live database. The guard of the last Super Admin is switched on there, and has its own offline test now.
  First run: 142 passed, 7 failed, then a crash, all from an outdated test and not from the app: it still added students from the browser (closed since 22 December), counted ten levels, and tried a fixed number as the "wrong"
  PIN. **That number was the real deletion PIN** (list below). The test was repaired and proven on the in-memory stand-in; its cleanup now removes students one by one. Second run: 316 passed, 0 failed.
  Afterwards: 3 active Super Admins, 20 accounts, 11 levels, 70 topics and all settings exactly as before; the student CMI1010 is gone for good with its two cancelled absence cases. The audit log and the engine's events have more rows
  ("coach added" for test coaches that no longer exist; harmless, they may show under Schedule → Changes).

**Open: task L.** Everything else in this section is done.


### The log of cycles 1 to 13

| Cycle | Date | In one line |
|---|---|---|
| 1 | 2026-12-28 | Family app merged and live, "No access" flash fixed, My coaching built and live, all tested off the live data |
| 2 | 2026-12-28 | My coaching and the family app tested on the live site, three wrong texts fixed and live (`80bb939`) |
| 3 | 2026-12-29 | Finish class tested on a scheduled class; Edit of a waiting class fixed and live (`c90869a`) |
| 4 | 2026-12-29 | Workspace by account type checked, two gaps fixed and tested (`e062ddb`), stopped before the release (task G); new wish written down: nothing behind a card may be seen (task H, not started) |
| 5 | 2026-12-29 | Nothing behind a card can be seen (task H) and the Change role text built and tested (`251c926`, `bb11a17`, `dd76f2d`); both released and checked on the live site; nothing open |
| 6 | 2026-12-29 | No task was open; every offline test run again, also database and scheduler, and the live site checked: all fine. No code changed. The last released code read through once more: no bug. A fresh reader checked this file; release steps, permissions and "nothing open" made exact. Then task I: Edit and phone sizes passed on the live site; Bathri said yes to I5, I3 and I4 (next session), and to leave I2 |
| 7 | 2026-12-29 | I5 (e-mail code), I3 (Super Admin + Coach) and I4 (live security test) passed and undone. The security test was outdated: repaired (`3c06bfd`, `358a1e6`). Found: the deletion PIN is too easy. Nothing open |
| 8 | 2026-12-29 | Monthly quota per batch type, tournament switch per type and own number per student built and mostly tested (task J, J1 to J4); stopped by Bathri in J5; not released |
| 9 | 2026-12-29 | Task J put ON HOLD by Bathri. New task K, thinking only: the Absolute Weekly Schedule. Most of the engine read, first opinion and questions saved in `docs/PLAN_absolute_weekly_schedule_2026-12-29.md`; stopped by Bathri. Then they corrected the week (it goes by the weekday) and asked for my doubts: ten asked and all ten answered, saved in the plan file (7.1); next is K1. The prompt in section 1 is new. No code changed, nothing pushed |
| 10 | 2026-12-29 | Task K, thinking only: K1 (what depends on publishing), K2 (the rest read, except a short list) and K3 (measured on made-up data) done and saved in the plan file. Stopped by Bathri before K4; next is K2b. The prompt in section 1 is new. No code changed, nothing pushed |
| 11 | 2026-12-29 | Task K, thinking only: started at step K2b; K2b to K10 done: advisor, outside research, two more measurements, rules with an example month, six reviews, picture, opinion given. Waiting for Bathri's answer (K11). No code changed, nothing pushed |
| 12 | 2026-12-29 | Task K finished: last scope review, Bathri accepted the 18 defaults and said yes to building. Task J tested to the end (J5, J6): five outdated tests and one text corrected. Yes to its release given, **not released** because the chat was cleared. Heatmap drawer asked for and designed (`docs/features/17_absolute_weekly_schedule.md`), task L written into its own file `ABSOLUTE_WEEKLY_SCHEDULE.md` (Action Center, the month as the check, everything updates everywhere), new prompt in section 1. Nothing pushed |
| 13 | 2026-12-29 | Task J released and tested on the live site (J7 to J9). Task L: branch `absolute-week` made (L0), tables, keys, routes and row rules designed (L1 a), sample page written but not looked at (L1 b). Stopped by Bathri there |

# From ABSOLUTE_WEEKLY_SCHEDULE.md

## Step L1 (b), all done

  **L1 (b), what is left, in this order:**
  - [x] 1. **2026-12-29 (cycle 14): opened, no error in the console.** The task was: Open `docs/absolute_schedule_sample.html` in a real browser (in `docs/`: `python -m http.server 5190 --bind 127.0.0.1`, then `http://127.0.0.1:5190/absolute_schedule_sample.html`; stop the server afterwards). **It was only written and served once (answer 200), never looked at:** expect mistakes, also in the script. No error in the console.
  - [x] 2. **2026-12-29 (cycle 14): every control tried by a program, 655 checks (every class length, filter mix, row size, what the colour shows; numbers counted a second time from the raw data), all right.** The task was: Try everything in it: class length 1 h, 1 h 30, 2 h and mixed; every filter mix; coach, level; colour shows classes / students / free seats; every row size; click a box, a day, a time, a student, "not covered"; ON / OFF; Move; Delete; Add class with the switch ON and OFF; Undo; Find a student; arrow keys. Check by counting that cell, day, row, week and month numbers fit together, that a class is counted once, and that "covered" is right.
  - [x] 3. **2026-12-29 (cycle 14): all added; also "Coach needed", "Which time does it replace?", first day of the week.** The task was: Add what I know is missing in it: a class outside the opening hours gets its own row with the mark (17 file, 11.3; today it falls into the nearest row); change the weeks of a time (every week, 1st, 2nd, 3rd, 4th); change the coach; hide empty rows; 12 or 24 hours. The number of not covered students should be small, about 1 to 3 of 50.
  - [x] 4. **2026-12-29 (cycle 14): 1440, 768, 390, light and dark, zoom 200 %. Lowest contrast 5.28 : 1. Palette: no check fails; orange, green and yellow are below 3 : 1 on white, so the letter and number on each strip must always stay.** The task was: Look at it at 1440, 768 and 390 wide, light and dark. Then `design:accessibility-review` (contrast of numbers on every tint, keyboard, names for screen readers) and correct what it finds. The colours are the app's chart colours 1 to 4; run `validate_palette.js` of the skill `dataviz` for four types, light and dark.
  - [x] 5. **Answered 2026-12-30: yes, and make it still more attractive (L2g, part 1).** Give Bathri the file and ask only: "Is the look right?" Do not wait: go on with L2a.

## Step L2d, the state and the list "What is missing" as they stood in cycle 18

    **State on 2026-12-30 (cycle 17, stopped by Bathri): the search is written, read against the design, corrected and registered as a task (`scheduler/app/engine_v2/weekly_search.py`, `7db9827`). Its tests are written (`scheduler/tests/test_weekly_search.py`). Both passed only a syntax check: NEITHER HAS EVER RUN. No route starts the task yet (L2f).** What the search does stands at the top of its file.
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
    4. **Half done (cycle 17). Do the open points a to c in this order, commit after each:**
       - [x] The test file was read through against its helpers (`made_up_academy.py`, `test_clevermate_profile.coach`, `bench_v1.synthetic_academy`, `golden/config_current.json`) and against the functions the search calls (`CachedRules`, `EngineClass`, `ClassMember`, `solve_month_model`, `build_month_model`, `tournaments_auto_for`, the queue). No mistake found in it, all names and arguments fit. Whether the solver really gives the expected answers only a run can show. Do not read it all again.
       - [x] One more mistake in the search found (by the advisor) and corrected in `Week.can_join` (new helper `Week._beside`): with several classes at once **and** Mixed levels, a student one level apart could join one of two classes at the same time, although the academy says "only the same level at once" (`parallel_same_level_only`). The join now asks `coach_capacity.clash` with the student already in the class (levels, number of classes, number of students). Syntax check only, never run. Today's Build has the same gap when it joins (`dynamic_scheduler.py:280` asks only `seat_allowed`); it was **not** touched, see section 7.
       - [x] **a. (done 2026-12-30, cycle 18, `479c591`; never run)** The task was: **Give `check()` in `tests/test_weekly_search.py` a mode for several classes at once.** Now it says "a coach is never in two classes" (`b - a >= minutes`). When `doc["coach_rules"]["one_class_at_a_time"]` is false it must work out by itself (not with `clash`), for every minute of a coach's day: at most `max_parallel_classes` classes; with more than one, every one of a type with `can_run_parallel` and never a one-on-one; with `parallel_same_level_only` the same level in all of them (the levels of the students, not the label); together at most `max_students_at_once`. The coach's day limit counts classes. `with_proposals` puts new classes together by coach, weekday and start: with several at once this is ambiguous, so leave the "all proposals fit together" part out in this mode only.
       - [x] **b. (done 2026-12-30, cycle 18, `479c591`; never run; also 16 POD students, so a fourth class would show, and 8 + 2 students of Level 3 and 4, so a free seat is there to be misused)** The task was: **Add the test cases for it** (form: `document()` and `staff()` in `tests/test_parallel_classes.py`; POD = 3 to 5 students, SOLO = one-on-one). One coach (Level 3 and 4), one hour (Monday 18:00-19:00), day limit 8, tournaments off, monthly number 4:
         - 12 POD students of Level 3, switch OFF, most 3: three classes, everybody covered. Switch ON: one class, 5 covered, 7 short.
         - `max_students_at_once` = 8: 8 students have a place.
         - one SOLO student and 10 POD students: at that time there is either the SOLO class or POD classes, never both; the others are short.
         - Mixed levels, "same level only" ON, Level 3 and 4, enough students for two classes: no level 4 student in a class of Level 3 while a second class runs at that time. With "same level only" OFF both levels may be there.
         - `tests/test_weekly_search.py` uses `academy.document` already (`test_the_range_of_levels_follows_the_academys_order`).
       - [x] **c. (done 2026-12-30, cycle 18, `3a8c5fe`; never run)** The task was: **Write `scheduler/bench/weekly_week.py`.** Do not build the `busy` academy again by hand (its lists of coaches are mixed twice): use `python -m bench.schedule_quality --make busy --out <outside the repo>/busy.db` **as a run of its own**, and load the file as `run()` does there: `throwaway_copy(refuse_unsafe(db))`, `prepare_env(path, BEFORE)` **before any `app` import**, `from app import main as m`, `m.startup_event()`, only then read `m.ACTIVE_DATA` and `m.CURRENT_CONFIG`. Then call `weekly_search.search` with **copies** of the students and `config.model_copy(deep=True)`; never change the active ones. `CoachModel(**c)` for the coaches, `today` = the day of `BEFORE`.
         Rows: `required_classes` 12 = three weekday times (compare with 89 covered, 107 with a second coach); the same students with 8 = two weekday times (123 / 124). The academy has no Sundays of its own (tournaments "manual"). Print each row twice: with the academy's own limits for the second coach (`cover_max_classes`) and with Bathri's 1 / 2 / 3 (codes I, L, G). **These two are the same for 12 and 8,** because what is missing is always a whole weekly time; say so in the output, so nobody reports it as a mistake. Add one row with 10, where the limit really acts.
         Count "covered" from the plan's weeks (sum = `required_classes`), not from the search's own score; "with a second coach" = covered + those in `short` with a proposal. Print also seconds (under 60), solver status, `removed_by_check` (must be 0), half times, reasons of the short ones. Only made-up people, no database written.
    5. **DONE 2026-12-30 (cycle 18): `docs/GEMINI_TESTS_2026-12-30.md`, the prompt for Gemini stands in `HANDOVER.md`, section 4, task L. Waits for the report `docs/fixes/GEMINI_REPORT_2026-12-30.md`.** New in the engine for L2f: `POST /api/v2/weekly-plan/search` (nothing to send; answers `{task, program}`), `2b15d11`. The task was: Write `docs/GEMINI_TESTS_<date>.md` for L2c2 and L2d together (`docs/GEMINI_TESTS_2026-12-22.md` is an older one to copy the form from) and give Bathri one prompt that points to it. Start of the file: the exact commit, the branch, and a check of free disk space and free memory (Gemini's report of 2026-12-22 ran out of both; ask Bathri to close old chats first). Order: golden snapshot in both configurations (must be identical, never `--record`; about 4 minutes, alone) → `tests/test_class_length_from_start.py` → one single small test of the search only to see whether it crashes (`test_one_coach_when_one_can`; when it crashes: full error text into the report, leave out the other tests of the search and the bench, and finish the report) → `tests/test_weekly_search.py` → the numbers of the bench. One after the other, because the computer has little memory. Use `-rs --tb=short`. `test_the_order_of_the_records_changes_nothing` may be *skipped*: report that as "not proven", never as passed. Numbers of the bench below 89 / 107 / 123 / 124 are a result to write down, not something to repair. Give for each step: folder, exact command, what must come out, what to write down when it does not. Forbidden for Gemini: changing code, `--record`, push, `db:migrate`, `.env`, the live database, `legacy/`. Report file: `docs/fixes/GEMINI_REPORT_<date>.md` (`docs/qa/` is not ours).
    6. Only after Gemini's report, when the numbers are below 89 / 107 / 123 / 124: a pass of its own inside `weekly_search.py` that puts complete students first (CP-SAT over the same month model). Do not touch `cpsat.py`, today's Build uses it.
    **While Gemini tests, go on with L2e** (a file of its own, needs no result of L2d). Gemini works in the same folder: change nothing in `scheduler/` until its report is there.
    **Decided while writing it:** no golden-hour seats are held in the search (everybody is placed at once); a weekly time needs its weekday free in all four weeks; the solver gets no spare weekly time (`max_slots = k`), so nothing has to be trimmed; the answer has the engine's codes, the server turns them into ids (L2f).
    **Known limit, accepted:** when a batch type starts no class under its smallest size (`block`, not the standard) and one student with fewer weeks leaves a week too small, the whole class is taken out, not only this student. Those students are short and an Admin sees them.

---

## Steps L2c2, L2d, L2e and L2f as they stood in `ABSOLUTE_WEEKLY_SCHEDULE.md` before cycle 19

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

## Log, cycles 14 to 16

| Cycle | Date | In one line |
|---|---|---|
| 14 | 2026-12-29/30 | Started at L1 (b), point 1. Done: L1 (b) (sample page tried and completed), L2a (design checked by the advisor and three reviewers), L2b (tables and search functions, in memory only), L2c (class length instead of 60 minutes in the engine). Found: a class length of its own for each batch type cannot be planned today; the calendar file gives classes of no length. Bathri's answers written down (place: tab of the Action Center). Next: L2c2, then L2d. Nothing pushed |
| 15 | 2026-12-30 | Started at L2c2: calendar file corrected, golden snapshot recorded for it and compared (only end times and the recording day differ). New rule: tests are written down and go to Gemini. L2d: first version of the search written, never run, one mistake known; stopped by Bathri there. No test was run, the Gemini test file is not written yet. Nothing pushed |
| 16 | 2026-12-30 | Started at L2d, "What is missing", point 1. Points 1 to 3 done: the known mistake and six more in the search corrected, the task registered; tests written (`test_weekly_search.py`). Stopped by Bathri in point 4: the bench and the test file for Gemini are not written. Nothing was run, nothing pushed |

## Log, cycles 17 to 20 (moved here in cycle 22)

| Cycle | Date | In one line |
|---|---|---|
| 17 | 2026-12-30 | Started at L2d, "What is missing", point 4. Done: test file read through (no mistake found), the advisor asked, one more mistake in the search corrected (several classes at once with Mixed levels). Stopped by Bathri before 4 a: the new test cases, the bench and the test file for Gemini are not written. Only a syntax check, nothing was run, nothing pushed |
| 18 | 2026-12-30 | Started at L2d, "What is missing", point 4 a. Done: points 4 a to c and 5 (tests for several classes at once, the bench, the test file and the prompt for Gemini), an address in the engine that starts the search, L2e written (all numbers of the heatmap in one file, with tests). Bathri said stop: the chat fills too fast. Finished work moved to an archive file, a rule "read only what the step needs". Only syntax and type checks, nothing was run, nothing pushed |
| 19 | 2026-12-30 | Started at L2f, point 1. Gemini's first report came in during the session: everything passed, L2c2, L2d and L2e ticked, point 6 of L2d not needed. L2f written (two routes, fingerprint and names in migration 258000, 32 tests, permission matrix, security review: nothing found), test file and prompt 2 for Gemini. Only syntax and type checks, nothing pushed |
| 20 | 2026-12-30 | Started at L2g part 1, the look. Gemini's second report came in during the session: everything passed, L2f ticked. The sample page is new: inside the Action Center page, the app's tokens and seven looks, boxes whose colour now follows the number, one square for each student, a phone view without moving sideways, and the view "Absolute vacant batches" that can be tried. Four points where the sample was not like the design corrected. Nothing in `web/` or `scheduler/` changed, nothing pushed |

## Findings of L1 to L2g (moved here from `ABSOLUTE_WEEKLY_SCHEDULE.md`, section 7, in cycle 24)

- **2026-12-30, L2g part 2, first look in the app (cycle 22), all corrected, tests still to run:**
  - **Speed:** the fingerprint of the data (`weekly_plan_input_hash`) took 4.6 s with 200 students, at every look and every 3 seconds during a search. The database worked all student rows out again for every student. Now 0.1 s with exactly the same value (migration 258000, not live). Measured with 200 students: page data 0.13 to 0.19 s, a filter 0.02 s (built version).
  - **A change that was taken back** stayed "out of date" until somebody pressed a button, because the database refused every data it had ever searched. Now only the newest search and the newest proposal count (migration 257000, not live).
  - The message jumped to "Search again" for a moment while a search was being asked for.
  - Every automatic search popped up as "Weekly plan · search" in every window. Now it is only in the list of changes, as "Absolute Schedule · search".
  - Filters: cut off on the phone, two to four rows elsewhere. High contrast: the stripes of closed boxes were louder than the classes.
  - The stand-in let four values of `.env` into the app's process (see `web/scripts/stand-in-guard.cjs`).
  - Seen once, not found again with a recorder: the page stood on "Schedule issues" for some seconds. Probably a click in the visible test window; it is in Gemini's list.
- **2026-12-30, L2d (cycle 16):** the search was read against the design before its first run and six more mistakes were found by reading alone (list in L2d). All are corrected and most have a test. None of it was run: the tests can still show others.
- **2026-12-30, L2c2 (cycle 15):** a recording of the golden snapshot also moves the day it was made (16 answers name it). So after a recording compare the old and the new file value by value, never only the number of different answers.
- **2026-12-29, L1 (a):** tables, keys, routes, row rules and 5.8 points 1 to 3 are in the 17 file, sections 8 to 12. `egm-draft` was read and followed, but without its approval question after each section: Bathri decided these points already (plan 7.1, 7.3).
- **2026-12-29, L1 (b):** `docs/absolute_schedule_sample.html` is written (heatmap, filters, numbers, details, ON / OFF, Move, Delete, Add class with the switch, Undo, dark, keyboard), not looked at in a browser. The skill `dataviz` was read for it: the colour stays with the type when the filter changes, every strip also has its letter and number, text is never in the type colour.
- **2026-12-30, tests:** golden snapshot and another group of scheduler tests side by side ended with "Memory allocation still failed": too little memory, not a difference. One after the other.
- **2026-12-30, L2b:** the migration was tried only on the in-memory database (12 tests of its own, 97 with the neighbours; it may run twice). Its rewritten functions were compared line by line with the ones before: only the lines of this step differ. The browser side of the start step is `HoursCard.tsx` (now also 180).
- **2026-12-30, L2c, answered by Bathri with yes on the same day, see L2c2:** in the calendar file (`outputs/coach_ics.py`, coach and student download) a class saved with a start time only **ends at its start time**: length zero in the phone's calendar. The mistake is older than task L and is live. The right answer (one class length) is one line, but it changes 12 recorded answers of the golden snapshot, and recording again needs Bathri's yes. So it is left as it was; only the fallback for a time that cannot be read uses the class length now.
- **2026-12-30, L2g part 1 (cycle 20):** the approved sample drew a box with one type completely full and a box with several almost white, so 1 class looked like more than 5. Corrected (17 file, section 10, "The look", point 1).
- **2026-12-30, L2g part 1:** the sample did four things differently from the design: Tournament as a type of its own, "Individual 1 hour, others 2 hours", a level apart allowed when joining a batch, and quota 12 as the normal case. All four now follow the 17 file (quota 8, 1 hour, no tournament; same level only; own coach first).

## Rows of `HANDOVER.md`, section 3 and log, moved here in cycle 24

| Part | Commit | State |
|---|---|---|
| Tables and database functions, migration `20261231257000` | `40f1732` | tested in memory only (cycle 14) |
| Class length in the engine (L2c) | `611c6b3` | tested (cycle 14) |
| Calendar file, golden snapshot recorded (L2c2) | `4c22f03` | tested by Gemini, 2026-12-30 |
| The search for one fixed week, its address, its bench (L2d) | `7db9827` to `3a8c5fe` | tested by Gemini, 2026-12-30 |
| Rows, boxes, numbers and "covered": `web/shared/weeklyPlan.ts` (L2e) | `f2a478d` | tested by Gemini, 2026-12-30 |
| The two routes, the fingerprint, migration `20261231258000` (L2f) | `948aaf8`, `4038722`, `491bee3` | tested by Gemini, 2026-12-30 |
| The look: sample page in the frame, tokens and looks of the app, two views (L2g part 1) | `a273597`, `2645198`, `1e3be70` | tried in a browser: 1440, 768, 390, all seven looks; only a sample, no app code |
| Heatmap in four colour steps, dark mode as clear as light (sample page) | `b4b1951` | looked at in light and dark; contrast measured in the browser in all seven looks: at least 4.8 : 1 |

| Cycle | Date | In one line |
|---|---|---|
| 21 | 2026-12-30 | Started at L2g part 2, the tab in the app. Done: the heatmap in four colour steps, dark mode as clear as light (sample page, all looks measured); the tab written (page, states, links, search by itself); the shared check every 10 seconds; a stand-in for the whole app written. Bathri said stop before its first start: nothing of the app code was opened in a browser or tested, only types. Nothing pushed |
| 22 | 2026-12-30 | Started at L2g part 2, point 1 a. Done: the stand-in runs and is closed against `.env` and the internet; the tab looked at in every state, size and look; the UI review; corrected: the slow fingerprint (4.6 s to 0.1 s), a change taken back, the jumping message, the pop-up, filters, touch sizes, stripes in High contrast. Stopped by Bathri before the advisor (c2): tests, Gemini file and docs are open. Only types checked, nothing pushed, nothing live |

## Findings of L1 (b) to L2h (moved here from `ABSOLUTE_WEEKLY_SCHEDULE.md`, section 7, in cycle 28)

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
- **2026-12-30, bench (cycle 19), tell Bathri with the release:** in the made-up, very busy academy 95 % (three weekday times) and 100 % (two) of the students get a complete fixed week, all but a few with one coach. The two numbers from the **demo data** are still open (L2h). With three times six students stay short, because their coaches are full (`no_seat`); for two of them a second coach helps.
- **2026-12-30, L2f (cycle 19):** a search row is written only after the engine has answered once. A sleeping engine would otherwise use up the one automatic search for this data.
- **2026-12-30, L2d (cycle 18):** the bench program of the made-up academy prints an arrow; on Windows it can stop with `UnicodeEncodeError` when its output goes into a file. The test file sets `PYTHONUTF8=1` for it.
- **2026-12-29, L1 (b), cycle 14:** the sample page was tried and completed. Learned for the drawer (L2g): (1) a class whose last student is OFF must stay in the details, otherwise nobody can switch it ON again; (2) after each redraw the keyboard focus must stay where it was; (3) one tab stop for the whole heatmap, arrow keys inside; (4) a time that needs a coach does not count as covered, and its box has a mark; (5) the row "Day, month" follows what the colour shows (students: places a month; free seats: free places a month), only the two numbers at the top always count classes; (6) a switched-off row must not be made pale (contrast), the word OFF says it.
- **2026-12-30, L2c, found by the advisor:** a search for free times may step by one class length only after a **free** time. After a taken one it must look again soon, or it misses the free time behind a class (90 minutes, class from 4:30 PM: 6:00 PM was missed). Corrected and tested; the search in L2d must not make the same mistake.

## Moved here in cycle 32 (2026-12-31)

### HANDOVER.md, section 4, points 1 to 3 (done)

- [x] **1. Gemini's reports about the tab (L2g part 2).** Done 2026-12-30 (cycle 24): both worked in, no failure, L2g ticked.
- [x] **2. L2h.** Done 2026-12-30 (cycle 26). Done: the test file (all suites, golden snapshot, KPI gate, eight changes in two windows, coming back with a real mouse), read by two helpers and corrected; docs; code review; the program for the two numbers. **What was still to do then:**
  1. **Done (cycle 26):** Gemini's report worked in, no failure (`ABSOLUTE_WEEKLY_SCHEDULE.md`, section 7). Left over: its section 9 B, the real mouse. Not needed for the release; only when Bathri wants to do it or allows Claude to move the mouse. **New:** eight small corrections on the page (`3f87869`), so a short test for Gemini, `docs/GEMINI_TESTS_2026-12-30_L2h2.md` (10 minutes): passed completely on `e79083c` (`docs/fixes/GEMINI_REPORT_2026-12-30_L2h2.md`).
  2. **Done (Bathri: "yes you can"): 39 of 52 complete, 0 half times, 18 seconds; the 13 others have too few days** (`ABSOLUTE_WEEKLY_SCHEDULE.md`, section 7). The task was: the two numbers from the **demo data**: how many students get a complete fixed week, how many need a half time. One command, read-only (`ABSOLUTE_WEEKLY_SCHEDULE.md`, section 7, first finding). Look at the seconds too: while a search runs, other tasks in the engine's queue wait (one worker). If it is long, tell Bathri before the release.
  3. Done: ticked, numbers told, release asked at the end of cycle 26.
- [x] **3. Release L2.** Done 2026-12-30 (cycle 27), with Bathri's yes, in the right order: engine `2b15d11`, clean dry run, migrations 257000 and 258000, website `acefc81`, live check, Individual "Most classes from a second coach" = 1 (settings version 17). Steps and how to take it back: `docs/DEPLOYMENT.md`, end of section 5. Seconds of the search: `ABSOLUTE_WEEKLY_SCHEDULE.md`, section 7.

### Log, cycles 23 to 27

| Cycle | Date | In one line |
|---|---|---|
| 23 | 2026-12-30 | Started at L2g part 2, point 1, c2. Done: advisor (no circle, fingerprint right); corrected: a search is followed also when the load after it fails, one more search after a foreign one, the check really 10 s after focus or save, "have another" without students who have no quota, dates in the stand-in; tests written; Gemini file written, tried in the stand-in and read by two helpers; docs. Waiting for Gemini. Nothing pushed, nothing live |
| 24 | 2026-12-30 | Started at section 4, point 1: Gemini's report about the tab (L2g part 2): everything passed. Done: its times written down; a mistake behind a remark found, tried and corrected (a window stayed old after one refused or lost request), with four smaller ones; a picture of the live update; a short test file for Gemini, whose report came in the same session without a failure: L2g ticked. The prompt of section 1 made short, its rules and decisions moved into the files. Nothing pushed, nothing live |
| 25 | 2026-12-30 | Started at section 4, point 2: L2h. Done: program for the two numbers (tried on made-up data, waits for Bathri's yes), code review, docs, eight more changes tried in two windows, the test file for Gemini written and corrected. Waiting for Gemini and for the yes. Nothing pushed, nothing live |
| 26 | 2026-12-30 | Started at section 4, point 2: Gemini's report about L2h. Done: no failure, its numbers compared with its logs; eight small corrections on the page after a helper's review, tried in the stand-in; a small research about long searches; a picture of the release order; a short test file for Gemini. It passed completely; the two numbers read with Bathri's yes; L2h ticked. Waiting for the yes to the release. Nothing pushed, nothing live |
| 27 | 2026-12-30 | Started at section 4, point 3: the release of L2. Done: Gemini's short test confirmed, both GitHub copies unchanged, exact release and take-back steps written and checked by the advisor and a helper, one forgotten setting found. **Bathri said yes: L2 is live**, checked on the live site. Next: L3 |
| 28 | 2026-12-30 | Started at section 4, point 4: L3, the maker as a trial run. Done: advisor asked, L3 cut into L3a to L3f, design (17 file, section 16), the program of L3a written, older findings moved to the archive. **Stopped by Bathri in the middle of L3a:** never run, tests and Gemini file missing (list in L3a). Nothing pushed, nothing live |
| 29 | 2026-12-30 | Started at section 4, point 4: L3a, point 1. Done: points 1 to 3 (maker read against its design, advisor asked, mistakes corrected; 58 tests with dates typed by hand; syntax and types clean), small research, draft of the test file for Gemini. **Stopped by Bathri in point 4:** the helper that traces the tests was ended before it answered, the test file is not read by the two helpers, no picture. Nothing run, nothing pushed, nothing live |
| 30 | 2026-12-30 | Started at section 4, point 4: L3a, point 4 a. Done: all tests traced by a helper, ten mistakes of the program corrected (each with a test), the checker of the tests made stricter, the test file for Gemini read by two helpers and corrected, a small research for L3b, the picture `maker.svg`. Waiting for Gemini. Nothing run, nothing pushed, nothing live |
| 31 | 2026-12-31 | Started at section 4, point 4: L3a, point 5, Gemini's report. Done: the maker passed completely, L3a ticked; one older test failed because the test was wrong, corrected, short test file for Gemini. Next: L3b. Nothing pushed, nothing live |

## Moved here in cycle 34 (2027-01-01) from HANDOVER.md, word for word

**Section 3, the parts of L2 (all live since 2026-12-30, `acefc81`):**

| Part | Commit | State |
|---|---|---|
| L2a to L2f and the look: tables, class length, calendar file, search, numbers, routes, sample page | `40f1732` to `b4b1951` (each one: archive, end) | tested by Gemini, 2026-12-30 |
| **The tab in the app (L2g part 2)** | `5fdb0c0`, corrected in `c0af6e6`, `91c8ca9`, `9d5af34`, `dce03e4`, `f71d78c` | tested by Gemini, 2026-12-30: all passed (`GEMINI_REPORT_2026-12-30_L2g.md`) |
| **A refused or lost request is repeated by itself (cycle 24)** | `dc246d2`, `4a1d3f0`, `ec418bb` | tested by Gemini, 2026-12-30 (`GEMINI_REPORT_2026-12-30_L2g2.md`). Tried by Claude only, not in Gemini's file: "Try again" after the last repeat, access removed during a search. Not proven: coming back to the window with a real click (only imitated) |
| Corrections in both migrations of task L (`257000`: a change taken back is searched again; `258000`: fingerprint 0.1 s instead of 4.6 s) | `c0af6e6`, `91c8ca9` | tested by Gemini, 2026-12-30 (200 students: 0.09 s) |
| The shared check every 10 seconds while a window is used, 30 after a quiet minute | `7520b2a`, `dce03e4` | seen in the browser: 10.4 s after an own save (before: up to 19); tested by Gemini |
| Program for the two numbers, `scheduler/bench/weekly_demo.py` (cycle 25) | `d490832` | run once on the demo data, 2026-12-30 |
| Eight small corrections on the page (cycle 26) | `3f87869`, `3418bea` | tested by Gemini, 2026-12-30: all passed (`GEMINI_REPORT_2026-12-30_L2h2.md`) |

**Section 4, point 5:**

  - [x] a) Gemini's report of run 10 (2026-12-31): 31 of 32 browser steps passed. Two faults, both corrected 2027-01-01 in `f7c6c8a`: the chosen tab on a phone was cut off by 18 px on `/schedule/attention` (the row scrolled before the font and the numbers had their width; seen right in the stand-in on three pages); `noSilentOverwrite.test.ts` used a joining date in 2030, which the database refuses by its real date. A sideways scrollbar in Edit student at 390 could not be made to happen again (four widths): step 4 of run 11's browser part.
  - **Left open when Bathri stopped cycle 33, so nobody thinks it was done:** the four corrections after the helper's review (`_coach_fits` with `stored`, `named` in `_sunday_coaches`, `stuck` in `too_small`, the last part of `_all_other_dates`) were traced by Claude only, not by a second reader; the `advisor` was not asked again at the end of L3b; the test file of run 11 was not read by a helper, and its browser steps 2 to 4 were not tried. When a step of it fails, look first whether the file describes it right.

## Moved here in cycle 36

**Section 4, point 5:**

  - [x] b) Gemini's report of run 11 (2027-01-01): L3b and the golden snapshot passed completely, all four browser steps passed. Two faults of `web/`, both made to happen again and corrected on `main` in `3527338`, merged: (1) `noSilentOverwrite.test.ts`, "the days in another order": the database stores all seven days, the comparison took the week as it was sent. The real form always sends seven days, so nobody could meet it. (2) The sideways scrollbar in Edit student came between 401 and 458 px (and at 356): the row of times did not fit beside the day. Now measured right at ten widths from 320 to 1440; the cross had been squeezed to half, too. **Not run again by Gemini:** the whole test file (Claude saw every line of the one failed test pass, outside the test program). The new row was measured by Claude in all its other forms too, up to 1440 wide: change preference time, coach's scheduling rules, compensation request, coach's profile: all right. **One more fault found while measuring:** "Temporary changes" made the same form up to 77 px too wide on phones (a `fieldset` is never narrower than its content; the two dates did not fit side by side). Corrected on `main` in `1ba1149`, merged, right at 13 widths from 320 to 1440.

**Log:**

| Cycle | Date | In one line |
|---|---|---|
| 32 | 2026-12-31 | Started with Gemini's two reports (short one: all passed; big one: F01 to F07). Bathri: "do something what you want to do" to the proposal, so the 7 first and L3b in the next chat. Done: all seven and the small remarks corrected and tried in the stand-in, read by two reviewers and corrected again, merged; tests and Gemini's file for run 10 written. **Stopped by Bathri** while a helper checked that file; everything is committed. Not run: the tests. Nothing pushed, nothing live |
| 33 | 2027-01-01 | Started at section 4, point 5 a): Gemini's report of run 10. Done: its two faults corrected on `main` and merged; L3b written with 37 test cases, the advisor asked, traced by a helper (four mistakes corrected); Gemini's file for run 11. **Stopped by Bathri** while this file was being written; everything is committed. Waiting for Gemini. Nothing pushed, nothing live |
| 34 | 2027-01-01 | Started at section 4, point 5 b): Gemini's report of run 11. Done: its two faults of `web/` and one more (temporary changes) corrected on `main` and merged, every form with the row of times measured; L3b ticked; L3c, the four checks, written with 82 test cases, traced twice by a helper (eleven findings worked in), a picture, a small research; Gemini's file for run 12, read by a helper (twelve places corrected). Waiting for Gemini. Nothing pushed, nothing live |
| 35 | 2027-01-01 | Started at section 4, point 5 c): Gemini's report of run 12. Bathri thought the test was finished, but only run 11 was: run 12 was never started. Gave the Gemini prompt again and stopped, as the prompt says. No code changed, no test run. Then Gemini did run 12 (14:25 to 14:46). Bathri asked to free drive C: 14.7 GB of caches and leftovers removed, among them `npm-cache`, old npx tools and test databases from before this day (they come back by themselves; the first `npx` or `npm install` is slower). Bathri named the skills again (`advisor`, `egm-*`, `deep-research`, `archify` …): they belong to L3d, see the table in section 4 |

## Moved here in cycle 37: the five points of L3a (from ABSOLUTE_WEEKLY_SCHEDULE.md, section 5; point 3 stayed there)

1. **Done 2026-12-30 (cycle 29).** Read against the design, the advisor asked, all six weak places settled and nine more mistakes corrected (list with every decision: 17 file, section 16, "Decided in cycle 29"). Checked by syntax and types only.
2. **Done 2026-12-30 (cycle 29).** `scheduler/tests/test_weekly_maker.py`, 58 tests, dates typed by hand; all cases that were listed here are in it, and one for each decision of 17 file, section 16. Every month is also looked at by a checker of its own, made again from every later day, with the choices put in again and with the input in another order; 25 made-up weeks go the same way. Run by Gemini 2026-12-30, all passed. Not in it on purpose: "Sunday the 31st for Tuesday the 26th" (L3b).
4. **Done 2026-12-30 (cycle 30).** A helper traced every test by hand: the typed dates were right, but the program had eight mistakes that no test showed, then two more in the corrections. All ten corrected, each with a test (17 file, section 16, "Decided in cycle 30"); the checker `look` reads the record and the calendar now. **71 tests, 133 cases** (counted by reading), last commit `d8b2d32`. The 25 made-up weeks could not be traced: mistakes are most likely there. Two helpers read the test file for Gemini, about ten corrections. Picture: `docs/samples/absolute_schedule/maker.svg`.
5. **Done 2026-12-31 (cycle 31).** Gemini's report (`docs/fixes/GEMINI_REPORT_2026-12-30_L3a.md`): the maker without a failure. Neighbours 167 of 168: `test_the_address_that_starts_it` of the search (L2d) failed. Cause, by reading: the test put another queue in the place of the engine's, but the engine's worker looks its queue up every second and took the first task. The program is right (only waiting tasks are joined; the database keeps one search at a time). Test corrected in `13bb6d2`, **never run**: `docs/GEMINI_TESTS_2026-12-31_L3a2.md`, report `docs/fixes/GEMINI_REPORT_2026-12-31_L3a2.md`. L3b does not wait for it. "Anything strange": a restart in the middle of the first golden run, cause not named; run again completely, 4 passed. For every later test file: when a file in `scheduler/` changes: commit it, and put the new commit (twice in one line) and the number of cases into the test file before Gemini runs it again.

## Moved here in cycle 38

| Cycle | Date | In one line |
|---|---|---|
| 36 | 2027-01-01 | Started at section 4, point 5 c): Gemini's report of run 12. Done: all tests passed; its one fault ("10:00 AM" cut off on phones) measured in every look and both fonts, corrected on `main` in `907c19b`, merged; L3c ticked. L3d: the code it builds on read, findings and six proposals written down. **Stopped by Bathri** before the advisor was asked; no code of L3d exists. Nothing pushed, nothing live |
| 37 | 2027-01-01 | Started at section 4, point 4: build L3d. Done: point 1 (the last two places read, the advisor asked, every decision written down), a small research about substitutes, point 2 (the substitute in maker and checks, 33 new test cases, never run). Point 3 read and written down step by step, no code. **Stopped by Bathri.** Nothing pushed, nothing live, no test run |

## Moved here in cycle 40

**The corrections of run 9 (HANDOVER.md, section 4, point 5), finished:**

| Finding | What is different now | Main files (in `web/`) |
|---|---|---|
| F01 two people, one student | Different fields: both stay. Same field: nothing saved, a box with "Use theirs" / "Keep mine". Preferred times the same way. Contacts sends only changed fields | migration `20261231259000`, `StudentForm.tsx`, `studentChanges.ts`, `StudentConflict.tsx`, `ContactsPage.tsx`, `server/routes/people.ts`, `enginePrefs.ts` |
| F02 class log | The end is after the start (over midnight up to 3 hours), in the form and in the database. Escape closes an untouched form, otherwise it asks | `BatchModal.tsx`, `dateUtils.ts`, `useLeaveForm.ts`, `PersonPicker.tsx` |
| F03 messages | Words, no `[object Object]`; a corrected field loses its error | `auditText.ts`, `recentChange.ts` |
| F04 New batch | Off until the batches are loaded, with the reason beside it | `BatchesPage.tsx` |
| F05 old pages | A reload that failed is repeated on every page; Settings follows other windows; the mouse counts as "in use" | `missedReloads.ts`, `useLiveVersion.ts`, `AcademyConfigSettings.tsx` |
| F06, F07 | Texts and tabs are not cut off | `StudentForm.tsx`, `FinishClassForm.tsx`, `ui/Misc.tsx` |
| Small remarks | Start date not before joining date; empty quota refused; direct attendance keeps the picked students; month arrows, Reason `*`; messages do not cover the buttons of a side panel | `AttendancePage.tsx`, `DirectEntry.tsx`, `MonthBar.tsx`, `ui/Toast.tsx` |


**Log:**

| Cycle | Date | In one line |
|---|---|---|
| 38 | 2027-01-01 | Started at section 4, point 4: L3d, point 3. Done: point 3 (the trial run in the engine, 71 new test cases), types of points 2 and 3 checked; point 4 written (two routes, ten tests, types checked), its line in `SECURITY_MATRIX.md` is missing. **Stopped by Bathri.** Advisor, helper and `archify` not used yet: they belong to points 5 and 6. Nothing pushed, nothing live, no test run |

**Findings (ABSOLUTE_WEEKLY_SCHEDULE.md, section 7):**

- **Small research about the long search (38 s), for the time before the release and for L4, nothing built:** a CP-SAT run can be stopped from another thread (`stop_search`, about 0.01 s in a small trial) and lets other Python work go on meanwhile. Order to try, cheapest first: one shared time budget for both runs of the solver; wait a moment after a change and search only for the newest data; a queue with priorities that stops the preview for urgent work; a program of its own only when that is not enough. Repeatable answers need one worker and a *deterministic* limit; a result cut off by the clock is not repeatable. Sources: OR-Tools `sat_parameters.proto`, `cp_model.py`, `cp_model_helper.cc`. Decide after the seconds of the demo data are known.
- **2026-12-30, L2d (cycle 17), today's Build, not changed:** with several classes at once, "same level only" and Mixed levels together, today's Build can also let a student one level apart join one of two classes at the same time (`engine/dynamic_scheduler.py:280` asks only for the number of students). Found by reading, not tried. All three settings are not the standard. Correct it only when Bathri asks: it is part of the live engine.

## Moved here in cycle 41 (2027-01-01)

The row of the table of skills (HANDOVER.md, section 4) as it was:

| Skill | When |
|---|---|
| `deep-research`, `archify` | used in task K and cycle 24 (`docs/samples/absolute_schedule/live_update.svg`). `deep-research` again in cycle 29 (how to test the maker; result: 17 file, section 16, "Checked against others") and in cycle 30 (who takes a Sunday, for L3b: same section): done. `archify`: `maker.svg` in cycle 30, `checks.svg` in cycle 34: done. `deep-research` in cycle 34: when to refuse a whole month; in cycle 37: a substitute for one day (both 17 file, section 16). Cycle 39: `archify`, `trial.svg`; `deep-research`, the old and the new month side by side, **for L3e, do not do it again** (17 file, section 16, "For L3e"). Cycle 40: `deep-research`, how to lay out the page (same section, "How others lay out such a page"): done. `archify` in cycle 41: `side_by_side.svg`, done. Next `archify`: L4 |

Log:

| Cycle | Date | In one line |
|---|---|---|
| 39 | 2027-01-01 | Started at section 4, point 4: L3d. Done: all of it except the tests (security matrix, two helpers traced the code, eight corrections, picture `trial.svg`, docs, Gemini's run 13 read by two helpers, the advisor at the end: no fault found), a small research for L3e, L3e cut into points. **Stopped by Bathri** after the last point. Nothing pushed, nothing live, no test run |

## Moved here in cycle 43

**From `ABSOLUTE_WEEKLY_SCHEDULE.md`, section 5, L3e, word for word:**

    Cut by Claude at the end of cycle 39 from what is known; correct it after the advisor. Commit after each point.
    - [x] a) *(Done 2027-01-01, cycle 40: the advisor was asked, every decision stands in the 17 file, section 16, "Decided for L3e". Do not ask again.)* The task was: 17 file, section 16, "For L3e" and "Decided for L3d", and section 10, "The look". Then ask the advisor: what is compared with what, where it is worked out (the engine has both months: `try_month` in `weekly_trial.py` gives the new one with its classes, the old one is the saved month), which names may go out (Admins only), how much fits on the page. Write the decisions into the 17 file, "Decided for L3e".
    - [x] b) Engine. *(Written 2027-01-01, `6c49f62`; syntax and types clean, **never run**.)* `scheduler/app/engine_v2/weekly_compare.py`, called by the task in `weekly_trial.py`; tests `tests/test_weekly_compare.py` (23 cases, new) and `tests/test_weekly_trial.py` (79, one is new, two changed).
    - [x] c) Web server. *(Written 2027-01-01, `4173e42`; types clean, **never run**.)* `comparisonFrom` and `trialResult` in `web/server/core/weeklyPlan.ts`, types at the end of `web/shared/weeklyPlan.ts`, four new tests in `server/lib/weeklyPlanRoutes.test.ts` (39 then), `docs/SECURITY_MATRIX.md` is renewed.
    - [x] d) *(Done 2027-01-01, cycle 41.)* The stand-in knows the trial run (`7c860e6`). Started for the first time; nothing had to be corrected. Through the real web server, every switch once: `ok` for this month and the next, `same` (no difference), `refused` (`side_by_side: null`), `unbuilt` (`saved: null`), `fail` (200, `failed`, fixed text), `sleep` (503 `scheduler_waking`), `restart` (404 `not_found`), a wrong month 400, a coach 403, nobody signed in 401. No student code and no name in any answer.
    - [x] e) **The page.** *(Done 2027-01-01, cycle 41, looked at by Claude; its tests never ran: run 14.)* `web/src/features/weeklyPlan/`: `trialLogic.ts` (every decision and every word), `useTrial.ts`, `TrialView.tsx`, a switch "Fixed week" / "Try as a month" in `WeeklySection.tsx` (address `w_view=month`), styles `wk-seg`, `wk-sides`, `wk-pair`, `wk-same`; tests `web/server/lib/weeklyPlanTrial.test.ts` (19, new). Seen in the stand-in: nothing tried yet, waiting, running, done, no difference, refused, never built, failed, forgotten, waking up, a lost request, old, a newer proposal, this month; a failed run never took the last report away; the view changed while a run was on its way; a student and Back. Nothing wider than its place at 1440, 1024, 768, 434, 390, 360, 320; lowest contrast 6.15 : 1 in the seven looks.
    - [x] f) *(Done 2027-01-01, cycle 41.)* 17 file, section 16 ("Built for L3e, point e, the page", "Corrected in cycle 41"), picture `docs/samples/absolute_schedule/side_by_side.svg`. A helper traced b) and c) by hand: no test should fail, seven faults no test caught are corrected (`9c6196c`), three small ones are written down there. Gemini's file `docs/GEMINI_TESTS_2027-01-01_RUN14.md`: two helpers read it, its steps were tried in the stand-in.
    - [x] Gemini's report of run 14 *(worked in 2027-01-01, cycle 42; nothing failed, nothing to correct)*: compare 25, trial 79, maker 198, checks 91, changes 47, neighbours 168, golden snapshot 4; page 19, routes 39, security 77, unit 543, types, contrast, build. Three steps in the browser were "not proven" because of the tester's own script; Claude did them again in the stand-in: A1 and A2 as written; D1: no run starts by itself. What differed in D1 is decided so: once there is a newer proposal, the old report shows the general reason ("fewer classes than the monthly quota") instead of the exact one, which belongs to its own proposal (`whyText`).

**From `HANDOVER.md`, section 3, the long rows:**

| Part | Commit | State |
|---|---|---|
| **Corrections of run 9 (F01 to F07 and small remarks)**, migration `20261231259000` (live since 2027-01-01). Pushed to both copies 2027-01-01, **the website is not seen live yet** | `01381ad`, `e30eacf`, `6b400cd`, `2c98d86`, `f7c6c8a`, `3527338`, `1ba1149`, `907c19b` | tested by Gemini, runs 10 to 12. Run 12, the whole release list: types, 77 security, 510 unit, 565 database tests, contrast, build: all passed; 35 of 36 browser checks. The last one (a time cut off at 390 wide) is corrected in `907c19b`: four width values, measured by Claude at 17 widths; seen by Gemini at six widths in run 13: passed |
| L3b, the Sundays and a seat in another class: `weekly_maker.py`, `effective_schedule_service.py`, two test files (on the branch only) | `420ad25` | tested by Gemini, 2027-01-01 (run 11): 170 of 170, 190 + 167 neighbours (one skipped: computer too busy), golden snapshot 4 of 4 |
| L3c, the four checks before a month may be saved: `weekly_checks.py`, `test_weekly_checks.py`, and every month of `test_weekly_maker.py` goes through them (on the branch only) | `be63075`, `af690c8`, `332e7ab` | tested by Gemini, 2027-01-01 (run 12): 82 of 82, maker 170 of 170, neighbours 168, golden snapshot 4 of 4 |

**From `HANDOVER.md`, section 8:**

| Cycle | Date | In one line |
|---|---|---|
| 40 | 2027-01-01 | Started at section 4, point 4: L3d a). Done: Gemini's run 13 worked in, nothing failed, L3d ticked; L3e a) to c) (advisor, engine, web server; 28 new tests, never run), d) written but never started, a small research for the page. **Stopped by Bathri** before the page (e). Nothing pushed, nothing live |

## Moved here in cycle 44

**From `HANDOVER.md`, section 8:**

| Cycle | Date | In one line |
|---|---|---|
| 41 | 2027-01-01 | Started with the release of runs 9 to 12 (Bathri's yes): migration 259000 live, `main` pushed to both copies, **the website did not deploy by itself**. Then L3e d), e), f): stand-in tried, the page built and looked at, picture, a helper's trace (seven corrections), Gemini's file for run 14 read by two helpers |
| 42 | 2027-01-01 | Live check not possible: Railway has blocked deployments for a while. Gemini's run 14 worked in: nothing failed, three unproven steps done again in the stand-in, L3e ticked. Bathri: "yes for all" to the open questions (other forms; one trial run with the demo data). No code changed, nothing pushed |
| 43 | 2027-01-01 | Live check not possible: still the old website. L3e g) done: one trial run with the demo data on a copy, the limits of the warnings stay. L3f written: the view, 9 tests (never run), docs, Gemini's file for run 15. **Stopped by Bathri** while two helpers were reading that file: no result of theirs. Nothing pushed, nothing live |

**From `HANDOVER.md`, section 3:**

| Part | Commit | State |
|---|---|---|
| L3a, the maker: `scheduler/app/engine_v2/weekly_maker.py`, `scheduler/tests/test_weekly_maker.py` (on the branch only, **not live**) | `03ca346`, `8b65a60`, `1473a08`, `87fef3d`, `d8b2d32` | tested by Gemini, 2026-12-30: 133 of 133, golden snapshot 4 of 4 (`GEMINI_REPORT_2026-12-30_L3a.md`). One older test of the search failed once; the test was wrong, corrected in `13bb6d2`: 10 of 10 (`GEMINI_REPORT_2026-12-31_L3a2.md`) |
| L3b, the Sundays and a seat in another class (on the branch only) | `420ad25` | tested, run 11 |
| L3c, the four checks before a month may be saved: `weekly_checks.py` (on the branch only) | `be63075`, `af690c8`, `332e7ab` | tested, run 12 |

## Moved here in cycle 46

**From `HANDOVER.md`, section 3:**

| Part | Commit | State |
|---|---|---|
| L3d, point 2, a substitute for one day: `weekly_maker.py`, `weekly_checks.py`, both test files (on the branch only) | `89ccc60`, `f1467a4` | tested by Gemini, 2027-01-01 (run 13): maker 198 of 198, checks 91 of 91, golden snapshot 4 of 4 |
| L3d, point 3, a proposal as one month, as a trial run: `weekly_trial.py`, its task and address; small changes in `weekly_search.py`, `effective_schedule_service.py` (an optional month that is not saved), one line in `bench/golden_snapshot.py` (on the branch only) | `8e8d236`, `f1467a4`, `a64f77a` | run 13: trial 78 of 78, changes 47 of 47, neighbours 168 of 168 |
| L3d, point 4, the web server: two routes for a trial run, `web/server/core/weeklyPlan.ts`, `routes/weeklyPlan.ts`, `web/shared/weeklyPlan.ts`, `docs/SECURITY_MATRIX.md` (on the branch only) | `f244fa6`, `9b278cb`, `f1467a4` | run 13: routes 35 of 35, unit 520, security 77, types, build: all passed |
| L3e: the two months side by side. Engine `weekly_compare.py`, web server `comparisonFrom`, page `TrialView.tsx`, `useTrial.ts`, `trialLogic.ts`, stand-in (on the branch only) | `6c49f62`, `4173e42`, `7c860e6`, `ea37e29`, `bb592c1`, `cd59017`, `9c6196c` | run 14 (2027-01-01): compare 25, trial 79, page 19, routes 39, unit 543, neighbours, golden snapshot 4, security 77, build: all passed; every state of the page seen |

**From `HANDOVER.md`, section 4, the list of the reports:**

All reports up to run 15 (`docs/fixes/GEMINI_REPORT_2026-12-30.md`, `…_L2f.md`, `…_L2g.md`, `…_L2g2.md`, `…_L2h.md`, `…_L2h2.md`, `…_L3a.md`, `GEMINI_REPORT_2026-12-31_L3a2.md`, `…_BIG.md`) are worked in; what the big one says for L4 stands in `ABSOLUTE_WEEKLY_SCHEDULE.md`, section 7. Read "Anything strange" of a report as carefully as its failures: the mistake of cycle 24 was only there.

**From `HANDOVER.md`, section 8:**

| Cycle | Date | In one line |
|---|---|---|
| 44 | 2027-01-01 | Live check not possible: still the old website (14:23 and 14:48 UTC). Gemini's file for run 15 checked by two helpers and corrected, ready. The advisor at the end of L3f: one gap in the view closed (`a5f01f9`). 5 d begun in a folder of its own: three of six forms written, no test run. Nothing pushed, nothing live |
| 45 | 2027-01-01 | Live check not possible: still the old website (17:48 and 17:59 UTC). Gemini's run 15 worked in, each number compared with its log: nothing failed, L3f ticked. Forms: the coach's own free times and accounts written (`715cead`, `3e94b33`), no test run; what was found for class logs and batches written down. Nothing pushed, nothing live |

## Moved here in cycle 48: log

| Cycle | Date | In one line |
|---|---|---|
| 46 | 2027-01-02 | Live check not possible: still the old website (18:24 and 18:49 UTC). Forms, box 5: class logs written (`eb895c8` to `d688c3e`), the advisor asked before and after, seen in the stand-in with two people; 13 new tests, never run. L3, Contacts: no answer in the prompt. Nothing pushed, nothing live |

**Moved from `HANDOVER.md`, sections 4 and 3:**

- [x] c) **The release of the corrections of runs 9 to 12: live and checked, 2027-01-01, 19:02 UTC (cycle 47).** Railway deployed again after the empty commit `080f077`; the live page is `index-CO50c4MY.js`, `/api/health` 200. Seen on the live site: a demo student edited, saved and put back (only the changed field was sent, with its earlier value); two windows on the same field: the question came, "Use theirs" took the other value; everything is back as it was.

**Seen on the live site after the release:** the tab, a box and its details, "not covered" (13), 390 wide, Today, Schedule, Settings; no failed request, no error in the browser. **The same for L3 (2027-01-01):** "Try as a month" for February 11 seconds, for January 6; a checksum of all 24 schedule tables was the same before and after; Today, Schedule, Settings, Batches open without a failed request. Without sign-in the address answers 401; that a coach is refused was only tested before (security tests), not with a coach's login on the live site.

**Moved here in cycle 49 (log of cycle 47):**

| Cycle | Date | In one line |
|---|---|---|
| 47 | 2027-01-02 | **Railway deploys again. Live and checked: the corrections of runs 9 to 12 (`080f077`), then L3 (engine `2748b6b`, migration `20261231260000`, website `668d592`).** Forms: `main` merged in, box 6 written (`5b19348`), the advisor asked before; the stand-in got `--engine` (`48d3972`, not proven). Stopped by Bathri before any of it had run. Skills asked for and not used: `deep-research`, `archify` (table in section 4), `egm` (only a person can start them) |

## Moved here in cycle 50: the log line of cycle 48

| 48 | 2027-01-02 | **Forms, boxes 6, 7 and 8 done.** The stand-in with the real engine is proven; all forms seen with two people. Corrected: a mixture in results and compensation requests (`b3f73aa`), the question out of sight on a phone (`47d9807`). The file for run 16 is written, checked by two helpers and corrected. Nothing pushed, nothing live. Skills: the advisor twice; `deep-research`, `archify` not needed (table in section 4), the `egm` skills only as two helpers |

## Moved here in cycle 51: the parts of L3 (from `ABSOLUTE_WEEKLY_SCHEDULE.md`, section 5)

- [x] **L3, cut into parts (cycle 28). In this order, one part for each chat, commit after each; nothing of it is saved or seen by coaches and families.** Design: 17 file, section 16.
  - [x] L3a. **The week written on the dates of one month.** *(Done 2026-12-31, cycle 31; Gemini: 133 of 133 new tests, golden snapshot 4 of 4.)* `scheduler/app/engine_v2/weekly_maker.py`, a function that only calculates; nothing calls it. The advisor was asked twice (do not ask again about the design). Its five points: archive, "Moved here in cycle 37". Still needed from them:
    - **How to check types:** syntax with `py_compile` and `pyflakes`. Types without changing Bathri's Python: a venv in the temporary folder with `mypy` in it, then in `scheduler/`: `<venv>/Scripts/python -m mypy --explicit-package-bases --follow-imports=silent --ignore-missing-imports --check-untyped-defs --cache-dir <temporary folder> app/engine_v2/weekly_maker.py tests/test_weekly_maker.py`. pyflakes says two things about the fixture `use` in the test file: normal, the same as in other test files.
    - **Learned in cycle 29, for L3b to L3f:** no file in `scheduler/app` may have a written month in quotes like "20xx-01" (`tests/test_scratch_academy.py`), a batch type's name or letter, or "19:00" / "11:00" as text (`tests/test_fixed_values.py`), not even in a description. A person's date and an app's date must be told apart from a normal ticked date (`_settle_held`). What the outside research recommends and is not tested yet: a class moved over the end of the month (not possible today, on purpose), and a random test of holidays that come and go.
  - [x] L3b. **Sundays, and a seat in another class.** *(Done 2027-01-01, cycle 34, `420ad25`; Gemini's run 11: 170 of 170, golden snapshot 4 of 4.)* What it does and every decision: 17 file, section 16, "Built in L3b". 37 new cases (170 in the file). The advisor was asked; a helper traced the code by hand and found four mistakes, corrected, each with a test.
  - [x] L3c. **The four checks** (plan 5.8, point 4). *(Done 2027-01-01, cycle 36, `be63075`, `af690c8`, `332e7ab`; Gemini's run 12: 82 of 82, golden snapshot 4 of 4.)* (a) and (b) leave out one class or one seat, (c) and (d) let no month out, so the old one stays. What it does and every decision: 17 file, section 16, "Built in L3c"; picture `docs/samples/absolute_schedule/checks.svg`. A made-up academy with every number from 1 to 28, tournaments on and off, is in `scheduler/tests/test_weekly_checks.py`; every month of the maker's tests goes through the checks too.
  - [x] L3d. **The way in: a proposal as one month, as a trial run.** *(Done 2027-01-01, cycle 40; Gemini's run 13: trial 78, maker 198, checks 91, changes 47, neighbours 168, golden snapshot 4 without recording; web types, security 77, routes 35, unit 520, build; six widths: nothing failed.)* Nothing is saved, nothing shows in Action Center. What it does and every decision: 17 file, section 16, from "Decided for L3d" on; picture `docs/samples/absolute_schedule/trial.svg`. Commits: `89ccc60`, `8e8d236`, `f244fa6`, `f1467a4`, `a64f77a`.
  - [x] L3e. **Side by side with the old way:** *(Done 2027-01-01, cycle 42; Gemini's run 14: nothing failed. Only g) is left; the yes is given.)* who is complete, which times differ; shown in the tab "Absolute Schedule". Numbers from the demo data only after a yes from Bathri. What others do (read in cycle 39, do not research it again): 17 file, section 16, "For L3e". The page must also show `out_of_date` of the proposal.
    Points a) to f) and Gemini's run 14 are done; their text: archive, "Moved here in cycle 43".
    - [x] g) *(Done 2027-01-01, cycle 43.)* One trial run with the demo data, read once, on a copy that is deleted (`scheduler/bench/weekly_trial_demo.py`). Nothing refused, nothing left out, no warning; 39 of 52 complete, as the saved February. The limits of the warnings stay: one ordinary change moves at most 4 % of the dates (17 % in a very busy made-up academy). Table and what follows: 17 file, section 16, "Measured for L3e g". **For L6: nearly every student's times would change** (section 7).
  - [x] L3f. *(Done 2027-01-01, cycle 45.)* The view `scheduler.weekly_plan`, migration `20261231260000_weekly_plan_view.sql` (not live), 10 tests in `web/scripts/db/weeklyPlanView.test.ts`, docs (17 file, section 16, "Built for L3f"; `docs/DEPLOYMENT.md`; `docs/reference/MAP_database.md`): written in cycle 43, tested in run 15.
    - [x] The test file `docs/GEMINI_TESTS_2027-01-01_RUN15.md` checked by both helpers and corrected. *(Done 2027-01-01, cycle 44.)* Main mistake found: a repeat of the Postgres part ran on SQLite without a word and passed. The 9 tests of the view traced by hand: all should pass. All engine numbers counted (1896 = 386 + 415 + 288 + 807).
    - [x] Gemini's report of run 15, all suites of the branch on `2853960`. *(Worked in 2027-01-01, cycle 45; each number compared with the log.)* **Nothing failed:** view 10, security 77, unit 543, database 575 (194 + 199 + 182), types, contrast, build; golden snapshot 4, KPI gate 5, engine 1896 (1894 passed, 2 only for Postgres, and those ran in the Postgres part); on Postgres 26 + 141 + 88, among them the 79 tests of the trial run, there for the first time. Nothing strange in the log.
    - [x] The `advisor` at the end of L3f. *(Done 2027-01-01, cycle 44.)* One gap: a class that lost its only term would have disappeared from the view with its students; corrected in `a5f01f9`, with a tenth test.
    - [x] **The release of L3, with Bathri's yes.** *(2027-01-01, cycle 47.)* Order kept: engine `2748b6b`, migration (dry run: no row or value changed), website `668d592`. On the live site: February 11 seconds, 0 lose a class, 13 still short, 25 with another time; January 6 seconds, 5 lose a class, 8 still short, 37 with another time. All 24 schedule tables the same before and after.
- [x] **L3, the task as it was written** (its last sentence, cards in Action Center, belongs to L4, because nothing is saved before)**:** the four checks (5.8, point 4), merging / splitting / trimming off, every case of 5.3 as a test, compared with the old way, nothing saved. Also the monthly check (section 3): the month the maker makes goes through today's rule checks, and what they find becomes cards in Action Center.

## Moved here in cycle 53: log, cycles 49 to 51

| Cycle | Date | In one line |
|---|---|---|
| 49 | 2027-01-02 | **Runs 16 and 17 worked in, nothing failed; the six forms released and checked live (`9b7aa08`).** Then Finish class begun (Bathri's answer), stopped by Bathri after the code and tests were written, none run. Before it: migration, server routes and engine read once more, no mistake; a trap in the order of the release found and the exact order written; run 17 written, two helpers found 17 points, all corrected. Skills: the advisor, two `egm` helpers, as Bathri named them; `deep-research` and `archify` not needed (table in section 4) |
| 50 | 2027-01-02 | **Finish class, steps 2 to 4 of its plan.** Found by reading and closed: after a withdrawal the class log would have been saved empty (`0a08f70`). Every case seen with three people. The file for run 18 is written, read by two helpers and corrected. Nothing pushed, nothing live. Skills: the advisor, two `egm` helpers, as Bathri named them; `deep-research` and `archify` not needed (table in section 4) |
| 51 | 2027-01-02 | **L4 cut into seven parts with the advisor; L4a built (database, engine, server), not yet tested by the tester.** Every operation tried in memory and over HTTP. Two reviews found eight mistakes that counted (an OFF could be refused, seats not counted for each week, a stopped Sunday coach blocked a whole proposal, the engine asked about the first day only, students missing in the audit …), all corrected in `a3dad9b`. Skills as Bathri named them; not installed: grill-me, improve-codebase-architecture, goal, debug, run-skill-generator, skill-finder, skill-doctor. The 5-hour limit was reached once (16:50). Stopped by Bathri: "give me a prompt so that i can continue this in next session" |

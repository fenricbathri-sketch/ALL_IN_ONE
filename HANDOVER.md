# HANDOVER: Clevermate, from one session to the next

**Cycle 18 · last updated 2026-12-30.** Bathri often deletes the whole chat, so this file is the memory between sessions.
Bathri is the owner of the academy and of this app; the words of the project are explained in CLAUDE.md. This file is never deleted. Every session reads it first and updates it before it stops (section 7).

**Where we are now.** Task J is released and tested on the live site (2026-12-29, cycle 13). One task is open:
1. **Task L: build the Absolute Weekly Schedule** with the heatmap drawer. Allowed ("all 18 accepted , and Build B also"). L0 and L1 are done, the look is approved (2026-12-30). It becomes a tab of the Action Center page, no drawer. L2a, L2b (tables, only in the in-memory database) and L2c (class length in the engine) are done. L2c2 (calendar file) is built and recorded, its tests wait for Gemini. L2d (the search) is corrected (once more in cycle 17), connected as a task and has a test file, but nothing of it has ever run. **Go on at L2d, "What is missing", point 4, in this order: a (the check for several classes at once), b (its test cases), c (the bench `weekly_week.py`), then point 5 (the test file for Gemini), then L2e, in `ABSOLUTE_WEEKLY_SCHEDULE.md`, section 5; everything about the task is in that file.**

**The newest version of this file is on the branch `absolute-week`** (the folder stands on it: check with `git branch --show-current`, do not switch to `main`; `main` has an older copy).

**Warning:** task L is built on the branch `absolute-week`, never on `main`. A push of `main` or `npm run db:migrate` from that branch would release it: neither without a new yes from Bathri.

---

## 1. The prompt for a new session

It fits every session. Only its first line (model and effort) and its point 3, "MY YES", change: each session brings them up to date before it stops (section 7, point 8).

```
MODEL AND EFFORT I set for this session: Opus 5.6, high. If you are not running on it, tell me first.
Work in the folder c:\Users\Bathrinath\Downloads\Clevermate.

1. READ. Stay on the git branch absolute-week. Read HANDOVER.md completely, then CLAUDE.md, then
   ABSOLUTE_WEEKLY_SCHEDULE.md and every file it names. I delete the old chats, so these files are your
   only memory. If this prompt and HANDOVER.md do not agree about the work, HANDOVER.md is right.

2. PREPARE THE NEXT CYCLE. Right after reading, before any other work: raise the cycle number in
   HANDOVER.md, add a line to its log with the step you start at, and commit it.

3. MY YES for this session:
   - Yes: go on building task L (Absolute Weekly Schedule with the heatmap) on this computer,
     on the branch absolute-week, from the first point that is not ticked in ABSOLUTE_WEEKLY_SCHEDULE.md
     (first L2d, the search, its list "What is missing": point 4 a, 4 b, 4 c, then point 5, the test
     file and the prompt for Gemini; then L2e, L2f, L2g, L2h).
     Done, do not do it again: points 1 to 3 of L2d, reading the test file through, and the
     correction for several classes at once with Mixed levels.
   - While Gemini tests, change nothing in the folder scheduler/. Go on with L2e (in web/).
   - The calendar file (L2c2) is corrected and the golden snapshot is recorded for it. Do not record it
     again. Without a new yes from me nobody records it.
   - The look of the sample page is approved. Make the design even better and more attractive, with the
     skills /unslop:unslop and /frontend-design.
   - Put the Absolute Schedule into the existing Action Center page, as a tab there. No new page.
   - The class length is flexible (1 h, 1 h 30, 2 h), one length for the whole academy. 99 % of the
     academies use 1 hour, so that is the normal case.
   - Monthly quota: most academies use 8, some 12, some 10, 11 or 15 (then the weightage). Tournaments may
     be on or off. The days a week are worked out from that and shown beside the monthly quota.
   - One coach for each student is the aim. A second coach only when it is impossible otherwise: Individual
     1 class, Squad 2, Group 3 a month. First Individual, then Squad, then Group.
   - A place is found in this order: the student's own times, a free seat in an existing batch (Squad,
     Group), a new slot with a free coach, else the Admin asks the parent.
   - The "Absolute schedule" button is at every change of a class. OFF = compensation class.
   - Add the Absolute vacant batches (choose batch type and level, green = the coach's preferred time,
     another colour = ask the coach first, copy the free times). Today's Vacant batches and the monthly
     scheduler stay as they are.
   - Task J (monthly quota) is live and tested. Do not do it again.
   - Not yet: putting any part of task L live (no push of it, no db:migrate on the live database), and
     turning it on for a real month. Ask me first.

   - Skills I named: advisor, egm (Claude reads their SKILL.md, see task K), deep-research, archify, unslop,
     frontend-design. The others I name (debug, run-skill-generator, skill-finder, skill-doctor): see task K.
     Use each one at the step where it fits, not all at the start.

4. WORK. Do the open tasks of section 4 in their order, each step exactly as written, and leave none out.
   Follow the rules in section 2. Use the skills, the advisor and the helper agents that a step names;
   I allow them. What I have already decided is in the files: do not ask me the same things again.

5. CONNECTED. The Absolute Weekly Schedule leads. The month is made from it and is used to find problems,
   and problems go to the Action Center we have. Every change must show up by itself everywhere it
   matters, quickly, like real time. Write a test for Gemini for it: two open windows, every kind of
   change, and how long it takes.

6. LIMITS. Do not start a task marked ON HOLD. For a task marked THINKING ONLY build nothing.

7. TESTS go to Gemini. Do not run tests yourself, only syntax checks. Write the tests and a complete,
   detailed test file (docs/GEMINI_TESTS_<date>.md) and give me one prompt for Gemini that points to it.
   When a report of Gemini is there, read it first, check each finding in the code, then correct.
   Ask me only for things that only I can do or decide.

8. SAVE AFTER EVERY STEP. Write what you did and found into the file the task names, tick the step in
   HANDOVER.md, and commit. Never keep a finding only in the chat.

9. STOP IN TIME. Before the chat gets too long, and at once when I write "stop": start nothing new, never
   leave a release half done, save the half-finished step with everything that is still missing in it, and
   update HANDOVER.md as its section 7 says. Rewrite the prompt in its section 1 for the next cycle
   (model and effort, my yes, the step to start at). Commit it.

10. AT THE END tell me in simple words: what is done, what you found, what is left, what you need from me,
   and which model and effort the next step needs. Then give me the prompt of section 1 of HANDOVER.md
   in one block that I can copy.
```

---

## 2. Rules and permissions

**From Bathri (2026-12-28)**
- The current live data is **demo data for testing**. Claude may add, change and remove records on the live site to test, without asking
  each time. What counts is that everything works properly.
- **Tests go to Gemini (Bathri, 2026-12-30, replaces "Claude tests by itself"):** "if you are going to do a test, just write in any file and give it to me a prompt and i will give it to gemini […] make sure the prompt is detailed." Claude writes the tests and a complete test file (`docs/GEMINI_TESTS_<date>.md`), does syntax checks only, and works in the report Gemini writes. A step is ticked as done only after that report.
- Simple words in every answer.
- Claude may push to both GitHub copies (allowed 2026-12-18) when Bathri asks, or when a task in section 4 says to release.
- One academy only. Multi-Branch is a different project: never edit it, its database or its Railway project from here.
- **ON HOLD** = do not start it until Bathri says so in the chat. **THINKING ONLY** = build nothing: no code, database, setting, live data or push; only the
  documents the task names (2026-12-29).

**Still ask first, because it cannot be undone or breaks sign-ins**
- Settings → *Clear all data*, the Force deletes, deleting the owner's account.
- Changing or printing any secret, key, password or PIN. `FAMILY_TOKEN_PEPPER` must **never** change: every family code would stop.
- Deleting or rewriting git history. Never force-push.

**Always**
- If the demo data becomes a real academy's data, the permission above ends. Look before writing: if names look real, ask.
- Test records get names starting with `zz_test_`, and are removed afterwards as far as that works without a Force delete or a PIN; the rest is listed in section 7. Audit rows stay (append-only).
- Never put real names, phones, family codes, keys or PINs in files, tests, commits or this file.
- Never read `.env*`, `.ssh` or credentials. `gh` and `git remote` are blocked. Do not work around a refused command. "The automatic check" in this file is Claude Code's own check of each command.
- A migration goes live only after a dry run; if it would change or remove existing rows in a way the task did not ask for, ask first.
- Live migrations are never edited (all up to `20261231256000`). A fix is a new, later file.
- Leave these untracked files alone, they are not Claude's: `.claude/`, `.vscode/`, `ACADEMY_TEST_PLAN.md`,
  `CLAUDE_CODE_FULL_PROJECT_FIX.md`, `CLAUDE_CODE_LOGICAL_FIXES.md`, `docs/qa/`, root `package-lock.json`. Stage files by name, never `git add -A`.

---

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

**Not for Claude:** I2, publish January. Bathri said on 2026-12-29 to leave it. Do not press it; only remind (list below). Looked at that day: there is no unpublish, a published month is never built again, and January
is "Out of date": 383 classes, 40 of 52 students complete, 42 classes missing, 5 old changes to decide. Building it again before publishing is the advice.

**When nothing is open** (a task ON HOLD does not count as open)**,** a session does only this: ask for new wishes, check that the live site answers, remind Bathri of the list below, update this file. Do not run all tests
again when no code changed since the last run (section 3), and do not make up work. New wishes of Bathri go here as the next tasks.

**Only Bathri can do these.** They said on 2026-12-30 they will do them later: do not repeat the list at the end of every session; name it again before a release and before real data comes in.

- **Change the deletion PIN** (Settings → Deletion & archive → Change deletion PIN). It is a very easy number: the security test hit it by chance on 2026-12-29. Every coach can delete their own classes with it. Never write a PIN here.
- **Check and publish January** when the plan is right: Schedule → Month plans → Publish & lock. December 2026 and January 2027 are only drafts, so no coach sees a
  scheduled class in My classes and nobody can finish one. December is optional: few days are left, and its past classes would show as "Not submitted".
- Run the sync text (section 6) in the Multi-Branch project. It is up to date now.
- Have the phone app built there with `APP_API_SERVERS=CLEV=https://allinone-production-baff1c39.up.railway.app`.
- Set `FAMILY_FCM_SERVICE_ACCOUNT` (Firebase, the same project as the app) for phone notifications.
- Decide when "Families can sign in to the app" stays on.
- If they want the last test records gone: delete the seven class logs with the deletion PIN, and Force delete the rest (list in section 7).
- Know that all four page locks (Contacts, Fees, Records, Settings) are switched off on the live site: every Admin opens these pages without
  a PIN. Fine for demo data; switch them on in Settings → Page locks & PINs before real data comes in.

**Found by reading in cycle 10, not tried, not fixed:** Month plans → "Activate" is not refused for a published month (plan file of task K, section 3.7, point 3). No month is published now, so nothing can happen; it goes away with task K. Fix it only if Bathri asks.

**Known and accepted, build only if Bathri asks:** no delete button for a family whose last student was deleted for good; no phone notification for a
new achievement.

---

## 5. How things work here

**Release** (see the warning at the top)
1. Commit the work on `main`, files by name. Then test. All in `web/` except the last; run them side by side, because one after another is slow:

   | Check | Command |
   |---|---|
   | Types | `npm run lint` |
   | Security, unit and database tests in one | `npm run test:offline` |
   | the same in parts | `npx tsx scripts/security-offline.ts` · `npx tsx --test server/lib/*.test.ts` · `npx tsx --test --test-concurrency=3 --test-shard=1/3 scripts/db/*.test.ts` (then 2/3, 3/3) |
   | Contrast | `npm run check:contrast` |
   | Build | `npm run build` |
   | Only when a file in `scheduler/` changed | in `scheduler/`: `python -m pytest -q -p no:cacheprovider` (about 30 minutes in one piece: groups of `tests/test_*.py` side by side should be faster, not tried yet) |

2. Look at both GitHub copies before anything goes live: `git fetch origin main`, then `git merge-base --is-ancestor FETCH_HEAD main && echo ok`; the same with
   `git fetch https://github.com/fenricbathri-sketch/ALL_IN_ONE.git main`. No "ok" means somebody else pushed: stop, push nothing, look at the new commits, tell Bathri.
3. A new migration: `npm run db:migrate:dry`, read the report (only the changes you meant), then `npm run db:migrate`. The database goes **before** the code. The next free
   number is `20261231258000` (`20261231257000_weekly_plan.sql` is written on the branch `absolute-week` and not live). If `scheduler/` changed too, that goes first of all: push only that commit (`git push https://github.com/fenricbathri-sketch/ALL_IN_ONE.git <commit>:main`), wait for `npm run engine:live -- <commit>`, then migrate, then push the rest.
   Then push without force to both: `git push https://github.com/fenricbathri-sketch/ALL_IN_ONE.git main:main` (official; **a push here deploys the live site**, about 1 minute)
   and `git push origin main:main` (the `Bathri-X` copy, does not deploy).
   The automatic check sometimes refuses the push. Then update and commit this file first, and make the same push once more as the last call of the turn, so Bathri can allow it.
4. Live check: the `assets/index-*.js` name on the live page equals the one in `web/dist/assets`; `/api/health` 200; the changed page works.
   If the live site is broken: `git revert` the bad commit, test, push that, and tell Bathri. Never rewrite history; a migration is put right by a new one.

**Facts**
- Live site: https://allinone-production-baff1c39.up.railway.app (Railway service `ALL_IN_ONE`). The Railway account connected to Claude shows
  only Multi-Branch, so Railway settings of Clevermate are Bathri's to change.
- `npm run dev` (port 3000) uses the **live** database. Family codes cannot be made there: the secret is only on the live site.
- Many reloads in a row bring 429 for a minute, and the first call after a pause can bring 503 while the engine wakes up. Neither is a bug.
- A browser may show the old version once or twice after a release: reload.
- The coach picker in the student form shows only coaches who teach that level.
- The family code routes: `POST /api/family-app/families/:id/code` needs `seen_hint`; without it 409 when a code exists.
- "New class" in the Day Planner reaches the coaches only in a **published** month. In a draft month there are no `class_sessions` at all.
- Opening the Action Center board or Schedule → Changes runs the automatic repairs: a `student_added` of the last 72 hours can get classes. While test
  students are active, open a section directly instead: `/schedule/attention?section=absences`.
- Testing on the live site without touching sign-in tokens: let the page do its own requests and read the answers with `page.on('response')` in Playwright. A read-only picture of all tables (rows and a checksum for each) before and after a test shows at once what was left behind.
- To build a month as a test, take one that does not exist yet, never January. No button removes one draft month afterwards.
- Undo a tested scheduled class in this order: cancel the absence case, remove the class row, then Reverse the attendance. Otherwise Reverse opens a new absence case.
- The workspace menu, its pages and Finish class all follow one thing: the account's coach profile is `active`. "+ Coach" switches it on, a downgrade switches it off; the row is
  never deleted. An open window follows by itself, usually within a minute.
- A downgraded person leaves the Coaches → Current list and is found under Coaches → Admins.
- The owner's own account cannot go through Change role. From the code (not tried): the owner can add coaching to it with Add Coach role in Coaches → Admins.
- Before `npm run dev`: port 3000 must be free. Stopping the task leaves the Node server running; stop that process too.
- In Finish class, a student's name opens the profile; the tick box marks absent.
- When Python or Node stops without a reason ("Segmentation fault", "paging file is too small", "Zone Allocation failed"), the computer is out of memory: every open Claude chat keeps its helper programs running (2026-12-29: 15 old chats, about 10 GB).
  Do not close them yourself: ask Bathri to close old chats, and run big tests one after the other. Seen again on 2026-12-30: with two scheduler groups side by side even the golden snapshot fails; alone it takes 4 minutes here. Cycle 17: 121 Node programs were open and Windows had 55 MB left; even `cat` in Git Bash failed ("fork: Resource temporarily unavailable"). After the app was restarted 8 GB were free. PowerShell and the Read tool still worked.

**Testing without live data:** `createTestDb()` in `web/scripts/db/harness.ts` makes an in-memory database with all migrations. A small local HTTP server
(not in the repository: write it in a temporary folder) that answers Supabase's `/auth/v1/user`, `/rest/v1/rpc/*` and `/rest/v1/<table>` from it lets the real `server.ts` run against it. Set in the
environment: `PORT`, `SUPABASE_URL`, `VITE_SUPABASE_URL`, made-up keys, and `SCHEDULER_URL` to a dead address. Stop everything you started afterwards. The whole `scripts/test-security.ts` runs against it in half a
minute (`TEST_API_BASE`, a made-up `TEST_DELETE_PIN`): do that before a live run. Embedded selects (`a(b)`) must be answered too. With `TRUST_PROXY=1` and a different `X-Forwarded-For` for each request the request limit does not slow it down.
Three checks fail there only because it has no file storage and no login blocking.
- With `DISABLE_HMR=true` the local web server keeps old files: restart it after a change (then the Settings PIN is asked again).
- The Playwright browser can be held by an older Claude session ("Browser is already in use"): ask Bathri before closing that Chrome window. The sign-in stays saved.

---

## 6. Text for the Multi-Branch project

Up to date on 2026-12-29.

Update the last commit here before giving it to Bathri. Commits that change only documents may be left out of the list.

```
Sync from Clevermate. Its last code commit is 19e82f1 (repository fenricbathri-sketch/ALL_IN_ONE).
Read docs/branch/README.md, "The family app", first. Keep this order:
1. Sync normally up to 222bb12 (four older commits are still waiting) and run the tests.
2. Run: git merge -s ours e2ceda6
   Use exactly e2ceda6, never main. This marks Clevermate's 6 family commits as already
   here, because this project has its own copy of the family app.
3. Sync the rest as usual, up to 19e82f1: commits that change only documents, 1 sign-in fix (4422cc9),
   "My coaching" for Admin + Coach and Super Admin + Coach (cd7a031), three corrected
   texts (80bb939), the fix of Edit on a waiting class (c90869a, its test e205315), the workspace by
   account type (e062ddb), one shared full-colour layer behind every box (251c926, dd76f2d) and a text in Change role
   (bb11a17), and the monthly quota per batch type with a tournament switch for each type (1156c3c, e964989, 19e82f1;
   migration 20261231256000: run it dry first, it adds one column and changes no row). If this project has boxes of its own, move them onto components/ui/Overlay.tsx; the test
   server/lib/overlays.test.ts names them. The migration 20261231255000 re-creates the whole function account_delete
   to change one message: if this project has its own version, keep it and change only the message. Keep this project's
   branch rules: a person sees only their own classes and students, in their own branches.
4. Keep this project's own FAMILY_TOKEN_PEPPER, and never allow CLEV as an academy code.
Run all tests. Ask me before you change the live database or push to main.
```

---

## 7. How to update this file for the next cycle

**Right after reading it:** raise the cycle number and the date at the top, once per session, and add a line to the log (section 8): "started at step …", and commit it. Then the file is right even if the chat is deleted in the middle.

**When Bathri writes "stop":** start nothing new. Save what is found so far, also a half-finished step (write what is missing in it), then do points 1 to 8 below.

**After each finished step, and always before stopping:**
1. Correct "Where we are now" at the top, and finish this session's line in the log.
2. Section 4: tick what is finished with its result, add what was found or newly asked, and keep the order. The next session starts at the first
   open task; a task ON HOLD is not open. If a task is half done, write exactly where it stopped. Long findings go into the file the task names.
3. Section 3: the new commit on `main`, what is live, which tests ran, and what is not tested. Only facts that were checked.
4. Sections 2, 5 and 6: correct what is no longer true, and put the newest code commit in section 6.
5. Keep it short: when section 3 has more than about 15 rows, move the oldest to `docs/PROGRESS.md`; the same for test notes older than two cycles.
6. Leftover `zz_test_` records on the live site: list them here, or write "none".
7. Commit this file by name, but do not push it: a commit that changes only documents waits for the next release, because every push to the official copy restarts the live site.
8. **Make the prompt of section 1 ready for the next cycle:** only its first line (model and effort of the next step, table in `ABSOLUTE_WEEKLY_SCHEDULE.md`, section 6) and its point 3, "MY YES", change. Take out what is done, put in what Bathri allowed in this chat (only what they really wrote), and what still needs a yes. Then give Bathri the prompt exactly as it stands there, and tell them to set the model and effort first.

**Leftover test records on the live site:** the inactive account `zz_test_h8kf8` (Admin + Coach; Coaches → Past) and the student CMI1009 (`zz_test_One`, in Students → Deleted). The database keeps both because
attendance records belong to them: four, all reversed, they count for nothing. Only a Force delete removes them. Also the account's seven class logs `zz_test_Class A`, `B`, `C` of 2026-12-28 and `zz_test_Scheduled 1` to `4` of
2026-12-29 (Coaches → Classes; Delete there needs the deletion PIN), its seven requests (four approved, three withdrawn), and one closed web deletion request `zz_test Parent` on the Mobile app page. No test class, no test family.
From cycle 13 (J8): four students in Students → Deleted, `zz_test_Ind` CMI3011, `zz_test_Group` CMG4010, `zz_test_Own` CMG4011, `zz_test_Squad` CMS4011 (only a Force delete removes them), and the draft month **February 2027**, built again with the normal settings and without test students.
The app has no button that removes one draft month; it is only a draft and may be built again at any time.

## 8. Log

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
| 14 | 2026-12-29/30 | Started at L1 (b), point 1. Done: L1 (b) (sample page tried and completed), L2a (design checked by the advisor and three reviewers), L2b (tables and search functions, in memory only), L2c (class length instead of 60 minutes in the engine). Found: a class length of its own for each batch type cannot be planned today; the calendar file gives classes of no length. Bathri's answers written down (place: tab of the Action Center). Next: L2c2, then L2d. Nothing pushed |
| 15 | 2026-12-30 | Started at L2c2: calendar file corrected, golden snapshot recorded for it and compared (only end times and the recording day differ). New rule: tests are written down and go to Gemini. L2d: first version of the search written, never run, one mistake known; stopped by Bathri there. No test was run, the Gemini test file is not written yet. Nothing pushed |
| 16 | 2026-12-30 | Started at L2d, "What is missing", point 1. Points 1 to 3 done: the known mistake and six more in the search corrected, the task registered; tests written (`test_weekly_search.py`). Stopped by Bathri in point 4: the bench and the test file for Gemini are not written. Nothing was run, nothing pushed |
| 17 | 2026-12-30 | Started at L2d, "What is missing", point 4. Done: test file read through (no mistake found), the advisor asked, one more mistake in the search corrected (several classes at once with Mixed levels). Stopped by Bathri before 4 a: the new test cases, the bench and the test file for Gemini are not written. Only a syntax check, nothing was run, nothing pushed |
| 18 | 2026-12-30 | Started at L2d, "What is missing", point 4 a |

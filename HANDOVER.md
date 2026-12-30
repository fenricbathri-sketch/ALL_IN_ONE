# HANDOVER: Clevermate, from one session to the next

**Cycle 19 · last updated 2026-12-30.** Bathri often deletes the whole chat, so this file is the memory between sessions.
Bathri is the owner of the academy and of this app; the words of the project are explained in CLAUDE.md. This file is never deleted. Every session reads it first and updates it before it stops (section 7).

**Where we are now.** One task is open: **task L, the Absolute Weekly Schedule** with its heatmap, a tab of the Action Center page. The tables, the search and the file with all numbers are written; the search and the numbers have **never run**. Bathri gives the tests to Gemini. **Go on at section 4: first look whether Gemini's report is there, then L2f.**

**The newest version of this file is on the branch `absolute-week`** (check with `git branch --show-current`, do not switch to `main`; `main` has an older copy).

**Warning:** a push of `main` or `npm run db:migrate` from this branch would release task L: neither without a new yes from Bathri.

**Read only what the step needs (Bathri, 2026-12-30: the chat fills too fast).** At the start: this file and `ABSOLUTE_WEEKLY_SCHEDULE.md`, nothing else (CLAUDE.md is loaded by itself). Each open step there names its own files. Read a long file in parts: find the place with a search first, then read only those lines. Never open again what is described here. Do not print whole files or long test output into the chat.

---

## 1. The prompt for a new session

It fits every session. Only its first line (model and effort) and its point 3, "MY YES", change: each session brings them up to date before it stops (section 7, point 8).

```
MODEL AND EFFORT I set for this session: Opus 5.6, high. If you are not running on it, tell me first.
Work in the folder c:\Users\Bathrinath\Downloads\Clevermate.

1. READ. Stay on the git branch absolute-week. Read HANDOVER.md completely, then ABSOLUTE_WEEKLY_SCHEDULE.md.
   Then only the files, and only the parts of them, that the next open step names. Do not read everything:
   the chat fills too fast. I delete the old chats, so these files are your only memory. If this prompt and
   HANDOVER.md do not agree about the work, HANDOVER.md is right.

2. PREPARE THE NEXT CYCLE. Right after reading, before any other work: raise the cycle number in
   HANDOVER.md, add a line to its log with the step you start at, and commit it.

3. MY YES for this session:
   - Yes: go on building task L (Absolute Weekly Schedule with the heatmap) on this computer, on the branch
     absolute-week, in the order of HANDOVER.md, section 4:
     a) If docs/fixes/GEMINI_REPORT_2026-12-30.md is there: read it first, check each finding in the code,
        correct it, tick L2c2, L2d and L2e where they passed.
     b) Then L2f (the two routes, in web/). c) L2g, the look and the tab, only in a fresh chat. d) L2h.
     Done, do not do it again: L0, L1, L2a, L2b, L2c, the points 1 to 5 of L2d, the writing of L2e.
   - As long as Gemini's report is not there, change nothing in the folder scheduler/.
   - The golden snapshot is recorded. Without a new yes from me nobody records it again.
   - The look of the sample page is approved. Make the design even better and more attractive, with the
     skills /unslop:unslop and /frontend-design (step L2g).
   - The Absolute Schedule is a tab in the existing Action Center page. No new page.
   - The class length is flexible (1 h, 1 h 30, 2 h), one length for the whole academy; 1 hour is the normal case.
   - Monthly quota: most academies 8, some 12, some 10, 11 or 15 (then the weightage). Tournaments on or off.
     The days a week are worked out from that and shown beside the monthly quota.
   - One coach for each student is the aim. A second coach only when it is impossible otherwise: Individual
     1 class, Squad 2, Group 3 a month. First Individual, then Squad, then Group.
   - A place is found in this order: the student's own times, a free seat in an existing batch (Squad, Group),
     a new slot with a free coach, else the Admin asks the parent.
   - The "Absolute schedule" button is at every change of a class. OFF = compensation class.
   - Add the Absolute vacant batches (choose batch type and level, green = the coach's preferred time, another
     colour = ask the coach first, copy the free times). Today's Vacant batches and the monthly scheduler stay.
   - Task J (monthly quota) is live and tested. Do not do it again.
   - Not yet: putting any part of task L live (no push of it, no db:migrate on the live database), and
     turning it on for a real month. Ask me first.

4. WORK. Do the open steps in their order, each exactly as written, and leave none out. Follow the rules in
   section 2 of HANDOVER.md. Use a skill, the advisor or a helper agent only at the step where the table in
   section 4 names it; I allow them. What I have decided is in the files: do not ask me the same things again.

5. CONNECTED. The Absolute Weekly Schedule leads. The month is made from it and is used to find problems, and
   problems go to the Action Center we have. Every change must show up by itself everywhere it matters,
   quickly, like real time. Write a test for Gemini for it: two open windows, every kind of change, and how
   long it takes (it belongs to L2g and L4).

6. LIMITS. Do not start a task marked ON HOLD. For a task marked THINKING ONLY build nothing.

7. TESTS go to Gemini. Do not run tests yourself, only syntax and type checks. Write the tests and a complete,
   detailed test file (docs/GEMINI_TESTS_<date>.md) and give me one prompt for Gemini that points to it.
   Ask me only for things that only I can do or decide.

8. SAVE AFTER EVERY STEP. Write what you did and found into the file the task names, tick the step, and commit.
   Never keep a finding only in the chat.

9. STOP IN TIME. Do one big step for each chat (L2f, or L2g part 1, or L2g part 2), then stop. Stop earlier when
   the chat gets long, and at once when I write "stop": start nothing new, never leave a release half done, save
   the half-finished step with everything that is still missing in it, and update HANDOVER.md as its section 7
   says. Rewrite the prompt in its section 1 for the next cycle (model and effort, my yes, the step to start at).
   Keep HANDOVER.md and ABSOLUTE_WEEKLY_SCHEDULE.md short: move finished work into the archive file. Commit it.

10. AT THE END tell me in simple words: what is done, what you found, what is left, what you need from me, and
    which model and effort the next step needs. Then give me the prompt of section 1 of HANDOVER.md in one block
    that I can copy.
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

Everything up to cycle 13 is **live and tested** (family app, My coaching, the full-colour boxes, monthly quota per batch type). Last live code commit `19e82f1`; `main` on both GitHub copies `79f54c5`; live database: all migrations up to `20261231256000`. Details, test lists and the finished tasks A to K: `docs/HANDOVER_ARCHIVE_2026-12-30.md` (search in it, do not read it at the start).

**On the branch `absolute-week`, nothing pushed, nothing live:**

| Part | Commit | State |
|---|---|---|
| Tables and database functions, migration `20261231257000` | `40f1732` | tested in memory only (cycle 14) |
| Class length in the engine (L2c) | `611c6b3` | tested (cycle 14) |
| Calendar file, golden snapshot recorded (L2c2) | `4c22f03` | **waits for Gemini** |
| The search for one fixed week, its tests, its address `POST /api/v2/weekly-plan/search` (L2d) | `7db9827`, `34eec3c`, `479c591`, `2b15d11` | **never run, waits for Gemini** |
| Bench `scheduler/bench/weekly_week.py` | `3a8c5fe` | **never run, waits for Gemini** |
| Rows, boxes, numbers and "covered": `web/shared/weeklyPlan.ts` with `web/server/lib/weeklyPlan.test.ts` (L2e) | `f2a478d` | types checked, **tests never run, waits for Gemini** |

**Not tested yet:** Publish on the live site (left to Bathri); real phones; phone notifications. All suites together belong to L2h.

---

## 4. What to do next, in this order

Tasks A to K are done (archive). **Open: task L, build the Absolute Weekly Schedule** (Bathri, 2026-12-29: "all 18 accepted , and Build B also"). Its file is `ABSOLUTE_WEEKLY_SCHEDULE.md`; section 5 there has every step. Mark a finished step `[x]` with the date and one line of result.

**First: is `docs/fixes/GEMINI_REPORT_2026-12-30.md` there?**

- [ ] **Way 1, the report is there.** Read it. Check every finding in the code before believing it (a test can be wrong too). Correct, add a test for each real mistake, write a short second test file for what has to run again. Tick L2c2, L2d and L2e only when their part passed. Bench below 89 / 107 / 123 / 124: do step 6 of L2d. Then go on with Way 2.
- [ ] **Way 2, no report yet (or it is worked in).** Do **L2f** in `web/`, exactly as written in `ABSOLUTE_WEEKLY_SCHEDULE.md`. **Until the report is there, change nothing in `scheduler/`:** Gemini compares its last commit with `2b15d11`.
- [ ] Then **L2g** (the look, then the tab): only in a **fresh chat** of its own, it needs a lot of room.
- [ ] Then **L2h**, and ask Bathri for the release.

**The prompt for Gemini** (given to Bathri on 2026-12-30; the same text again when they ask):

```
You are the tester of the project in the folder C:\Users\Bathrinath\Downloads\Clevermate (Windows 11, use Git Bash).
Read the file docs/GEMINI_TESTS_2026-12-30.md completely, then do exactly what it says, step by step, in its order.
The most important rules, all of them are in that file:
1. You only test. Change no file except your report. Repair nothing, not even something small.
2. Never commit, push, switch the branch, reset, stash or clean. Never use --record or --update.
3. Never touch a real database, a .env file or the folder legacy/.
4. Run one step after the other, never two at the same time: the computer has little memory.
5. Write each result into docs/fixes/GEMINI_REPORT_2026-12-30.md right after the step, in the form of section 9.
   Write only what you really saw. Not run = "not run" and why. Skipped = "not proven", never "passed".
6. If the check in section 3 is not right (branch, commit, free space, memory), stop and tell me.
Failures are expected, because this code has never run. They help. Do not hide or shorten them.
At the end tell me in three lines: what passed, what failed, and where the report is.
```

**Skills Bathri named, and where each fits.** Do not load all of them at the start: each one costs room.

| Skill | When |
|---|---|
| `advisor` (a tool) | before a new step is built, and when it is done |
| `unslop:unslop`, `frontend-design`, `dataviz`, `ui-design-review:ui-review` | L2g only |
| `security-review` | L2f and L4 |
| `egm-*` | Claude cannot start them, only a person can type them. Their reviewers can be started as helpers (`egm:egm-comprehension`, `egm:egm-implementation-readiness` …), for a design or a document. `egm-bootstrap` is left out: it writes README files all over the project |
| `deep-research`, `archify` | done in task K; needed again only for a new question or picture |
| `debug`, `run-skill-generator`, `skill-finder` | not there for Claude. `skill-doctor`: only Bathri can type it |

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
5. Keep it short: when section 3 has more than about 15 rows, move the oldest to `docs/HANDOVER_ARCHIVE_2026-12-30.md`; the same for finished steps, their descriptions and test notes. This file should stay under about 35 KB, `ABSOLUTE_WEEKLY_SCHEDULE.md` too: both are read completely in every session.
6. Leftover `zz_test_` records on the live site: list them here, or write "none".
7. Commit this file by name, but do not push it: a commit that changes only documents waits for the next release, because every push to the official copy restarts the live site.
8. **Make the prompt of section 1 ready for the next cycle:** only its first line (model and effort of the next step, table in `ABSOLUTE_WEEKLY_SCHEDULE.md`, section 6) and its point 3, "MY YES", change. Take out what is done, put in what Bathri allowed in this chat (only what they really wrote), and what still needs a yes. Then give Bathri the prompt exactly as it stands there, and tell them to set the model and effort first.

**Leftover test records on the live site:** the inactive account `zz_test_h8kf8` (Admin + Coach; Coaches → Past) and the student CMI1009 (`zz_test_One`, in Students → Deleted). The database keeps both because
attendance records belong to them: four, all reversed, they count for nothing. Only a Force delete removes them. Also the account's seven class logs `zz_test_Class A`, `B`, `C` of 2026-12-28 and `zz_test_Scheduled 1` to `4` of
2026-12-29 (Coaches → Classes; Delete there needs the deletion PIN), its seven requests (four approved, three withdrawn), and one closed web deletion request `zz_test Parent` on the Mobile app page. No test class, no test family.
From cycle 13 (J8): four students in Students → Deleted, `zz_test_Ind` CMI3011, `zz_test_Group` CMG4010, `zz_test_Own` CMG4011, `zz_test_Squad` CMS4011 (only a Force delete removes them), and the draft month **February 2027**, built again with the normal settings and without test students.
The app has no button that removes one draft month; it is only a draft and may be built again at any time.

## 8. Log

Cycles 1 to 13: `docs/HANDOVER_ARCHIVE_2026-12-30.md`.

| Cycle | Date | In one line |
|---|---|---|
| 14 | 2026-12-29/30 | Started at L1 (b), point 1. Done: L1 (b) (sample page tried and completed), L2a (design checked by the advisor and three reviewers), L2b (tables and search functions, in memory only), L2c (class length instead of 60 minutes in the engine). Found: a class length of its own for each batch type cannot be planned today; the calendar file gives classes of no length. Bathri's answers written down (place: tab of the Action Center). Next: L2c2, then L2d. Nothing pushed |
| 15 | 2026-12-30 | Started at L2c2: calendar file corrected, golden snapshot recorded for it and compared (only end times and the recording day differ). New rule: tests are written down and go to Gemini. L2d: first version of the search written, never run, one mistake known; stopped by Bathri there. No test was run, the Gemini test file is not written yet. Nothing pushed |
| 16 | 2026-12-30 | Started at L2d, "What is missing", point 1. Points 1 to 3 done: the known mistake and six more in the search corrected, the task registered; tests written (`test_weekly_search.py`). Stopped by Bathri in point 4: the bench and the test file for Gemini are not written. Nothing was run, nothing pushed |
| 17 | 2026-12-30 | Started at L2d, "What is missing", point 4. Done: test file read through (no mistake found), the advisor asked, one more mistake in the search corrected (several classes at once with Mixed levels). Stopped by Bathri before 4 a: the new test cases, the bench and the test file for Gemini are not written. Only a syntax check, nothing was run, nothing pushed |
| 18 | 2026-12-30 | Started at L2d, "What is missing", point 4 a. Done: points 4 a to c and 5 (tests for several classes at once, the bench, the test file and the prompt for Gemini), an address in the engine that starts the search, L2e written (all numbers of the heatmap in one file, with tests). Bathri said stop: the chat fills too fast. Finished work moved to an archive file, a rule "read only what the step needs". Only syntax and type checks, nothing was run, nothing pushed |
| 19 | 2026-12-30 | Started at L2f, point 1 (Way 2: Gemini's report was there but still "pending", it was testing at that moment) |

# HANDOVER: Clevermate, from one session to the next

**Cycle 23 · last updated 2026-12-30.** Bathri often deletes the whole chat, so this file is the memory between sessions.
Bathri is the owner of the academy and of this app; the words of the project are explained in CLAUDE.md. This file is never deleted. Every session reads it first and updates it before it stops (section 7).

**Where we are now.** One task is open: **task L, the Absolute Weekly Schedule** with its heatmap, a tab of the Action Center page. The tables, the search, the numbers and the two routes are written. The tab in the app (L2g part 2) is written, **was opened and looked at in cycle 22, and what was wrong is corrected**. Bathri stopped cycle 22 right before the second question to the advisor. **Missing: the advisor, the tests, the test file for Gemini, the docs. Go on at section 4, point 1, c2.** Nothing of cycle 22 was tested by a test program, only types and by eye. No test run is open, no program is running, every folder may be changed.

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
     a) Finish L2g part 2, the tab in the app: section 4, point 1, from c2 to f. The code is written and was
        looked at in the app, do NOT write it again. Missing: the advisor once more, the tests, the test file
        and the prompt for Gemini, the docs.
     b) Then, in a chat of its own and only after Gemini's report, L2h.
     Done, do not do it again: L0, L1, L2a to L2f, L2g part 1 (the look), the four colour steps of the heatmap,
     the shared check every 10 seconds, the stand-in, looking at the tab (points a and b), the UI review (c).
   - The heatmaps must look good and be easy to read in dark mode too, in every look, also when I switch while
     the page is open. This was checked in the app in cycle 22. When you change a colour, check it again there.
   - If I give you wishes for the look together with this prompt, put them into the sample page first.
   - The golden snapshot is recorded. Without a new yes from me nobody records it again.
   - When this prompt comes without wishes for the look, I agree with the sample page as it is now: the tab in
     the app must look like it, in the app's own tokens, looks and components.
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

7. TESTS go to Gemini. Do not run tests yourself, only syntax and type checks. Starting the stand-in and
   looking at the pages in a browser is your work, not Gemini's. Write the tests and a complete,
   detailed test file (docs/GEMINI_TESTS_<date>.md) and give me one prompt for Gemini that points to it.
   Ask me only for things that only I can do or decide.

8. SAVE AFTER EVERY STEP. Write what you did and found into the file the task names, tick the step, and commit.
   Never keep a finding only in the chat.

9. STOP IN TIME. Do one big step for each chat (the rest of L2g part 2, or L2h), then stop. Stop earlier when
   the chat gets long, and at once when I write "stop": start nothing new, never leave a release half done, save
   the half-finished step with everything that is still missing in it, and update HANDOVER.md as its section 7
   says. Rewrite the prompt in its section 1 for the next cycle (model and effort, my yes, the step to start at),
   every time, also when I stop you in the middle: the prompt you give me must never be the old one.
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
| Calendar file, golden snapshot recorded (L2c2) | `4c22f03` | tested by Gemini, 2026-12-30 |
| The search for one fixed week, its address, its bench (L2d) | `7db9827` to `3a8c5fe` | tested by Gemini, 2026-12-30 |
| Rows, boxes, numbers and "covered": `web/shared/weeklyPlan.ts` (L2e) | `f2a478d` | tested by Gemini, 2026-12-30 |
| The two routes, the fingerprint, migration `20261231258000` (L2f) | `948aaf8`, `4038722`, `491bee3` | tested by Gemini, 2026-12-30 |
| The look: sample page in the frame, tokens and looks of the app, two views (L2g part 1) | `a273597`, `2645198`, `1e3be70` | tried in a browser: 1440, 768, 390, all seven looks; only a sample, no app code |
| Heatmap in four colour steps, dark mode as clear as light (sample page) | `b4b1951` | looked at in light and dark; contrast measured in the browser in all seven looks: at least 4.8 : 1 |
| **The tab in the app (L2g part 2)** | `5fdb0c0`, corrected in `c0af6e6`, `91c8ca9`, `9d5af34` | **looked at in the app (cycle 22), no test has run** |
| Corrections in both migrations of task L (`257000`: a change taken back is searched again; `258000`: fingerprint 0.1 s instead of 4.6 s) | `c0af6e6`, `91c8ca9` | same value as before proven with 200 students; **their tests must run again** |
| The shared check every 10 seconds while a window is used, 30 after a quiet minute | `7520b2a` | **types only, not tested** |
| The stand-in for the whole app, `web/scripts/stand-in.ts` + `stand-in-guard.cjs` | `2fb776e` | runs; proven that it reaches nothing live |

**Not tested yet:** Publish on the live site (left to Bathri); real phones; phone notifications. All suites together belong to L2h.

---

## 4. What to do next, in this order

Tasks A to K are done (archive). **Open: task L, build the Absolute Weekly Schedule** (Bathri, 2026-12-29: "all 18 accepted , and Build B also"). Its file is `ABSOLUTE_WEEKLY_SCHEDULE.md`; section 5 there has every step. Mark a finished step `[x]` with the date and one line of result.

- [ ] **1. The rest of L2g part 2, the tab in the app** (17 file, section 10, "Built in L2g part 2": files, decisions). Commit after each point:
  - [x] **a) The stand-in runs, b) looked at in the app, c) UI review** (2026-12-30, cycle 22). All widths, looks and states, 200 students, coach refused. Pictures: `docs/samples/absolute_schedule/app_*.png`; what was wrong and is corrected: `ABSOLUTE_WEEKLY_SCHEDULE.md`, section 7. Not seen: the link on Student schedule (needs the real engine; only read).
  - [ ] **c2) Ask the `advisor` once more** about the finished tab (not done: stopped here). Say what cycle 22 changed (`ABSOLUTE_WEEKLY_SCHEDULE.md`, section 7, first point) and ask above all about: the new rule for automatic searches (can it go round in a circle?), the fingerprint, the order "busy / load" in `useWeeklyPlan.ts`. Correct what counts.
  - [ ] **d) Tests** (write, do not run; only `npx tsc --noEmit -p .` in `web/`):
    1. New `web/server/lib/weeklyPlanPage.test.ts` for `web/src/features/weeklyPlan/logic.ts`: `nextStep`, `pageState` (every state), `heatStep`, `typeColours` with 9 types and a hidden one, `nextBox`, `usualQuota`, `countText`, `failText`, `reasonText`, `weeklyLink`; and for `checkGap` in `web/src/lib/useLiveVersion.ts` (10 s, 30 s after 1 minute, 2 minutes after 5, 5 minutes after 30, never under 30 s through the web server).
    2. In the same file or one beside it: `actionLabel('weekly_plan.search')` = "Absolute Schedule · search", other actions as before (`web/src/pages/AuditPage.tsx`); `toRecentChange` gives `quiet: true` only for an automatic search (`web/src/features/schedule/RecentChanges.tsx`). If importing these pages into a test does not work, say so in the Gemini file and let it be looked at in the browser.
    3. In `web/scripts/db/weeklyPlanInput.test.ts`: the fingerprint of 200 students takes under 1 second (it was 4.6 s; the pattern for the students is at the top of `web/scripts/stand-in.ts`).
    4. **Already changed in cycle 22, never run:** `web/scripts/db/weeklyPlan.test.ts` (new: "a change that is taken back is searched again by itself"), `web/server/lib/weeklyPlanRoutes.test.ts` (the same rule, turned around).
  - [ ] **e) `docs/GEMINI_TESTS_<date>_L2g.md`** and one prompt (text below). In it, in this order: types; security registry; contrast (`npm run check:contrast`, it checks the heatmap too); the unit tests `weeklyPlanPage`, `weeklyPlan`, `weeklyPlanRoutes`, `fixedValues`, `overlays`, `contrast`; the database tests `weeklyPlan`, `weeklyPlanInput` and their neighbours (both migrations changed); then the page with the stand-in (`cd web && npx tsx scripts/stand-in.ts`, wait for "Clevermate running", end with `http://127.0.0.1:3301/__stop`; after a new start sign out and in again; at most 120 requests a minute, so many reloads give "Too many requests": wait a minute, no mistake); a coach is refused (page and both routes, 403); a change taken back is searched again without a click; no pop-up for an automatic search; **watch whether the page ever goes to "Schedule issues" without a click** (seen once in cycle 22, not found again); and the **two open windows side by side** (a covered window counts as hidden, stops asking and draws only once a second). Window B is clicked less than a minute before each change. For each change write down two times: until B says that something has changed, and until B shows the new proposal. Changes: the rows student, coach and settings of the table in `ABSOLUTE_WEEKLY_SCHEDULE.md`, section 4. Expected: 10 seconds and a little, plus the search. (One window, cycle 22: noticed after 3.8 to 9.2 s, new week 5 to 7 s later.)
  - [ ] **f) Docs:** `docs/DECISIONS.md` (check every 10 seconds; four colour steps; keys of the Action Center only while their list is on the screen; an automatic search counts only the newest search and the newest proposal; it makes no pop-up), `docs/NAVIGATION.md` (the new tab), `web/scripts/stand-in.ts` named in section 5 of this file under "Testing without live data", this file. Tick L2g only after Gemini's report.

  Helper scripts of cycle 22 for the browser (Playwright, `browser_run_code_unsafe` with `filename`) are in the ignored folder `.playwright-mcp/wk/`: `looks.js`, `states.js`, `more.js`, `sizes.js`, `links2.js`, `audit.js`, `pics.js`. They may be gone; nothing depends on them.
- [ ] Then **L2h**, and ask Bathri for the release.

Gemini has nothing open. Both reports (`docs/fixes/GEMINI_REPORT_2026-12-30.md` and `…_L2f.md`) are worked in. As the pattern for the next test file take `docs/GEMINI_TESTS_2026-12-30_L2f.md`, and for the prompt this text:

```
You are the tester of the project in the folder C:\Users\Bathrinath\Downloads\Clevermate (Windows 11, use Git Bash).
Read the file docs/GEMINI_TESTS_<date>_<step>.md completely, then do exactly what it says, step by step, in its order.
The most important rules, all of them are in that file:
1. You only test. Change no file except your report. Repair nothing, not even something small.
2. Never commit, push, switch the branch, reset, stash or clean.
3. Never touch a real database, a .env file or the folder legacy/.
4. Run one step after the other, never two at the same time: the computer has little memory.
5. Write each result into the new file docs/fixes/GEMINI_REPORT_<date>_<step>.md right after the step, in the form the
   file shows. Write only what you really saw. Not run = "not run" and why. Skipped = "not proven", never "passed".
6. If the check at its start is not right (branch, commit, free space, memory), stop and tell me.
Failures are expected, because these tests have never run. They help. Do not hide or shorten them.
At the end tell me in three lines: what passed, what failed, and where the report is.
```

**Skills Bathri named, and where each fits.** Do not load all of them at the start: each one costs room.

| Skill | When |
|---|---|
| `advisor` (a tool) | before a new step is built, and when it is done |
| `unslop:unslop`, `frontend-design`, `dataviz` | done (L2g parts 1 and 2; the first two loaded again in cycle 22 because Bathri named them), do not load them again, they are long: their result is the 17 file, section 10, "The look" |
| `ui-design-review:ui-review` | done in cycle 22 on the page in the app |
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
   number is `20261231259000` (`20261231257000_weekly_plan.sql` and `20261231258000_weekly_plan_routes.sql` are written on the branch `absolute-week` and not live). If `scheduler/` changed too, that goes first of all: push only that commit (`git push https://github.com/fenricbathri-sketch/ALL_IN_ONE.git <commit>:main`), wait for `npm run engine:live -- <commit>`, then migrate, then push the rest.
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

Cycles 1 to 20: `docs/HANDOVER_ARCHIVE_2026-12-30.md`.

| Cycle | Date | In one line |
|---|---|---|
| 21 | 2026-12-30 | Started at L2g part 2, the tab in the app. Done: the heatmap in four colour steps, dark mode as clear as light (sample page, all looks measured); the tab written (page, states, links, search by itself); the shared check every 10 seconds; a stand-in for the whole app written. Bathri said stop before its first start: nothing of the app code was opened in a browser or tested, only types. Nothing pushed |
| 22 | 2026-12-30 | Started at L2g part 2, point 1 a. Done: the stand-in runs and is closed against `.env` and the internet; the tab looked at in every state, size and look; the UI review; corrected: the slow fingerprint (4.6 s to 0.1 s), a change taken back, the jumping message, the pop-up, filters, touch sizes, stripes in High contrast. Stopped by Bathri before the advisor (c2): tests, Gemini file and docs are open. Only types checked, nothing pushed, nothing live |
| 23 | 2026-12-30 | Started at L2g part 2, point 1, c2 (the advisor, then tests, Gemini file, docs) |

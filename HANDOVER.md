# HANDOVER: Clevermate, from one session to the next

**Cycle 34 · last updated 2027-01-01.** Bathri often deletes the whole chat, so this file is the memory between sessions.
Bathri is the owner of the academy and of this app; the words of the project are explained in CLAUDE.md. This file is never deleted. Every session reads it first and updates it before it stops (section 7).

**Where we are now.** Two things wait for **one** report, Gemini's run 11 (`docs/GEMINI_TESTS_2027-01-01_RUN11.md`). **(1) The corrections of run 9 (F01 to F07):** run 10 was nearly clean; its two real faults are corrected on local `main` (`f7c6c8a`) and merged. **Not pushed, not live**; the release needs run 11 and a yes from Bathri (section 4, point 5). **(2) Task L, the Absolute Weekly Schedule:** L2, the tab only to look at, is live. L3a is done. **L3b is written (`420ad25`) and never run.** L3c to L3f, L4, L4v, L5 and L6 are not built. Bathri wrote "stop" at the end of cycle 33: everything is committed, nothing is half changed. No program is running.

**The newest version of this file is on the branch `absolute-week`** (check with `git branch --show-current`). Work on task L goes on there. Live is `acefc81` (= `origin/main`); local `main` is five commits ahead of it (the corrections of runs 9 and 10), not pushed.

**Warning:** the next part of task L goes live only with a new yes from Bathri. A small fix of the live site is made on `main`, then merged into `absolute-week`.

**Read only what the step needs (Bathri, 2026-12-30: the chat fills too fast).** At the start: this file and `ABSOLUTE_WEEKLY_SCHEDULE.md`, nothing else (CLAUDE.md is loaded by itself). Each open step there names its own files. Read a long file in parts: find the place with a search first, then read only those lines. Never open again what is described here. Do not print whole files or long test output into the chat.

---

## 1. The prompt for a new session

**It stays this short, under 20 lines (Bathri, 2026-12-30: "why everytime this much of big prompt").** Only the model line, NEXT STEP, ALLOWED and ASK ME FIRST change; the lines about raising the cycle and saving stay in every prompt (Bathri: "we often delete the entire session"). "The Gemini prompt" only when a test file was written. Rules go into section 2, decisions into `ABSOLUTE_WEEKLY_SCHEDULE.md`, section 2, finished work into section 3: never into the prompt.

```
Model and effort I set: Opus 5.6, xhigh. If you are not running on it, tell me first.
Folder: c:\Users\Bathrinath\Downloads\Clevermate, branch absolute-week.

Read HANDOVER.md, then ABSOLUTE_WEEKLY_SCHEDULE.md. My rules, my decisions and the finished work
are in them: follow them, do not ask me about them again, do nothing twice.
Right after reading, before any other work, raise the cycle in HANDOVER.md (33 becomes 34), add its
log line and commit (its section 7).

NEXT STEP: Gemini's report of run 11 (docs/fixes/GEMINI_REPORT_2027-01-01_RUN11.md; not there: tell me,
give me the Gemini prompt again and stop). Correct what failed, tick L3b, ask the advisor once, then ask me about the release (HANDOVER.md, section 4, point 5).
Then build L3c (ABSOLUTE_WEEKLY_SCHEDULE.md, section 5). Only L3c, then stop.
ALLOWED: work on this computer, on this branch; corrections of web/ on local main, then merged. No push.
ASK ME FIRST: push, live database, live settings, new golden snapshot, turning it on for a real month.

I often delete the whole chat. So after each point, and before you stop, save everything in these two
files as section 7 says, also the prompt for the next cycle, and commit.
At the end tell me in simple words: what is done, what is left, what you need from me.
Then give me the Gemini prompt, and the next prompt in this same short form.
```

---

## 2. Rules and permissions

**How every session works (from Bathri's earlier long prompt)**
- Right after reading: raise the cycle number, add the log line, commit (section 7).
- When the prompt and this file do not agree about the work, this file is right. Do the open steps in their order, each exactly as written, leave none out.
- Save after every step: write what was done and found into the file the task names, tick the step, commit. Never keep a finding only in the chat.
- One big step for each chat (a report of Gemini, or one step like L2h), then stop. Stop earlier when the chat gets long, and at once when Bathri writes "stop".
- A skill, the advisor or a helper agent only at the step where the table in section 4 names it, or when Bathri names it. All of them are allowed.
- One tester at a time: on 2026-12-31 Claude and Gemini got the same prompt, and Claude wrote over Gemini's report (put back word for word).
- Claude runs only syntax and type checks. Starting the stand-in and looking at pages in a browser is Claude's work, not Gemini's.
- Ask Bathri only for what only they can do or decide.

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
- Live migrations are never edited (all up to `20261231258000`). A fix is a new, later file.
- Leave these untracked files alone, they are not Claude's: `.claude/`, `.vscode/`, `ACADEMY_TEST_PLAN.md`,
  `CLAUDE_CODE_FULL_PROJECT_FIX.md`, `CLAUDE_CODE_LOGICAL_FIXES.md`, `docs/qa/`, root `package-lock.json`. Stage files by name, never `git add -A`.

---

## 3. What is done

Everything up to cycle 13 is **live and tested** (family app, My coaching, the full-colour boxes, monthly quota per batch type). Last live code commit `3418bea`; `main` on both GitHub copies `acefc81`; live database: all migrations up to `20261231258000`. Details, test lists and the finished tasks A to K: `docs/HANDOVER_ARCHIVE_2026-12-30.md` (search in it, do not read it at the start).

**Task L, step L2: all of this is live since 2026-12-30 (`acefc81`):**

| Part | Commit | State |
|---|---|---|
| L2a to L2f and the look: tables, class length, calendar file, search, numbers, routes, sample page | `40f1732` to `b4b1951` (each one: archive, end) | tested by Gemini, 2026-12-30 |
| **The tab in the app (L2g part 2)** | `5fdb0c0`, corrected in `c0af6e6`, `91c8ca9`, `9d5af34`, `dce03e4`, `f71d78c` | tested by Gemini, 2026-12-30: all passed (`GEMINI_REPORT_2026-12-30_L2g.md`) |
| **A refused or lost request is repeated by itself (cycle 24)** | `dc246d2`, `4a1d3f0`, `ec418bb` | tested by Gemini, 2026-12-30 (`GEMINI_REPORT_2026-12-30_L2g2.md`). Tried by Claude only, not in Gemini's file: "Try again" after the last repeat, access removed during a search. Not proven: coming back to the window with a real click (only imitated) |
| Corrections in both migrations of task L (`257000`: a change taken back is searched again; `258000`: fingerprint 0.1 s instead of 4.6 s) | `c0af6e6`, `91c8ca9` | tested by Gemini, 2026-12-30 (200 students: 0.09 s) |
| The shared check every 10 seconds while a window is used, 30 after a quiet minute | `7520b2a`, `dce03e4` | seen in the browser: 10.4 s after an own save (before: up to 19); tested by Gemini |
| Program for the two numbers, `scheduler/bench/weekly_demo.py` (cycle 25) | `d490832` | run once on the demo data, 2026-12-30 |
| Eight small corrections on the page (cycle 26) | `3f87869`, `3418bea` | tested by Gemini, 2026-12-30: all passed (`GEMINI_REPORT_2026-12-30_L2h2.md`) |
| L3a, the maker: `scheduler/app/engine_v2/weekly_maker.py`, `scheduler/tests/test_weekly_maker.py` (on the branch only, **not live**) | `03ca346`, `8b65a60`, `1473a08`, `87fef3d`, `d8b2d32` | tested by Gemini, 2026-12-30: 133 of 133, golden snapshot 4 of 4 (`GEMINI_REPORT_2026-12-30_L3a.md`). One older test of the search failed once; the test was wrong, corrected in `13bb6d2`: 10 of 10 (`GEMINI_REPORT_2026-12-31_L3a2.md`) |
| **Corrections of run 9 (F01 to F07 and small remarks)**, migration `20261231259000`. On local `main`, **not pushed, not live** | `01381ad`, `e30eacf`, `6b400cd`, `2c98d86`, `f7c6c8a`, `3527338` | tested by Gemini, run 10 (31 of 32 browser steps, 1145 tests) and run 11 (188 of 189 database tests, 4 browser steps, build). **`noSilentOverwrite.test.ts`: 6 of 7 in run 11, the seventh corrected in `3527338`, not run again** |
| L3b, the Sundays and a seat in another class: `weekly_maker.py`, `effective_schedule_service.py`, two test files (on the branch only) | `420ad25` | tested by Gemini, 2027-01-01 (run 11): 170 of 170, 190 + 167 neighbours (one skipped: computer too busy), golden snapshot 4 of 4 |
| The stand-in for the whole app, `web/scripts/stand-in.ts` + `stand-in-guard.cjs` | `2fb776e`, `61988e3` | runs; proven that it reaches nothing live; dates as Supabase sends them |

**Seen on the live site after the release:** the tab, a box and its details, "not covered" (13), 390 wide, Today, Schedule, Settings; no failed request, no error in the browser. Without sign-in the address answers 401; that a coach is refused was only tested before (security tests), not with a coach's login on the live site.

**Not tested yet:** Publish on the live site (left to Bathri); real phones; phone notifications; coming back to the window with a real mouse click (L2h, 9 B). **All suites together: passed on `b4a3b4e`** (Gemini, 2026-12-30: web 77 + 501 + 558, engine 1499 of which 2 only for Postgres, golden snapshot 4, KPI gate 5, Postgres 167).

---

## 4. What to do next, in this order

Tasks A to K are done (archive). **Open: task L, build the Absolute Weekly Schedule** (Bathri, 2026-12-29: "all 18 accepted , and Build B also"). Its file is `ABSOLUTE_WEEKLY_SCHEDULE.md`; section 5 there has every step. Mark a finished step `[x]` with the date and one line of result.

- [x] **1 to 3. Gemini's reports about the tab, L2h, release of L2.** Done 2026-12-30 (cycles 24 to 27); their text: archive, end.
- [ ] **4. L3, the maker as a trial run.** Cut into L3a to L3f (cycle 28), one part for each chat. L3a done 2026-12-31 (cycle 31), L3b written 2027-01-01 (cycle 33, waits for run 11). **Go on at L3c** (`ABSOLUTE_WEEKLY_SCHEDULE.md`, section 5). The design of the maker is settled (17 file, section 16): do not start again. Nothing is saved and nothing on the live site changes.

- [ ] **5. The corrections of run 9 (cycle 32).** Decisions: `docs/DECISIONS.md`, the five lines of 2026-12-31. The code is finished; do not build it again.

  **Done and committed:**

  | Finding | What is different now | Main files (in `web/`) |
  |---|---|---|
  | F01 two people, one student | Different fields: both stay. Same field: nothing saved, a box with "Use theirs" / "Keep mine". Preferred times the same way. Contacts sends only changed fields | migration `20261231259000`, `StudentForm.tsx`, `studentChanges.ts`, `StudentConflict.tsx`, `ContactsPage.tsx`, `server/routes/people.ts`, `enginePrefs.ts` |
  | F02 class log | The end is after the start (over midnight up to 3 hours), in the form and in the database. Escape closes an untouched form, otherwise it asks | `BatchModal.tsx`, `dateUtils.ts`, `useLeaveForm.ts`, `PersonPicker.tsx` |
  | F03 messages | Words, no `[object Object]`; a corrected field loses its error | `auditText.ts`, `recentChange.ts` |
  | F04 New batch | Off until the batches are loaded, with the reason beside it | `BatchesPage.tsx` |
  | F05 old pages | A reload that failed is repeated on every page; Settings follows other windows; the mouse counts as "in use" | `missedReloads.ts`, `useLiveVersion.ts`, `AcademyConfigSettings.tsx` |
  | F06, F07 | Texts and tabs are not cut off | `StudentForm.tsx`, `FinishClassForm.tsx`, `ui/Misc.tsx` |
  | Small remarks | Start date not before joining date; empty quota refused; direct attendance keeps the picked students; month arrows, Reason `*`; messages do not cover the buttons of a side panel | `AttendancePage.tsx`, `DirectEntry.tsx`, `MonthBar.tsx`, `ui/Toast.tsx` |

  **To do, in this order:**
  - [x] a) Gemini's report of run 10 (2026-12-31): 31 of 32 browser steps passed. Two faults, both corrected 2027-01-01 in `f7c6c8a`: the chosen tab on a phone was cut off by 18 px on `/schedule/attention` (the row scrolled before the font and the numbers had their width; seen right in the stand-in on three pages); `noSilentOverwrite.test.ts` used a joining date in 2030, which the database refuses by its real date. A sideways scrollbar in Edit student at 390 could not be made to happen again (four widths): step 4 of run 11's browser part.
  - **Left open when Bathri stopped cycle 33, so nobody thinks it was done:** the four corrections after the helper's review (`_coach_fits` with `stored`, `named` in `_sunday_coaches`, `stuck` in `too_small`, the last part of `_all_other_dates`) were traced by Claude only, not by a second reader; the `advisor` was not asked again at the end of L3b; the test file of run 11 was not read by a helper, and its browser steps 2 to 4 were not tried. When a step of it fails, look first whether the file describes it right.
  - [x] b) Gemini's report of run 11 (2027-01-01): L3b and the golden snapshot passed completely, all four browser steps passed. Two faults of `web/`, both made to happen again and corrected on `main` in `3527338`, merged: (1) `noSilentOverwrite.test.ts`, "the days in another order": the database stores all seven days, the comparison took the week as it was sent. The real form always sends seven days, so nobody could meet it. (2) The sideways scrollbar in Edit student came between 401 and 458 px (and at 356): the row of times did not fit beside the day. Now measured right at ten widths from 320 to 1440; the cross had been squeezed to half, too. **Not run again by Gemini:** the whole test file (Claude saw every line of the one failed test pass, outside the test program), and the new row in the other forms that use it (coach's times, preferred times, compensation request, coach's profile).
  - [ ] c) Report clean: ask Bathri for the release. After the yes: both GitHub copies unchanged (section 5), dry run, migration `20261231259000` (it changes no row), then push `main` only, never `absolute-week` (L3a stays there), then the live check. The website without the migration cannot save a student.
  - [ ] d) Ask Bathri once: should the other forms get the same protection as the student form? Coach rules, a batch's student list, class logs, accounts, outside tournament results, compensation requests.

**The prompt for Gemini stays short, because every rule is in the test file** (this one is for run 11; can be given to Gemini now):

```
You are the tester of the project in C:\Users\Bathrinath\Downloads\Clevermate (Windows 11, Git Bash).
Read docs/GEMINI_TESTS_2027-01-01_RUN11.md completely, then do exactly what it says, in its order.
Only test: repair, change and commit nothing, never touch a real database or the live site.
Write each result into the report the file names, right after the step, and only what you really saw.
If its check at the start is not right, stop and tell me.
At the end three lines: what passed, what failed, where the report is.
```

All nine reports (`docs/fixes/GEMINI_REPORT_2026-12-30.md`, `…_L2f.md`, `…_L2g.md`, `…_L2g2.md`, `…_L2h.md`, `…_L2h2.md`, `…_L3a.md`, `GEMINI_REPORT_2026-12-31_L3a2.md`, `…_BIG.md`) are worked in; what the big one says for L4 stands in `ABSOLUTE_WEEKLY_SCHEDULE.md`, section 7. Read "Anything strange" of a report as carefully as its failures: the mistake of cycle 24 was only there. Pattern for the next test file: the L2g file; its steps were tried once in the stand-in before it was handed over, and two helpers found about twenty unclear or wrong places (`egm:egm-comprehension` reads it as a stranger, `egm:egm-implementation-readiness` checks it against the code). Do both again. A test may import nothing that leads to `web/src/lib/display.ts`: it loads fonts (CSS), which Node cannot. That is why `src/lib/auditText.ts` and `src/features/schedule/recentChange.ts` are files of their own.

**Skills Bathri named, and where each fits.** Do not load all of them at the start: each one costs room.

| Skill | When |
|---|---|
| `advisor` (a tool) | before a new step is built, and when it is done |
| `unslop:unslop`, `frontend-design`, `dataviz` | done (L2g parts 1 and 2; the first two loaded again in cycle 22 because Bathri named them), do not load them again, they are long: their result is the 17 file, section 10, "The look" |
| `ui-design-review:ui-review` | done in cycle 22 on the page in the app |
| `security-review` | L2f and L4 |
| `egm-*` | Used in cycle 23 for the Gemini file. Claude cannot start the skills, only a person can type them. Their reviewers can be started as helpers (`egm:egm-comprehension`, `egm:egm-implementation-readiness` …), for a design or a document. `egm-bootstrap` is left out: it writes README files all over the project |
| `deep-research`, `archify` | used in task K and cycle 24 (`docs/samples/absolute_schedule/live_update.svg`). `deep-research` again in cycle 29 (how to test the maker; result: 17 file, section 16, "Checked against others") and in cycle 30 (who takes a Sunday, for L3b: same section): done. `archify`: `maker.svg` in cycle 30: done |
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
   number is `20261231260000` (`20261231258000` is the last live one; `20261231259000_no_silent_overwrite.sql` is written, not applied). If `scheduler/` changed too, that goes first of all: push only that commit (`git push https://github.com/fenricbathri-sketch/ALL_IN_ONE.git <commit>:main`), wait for `npm run engine:live -- <commit>`, then migrate, then push the rest.
   Then push without force to both: `git push https://github.com/fenricbathri-sketch/ALL_IN_ONE.git main:main` (official; **a push here deploys the live site**, about 1 minute)
   and `git push origin main:main` (the `Bathri-X` copy, does not deploy).
   The automatic check sometimes refuses the push. Then update and commit this file first, and make the same push once more as the last call of the turn, so Bathri can allow it.
4. Live check: the `assets/index-*.js` name on the live page equals the one in `web/dist/assets`; `/api/health` 200; the changed page works.
   If the live site is broken: `git revert` the bad commit, test, push that, and tell Bathri. Never rewrite history; a migration is put right by a new one.

**Facts**
- Live site: https://allinone-production-baff1c39.up.railway.app (Railway service `ALL_IN_ONE`). The Railway account connected to Claude shows
  only Multi-Branch, so Railway settings of Clevermate are Bathri's to change.
- `npm run dev` (port 3000) uses the **live** database. Family codes cannot be made there: the secret is only on the live site.
- Many reloads in a row bring 429 for a minute (120 requests a minute for each address; quick browser scripts reach it too), and the first call after a pause can bring 503 while the engine wakes up. Neither is a bug.
- A browser may show the old version once or twice after a release: reload.
- One stand-in and one browser at a time: two of each and a type check used up the memory while Bathri was in a meeting. `npx tsc --noEmit -p . --singleThreaded` needs less.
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

- **claude-mem holds nothing here** (looked at 2026-12-30): its worker needs the program Bun, which is not installed, so it never saved anything. Do not search in it; this file is the memory. Installing Bun is Bathri's decision.

**Testing without live data:** `createTestDb()` in `web/scripts/db/harness.ts` makes an in-memory database with all migrations. A small local HTTP server
(not in the repository: write it in a temporary folder) that answers Supabase's `/auth/v1/user`, `/rest/v1/rpc/*` and `/rest/v1/<table>` from it lets the real `server.ts` run against it. Set in the
environment: `PORT`, `SUPABASE_URL`, `VITE_SUPABASE_URL`, made-up keys, and `SCHEDULER_URL` to a dead address. Stop everything you started afterwards. The whole `scripts/test-security.ts` runs against it in half a
minute (`TEST_API_BASE`, a made-up `TEST_DELETE_PIN`): do that before a live run. Embedded selects (`a(b)`) must be answered too. With `TRUST_PROXY=1` and a different `X-Forwarded-For` for each request the request limit does not slow it down.
Three checks fail there only because it has no file storage and no login blocking.
- **The whole app without live data (since cycle 22): `cd web && npx tsx scripts/stand-in.ts`**, sign-in and switches stand at the top of that file; end with `http://127.0.0.1:3301/__stop`. Its engine knows only the weekly search: Break, Student left and building a month end with "Scheduler is waking up" there.
- With `DISABLE_HMR=true` the local web server keeps old files: restart it after a change (then the Settings PIN is asked again).
- The Playwright browser can be held by an older Claude session ("Browser is already in use"): ask Bathri before closing that Chrome window. The sign-in stays saved.

---

## 6. Text for the Multi-Branch project

Up to date on 2026-12-30.

Update the last commit here before giving it to Bathri. Commits that change only documents may be left out of the list.

```
Sync from Clevermate. Its last code commit is 3418bea (repository fenricbathri-sketch/ALL_IN_ONE).
Read docs/branch/README.md, "The family app", first. Keep this order:
1. Sync normally up to 222bb12 (four older commits are still waiting) and run the tests.
2. Run: git merge -s ours e2ceda6
   Use exactly e2ceda6, never main. This marks Clevermate's 6 family commits as already
   here, because this project has its own copy of the family app.
3. Sync the rest as usual, up to 3418bea: commits that change only documents, 1 sign-in fix (4422cc9),
   "My coaching" for Admin + Coach and Super Admin + Coach (cd7a031), three corrected
   texts (80bb939), the fix of Edit on a waiting class (c90869a, its test e205315), the workspace by
   account type (e062ddb), one shared full-colour layer behind every box (251c926, dd76f2d) and a text in Change role
   (bb11a17), and the monthly quota per batch type with a tournament switch for each type (1156c3c, e964989, 19e82f1;
   migration 20261231256000: run it dry first, it adds one column and changes no row). If this project has boxes of its own, move them onto components/ui/Overlay.tsx; the test
   server/lib/overlays.test.ts names them. The migration 20261231255000 re-creates the whole function account_delete
   to change one message: if this project has its own version, keep it and change only the message. Keep this project's
   branch rules: a person sees only their own classes and students, in their own branches.
   Then the tab "Absolute Schedule" (40f1732 to 3418bea, only to look at): engine first, then the migrations 20261231257000 and
   20261231258000 (seven new tables, no row changed), then the website. Order: docs/DEPLOYMENT.md, end of section 5. If this project
   has its own versions of the functions 257000 re-creates (live_version, Clear all, Force delete), keep them and add only the weekly lines.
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
8. **Make the prompt of section 1 ready for the next cycle,** every time, also when Bathri stops in the middle: change only the model line (table in `ABSOLUTE_WEEKLY_SCHEDULE.md`, section 6), NEXT STEP, ALLOWED, ASK ME FIRST (only what Bathri really wrote) and the two cycle numbers. It must stay under 20 lines. Then give Bathri the prompt exactly as it stands there.

**Leftover test records on the live site:** the inactive account `zz_test_h8kf8` (Admin + Coach; Coaches → Past) and the student CMI1009 (`zz_test_One`, in Students → Deleted). The database keeps both because
attendance records belong to them: four, all reversed, they count for nothing. Only a Force delete removes them. Also the account's seven class logs `zz_test_Class A`, `B`, `C` of 2026-12-28 and `zz_test_Scheduled 1` to `4` of
2026-12-29 (Coaches → Classes; Delete there needs the deletion PIN), its seven requests (four approved, three withdrawn), and one closed web deletion request `zz_test Parent` on the Mobile app page. No test class, no test family.
From cycle 13 (J8): four students in Students → Deleted, `zz_test_Ind` CMI3011, `zz_test_Group` CMG4010, `zz_test_Own` CMG4011, `zz_test_Squad` CMS4011 (only a Force delete removes them), and the draft month **February 2027**, built again with the normal settings and without test students.
The app has no button that removes one draft month; it is only a draft and may be built again at any time.

## 8. Log

Cycles 1 to 27: `docs/HANDOVER_ARCHIVE_2026-12-30.md`.

| Cycle | Date | In one line |
|---|---|---|
| 28 | 2026-12-30 | Started at section 4, point 4: L3, the maker as a trial run. Done: advisor asked, L3 cut into L3a to L3f, design (17 file, section 16), the program of L3a written, older findings moved to the archive. **Stopped by Bathri in the middle of L3a:** never run, tests and Gemini file missing (list in L3a). Nothing pushed, nothing live |
| 29 | 2026-12-30 | Started at section 4, point 4: L3a, point 1. Done: points 1 to 3 (maker read against its design, advisor asked, mistakes corrected; 58 tests with dates typed by hand; syntax and types clean), small research, draft of the test file for Gemini. **Stopped by Bathri in point 4:** the helper that traces the tests was ended before it answered, the test file is not read by the two helpers, no picture. Nothing run, nothing pushed, nothing live |
| 30 | 2026-12-30 | Started at section 4, point 4: L3a, point 4 a. Done: all tests traced by a helper, ten mistakes of the program corrected (each with a test), the checker of the tests made stricter, the test file for Gemini read by two helpers and corrected, a small research for L3b, the picture `maker.svg`. Waiting for Gemini. Nothing run, nothing pushed, nothing live |
| 31 | 2026-12-31 | Started at section 4, point 4: L3a, point 5, Gemini's report. Done: the maker passed completely, L3a ticked; one older test failed because the test was wrong, corrected, short test file for Gemini. Next: L3b. Nothing pushed, nothing live |
| 32 | 2026-12-31 | Started with Gemini's two reports (short one: all passed; big one: F01 to F07). Bathri: "do something what you want to do" to the proposal, so the 7 first and L3b in the next chat. Done: all seven and the small remarks corrected and tried in the stand-in, read by two reviewers and corrected again, merged; tests and Gemini's file for run 10 written. **Stopped by Bathri** while a helper checked that file; everything is committed. Not run: the tests. Nothing pushed, nothing live |
| 33 | 2027-01-01 | Started at section 4, point 5 a): Gemini's report of run 10. Done: its two faults corrected on `main` and merged; L3b written with 37 test cases, the advisor asked, traced by a helper (four mistakes corrected); Gemini's file for run 11. **Stopped by Bathri** while this file was being written; everything is committed. Waiting for Gemini. Nothing pushed, nothing live |
| 34 | 2027-01-01 | Started at section 4, point 5 b): Gemini's report of run 11 |

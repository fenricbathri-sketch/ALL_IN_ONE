# HANDOVER: Clevermate, from one session to the next

**Cycle 46 · last updated 2027-01-01.** Bathri often deletes the whole chat, so this file is the memory between sessions.
Bathri is the owner of the academy and of this app; the words of the project are explained in CLAUDE.md. This file is never deleted. Every session reads it first and updates it before it stops (section 7).

**Where we are now (cycle 46, started at forms, box 5).** **(1) The corrections of run 9 (F01 to F07): released with Bathri's yes, 2027-01-01.** Migration `20261231259000` is live, `907c19b` is pushed to both GitHub copies. **The new website is NOT live yet** (looked at again 2027-01-01, 18:24 UTC: still `index-BnYF6vAt.js`, `/api/health` 200): Railway has blocked deployments for a while. Nothing to repair, do not push again; when Railway is free again, the live check of section 4, point 5 c. **(2) Task L, the Absolute Weekly Schedule:** L2, the tab only to look at, is live. L3a to L3f are done and tested, on the branch only (Gemini's run 15, all suites: nothing failed); the release needs Bathri's yes. L4, L4v, L5 and L6 are not built. **(3) No silent overwriting in six more forms (point 5 d):** four are written (results, compensation requests, coach rules with the coach's own free times, accounts), never tested; class logs and a batch's student list are open. In the folder `../Clevermate-forms`, branch `forms-no-overwrite`. No program is running, no edit is half made, everything is committed.

**Exactly what is left, in this order (cycle 45, stopped by Bathri after a finished box):**
1. The live check of 5 c, as soon as Railway deploys again (section 4, point 5 c).
2. The release of L3, only with Bathri's yes and only after 1 (`docs/DEPLOYMENT.md`, "the trial run").
3. Forms, box 5: class logs. 4. Box 6: a batch's student list. 5. Box 7: look at all forms in the stand-in. 6. Box 8: Gemini's test file, run 16, then work its report in. All in `docs/PLAN_no_silent_overwrite_2027-01-01.md`, one box after the other, each ticked and committed.
7. Then ask Bathri about the release of the forms. L4 after that, in a chat of its own.

**Asked at the end of cycle 45, no answer yet:** (a) the release of L3; (b) whether the Contacts page gets the same protection as a seventh form. The answers stand in the prompt; an answer still in < > means: not given, go on without it.

**Gemini's run 15 is finished: this folder is free again.** While Gemini tests in a folder: change nothing in its `web/` and `scheduler/`, switch no branch there, merge nothing. Documents may be committed.

**The newest version of this file is on the branch `absolute-week`** (check with `git branch --show-current`). Work on task L goes on there. `main` is `907c19b` everywhere: here and on both GitHub copies.

**Warning:** the next part of task L goes live only with a new yes from Bathri. A small fix of the live site is made on `main`, then merged into `absolute-week`.

**Read only what the step needs (Bathri, 2026-12-30: the chat fills too fast).** At the start: this file and `ABSOLUTE_WEEKLY_SCHEDULE.md`, nothing else (CLAUDE.md is loaded by itself). Each open step there names its own files. Read a long file in parts: find the place with a search first, then read only those lines. Never open again what is described here. Do not print whole files or long test output into the chat.

---

## 1. The prompt for a new session

**It stays this short, under 20 lines (Bathri, 2026-12-30: "why everytime this much of big prompt").** Only the model line, NEXT STEP, ALLOWED and ASK ME FIRST change; the lines about raising the cycle and saving stay in every prompt (Bathri: "we often delete the entire session"). "The Gemini prompt" only when a test file was written. The line RELEASE is Bathri's answer: "not yet" or "yes"; only a clear "yes" there or in the chat counts. "yes" = do section 4, point 5 c first (this push is then allowed), then NEXT STEP. Rules go into section 2, decisions into `ABSOLUTE_WEEKLY_SCHEDULE.md`, section 2, finished work into section 3: never into the prompt.

```
Model and effort I set: Opus 5.6, xhigh. If you are not running on it, tell me first.
Folder: c:\Users\Bathrinath\Downloads\Clevermate, branch absolute-week.

Read HANDOVER.md, then ABSOLUTE_WEEKLY_SCHEDULE.md. My rules, my decisions and the finished work
are in them: follow them, do not ask me about them again, do nothing twice.
Right after reading, before any other work, raise the cycle in HANDOVER.md (45 becomes 46), add its
log line and commit (its section 7).

RELEASE of the corrections of runs 9 to 12: yes, given 2027-01-01. Database and push are done; only the
live check is missing (HANDOVER.md, section 4, point 5 c). Do it first. Railway: <still blocked / live>.
RELEASE of L3, the trial run: <yes / not yet>. Yes counts only after that live check; order: docs/DEPLOYMENT.md, "the trial run".
Contacts page as a seventh protected form: <yes / no>.
NEXT STEP: docs/PLAN_no_silent_overwrite_2027-01-01.md, its next open box (5, class logs), only in the folder
../Clevermate-forms, branch forms-no-overwrite. Read "Found for form 5" there first. Never begin L4.
Skills: as the table in HANDOVER.md, section 4, says.
Chat too long? Stop after a finished tick box, never in the middle. L4 is a chat of its own.
ALLOWED: work on this computer, on these two branches. No push (only the release of L3, if it says yes above).
ASK ME FIRST: push, live database, live settings, new golden snapshot, turning it on for a real month.

I often delete the whole chat. So after each point, and before you stop, save everything in these two
files as section 7 says, also the prompt for the next cycle, and commit.
At the end tell me in simple words: what is done, what is left, what you need from me.
Then give me the Gemini prompt if there is a new one, and the next prompt in this same short form.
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
- Live migrations are never edited (all up to `20261231259000`). A fix is a new, later file.
- Leave these untracked files alone, they are not Claude's: `.claude/`, `.vscode/`, `ACADEMY_TEST_PLAN.md`,
  `CLAUDE_CODE_FULL_PROJECT_FIX.md`, `CLAUDE_CODE_LOGICAL_FIXES.md`, `docs/qa/`, root `package-lock.json`. Stage files by name, never `git add -A`.

---

## 3. What is done

Everything up to cycle 13 is **live and tested** (family app, My coaching, the full-colour boxes, monthly quota per batch type). Last code commit that is **seen** live: `3418bea`; `main` on both GitHub copies `907c19b` (pushed 2027-01-01, deploy not seen yet); live database: all migrations up to `20261231259000`. Details, test lists and the finished tasks A to K: `docs/HANDOVER_ARCHIVE_2026-12-30.md` (search in it, do not read it at the start).

**Task L. L2 (the tab only to look at) is live since 2026-12-30, `acefc81`; its parts and commits: archive, "Moved here in cycle 34".** After it:

| Part | Commit | State |
|---|---|---|
| L3a to L3c: the maker, the Sundays, the four checks (on the branch only) | `03ca346` to `332e7ab` | tested, runs 9 to 12; rows: archive, "Moved here in cycle 44" |
| **Corrections of run 9 (F01 to F07)**, migration `20261231259000` (live). Pushed to both copies 2027-01-01, **the website is not seen live yet** | `01381ad` to `907c19b` | tested, runs 10 to 13 |
| L3d, point 2, a substitute for one day: `weekly_maker.py`, `weekly_checks.py`, both test files (on the branch only) | `89ccc60`, `f1467a4` | tested by Gemini, 2027-01-01 (run 13): maker 198 of 198, checks 91 of 91, golden snapshot 4 of 4 |
| L3d, point 3, a proposal as one month, as a trial run: `weekly_trial.py`, its task and address; small changes in `weekly_search.py`, `effective_schedule_service.py` (an optional month that is not saved), one line in `bench/golden_snapshot.py` (on the branch only) | `8e8d236`, `f1467a4`, `a64f77a` | run 13: trial 78 of 78, changes 47 of 47, neighbours 168 of 168 |
| L3d, point 4, the web server: two routes for a trial run, `web/server/core/weeklyPlan.ts`, `routes/weeklyPlan.ts`, `web/shared/weeklyPlan.ts`, `docs/SECURITY_MATRIX.md` (on the branch only) | `f244fa6`, `9b278cb`, `f1467a4` | run 13: routes 35 of 35, unit 520, security 77, types, build: all passed |
| L3e: the two months side by side. Engine `weekly_compare.py`, web server `comparisonFrom`, page `TrialView.tsx`, `useTrial.ts`, `trialLogic.ts`, stand-in (on the branch only) | `6c49f62`, `4173e42`, `7c860e6`, `ea37e29`, `bb592c1`, `cd59017`, `9c6196c` | run 14 (2027-01-01): compare 25, trial 79, page 19, routes 39, unit 543, neighbours, golden snapshot 4, security 77, build: all passed; every state of the page seen |
| L3e g), the trial run with the demo data (`scheduler/bench/weekly_trial_demo.py`) and L3f, the view `scheduler.weekly_plan`, migration `20261231260000` (on the branch only, **not live**) | `40b7b11`, `cd3e9b2`, `a5f01f9` | the trial run was done once, 2027-01-01; run 15: view 10 of 10 |
| The stand-in for the whole app, `web/scripts/stand-in.ts` + `stand-in-guard.cjs` | `2fb776e`, `61988e3` | runs; proven that it reaches nothing live; dates as Supabase sends them |

**Seen on the live site after the release:** the tab, a box and its details, "not covered" (13), 390 wide, Today, Schedule, Settings; no failed request, no error in the browser. Without sign-in the address answers 401; that a coach is refused was only tested before (security tests), not with a coach's login on the live site.

**Not tested yet:** Publish on the live site (left to Bathri); real phones; phone notifications; coming back to the window with a real mouse click (L2h, 9 B). **All suites together, the last time: passed on `2853960`, branch `absolute-week`** (Gemini's run 15, 2027-01-01: web 77 + 543 + 575, engine 1896 of which 2 only for Postgres, golden snapshot 4, KPI gate 5, Postgres 26 + 141 + 88). Do not run them again while no code changes.

---

## 4. What to do next, in this order

Tasks A to K are done (archive). **Open: task L, build the Absolute Weekly Schedule** (Bathri, 2026-12-29: "all 18 accepted , and Build B also"). Its file is `ABSOLUTE_WEEKLY_SCHEDULE.md`; section 5 there has every step. Mark a finished step `[x]` with the date and one line of result.

- [x] **1 to 3. Gemini's reports about the tab, L2h, release of L2.** Done 2026-12-30 (cycles 24 to 27); their text: archive, end.
- [ ] **4. L3, the maker as a trial run.** Cut into L3a to L3f (cycle 28), one part for each chat. L3a done 2026-12-31 (cycle 31), L3b done 2027-01-01 (run 11), L3c done 2027-01-01 (run 12). L3d done 2027-01-01 (run 13). L3e done 2027-01-01 (run 14; its point g in cycle 43). L3f done 2027-01-01 (run 15, all suites: nothing failed). **Left: the release, only with Bathri's yes and after the live check of point 5 c** (order: `docs/DEPLOYMENT.md`, "the trial run"). The design of the maker is settled (17 file, section 16): do not start again. Nothing is saved and nothing on the live site changes.

- [ ] **5. The corrections of run 9 (cycle 32).** Decisions: `docs/DECISIONS.md`, the five lines of 2026-12-31. The code is finished; do not build it again.

  **Done and committed;** what each finding changed and in which files: archive, "Moved here in cycle 40".

  **To do, in this order:**
  - [x] b) Gemini's report of run 11 (2027-01-01), worked in; its text: archive, "Moved here in cycle 36".
  - [ ] c) **The release, with Bathri's yes (chat, 2027-01-01, cycle 41: "yes for release").** Done: both copies were unchanged; types, contrast and build on `main` passed; dry run: no row, value or setting changes; migration `20261231259000` applied; `main` (`907c19b`) pushed to both copies, the official one at about 12:36 UTC. **Missing: the new website.** The site still served `assets/index-BnYF6vAt.js` long after the push (normally it takes one minute). The old website works with the new database: nothing has to be taken back, do not push again. **Railway, seen in Bathri's picture 2027-01-01: "Limited Access. Deploys on free and trial plans are paused temporarily." Active is still "Release of L2 started"; no entry of run 12 was visible, so it may not start by itself.** When it is free again: Railway → ALL_IN_ONE → Deployments, the entry "Run 12: no time is cut off…" (or Ctrl + K, "Deploy latest commit"). Claude cannot see this project. Then Claude: another name than `BnYF6vAt` on the live page (do not compare it with `web/dist`: that is a build of the branch), `/api/health` 200, one demo student edited, saved and put back (it uses the new database function), then tick this. After the live check also bring the sync text of section 6 up to `907c19b` and migration 259000.
  - [ ] d) **Yes from Bathri (2027-01-01, "yes for all"):** six other forms get the same protection against overwriting as the student form. **Written in cycles 44 and 45: tournament results, compensation requests, coach rules, the coach's own free times and accounts (`98966d1`, `82ab294`, `a29a3f2`, `8e88ad7`, `715cead`, `3e94b33`), tests not run. Open: class logs (5), a batch's student list (6), a look in the stand-in (7), Gemini's file for run 16 (8). Folder `../Clevermate-forms`, branch `forms-no-overwrite` (never in this folder); plan, tick boxes, progress and what was found for 5 and 6: `docs/PLAN_no_silent_overwrite_2027-01-01.md`.** Migration `20261231261000`. Live only with a yes for that release.

**The prompt for Gemini stays short, because every rule is in the test file** (run 15 is done; run 16 has no file yet: change the name here when it is written):

```
You are the tester of the project in C:\Users\Bathrinath\Downloads\Clevermate (Windows 11, Git Bash).
Read docs/GEMINI_TESTS_<date>_RUN16.md completely, then do exactly what it says, in its order.
Only test: repair, change and commit nothing, never touch a real database or the live site.
Write each result into the report the file names, right after the step, and only what you really saw.
If its check at the start is not right, stop and tell me.
At the end three lines: what passed, what failed, where the report is.
```

All reports up to run 15 (`docs/fixes/GEMINI_REPORT_2026-12-30.md`, `…_L2f.md`, `…_L2g.md`, `…_L2g2.md`, `…_L2h.md`, `…_L2h2.md`, `…_L3a.md`, `GEMINI_REPORT_2026-12-31_L3a2.md`, `…_BIG.md`) are worked in; what the big one says for L4 stands in `ABSOLUTE_WEEKLY_SCHEDULE.md`, section 7. Read "Anything strange" of a report as carefully as its failures: the mistake of cycle 24 was only there. Pattern for the next test file: the L2g file; its steps were tried once in the stand-in before it was handed over, and two helpers found about twenty unclear or wrong places (`egm:egm-comprehension` reads it as a stranger, `egm:egm-implementation-readiness` checks it against the code). Do both again. A test may import nothing that leads to `web/src/lib/display.ts`: it loads fonts (CSS), which Node cannot. That is why `src/lib/auditText.ts` and `src/features/schedule/recentChange.ts` are files of their own.

**Skills Bathri named, and where each fits.** Do not load all of them at the start: each one costs room.

| Skill | When |
|---|---|
| `advisor` (a tool) | before a new step is built, and when it is done |
| `unslop:unslop`, `frontend-design`, `dataviz` | done (L2g parts 1 and 2; the first two loaded again in cycle 22 because Bathri named them), do not load them again, they are long: their result is the 17 file, section 10, "The look" |
| `ui-design-review:ui-review` | done in cycle 22 on the page in the app |
| `security-review` | L2f and L4 |
| `egm-*` | Used in cycle 23 for the Gemini file. Claude cannot start the skills, only a person can type them. Their reviewers can be started as helpers (`egm:egm-comprehension`, `egm:egm-implementation-readiness` …), for a design or a document. `egm-bootstrap` is left out: it writes README files all over the project |
| `deep-research`, `archify` | The research for L3a to L3e is **done, do not do it again** (results: 17 file, section 16; list of what was asked: archive, "Moved here in cycle 41"). Pictures `live_update`, `maker`, `checks`, `trial`, `side_by_side` are done (`docs/samples/absolute_schedule/`). Next `archify`: L4 |
| `debug`, `run-skill-generator`, `skill-finder`, `skill-doctor`, and the `egm` skills themselves | not in Claude's list (looked again in cycle 43). Bathri often names all of them together: that means "use what fits", so follow this table |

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
**Found by reading in cycle 39, not tried, not fixed (today's live code):** a compensation class that is moved into **another month** is saved there as an ordinary added class, without its compensation case (`_build_move` in `scheduler/app/routers/clevermate.py` takes only `batch_name` and `tournament` along). Bathri was told. Try it in the stand-in or with a test before correcting it; correct it only when Bathri asks.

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
   number is `20261231262000` (`20261231259000_no_silent_overwrite.sql` is the last live one; `260000` is on `absolute-week` only, `261000` on `forms-no-overwrite` only). If `scheduler/` changed too, that goes first of all: push only that commit (`git push https://github.com/fenricbathri-sketch/ALL_IN_ONE.git <commit>:main`), wait for `npm run engine:live -- <commit>`, then migrate, then push the rest.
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
- One stand-in and one browser at a time: two of each and a type check used up the memory while Bathri was in a meeting. `npx tsc --noEmit -p . --singleThreaded` needs less; with `--incremental --tsBuildInfoFile <temporary folder>/tsc.info` the second check is much quicker.
- Put commands into brackets, `(cd /c/…/web && …)`: after a plain `cd` the next commands of the same answer are refused by the automatic check.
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
- Measuring contrast in the test browser: switch transitions off first (`*{transition:none!important}`). What is below the edge is not painted and keeps its old colours for a second or more, which looks like 1.02 : 1.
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

Cycles 1 to 43: `docs/HANDOVER_ARCHIVE_2026-12-30.md`.

| Cycle | Date | In one line |
|---|---|---|
| 44 | 2027-01-01 | Live check not possible: still the old website (14:23 and 14:48 UTC). Gemini's file for run 15 checked by two helpers and corrected, ready. The advisor at the end of L3f: one gap in the view closed (`a5f01f9`). 5 d begun in a folder of its own: three of six forms written, no test run. Nothing pushed, nothing live |
| 45 | 2027-01-01 | Live check not possible: still the old website (17:48 and 17:59 UTC). Gemini's run 15 worked in, each number compared with its log: nothing failed, L3f ticked. Forms: the coach's own free times and accounts written (`715cead`, `3e94b33`), no test run; what was found for class logs and batches written down. Nothing pushed, nothing live |
| 46 | 2027-01-01 | Started: live check not possible, still the old website (18:24 UTC); then forms, box 5, class logs. The answers about L3 and Contacts were not filled in |

# HANDOVER: Clevermate, from one session to the next

**Cycle 57 · last updated 2027-01-02.** Bathri often deletes the whole chat, so this file is the memory between sessions.
Bathri is the owner of the academy and of this app; the words of the project are explained in CLAUDE.md. This file is never deleted. Every session reads it first and updates it before it stops (section 7).

**Where we are now (cycle 57).** **(1) No silent overwriting in six more forms (point 5 d): LIVE and checked, 2027-01-02, `9b7aa08`.** **(2) Task L, the Absolute Weekly Schedule:** L2 and L3 ("Try as a month", saves nothing) are live since 2027-01-01. L4 is cut into seven parts (section 5 there). **L4a: done, run 19 passed completely, not live. L4b (the buttons): code, tests and documents finished (`fc050b2`), every operation seen in the browser with two windows, ten mistakes found and corrected; run 20: all 20 browser rows passed, the other window followed within 10 seconds; one of 609 tests failed, and the mistake was in the test (`337dcff`). Run 21: 609 of 609 passed, so L4b is done. Its two reviews are done: no security finding; ten mistakes, most with late or lost answers, corrected up to `bcfdb69`. Run 22 on that code: everything passed (609, 77, all 17 browser rows). Open: only the release of L4a and L4b. Bathri's yes: 2027-01-02, in the chat ("Yes, release now"); it is running in cycle 57.** Exactly: `docs/PLAN_L4_2027-01-02.md`, "Where L4b stands", step 7, point c. L4c1 to L4d3, L4v, L5 and L6 are not begun. **(3) Finish class keeps an Admin's correction: LIVE since 2027-01-02, `0a08f70`, migration `20261231262000`; run 18 passed.** On the live site only the version and the page Today were looked at; Finish class itself was seen in the stand-in only. Everything is committed, no program is running.

**Exactly what is left, in this order:**
1. **Finish class keeps an Admin's correction.** Plan, state and every step: **`docs/PLAN_finish_class_2027-01-02.md`**. **Done and live, 2027-01-02;** merged into `absolute-week` (`979f79e`). For Bathri: sync Multi-Branch (text in section 6).
2. **L4** (`ABSOLUTE_WEEKLY_SCHEDULE.md`, section 5; how: `docs/PLAN_L4_2027-01-02.md`), one part after the other. Next free migration number: `20261231264000`.

**WORK FAST (Bathri, 2027-01-02): everything that is left gets built now, one part after the other, each with a target of 1 to 2 hours.** Tokens do not matter. **Measured: L4a took 3 hours instead of 2;** told to Bathri on 2027-01-02: everything after it is about 12 to 17 hours (L4b 2 to 3, L4c 3 to 5, L4d 3 to 5, L4v 1 to 2, L5 1, L6 1), so the deadline of 3 January 17:30 is not safe for all of it. **Say before each part how long it takes, and what is left after it; Bathri is tired of long silent work.** The targets are aims: no test, no security check and no "ask first" is left out for them; a part that takes longer is told to Bathri at once, and the work goes on.

| Part | What | Target |
|---|---|---|
| L4a | The week is saved: take over a proposal; add, move, ON / OFF, delete, other coach, Undo (database and server) | 2 h |
| L4b | The same in the tab, below the heatmap | 2 h |
| L4c | The maker writes the real months; problems become cards in Action Center | 2 h |
| L4d | The switch "Absolute schedule" in all other places (17 file, section 14) | 2 h |
| L4v | Absolute vacant batches | 1 to 2 h |
| L5 | The four attendance numbers | 1 h |
| L6 | Everything ready for turning on; the turning on itself waits for Bathri's yes | 1 h |

The L4 chat may cut L4a to L4d differently after looking into the code. **L6 comes after L4c and L4d:** a place that does not write the week would lose its change in the next month (plan 5.8, point 5). Until L6 the week is only a plan, so each tested part can go live by itself. While the tester tests one part, the next one is built. Multi-Branch: one sync after Finish class is live, one at the end.
**Finish class is released** (2027-01-02, from `../Clevermate-forms`) and merged into `absolute-week`.

**Bathri's yes, 2027-01-02, in the chat: "yes u can deploy in railway and check, release, do whatever you want. i give you full permission".** Used for 5 c, L3 and the forms. Not covered, as before: what cannot be undone (section 2), a new golden snapshot, turning the fixed week on for a real month.

**Decided by Bathri, 2027-01-02 ("we are always go with the last update"):** (1) **Contacts: nothing to build,** the last save counts, as today. (2) **Finish class:** what an Admin corrected in the class log stays when the coach sends the waiting request again, and the coach sees the corrected value too ("it shows only page 12"), in the waiting request and after the approval. **No question box there** ("we don't do confusion things"). If the coach changes that detail afterwards, the coach's is the last update and counts.
**The tester is now ChatGPT "Astra 6.3" (Bathri, 2027-01-02), no longer Gemini:** big test files are fine, browser tests too. The rules stay: it only tests. "Gemini" in older text means the tester.

**The folder `../Clevermate-test`** stands on `bcfdb69`, the code of run 22. No tester works in it now.

**The folder `../Clevermate-forms`** now stands on the branch `finish-class-keeps` (point 1). Its old branch `forms-no-overwrite` is live and no longer needed. Point 1 is live, so the folder is no longer needed: `git worktree remove ../Clevermate-forms` (not done yet).

**The newest version of this file is on the branch `absolute-week`** (check with `git branch --show-current`). Work on task L goes on there. `main` is `0a08f70` everywhere: here and on both GitHub copies; `absolute-week` holds it too, and L4a on top.

**Warning:** the next part of task L goes live only with a new yes from Bathri. A small fix of the live site is made on `main`, then merged into `absolute-week`.

**Read only what the step needs (Bathri, 2026-12-30: the chat fills too fast).** At the start: this file and `ABSOLUTE_WEEKLY_SCHEDULE.md`, nothing else (CLAUDE.md is loaded by itself). Each open step there names its own files. Read a long file in parts: find the place with a search first, then read only those lines. Never open again what is described here. Do not print whole files or long test output into the chat.

---

## 1. The prompt for a new session

**It stays this short, under 20 lines (Bathri, 2026-12-30: "why everytime this much of big prompt"), and has nothing to fill in** (twice the < > came back empty). Only the model line, the cycle numbers, NEXT STEP, ALLOWED and ASK ME FIRST change; the lines about raising the cycle and saving stay in every prompt (Bathri: "we often delete the entire session"). Rules go into section 2, decisions into `ABSOLUTE_WEEKLY_SCHEDULE.md`, section 2, finished work into section 3: never into the prompt.

```
Model and effort I set: Opus 5.6, high. If you are not running on it, tell me first.
Folder: c:\Users\Bathrinath\Downloads\Clevermate, branch absolute-week.
Read HANDOVER.md, then ABSOLUTE_WEEKLY_SCHEDULE.md. My rules and decisions are in them: follow them,
do not ask me again, do nothing twice. Then raise the cycle by one, add its log line, commit.

Work fast. Before each part tell me in one line how long it takes.
NEXT STEP: step 7, point c, in docs/PLAN_L4_2027-01-02.md, "Where L4b stands": release L4a and L4b together
and look at it on the live site. All tests and reviews are done. Do not build or test L4b again.
After that stop: L4c1 comes in a session of its own (effort xhigh).
Skills: as the table in HANDOVER.md, section 4, says.
ALLOWED: work on this computer, on the branch absolute-week; the release of step 7 once my yes is in HANDOVER.md.
ASK ME FIRST: the release of L4a and L4b (if my yes is not in HANDOVER.md yet), what cannot be undone,
a new golden snapshot, turning it on for a real month.

Save and commit after each point, also the prompt for the next cycle. At the end tell me in simple words:
what is done, what is left, what you need from me. Then give me the prompt for the tester (ChatGPT Astra 6.3)
and the next prompt in this same form.
```

**The prompt for the tester, run 22** (done, all passed; only the pattern for the next one. Nothing is waiting for the tester until L4c1 is built):

```
You are the tester of the project in C:\Users\Bathrinath\Downloads\Clevermate-test (Windows 11, Git Bash).
Read C:\Users\Bathrinath\Downloads\Clevermate\docs\GEMINI_TESTS_2027-01-02_RUN22.md completely, then do exactly what it says, in its order.
Only test: repair, change and commit nothing, never touch a real database or the live site.
Write each result into the report the file names, right after the step, and only what you really saw.
If its check at the start is not right, stop and tell me.
At the end three lines: what passed, what failed, where the report is.
```

---

## 2. Rules and permissions

**How every session works (from Bathri's earlier long prompt)**
- Right after reading: raise the cycle number, add the log line, commit (section 7).
- When the prompt and this file do not agree about the work, this file is right. Do the open steps in their order, each exactly as written, leave none out.
- Save after every step: write what was done and found into the file the task names, tick the step, commit. Never keep a finding only in the chat.
- **Never let the chat reach auto-compact (Bathri, 2027-01-02):** before it gets full, save, write the next prompt from the exact place where the work stopped, give it, stop. Build without wasting time; the tester tests.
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
- Claude may push to both GitHub copies (allowed 2026-12-18) when Bathri asks, or when a task in section 4 says to release. Since 2027-01-02 also "full permission" for deploying and releasing finished, tested work (the words and the limits: top of this file).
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
- Live migrations are never edited (all up to `20261231262000`). A fix is a new, later file.
- Leave these untracked files alone, they are not Claude's: `.claude/`, `.vscode/`, `ACADEMY_TEST_PLAN.md`,
  `CLAUDE_CODE_FULL_PROJECT_FIX.md`, `CLAUDE_CODE_LOGICAL_FIXES.md`, `docs/qa/`, root `package-lock.json`. Stage files by name, never `git add -A`.

---

## 3. What is done

Everything up to cycle 13 is **live and tested** (family app, My coaching, the full-colour boxes, monthly quota per batch type). Last code commit that is **seen** live: `0a08f70` (2027-01-02), the same on both GitHub copies; live database: all migrations up to `20261231262000`. Details, test lists and the finished tasks A to K: `docs/HANDOVER_ARCHIVE_2026-12-30.md` (search in it, do not read it at the start).

**Task L. L2 (the tab only to look at) is live since 2026-12-30, `acefc81`; its parts and commits: archive, "Moved here in cycle 34".** After it:

| Part | Commit | State |
|---|---|---|
| L3a to L3c: the maker, the Sundays, the four checks (live since 2027-01-01) | `03ca346` to `332e7ab` | tested, runs 9 to 12; rows: archive, "Moved here in cycle 44" |
| **Corrections of run 9 (F01 to F07)**, migration `20261231259000`. **Live and checked 2027-01-01** | `01381ad` to `907c19b` | tested, runs 10 to 13 |
| L3d, points 2 to 4, and L3e (live since 2027-01-01) | `89ccc60` to `9c6196c` | tested, runs 13 and 14; rows: archive, "Moved here in cycle 46" |
| L3e g), the trial run with the demo data (`scheduler/bench/weekly_trial_demo.py`) and L3f, the view `scheduler.weekly_plan`, migration `20261231260000` (**live since 2027-01-01**, `668d592`) | `40b7b11`, `cd3e9b2`, `a5f01f9` | the trial run was done once, 2027-01-01; run 15: view 10 of 10 |
| **Two people, one form: six forms. Live and checked 2027-01-02**, engine `aeb673b`, migration `20261231261000`, website `9b7aa08` | `98966d1` to `47d9807` | tested, runs 16 and 17 (golden snapshot 4, five live checks); on the live site, two windows with the same sign-in: a batch, a student and the own Profile asked first, other fields of both stayed. Not seen live: results, compensation requests, coach rules, class logs (seen in the stand-in) |
| The stand-in for the whole app, `web/scripts/stand-in.ts` + `stand-in-guard.cjs` | `2fb776e`, `61988e3` | runs; proven that it reaches nothing live; dates as Supabase sends them |

**Seen on the live site after the releases of L2 and L3:** every page opened without a failed request, all 24 schedule tables the same before and after the trial run (archive, "Moved here in cycle 48"). That a coach is refused was only tested (security tests), not with a coach's login on the live site.

**Not tested yet:** Publish on the live site (left to Bathri); real phones; phone notifications; coming back to the window with a real mouse click (L2h, 9 B). **All suites together, the last time: passed on `2853960`, branch `absolute-week`** (Gemini's run 15, 2027-01-01: web 77 + 543 + 575, engine 1896 of which 2 only for Postgres, golden snapshot 4, KPI gate 5, Postgres 26 + 141 + 88). **On `47d9807`, branch `forms-no-overwrite`** (run 16, 2027-01-02, each number compared with the log): web 77 + 564 + 604, types, contrast, build, engine 1906 (1904 passed, 2 only for Postgres), KPI gate 5, Postgres 26 + 150 + 88 + 26; golden snapshot 4 (run 17). **On `0a08f70`, now `main`** (run 18, 2027-01-02): web 77 + 566 + 612, types, contrast, build; the engine is the one of `47d9807`, so its results still count. `absolute-week` holds the code of `47d9807` until `main` is merged into it. **On `a3dad9b` (L4a), branch `absolute-week`** (run 19, 2027-01-02, numbers compared with the log): web 77 + 581 + 636, types, contrast, build, engine 1924 (1922 passed, 2 only for Postgres), golden snapshot 4, KPI gate 5, Postgres 27 + 150 + 88. **On `fc050b2` (L4b), branch `absolute-week`** (run 20, 2027-01-02, numbers compared with the log): web 77 + 608 of 609 + 636, types, contrast, build; the one failure was a mistake in the test, corrected in `337dcff`; run 21 on `337dcff`: 609 of 609, types; `scheduler/` is the one of `a3dad9b`. **On `bcfdb69`, the last code commit** (run 22, 2027-01-02, numbers compared with the log): web 77 + 609, types, contrast, build, 17 browser rows; database and engine unchanged since runs 19 and 20. Do not run them again while no code changes.

---

## 4. What to do next, in this order

Tasks A to K are done (archive). **Open: task L, build the Absolute Weekly Schedule** (Bathri, 2026-12-29: "all 18 accepted , and Build B also"). Its file is `ABSOLUTE_WEEKLY_SCHEDULE.md`; section 5 there has every step. Mark a finished step `[x]` with the date and one line of result.

- [x] **1 to 3. Gemini's reports about the tab, L2h, release of L2.** Done 2026-12-30 (cycles 24 to 27); their text: archive, end.
- [x] **4. L3, the maker as a trial run.** Cut into L3a to L3f (cycle 28), one part for each chat. L3a done 2026-12-31 (cycle 31), L3b done 2027-01-01 (run 11), L3c done 2027-01-01 (run 12). L3d done 2027-01-01 (run 13). L3e done 2027-01-01 (run 14; its point g in cycle 43). L3f done 2027-01-01 (run 15, all suites: nothing failed). **Released 2027-01-01 (cycle 47): engine `2748b6b`, migration `20261231260000`, website `668d592`; what was seen: section 3.** The design of the maker is settled (17 file, section 16): do not start again. It saves nothing.

- [x] **5. The corrections of run 9 (cycle 32), and six more forms. Done 2027-01-02.** Decisions: `docs/DECISIONS.md`, the five lines of 2026-12-31. The code is finished; do not build it again.

  **Done and committed;** what each finding changed and in which files: archive, "Moved here in cycle 40".

  **To do, in this order:**
  - [x] b) Gemini's report of run 11 (2027-01-01), worked in; its text: archive, "Moved here in cycle 36".
  - [x] c) **The release of the corrections of runs 9 to 12: live and checked, 2027-01-01 (cycle 47),** `080f077`; what was seen: archive, "Moved here in cycle 48".
  - [x] d) **Six other forms with the same protection (Bathri's yes, 2027-01-01): live and checked, 2027-01-02 (cycle 49).** Plan, decisions, what was found and how to build the next such form: `docs/PLAN_no_silent_overwrite_2027-01-01.md`.

**The prompt for the tester stays short, because every rule is in the test file:** the pattern is the second box of section 1; for the next run only the folder and the file name change.

All reports up to run 22 (`docs/fixes/GEMINI_REPORT_*`) are worked in; what the big one says for L4 stands in `ABSOLUTE_WEEKLY_SCHEDULE.md`, section 7. Read "Anything strange" of a report as carefully as its failures. Pattern for the next test file: the L2g file; its steps were tried once in the stand-in before it was handed over, and two helpers found about twenty unclear or wrong places (`egm:egm-comprehension` reads it as a stranger, `egm:egm-implementation-readiness` checks it against the code). Do both again. A test may import nothing that leads to `web/src/lib/display.ts`: it loads fonts (CSS), which Node cannot. That is why `src/lib/auditText.ts` and `src/features/schedule/recentChange.ts` are files of their own.

**Skills Bathri named, and where each fits.** Do not load all of them at the start: each one costs room.

| Skill | When |
|---|---|
| `advisor` (a tool) | before a new step is built, and when it is done |
| `unslop:unslop`, `frontend-design`, `dataviz` | done (L2g parts 1 and 2; the first two loaded again in cycle 22 because Bathri named them), do not load them again, they are long: their result is the 17 file, section 10, "The look" |
| `ui-design-review:ui-review` | done in cycle 22 on the page in the app |
| `security-review` | L2f and L4 |
| `egm-*` | Used in cycle 23 for the Gemini file. Claude cannot start the skills, only a person can type them. Their reviewers can be started as helpers (`egm:egm-comprehension`, `egm:egm-implementation-readiness` …), for a design or a document. `egm-bootstrap` is left out: it writes README files all over the project |
| `deep-research`, `archify` | The research for L3a to L3e is **done, do not do it again** (results: 17 file, section 16; list of what was asked: archive, "Moved here in cycle 41"). Pictures `live_update`, `maker`, `checks`, `trial`, `side_by_side` are done (`docs/samples/absolute_schedule/`). Next `archify`: L4 |
| `debug`, `run-skill-generator`, `skill-finder`, `skill-doctor`, and the `egm` skills themselves | not in Claude's list (looked again in cycle 48). Bathri often names all of them together: that means "use what fits", so follow this table |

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
   number is `20261231264000` (`20261231262000_finish_class_keeps_corrections.sql` is the last live one; `20261231263000` is the one of L4a, not live yet). If `scheduler/` changed too, that goes first of all: push only that commit (`git push https://github.com/fenricbathri-sketch/ALL_IN_ONE.git <commit>:main`), wait for `npm run engine:live -- <commit>`, then migrate, then push the rest.
   Then push without force to both: `git push https://github.com/fenricbathri-sketch/ALL_IN_ONE.git main:main` (official; **a push here deploys the live site**, about 1 minute)
   and `git push origin main:main` (the `Bathri-X` copy, does not deploy).
   The automatic check sometimes refuses the push. Then update and commit this file first, and make the same push once more as the last call of the turn, so Bathri can allow it.
4. Live check: the `assets/index-*.js` name on the live page equals the one in `web/dist/assets`; `/api/health` 200; the changed page works.
   If the live site is broken: `git revert` the bad commit, test, push that, and tell Bathri. Never rewrite history; a migration is put right by a new one.

**Facts**
- Live site: https://allinone-production-baff1c39.up.railway.app (Railway service `ALL_IN_ONE`). The Railway account connected to Claude shows
  only Multi-Branch (its project there is **called "Clevermate"**, but its services are `multibranch` and `scheduler`: never touch it, also not its waiting deployments), so Railway settings of Clevermate are Bathri's to change.
- `npm run dev` (port 3000) uses the **live** database. Family codes cannot be made there: the secret is only on the live site.
- Many reloads in a row bring 429 for a minute (120 requests a minute for each address; quick browser scripts reach it too), and the first call after a pause can bring 503 while the engine wakes up. Neither is a bug.
- A browser may show the old version once or twice after a release: reload. In the test browser it stayed: unregister the service worker and delete `caches` (the sign-in stays).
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
- **The whole app without live data (since cycle 22): `cd web && npx tsx scripts/stand-in.ts`**, sign-in and switches stand at the top of that file; end with `http://127.0.0.1:3301/__stop`. Its engine knows only the weekly search: Break, Student left, batches and building a month end with "Scheduler is waking up" there. **`--engine` starts the real engine on the same made-up database; proven in cycle 48** (batches; building a month takes 6 seconds), up in half a minute. `/__class?start=09:00` gives zz_coach a class of today (Finish class, Edit; on `main`). Each window of a browser script needs an address of its own (`X-Forwarded-For`), or the limit of 120 requests a minute stops it. `--watch` shows a changed page file at once.
- Measuring contrast in the test browser: switch transitions off first (`*{transition:none!important}`). What is below the edge is not painted and keeps its old colours for a second or more, which looks like 1.02 : 1.
- With `DISABLE_HMR=true` the local web server keeps old files: restart it after a change (then the Settings PIN is asked again).
- The Playwright browser can be held by an older Claude session ("Browser is already in use"): ask Bathri before closing that Chrome window. The sign-in stays saved.

---

## 6. Text for the Multi-Branch project

Up to date on 2027-01-02 (live code `0a08f70`).

Update the last commit here before giving it to Bathri. Commits that change only documents may be left out of the list.

```
Sync from Clevermate. Its last code commit is 0a08f70 (repository fenricbathri-sketch/ALL_IN_ONE).
Read docs/branch/README.md, "The family app", first. Keep this order:
1. Sync normally up to 222bb12 (four older commits are still waiting) and run the tests.
2. Run: git merge -s ours e2ceda6
   Use exactly e2ceda6, never main. This marks Clevermate's 6 family commits as already
   here, because this project has its own copy of the family app.
3. Sync the rest as usual, up to 0a08f70: commits that change only documents, 1 sign-in fix (4422cc9),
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
   Then the student form that never overwrites silently (01381ad to 907c19b, migration 20261231259000: one function, no row changed), and
   "Try as a month" (up to 668d592, migration 20261231260000: one view, no row changed): engine first, then the migration, then the website.
   Then the same protection in six more forms (up to 9b7aa08, migration 20261231261000: only new functions, no row changed): the engine
   (aeb673b) first, then the migration, then the website.
   Then Finish class keeps an Admin's correction (60267d5, 0a08f70; migration 20261231262000: only the function finish_class, no row
   changed): the migration first, then the website. If this project has its own version of finish_class, keep it and add only `changed`.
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
From cycle 49: the archived empty batch `zz_test_Batch` (B-MYE4HMOO). The app has no button that removes one draft month; it is only a draft and may be built again at any time.

## 8. Log

Cycles 1 to 51: `docs/HANDOVER_ARCHIVE_2026-12-30.md`.

| Cycle | Date | In one line |
|---|---|---|
| 52 | 2027-01-02 | **L4a finished** (the last check passed; run 19 written, asked of the advisor, read by two helpers, corrected; folder `../Clevermate-test` made). **L4b: the code is written, not yet looked at.** Stopped by Bathri before the chat got full: "we never going to allow this to make a autocompact" |
| 53 | 2027-01-02 | **Run 19 worked in: L4a passed completely. L4b finished in code** (`fc050b2`): tests, section 18 of the 17 file, decisions, maps; tried in the browser with two windows, ten mistakes corrected; `design:accessibility-review`, `design:design-critique` and the advisor asked, worked in. The file for run 20 is written. Stopped by Bathri ("stop here") before the two helpers had read it |
| 54 | 2027-01-02 | **The file for run 20 is ready.** Two helpers found about twenty places, all worked in; the worst: row 10 would have taken back the whole fixed week, a message with Undo is gone before the second window follows, a window nobody uses asks less often. Rows 1, 6, 7, 10, 11, 12, 17, 18 tried in the stand-in: right. Prompt for the tester given to Bathri |
| 55 | 2027-01-02 | **Run 20 worked in: L4b passed in the browser, all 20 rows.** One new test failed: it closed Sunday in `hours`, but the app reads `windows`; the test is corrected (`337dcff`), no mistake in the app. Short run 21 written for it. Bathri asked about the release of L4a and L4b |
| 56 | 2027-01-02 | **Run 21 passed completely, L4b ticked. Its two reviews done:** no security finding, ten mistakes, most with late or lost answers, corrected (up to `bcfdb69`), seen in the browser. Run 22 written for the tester; the release waits for it and for Bathri's yes |
| 57 | 2027-01-02 | **Run 22 worked in: everything passed.** Started at step 7, point b. The release is prepared (order looked at, both GitHub copies on `0a08f70`); nothing pushed, no migration run. Bathri asked for the yes |

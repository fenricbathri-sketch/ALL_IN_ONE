# Test run 2 for Gemini, 2026-12-30: the two routes of the weekly plan (L2f)

You run the tests of a new, unreleased part of the Clevermate repository and write one report. You repair nothing. Everything you need is
in this file. The tests of steps 2 and 3 have never run before: failures are expected and are useful results.

- **Folder:** `C:\Users\Bathrinath\Downloads\Clevermate` (Windows 11). Use **Git Bash** for all commands.
- **Branch:** `absolute-week`. Do not switch it.
- **Your report:** a new file, `docs/fixes/GEMINI_REPORT_2026-12-30_L2f.md`, in the form of section 8. Write each result into it **right after the step**. Leave the older report `GEMINI_REPORT_2026-12-30.md` as it is.
- **Time:** never stop a step because it is quiet; the longest wait of each step is given.

## 1. What is tested

| Part | What it does | Files |
|---|---|---|
| The two routes | `GET /api/weekly-plan` shows the newest proposal for the fixed week; `POST /api/weekly-plan/search` starts a search in the engine. Only for Admins and Super Admins | `web/server/routes/weeklyPlan.ts`, `web/server/core/weeklyPlan.ts` |
| The fingerprint | A database function that gives another value when something changes that can change a weekly time (a level, hours, the monthly number), and the same value otherwise (a name, a holiday) | `web/supabase/migrations/20261231258000_weekly_plan_routes.sql` |

All tests use made-up data. The database tests make their own database in the memory of the program; no internet, no real database.

## 2. Rules (no exceptions)

1. **Change no file of the repository** except your report. No repair, also not a small or obvious one. Do not edit a test to make it pass.
2. Never run `git commit`, `push`, `checkout`, `switch`, `reset`, `restore`, `stash`, `clean` or `pull`. `git status`, `git log`, `git diff` are fine.
3. Touch no real database: no `npm run db:migrate`, `db:migrate:dry`, `test:security`, `repair:engine-sync`, `check:integrity`, `dev`.
4. Do not open `.env` files, `.ssh`, or anything in `legacy/`.
5. **One step after the other, never two at the same time.** This computer runs out of memory otherwise.
6. Temporary files only in `$T` (section 3), never in the repository.
7. When a test fails: run its file once more. Fails again: write the full name of each failed test and its error (expected / actual, at most 40 lines each) into the report, then go on with the next step.

## 3. Before you start

```bash
cd /c/Users/Bathrinath/Downloads/Clevermate
export T="$TEMP/clevermate-gemini-1230-L2f"; mkdir -p "$T"
git branch --show-current
git log -1 --format=%h -- web
git status --short web scheduler
df -h /c | tail -1
python -c "import psutil; v=psutil.virtual_memory(); print(round(v.available/2**30,1), 'GB memory free')"
cd web
```

| Must be | If not |
|---|---|
| branch `absolute-week` | stop, write it into the report |
| last commit of the folder `web`: `491bee3` | stop, write it into the report |
| `git status` prints nothing | stop, write down what it prints |
| at least 2 GB free on `C:` and 4 GB memory free | ask Bathri to free space or to close old Claude chats and browser windows, then go on |

All commands below run in the folder `web`. Copy each line completely: the exit code is only right when it is printed in the same line. **0 = passed.** In a new terminal, set `T` again and go into `web`.

## 4. Step 1: types and the security registry (longest wait 10 minutes)

```bash
npm run lint 2>&1 | tee "$T/lint.log"; echo "exit code: ${PIPESTATUS[0]}"
npx tsx scripts/security-offline.ts 2>&1 | tee "$T/security.log"; echo "exit code: ${PIPESTATUS[0]}"
```

- The first one prints no line with `error`.
- The second one checks that every address of the app has a guard. Write down its last line and every line that says it failed. The two new addresses must be refused to a coach (403) and without a sign-in (401).

## 5. Step 2: the two routes with stand-ins (longest wait 5 minutes)

```bash
npx tsx --test server/lib/weeklyPlanRoutes.test.ts 2>&1 | tee "$T/routes.log"; echo "exit code: ${PIPESTATUS[0]}"
npx tsx --test server/lib/weeklyPlan.test.ts 2>&1 | tee "$T/numbers.log"; echo "exit code: ${PIPESTATUS[0]}"
```

- Must come out: `fail 0` in both; 25 tests in the first, 16 in the second.
- The first one also compares two lists with files of the engine: the number of the search program and the fields of a student. When one of these fails, copy the difference completely.

## 6. Step 3: the fingerprint in the database (longest wait 15 minutes each)

```bash
npx tsx --test scripts/db/weeklyPlanInput.test.ts 2>&1 | tee "$T/input.log"; echo "exit code: ${PIPESTATUS[0]}"
npx tsx --test scripts/db/weeklyPlan.test.ts 2>&1 | tee "$T/plan.log"; echo "exit code: ${PIPESTATUS[0]}"
```

- Must come out: `fail 0` in both; 7 tests in the first, 12 in the second.
- `Migration … failed` means the new database file is wrong: copy the whole message and name it at the top of the report.
- When "what can change a weekly time changes it" or "what cannot … does not" fails, the text before the colon says which change it was (for example `a holiday: expected the same fingerprint`). A test stops at its first wrong change, so write down that the ones after it were not tried.

## 7. Step 4: neighbours that know every table and every function (longest wait 20 minutes each)

```bash
npx tsx --test scripts/db/roles.test.ts 2>&1 | tee "$T/roles.log"; echo "exit code: ${PIPESTATUS[0]}"
npx tsx --test scripts/db/purge.test.ts 2>&1 | tee "$T/purge.log"; echo "exit code: ${PIPESTATUS[0]}"
npx tsx --test server/lib/egress.test.ts server/lib/fixedValues.test.ts server/lib/engineProxyPath.test.ts 2>&1 | tee "$T/neighbours.log"; echo "exit code: ${PIPESTATUS[0]}"
```

- Must come out: `fail 0` in all three.

## 8. The report

Only what you saw. Not run = "not run" and why. Skipped = "not proven", never "passed".

```
# Gemini report 2, 2026-12-30: weekly plan routes (L2f)

Commit of web/: …   Free at the start: … GB disk, … GB memory

## In short
(at most five lines: what passed, what failed, what is not proven)

| Step | Passed | Failed | Skipped | Time | Remark |
|---|---|---|---|---|---|
| 1 Types | | | | | |
| 1 Security registry | | | | | |
| 2 Routes | | | | | |
| 2 Numbers | | | | | |
| 3 Fingerprint | | | | | |
| 3 Tables and search functions | | | | | |
| 4 Roles | | | | | |
| 4 Purge | | | | | |
| 4 Neighbours | | | | | |

## Failures
(per group: names, the error of each one)

## Anything strange
(warnings, runs that had to be repeated, memory)
```

When you are done: remove only your own folder `$T`, commit nothing, and tell Bathri in three lines what passed, what failed, and that the report is in `docs/fixes/GEMINI_REPORT_2026-12-30_L2f.md`.

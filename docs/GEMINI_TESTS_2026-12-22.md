# Test run for Gemini, 2026-12-22

You run the tests of one finished change in the Clevermate repository and write the results at the bottom of this file. You do not
fix anything. Everything you need is in this file. Keep your notes short.

Repository: `C:\Users\Bathrinath\Downloads\Clevermate` (Windows 11; Git Bash and PowerShell are both available). Branch
`integration-expansion`, base commit `28d6a68`. **Nothing of this change is committed**: the working tree is the only copy.

## 1. Rules (all of them, no exceptions)

1. **Do not change any file** except the "Results" section at the bottom of this file. Put temporary files in a folder of your own
   outside the repository (for example `%TEMP%\clevermate-tests`).
2. **Never** run `git commit`, `git push`, `git checkout`, `git reset`, `git stash`, `git clean`, `git restore`, or anything else that
   changes or throws away the working tree. `git status` and `git diff` are fine.
3. **Never touch a real database.** Do not run `npm run db:migrate`, `npm run db:migrate:dry`, `npm run test:security` (it runs a live
   suite when keys are set), `npm run test:race`, `npm run test:lifecycle-timing`, `npm run repair:engine-sync`, `npm run check:integrity`
   or `npm run dev`. Do not set `SCHEDULER_TEST_PG_URL`. Do not open or read any `.env` file. Do not open anything in `legacy/`.
4. **Never re-record** the golden snapshot or the KPI baseline (no `--record`, no `--update`). If one of them fails, report it.
5. If a test fails: rerun that one test alone once. If it fails again, write its name and the first 15 lines of the error in
   the Results and go on with the next step. Do not edit the test or the code.

## 2. What changed in this round (so you know what the new tests are about)

A code reviewer found four problems; they were fixed:

| # | Fix | Files | Test |
|---|---|---|---|
| 1 | After a holiday cancels a class, the engine's repairs and waiting-list offers count that class as given (as the rest of the engine does), so they no longer propose one class too many | `scheduler/app/engine_v2/events.py`, `scheduler/app/engine_v2/waiting.py` | `scheduler/tests/test_h5_events.py::test_a_class_a_holiday_cancelled_counts_so_no_repair_or_offer_goes_above_the_count` (passed once) |
| 2 | Month plan → Class timetable shows the red "Coach needed" badge for a class whose coach is no longer active | `web/src/features/schedule/MonthPlans.tsx` | `npm run lint` (no front-end test runner) + optional browser check, step 5 |
| 3 | Changing a student's start date replaces a class number typed in Attendance for this month and later (database trigger) | `web/supabase/migrations/20261231244000_own_count_now_and_class_date.sql` | `web/scripts/db/ownMonthlyClasses.test.ts` (passed once) |
| 4 | Tests for two guards | `scheduler/tests/test_month_count_limit.py::test_accepting_a_suggestion_never_goes_above_the_count` (**never run yet**), `web/server/lib/todayCoachNeeded.test.ts` (**never run yet**; tests `coachNeededToday()` in `web/server/routes/overview.ts`) | — |

## 3. Scheduler (Python engine)

All commands from `scheduler/`. Use `python -m pytest -q -p no:cacheprovider` always (tests make their own temporary database).

1. The two new or changed test files first:
   ```bash
   cd /c/Users/Bathrinath/Downloads/Clevermate/scheduler
   python -m pytest -q -p no:cacheprovider tests/test_month_count_limit.py tests/test_h5_events.py
   ```
2. The whole engine suite. One run takes long, so split it into 7 parts that run at the same time, each with its own `--basetemp`:
   ```bash
   cd /c/Users/Bathrinath/Downloads/Clevermate/scheduler
   T="$TEMP/clevermate-tests"; mkdir -p "$T"
   ls tests/test_*.py | sort > "$T/all.txt"
   split -n r/7 -d "$T/all.txt" "$T/part_"
   for p in "$T"/part_0?; do
     n=$(basename "$p")
     python -m pytest -q -p no:cacheprovider --basetemp="$T/bt_$n" $(cat "$p") > "$T/$n.log" 2>&1 &
   done
   wait
   for p in "$T"/part_0*.log; do echo "$p"; tail -3 "$p"; done
   ```
   Each part ends with a line like `N passed`. Write every `failed` test name in the Results.
   If your machine runs out of memory, run the parts two or three at a time instead of all seven.
3. Golden snapshot and KPI gate (both are also inside step 2; run them alone too, the output is short):
   ```bash
   python -m bench.golden_snapshot
   python -m bench.kpi_gate
   ```
   The golden snapshot must say there is no change. If it reports a difference, copy its summary into the Results (do not record).

## 4. Web (TypeScript)

All commands from `web/`. If `node_modules` is missing, run `npm install` first.

1. Type check: `npm run lint` (this is `tsc --noEmit`; it must print nothing and end with exit code 0).
2. Offline security registry: `npx tsx scripts/security-offline.ts` (every route must declare its `auth`).
3. Unit tests: `npm run test:unit` (includes the new `server/lib/todayCoachNeeded.test.ts`).
4. Database tests (an in-memory Postgres, no real database): `npm run test:db`. It runs with `--test-concurrency=3`. If a file crashes
   with "out of memory" or a WASM / PGlite abort, rerun that file alone: `npx tsx --test scripts/db/<file>.test.ts`. A crash that passes
   alone is not a failure: note it as "crashed in the full run, passed alone".

Each command ends with `ℹ pass N` / `ℹ fail N` (node test runner). Write both numbers in the Results.

## 5. Optional browser check: Month plan "Coach needed"

Only if steps 3 and 4 are done and you still have time. A stand-in back end with made-up data is in `web/.fullcheck/` (see
`web/.fullcheck/FULL_TEST_PROMPT.md`, sections 2 and 3, for how to start it; it uses ports 3299 and 5279). In the stand-in, the
coach "CAT" is inactive. Sign in as the owner, open Schedule → Month plans → "Class timetable" for the active month. A class of an
inactive coach should show a red **Coach needed** badge instead of the coach's name. If the stand-in has no such class, write
"not possible with the stand-in data". Stop both stand-in servers when you are done (only the two node processes you started).

## 6. When you are done

Fill in the Results below and stop. Do not commit. Tell the owner in three lines: how many passed, how many failed, and where the
details are (this file).

## Results (fill in)

| Step | Command | Passed | Failed | Notes (failed test names, first error lines) |
|---|---|---|---|---|
| 3.1 | month count + h5 events | 36 | 0 | `test_month_count_limit.py` + `test_h5_events.py` passed (2 deprecation warnings, 2m 13s). |
| 3.2 | engine suite, 7 parts | 1137 (2 skipped) | 0 | `part_00`: 188 passed, 1 timed out under parallel CPU load (`test_golden_snapshot.py::test_every_answer_is_the_recorded_one`, `subprocess.TimeoutExpired` after 1800s) → **passed alone** (1 passed, 1m 22s). `part_01`: 164 passed. `part_02`: 124 passed. `part_03`: 111 passed. `part_04`: 148 passed, 1 skipped. `part_05`: 149 passed. `part_06`: 252 passed, 1 skipped. |
| 3.3 | golden snapshot | 555 / 555 (`before` & `current`) | 0 | First run hit `OSError: [Errno 28] No space left on device` (`0 GB` free on `C:`). Cleared finished pytest temp folders in `%TEMP%` (`152.9 MB` free) and reran cleanly: `before: 555 of 555 answers identical`, `current: 555 of 555 answers identical` (exit 0). |
| 3.3 | KPI gate | 3 / 3 | 0 | `v1 pass (3.9 s)`, `v2 pass (29.1 s)`, `v2_coach_limits pass (26.7 s)` (exit 0). |
| 4.1 | `npm run lint` | pass | 0 | `tsc --noEmit` printed no errors (exit 0). |
| 4.2 | security offline | 59 | 0 | `Offline security: 59 passed, 0 failed.` (exit 0). |
| 4.3 | `npm run test:unit` | 283 | 0 | Includes `server/lib/todayCoachNeeded.test.ts` (2 passed) and `singleBuildButton.test.ts` (exit 0). |
| 4.4 | `npm run test:db` | 442 | 0 | First run overlapped with Step 3.2 Python parts and hit PGlite OOM (`Fatal process out of memory: Zone` / `Array buffer allocation failed`). Reran alone: `442 passed, 0 failed` (exit 0, 1m 58s). |
| 5 | Month plan "Coach needed" (optional) | not run | — | Skipped (optional; `C:` drive had only ~153 MB free after clearing pytest temp folders, so Chrome was not launched). |

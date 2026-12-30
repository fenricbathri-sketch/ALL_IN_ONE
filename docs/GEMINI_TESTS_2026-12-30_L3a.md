# Test run 7 for Gemini, 2026-12-30: the week written on the dates of a month (L3a)

About 15 to 40 minutes. A new part of the scheduling engine, "the maker", takes the fixed week of every student and writes it on the dates of one month. It only calculates: nothing calls it yet, it saves nothing, and no page shows it. **The program and its tests have never been run**, only read and checked for syntax and types. So failures are possible, and an exact report of them is what is needed.

Nothing in `web/` changed. No browser, no database server, no stand-in is needed.

The **golden snapshot** (step 3) compares every answer of the engine with a recording. It must be the same as before.

## 1. Rules

1. Only test. Repair, change and commit nothing, also not a small mistake. New files: only the report and the log of section 5.
2. Never run `git commit`, `push`, `checkout`, `switch`, `reset`, `restore`, `stash`, `clean` or `pull`.
3. **Never use `--record` or `--update`.** They overwrite the recording and hide a mistake.
4. Never touch a real database or the live site. Do not open `.env` files, `.ssh`, or anything in `legacy/`.
5. All commands in Git Bash, one after the other, never two at the same time.
6. Write into the report only what you really saw, right after each step. Not run = "not run" and why. Never "passed" for something skipped.
7. "Segmentation fault", "paging file is too small" or "out of memory" is the computer, not the program: ask Bathri to close other programs, then run that command once more. Never close programs yourself.

## 2. Check at the start

```bash
cd /c/Users/Bathrinath/Downloads/Clevermate
git branch --show-current
git merge-base --is-ancestor d8b2d32 HEAD && git diff --quiet d8b2d32 -- scheduler web && echo "code is right"
git status --short scheduler web
python -c "import psutil; print(round(psutil.virtual_memory().available/2**30,1), 'GB memory free')"
```

Must come out: `absolute-week`, then `code is right`, then nothing from `git status`, then at least 4 GB. Anything else: stop and tell Bathri.

Run these two lines now, and again in every new terminal (if your tool opens a new shell for each command: before every command):

```bash
cd /c/Users/Bathrinath/Downloads/Clevermate/scheduler
export T="$TEMP/clevermate-gemini-1230-L3a"; mkdir -p "$T"
```

## 3. The steps

A command that may run longer than your tool allows: start it in a terminal of its own and look into its log file. `time` prints the duration (`real`); write it into the report. If you see only the log: its last line has the duration too; write "exit code not seen".

**Step 1: the new tests** (never run, so the time is not known; it stops by itself after 30 minutes. Exit code 124 = "not finished": write that down with the last lines of the log, no second run, go on with step 2)

```bash
time timeout 1800 python -m pytest -q -rfEs --tb=short -o truncation_limit_lines=60 -o truncation_limit_chars=0 -p no:cacheprovider --basetemp="$T/bt" tests/test_weekly_maker.py > "$T/maker.log" 2>&1; echo "exit code: $?"; tail -40 "$T/maker.log"
```

Must come out: exit code 0 and `133 passed`, 0 failed, 0 skipped. (133 was counted by reading the file. Another number without a failure is not a failure: write the number down.)

When tests fail, or the log says `error`:
- All of them fail with the same message, or there is `1 error` and no test ran (for example an `ImportError`): that is one failure. Write the message down, no second run.
- Otherwise run the same command once more, but with `maker2.log` in **both** places where `maker.log` stands. The same tests must fail again; if not, write down which ones differ.
- Then go on with steps 2 and 3 in any case.

**Step 2: the neighbours** (5 to 10 minutes). The search for the fixed week, whose helpers the new tests use, and four files that read every file of the engine.

```bash
time python -m pytest -q -rfEs --tb=short -p no:cacheprovider --basetemp="$T/bt" tests/test_weekly_search.py tests/test_fixed_values.py tests/test_rank_wiring.py tests/test_scratch_academy.py tests/test_fixplan_step2.py > "$T/neighbours.log" 2>&1; echo "exit code: $?"; tail -6 "$T/neighbours.log"
```

Must come out: exit code 0, 0 failed, 0 skipped. A failure: write it down and go on with step 3.

One exception: `test_the_order_of_the_records_changes_nothing` may be skipped ("the clock stopped the solver: this computer is too busy to compare"). Then run it once more alone, with nothing else open:

```bash
python -m pytest -q -rfEs --tb=short -p no:cacheprovider --basetemp="$T/bt" "tests/test_weekly_search.py::test_the_order_of_the_records_changes_nothing" > "$T/order.log" 2>&1; echo "exit code: $?"; tail -4 "$T/order.log"
```

Skipped again: write "not proven", never "passed". Any other skipped test: copy the reason.

**Step 3: the golden snapshot** (2 to 5 minutes)

```bash
time python -m pytest -q -rfEs --tb=short -p no:cacheprovider --basetemp="$T/bt" tests/test_golden_snapshot.py > "$T/golden.log" 2>&1; echo "exit code: $?"; tail -3 "$T/golden.log"
```

Must come out: exit code 0 and `4 passed`. A failure here: write it down, never record again. Only when `grep -c "stopped by the clock" "$T/golden.log"` prints 1 or more, the computer was too busy: run the same command once more with nothing else open, with `golden2.log` in both places, and write down both results.

The other engine tests, the KPI gate, Postgres and the web tests are **not** part of this run: no program that existed before was changed, and nothing imports the new file.

## 4. Not a failure

- Lines with `warnings` (3 or more).
- The new tests are slower than others: each one makes the same month about 35 times.

## 5. The report

1. Copy all logs into one file beside the report. They hold made-up people only (`Pupil 1`, `MU0001`):

```bash
tail -n +1 "$T"/*.log > /c/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_LOG_2026-12-30_L3a.txt
```

2. Write `docs/fixes/GEMINI_REPORT_2026-12-30_L3a.md`:

```
# Gemini report 7, 2026-12-30: the week written on the dates of a month (L3a)

Commit: … (from `git rev-parse --short HEAD`)   Memory free: … GB

| Step | Passed | Failed + errors | Skipped | Time | Last line of the log |
|---|---|---|---|---|---|
| 1 The new tests | | | | | |
| 1 Second run (only when something failed) | | | | | |
| 2 The neighbours | | | | | |
| 3 Golden snapshot | | | | | |

## Failures
For each failed test: its `FAILED` line from the end of the log (the full name with what stands in [ ]), and the lines that begin with "E" from its part of the log. Of a very long line only the first 300 characters: the complete log lies beside the report.
Tests that fail with the same message: write the message once and list the names below it.

## Anything strange
(also small things)
```

At the end `git -C /c/Users/Bathrinath/Downloads/Clevermate status --short scheduler web` must print nothing. Remove only your own folder `$T`, but keep it when something failed. Tell Bathri in three lines what passed, what failed and where the report is.

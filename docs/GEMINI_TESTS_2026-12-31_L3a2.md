# Test run 8 for Gemini, 2026-12-31: one corrected test (after L3a)

About 6 to 10 minutes. In run 7 one test failed: `tests/test_weekly_search.py::test_the_address_that_starts_it`. From reading the code, the test was wrong and not the program: the engine's background worker could take the first task away before the second call came. The test now uses a queue without a worker. **The corrected test has never been run.** No program changed, only this one test.

## 1. Rules

1. Only test. Repair, change and commit nothing. New files: only the report and the log of section 4.
2. Never run `git commit`, `push`, `checkout`, `switch`, `reset`, `restore`, `stash`, `clean` or `pull`. Never use `--record` or `--update`.
3. Never touch a real database or the live site. Do not open `.env` files, `.ssh`, or anything in `legacy/`.
4. All commands in Git Bash, one after the other, never two at the same time.
5. Write into the report only what you really saw, right after each step. Not run = "not run" and why.
6. "Segmentation fault", "paging file is too small" or "out of memory" is the computer: ask Bathri to close other programs, then run that command once more. Never close programs yourself.

## 2. Check at the start

```bash
cd /c/Users/Bathrinath/Downloads/Clevermate
git branch --show-current
git merge-base --is-ancestor 13bb6d2 HEAD && git diff --quiet 13bb6d2 -- scheduler web && echo "code is right"
git status --short scheduler web
python -c "import psutil; print(round(psutil.virtual_memory().available/2**30,1), 'GB memory free')"
```

Must come out: `absolute-week`, then `code is right`, then nothing from `git status`, then at least 4 GB. Anything else: stop and tell Bathri.

Run these lines now, and again in every new terminal (if your tool opens a new shell for each command: before every command):

```bash
cd /c/Users/Bathrinath/Downloads/Clevermate/scheduler
export T="$TEMP/clevermate-gemini-1231-L3a2"; mkdir -p "$T"
```

## 3. The steps

**Step 1: the corrected test, ten times** (the old one failed only sometimes)

```bash
for i in 1 2 3 4 5 6 7 8 9 10; do python -m pytest -q -rfEs --tb=short -p no:cacheprovider --basetemp="$T/bt" "tests/test_weekly_search.py::test_the_address_that_starts_it" > "$T/one_$i.log" 2>&1; echo "run $i, exit code: $?, $(tail -1 "$T/one_$i.log")"; done
```

Must come out: ten times exit code 0 and `1 passed`.

**Step 2: the neighbours, as in run 7** (about 4 minutes)

```bash
time python -m pytest -q -rfEs --tb=short -p no:cacheprovider --basetemp="$T/bt" tests/test_weekly_search.py tests/test_fixed_values.py tests/test_rank_wiring.py tests/test_scratch_academy.py tests/test_fixplan_step2.py > "$T/neighbours.log" 2>&1; echo "exit code: $?"; tail -6 "$T/neighbours.log"
```

Must come out: exit code 0 and `168 passed`, 0 failed. `test_the_order_of_the_records_changes_nothing` may be skipped when the computer is too busy: then write "not proven", never "passed". Lines with `warnings` are not a failure.

## 4. The report

```bash
tail -n +1 "$T"/*.log > /c/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_LOG_2026-12-31_L3a2.txt
```

Write `docs/fixes/GEMINI_REPORT_2026-12-31_L3a2.md`: the commit (`git rev-parse --short HEAD`) and the free memory; a table with each step, passed, failed, skipped, time, last line of the log; for each failure its `FAILED` line and its lines that begin with "E"; and "Anything strange", also small things.

At the end `git -C /c/Users/Bathrinath/Downloads/Clevermate status --short scheduler web` must print nothing. Remove only your own folder `$T`, but keep it when something failed. Tell Bathri in three lines what passed, what failed and where the report is.

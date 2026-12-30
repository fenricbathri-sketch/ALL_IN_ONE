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
git merge-base --is-ancestor CODE_COMMIT HEAD && git diff --quiet CODE_COMMIT -- scheduler web && echo "code is right"
git status --short scheduler web
python -c "import psutil; print(round(psutil.virtual_memory().available/2**30,1), 'GB memory free')"
```

Must come out: `absolute-week`, then `code is right`, then nothing from `git status`, then at least 4 GB. Anything else: stop and tell Bathri.

These two lines are needed again in every new terminal:

```bash
cd /c/Users/Bathrinath/Downloads/Clevermate/scheduler
export T="$TEMP/clevermate-gemini-1230-L3a"; mkdir -p "$T"
```

## 3. The steps

A command that may run longer than your tool allows: start it in a terminal of its own and look into its log file. `time` prints the duration (`real`); write it into the report.

**Step 1: the new tests** (never run, so the time is not known; stop it after 30 minutes and write that down)

```bash
time python -m pytest -q -rs --tb=short -p no:cacheprovider --basetemp="$T/bt" tests/test_weekly_maker.py > "$T/maker.log" 2>&1; echo "exit code: $?"; tail -40 "$T/maker.log"
```

Must come out: exit code 0 and `CASES passed`, 0 failed, 0 skipped. (CASES was counted by reading the file. Another number without a failure is not a failure: write the number down.)

When tests fail:
- Go on with the next steps anyway.
- Run it once more with the same command but `maker2.log`. The same tests must fail again; if not, write down which ones differ.
- All of them fail with the same message (for example an `ImportError`): that is one failure. Write the message down.

**Step 2: the neighbours** (about 5 minutes). The search for the fixed week, whose helpers the new tests use, and four files that read every file of the engine.

```bash
time python -m pytest -q -rs --tb=short -p no:cacheprovider --basetemp="$T/bt" tests/test_weekly_search.py tests/test_fixed_values.py tests/test_rank_wiring.py tests/test_scratch_academy.py tests/test_fixplan_step2.py > "$T/neighbours.log" 2>&1; echo "exit code: $?"; tail -6 "$T/neighbours.log"
```

Must come out: exit code 0, 0 failed, 0 skipped.

**Step 3: the golden snapshot** (2 to 5 minutes)

```bash
time python -m pytest -q -rs --tb=short -p no:cacheprovider --basetemp="$T/bt" tests/test_golden_snapshot.py > "$T/golden.log" 2>&1; echo "exit code: $?"; tail -3 "$T/golden.log"
```

Must come out: exit code 0 and `4 passed`. A failure here: write it down, never record again.

The other engine tests, the KPI gate, Postgres and the web tests are **not** part of this run: no program that existed before was changed, and nothing imports the new file.

## 4. Not a failure

- Lines with `warnings` (3 or more).
- The new tests are slower than others: each one makes the same month about 35 times.

## 5. The report

1. Copy the complete log of step 1 beside the report. It holds made-up people only (`Pupil 1`, `MU0001`):

```bash
cp "$T/maker.log" /c/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_LOG_2026-12-30_L3a.txt
```

2. Write `docs/fixes/GEMINI_REPORT_2026-12-30_L3a.md`:

```
# Gemini report 7, 2026-12-30: the week written on the dates of a month (L3a)

Commit: …   Memory free: … GB

| Step | Passed | Failed | Skipped | Time | Last line of the log |
|---|---|---|---|---|---|
| 1 The new tests | | | | | |
| 1 Second run (only when something failed) | | | | | |
| 2 The neighbours | | | | | |
| 3 Golden snapshot | | | | | |

## Failures
For each failed test: its full name with what stands in [ ], and the lines that begin with "E" from its part of the log.
Tests that fail with the same message: write the message once and list the names below it.

## Anything strange
(also small things)
```

At the end `git status --short scheduler web` must print nothing. Remove only your own folder `$T`, but keep it when something failed. Tell Bathri in three lines what passed, what failed and where the report is.

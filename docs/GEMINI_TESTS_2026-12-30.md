# Test run for Gemini, 2026-12-30: calendar file and weekly search

You run the tests of a new, unreleased part of the Clevermate repository and write one report. You repair nothing. Everything you need is
in this file. No code of the weekly search has ever run before: failures are expected and are useful results.

- **Folder:** `C:\Users\Bathrinath\Downloads\Clevermate` (Windows 11). Use **Git Bash** for all commands.
- **Branch:** `absolute-week`. Do not switch it.
- **Your report:** a new file, `docs/fixes/GEMINI_REPORT_2026-12-30.md`. Its form is in section 9. Write each result into it **right after the step**, not at the end.
- **Time:** the computer is slow at this. Never stop a step because it is quiet; the time limit of each step is given.

## 1. What is tested

| Part | What it does | Files |
|---|---|---|
| Calendar file (L2c2) | In the calendar a coach or student downloads, a class saved with only a start time now ends one class length later. Before, it ended when it started | `scheduler/app/outputs/coach_ics.py` |
| Weekly search (L2d) | Finds one fixed week for the whole academy: which weekday, time and coach each student has every week. It saves nothing and changes no schedule | `scheduler/app/engine_v2/weekly_search.py`, its address in `scheduler/app/engine_v2/api.py` |
| Bench | Counts how many students of a made-up, very busy academy get a complete fixed week | `scheduler/bench/weekly_week.py` |

Words: *covered* = the student's weekly times add up exactly to their monthly number of classes. *Short* = they do not.

## 2. Rules (no exceptions)

1. **Change no file of the repository** except your report. No repair, also not a small or obvious one. Do not edit a test to make it pass.
2. Never run `git commit`, `push`, `checkout`, `switch`, `reset`, `restore`, `stash`, `clean` or `pull`. `git status`, `git log`, `git diff` are fine.
3. **Never use `--record` or `--update`** with any `bench` program.
4. Touch no real database: no `npm run db:migrate`, `db:migrate:dry`, `test:security`, `repair:engine-sync`, `check:integrity`, `dev`. Do not set `SCHEDULER_TEST_PG_URL` or `SCHEDULER_DB_URL`.
5. Do not open `.env` files, `.ssh`, or anything in `legacy/`.
6. **One step after the other, never two at the same time.** This computer runs out of memory otherwise.
7. Temporary files only in `$T` (section 3), never in the repository.
8. When a test fails: run this one test alone **once** more. Fails again: write its full name and the last 40 lines of the output into the report, then go on.

## 3. Before you start

```bash
cd /c/Users/Bathrinath/Downloads/Clevermate
export T="$TEMP/clevermate-gemini-1230"; mkdir -p "$T"
export PYTHONUTF8=1
git branch --show-current
git log -1 --format=%h -- scheduler
git status --short scheduler web
df -h /c | tail -1
python -c "import psutil; v=psutil.virtual_memory(); print(round(v.available/2**30,1), 'GB memory free')"
```

| Must be | If not |
|---|---|
| branch `absolute-week` | stop, write it into the report |
| last commit of the folder `scheduler`: `2b15d11` | stop, write it into the report |
| `git status` prints nothing | stop, write down what it prints |
| at least 2 GB free on `C:` | ask Bathri to free space, then go on. Do not delete anything yourself except your own folder `$T` |
| at least 4 GB memory free | ask Bathri to close old Claude chats and browser windows, then go on |

`PYTHONUTF8=1` is needed: without it a program can stop with `UnicodeEncodeError` when it prints an arrow. If you open a new terminal, set `T` and `PYTHONUTF8` again.

All commands of sections 4 to 7 run in the folder `scheduler`:

```bash
cd /c/Users/Bathrinath/Downloads/Clevermate/scheduler
```

## 4. Step 1: nothing else changed (golden snapshot)

It compares every answer of the engine with the recorded ones. Takes about 4 minutes when nothing else runs; wait up to 40.

```bash
python -m bench.golden_snapshot 2>&1 | tee "$T/golden.log"
echo "exit code: ${PIPESTATUS[0]}"
```

- **Must come out:** two lines, `before: N of N answers identical` and `current: N of N answers identical`, both numbers of a line equal, and `exit code: 0`.
- **Different:** copy both lines and everything printed under them into the report. Never record.
- "the clock stopped the solver: running it again alone" is normal on a busy computer.
- "Memory allocation still failed" or "Segmentation fault" means too little memory, not a difference: free memory, run it once more, write down that it happened.

## 5. Step 2: calendar file and neighbours

```bash
python -m pytest -q -rs --tb=short -p no:cacheprovider --basetemp="$T/bt" tests/test_class_length_from_start.py 2>&1 | tee "$T/length.log"
python -m pytest -q -rs --tb=short -p no:cacheprovider --basetemp="$T/bt" tests/test_concurrency.py tests/test_h9_sandbox.py tests/test_parallel_classes.py tests/test_coach_capacity.py 2>&1 | tee "$T/neighbours.log"
```

- **Must come out:** `N passed`, nothing failed. Write down both numbers.

## 6. Step 3: the weekly search

**3a. One small test first, only to see whether the search runs at all:**

```bash
python -m pytest -q -rs --tb=long -p no:cacheprovider --basetemp="$T/bt" "tests/test_weekly_search.py::test_one_coach_when_one_can" 2>&1 | tee "$T/search_one.log"
```

- **Passes:** go on with 3b.
- **An `AssertionError` in the test itself** (the search gave an answer, but another one): write it down, go on with 3b.
- **Any other error** (`TypeError`, `KeyError`, `AttributeError`, `ImportError` …, the search crashed): copy the **whole** error text into the report, leave out 3b and section 7, go to section 8.

**3b. All tests of the search.** Many small searches; wait up to 60 minutes.

```bash
python -m pytest -q -rs --tb=short -p no:cacheprovider --basetemp="$T/bt" tests/test_weekly_search.py 2>&1 | tee "$T/search.log"
```

- **Must come out:** nothing failed.
- `test_the_order_of_the_records_changes_nothing` may be **skipped** ("the clock stopped the solver"). Run it once more alone when nothing else is open. Skipped again: write "**not proven**", never "passed".
- When something fails, sort the failures in the report by these groups. For each group: how many failed, the names, and for **the first one of the group** the last 40 lines of its output:

| Group | Tests |
|---|---|
| Whole academies | `test_a_busy_academy_breaks_no_rule`, `test_every_class_length`, `test_a_coach_with_limits`, `test_a_type_that_starts_no_class_under_its_smallest_size` |
| Same answer, nothing changed | `test_the_order_of_the_records…`, `test_what_is_given_is_not_changed` |
| Days a week | `test_every_number_…`, `test_who_cannot_come_on_sunday…`, `test_two_tournaments…` |
| Second coach | `test_a_second_coach_…`, `test_one_coach_when_one_can`, `test_never_a_third_coach`, `test_the_second_coach_never…`, `test_the_part_is…`, `test_a_copy_keeps…` |
| Seats and levels | `test_a_free_seat…`, `test_neighbouring_levels…`, `test_the_range_of_levels…`, `test_individual_comes_first…`, `test_only_the_students_own_times` |
| Several classes at once | `test_several_classes_at_once`, `test_the_most_students_at_once`, `test_one_on_one_needs_the_coach_alone`, `test_a_neighbouring_level_joins_no_class…` |
| Who is in it, the task | all others |

## 7. Step 4: the numbers

First the made-up academy, as a run of its own, then the count. Six searches; wait up to 30 minutes.

```bash
python -m bench.schedule_quality --make busy --out "$T/busy.db" 2>&1 | tail -3
python -m bench.weekly_week --db "$T/busy.db" --json "$T/weekly.json" 2>&1 | tee "$T/weekly.log"
```

- The first command must end with `busy: 14 coaches (2 new), 130 students → …`.
- **Copy the whole output of the second command into the report,** from the first table to the last line of "Check".
- `NOT OK` or `LOOK` in "Check" is a finding: name it at the top of the report.
- Lines with `RESULT` compare with an older measurement: 12 classes 89 and 107, 8 classes 123 and 124. **Lower numbers are a result to write down, nothing to repair.**
- For 12 and for 8 classes both limits give the same numbers. That is right: what is missing there is always a whole weekly time.

## 8. Step 5: the page's numbers (web)

This part belongs to the same feature but runs in the other folder. It needs no database and no internet.

```bash
cd /c/Users/Bathrinath/Downloads/Clevermate/web
npm run lint
npx tsx --test server/lib/weeklyPlan.test.ts 2>&1 | tee "$T/web.log"
```

- **Must come out:** `npm run lint` ends without an error (exit code 0). The test ends with `fail 0`; write down its `pass` number.

## 9. The report

`docs/fixes/GEMINI_REPORT_2026-12-30.md`, in this form. Only what you saw; when you did not run something, write "not run" and why.

```
# Gemini report, 2026-12-30

Commit of scheduler/: …   Free at the start: … GB disk, … GB memory

## In short
(at most five lines: what passed, what failed, what is not proven)

| Step | Passed | Failed | Skipped | Time | Remark |
|---|---|---|---|---|---|
| 1 Golden snapshot, before | N of N | | | | |
| 1 Golden snapshot, current | N of N | | | | |
| 2 Calendar file | | | | | |
| 2 Neighbours | | | | | |
| 3a One small test | | | | | |
| 3b Weekly search | | | | | |
| 4 Bench | | | | | |
| 5 Types / page's numbers | | | | | |

## Failures
(per group: names, the output of the first one)

## Output of the bench
(complete)

## Anything strange
(warnings, runs that had to be repeated, memory)
```

When you are done: remove only your own folder `$T`, commit nothing, and tell Bathri in three lines what passed, what failed, and that the report is in `docs/fixes/GEMINI_REPORT_2026-12-30.md`.

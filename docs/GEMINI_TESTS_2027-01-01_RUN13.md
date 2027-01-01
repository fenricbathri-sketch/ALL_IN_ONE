# Test run 13 for Gemini, 2027-01-01: the trial run of a month (L3d), and one corrected width

About 45 to 75 minutes. Two things are new. **(1) In the scheduling engine and the web server:** a proposal for the fixed week can be tried as one month, without saving anything (L3d). It has three parts: a substitute coach for one day, the trial run itself, and two addresses of the web server that start it and read its result. **None of this has ever been run**, only read and checked for syntax and types. So failures are possible; an exact report is what is needed. **(2) One width of the form "Edit student",** the only thing that failed in run 12 (section 5).

There is no page for the trial run yet: do not look for it in the browser.

## 1. Rules

1. Only test. Repair, change and commit nothing. New files: only the report, the log and the pictures (section 6). Your own scripts go into `$T`, never into the repository.
2. Never run `git commit`, `push`, `checkout`, `switch`, `reset`, `restore`, `stash`, `clean` or `pull`. **Never use `--record` or `--update`.**
3. Never touch a real database or the live site: no `npm run dev`, `db:migrate`, `test:security`, `repair:engine-sync`, `check:integrity`. (`npx tsx scripts/security-offline.ts` in section 4 is allowed: it uses no database and no network.) In the browser only the practice app, ports 3300 and 3301.
4. Do not open `.env` files, `.ssh`, or anything in `legacy/`.
5. All commands in Git Bash, one after the other, never two at the same time. "Segmentation fault", "paging file is too small", "out of memory" = the computer: ask Bathri to close other programs, then repeat. Never close programs yourself.
6. Write each result into the report right after the step, only what you really saw: `passed`, `failed`, `blocked` (why), `not run` (why). Never "passed" for something skipped. Only where section 3 says so: `not proven`, `not finished`.
7. **Only one tester at a time.** If the report file of section 6 is there already and you did not write it, stop and tell Bathri.

## 2. Start

```bash
cd /c/Users/Bathrinath/Downloads/Clevermate
ls docs/fixes | grep RUN13
export T="$TEMP/clevermate-gemini-0101-run13"; mkdir -p "$T" docs/fixes/GEMINI_PICTURES_RUN13
git branch --show-current
git rev-parse --short HEAD
git merge-base --is-ancestor a64f77a HEAD && git diff --quiet a64f77a -- scheduler web && echo "code is right"
git status --short scheduler web
python -c "import psutil; print(round(psutil.virtual_memory().available/2**30,1), 'GB memory free')"
netstat -ano | grep LISTEN | grep -E ":330[01] "
```

Must be: nothing from `ls` (when you repeat this section: only the picture folder you made yourself); `absolute-week`; a short commit number (any, it goes into the report); `code is right`; nothing from `git status`; at least 4 GB; nothing from `netstat`. Anything else: stop and tell Bathri. In a new terminal first type `export T="$TEMP/clevermate-gemini-0101-run13"` and the `cd` line of the section you are in.

## 3. The engine tests (about 20 to 40 minutes)

A command that runs longer than your tool allows: start it in a terminal of its own. First `export T="$TEMP/clevermate-gemini-0101-run13"`, then the `cd` line at the top of this section's block (section 4 has its own). Look into the log file; its last line is the exit code. Start the next command only when that line is there.

For sections 3 and 4: the time is the line `real` in the terminal. Write it down after each command, it is not in the log.

```bash
cd /c/Users/Bathrinath/Downloads/Clevermate/scheduler
time timeout 1800 python -m pytest -q -rfEs --tb=short -o truncation_limit_lines=60 -o truncation_limit_chars=0 -p no:cacheprovider --basetemp="$T/bt" tests/test_weekly_trial.py > "$T/trial.log" 2>&1; echo "trial, exit code: $?" | tee -a "$T/trial.log"; tail -40 "$T/trial.log"
time timeout 1800 python -m pytest -q -rfEs --tb=short -o truncation_limit_lines=60 -o truncation_limit_chars=0 -p no:cacheprovider --basetemp="$T/bt" tests/test_weekly_maker.py > "$T/maker.log" 2>&1; echo "maker, exit code: $?" | tee -a "$T/maker.log"; tail -40 "$T/maker.log"
time timeout 1800 python -m pytest -q -rfEs --tb=short -o truncation_limit_lines=60 -o truncation_limit_chars=0 -p no:cacheprovider --basetemp="$T/bt" tests/test_weekly_checks.py > "$T/checks.log" 2>&1; echo "checks, exit code: $?" | tee -a "$T/checks.log"; tail -40 "$T/checks.log"
time timeout 1800 python -m pytest -q -rfEs --tb=short -p no:cacheprovider --basetemp="$T/bt" tests/test_tournament_coach.py tests/test_weekly_consistency_and_formats.py > "$T/changes.log" 2>&1; echo "changes, exit code: $?" | tee -a "$T/changes.log"; tail -20 "$T/changes.log"
time timeout 1800 python -m pytest -q -rfEs --tb=short -p no:cacheprovider --basetemp="$T/bt" tests/test_weekly_search.py tests/test_fixed_values.py tests/test_rank_wiring.py tests/test_scratch_academy.py tests/test_fixplan_step2.py > "$T/neighbours.log" 2>&1; echo "neighbours, exit code: $?" | tee -a "$T/neighbours.log"; tail -6 "$T/neighbours.log"
time timeout 1800 python -m pytest -q -rfEs --tb=short -p no:cacheprovider --basetemp="$T/bt" tests/test_golden_snapshot.py > "$T/golden.log" 2>&1; echo "golden, exit code: $?" | tee -a "$T/golden.log"; tail -3 "$T/golden.log"
```

Must come out: exit code 0 and 0 failed everywhere.

| Group | Must say | What it is |
|---|---|---|
| trial | 78 passed | all new: the trial run |
| maker | 198 passed | 170 of run 12, the rest is new: the substitute |
| checks | 91 passed | 82 of run 12, the rest is new |
| changes | 47 passed | two are new (`test_a_change_of_a_fixed_week_class_that_is_gone_makes_no_class`) |
| neighbours | 168 passed, or 167 passed and 1 skipped | as in run 12. Skipped is then `test_the_order_of_the_records_changes_nothing` (computer too busy): write "not proven", never "passed" |
| golden | 4 passed | nothing of today's planning has changed |

When something fails:
- In **trial**, **maker** or **checks**: the same command once more with `trial2.log` (`maker2.log`, `checks2.log`) in all places; write down whether the same tests fail. All fail with one message, or `1 error` and no test ran: one failure, no second run. Exit code 124 = "not finished": last lines of the log, no second run. Then go on in any case.
- A failed line that contains `('the checks', …` is the most important thing in maker and checks: it means the checks refuse a month that is right. Copy its whole `E` lines.
- In **trial** the numbers of a report are compared: copy both sides, what came out and what was expected.
- golden fails and `grep -c "stopped by the clock" "$T/golden.log"` prints 1 or more: ask Bathri to close other programs, then once more with `golden2.log` in all places, both results into the report. Nobody answers: run it again anyway and write that down.
- Anything else that fails, also in section 4: no second run. Write it down and go on with the next command, then section 5.
- Lines with `warnings` are not a failure.

## 4. The web tests (about 5 to 10 minutes)

No file of the database has changed since run 12, so its 565 tests are not needed this time.

```bash
cd /c/Users/Bathrinath/Downloads/Clevermate/web
time npm run lint > "$T/lint.log" 2>&1; echo "types, exit code: $?" | tee -a "$T/lint.log"
time npx tsx --test server/lib/weeklyPlanRoutes.test.ts > "$T/routes.log" 2>&1; echo "routes, exit code: $?" | tee -a "$T/routes.log"; grep -E "^(#|ℹ) (tests|pass|fail|skipped)" "$T/routes.log"
time npx tsx scripts/security-offline.ts > "$T/security.log" 2>&1; echo "security, exit code: $?" | tee -a "$T/security.log"; tail -3 "$T/security.log"
time npx tsx --test server/lib/*.test.ts > "$T/unit.log" 2>&1; echo "unit, exit code: $?" | tee -a "$T/unit.log"; grep -E "^(#|ℹ) (tests|pass|fail|skipped)" "$T/unit.log"
time npm run build > "$T/build.log" 2>&1; echo "build, exit code: $?" | tee -a "$T/build.log"; tail -3 "$T/build.log"
```

Must come out: exit code 0 everywhere and `fail 0` wherever tests are counted. Numbers: routes 35 (25 in run 12), security `77 passed, 0 failed` as in run 12, unit 520 (510 in run 12). Another number with `fail 0` is no failure: write it down.

## 5. The browser: "Temporary changes" at five widths, "Weekly availability" at one (about 10 minutes, after all tests)

In run 12 the time "10:00 AM" was cut off at 390 wide in the box "Temporary changes". It is corrected for 356 to 400 wide.

In a terminal of its own; leave it open until the end:

```bash
export T="$TEMP/clevermate-gemini-0101-run13"
cd /c/Users/Bathrinath/Downloads/Clevermate/web && npx tsx scripts/stand-in.ts 2>&1 | tee "$T/standin.log"
```

Wait for `Clevermate running`, open `http://localhost:3300`, sign in as `zz_owner` (any password of 8 characters or more). If it says "No access": press Sign out, then sign in again. Status 429 = more than 120 requests in a minute: wait a minute, not a mistake.

Set the width with the device emulation of your browser tool (viewport size), not by dragging the window. Open the form **once at 1440**, then change only the width; the form stays open. Read `window.innerWidth` before you look. If it is not the width asked for in step 3 or 4 (3 more or less is fine), this width is `blocked`, never `passed`.

1. Students → `Edit` of the first student. Further down, at "Temporary changes", press `Add`, then `Full` **inside the new box**: every open day has a time.
2. In this new box set Sunday: first "from" 10:00 AM, then "to" 12:30 PM (in this order, because a new "from" changes "to"). Check that both are chosen. It is the longest text.
3. Look at the new box at **1440, 400, 390, 375 and 360** wide:
   - **(a) Nothing sticks out sideways.** Run in the console; it must print `0`:
     `[...document.querySelectorAll('[role=dialog] *')].filter(e => ['auto','scroll'].includes(getComputedStyle(e).overflowX) && e.scrollWidth > e.clientWidth).length`
   - **(b) Both times can be read completely:** "10:00 AM", not "10:00 AN"; "12:30 PM", not "12:30 P". Look at a picture, enlarged.
   - **(c) The cross (×) of each line is whole** and lies on nothing else. The cross, or the second time with the cross, may stand on a line below: that is right.
4. The same look at the box "Weekly availability" of this form at **390** (press `Full` above it, then set Sunday in the same order).

Leave the form with `Cancel`, never with a save button; if a question about closing without saving comes, confirm it. **End:** open `http://127.0.0.1:3301/__stop`.

## 6. The report

```bash
export T="$TEMP/clevermate-gemini-0101-run13"
tail -n +1 "$T"/*.log > /c/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_LOG_RUN13.txt
```

Write `docs/fixes/GEMINI_REPORT_2027-01-01_RUN13.md`:
1. The commit and the free memory.
2. A table of sections 3 and 4: command, exit code, passed, failed, skipped, time, last line of the log.
3. A table of section 5, **one row for each box and width** (six rows): the real `innerWidth`, the number of (a), (b) yes or no, (c) yes or no, name of the picture (names below). A width without a row of its own is `not run`.
4. Each failed test. Engine: its `FAILED` line and its lines that begin with "E". Web: the line with `✖`, `✗` or `not ok`, and the `AssertionError` block below it if there is one. The same message only once, the names below it.
5. "Anything strange", also small things.

Six pictures into `docs/fixes/GEMINI_PICTURES_RUN13/`: `T_1440.png`, `T_400.png`, `T_390.png`, `T_375.png`, `T_360.png` (T = Temporary changes) and `W_390.png` (W = Weekly availability). Each must show the Sunday line of that box.

At the end `git -C /c/Users/Bathrinath/Downloads/Clevermate status --short scheduler web` must print nothing. Remove only your own folder `$T`, but keep it when something failed. Tell Bathri in three lines what passed, what failed and where the report is.

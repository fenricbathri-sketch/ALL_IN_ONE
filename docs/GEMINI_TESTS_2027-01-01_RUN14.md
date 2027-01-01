# Test run 14 for Gemini, 2027-01-01: the old and the new month side by side (L3e)

About 60 to 90 minutes. The app can try its proposal for the fixed week as one month. New in this run: that trial month is put **beside the month that is saved**, for each student. Three parts are new: **(1)** the comparison in the scheduling engine, **(2)** the web server that passes it on without student codes, **(3)** the page "Try as a month". **The tests of all three have never been run,** only checked for syntax and types; the page was looked at once. So failures are possible; an exact report is what is needed.

## 1. Rules

1. Only test. Repair, change and commit nothing. New files: only the report, the log and the pictures (section 6). Your own scripts go into `$T`, never into the repository.
2. Never run `git commit`, `push`, `checkout`, `switch`, `reset`, `restore`, `stash`, `clean` or `pull`. **Never use `--record` or `--update`.**
3. Never touch a real database or the live site: no `npm run dev`, `db:migrate`, `test:security`, `repair:engine-sync`, `check:integrity`. (`npx tsx scripts/security-offline.ts` in section 4 is allowed: it uses no database and no network.) In the browser only the practice app, ports 3300 and 3301.
4. Do not open `.env` files, `.ssh`, or anything in `legacy/`.
5. All commands in Git Bash, one after the other, never two at the same time. "Segmentation fault", "paging file is too small", "out of memory" = the computer: ask Bathri to close other programs, then repeat. Never close programs yourself.
6. Write each result into the report right after the step, only what you really saw: `passed`, `failed`, `blocked` (why), `not run` (why). Never "passed" for something skipped. `not finished` only where section 3 says so. `not proven` also when you could not really see it, for example a text that was gone before you could read it.
7. **Only one tester at a time.** If the report file of section 6 is there already and you did not write it, stop and tell Bathri.

## 2. Start

```bash
cd /c/Users/Bathrinath/Downloads/Clevermate
ls docs/fixes | grep RUN14
export T="$TEMP/clevermate-gemini-0101-run14"; mkdir -p "$T" docs/fixes/GEMINI_PICTURES_RUN14
git branch --show-current
git rev-parse --short HEAD
git merge-base --is-ancestor 9c6196c HEAD && git diff --quiet 9c6196c -- scheduler web && echo "code is right"
git status --short scheduler web
python -c "import psutil; print(round(psutil.virtual_memory().available/2**30,1), 'GB memory free')"
netstat -ano | grep LISTEN | grep -E ":330[01] "
```

Must be: nothing from `ls` (when you repeat this section: only the picture folder you made yourself); `absolute-week`; a short commit number (any, it goes into the report); `code is right`; nothing from `git status`; at least 4 GB; nothing from `netstat`. Anything else: stop and tell Bathri. In a new terminal first type `export T="$TEMP/clevermate-gemini-0101-run14"` and the `cd` line of the section you are in.

## 3. The engine tests (about 25 to 45 minutes)

A command that runs longer than your tool allows: start it in a terminal of its own. First the `export T=…` line, then the `cd` line at the top of this section's block. Look into the log file; its last line is the exit code. Start the next command only when that line is there.

For sections 3 and 4: the time is the line `real` in the terminal. Write it down after each command, it is not in the log.

```bash
cd /c/Users/Bathrinath/Downloads/Clevermate/scheduler
time timeout 1800 python -m pytest -q -rfEs --tb=short -o truncation_limit_lines=60 -o truncation_limit_chars=0 -p no:cacheprovider --basetemp="$T/bt" tests/test_weekly_compare.py > "$T/compare.log" 2>&1; echo "compare, exit code: $?" | tee -a "$T/compare.log"; tail -40 "$T/compare.log"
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
| compare | 25 passed | all new: the two months side by side |
| trial | 79 passed | 78 of run 13; one is new, two were changed |
| maker | 198 passed | as in run 13 |
| checks | 91 passed | as in run 13 |
| changes | 47 passed | as in run 13 |
| neighbours | 168 passed, or 167 passed and 1 skipped | as in run 13. Skipped is then `test_the_order_of_the_records_changes_nothing` (computer too busy): write "not proven", never "passed" |
| golden | 4 passed | nothing of today's planning has changed |

When something fails:
- In **compare** or **trial**: the same command once more with `compare2.log` (`trial2.log`) in all places; write down whether the same tests fail. All fail with one message, or `1 error` and no test ran: one failure, no second run. These two compare numbers: copy both sides, what came out and what was expected.
- Exit code 124 = "not finished": last lines of the log, no second run. Then go on in any case.
- golden fails and `grep -c "stopped by the clock" "$T/golden.log"` prints 1 or more: ask Bathri to close other programs, then once more with `golden2.log` in all places, both results into the report. Nobody answers: run it again anyway and write that down.
- Anything else that fails, also in section 4: no second run. Write it down and go on with the next command, then section 5.
- More tests than in the table and 0 failed: `passed`, write the number down. Fewer, or a skipped one that is not named in the table: `not proven`.
- Lines with `warnings` are not a failure.

## 4. The web tests (about 5 to 10 minutes)

No file of the database has changed since run 12, so its 565 tests are not needed.

```bash
cd /c/Users/Bathrinath/Downloads/Clevermate/web
time npm run lint > "$T/lint.log" 2>&1; echo "types, exit code: $?" | tee -a "$T/lint.log"
time npx tsx --test server/lib/weeklyPlanTrial.test.ts > "$T/page.log" 2>&1; echo "page, exit code: $?" | tee -a "$T/page.log"; grep -E "^(#|ℹ) (tests|pass|fail|skipped)" "$T/page.log"
time npx tsx --test server/lib/weeklyPlanRoutes.test.ts > "$T/routes.log" 2>&1; echo "routes, exit code: $?" | tee -a "$T/routes.log"; grep -E "^(#|ℹ) (tests|pass|fail|skipped)" "$T/routes.log"
time npx tsx scripts/security-offline.ts > "$T/security.log" 2>&1; echo "security, exit code: $?" | tee -a "$T/security.log"; tail -3 "$T/security.log"
time npx tsx --test server/lib/*.test.ts > "$T/unit.log" 2>&1; echo "unit, exit code: $?" | tee -a "$T/unit.log"; grep -E "^(#|ℹ) (tests|pass|fail|skipped)" "$T/unit.log"
time npm run check:contrast > "$T/contrast.log" 2>&1; echo "contrast, exit code: $?" | tee -a "$T/contrast.log"; tail -1 "$T/contrast.log"
time npm run build > "$T/build.log" 2>&1; echo "build, exit code: $?" | tee -a "$T/build.log"; tail -3 "$T/build.log"
```

Must come out: exit code 0 everywhere and `fail 0` wherever tests are counted. Numbers: page 19 (all new), routes 39 (35 in run 13), security `77 passed, 0 failed` as in run 13, unit 543 (520 in run 13). More tests with `fail 0`: `passed`, write the number down. Fewer, or `skipped` above 0: `not proven`.

## 5. The page in the practice app (about 20 minutes, after all tests)

All people in it are made up. In a terminal of its own; leave it open until the end:

```bash
export T="$TEMP/clevermate-gemini-0101-run14"
cd /c/Users/Bathrinath/Downloads/Clevermate/web && npx tsx scripts/stand-in.ts 2>&1 | tee "$T/standin.log"
```

Wait for `Clevermate running`, open `http://localhost:3300`, sign in as `zz_owner` (any password of 8 characters or more). If it says "No access": press Sign out, then sign in again. Then open `http://localhost:3300/schedule/attention?section=weekly`. The first search takes some seconds; then a week with coloured boxes is there. Status 429 = more than 120 requests in a minute: wait a minute, not a mistake.

**Switches** are addresses you open in a second tab; each answers with one line like `{"done":"/__trial",…}`. `…/` below = `http://127.0.0.1:3301/`. A switch stays until you open another one of the same name. `__trial` and `__engine?is=ok`, `fail`, `slow` count for runs you start afterwards; `__engine?is=sleep`, `restart` and `__settings` act at once. **Go back to the tab of the app after every switch:** in a tab nobody looks at, the app does not look for changes.

"Press **Try**" below = the blue button `Try as a month` beside the month. A run takes 6 to 8 seconds and ends by itself; no result after 60 seconds: `failed`, picture, next step. A step that needs a report which never came: `blocked`. After a step that failed open `…/__trial?is=ok` and `…/__engine?is=ok` before you go on.

Width 1440 first. Do the steps in this order, each once:

| # | Do | Must be |
|---|---|---|
| A1 | Press `Try as a month` in the switch beside `Fixed week` | The address has `w_view=month`; "Nothing tried yet"; the month chosen is **next** month; two months can be chosen: next and this one |
| A2 | Press **Try** | First "Starting the trial run …", then "Writing the fixed week on the dates of …", then a report with the name of the month. Both the month and the button cannot be used while it runs |
| A3 | Read the report from top to bottom | In this order: four numbers (students lose a class, still short, another time, coach or number, unchanged); the table "Saved month / Trial month / Difference" with four rows (Classes, Classes of all students, Students complete, Students short); "Rules, asked about both months"; "What the trial month could not do"; "Loses a class"; "Still short"; "Something else changes"; a button "Show … unchanged"; "Not compared"; a last line that says when the saved month was built. The number after each of the three group names is the number of students below it, and the same number stands at the top. A group with nobody says so in words |
| A4 | The first student of "Loses a class" whose "before" is not above the quota (none: `not proven`) | Name, "Loses … classes", "… before, … now, monthly quota …": before minus now is the loss. Below "Saved month" the time that is gone |
| A5 | Press "Show … unchanged", then the same button, now "Hide … unchanged" | A list with as many names as the number says; then it is closed again |
| A6 | Press the name of a student, then the browser's Back | The fixed week with this student below the boxes; after Back the **same report is there**, and neither "Starting …" nor "Writing …" appears |
| B1 | `http://127.0.0.1:3301/__trial?is=same`, **Try** | A green line that begins with "No difference: every student has the same dates, times and coaches in both months". "Loses a class: 0" and "Something else changes: 0". Students under "Still short" are right: they are short in both months |
| B2 | `…/__trial?is=refused`, **Try** | Red: "The checks found 2 faults in the trial month, so it is not shown …" and "Run again"; no table |
| B3 | `…/__trial?is=unbuilt`, **Try** | "… was never built the old way, so there is nothing to compare it with"; four numbers; no "Saved month" column |
| B4 | `…/__trial?is=ok`, choose **this** month, **Try** | The report of this month, with "This month is made as if none of its classes had been held yet …" |
| C1 | `…/__engine?is=fail`, choose next month, **Try** | Red: "The engine could not finish the trial run …" with "Run again". **The report of B4 is still below it** |
| C2 | `…/__engine?is=slow`, **Try**, wait for "The engine finishes another task first …", then `…/__engine?is=restart` (it also makes the engine normal again) | "The engine was restarted and no longer knows this trial run …"; the report of B4 is still there |
| C3 | `…/__engine?is=sleep`, **Try**; after you have seen the text, but within 45 seconds: `…/__engine?is=ok` | "The scheduling engine is waking up. The trial run goes on by itself."; within about 15 seconds after the second switch a report of next month, without pressing anything |
| C4 | `…/__engine?is=slow`, choose **this** month, **Try**; when you have read "The engine finishes another task first …", press `Fixed week`, wait 10 seconds, press `Try as a month` in the switch. After the report: `…/__engine?is=ok` | After coming back "Writing the fixed week on the dates of …", with the report of **next** month (C3) still below. About 30 seconds after **Try** the report of **this** month is there, without pressing anything |
| D1 | `…/__settings?monthly_quota=10`, back to the tab of the app, move the mouse over the page once, press nothing, wait up to 40 seconds | Above the switch a yellow line may say that a new proposal is being searched; that is not the one meant here. **Below the blue button**, yellow: "Students, coaches, settings or the schedule have changed since this result." or already "There is a newer proposal …", with "Run again". The report stays. It does **not** run again by itself. Within a minute it is "There is a newer proposal …" |
| D2 | Wait until the yellow line says "There is a newer proposal …", then press its "Run again" | A new report; the yellow line is gone, and it does not come back within 15 seconds |
| D3 | Press **Refresh** at the top of the page (not "Run again"), wait 5 seconds | The report stays; below the blue button there is no yellow line, because nothing has changed |
| E1 | Sign out, sign in as `zz_coach`, open `http://localhost:3300/schedule/attention?section=weekly&w_view=month` | "Page not found". The coach sees no week, no "Try as a month" and no name of a student |

**Widths.** Sign in as `zz_owner` again, `…/__settings?monthly_quota=12`, `…/__trial?is=ok`, `…/__engine?is=ok`, open `http://localhost:3300/schedule/attention?section=weekly&w_view=month`, wait half a minute until no yellow line says that a new proposal is being searched, press **Try**. Set the width with the device emulation of your browser tool, not by dragging the window; read `window.innerWidth` before you look. With the report open look at **1440 light, 768 light, 390 light, 390 dark and 1440 dark** (dark: the palette button at the top right, at every width; there Classic, then Dark):
- **(a)** Run in the console; it must print `0 0`:
  `(() => { const t = document.querySelector('.wk-trial'), r = t.getBoundingClientRect(); return document.documentElement.scrollWidth - document.documentElement.clientWidth + ' ' + [...t.querySelectorAll('*')].filter(e => e.getBoundingClientRect().right > r.right + 1 && !e.closest('.wk-scroll')).length })()`
- **(b)** Everything can be read, nothing lies on something else. At 1440 each student has three columns (Student, Saved month, Trial month); at 768 and 390 the two months stand below the name, each with its own name in front.

**End:** open `http://127.0.0.1:3301/__stop`.

## 6. The report

```bash
export T="$TEMP/clevermate-gemini-0101-run14"
tail -n +1 "$T"/*.log > /c/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_LOG_RUN14.txt
```

Write `docs/fixes/GEMINI_REPORT_2027-01-01_RUN14.md`:
1. The commit and the free memory.
2. A table of sections 3 and 4: command, exit code, passed, failed, skipped, time, and the line with the result (for types, contrast and build: `-` for the counts, and the line before the exit code).
3. A table of section 5: one row for each number A1 to E1, with one of the words of rule 6 and **the text you really saw**. Then five rows for the widths: the real `innerWidth`, the two numbers of (a), (b) yes or no, name of the picture. A row that is missing is `not run`.
4. Each failed test. Engine: its `FAILED` line and its lines that begin with "E". Web: the line with `✖`, `✗` or `not ok`, and the `AssertionError` block below it if there is one. The same message only once, the names below it.
5. "Anything strange", also small things: a text that is hard to understand, a number that does not fit another one, something that jumps.

Pictures into `docs/fixes/GEMINI_PICTURES_RUN14/`: `1440_light.png`, `768_light.png`, `390_light.png`, `390_dark.png`, `1440_dark.png` (each from the top of the report), and one of every step that failed (`A3_failed.png` …).

At the end `git -C /c/Users/Bathrinath/Downloads/Clevermate status --short scheduler web` must print nothing. Remove only your own folder `$T`, but keep it when something failed. Tell Bathri in three lines what passed, what failed and where the report is.

# Test run 12 for Gemini, 2027-01-01: two corrections of run 11, and the four checks of the month (L3c)

About 40 to 60 minutes. Two things are new: two small corrections in `web/` (your run 11), and in the scheduling engine a new part, "the four checks": before a month may ever be saved, it is looked at once more; what can never take place is left out, and when the program itself is wrong no month comes out. **The checks have never been run**, only read and checked for syntax and types. So failures are possible; an exact report is what is needed.

## 1. Rules

1. Only test. Repair, change and commit nothing. New files: only the report, the log and the pictures (section 6). Your own scripts go into `$T`, never into the repository.
2. Never run `git commit`, `push`, `checkout`, `switch`, `reset`, `restore`, `stash`, `clean` or `pull`. **Never use `--record` or `--update`.**
3. Never touch a real database or the live site: no `npm run dev`, `db:migrate`, `test:security`, `repair:engine-sync`, `check:integrity`. In the browser only the practice app, ports 3300 and 3301.
4. Do not open `.env` files, `.ssh`, or anything in `legacy/`.
5. All commands in Git Bash, one after the other, never two at the same time. "Segmentation fault", "paging file is too small", "out of memory" = the computer: ask Bathri to close other programs, then repeat. Never close programs yourself.
6. Write each result into the report right after the step, only what you really saw: `passed`, `failed`, `blocked` (why), `not run` (why). Never "passed" for something skipped.
7. **Only one tester at a time.** If the report file of section 6 is there already and you did not write it, stop and tell Bathri.

## 2. Start

```bash
cd /c/Users/Bathrinath/Downloads/Clevermate
ls docs/fixes | grep RUN12
export T="$TEMP/clevermate-gemini-0101-run12"; mkdir -p "$T" docs/fixes/GEMINI_PICTURES_RUN12
git branch --show-current
git merge-base --is-ancestor CODECOMMIT HEAD && git diff --quiet CODECOMMIT -- scheduler web && echo "code is right"
git status --short scheduler web
python -c "import psutil; print(round(psutil.virtual_memory().available/2**30,1), 'GB memory free')"
netstat -ano | grep LISTEN | grep -E ":330[01] "
```

Must be: nothing from `ls`; `absolute-week`; `code is right`; nothing from `git status`; at least 4 GB; nothing from `netstat`. Anything else: stop and tell Bathri. In a new terminal repeat the lines with `cd` and `export T`.

## 3. The web tests (about 7 minutes)

```bash
cd /c/Users/Bathrinath/Downloads/Clevermate/web
npm run lint > "$T/lint.log" 2>&1; echo "types, exit code: $?"
npx tsx --test scripts/db/noSilentOverwrite.test.ts > "$T/two_people.log" 2>&1; echo "two people, exit code: $?"; grep -E "^(#|ℹ) (tests|pass|fail|skipped)" "$T/two_people.log"
npx tsx --test --test-concurrency=2 --test-shard=2/3 scripts/db/*.test.ts > "$T/db2.log" 2>&1; echo "part 2, exit code: $?"; grep -E "^(#|ℹ) (tests|pass|fail|skipped)" "$T/db2.log"
npm run build > "$T/build.log" 2>&1; echo "build, exit code: $?"; tail -3 "$T/build.log"
```

Must come out: exit code 0 and `fail 0` everywhere; "two people" has 7 tests (6 of 7 in run 11), part 2 has 189.

## 4. The engine tests (about 20 to 40 minutes)

A command that runs longer than your tool allows: start it in a terminal of its own and look into its log file.

```bash
cd /c/Users/Bathrinath/Downloads/Clevermate/scheduler
time timeout 1800 python -m pytest -q -rfEs --tb=short -o truncation_limit_lines=60 -o truncation_limit_chars=0 -p no:cacheprovider --basetemp="$T/bt" tests/test_weekly_checks.py > "$T/checks.log" 2>&1; echo "checks, exit code: $?"; tail -40 "$T/checks.log"
time timeout 1800 python -m pytest -q -rfEs --tb=short -o truncation_limit_lines=60 -o truncation_limit_chars=0 -p no:cacheprovider --basetemp="$T/bt" tests/test_weekly_maker.py > "$T/maker.log" 2>&1; echo "maker, exit code: $?"; tail -40 "$T/maker.log"
time python -m pytest -q -rfEs --tb=short -p no:cacheprovider --basetemp="$T/bt" tests/test_weekly_search.py tests/test_fixed_values.py tests/test_rank_wiring.py tests/test_scratch_academy.py tests/test_fixplan_step2.py > "$T/neighbours.log" 2>&1; echo "neighbours, exit code: $?"; tail -6 "$T/neighbours.log"
time python -m pytest -q -rfEs --tb=short -p no:cacheprovider --basetemp="$T/bt" tests/test_golden_snapshot.py > "$T/golden.log" 2>&1; echo "golden, exit code: $?"; tail -3 "$T/golden.log"
```

Must come out: exit code 0 and 0 failed everywhere. **checks: `CHECKSCOUNT passed`. maker: `MAKERCOUNT passed`** (the same tests as in run 11; new is that each of their months also goes through the four checks, so this run may take longer than the 2 minutes of run 11). neighbours: 168. golden: `4 passed`.

- Something fails in **checks** or **maker**: the same command once more with `checks2.log` or `maker2.log` in both places; write down whether the same tests fail. All fail with one message, or `1 error` and no test ran: one failure, no second run. Exit code 124 = "not finished": last lines of the log, no second run. Then go on in any case.
- A failure in **maker** that begins with `('the checks', …` is the most important thing of this run: it means the new checks refuse a month that is right. Copy its whole `E` lines, they are the answer.
- `test_the_order_of_the_records_changes_nothing` may be skipped (computer too busy): "not proven", never "passed".
- golden fails and `grep -c "stopped by the clock" "$T/golden.log"` prints 1 or more: once more with nothing else open, `golden2.log` in both places, both results into the report.
- Lines with `warnings` are not a failure.

## 5. The browser (about 10 minutes, after all tests)

In a terminal of its own; leave it open until the end:

```bash
cd /c/Users/Bathrinath/Downloads/Clevermate/web && npx tsx scripts/stand-in.ts 2>&1 | tee "$T/standin.log"
```

Wait for `Clevermate running`, open `http://localhost:3300`, sign in as `zz_owner` (any password of 8 characters or more). If it says "No access": press Sign out, then sign in again. Status 429 = more than 120 requests in a minute: wait a minute, not a mistake. So open a form once and change only the width of the window, do not load the page again for each width.

**What to look at in every step:** the box with Monday to Sunday and a time "from" and "to" on each line. Press the button "Evening …" above it, so every day has a time. At each width: (a) no scrollbar from left to right in the form; (b) both times can be read completely, "5:00 PM", not "5:00 P"; (c) the cross (×) is whole and lies on no other button. The width that counts is `window.innerWidth`, write that one down.

| Nr | Do this | Widths |
|---|---|---|
| 1 | Students → `Edit` of any student → "Weekly availability" | 1440, 768, 556, 434, 412, 390, 360, 320 |
| 2 | The same form: at "Preferred times", add one temporary change and look at its days | 434, 390, 360 |
| 3 | Students → "Change preference time" of any student (a button in the row, or in its details) | 434, 390, 360 |
| 4 | Coaches → Overview → "Scheduling rules" → `Edit` of any coach → "General availability" and "Preferred timing" | 1440, 434, 390, 360 |
| 5 | Schedule → Action Center → "Compensation" → `New request` → "When can the student come?" (the schedule may say "waking up" for a moment) | 1440, 434, 390, 360 |
| 6 | In step 1 at 390: set Monday to 6:00 PM – 8:00 PM, add a second time with "Window", remove the first one with the cross, press "Save changes", open `Edit` again | 390: what you saved is there |

At 320 the cross may stand on a line of its own below the times: that is right.

**End:** open `http://127.0.0.1:3301/__stop`.

## 6. The report

```bash
tail -n +1 "$T"/*.log > /c/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_LOG_RUN12.txt
```

Write `docs/fixes/GEMINI_REPORT_2027-01-01_RUN12.md`: the commit and the free memory; a table of sections 3 and 4 (command, passed, failed, skipped, time, last line of the log); a table of section 5 (number, result, what you saw at which width, picture); for each failed test its `FAILED` line and its lines that begin with "E" (the same message once, the names below it); "Anything strange", also small things. Pictures into `docs/fixes/GEMINI_PICTURES_RUN12/`.

At the end `git -C /c/Users/Bathrinath/Downloads/Clevermate status --short scheduler web` must print nothing. Remove only your own folder `$T`, but keep it when something failed. Tell Bathri in three lines what passed, what failed and where the report is.

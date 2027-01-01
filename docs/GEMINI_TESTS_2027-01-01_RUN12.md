# Test run 12 for Gemini, 2027-01-01: two corrections of run 11, and the four checks of the month (L3c)

About 60 to 90 minutes. Two things are new. **(1) Corrections in `web/`, both from your run 11:** the one failed database test, and the form "Edit student", which was wider than a phone (sections 3 and 5). **(2) In the scheduling engine a new part (section 4),** "the four checks": before a month may ever be saved, it is looked at once more; what can never take place is left out, and when the program itself is wrong no month comes out. **The checks have never been run**, only read and checked for syntax and types. So failures are possible; an exact report is what is needed.

## 1. Rules

1. Only test. Repair, change and commit nothing. New files: only the report, the log and the pictures (section 6). Your own scripts go into `$T`, never into the repository.
2. Never run `git commit`, `push`, `checkout`, `switch`, `reset`, `restore`, `stash`, `clean` or `pull`. **Never use `--record` or `--update`.**
3. Never touch a real database or the live site: no `npm run dev`, `db:migrate`, `test:security`, `repair:engine-sync`, `check:integrity`. (`npx tsx scripts/security-offline.ts` in section 3 is allowed: it uses no database and no network.) In the browser only the practice app, ports 3300 and 3301.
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
git merge-base --is-ancestor 332e7ab HEAD && git diff --quiet 332e7ab -- scheduler web && echo "code is right"
git status --short scheduler web
python -c "import psutil; print(round(psutil.virtual_memory().available/2**30,1), 'GB memory free')"
netstat -ano | grep LISTEN | grep -E ":330[01] "
```

Must be: nothing from `ls`; `absolute-week`; `code is right`; nothing from `git status`; at least 4 GB; nothing from `netstat`. Anything else: stop and tell Bathri. In a new terminal repeat the lines with `cd` and `export T`.

## 3. The web tests (about 10 to 20 minutes)

This is the whole list that must be clean before the corrections of `web/` may go to the live site, so leave nothing out.

```bash
cd /c/Users/Bathrinath/Downloads/Clevermate/web
time npm run lint > "$T/lint.log" 2>&1; echo "types, exit code: $?" | tee -a "$T/lint.log"
time npx tsx --test scripts/db/noSilentOverwrite.test.ts > "$T/two_people.log" 2>&1; echo "two people, exit code: $?" | tee -a "$T/two_people.log"; grep -E "^(#|ℹ) (tests|pass|fail|skipped)" "$T/two_people.log"
time npx tsx scripts/security-offline.ts > "$T/security.log" 2>&1; echo "security, exit code: $?" | tee -a "$T/security.log"; tail -3 "$T/security.log"
time npx tsx --test server/lib/*.test.ts > "$T/unit.log" 2>&1; echo "unit, exit code: $?" | tee -a "$T/unit.log"; grep -E "^(#|ℹ) (tests|pass|fail|skipped)" "$T/unit.log"
time npm run check:contrast > "$T/contrast.log" 2>&1; echo "contrast, exit code: $?" | tee -a "$T/contrast.log"
time npx tsx --test --test-concurrency=2 --test-shard=1/3 scripts/db/*.test.ts > "$T/db1.log" 2>&1; echo "part 1, exit code: $?" | tee -a "$T/db1.log"; grep -E "^(#|ℹ) (tests|pass|fail|skipped)" "$T/db1.log"
time npx tsx --test --test-concurrency=2 --test-shard=2/3 scripts/db/*.test.ts > "$T/db2.log" 2>&1; echo "part 2, exit code: $?" | tee -a "$T/db2.log"; grep -E "^(#|ℹ) (tests|pass|fail|skipped)" "$T/db2.log"
time npx tsx --test --test-concurrency=2 --test-shard=3/3 scripts/db/*.test.ts > "$T/db3.log" 2>&1; echo "part 3, exit code: $?" | tee -a "$T/db3.log"; grep -E "^(#|ℹ) (tests|pass|fail|skipped)" "$T/db3.log"
time npm run build > "$T/build.log" 2>&1; echo "build, exit code: $?" | tee -a "$T/build.log"; tail -3 "$T/build.log"
```

Must come out: exit code 0 everywhere and `fail 0` wherever tests are counted. The numbers of the last runs: two people 7 (6 of 7 passed in run 11), security 77, unit 510, part 1 194, part 2 189, part 3 182. Another number with `fail 0` is no failure: write it down. The time is the line `real` in the terminal: write it down, it is not in the log.

## 4. The engine tests (about 20 to 40 minutes)

A command that runs longer than your tool allows: start it in a terminal of its own (first the two lines with `cd` and `export T`) and look into its log file; its last line is the exit code.

```bash
cd /c/Users/Bathrinath/Downloads/Clevermate/scheduler
time timeout 1800 python -m pytest -q -rfEs --tb=short -o truncation_limit_lines=60 -o truncation_limit_chars=0 -p no:cacheprovider --basetemp="$T/bt" tests/test_weekly_checks.py > "$T/checks.log" 2>&1; echo "checks, exit code: $?" | tee -a "$T/checks.log"; tail -40 "$T/checks.log"
time timeout 1800 python -m pytest -q -rfEs --tb=short -o truncation_limit_lines=60 -o truncation_limit_chars=0 -p no:cacheprovider --basetemp="$T/bt" tests/test_weekly_maker.py > "$T/maker.log" 2>&1; echo "maker, exit code: $?" | tee -a "$T/maker.log"; tail -40 "$T/maker.log"
time python -m pytest -q -rfEs --tb=short -p no:cacheprovider --basetemp="$T/bt" tests/test_weekly_search.py tests/test_fixed_values.py tests/test_rank_wiring.py tests/test_scratch_academy.py tests/test_fixplan_step2.py > "$T/neighbours.log" 2>&1; echo "neighbours, exit code: $?" | tee -a "$T/neighbours.log"; tail -6 "$T/neighbours.log"
time python -m pytest -q -rfEs --tb=short -p no:cacheprovider --basetemp="$T/bt" tests/test_golden_snapshot.py > "$T/golden.log" 2>&1; echo "golden, exit code: $?" | tee -a "$T/golden.log"; tail -3 "$T/golden.log"
```

Must come out: exit code 0 and 0 failed everywhere.
- **checks: `82 passed`.**
- **maker: `170 passed`.** These are the tests of run 11; new is that each of their months also goes through the four checks, so it may take longer than the 2 minutes of run 11.
- neighbours: `168 passed`, or `167 passed, 1 skipped`. Skipped is then `test_the_order_of_the_records_changes_nothing` (computer too busy): write "not proven", never "passed".
- golden: `4 passed`.

When something fails:
- In **checks** or **maker**: the same command once more with `checks2.log` or `maker2.log` in all places; write down whether the same tests fail. All fail with one message, or `1 error` and no test ran: one failure, no second run. Exit code 124 = "not finished": last lines of the log, no second run. Then go on in any case.
- A failed line that contains `('the checks', …` is the most important thing of this run, in maker or in checks: it means the new checks refuse a month that is right. Copy its whole `E` lines, they are the answer.
- golden fails and `grep -c "stopped by the clock" "$T/golden.log"` prints 1 or more: once more with nothing else open, `golden2.log` in all places, both results into the report.
- Lines with `warnings` are not a failure.

## 5. The browser (about 15 minutes, after all tests)

In a terminal of its own; leave it open until the end:

```bash
export T="$TEMP/clevermate-gemini-0101-run12"
cd /c/Users/Bathrinath/Downloads/Clevermate/web && npx tsx scripts/stand-in.ts 2>&1 | tee "$T/standin.log"
```

Wait for `Clevermate running`, open `http://localhost:3300`, sign in as `zz_owner` (any password of 8 characters or more). If it says "No access": press Sign out, then sign in again. Status 429 = more than 120 requests in a minute: wait a minute, not a mistake.

**The width.** A normal Chrome window cannot be made narrower than about 434. Set the width with the device emulation of your browser tool (viewport size), not by dragging. Open each form **once at 1440**, where the buttons have their names, then change only the width; the form stays open. Read `window.innerWidth` before you look. If it is not the number in the table (3 more or less is fine), this width is `blocked`, never `passed`.

**What to look at, at every width.** In each step there is a box with one line for each day and a time "from" and "to". First press `Full` above that box, so every open day has a time. Then set Sunday to 10:00 AM – 12:30 PM, the longest text.
- **(a) Nothing sticks out sideways.** Do not judge this by eye: an emulated phone hides the scrollbar. Run in the console; it must print `0`:
  `[...document.querySelectorAll('[role=dialog] *')].filter(e => ['auto','scroll'].includes(getComputedStyle(e).overflowX) && e.scrollWidth > e.clientWidth).length`
- **(b) Both times can be read completely:** "12:30 PM", not "12:30 P". Look at a picture.
- **(c) The cross (×) of each line is whole** and lies on nothing else. On narrow phones the cross, or the second time with the cross, may stand on a line below: that is right.

| Step | Do this | Widths |
|---|---|---|
| 1 | Students → `Edit` of the first student → "Weekly availability" | 1440, 768, 556, 434, 412, 390, 360, 320 |
| 2 | The same form, further down: at "Temporary changes" press `Add`, then `Full` **inside the new box**. Look also at the two dates From and To: whole ("dd-mm-yyyy"), nothing cut off | 1440, 768, 434, 412, 390, 360, 320 |
| 3 | Students → `Change preference time` of any student | 1440, 434, 390, 360 |
| 4 | Coaches → `Overview` → "Scheduling rules" → `Edit` of any coach → the boxes "General availability", "Preferred timing" and, if it is there, "Morning availability" | 1440, 434, 390, 360 |
| 5 | Schedule → `Action Center` → the tab `Compensation` (not "Holiday compensation") → `New request` → "When can the student come?". The page behind says "Scheduler is waking up …" and later an error: normal here, do not wait for it. No student has to be chosen. Sunday shows a sentence instead of times until `Sunday override` below the box is on: switch it on | 1440, 434, 390, 360 |
| 6 | Saving, at 390: `Edit` of the first student, press `Full`. Monday: first "from" 6:00 PM, then "to" 8:00 PM. Press `Window` on Monday: a second line 8:00 PM – 9:00 PM comes. Remove the **first** line with its cross. `Save changes`. Open `Edit` of the same student again | 390: Monday shows only 8:00 PM – 9:00 PM |

Leave steps 1 to 5 with `Cancel` (step 5: `Close`), never with a save button. If a question about closing without saving comes, confirm it.

**End:** open `http://127.0.0.1:3301/__stop`.

## 6. The report

```bash
export T="$TEMP/clevermate-gemini-0101-run12"
tail -n +1 "$T"/*.log > /c/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_LOG_RUN12.txt
```

Write `docs/fixes/GEMINI_REPORT_2027-01-01_RUN12.md`:
1. The commit and the free memory.
2. A table of sections 3 and 4: command, exit code, passed, failed, skipped, time, last line of the log.
3. A table of section 5, **one row for each step, box and width**: the real `innerWidth`, the number of (a), (b) yes or no, (c) yes or no, name of the picture (`S1_390.png`). A width without a row of its own is `not run`. A step is passed only when all its rows are.
4. Each failed test. Engine: its `FAILED` line and its lines that begin with "E". Web: the line with `✖` or `not ok` and the `AssertionError` block below it. The same message only once, the names below it.
5. "Anything strange", also small things.

Pictures into `docs/fixes/GEMINI_PICTURES_RUN12/`; one for each width of steps 1 and 2 and one at 390 for the others is enough.

At the end `git -C /c/Users/Bathrinath/Downloads/Clevermate status --short scheduler web` must print nothing. Remove only your own folder `$T`, but keep it when something failed. Tell Bathri in three lines what passed, what failed and where the report is.

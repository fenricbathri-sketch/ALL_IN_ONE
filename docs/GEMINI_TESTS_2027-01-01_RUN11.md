# Test run 11 for Gemini, 2027-01-01: the last corrections of run 10, and the Sundays of the fixed week (L3b)

About 30 to 50 minutes. Two things are new: three small corrections in `web/` (your run 10), and in the scheduling engine "the maker" now gives every Sunday tournament a coach, needs two players for it, and gives a student who would be alone a seat in another class. **None of it has ever been run**, only read and checked for syntax and types. So failures are possible; an exact report is what is needed.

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
ls docs/fixes | grep RUN11
export T="$TEMP/clevermate-gemini-0101-run11"; mkdir -p "$T" docs/fixes/GEMINI_PICTURES_RUN11
git branch --show-current
git merge-base --is-ancestor 420ad25 HEAD && git diff --quiet 420ad25 -- scheduler web && echo "code is right"
git status --short scheduler web
python -c "import psutil; print(round(psutil.virtual_memory().available/2**30,1), 'GB memory free')"
netstat -ano | grep LISTEN | grep -E ":330[01] "
```

Must be: nothing from `ls`; `absolute-week`; `code is right`; nothing from `git status`; at least 4 GB; nothing from `netstat`. Anything else: stop and tell Bathri. In a new terminal repeat the lines with `cd` and `export T`.

## 3. The web tests (about 3 minutes)

```bash
cd /c/Users/Bathrinath/Downloads/Clevermate/web
npm run lint > "$T/lint.log" 2>&1; echo "types, exit code: $?"
npx tsx --test scripts/db/noSilentOverwrite.test.ts > "$T/two_people.log" 2>&1; echo "two people, exit code: $?"; grep -E "^(#|ℹ) (tests|pass|fail|skipped)" "$T/two_people.log"
npx tsx --test --test-concurrency=2 --test-shard=2/3 scripts/db/*.test.ts > "$T/db2.log" 2>&1; echo "part 2, exit code: $?"; grep -E "^(#|ℹ) (tests|pass|fail|skipped)" "$T/db2.log"
npm run build > "$T/build.log" 2>&1; echo "build, exit code: $?"; tail -3 "$T/build.log"
```

Must come out: exit code 0 and `fail 0` everywhere; "two people" has 7 tests, part 2 has 189.

## 4. The engine tests (about 15 to 30 minutes)

A command that runs longer than your tool allows: start it in a terminal of its own and look into its log file.

```bash
cd /c/Users/Bathrinath/Downloads/Clevermate/scheduler
time timeout 1800 python -m pytest -q -rfEs --tb=short -o truncation_limit_lines=60 -o truncation_limit_chars=0 -p no:cacheprovider --basetemp="$T/bt" tests/test_weekly_maker.py > "$T/maker.log" 2>&1; echo "maker, exit code: $?"; tail -40 "$T/maker.log"
time python -m pytest -q -rfEs --tb=short -p no:cacheprovider --basetemp="$T/bt" tests/test_tournament_coach.py tests/test_excel_sunday.py tests/test_class_kind_rule_check.py tests/test_part_g_acceptance.py tests/test_month_count_limit.py tests/test_admin_review_fixes.py tests/test_fix_round1.py > "$T/changes.log" 2>&1; echo "changes, exit code: $?"; tail -6 "$T/changes.log"
time python -m pytest -q -rfEs --tb=short -p no:cacheprovider --basetemp="$T/bt" tests/test_weekly_search.py tests/test_fixed_values.py tests/test_rank_wiring.py tests/test_scratch_academy.py tests/test_fixplan_step2.py > "$T/neighbours.log" 2>&1; echo "neighbours, exit code: $?"; tail -6 "$T/neighbours.log"
time python -m pytest -q -rfEs --tb=short -p no:cacheprovider --basetemp="$T/bt" tests/test_golden_snapshot.py > "$T/golden.log" 2>&1; echo "golden, exit code: $?"; tail -3 "$T/golden.log"
```

Must come out: exit code 0 and 0 failed everywhere. **maker: `170 passed`** (133 are from before; the new ones stand in the file under "L3b"). changes: `test_tournament_coach.py` alone has 36. neighbours: 168. golden: `4 passed`.

- Something fails in **maker**: the same command once more with `maker2.log` in both places; write down whether the same tests fail. All fail with one message, or `1 error` and no test ran: one failure, no second run. Exit code 124 = "not finished": last lines of the log, no second run. Then go on in any case.
- `test_the_order_of_the_records_changes_nothing` may be skipped (computer too busy): "not proven", never "passed".
- golden fails and `grep -c "stopped by the clock" "$T/golden.log"` prints 1 or more: once more with nothing else open, `golden2.log` in both places, both results into the report.
- Lines with `warnings` are not a failure.

## 5. The browser (about 10 minutes, after all tests)

In a terminal of its own; leave it open until the end:

```bash
cd /c/Users/Bathrinath/Downloads/Clevermate/web && npx tsx scripts/stand-in.ts 2>&1 | tee "$T/standin.log"
```

Wait for `Clevermate running`, open `http://localhost:3300`, sign in as `zz_owner` (any password of 8 characters or more). Status 429 = more than 120 requests in a minute: wait a minute, not a mistake.

| Nr | Do this | Must come out |
|---|---|---|
| 1 | 390 × 844, load each address fresh, three times each: `/schedule/attention`, `/settings/engine`, `/settings/academy-config`. Measure as in run 10 (`actRight`, `tlRight`) | The chosen tab is completely in sight every time |
| 2 | `/schedule/attention` at 390: swipe the tabs to the left end and wait 15 seconds | The row stays where you put it, it is not pulled back |
| 3 | `/schedule/attention` and `/settings/engine` at 1440 and 768 | No tab is cut off, as in run 10 |
| 4 | Add the student `zz_test_two` (Level 1, Group, Evening), open Edit at 390 × 844 the way you did in run 10, step 24. Is there a scrollbar from left to right above `Cancel` / `Save changes`? | No. Claude could not make it happen again. If it is there: which element is wider than the form (its text and its width), and how you opened the form |

**End:** open `http://127.0.0.1:3301/__stop`.

## 6. The report

```bash
tail -n +1 "$T"/*.log > /c/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_LOG_RUN11.txt
```

Write `docs/fixes/GEMINI_REPORT_2027-01-01_RUN11.md`: the commit and the free memory; a table of sections 3 and 4 (command, passed, failed, skipped, time, last line of the log); a table of section 5 (number, result, what you saw, picture); for each failed test its `FAILED` line and its lines that begin with "E" (the same message once, the names below it); "Anything strange", also small things. Pictures into `docs/fixes/GEMINI_PICTURES_RUN11/`.

At the end `git -C /c/Users/Bathrinath/Downloads/Clevermate status --short scheduler web` must print nothing. Remove only your own folder `$T`, but keep it when something failed. Tell Bathri in three lines what passed, what failed and where the report is.

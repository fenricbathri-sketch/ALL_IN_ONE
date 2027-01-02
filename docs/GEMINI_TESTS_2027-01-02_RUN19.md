# Test run 19, 2027-01-02: the fixed week can be saved and changed (step L4a), and all suites

For the tester, ChatGPT "Astra 6.3". About 1 hour and 15 minutes, nearly all of it waiting. No browser part: nothing new can be seen on a page yet.

**What was built.** In the database, the server and the scheduling engine a fixed week can now be saved, changed and put back (add, move, weeks, switched off and on, delete, another day, time or coach, Undo). No button uses it yet. This run decides whether it may go live. The tests of section 3b **have never been run** by a test runner.

**Two folders.** You test in `C:\Users\Bathrinath\Downloads\Clevermate-test`. This file is in `C:\Users\Bathrinath\Downloads\Clevermate\docs`; the report and the log go into its folder `fixes`. Never run a test in the folder `Clevermate`: Claude builds the next step there while you test, so its numbers would be wrong.

## 1. Rules

1. Only test. Repair, change and commit nothing. New files: only the report and the log (section 7), the folder `$T`, and what `npm run build` writes by itself.
2. Never run `git commit`, `push`, `checkout`, `switch`, `reset`, `restore`, `stash`, `clean` or `pull`. **Never use `--record` or `--update`.**
3. Never touch a real database or the live site: no `npm run dev`, `db:migrate`, `db:migrate:dry`, `test:security`, `repair:engine-sync`, `check:integrity`, no `python -m bench.…`. All tests here work in the memory of this computer.
4. Do not open `.env` files, `.ssh`, or anything in `legacy/`. The folder `Clevermate-test` has no `.env` and no `legacy/`: that is right. Install nothing.
5. Git Bash, one command after the other, never two at the same time; only the test database of section 6 stays open beside its tests. "Segmentation fault", "paging file is too small", "Zone Allocation failed", "out of memory" = the computer, not the app: ask Bathri (the owner) to close other programs, wait for the answer, repeat that command once with `b` in the log name (`db2b.log`, in all places of the line). The same again: `blocked`, go on. Never close programs yourself.
6. Write each result into the report right after the step, only what you really saw: `passed` (exit code 0, nothing failed, the number of tests given here), `failed`, `blocked` (why), `not run` (why), `not proven` (no failure, but another number of tests, or a skipped test that is not named here), `not finished` (exit code 124, or a log without its exit code). Where this file gives no number for one command alone (types, contrast, build, each database part, each engine group), exit code 0 and nothing failed is enough for `passed`; the number is judged in the sum.
7. Something fails: first search its log: `grep -n -i -E "segmentation fault|paging file is too small|zone allocation failed|out of memory" "$T/NAME.log"` (NAME = the name of that log). A line is found: rule 5 counts, not this one. Otherwise: no second run, except where this file says so, and no repair. Copy the **whole** block of the failed test (what was expected, what came) and go on. The tests of section 3b are new, a failure can be a mistake in the test: do not judge it.
8. Only one tester at a time: if the report of section 7 is there already and you did not write it, stop and tell Bathri.

## 2. Start

```bash
ls /c/Users/Bathrinath/Downloads/Clevermate/docs/fixes | grep RUN19
export T="$TEMP/clevermate-run19"; mkdir -p "$T"; ls "$T"
cd /c/Users/Bathrinath/Downloads/Clevermate-test; pwd
git rev-parse --short HEAD
git merge-base --is-ancestor a3dad9b HEAD && git diff --quiet a3dad9b -- scheduler web && echo "code is right"
git status --short
ls web/node_modules | wc -l
python -c "import psutil; print(round(psutil.virtual_memory().available/2**30,1), 'GB memory free')"
netstat -ano | grep LISTEN | grep ":55432 "
```

Must be: nothing from both `ls`; `/c/Users/Bathrinath/Downloads/Clevermate-test`; a commit number (into the report); `code is right`; nothing from `git status`; a number from 300 to 320; at least 4 GB; nothing from `netstat`. Anything else: stop and tell Bathri. (`git branch` shows no branch here, that is right.) All right: make the report file now.

Each block below begins with its own folder line; type it too, also in a new terminal. `pwd` must show `Clevermate-test` and `web` or `scheduler` as in that line.

One command = one whole line with everything after each `;`, or a whole `for … done`. Never split it, or the exit code is wrong. The last line of each log is its exit code; no such line = still running, wait, also when the log does not grow. The loop in section 5 is ONE command of 35 minutes or more: give your tool a time limit of at least 2 hours, or use a terminal that stays open and look at the log every few minutes. Your tool stops a command anyway: `not finished`, tell Bathri and wait for the answer. The time is the line `real`; it stands only in the terminal, so write it into the report at once. Not seen: `-`.

## 3a. The two that need the computer for themselves (about 10 minutes)

Nothing else may run beside these two, so they come first.

```bash
cd /c/Users/Bathrinath/Downloads/Clevermate-test/scheduler; export T="$TEMP/clevermate-run19"; pwd
time timeout 1800 python -m pytest -q -rfEs --tb=short -p no:cacheprovider --basetemp="$T/bt" tests/test_golden_snapshot.py > "$T/golden.log" 2>&1; echo "golden, exit code: $?" | tee -a "$T/golden.log"; tail -3 "$T/golden.log"
time timeout 1800 python -m pytest -q -rfEs --tb=short -p no:cacheprovider --basetemp="$T/bt" tests/test_kpi_gate.py > "$T/kpi.log" 2>&1; echo "kpi, exit code: $?" | tee -a "$T/kpi.log"; tail -3 "$T/kpi.log"
```

Must come out: `4 passed` and `5 passed`. Golden fails and `grep -c "stopped by the clock" "$T/golden.log"` prints 1 or more, or `grep -c "3221225794" "$T/golden.log"` does: the computer was busy. Ask Bathri to close other programs, wait for the answer, then once more with `goldenb.log`. The same signs again: `blocked`, no third run. Golden fails without these signs: `failed`, copy its whole block, this is important. The KPI gate skips a test: once more with `kpib.log`; skipped again = `not proven`.

When both are finished, tell Bathri in one line: "golden and KPI are finished". Claude waits for that.

## 3b. The new tests (about 3 minutes)

```bash
cd /c/Users/Bathrinath/Downloads/Clevermate-test/web; export T="$TEMP/clevermate-run19"; pwd
time npx tsx --test scripts/db/weeklyPlanChange.test.ts > "$T/change.log" 2>&1; echo "change, exit code: $?" | tee -a "$T/change.log"; grep -E "^(#|ℹ) (tests|pass|fail|skipped)" "$T/change.log"
time npx tsx --test server/lib/weeklyChangeRoutes.test.ts > "$T/routes.log" 2>&1; echo "routes, exit code: $?" | tee -a "$T/routes.log"; grep -E "^(#|ℹ) (tests|pass|fail|skipped)" "$T/routes.log"
```

```bash
cd /c/Users/Bathrinath/Downloads/Clevermate-test/scheduler; export T="$TEMP/clevermate-run19"; pwd
time timeout 1800 python -m pytest -q -rfEs --tb=short -p no:cacheprovider --basetemp="$T/bt" tests/test_weekly_fit.py > "$T/fit.log" 2>&1; echo "fit, exit code: $?" | tee -a "$T/fit.log"; tail -3 "$T/fit.log"
```

Must come out: exit code 0; **24**, **15** and **18** passed, nothing failed, nothing skipped. Go on with section 4 in any case.

## 4. The whole web app (about 5 minutes)

```bash
cd /c/Users/Bathrinath/Downloads/Clevermate-test/web; export T="$TEMP/clevermate-run19"; pwd
time npm run lint > "$T/lint.log" 2>&1; echo "types, exit code: $?" | tee -a "$T/lint.log"
time npx tsx scripts/security-offline.ts > "$T/security.log" 2>&1; echo "security, exit code: $?" | tee -a "$T/security.log"; tail -3 "$T/security.log"
time npx tsx --test server/lib/*.test.ts > "$T/unit.log" 2>&1; echo "unit, exit code: $?" | tee -a "$T/unit.log"; grep -E "^(#|ℹ) (tests|pass|fail|skipped)" "$T/unit.log"
time npx tsx --test --test-concurrency=3 --test-shard=1/3 scripts/db/*.test.ts > "$T/db1.log" 2>&1; echo "database 1, exit code: $?" | tee -a "$T/db1.log"; grep -E "^(#|ℹ) (tests|pass|fail|skipped)" "$T/db1.log"
time npx tsx --test --test-concurrency=3 --test-shard=2/3 scripts/db/*.test.ts > "$T/db2.log" 2>&1; echo "database 2, exit code: $?" | tee -a "$T/db2.log"; grep -E "^(#|ℹ) (tests|pass|fail|skipped)" "$T/db2.log"
time npx tsx --test --test-concurrency=3 --test-shard=3/3 scripts/db/*.test.ts > "$T/db3.log" 2>&1; echo "database 3, exit code: $?" | tee -a "$T/db3.log"; grep -E "^(#|ℹ) (tests|pass|fail|skipped)" "$T/db3.log"
time npm run check:contrast > "$T/contrast.log" 2>&1; echo "contrast, exit code: $?" | tee -a "$T/contrast.log"; tail -2 "$T/contrast.log"
time npm run build > "$T/build.log" 2>&1; echo "build, exit code: $?" | tee -a "$T/build.log"; tail -3 "$T/build.log"
git status --short .
```

Must come out: exit code 0 everywhere, `fail 0`, `skipped 0`; security `77 passed, 0 failed`; unit **581**; the three database parts together **636**: a row of its own, add the numbers you saw. The last command prints nothing.

## 5. All other tests of the scheduling engine (about 35 minutes)

**Then all others. First the list alone; the number must be `100`.** Another number: stop and tell Bathri.

```bash
cd /c/Users/Bathrinath/Downloads/Clevermate-test/scheduler; export T="$TEMP/clevermate-run19"; pwd
ls tests/test_*.py | grep -v -E "golden_snapshot|kpi_gate" > "$T/files.txt"; wc -l < "$T/files.txt"
```

```bash
cd /c/Users/Bathrinath/Downloads/Clevermate-test/scheduler; export T="$TEMP/clevermate-run19"; pwd
split -n l/4 -d "$T/files.txt" "$T/group"
for n in 00 01 02 03; do
  time timeout 3000 python -m pytest -q -rfEs --tb=short -p no:cacheprovider --basetemp="$T/bt" $(cat "$T/group$n") > "$T/engine$n.log" 2>&1; echo "group $n, exit code: $?" | tee -a "$T/engine$n.log"
  tail -6 "$T/engine$n.log"
done
```

Must come out: exit code 0, no `failed`, no `error`. `passed` + `skipped` of the four groups together: **1924**, a row of its own. Two skipped tests say `Postgres mode only`, one more may say that the clock stopped the solver: normal, their group stays `passed`. Any other skipped test: copy the reason, that group is `not proven`.

To repeat one group (only when rule 5 says so) never run the loop again, but this line with the number of that group instead of 02:

```bash
n=02; time timeout 3000 python -m pytest -q -rfEs --tb=short -p no:cacheprovider --basetemp="$T/bt" $(cat "$T/group$n") > "$T/engine${n}b.log" 2>&1; echo "group $n again, exit code: $?" | tee -a "$T/engine${n}b.log"; tail -6 "$T/engine${n}b.log"
```

## 6. The engine on Postgres (about 10 minutes)

The live engine uses Postgres; section 5 used SQLite. In a **terminal of its own**:

```bash
cd /c/Users/Bathrinath/Downloads/Clevermate-test/web; export T="$TEMP/clevermate-run19"; pwd
npm run db:test-server -- 55432
```

Wait for `PGlite with Clevermate migrations listening` and leave it open. Not there after 5 minutes: section 6 is `blocked`, copy the output. Then in another terminal:

```bash
cd /c/Users/Bathrinath/Downloads/Clevermate-test/scheduler; export T="$TEMP/clevermate-run19"; pwd
time SCHEDULER_TEST_PG_URL=postgresql://postgres@127.0.0.1:55432/postgres timeout 1800 python -m pytest -q -rfEs --tb=short -p no:cacheprovider --basetemp="$T/bt" tests/test_h1b_egress.py tests/test_weekly_fit.py > "$T/postgres1.log" 2>&1; echo "postgres 1, exit code: $?" | tee -a "$T/postgres1.log"; tail -6 "$T/postgres1.log"
time SCHEDULER_TEST_PG_URL=postgresql://postgres@127.0.0.1:55432/postgres timeout 1800 python -m pytest -q -rfEs --tb=short -p no:cacheprovider --basetemp="$T/bt" tests/test_h1b_egress.py tests/test_pg_compat.py tests/test_weekly_search.py > "$T/postgres2.log" 2>&1; echo "postgres 2, exit code: $?" | tee -a "$T/postgres2.log"; tail -6 "$T/postgres2.log"
time SCHEDULER_TEST_PG_URL=postgresql://postgres@127.0.0.1:55432/postgres timeout 1800 python -m pytest -q -rfEs --tb=short -p no:cacheprovider --basetemp="$T/bt" tests/test_h1b_egress.py tests/test_weekly_trial.py > "$T/postgres3.log" 2>&1; echo "postgres 3, exit code: $?" | tee -a "$T/postgres3.log"; tail -6 "$T/postgres3.log"
```

Each line must begin with `time SCHEDULER_TEST_PG_URL=…`, or the tests use SQLite and say nothing about it. Must come out: exit code 0, no `failed`, and

| Part | Must say |
|---|---|
| 1 | **27 passed** (9 + 18). The 18 have never been run on Postgres |
| 2 | **150 passed**, or 149 passed and 1 skipped with the reason that the clock stopped the solver: both are `passed` |
| 3 | **88 passed** |

A skipped test with the reason `Postgres mode only` = it ran on SQLite: `not proven`, once more with `b` in the log name. `connection refused` or `server closed the connection`: Ctrl+C in the terminal of the test database, the `netstat` line of section 2 must print nothing, start it again, wait for its line, and repeat that part once with `b` in the log name. The same again: `blocked`.

**End:** Ctrl+C in the terminal of the test database. The `netstat` line of section 2 must print nothing. Still a line: write it down and tell Bathri, stop no process yourself.

## 7. The report

```bash
export T="$TEMP/clevermate-run19"
tail -n +1 "$T"/*.log > /c/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_LOG_RUN19.txt
```

The report: `/c/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_REPORT_2027-01-02_RUN19.md`. In it:
1. Commit and free memory.
2. One table, one row for each command of sections 3a to 6, also each part, group and repeat: exit code, passed, failed, skipped, time, one word of rule 6. Below it the two sums (636 and 1924) with the numbers they are made of. Database = `pass`; engine = passed + skipped. A part that was repeated counts once, with the numbers of the repeat. Nothing failed but another sum: `not proven` beside the sum.
3. Each failed test complete. All tests of one file fail with one message: copy it once.
4. Each skipped test with its reason.
5. "Anything strange", also small things.

At the end `git -C /c/Users/Bathrinath/Downloads/Clevermate-test status --short` must print nothing; if it prints something, copy it into the report and change nothing. When everything is `passed`: `rm -rf "$TEMP/clevermate-run19"`; otherwise keep that folder. Tell Bathri in three lines: what passed, what failed, where the report is.

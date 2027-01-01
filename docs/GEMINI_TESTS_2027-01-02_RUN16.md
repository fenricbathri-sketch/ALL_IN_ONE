# Test run 16 for Gemini, 2027-01-02: two people in one form, and all suites of the branch `forms-no-overwrite`

About 2 to 3 hours, nearly all of it waiting. In six forms (tournament results, compensation requests, coach rules, accounts, class logs, batches) a Save may no longer write over what somebody else changed meanwhile. This run decides whether that may go live, so **every** offline test of the project runs once (the race test and `npm audit` are not in it: GitHub runs them). The tests of the forms (section 3) **have never been run**. No browser part: Claude has looked at the pages.

**Two folders.** You test in `C:\Users\Bathrinath\Downloads\Clevermate-forms`. This file is in `C:\Users\Bathrinath\Downloads\Clevermate\docs`, the report and the log go into its folder `fixes`. Never run a test in the folder `Clevermate`: that is other code, and its numbers would look nearly right.

## 1. Rules

1. Only test. Repair, change and commit nothing. New files: only the report and the log (section 8, in the folder `Clevermate`), the folder `$T`, and what `npm run build` writes.
2. Never run `git commit`, `push`, `checkout`, `switch`, `reset`, `restore`, `stash`, `clean` or `pull`. **Never use `--record` or `--update`.**
3. Never touch a real database or the live site: no `npm run dev`, `db:migrate`, `db:migrate:dry`, `test:security`, `repair:engine-sync`, `check:integrity`, and no `python -m bench.…`. (`npx tsx scripts/security-offline.ts` is allowed: no database, no network. The database tests and the test database of section 6 live in the memory of this computer only.)
4. Do not open `.env` files, `.ssh`, or anything in `legacy/`. The folder `Clevermate-forms` has no `.env` and no `legacy/`: that is right, the tests need neither. Install nothing there.
5. All commands in Git Bash, one after the other, never two at the same time; the only exception is the test database of section 6, which stays open beside its tests. "Segmentation fault", "paging file is too small", "Zone Allocation failed", "out of memory" = the computer: ask Bathri (the owner) to close other programs, wait for the answer, then repeat that command once with a new log name (`build2.log`); in a loop type the number instead of `$n`. This goes before section 7. Again the same: `blocked`, go on. Never close programs yourself. "Once more with `x2.log`" always means: the same line with the new name in **all** places. Does the log name already end in a number, add `b` (`db1b.log`, `engine02b.log`, `postgres1b.log`), never the next number: that is the log of another part. Write down both runs.
6. Make the report file right after the check of section 2 (only the file; its full name is in section 8). Do not run the commands of section 8 yet. Write each result into it right after the step, only what you really saw: `passed` (only with exit code 0 and nothing failed), `failed`, `blocked` (why), `not run` (why), `not proven`, `not finished` (exit code 124, or a log without its result line: write `-` for the numbers, never a guess). Never "passed" for a test that was skipped.
7. **Only one tester at a time.** If the report file of section 8 is there already and you did not write it, stop and tell Bathri.

## 2. Start

```bash
ls /c/Users/Bathrinath/Downloads/Clevermate/docs/fixes | grep RUN16
export T="$TEMP/clevermate-gemini-0102-run16"; mkdir -p "$T"; ls "$T"
cd /c/Users/Bathrinath/Downloads/Clevermate-forms; pwd
git branch --show-current
git rev-parse --short HEAD
git merge-base --is-ancestor 47d9807 HEAD && git diff --quiet 47d9807 -- scheduler web && echo "code is right"
git status --short
ls web/node_modules | wc -l
python -c "import psutil; print(round(psutil.virtual_memory().available/2**30,1), 'GB memory free')"
netstat -ano | grep LISTEN | grep -E ":(3300|3301|3302|3303|55432) "
```

Must be: nothing from both `ls`; `/c/Users/Bathrinath/Downloads/Clevermate-forms`; `forms-no-overwrite`; a short commit number (any, it goes into the report); `code is right`; nothing from `git status`; about 311 packages; at least 4 GB; nothing from `netstat`. Anything else: stop and tell Bathri.

**In every new terminal first type this line**, for the `batch` line of section 3, all of section 5 and the test lines of section 6 with `scheduler` instead of `web`. `pwd` must show `Clevermate-forms`; if not, start no test:

```bash
export T="$TEMP/clevermate-gemini-0102-run16"; cd /c/Users/Bathrinath/Downloads/Clevermate-forms/web; echo "$T"; pwd
```

From section 3 on, start each command in a terminal of its own, so that your tool cannot stop it. One command = one whole line of the block with everything after each `;`, or a whole `for … done`. **Never split a line:** then the exit code is wrong. Lines without a log (`cd`, `ls`, `split`, `git status`) go into the same terminal.
Look into the log file: its last line is the exit code; after a loop look into the **last** log (`db3.log`, `engine03.log`). Start the next command only when that line is there. No such line = it is still running: wait, also when the log does not grow. It was stopped only when its terminal is closed or waits for a new command without that line: write it down and start the same line once more (of a loop only the missing numbers: `for n in 02 03; do`). Stopped again: `not finished`, go on. A command of section 3 or 4 that runs for more than 20 minutes: tell Bathri and wait. The time is the line `real` in the terminal, it is not in the log: write it down after each command. Not seen: `-`.

## 3. The new tests (about 5 minutes)

```bash
cd /c/Users/Bathrinath/Downloads/Clevermate-forms/web
time npx tsx --test scripts/db/noSilentOverwriteForms.test.ts > "$T/forms.log" 2>&1; echo "forms, exit code: $?" | tee -a "$T/forms.log"; grep -E "^(#|ℹ) (tests|pass|fail|skipped)" "$T/forms.log"
time npx tsx --test server/lib/formChanges.test.ts server/lib/batchChanges.test.ts server/lib/classSave.test.ts server/lib/accountTypes.test.ts server/lib/engineProxyPath.test.ts server/lib/compensationRoutes.test.ts > "$T/forms-unit.log" 2>&1; echo "forms unit, exit code: $?" | tee -a "$T/forms-unit.log"; grep -E "^(#|ℹ) (tests|pass|fail|skipped)" "$T/forms-unit.log"
cd /c/Users/Bathrinath/Downloads/Clevermate-forms/scheduler
time timeout 1800 python -m pytest -q -rfEs --tb=short -p no:cacheprovider --basetemp="$T/bt" tests/test_master_batch_editor.py > "$T/batch.log" 2>&1; echo "batch, exit code: $?" | tee -a "$T/batch.log"; tail -3 "$T/batch.log"
```

Must come out: exit code 0 and `fail 0` everywhere; **29**, **51** and **17 passed**, nothing skipped. When one of the three fails: the same command once more with `forms2.log`, `forms-unit2.log` or `batch2.log` in all places. These tests are new, so a failure can be a mistake in the test itself: copy the **whole** block of each failed test (what was expected, what came), do not judge it. All tests of one file fail with one message: copy it once. Then go on with section 4 in any case.

## 4. The web app (about 5 minutes)

```bash
cd /c/Users/Bathrinath/Downloads/Clevermate-forms/web
time npm run lint > "$T/lint.log" 2>&1; echo "types, exit code: $?" | tee -a "$T/lint.log"
time npx tsx scripts/security-offline.ts > "$T/security.log" 2>&1; echo "security, exit code: $?" | tee -a "$T/security.log"; tail -3 "$T/security.log"
time npx tsx --test server/lib/*.test.ts > "$T/unit.log" 2>&1; echo "unit, exit code: $?" | tee -a "$T/unit.log"; grep -E "^(#|ℹ) (tests|pass|fail|skipped)" "$T/unit.log"
time npm run check:contrast > "$T/contrast.log" 2>&1; echo "contrast, exit code: $?" | tee -a "$T/contrast.log"; tail -2 "$T/contrast.log"
time npm run build > "$T/build.log" 2>&1; echo "build, exit code: $?" | tee -a "$T/build.log"; tail -3 "$T/build.log"
for n in 1 2 3; do
  time npx tsx --test --test-concurrency=3 --test-shard=$n/3 scripts/db/*.test.ts > "$T/db$n.log" 2>&1; echo "database $n, exit code: $?" | tee -a "$T/db$n.log"
  grep -E "^(#|ℹ) (tests|pass|fail|skipped)" "$T/db$n.log"
done
git status --short .
```

Must come out: exit code 0 everywhere and `fail 0`; `skipped 0`; security `77 passed, 0 failed`; unit 564 (543 of run 15 and 21 new ones); the three database parts together **604** (575 and the 29 of section 3, which run here once more): work out the sum (section 7). Skipped tests: copy the reasons, that row is `not proven`. The last command must print nothing. If it prints something: copy it into the report, change nothing.

A database part that fails with a memory message: ask Bathri as in rule 5 and wait for the answer. Then run only that part once more, with the line below **instead of** the same line (one test file at a time). Type the number of the part yourself. For part 2:

```bash
time npx tsx --test --test-concurrency=1 --test-shard=2/3 scripts/db/*.test.ts > "$T/db2b.log" 2>&1; echo "database 2b, exit code: $?" | tee -a "$T/db2b.log"; grep -E "^(#|ℹ) (tests|pass|fail|skipped)" "$T/db2b.log"
```

That happened before in part 2 and is no failure of the app when the repeat passes. A memory message again: `blocked`, go on. Write down both; the sum takes the repeat.

## 5. The scheduling engine (about 1 hour)

**First the two that need the computer for themselves:**

```bash
cd /c/Users/Bathrinath/Downloads/Clevermate-forms/scheduler
time timeout 1800 python -m pytest -q -rfEs --tb=short -p no:cacheprovider --basetemp="$T/bt" tests/test_golden_snapshot.py > "$T/golden.log" 2>&1; echo "golden, exit code: $?" | tee -a "$T/golden.log"; tail -3 "$T/golden.log"
time timeout 1800 python -m pytest -q -rfEs --tb=short -p no:cacheprovider --basetemp="$T/bt" tests/test_kpi_gate.py > "$T/kpi.log" 2>&1; echo "kpi, exit code: $?" | tee -a "$T/kpi.log"; tail -3 "$T/kpi.log"
```

Must come out: `4 passed` and `5 passed`. Golden fails and `grep -c "stopped by the clock" "$T/golden.log"` prints 1 or more: ask Bathri to close other programs, then once more with `golden2.log`. The KPI gate skips a test: once more with `kpi2.log`; skipped again = `not proven`.

**Then all others, in four groups. First the list alone; the number must be `99`:**

```bash
ls tests/test_*.py | grep -v -E "golden_snapshot|kpi_gate" > "$T/files.txt"; wc -l < "$T/files.txt"
```

Another number: do not start the loop, type `pwd`, go to `Clevermate-forms/scheduler` and type the line again. Still not 99: stop and tell Bathri. With 99:

```bash
split -n l/4 -d "$T/files.txt" "$T/group"
for n in 00 01 02 03; do
  time timeout 3000 python -m pytest -q -rfEs --tb=short -p no:cacheprovider --basetemp="$T/bt" $(cat "$T/group$n") > "$T/engine$n.log" 2>&1; echo "group $n, exit code: $?" | tee -a "$T/engine$n.log"
  tail -6 "$T/engine$n.log"
done
```

Must come out: exit code 0 and no `failed` or `error` in any group. `passed` + `skipped` + `failed` + `errors` of the four groups together must be **1906** (386, 415, 298, 807: the 10 new ones are in group 02): work out the sum (section 7). In the four groups **together** two or three skipped tests are normal, and their group stays `passed`: two say `Postgres mode only`, one may say `the clock stopped the solver` (write "not proven" for that test only). Any other skipped test: copy the reason, that group is `not proven`.

## 6. The engine on Postgres (about 10 to 75 minutes)

The live engine uses Postgres; the tests above used SQLite. This starts an empty throw-away Postgres in memory. In a **terminal of its own**:

```bash
cd /c/Users/Bathrinath/Downloads/Clevermate-forms/web && npm run db:test-server -- 55432
```

Wait for the line `PGlite with Clevermate migrations listening` and leave that terminal open. Not there after 5 minutes: section 6 is `blocked`, copy the output, go to "End". Then in another terminal (not the one of the test database):

```bash
cd /c/Users/Bathrinath/Downloads/Clevermate-forms/scheduler
time SCHEDULER_TEST_PG_URL=postgresql://postgres@127.0.0.1:55432/postgres timeout 2700 python -m pytest -q -rfEs --tb=short -p no:cacheprovider --basetemp="$T/bt" tests/test_h1b_egress.py tests/test_dynamic_config.py tests/test_reads_never_write.py tests/test_storage_pruning.py > "$T/postgres1.log" 2>&1; echo "postgres 1, exit code: $?" | tee -a "$T/postgres1.log"; tail -6 "$T/postgres1.log"
time SCHEDULER_TEST_PG_URL=postgresql://postgres@127.0.0.1:55432/postgres timeout 1800 python -m pytest -q -rfEs --tb=short -p no:cacheprovider --basetemp="$T/bt" tests/test_h1b_egress.py tests/test_pg_compat.py tests/test_weekly_search.py > "$T/postgres2.log" 2>&1; echo "postgres 2, exit code: $?" | tee -a "$T/postgres2.log"; tail -6 "$T/postgres2.log"
time SCHEDULER_TEST_PG_URL=postgresql://postgres@127.0.0.1:55432/postgres timeout 1800 python -m pytest -q -rfEs --tb=short -p no:cacheprovider --basetemp="$T/bt" tests/test_h1b_egress.py tests/test_weekly_trial.py > "$T/postgres3.log" 2>&1; echo "postgres 3, exit code: $?" | tee -a "$T/postgres3.log"; tail -6 "$T/postgres3.log"
time SCHEDULER_TEST_PG_URL=postgresql://postgres@127.0.0.1:55432/postgres timeout 1800 python -m pytest -q -rfEs --tb=short -p no:cacheprovider --basetemp="$T/bt" tests/test_h1b_egress.py tests/test_master_batch_editor.py > "$T/postgres4.log" 2>&1; echo "postgres 4, exit code: $?" | tee -a "$T/postgres4.log"; tail -6 "$T/postgres4.log"
```

Must come out: exit code 0 and no `failed`. **Each of the four lines must begin with `time SCHEDULER_TEST_PG_URL=…`, also in a repeat:** without it the tests use SQLite, say nothing about it, and pass. Messages like `connection refused` or `server closed the connection`: the test database has stopped; start it again and repeat that part once with a new log name. When a part fails, also copy the last 20 lines of the terminal of the test database into the report.

**In every part: a skipped test with the reason `Postgres mode only` = it ran on SQLite.** That part is `not proven`, also with exit code 0: once more with `b` in the log name. The same again: `not proven`, go on.

| Part | Must say |
|---|---|
| 1 | **26 passed, 12 skipped**; all 12 are of `test_dynamic_config.py` and say "reads an empty SQLite database": that is normal, the part is `passed` |
| 2 | **150 passed** (9 + 141); one skipped because the clock stopped the solver is normal: "not proven" for that test, the part stays `passed` |
| 3 | **88 passed, 0 skipped** (9 + 79) |
| 4 | **26 passed, 0 skipped** (9 + 17). **The 17 have never been run on Postgres.** When some fail: copy their messages completely, once more with `postgres4b.log`, then go on |

**End:** press Ctrl+C in the terminal of the test database. `netstat -ano | grep LISTEN | grep ":55432 "` must print nothing. Still a line: write it down and tell Bathri, stop no process yourself.

## 7. When something fails (sections 3 to 6)

Where the section says nothing else: no second run. Write it down and go on with the next command. More tests than expected with 0 failed: `passed`, write the number down. Fewer: `not proven`. A sum smaller than 604 or 1906: write `not proven, count differs` and all its numbers below the table. A part `not finished` or `blocked`: `no sum`. Lines with `warnings` are not a failure.

## 8. The report

Only now, after the "End" of section 6:

```bash
export T="$TEMP/clevermate-gemini-0102-run16"
tail -n +1 "$T"/*.log > /c/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_LOG_RUN16.txt
```

The report is `/c/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_REPORT_2027-01-02_RUN16.md`. In it:
1. The commit and the free memory.
2. One table, one row for each command of sections 3 to 6 (also each database part, each group and each repeat): exit code, passed, failed, skipped, time, one of the words of rule 6. For types, contrast and build: `-` for the counts and the line before the exit code. Below it the two sums (604 and 1906) with the numbers they are made of.
3. Each failed test. Engine: its `FAILED` or `ERROR` line and its lines that begin with "E". Web: the line with `✖`, `✗` or `not ok`, and the error block below it. The same message only once, the names below it. For section 3 and `postgres 4` the **whole** block, not only these lines.
4. Each skipped test with its reason (engine: the lines that begin with `SKIPPED`).
5. "Anything strange", also small things.

At the end `git -C /c/Users/Bathrinath/Downloads/Clevermate-forms status --short` must print nothing; if it prints something: copy it into the report, change nothing. Only when every row is `passed` and `GEMINI_LOG_RUN16.txt` is there and not empty: `rm -rf "$TEMP/clevermate-gemini-0102-run16"`. Otherwise keep that folder. Tell Bathri in three lines what passed, what failed and where the report is.

# Test run 5 for Gemini, 2026-12-30: everything together, before the release (L2h)

You test the whole Clevermate app once and write one report. You repair nothing. Everything you need is in this file. It takes about 2 to 4 hours, most of it waiting.

- **Folder:** `C:\Users\Bathrinath\Downloads\Clevermate` (Windows 11). Use **Git Bash** for all commands.
- **Branch:** `absolute-week`. Do not switch it.
- **Your report:** a new file, `C:\Users\Bathrinath\Downloads\Clevermate\docs\fixes\GEMINI_REPORT_2026-12-30_L2h.md`, in the form of section 10. Write each result into it **right after the step**. Leave the older reports as they are.
- **You need a browser with two windows side by side** for sections 8 and 9. Without one: do sections 3 to 7, write "not run: no browser" for the rest and tell Bathri.

## 1. What is tested

The branch adds the page Schedule → Action Center → Absolute Schedule: one fixed week for every student, only to look at. Its parts were tested one by one. Now every test of the project runs, to prove that nothing else has broken: the web app, its database (in memory, made-up data) and the scheduling engine.

Two words: the **golden snapshot** compares every answer of the engine with a recording. The **KPI gate** checks that the schedules are not worse than before.

## 2. Rules (no exceptions)

1. **Change no file of the repository** except your report. No repair, also not a small one.
2. Never run `git commit`, `push`, `checkout`, `switch`, `reset`, `restore`, `stash`, `clean` or `pull`.
3. **Never use `--record` or `--update`.** They overwrite the recording and hide a mistake. When the golden snapshot or the KPI gate fails, that is a result: write it down.
4. Touch no real database: no `npm run dev`, `db:migrate`, `db:migrate:dry`, `test:security`, `repair:engine-sync`, `check:integrity`, `test:lifecycle-timing`, `bench.weekly_demo`, `bench.data_copy`. In the browser open only `http://localhost:3300` and `http://127.0.0.1:3301`, never the live site.
5. Do not open `.env` files, `.ssh`, or anything in `legacy/`.
6. **One command after the other, never two at the same time.** This computer runs out of memory otherwise, and tests then fail without a reason.
7. Temporary files only in `$T` (section 3).
8. When something fails: once more, but only that part. A web or database test: `npx tsx --test <file> > "$T/again.log" 2>&1` in `web/`. An engine test: the same `pytest` line with only that file. Types, contrast, build, golden snapshot, KPI gate: the same command again (never with `--record` or `--update`). Fails again: write down its name and the last 30 lines, then go on.
9. "Segmentation fault", "paging file is too small", "Zone Allocation failed" or "out of memory" is the computer, not the app. Ask Bathri to close other programs, then run that command again. Never close programs yourself.

## 3. Before you start

```bash
cd /c/Users/Bathrinath/Downloads/Clevermate
export T="$TEMP/clevermate-gemini-1230-L2h"; mkdir -p "$T"
git branch --show-current; git rev-parse --short HEAD
git merge-base --is-ancestor d490832 HEAD && git diff --quiet d490832 -- web scheduler && echo "code is right"
git status --short web scheduler
python -c "import psutil; v=psutil.virtual_memory(); print(round(v.available/2**30,1), 'GB memory free')"
netstat -ano | grep LISTEN | grep -E ":(330[01]|55432) "
```

Must be: branch `absolute-week`; the line `code is right`; `git status` prints nothing; at least 4 GB memory free; `netstat` prints nothing. Anything else: stop, write it into the report and tell Bathri.

Put `time` in front of a long command, or note the clock before and after: the report asks for the times.

In a new terminal always repeat the lines with `cd` and `export T` first. A command that may run longer than your tool allows: start it in a terminal of its own and look into its log file.

## 4. Step 1: the web app (about 10 minutes)

```bash
cd /c/Users/Bathrinath/Downloads/Clevermate/web
npm run lint > "$T/lint.log" 2>&1; echo "exit code: $?"
npx tsx scripts/security-offline.ts > "$T/security.log" 2>&1; echo "exit code: $?"; tail -2 "$T/security.log"
npx tsx --test server/lib/*.test.ts > "$T/unit.log" 2>&1; echo "exit code: $?"; grep -E "^(#|ℹ) (tests|pass|fail|skipped)" "$T/unit.log"
npm run check:contrast > "$T/contrast.log" 2>&1; echo "exit code: $?"; tail -2 "$T/contrast.log"
npm run build > "$T/build.log" 2>&1; echo "exit code: $?"; tail -3 "$T/build.log"
git status --short .
```

Must come out: exit code 0 five times; `0 failed` in the second; `fail 0` in the third; the last command prints nothing (the build changes no file of the repository).

## 5. Step 2: the database tests (three parts, up to 25 minutes each)

```bash
cd /c/Users/Bathrinath/Downloads/Clevermate/web
for n in 1 2 3; do
  npx tsx --test --test-concurrency=3 --test-shard=$n/3 scripts/db/*.test.ts > "$T/db$n.log" 2>&1; echo "part $n, exit code: $?"
  grep -E "^(#|ℹ) (tests|pass|fail|skipped)" "$T/db$n.log"
done
```

Must come out: exit code 0 and `fail 0` in every part. Write down all numbers. A part with `tests 0` has failed. When files fail with a memory message (rule 9): the same part once more with `--test-concurrency=1`.

## 6. Step 3: the scheduling engine (about 1 hour)

**First the two that must be alone:**

```bash
cd /c/Users/Bathrinath/Downloads/Clevermate/scheduler
python -m pytest -q -rs --tb=short -p no:cacheprovider --basetemp="$T/bt" tests/test_golden_snapshot.py > "$T/golden.log" 2>&1; echo "exit code: $?"; tail -3 "$T/golden.log"
python -m pytest -q -rs --tb=short -p no:cacheprovider --basetemp="$T/bt" tests/test_kpi_gate.py > "$T/kpi.log" 2>&1; echo "exit code: $?"; tail -3 "$T/kpi.log"
```

Must come out: `4 passed` and `5 passed`. The golden snapshot takes about 4 minutes or more. When the KPI gate skips a test, the computer was too slow: run it once more with nothing else open. Skipped again = "not proven".

**Then all others, in four groups:**

```bash
ls tests/test_*.py | grep -v -E "golden_snapshot|kpi_gate" > "$T/files.txt"; wc -l < "$T/files.txt"
split -n l/4 -d "$T/files.txt" "$T/group"
for n in 00 01 02 03; do
  python -m pytest -q -rs --tb=short -p no:cacheprovider --basetemp="$T/bt" $(cat "$T/group$n") > "$T/engine$n.log" 2>&1; echo "group $n, exit code: $?"
  tail -4 "$T/engine$n.log"
done
```

Must come out: `95` files; no `failed` and no `error` in any group. `passed` + `skipped` of the four groups together must be **1499**: work it out. Another sum without a failure: write "count differs" and the four numbers, then go on. Two to four skipped tests are normal; copy the reason each line `SKIPPED` gives.

## 7. Step 4: the engine on Postgres (up to 75 minutes)

The live engine uses Postgres, the tests above used SQLite. This starts an empty throw-away Postgres in memory. In a **terminal of its own**:

```bash
cd /c/Users/Bathrinath/Downloads/Clevermate/web && npm run db:test-server -- 55432
```

Wait for the line `PGlite with Clevermate migrations listening`. Then in the first terminal:

```bash
cd /c/Users/Bathrinath/Downloads/Clevermate/scheduler
SCHEDULER_TEST_PG_URL=postgresql://postgres@127.0.0.1:55432/postgres timeout 2700 python -m pytest -q -rs --tb=short -p no:cacheprovider --basetemp="$T/bt" tests/test_h1b_egress.py tests/test_dynamic_config.py tests/test_reads_never_write.py tests/test_storage_pruning.py > "$T/postgres1.log" 2>&1; echo "exit code: $?"; tail -6 "$T/postgres1.log"
SCHEDULER_TEST_PG_URL=postgresql://postgres@127.0.0.1:55432/postgres timeout 1800 python -m pytest -q -rs --tb=short -p no:cacheprovider --basetemp="$T/bt" tests/test_pg_compat.py tests/test_weekly_search.py > "$T/postgres2.log" 2>&1; echo "exit code: $?"; tail -6 "$T/postgres2.log"
```

Must come out: exit code 0 twice, no `failed`. In the first, 12 skipped tests of `test_dynamic_config.py` that read an empty SQLite database are normal; in the second, one skipped because the clock stopped the solver. Any other `SKIPPED`: copy the reason, "not proven". Exit code 124 = it took too long: write "not finished". This part has not been run for a while: when something fails, copy the message completely and go on; whether it is an old mistake is looked at afterwards.

**End:** press Ctrl+C in the terminal of the test database. `netstat -ano | grep LISTEN | grep ":55432 "` must print nothing.

## 8. Step 5: start the app with made-up people

In a terminal of its own: `cd /c/Users/Bathrinath/Downloads/Clevermate/web && npx tsx scripts/stand-in.ts`. Wait for the line `Clevermate running` (up to 2 minutes). Leave it open until the end.

1. Open `http://localhost:3300`, sign in as `zz_owner` with the password `standin-1234`. "No access": press Sign out and sign in again.
2. **Window B** (you only watch): `http://localhost:3300/schedule/attention?section=weekly`. Wait until the coloured table is there.
3. **Window A** (here you change something): a second window of the same browser, `http://localhost:3300/students`. Later change pages only with the menu, not with the address line.
4. Put both side by side, so that **no part of window B is covered**: a covered window stops asking.
5. Open the console in both windows (F12, docked at the bottom, never a window of its own) and paste the block of `docs/GEMINI_TESTS_2026-12-30_L2g2.md`, section 5 (it starts with `window.zzName = 'B';`; use only the block, not the rest of that file). In window A write `'A'` instead of `'B'` in its first line. If the browser refuses to paste, type `allow pasting`, press Enter and paste again. After a reload the block is gone: paste it again.

`zzClear()` empties the list, `console.log(zzShow())` prints it; both windows share one list. **SEARCHING** = a new week is being searched. **WEEK** = the week fits the data. **OLD** = something has changed and no search runs. **FAILED** = the engine could not finish: the row has failed. **another page** = this window is not on the Absolute Schedule. **+ red line, repeats** = a request was lost and the app tries again by itself; **+ red line** = it has stopped trying. `zzRefuse(…)`, typed in window B, makes the next requests of window B fail.

## 9. Step 6: the page

### A. The changes nobody has tested yet

Playwright is allowed here, when both windows are really visible (not headless) and are clicked as described.

For each row: (1) in window A open the form and fill in the change, do not save yet; (2) `zzClear()` in window A; (3) click once on an empty place at the top of window B; (4) save within 20 seconds, and answer a question box if one comes; (5) touch nothing for 30 seconds; (6) copy the output of `zzShow()` into the report. Do the rows in this order.

| | Change in window A | Window B must show |
|---|---|---|
| 1 | Students → Add student: Student name `zz_test_New`, any Level, any Batch type, button "Full" under Weekly availability → Add student | SEARCHING, then WEEK. The second number of "students covered" is one higher (50 → 51) |
| 2 | Coaches → tab Coaches → first coach → the symbol "Set coaching status to inactive" → Set inactive | SEARCHING, then WEEK. The stand-in may leave classes with this coach: not a mistake of the app |
| 3 | Coaches → "Past (inactive)" → the same coach → the symbol "Set coaching status to active" (this one asks nothing) | SEARCHING, then WEEK |
| 4 | Coaches → Coach priority → level "L4" → the second coach → the symbol "Remove … from Tactics Builder" → Remove | SEARCHING, then WEEK |
| 5 | Settings → Academy configuration → Batch types → Squad, "Students in a class", the second number: `5` instead of `4` → the Save at the bottom of the page (not "Save ID start") | SEARCHING, then WEEK |
| 6 | the same page → Opening hours → Monday → the window "Evening", closing time `20:00` → Save | SEARCHING, then WEEK. In the table Monday 8:00 PM is closed. If a class still stands there, it comes from the stand-in, which does not know opening hours: write it down, not a failure |
| 7 | the same page → Tournaments → "The academy has tournaments" off → Save | SEARCHING, then WEEK. No tournament is left in the table |
| 8 | the same switch on again → Save | SEARCHING, then WEEK. The tournaments are back on Sunday |

- Two times for each row: **noticed** = from the last saved line of A (`POST`, `PATCH` or `PUT …`) to SEARCHING; **new week** = from the same line to WEEK. Noticed after 0 to 12 seconds, the new week about 7 seconds later. **More than 12 seconds until noticed = failed.** No WEEK 20 seconds after SEARCHING: wait one minute more, print again and write the time down as strange; never = failed.
- More than 20 seconds passed before you saved: start the row again at (2).
- The old week stays on the screen until the new one is there.
- More than 120 requests a minute are refused ("Too many requests"). Then wait two minutes and do the row again. If its change was already saved, make another one: row 1 with `zz_test_New2`; the others: set the old value back, wait for WEEK, then repeat.
- A break, a student who leaves, holidays and a coach on leave need the real engine. Do not try them here.

### B. Coming back with a real mouse

This must be done with a **real mouse click by a person or by a tool that moves the real mouse**. Playwright and similar tools never send the signal that is tested here. When you cannot do it: write "not run, needs a person", copy these five points into your last message, leave the stand-in running and ask Bathri to do them.

1. Window A: Settings → Academy configuration → Monthly classes. In the console of window B: `zzClear()`, then `zzRefuse('POST', 6)` (the first request and its five repeats, not more). Click once on an empty place at the top of window B.
2. In window A set **Classes per student per month** to `10` → Save. Touch nothing for 4 minutes. Do not click into window B or its console.
3. Print the list in window A. It must show six `POST REFUSED` and end with `OLD + red line`. Something else: write "not proven", copy the list, wait until window B shows WEEK (or press "Search again") and start once more at point 1 with the number `8`.
4. Click with the real mouse into **another program** (for example the Task Manager, so small that it does not cover window B), wait 5 seconds, then click once on an empty place at the top of window B.
5. Must come out within 30 seconds, without a click on any button: `POST … 200`, SEARCHING, WEEK, no red line. Print the list in window A.

**End, only when B is done** (otherwise Bathri does this after the five points): open `http://127.0.0.1:3301/__stop`. The terminal of section 8 ends by itself. `netstat -ano | grep LISTEN | grep -E ":330[01] "` prints nothing.

## 10. The report

Only what you saw. Not run = "not run" and why. Skipped = "not proven", never "passed".

```
# Gemini report 5, 2026-12-30: everything together (L2h)

Commit: …   Memory free at the start: … GB   Browser: …

## In short
(at most five lines)

| Step | Passed | Failed | Skipped | Time | Remark |
|---|---|---|---|---|---|
| Types | | | | | |
| Security | | | | | |
| Unit tests | | | | | |
| Contrast | | | | | |
| Build | | | | | |
| Database, part 1 / 2 / 3 | | | | | |
| Golden snapshot | | | | | |
| KPI gate | | | | | |
| Engine, group 00 / 01 / 02 / 03 (sum) | | | | | |
| Engine on Postgres, 1 / 2 | | | | | |

| Change (9 A) | Noticed, s | New week, s | Right? |
|---|---|---|---|
| 1 new student … 8 tournaments on | | | |

Coming back with a real mouse (9 B): right / wrong / not run, and the list.

## The lists of zzShow()

## Failures and anything strange
(also small things: a message you did not expect, a page that jumped, a slow step)
```

When you are done: `git status --short web scheduler` must print nothing. Remove only your own folder `$T`, but keep it when something failed. Commit nothing. Tell Bathri in three lines what passed, what failed, and that the report is in `docs/fixes/GEMINI_REPORT_2026-12-30_L2h.md`.

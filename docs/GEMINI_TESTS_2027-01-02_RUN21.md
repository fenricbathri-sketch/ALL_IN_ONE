# Test run 21, 2027-01-02: one corrected test (step L4b)

For the tester, ChatGPT "Astra 6.3". About 2 minutes, no browser. In run 20 everything passed except one test, and the mistake was in the test, not in the app: it closed Sunday in `hours`, but the app reads `windows`. Only this test was changed (`web/server/lib/weeklyChangePage.test.ts`). So only what it belongs to runs again.

**Rules:** those of run 20, section 1 (`docs/GEMINI_TESTS_2027-01-02_RUN20.md`, in the same folder as this file): only test, repair and commit nothing, no real database, no live site, no `.env`. You test in `C:\Users\Bathrinath\Downloads\Clevermate-test`. Something fails: no second run, copy its whole block into the report. Leave the folder `clevermate-run20` as it is.

## 1. Start

```bash
ls /c/Users/Bathrinath/Downloads/Clevermate/docs/fixes | grep RUN21
export T="$TEMP/clevermate-run21"; mkdir -p "$T"; ls "$T"
cd /c/Users/Bathrinath/Downloads/Clevermate-test/web; pwd; git rev-parse --short HEAD
git diff --quiet 337dcff -- . ../scheduler && echo "code is right"
git diff --name-only fc050b2 -- . ../scheduler
git status --short
```

Must be: nothing from both `ls`; `/c/Users/Bathrinath/Downloads/Clevermate-test/web`; `337dcff`; "code is right"; exactly one file, `web/server/lib/weeklyChangePage.test.ts`; nothing from `git status`. Anything else: stop and tell Bathri (the owner).

## 2. The tests

One after the other, in the same terminal. The last line of each log is its exit code.

```bash
time npx tsx --test server/lib/weeklyChangePage.test.ts server/lib/weeklyChangeRoutes.test.ts server/lib/weeklyPlanPage.test.ts > "$T/new.log" 2>&1; echo "new, exit code: $?" | tee -a "$T/new.log"; grep -E "^(#|ℹ) (tests|pass|fail|skipped)" "$T/new.log"
time npx tsx --test server/lib/*.test.ts > "$T/unit.log" 2>&1; echo "unit, exit code: $?" | tee -a "$T/unit.log"; grep -E "^(#|ℹ) (tests|pass|fail|skipped)" "$T/unit.log"
time npm run lint > "$T/lint.log" 2>&1; echo "types, exit code: $?" | tee -a "$T/lint.log"
```

Must come out: exit code 0 three times; **61** passed, then **609** passed; nothing failed, nothing skipped.

## 3. The report

```bash
tail -n +1 "$T"/*.log > /c/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_LOG_RUN21.txt
git status --short
```

`git status` must print nothing. The report: `/c/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_REPORT_2027-01-02_RUN21.md`, with the commit, one row for each of the three commands (exit code, passed, failed, skipped, time, `passed` or `failed`), and each failure complete. Everything passed: `rm -rf "$TEMP/clevermate-run21"`. Tell Bathri in three lines: what passed, what failed, where the report is.

# Test run 17 for Gemini, 2027-01-02: the two things run 16 left open

About 25 minutes, nearly all of it waiting. **Only after run 16 is completely finished** (section 2 checks that its log is there and its test database is stopped; if you did not do run 16 yourself, ask Bathri whether it is finished). Same code, same computer, same rules. Two parts:

- **Part A, the golden snapshot.** In run 16 it ended twice without comparing anything: Windows could not start its helper programs (code 3221225794), most likely because the terminal was closed in the middle. That is no failure of the app, but also no proof. This run must give a real result.
- **Part B, five new security checks** that need a running app. The app runs here on a made-up academy in the memory of this computer (the "stand-in"). Nobody has tried these steps before: when one does not work as written, write down what you saw and go on, repair nothing.

## 1. Rules

All rules of run 16 count here too (`docs/GEMINI_TESTS_2027-01-02_RUN16.md`, section 1; read them again), with these differences:

1. Rule 3 there forbids `python -m bench.…`. Here exactly the two lines of section 3, "Only when it died or was cut off", are allowed, as they stand. **Never add `--record` or `--update`.**
2. Rule 3 there forbids the live security test. Here it is allowed **only** as the one line of section 4, in the folder `Clevermate-forms/web`, with everything in front of it. Without that it could use real keys. Never run it in the folder `Clevermate`.
3. **The terminal of a running test stays open until its exit line is in the log.** Do not stop it, do not close it, do not wait for it with a time limit of your own. Nothing new in the log for some minutes is normal.
4. Where those rules say "section 8", they mean section 5 of this file and the two RUN17 names in it. The report and the log of run 16 are there already: that is right, do not stop for them and write nothing into them. Rule 7 there is only about `GEMINI_REPORT_2027-01-02_RUN17.md`.
5. Rule 5 there says never two commands at the same time. Here the app of section 4 (terminal 1) stays open beside its checks (terminal 2). Nothing else runs at the same time.
6. Rule 6 there allows `passed` only with exit code 0. For the five checks of section 4 that does not count: there only the ✅ or ❌ on the line of the check decides.

## 2. Start

```bash
ls /c/Users/Bathrinath/Downloads/Clevermate/docs/fixes | grep -E "LOG_RUN16|RUN17"
export T="$TEMP/clevermate-gemini-0102-run17"; mkdir -p "$T"; ls "$T"
cd /c/Users/Bathrinath/Downloads/Clevermate-forms; pwd
git branch --show-current
git rev-parse --short HEAD
git merge-base --is-ancestor 47d9807 HEAD && git diff --quiet 47d9807 -- scheduler web && echo "code is right"
git status --short
ls -a web | grep -x ".env"
python -c "import psutil; print(round(psutil.virtual_memory().available/2**30,1), 'GB memory free')"
netstat -ano | grep LISTEN | grep -E ":(3300|3301|3302|3303|55432) "
```

Must be: only `GEMINI_LOG_RUN16.txt` from the first line, nothing from `ls "$T"`; `/c/Users/Bathrinath/Downloads/Clevermate-forms`; `forms-no-overwrite`; a short commit number (any, it goes into the report); `code is right`; nothing from `git status`; nothing from the line with `.env`; at least 4 GB; nothing from `netstat`. Anything else: stop and tell Bathri.

Now make the report file `/c/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_REPORT_2027-01-02_RUN17.md` and write each result into it right after the step.

## 3. Part A: the golden snapshot (about 5 minutes, alone on the computer)

In a terminal of its own, the whole block:

```bash
export T="$TEMP/clevermate-gemini-0102-run17"; cd /c/Users/Bathrinath/Downloads/Clevermate-forms/scheduler; pwd
time timeout 1800 python -m pytest -q -rfEs --tb=short -p no:cacheprovider --basetemp="$T/bt" tests/test_golden_snapshot.py > "$T/golden.log" 2>&1; echo "golden, exit code: $?" | tee -a "$T/golden.log"; tail -3 "$T/golden.log"
```

Must come out: exit code 0 and `4 passed`. Wait for the exit line (no exit line and the terminal is still busy = it is still running). A memory message goes first (rule 5 of run 16). Then take the **first** point that fits:

1. **Exit code 0 and `4 passed`:** `passed`. Go to section 4.
2. **It died:** the log says `3221225794`, or `RuntimeError: … failed:` with nothing behind it; or the exit code is 124; or there is no exit line and the terminal is closed or waits for a new command. Write `not finished` for this test, also when the log says "the engine's answers changed" (that is only the fixed text of the test). Then "Only when it died or was cut off" below.
3. **Stopped by the clock:** `grep -c "stopped by the clock" "$T/golden.log"` prints 1 or more. The computer was busy, this run cannot be judged, also when two different numbers stand there. Copy the block of the failed test, ask Bathri to close other programs, wait for the answer, then the whole block above once more with `golden2.log` in all places. The clock again: `not proven`, go to section 4.
4. **Cut off:** the block of the failed test has no line `… of … answers identical` (the test keeps only the end of a long text). Copy the block, write `not finished`, then "Only when it died or was cut off".
5. **Anything else:** exit code 0 with fewer than 4 passed = `not proven`. Otherwise it is a real difference: no second run, copy the whole block of the failed test, write `failed`, go to section 4.

**Only when it died or was cut off:** the same comparison without pytest, one helper program at a time, about 10 minutes. The whole block in one terminal:

```bash
export T="$TEMP/clevermate-gemini-0102-run17"; cd /c/Users/Bathrinath/Downloads/Clevermate-forms/scheduler; pwd
time PYTHONIOENCODING=utf-8 python -m bench.golden_snapshot --config current --workers 1 > "$T/golden-current.log" 2>&1; echo "golden current, exit code: $?" | tee -a "$T/golden-current.log"; tail -4 "$T/golden-current.log"
time PYTHONIOENCODING=utf-8 python -m bench.golden_snapshot --config before --only build_v1 --workers 1 > "$T/golden-before.log" 2>&1; echo "golden before, exit code: $?" | tee -a "$T/golden-before.log"; tail -4 "$T/golden-before.log"
grep -c "stopped by the clock" "$T/golden-current.log" "$T/golden-before.log"
grep "answers identical" "$T/golden-current.log" "$T/golden-before.log"
```

Each of the two gets a row of its own; the row of the test above stays as it is. For each, the first that fits:
- "stopped by the clock" 1 or more: `not proven`.
- No line `answers identical`: `not finished`, copy the last 20 lines.
- Two different numbers in that line: `failed`, copy that line and everything below it.
- Exit code 0 and the same number twice: `passed`, copy that line.

No further run. Go to section 4.

## 4. Part B: five security checks (about 15 minutes)

**Terminal 1, the app.** Leave it open until section 5:

```bash
export T="$TEMP/clevermate-gemini-0102-run17"; cd /c/Users/Bathrinath/Downloads/Clevermate-forms/web; pwd
npx tsx scripts/stand-in.ts 2>&1 | tee "$T/stand-in.log"
```

Wait for `Guard on: .env is not read, only this computer can be reached.` **and** `Clevermate running at http://localhost:3300` (other words may stand before and behind them). Both there: wait one more minute before you start terminal 2, because the app tidies up once by itself about 30 seconds after its start. Not both there after 5 minutes: this part is `blocked`, copy the output, go to section 5.

**Terminal 2, the checks.** The second line is one single line, with everything in front of `npx`:

```bash
export T="$TEMP/clevermate-gemini-0102-run17"; cd /c/Users/Bathrinath/Downloads/Clevermate-forms/web; pwd
time SUPABASE_URL=http://127.0.0.1:3301 VITE_SUPABASE_URL=http://127.0.0.1:3301 VITE_SUPABASE_ANON_KEY=stand-in-anon-key SUPABASE_SERVICE_ROLE_KEY=stand-in-service-key TEST_API_BASE=http://localhost:3300 TEST_DELETE_PIN= npx tsx scripts/test-security.ts > "$T/security-live.log" 2>&1; echo "security live, exit code: $?" | tee -a "$T/security-live.log"
grep -nE "Coach A can change own class|A class changed by somebody else meanwhile|Coach B cannot change Coach A's class|A visitor cannot change a class|A Coach is refused saving a batch" "$T/security-live.log"
grep -nE "passed, |💥|❌" "$T/security-live.log"
```

It asks for more than 120 answers a minute, so the app makes it wait again and again: 5 to 15 minutes, with long pauses at "4b". Only here you may stop it yourself: no exit line 40 minutes after the start, then Ctrl+C in terminal 2. Checks that already have a line with ✅ or ❌ keep their word; the others are `not finished`.

**What counts: the lines of the first `grep` with `✅` or `❌`, one for each of the five checks.** Write five rows into the table: `passed` (✅), `failed` (❌; copy the line), `not run` (the exit line is there, but the check has no line with a mark). A name without a mark comes only from the list `Failed:` at the end: ignore it.

**The exit code is 1 and there are `❌` lines: that is expected here,** because the stand-in accepts every password, keeps no files and knows no deletion PIN. Copy **every** `❌` line and every `💥` line with the line below it into the report, do not judge them: Claude compares them one by one.

Do not run it again, with one exception: the exit line is there and fewer than five checks have a mark. Then open `http://127.0.0.1:3301/__stop`, wait until terminal 1 has ended, type there `npx tsx scripts/stand-in.ts 2>&1 | tee "$T/stand-in2.log"`, wait for its two lines and one more minute, and type the long line and both `grep` lines once more with `security-live2.log` in all places. Write down both runs. Still missing: `not run`. A memory message: rule 5 of run 16 first.

## 5. End and report

1. Open `http://127.0.0.1:3301/__stop` (or `curl -s http://127.0.0.1:3301/__stop`): terminal 1 ends by itself (`The app has stopped (null).` is normal). Not ended after a minute: Ctrl+C in terminal 1.
2. `netstat -ano | grep LISTEN | grep -E ":(3300|3301|3302|3303) "` must print nothing. Still a line: write it down and tell Bathri, stop no process yourself.
3. Copy the logs:

   ```bash
   export T="$TEMP/clevermate-gemini-0102-run17"
   tail -n +1 "$T"/*.log > /c/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_LOG_RUN17.txt
   git -C /c/Users/Bathrinath/Downloads/Clevermate-forms status --short
   ```

   The last line must print nothing; if it prints something: copy it into the report, change nothing.
4. The report holds: the commit and the free memory; one table with a row for each command of section 3 (exit code, passed, failed, skipped, time, one word of rule 6 of run 16), one for the security command (exit code, the numbers of its line `… passed, … failed`, time, and as the word: `see the five checks`), and one for each of the five checks (only the word, `-` for the rest); the copied lines; "Anything strange", also small things. Keep the folder `$T`.

Tell Bathri in three lines what passed, what failed and where the report is.

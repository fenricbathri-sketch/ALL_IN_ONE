# Test run 10 for Gemini, 2026-12-31: the corrections of run 9 (F01 to F07)

About 45 to 60 minutes. Claude corrected your seven findings and the small remarks of your section 8. **None of the automatic tests has been run with the new code.** Claude looked at the pages once in the practice app; now they need a second pair of eyes.

## 1. Rules

1. Repair, change and commit nothing. New files only: the report, the log and the pictures (section 6). Your own scripts go into `$T`, never into the repository.
2. Never run `git commit`, `push`, `checkout`, `switch`, `reset`, `restore`, `stash`, `clean` or `pull`. Never use `--record` or `--update`.
3. Touch no real database and never the live site: no `npm run dev`, `db:migrate`, `test:security`, `repair:engine-sync`, `check:integrity`, `test:lifecycle-timing`. In the browser only the practice app, ports 3300 and 3301 of this computer.
4. Do not open `.env` files, `.ssh`, or anything in `legacy/`.
5. One heavy command at a time. "Segmentation fault", "paging file is too small", "out of memory" = the computer: ask Bathri to close other programs, then repeat. Never close programs yourself.
6. Write each result into the report right after the step, only what you really saw: `passed`, `failed`, `blocked` (say why), `not run` (say why).
7. Before you call something a mistake, do it a second time and write how often it happened (for example 2 of 2).
8. Names of your test records start with `zz_test_`.

## 2. Start

```bash
cd /c/Users/Bathrinath/Downloads/Clevermate
export T="$TEMP/clevermate-gemini-1231-run10"; mkdir -p "$T" docs/fixes/GEMINI_PICTURES_RUN10
git branch --show-current; git rev-parse --short HEAD
git merge-base --is-ancestor 6156de9 HEAD && git diff --quiet 6156de9 -- scheduler web && echo "code is right"
git status --short scheduler web
python -c "import psutil; print(round(psutil.virtual_memory().available/2**30,1), 'GB memory free')"
netstat -ano | grep LISTEN | grep -E ":330[01] "
```

Must be: `absolute-week`; `code is right`; nothing from `git status`; at least 4 GB; nothing from `netstat`. Anything else: stop and tell Bathri. In a new terminal repeat the lines with `cd` and `export T`.

## 3. The automatic tests (about 20 minutes)

All in `web/`, one after the other:

```bash
cd /c/Users/Bathrinath/Downloads/Clevermate/web
npm run lint > "$T/lint.log" 2>&1; echo "types, exit code: $?"
npx tsx --test server/lib/run9Fixes.test.ts > "$T/new1.log" 2>&1; echo "new 1, exit code: $?"; grep -E "^(#|ℹ) (tests|pass|fail|skipped)" "$T/new1.log"
npx tsx --test scripts/db/noSilentOverwrite.test.ts > "$T/new2.log" 2>&1; echo "new 2, exit code: $?"; grep -E "^(#|ℹ) (tests|pass|fail|skipped)" "$T/new2.log"
npx tsx scripts/security-offline.ts > "$T/security.log" 2>&1; echo "security, exit code: $?"; tail -2 "$T/security.log"
npx tsx --test server/lib/*.test.ts > "$T/unit.log" 2>&1; echo "unit, exit code: $?"; grep -E "^(#|ℹ) (tests|pass|fail|skipped)" "$T/unit.log"
npm run check:contrast > "$T/contrast.log" 2>&1; echo "contrast, exit code: $?"
npm run build > "$T/build.log" 2>&1; echo "build, exit code: $?"; tail -3 "$T/build.log"
```

Then the database tests, in three parts, one after the other:

```bash
for n in 1 2 3; do npx tsx --test --test-concurrency=2 --test-shard=$n/3 scripts/db/*.test.ts > "$T/db$n.log" 2>&1; echo "part $n, exit code: $?"; grep -E "^(#|ℹ) (tests|pass|fail|skipped)" "$T/db$n.log"; done
```

Must come out everywhere: exit code 0 and `fail 0`. `new 1` has 8 tests and `new 2` has 7. A part with `tests 0` has failed. When something fails: that file alone once more (`npx tsx --test <file>`), and both results into the report, with the lines that begin with `not ok` or `✖` and the message under them. No engine test is needed: the engine did not change.

## 4. The practice app

In a terminal of its own; leave it open until the end:

```bash
cd /c/Users/Bathrinath/Downloads/Clevermate/web && npx tsx scripts/stand-in.ts 2>&1 | tee "$T/standin.log"
```

Wait for `Clevermate running` (up to 2 minutes), then open `http://localhost:3300`. Sign-in: `zz_owner`, `zz_admin`, `zz_coach`; password: any 8 characters or more. It has made-up people only. **Status 429 = more than 120 requests in a minute, both people together**: wait a minute, go slower; it is not a mistake of the app. "Scheduler is waking up" is not a mistake either: the practice app has no real engine.

**Two people** = two separate browser contexts (an incognito window, or `browser.newContext()`), one as `zz_owner` (A), one as `zz_admin` (B). First add the student `zz_test_two` (Level 1, Group, Evening).

## 5. The steps in the browser

| Nr | Do this | Must come out |
|---|---|---|
| 1 (F01) | A and B both open Students → Edit `zz_test_two`. A changes the chess.com ID and saves. Then B, in the form that was open all the time, changes the lichess ID and saves | Both values are there afterwards |
| 2 (F01) | Both open Edit again. A changes the chess.com ID and saves; B changes the chess.com ID to something else and the lichess ID too, and saves | B: nothing is saved, a yellow box shows both values |
| 3 (F01) | B: `Use theirs`, then Save changes | A's chess.com ID and B's lichess ID are saved |
| 4 (F01) | Same as 2 with Weekly availability (A: `Sunday …`; B: `Clear`, then `Sunday …`). B: `Keep mine`, then Save changes | B's availability is saved, no second yellow box |
| 5 (F01) | Same with "Preferred times" (first choice) | B: "Someone else saved other preferred times"; `Show theirs` shows A's; after a new choice B can save |
| 6 (F01) | Edit, change nothing, Save changes | "Nothing was changed for …" |
| 7 | Edit: "Classes start from" before the Joining date, save; then correct it | "Not before the joining date."; the message goes away with the correction |
| 8 (F02) | Coaches → the calendar button of ZZ COACH ("View / assign classes") → Schedule Class. Press Escape at once | It closes without a question |
| 9 (F02) | The same, type a homework, Escape; then Escape again; then click outside the box | First "Close without saving?"; the second Escape goes back to the form, the text is still there; the click asks again |
| 10 (F02) | In the student field type a letter so that the list is open, Escape | Only the list closes |
| 11 (F02) | Fill in everything (a student, `Other – describe it` with a topic), 19:00 to 18:00, save. Then 19:00 to 20:00. Then edit it to end at 18:30 | Refused; saved; refused |
| 12 (F02) | 23:30 to 00:30 | Saved (over midnight is allowed up to 3 hours) |
| 13 (F03) | Student profile → change the preference time, with a temporary change. Watch the message at the bottom right and the page `/audit` | Words like "Mon–Sat 5:00 PM–9:00 PM", nowhere `[object Object]` |
| 14 (F03) | Add student: save the empty form, then press `Evening 5:00 PM–9:00 PM` | "Set at least one day with a time window." goes away |
| 15 (F04) | `/batches` | `New batch` is off, beside it "New batch opens as soon as the scheduler is awake." |
| 16 (F05) | B on `/today`, card Class quota; A adds a student. Move the mouse in B's window | The number of students goes up within 12 seconds |
| 17 (F05) | B on Settings → Academy configuration → Monthly classes; open `http://127.0.0.1:3301/__settings?monthly_quota=10` in another window | The number changes by itself within 12 seconds |
| 18 (F05) | The same, but first type another number in B and do not save; then `…monthly_quota=9` | B's number stays, a yellow box says that somebody else saved; `Load the newest version` shows 9 |
| 19 (F05) | With Playwright: answer the first `**/api/attendance/quota*` after a change with 429, the next ones normally (B on `/today`, A adds a student) | The number is right within 20 seconds. Before, it stayed old for ever |
| 20 (F05) | Three times each, with the mouse moving: Coaches (A sets a coach inactive) and Absolute Schedule (`…/__settings?class_minutes=90`, then 60) | Seconds until B shows it; up to 12 is right for Coaches. Absolute Schedule also has to search first: only write the seconds down |
| 21 (F06) | Add and Edit student at 1440, 768 and 390 wide | No text is cut off in Student ID, Time zone, Level, Batch type |
| 22 (F06) | `zz_coach`: My classes → Log a class | "Syllabus covered" is there once |
| 23 (F07) | `/settings/engine`, `/settings/academy-config`, `/schedule/attention` at 1440, 768 and 390, light and dark | 1440 and 768: no tab is cut off. 390: one row to swipe, the chosen tab is in sight right after loading |
| 24 | A side panel (Edit student) is open while a message comes in, at 1440 and 390 | The message does not cover Save changes |
| 25 | Approvals → Record attendance directly: pick a student, choose another date, then `Today` | The student stays on the list |
| 26 | Attendance & quota: set one student's quota, empty the box, save | Refused; not saved as 0 |
| 27 | Schedule, the row with the month | The arrows are called "One month earlier" and "One month later" (aria-label) |
| 28 | Student profile → Breaks & level | Level and Reason have a `*` |
| 29 | Edit student: Escape at once. Again, type something, Escape, Escape. Then `Cancel` | Closes; asks "Close without saving?" and goes back to the form with the text; Cancel closes without a question |
| 30 | With Playwright: answer every GET of `**/time-preferences` with 503 and open Edit student; then let them through and press `Try again` | "The preferred times could not be loaded, so they can’t be changed now."; then the fields come |
| 31 (F01) | Contacts: B opens a student (click the row). A renames that student in Students → Edit. B adds only an e-mail and saves | The new name stays and the e-mail is saved |
| 32 | Coaches → a coach's contact in Contacts: change only the phone number, save, open again | Saved; everything else is as before |

Take a picture of steps 2, 5, 9, 11, 13, 15, 18, 23 (1440 and 390) and 24, and of everything that is wrong. **Always look at:** red errors in the browser console, failed requests (address and status), text that is cut off or lies over other text.

**End:** open `http://127.0.0.1:3301/__stop`.

## 6. The report

```bash
tail -n +1 "$T"/*.log > /c/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_LOG_RUN10.txt
```

Write `docs/fixes/GEMINI_REPORT_2026-12-31_RUN10.md`: the commit and the free memory; a table of section 3 (command, passed, failed, skipped, time); a table of section 5 (number, result, what you saw, picture); every failure with exact steps, expected, seen, how often; "Anything strange", also small things. Pictures into `docs/fixes/GEMINI_PICTURES_RUN10/`.

At the end `git -C /c/Users/Bathrinath/Downloads/Clevermate status --short scheduler web` must print nothing. Remove only your own folder `$T`, but keep it when something failed. Tell Bathri in three lines what passed, what failed and where the report is.

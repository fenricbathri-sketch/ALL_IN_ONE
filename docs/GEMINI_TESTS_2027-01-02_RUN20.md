# Test run 20, 2027-01-02: the buttons that change the fixed week (step L4b)

For the tester, ChatGPT "Astra 6.3". Sections 3 and 4: about 6 minutes. Section 5: the browser, the longer part. This run decides whether the change may go live.

**What was built.** In Schedule → Action Center → **Absolute Schedule** a proposal can now be taken over as "Your fixed week", and each class and each student in it can be changed below the heatmap. Each change is checked before it is saved, and can be taken back. The fixed week is only a plan so far: no month follows it, and no other page shows it. **That is right, no failure.** 28 tests are new and **have never been run**.

**Two folders.** You test in `C:\Users\Bathrinath\Downloads\Clevermate-test`. This file is in `C:\Users\Bathrinath\Downloads\Clevermate\docs`; the report and the log go into its folder `fixes`. Never run a test in the folder `Clevermate`.

## 1. Rules

1. Only test. Repair, change and commit nothing. New files: only the report, the log and the pictures (section 6), the folder `$T`, and what `npm run build` and the stand-in write by themselves.
2. Never run `git commit`, `push`, `checkout`, `switch`, `reset`, `restore`, `stash`, `clean` or `pull`.
3. Never touch a real database or the live site: no `npm run dev`, `db:migrate`, `db:migrate:dry`, `test:security`, `repair:engine-sync`, `check:integrity`. In the browser only `http://localhost:3300` and `http://127.0.0.1:3301`.
4. Do not open `.env` files, `.ssh`, or anything in `legacy/`. Install nothing.
5. Git Bash, one command after the other; only the stand-in of section 5 stays open beside the browser. "Segmentation fault", "paging file is too small", "Zone Allocation failed", "out of memory" = the computer, not the app: ask Bathri (the owner) to close other programs, wait for the answer, repeat that command once with `b` in the log name. Again the same: `blocked`, go on. Never close programs yourself.
6. Write each result into the report right after the step, only what you really saw:
   - `passed`: a command: exit code 0, nothing failed, nothing skipped, the number given here. A browser row: you saw every single thing under "Must be".
   - `not proven`: no failure, but another number of tests, or one thing you could not see. `failed`, `blocked` (why), `not run` (why).
7. Only one tester at a time: if the report of section 6 is there already and you did not write it, stop and tell Bathri.
8. Something fails: no second run (except rule 5, and a mistake in your own browser script, section 5), no repair. Copy the whole block of the failed test and go on. A failure of a new test can be a mistake in the test: do not judge it.

## 2. Start

```bash
ls /c/Users/Bathrinath/Downloads/Clevermate/docs/fixes | grep RUN20
export T="$TEMP/clevermate-run20"; mkdir -p "$T"; ls "$T"
cd /c/Users/Bathrinath/Downloads/Clevermate-test; pwd; git rev-parse --short HEAD
git merge-base --is-ancestor fc050b2 HEAD && git diff --quiet fc050b2 -- scheduler web && echo "code is right"
git diff --quiet a3dad9b -- scheduler web/supabase web/scripts && echo "engine and database are those of run 19"
git status --short
python -c "import psutil; print(round(psutil.virtual_memory().available/2**30,1), 'GB memory free')"
netstat -ano | grep LISTEN | grep -E ":(3300|3301|3302|3303) "
```

Must be: nothing from both `ls`; `/c/Users/Bathrinath/Downloads/Clevermate-test`; a commit number (into the report); both sentences; nothing from `git status`; at least 4 GB; nothing from `netstat`. Anything else: stop and tell Bathri. All right: make the report file now.

**Now, and again first in every new terminal:**

```bash
export T="$TEMP/clevermate-run20"; cd /c/Users/Bathrinath/Downloads/Clevermate-test/web; echo "$T"; pwd
```

One command = one whole line with everything after each `;`. The last line of each log is its exit code; no such line = still running.

## 3. The new tests (about 10 seconds)

```bash
time npx tsx --test server/lib/weeklyChangePage.test.ts server/lib/weeklyChangeRoutes.test.ts server/lib/weeklyPlanPage.test.ts > "$T/new.log" 2>&1; echo "new, exit code: $?" | tee -a "$T/new.log"; grep -E "^(#|ℹ) (tests|pass|fail|skipped)" "$T/new.log"
```

Must come out: exit code 0, **61** passed (25 + 17 + 19), nothing failed, nothing skipped. Go on in any case.

## 4. The whole web app (about 5 minutes)

```bash
time npm run lint > "$T/lint.log" 2>&1; echo "types, exit code: $?" | tee -a "$T/lint.log"
time npx tsx scripts/security-offline.ts > "$T/security.log" 2>&1; echo "security, exit code: $?" | tee -a "$T/security.log"; tail -3 "$T/security.log"
time npx tsx --test server/lib/*.test.ts > "$T/unit.log" 2>&1; echo "unit, exit code: $?" | tee -a "$T/unit.log"; grep -E "^(#|ℹ) (tests|pass|fail|skipped)" "$T/unit.log"
time npx tsx --test --test-concurrency=3 --test-shard=1/3 scripts/db/*.test.ts > "$T/db1.log" 2>&1; echo "database 1, exit code: $?" | tee -a "$T/db1.log"; grep -E "^(#|ℹ) (tests|pass|fail|skipped)" "$T/db1.log"
time npx tsx --test --test-concurrency=3 --test-shard=2/3 scripts/db/*.test.ts > "$T/db2.log" 2>&1; echo "database 2, exit code: $?" | tee -a "$T/db2.log"; grep -E "^(#|ℹ) (tests|pass|fail|skipped)" "$T/db2.log"
time npx tsx --test --test-concurrency=3 --test-shard=3/3 scripts/db/*.test.ts > "$T/db3.log" 2>&1; echo "database 3, exit code: $?" | tee -a "$T/db3.log"; grep -E "^(#|ℹ) (tests|pass|fail|skipped)" "$T/db3.log"
time npm run check:contrast > "$T/contrast.log" 2>&1; echo "contrast, exit code: $?" | tee -a "$T/contrast.log"; tail -2 "$T/contrast.log"
time npm run build > "$T/build.log" 2>&1; echo "build, exit code: $?" | tee -a "$T/build.log"; tail -3 "$T/build.log"
```

Must come out: exit code 0 everywhere, nothing failed, nothing skipped; security **77**; unit **609**; the three database parts together **636** (a row of its own). The scheduling engine, the golden snapshot and the KPI gate are **not** run: nothing in `scheduler/` changed since run 19.

## 5. The browser

**The stand-in** is the whole app with a made-up academy in the memory of this computer. In a terminal of its own (first the line of section 2 for new terminals):

```bash
npx tsx scripts/stand-in.ts --engine 2>&1 | tee "$T/standin.log"
```

Wait for `The app: http://localhost:3300` (about one minute); the page not there yet: wait 10 seconds more and reload. It stays open until the end of section 5. If it stops by itself: write down the row, start it again with `standin2.log`; everything is empty then, so do row 1 again and go on with the row where it stopped (row 7: first row 6 again; row 10: first rows 2 and 3 again, only these must be in the list then; row 18: first row 17 again).

**Two windows at the same time,** each with a sign-in of its own (two browser contexts, not two tabs), 1440 × 1000: **A** = `zz_admin`, **B** = `zz_owner`. Password: any 8 characters or more, for example `standin-12345`. The app allows 120 requests a minute for each address: give each window its own, as below. "Too many requests" = wait one minute, no failure. Open the addresses with `:3301` in a page of their own, never in A or B: an open form would be lost.

```python
from playwright.sync_api import sync_playwright
U = 'http://localhost:3300/schedule/attention?section=weekly'
def window(browser, user, n):
    c = browser.new_context(extra_http_headers={'X-Forwarded-For': f'10.0.0.{n}'}, viewport={'width': 1440, 'height': 1000})
    p = c.new_page(); p.goto(U)
    p.locator('input').first.fill(user); p.locator('input[type=password]').fill('standin-12345')
    p.locator('button[type=submit]').click(); p.wait_for_timeout(5000); p.goto(U)
    return p
with sync_playwright() as x:
    b = x.chromium.launch()
    A, B = window(b, 'zz_admin', 2), window(b, 'zz_owner', 3)
    ...
```

Start a script with `PYTHONIOENCODING=utf-8 python "$T/name.py"`. Put your scripts into `$T`. Wait for a thing on the page, not for seconds. What was saved stays in the stand-in when a script ends; an open form and the place of a window do not. So do each row in one script, and rows 17 and 18 together in one. A mistake in your own script is no failure of the app: take back what the row has saved, correct the script, do the row again, and write that into the report.

**A window nobody uses asks for changes less often** (after one minute every 30 seconds, after 5 minutes only every 2 minutes). That is right. So move the mouse in the waiting window just before each Save or switch in the other one, in 5a and 5b: `B.mouse.move(700, 500); B.mouse.move(720, 520)`. That is no click.

**Where things are**
- **The heatmap** is a `table`; a box is `.wk-cell`, a day is a button in its head. A click shows the classes below, in `.wk-details`. Each class is an `article`; each student in it is a `.wk-row`.
- **Buttons of a class** (top right of its card): Add student, Change time or coach (a tournament: Change time), Delete class. **Of a student:** Weeks, Move, Delete, and the switch ON / OFF (`role=switch`). Above the list: **Add a class**. For a script: the full names begin with `Weeks: NAME`, `Move: NAME`, `Delete: NAME`, `Add a student`, `Change the class`, `Delete the class`; the switch is named `Fixed time of NAME, …`. If something speaks against ON, a form with the button "Switch on" opens instead: write the reason if it asks for one, press "Switch on". Right, no failure; write it into the report.
- **The form** is `form.wk-box`, fields Student, Day, Start, Class, Batch type, Coach, Minutes, Reason. Student: type the name, then click the line in the list (`li[role=option]`). Under the fields stands what the check says ("Checking…" first, about a second).
- **Save stays grey** as long as something is to be chosen, the check runs, or a **red** line stands there ("This does not fit"). A **yellow** line (warning sign) needs a text in the field **Reason**: write `zz_test_ agreed`. A grey line is only to know. Red lines: choose another day, start or coach (row 8: another student or class), until there is none. That is how it should work, no failure.
- A message (bottom right) says what was saved, with **Undo**, for 10 seconds. A second message "Absolute Schedule · …" comes in every window: also right.
- **Last changes** is a button above the heatmap, beside "Fixed week": a list of all changes, the newest first, each with its own Undo (`Undo: …`). "Fixed week" leads back to the heatmap; then click the box again. **Never press Undo at "Proposal taken over", except where row 18 says so:** the whole week would be gone.
- The search of the app finds another week each time, so this file cannot name the classes. Choose them as the row says, and write names, day and time into the report.

### 5a. Each change, seen in both windows

Both windows show the same box (row 2 on). Do the change in **A**. Measure the seconds from the click on Save (or the switch) until **B shows the new state by itself, without a reload and without a click** (row 1: "Your fixed week"; rows 3 and 4: gone from the old box). Limit: 30 seconds. After that you may click a box in B to see the rest. Then do what "Then" says; B must follow again (no time needed). "Undo" = in the message, or, when the message is gone already (10 seconds), the first line of "Last changes" that still has an Undo button. Both are right.

| Row | In A | Must be, in A at once and in B within 30 seconds | Then |
|---|---|---|---|
| 1 | Wait until "Use as the fixed week" can be pressed (up to a minute), press it, "Use it" | "Your fixed week"; buttons below the heatmap after a click on a box | keep |
| 2 | A box with a Squad or Group class (rows 2 to 9: Monday to Saturday, never a tournament): a student with "12 of 12", **Weeks**, take one week away, Save | other weeks beside the student, one class a month less ("11 of 12") | Undo |
| 3 | The same student, **Move** to a day on which they have no class, Start of your choice, Class "A new class", Save | gone from this box; the new box counts one class more | Undo |
| 4 | A class, **Change time or coach**: another day, Save | the class stands in the box of the new day | Undo |
| 5 | The same class: another coach of the list, best the one with the same name with or without "_ASSIST", not ZZ COACH, Save | the new coach in the card | Undo |
| 6 | A class with two students or more: one student, **Delete**; read the form, then Delete. Write down the name and the box | the form says "NAME: 12 → 8 of 12 classes a month" (or other numbers, the second one smaller); then gone from the list | **keep**, for row 7 |
| 7 | **Add a class** in the same box: the student of row 6, Class "A new class", Save. "Does it replace another time?" stays on "No, one more time". A red line about the coach: choose another coach (not ZZ COACH), not another day or start. "The week of this student is full" = the wrong student, take the one of row 6 | the student stands there again, in a class of their own | First Undo of this row, only then Undo of row 6, in "Last changes" |
| 8 | A class with a free seat, **Add student**: a student from "… not covered" (link at the top; write the name down, then click the box again), best of the same level. A yellow line is normal here: write the reason | two students or more in this class, seats one more | Undo |
| 9 | **Delete class**, Delete | the class is gone, the box counts one less ("·" = none) | Undo: the same class, coach and students again |
| 10 | Press **Last changes** in both windows. Look at the list, then in A: "Fixed week", a box, **Weeks** of one student, one week away, Save. B stays in the list | each change of rows 1 to 9 with time and person; taken back ones say "Taken back" and by whom. The new change comes into B's list without a reload | Undo of this change only |

### 5b. Things that must not go wrong

| Row | Do | Must be |
|---|---|---|
| 11 | In A: the day **Sunday**, a tournament with three students or more. Switch the **first** student OFF, wait for the message, then ON at the same place | OFF: this student stays in the **first row**, "off", the next row is unchanged. ON: as before. The switch never jumps back: read its `aria-checked` every 100 ms from the click until the message; it changes only once |
| 12 | A box with a class with **one** student: OFF. Then ON | OFF: the box counts one class less ("·" = none); the card **stays in its place** with the student "off". ON: as before |
| 13 | Two forms at once: in A open **Move** of a student, choose day, start and "A new class", and the reason if it asks. Save nothing. In B: **Weeks** of the **same** student in the same class, take one week away, Save | A says within 30 seconds "The week has changed while this was open. What you have chosen is still here.", Save is grey. Day and start in A are still yours (the field Reason is hidden now). "Look again": the check runs, the weeks in A are now B's, and your reason is there again if one is needed. Save works |
| 14 | In A open **Weeks** of a student, take one away, save nothing. In B **Delete** the same student from the same class | A: "The week has changed …"; after "Look again": "Somebody else has deleted this …", Save is grey. Cancel closes it |
| 15 | In A a student who is complete ("12 of 12"): **Add a class** in an empty box, choose this student | "The week of this student is full. Which time does the new one replace?"; Save stays grey until a time is chosen; then the check runs (a red or yellow line can still keep it grey, no failure). Cancel |
| 16 | The engine sleeps: open `http://127.0.0.1:3301/__engine?is=sleep`. In A switch a student OFF, then **Move** of another student with all fields chosen | OFF works. The form says "The scheduling engine is waking up. The check starts by itself." Within 30 seconds after that open `…/__engine?is=ok`: within 10 seconds the check is there without a click (after a minute the form stops asking and shows "Check again": right, but then the row is `not proven`). Cancel |
| 17 | Move the mouse in A and B, then open `http://127.0.0.1:3301/__settings?monthly_quota=8`. Wait up to a minute, and move the mouse in B every few seconds while you wait | The classes of the fixed week stay as they are. Only the numbers change ("12 of 8" in red, almost nobody covered): right, the quota is lower now. A line comes by itself: "There is a newer proposal: … of … students covered …". "Look at it": the proposal **without** any change button. Stay there in B for row 18 |
| 18 | In B "Replace the fixed week", do **not** confirm yet. In A switch one student OFF. Now in B press "Replace" | B: "The fixed week was not saved", A's student is still off. Once more "Replace the fixed week" and "Replace": "This is the fixed week now." "Undo" in the message (gone already: in "Last changes" the **top** "Proposal taken over", never the older one): the week of A is back |
| 19 | A third window, `zz_coach` (address 10.0.0.4), opens the same address | "Page not found … not available for your account", no heatmap, and nothing of the Schedule in the menu |
| 20 | A at 390 × 844, then 768 × 1000, light and dark (button with the palette at the top right, or `document.documentElement.setAttribute('data-theme','dark')`): open **Move** in a class and choose a time with a yellow line | No sideways scrolling of the page, nothing cut off, everything can be read, Save and Cancel can be reached. Four pictures |

**In all rows:** an empty page, an answer 500, or a red message that is not named here makes the row `failed`. The red lines under the fields of a form (see "Save stays grey") do not count. Other errors in the browser console: under "Anything strange", with the row; "Failed to load resource" with 409 or 503 in rows 13 to 18 is right.

**End:** open `http://127.0.0.1:3301/__stop`. After half a minute the `netstat` line of section 2 must print nothing. Still a line: write it down and tell Bathri, stop no process yourself.

## 6. The report

```bash
export T="$TEMP/clevermate-run20"
tail -n +1 "$T"/*.log > /c/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_LOG_RUN20.txt
```

The report: `/c/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_REPORT_2027-01-02_RUN20.md`. Pictures, of failures and of row 20: `/c/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_RUN20/`. In the report:
1. Commit and free memory.
2. Sections 3 and 4: one row for each command: exit code, passed, failed, skipped, time, one word of rule 6. Below it the sum 636 with its three numbers.
3. Section 5a: 10 rows: what you chose, what you **saw**, the seconds until B had it, one word of rule 6. Section 5b: 10 rows: what you saw, one word.
4. Each failure complete: for a test its whole block, for the browser what you did, what you saw, a picture.
5. "Anything strange", also small things, and what was hard to understand or slow on the page.

At the end `git -C /c/Users/Bathrinath/Downloads/Clevermate-test status --short` must print nothing; if it prints something, copy it into the report and change nothing. When everything is `passed`: `rm -rf "$TEMP/clevermate-run20"`; otherwise keep that folder. Tell Bathri in three lines: what passed, what failed, where the report is.

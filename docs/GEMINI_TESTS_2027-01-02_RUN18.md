# Test run 18, 2027-01-02: Finish class keeps an Admin's correction (branch `finish-class-keeps`)

For the tester, ChatGPT "Astra 6.3". Section 3 and 4: about 10 minutes, mostly waiting. Section 5: the browser, the longer part. This run decides whether the change may go live.

**What was changed.** A coach presses "Finish class" and sends the class log (homework, note, topics, class type) and who attended; the request then waits for approval. An Admin may correct the class log meanwhile. New: when the coach sends the waiting request again, only what the coach really changed is saved, the Admin's correction stays. There is **no** question box in this form, on purpose. The ticked students are replaced by every send, as before.

**Two folders.** You test in `C:\Users\Bathrinath\Downloads\Clevermate-forms`. This file is in `C:\Users\Bathrinath\Downloads\Clevermate\docs`; the report and the log go into its folder `fixes`. Never run a test in the folder `Clevermate`: that is other code.

## 1. Rules

1. Only test. Repair, change and commit nothing. New files: only the report, the log and the pictures (section 6), the folder `$T`, and what `npm run build` and the stand-in write by themselves.
2. Never run `git commit`, `push`, `checkout`, `switch`, `reset`, `restore`, `stash`, `clean` or `pull`.
3. Never touch a real database or the live site: no `npm run dev`, `db:migrate`, `db:migrate:dry`, `test:security`, `repair:engine-sync`, `check:integrity`. In the browser only `http://localhost:3300` and `http://127.0.0.1:3301`.
4. Do not open `.env` files, `.ssh`, or anything in `legacy/`. Install nothing.
5. Git Bash, one command after the other; only the stand-in of section 5 stays open beside the browser. "Segmentation fault", "paging file is too small", "Zone Allocation failed", "out of memory" = the computer, not the app: ask Bathri (the owner) to close other programs, wait for the answer, repeat that command once with `b` in the log name (`db2b.log`, in all places of the line). Again the same: `blocked`, go on. Never close programs yourself.
6. Write each result into the report right after the step, only what you really saw: `passed` (exit code 0, nothing failed, nothing skipped), `failed`, `blocked` (why), `not run` (why), `not proven`. Never "passed" for something you did not see.
7. Only one tester at a time: if the report of section 6 is there already and you did not write it, stop and tell Bathri.
8. Something fails: no second run (except rule 5), no repair. Copy the whole block of the failed test (what was expected, what came) and go on. The tests of section 3 are new, a failure can be a mistake in the test: do not judge it.

## 2. Start

```bash
ls /c/Users/Bathrinath/Downloads/Clevermate/docs/fixes | grep RUN18
export T="$TEMP/clevermate-run18"; mkdir -p "$T"; ls "$T"
cd /c/Users/Bathrinath/Downloads/Clevermate-forms; pwd
git branch --show-current; git rev-parse --short HEAD
git merge-base --is-ancestor 0a08f70 HEAD && git diff --quiet 0a08f70 -- scheduler web && echo "code is right"
git status --short
python -c "import psutil; print(round(psutil.virtual_memory().available/2**30,1), 'GB memory free')"
netstat -ano | grep LISTEN | grep -E ":(3300|3301|3302|3303) "
```

Must be: nothing from both `ls`; `/c/Users/Bathrinath/Downloads/Clevermate-forms`; `finish-class-keeps`; a commit number (into the report); `code is right`; nothing from `git status`; at least 4 GB; nothing from `netstat`. Anything else: stop and tell Bathri. All right: make the report file now.

**In every new terminal first:**

```bash
export T="$TEMP/clevermate-run18"; cd /c/Users/Bathrinath/Downloads/Clevermate-forms/web; echo "$T"; pwd
```

One command = one whole line with everything after each `;`. Never split a line, or the exit code is wrong. The last line of each log is its exit code; no such line = still running, wait.

## 3. The new tests

```bash
time npx tsx --test scripts/db/finishClassKeeps.test.ts > "$T/keeps.log" 2>&1; echo "keeps, exit code: $?" | tee -a "$T/keeps.log"; grep -E "^(#|ℹ) (tests|pass|fail|skipped)" "$T/keeps.log"
time npx tsx --test server/lib/editRequest.test.ts > "$T/edit.log" 2>&1; echo "edit, exit code: $?" | tee -a "$T/edit.log"; grep -E "^(#|ℹ) (tests|pass|fail|skipped)" "$T/edit.log"
```

Must come out: exit code 0, **8** and **4** passed, `fail 0`, `skipped 0`. Go on with section 4 in any case.

## 4. The whole web app

```bash
time npm run lint > "$T/lint.log" 2>&1; echo "types, exit code: $?" | tee -a "$T/lint.log"
time npx tsx scripts/security-offline.ts > "$T/security.log" 2>&1; echo "security, exit code: $?" | tee -a "$T/security.log"; tail -3 "$T/security.log"
time npx tsx --test server/lib/*.test.ts > "$T/unit.log" 2>&1; echo "unit, exit code: $?" | tee -a "$T/unit.log"; grep -E "^(#|ℹ) (tests|pass|fail|skipped)" "$T/unit.log"
time npx tsx --test --test-concurrency=3 --test-shard=1/3 scripts/db/*.test.ts > "$T/db1.log" 2>&1; echo "database 1, exit code: $?" | tee -a "$T/db1.log"; grep -E "^(#|ℹ) (tests|pass|fail|skipped)" "$T/db1.log"
time npx tsx --test --test-concurrency=3 --test-shard=2/3 scripts/db/*.test.ts > "$T/db2.log" 2>&1; echo "database 2, exit code: $?" | tee -a "$T/db2.log"; grep -E "^(#|ℹ) (tests|pass|fail|skipped)" "$T/db2.log"
time npx tsx --test --test-concurrency=3 --test-shard=3/3 scripts/db/*.test.ts > "$T/db3.log" 2>&1; echo "database 3, exit code: $?" | tee -a "$T/db3.log"; grep -E "^(#|ℹ) (tests|pass|fail|skipped)" "$T/db3.log"
time npm run check:contrast > "$T/contrast.log" 2>&1; echo "contrast, exit code: $?" | tee -a "$T/contrast.log"; tail -2 "$T/contrast.log"
time npm run build > "$T/build.log" 2>&1; echo "build, exit code: $?" | tee -a "$T/build.log"; tail -3 "$T/build.log"
git status --short
```

Must come out: exit code 0 everywhere, `fail 0`, `skipped 0`; security `77 passed, 0 failed`; unit **566**; the three database parts together **612**. Fewer: `not proven`, write all numbers. The last command prints nothing.

The scheduling engine, its golden snapshot and the KPI gate are **not** run: nothing in `scheduler/` changed since runs 16 and 17.

## 5. The browser

**The stand-in** is the whole app with a made-up academy in the memory of this computer. In a terminal of its own (first the line of section 2 for new terminals):

```bash
npx tsx scripts/stand-in.ts --engine 2>&1 | tee "$T/standin.log"
```

Wait for the line `The app: http://localhost:3300`, about one minute. It stays open until the end of section 5. If you have to start it again, everything is empty again: begin the table you are in from its start.

**Three windows,** each with a sign-in of its own (separate browser profiles or contexts, not three tabs): **coach** = `zz_coach`, **admin** = `zz_admin`, **boss** = `zz_owner` (Super Admin). The password is any text of 8 characters or more, for example `standin-12345`. Page says "No access": Sign out, sign in again. The app allows 120 requests a minute for each address: with a script give each window an address of its own as below. "Too many requests" = wait one minute, no failure.

Use your own browser tool, or Python Playwright, which is installed here. A start that works (put your scripts into `$T`, never into the project):

```python
from playwright.sync_api import sync_playwright
import urllib.request
APP = 'http://localhost:3300'
def window(browser, user, n):
    c = browser.new_context(extra_http_headers={'X-Forwarded-For': f'10.0.0.{n}'}, viewport={'width': 1280, 'height': 900})
    p = c.new_page(); p.goto(APP)
    p.locator('input').first.fill(user); p.locator('input[type=password]').fill('standin-12345')
    p.locator('button[type=submit]').click(); p.wait_for_timeout(5000)
    return p
with sync_playwright() as x:
    b = x.chromium.launch()
    coach, admin, boss = window(b, 'zz_coach', 2), window(b, 'zz_admin', 3), window(b, 'zz_owner', 4)
    urllib.request.urlopen('http://127.0.0.1:3301/__class?start=09:00')   # a class of today for the coach
    ...
```

**Where things are**
- A class for the coach: open `http://127.0.0.1:3301/__class?start=09:00`. It appears on the coach's page `/today` under "My classes today" as `zz Class 09:00` with three students and the button **Finish class** (later **Edit**). Another time = another class. Reload the coach's page after it.
- In that form: Homework `#fc-hw`, note `#fc-notes`, class type `#fc-type`, a topic = click its name in the list, for example "Board setup". The button at the bottom is **Submit (number of ticked students)**.
- The Admin corrects: `/coaches` → tab **Classes** → the pencil (title "Edit") in the row of the class. Homework `#batch-homework`; a topic: press `L1` first, then its name; save with **Update Batch**. It saves only with at least one topic: that is an older rule, no failure. A class of the type "Demo" has no homework field there: also an older rule.
- Approve: **boss** on `/approvals`. (`zz_admin` is no approver and sees "Page not found" there: right.)
- "Must be" is read in a form that was opened new after the step, never in one that was open before.

**5a. Finish class.** In every row from 2 on the class has been sent with homework `Page 10`, note `Went well`, topic `Board setup`, all three students, unless the row says something else. Each row with a new class (other start time).

| Nr | What you do | Must be |
|---|---|---|
| 1 | Coach: Finish class as above, Submit | "Submitted for approval (3 students)."; badge "Pending approval"; Edit opens with all four things |
| 2 | Coach opens Edit and **leaves it open**. Admin: homework `Page 12`. Coach: untick one student, Submit | "Updated — your request is still waiting for approval."; Edit shows `Page 12`, the note, the topic, two students. Admin sees `Page 12` too |
| 3 | The same, but the Admin adds the topic "Piece capture" and the coach changes only the homework to `Page 11` | both topics, `Page 11` |
| 4 | The Admin makes it `Page 12`; **after that** the coach opens Edit (shows `Page 12`), writes `Page 15`, Submit | `Page 15`, also for the Admin: the last update counts |
| 5 | Coach opens Edit, empties the homework and takes the topic out, Submit | homework empty, no topic, the note is still there |
| 6 | Coach opens Edit and leaves it open. Admin: class type Demo (button "Demo (30 min)"). Coach: only the note, `Second note`, Submit | type "Demo class", `Second note` |
| 7 | Coach: **Log a class** (button at the top), start time `08:00`, name `zz Extra`, add one student, homework `Page 10`, topic "Board setup", Submit. Admin: `Page 12`. Coach: again **Log a class**, `08:00`, `zz Extra`, the same student and one more, nothing else, Submit | "Updated — …"; the Admin has **one** class `zz Extra`, with `Page 12` and the topic |
| 8 | Coach opens Edit and leaves it open. In a second tab of the coach: `/more/requests` → Withdraw this request. Back in the open form: untick one student, Submit | "Submitted for approval (2 students)."; Edit shows homework, note and topic, nothing is lost |
| 9 | Admin: `Page 12`. Coach opens Edit and leaves it open. Boss approves the request. Coach: homework `Page 99`, Submit | the form says "This class was already reviewed. Ask an Admin to correct it."; after Cancel: badge "Approved", no Edit button; the Admin still sees `Page 12` and one class |
| 10 | Coach: Finish class with nothing written, only Submit | it is saved; Edit opens with empty fields, "General class" |
| 11 | Rows 1 and 2 once more at 390 × 844 in the coach's window, in the dark look if you find the switch | everything can be read and pressed, nothing is covered; one picture of the open form |

**5b. The six forms of the last release, a short look that they still ask.** They are live, this change does not touch them. Windows **admin** and **boss**. For each form make one record if there is none, then:
- **Round 1, different fields:** both open the same record. Admin changes field X, saves. Boss (the form was open all the time) changes field Y, saves. Must be: no question, both changes are there.
- **Round 2, the same field:** both open it again. Admin changes X, saves. Boss changes X to something else, saves. Must be: "Someone else changed this detail while the form was open. Nothing was saved yet.", with both values. Press **Use theirs**, save: the Admin's value stays. Do round 2 once more with **Keep mine**, save: the value of boss stays.

| Form | Where | X | Y |
|---|---|---|---|
| Tournament result | `/achievements` → the button **Record**; later a click on its row | Tournament name `#rf-name` | Notes `#rf-notes` |
| Compensation request | `/schedule/attention?section=compensation` → New request, **Save without searching**; later Edit on its card, **Save changes** | Note `#cmp-note` | Classes owed `#cmp-count` |
| Coach rules | `/coaches` → tab Overview → "Scheduling rules" → Edit | Most classes a week `#cr-week` | Most classes in a row `#cr-row` |
| Account | `/coaches` → tab Coaches → the edit button of a made-up coach | Full name | Phone |
| Class log | `/coaches` → tab Classes → the pencil of a class of 5a that is not "Demo" | Homework `#batch-homework` | one more topic |
| Batch | `/batches` → Edit | Notes `#bf-notes` | Maximum `#bf-max`, one more than now |

A button you do not find, or a field that is not there for one of the two: `not run`, say what you saw, go on. In a batch a red note "Not saved: Batch saved: …" for a few seconds after the question is known.

**In all rows also look for:** an empty page, a red message you did not expect, an error in the browser console or an answer 500. Write them under "Anything strange", with the row.

**End:** open `http://127.0.0.1:3301/__stop`. After half a minute the `netstat` line of section 2 must print nothing. Still a line: write it down and tell Bathri, stop no process yourself.

## 6. The report

```bash
export T="$TEMP/clevermate-run18"
tail -n +1 "$T"/*.log > /c/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_LOG_RUN18.txt
```

The report: `/c/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_REPORT_2027-01-02_RUN18.md`. Pictures, only of failures and of row 11: `/c/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_RUN18/`. In it:
1. Commit and free memory.
2. Sections 3 and 4: one row for each command: exit code, passed, failed, skipped, time, one word of rule 6. Below it the sum 612 with its three numbers.
3. Section 5a: 11 rows: what you **saw** (the values, not only "as expected"), one word of rule 6. Section 5b: 6 rows: round 1, Use theirs, Keep mine.
4. Each failure complete: for a test its whole block, for the browser what you did, what you saw, a picture.
5. "Anything strange", also small things.

At the end `git -C /c/Users/Bathrinath/Downloads/Clevermate-forms status --short` must print nothing; if it prints something, copy it into the report and change nothing. When everything is `passed`: `rm -rf "$TEMP/clevermate-run18"`; otherwise keep that folder. Tell Bathri in three lines: what passed, what failed, where the report is.

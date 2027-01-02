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
6. Write each result into the report right after the step, only what you really saw:
   - `passed`: a command: exit code 0, nothing failed, nothing skipped, exactly the number of tests given here. A browser row: you saw every single thing under "Must be".
   - `not proven`: no failure, but another number of tests, or one thing you could not see. `failed`, `blocked` (why), `not run` (why).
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

**Now, before section 3, and again first in every new terminal:**

```bash
export T="$TEMP/clevermate-run18"; cd /c/Users/Bathrinath/Downloads/Clevermate-forms/web; echo "$T"; pwd
```

The last line must be `/c/Users/Bathrinath/Downloads/Clevermate-forms/web`.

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

Must come out: exit code 0 everywhere, `fail 0`, `skipped 0`; security `77 passed, 0 failed`; unit **566**; the three database parts together **612**: a row of its own, add the numbers you saw. The last command prints nothing.

The scheduling engine, its golden snapshot and the KPI gate are **not** run: nothing in `scheduler/` changed since runs 16 and 17.

## 5. The browser

**The stand-in** is the whole app with a made-up academy in the memory of this computer. In a terminal of its own (first the line of section 2 for new terminals):

```bash
npx tsx scripts/stand-in.ts --engine 2>&1 | tee "$T/standin.log"
```

Wait for the line `The app: http://localhost:3300`, about one minute; the page not there yet: wait 10 seconds more and reload. It stays open until the end of section 5. If it stops by itself: write down the row, start it again with `standin2.log` in the line; everything is empty then, so begin the table you are in from its start (no second run in the sense of rule 8). A failure you saw before stays in the report.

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

Start a script with `PYTHONIOENCODING=utf-8 python "$T/name.py"`, or it stops at the first arrow or dash it prints. Let it wait for a thing on the page (`wait_for`), not for seconds: a list can need some seconds. One row = one short script with a time limit, only one script at a time. All windows close at the end of the `with` block: **one whole row must run inside one block.**

**Where things are**
- A class for the coach: open `http://127.0.0.1:3301/__class?start=09:00`, then reload the coach's page `/today`. Under "My classes today" stands `zz Class 09:00` with three students and the button **Finish class** (later **Edit**). Any time of the day works, also a later one than now; the same time twice does nothing.
- In that form: all three students are ticked when it opens. Homework `#fc-hw`, note `#fc-notes`, class type `#fc-type`. A topic: type its name into `#topic-search`, click it in the list; it must appear under "Selected". The button at the bottom is **Submit (number of ticked students)**.
- The Admin corrects: `/coaches` → tab **Classes** → the pencil (title "Edit") in the row of the class. Homework `#batch-homework`, topics as above, save with **Update Batch**; wait for "Class updated.". It saves only with at least one topic: an older rule, no failure.
- Approve: **boss** on `/approvals`. (`zz_admin` is no approver and sees "Page not found" there: right.) Several requests wait there and on `/more/requests`: each shows its class name and time, take the one of your row.

**How to read a result**
- A message: at once, where it appears. Saved values: **first reload the page in that window** (F5), then open the form and read. The same for the Admin. Without the reload a window may show its own old copy.
- **"Leaves it open"** = no reload, no reopening until Submit. Check just before Submit that this form still shows the OLD value (for example `Page 10`) and write that into the report. Shows it the new one: begin the row again with another start time. Otherwise the row proves nothing.

**5a. Finish class.** **Standard send** = homework `Page 10`, note `Went well`, topic `Board setup`, all three students ticked, Submit. Rows 2 to 6, 8 and 9 begin **after** a standard send, each with a class of its own. Start times: row 1 `09:00`, row 2 `10:00`, 3 `11:00`, 4 `12:00`, 5 `13:00`, 6 `14:00`, 8 `15:00`, 9 `16:00`, 10 `17:00`, 11 `18:00` and `19:00`. Need another: `20:00`, `21:00`.

| Nr | What you do | Must be |
|---|---|---|
| 1 | Coach: Finish class, standard send | "Submitted for approval (3 students)."; badge "Pending approval"; Edit opens with `Page 10`, `Went well`, `Board setup`, three students |
| 2 | Coach opens Edit and **leaves it open**. Admin: homework `Page 12`. Coach: untick one student, Submit | "Updated — your request is still waiting for approval."; Edit shows `Page 12`, `Went well`, `Board setup`, two students. The Admin sees `Page 12` too |
| 3 | Coach opens Edit and **leaves it open**. Admin: only adds the topic "Piece capture". Coach: only homework `Page 11`, Submit | both topics, `Page 11`, `Went well`, three students; the Admin sees the same |
| 4 | Admin: `Page 12`. **After that** the coach reloads and opens Edit (shows `Page 12`), writes `Page 15`, Submit | `Page 15`, also for the Admin: the last update counts |
| 5 | Coach opens Edit, empties the homework and takes the topic out, Submit | homework empty, no topic, `Went well` is still there |
| 6 | Coach opens Edit and **leaves it open**. Admin: class type Demo (button "Demo (30 min)"). Coach: only the note, `Second note`, Submit | "Demo class (not in the daily report)", `Second note`, the topic is still there. The homework is **empty**: the Admin's form empties it for a Demo class, an older rule, no failure |
| 7 | No class address here. Coach: **Log a class** (button at the top), start time `08:00`, name `zz Extra`, add one student, homework `Page 10`, topic "Board setup", Submit. Admin: `Page 12`. Coach: again **Log a class**, `08:00`, `zz Extra`, the same student and one more, nothing else, Submit | "Updated — your request is still waiting for approval."; the Admin has **one** class `zz Extra`, with `Page 12` and the topic; its request on `/more/requests` has two students |
| 8 | Coach opens Edit and **leaves it open**. In a second tab of the same coach: `/more/requests` → **Withdraw** at this class, confirm with **Withdraw**. Back in the open form: untick one student, Submit | "Submitted for approval (2 students)."; Edit shows `Page 10`, `Went well`, `Board setup`: nothing is lost |
| 9 | Admin: `Page 12`. Coach reloads, opens Edit and **leaves it open**. Boss approves this request. Coach: homework `Page 99`, Submit | the form says "This class was already reviewed. Ask an Admin to correct it."; after Cancel and a reload: badge "Approved", no Edit button; the Admin has one class, still `Page 12` |
| 10 | Coach: Finish class with nothing written, only Submit | "Submitted for approval (3 students)."; Edit opens with empty homework and note, no topic, "General class" |
| 11 | Rows 1 and 2 once more, the coach's window 390 × 844, in the dark look if you find the switch | everything can be read and pressed, nothing is covered; one picture of the open form |

**5b. The six forms of the last release, a short look that they still ask.** They are live, this change does not touch them. Windows **admin** and **boss**. For each form make one record if there is none, and **use a new value for every save**: texts `A1` (admin) and `B1` (boss), then `A2` and `B2`; numbers inside the limits of the table. Reload both windows before each round. Save with the form's own button. **Always take the record the table names, never "the first one": the lists change their order after a save.**

**First, once, as boss:** `/schedule/months` → this month → **Build schedule** → **Confirm**, wait until it is finished, **Close**. Do not publish. (Without a built month no compensation request can be saved.)

Then for each form:
- **Round 1, different fields:** both open the same record. Admin changes field X, saves. Boss (the form was open all the time) changes field Y, saves. Must be: no question, both changes are there.
- **Round 2, the same field:** both open it again. Admin changes X, saves. Boss changes X to something else, saves. Must be: "Someone else changed this detail while the form was open. Nothing was saved yet.", with both values. Press **Use theirs**, save: the Admin's value stays. Do round 2 once more with **Keep mine**, save: the value of boss stays.

| Form | Where | X | Y |
|---|---|---|---|
| Tournament result | `/achievements` → the button **Record**; fill in student (type `A1`, click the name), name, city `zz City`, category, **Save**; later a click on the row with `zz City` | Tournament name `#rf-name` | Notes `#rf-notes` |
| Compensation request | `/schedule/attention?section=compensation` → **New request**: student `#cmp-student` (type `A1`, click the name), the month just built; no time under "When can the student come?": add one on a weekday; **Save without searching**. Later Edit on its card, **Save changes** | Note `#cmp-note` | Classes owed `#cmp-count`, 1 to 10 |
| Coach rules | `/coaches` → tab Overview → "Scheduling rules" → Edit of **Kirthi_Assist** (there is also a Kirthi) | Most classes a week `#cr-week`, 1 to 60 | Most classes in a row `#cr-row`, 1 to 12 |
| Account | `/coaches` → tab Coaches → **Edit account** (the pencil, not the cap) of **Kirthi**, not Kirthi_Assist; names here `Kirthi A1`, `Kirthi B1` …; **Save changes** | Full name `#user-form-name` | Phone `#user-form-phone`, a made-up number |
| Class log | `/coaches` → tab Classes → the pencil of the class of row 2 (after a new start: make a class and a standard send first) | Homework `#batch-homework` | one more topic |
| Batch | `/batches` → Edit of **G Level 2 Batch 1** | Notes `#bf-notes` | Minimum `#bf-min`, write `5` (empty = the usual size) |

A button you do not find, or a field that is not there for one of the two: `not run`, say what you saw, go on. Batch only: when the question appears, a red note "Not saved: Batch saved: …" shows for a few seconds. That is known, no failure.

**In all rows:** an empty page, an answer 500 or a red message that is not named here makes the row `failed`, also when the values are right. Other errors in the browser console: under "Anything strange", with the row.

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

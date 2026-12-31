# Test run 9 for Gemini, 2026-12-31: the whole app by hand and by Playwright, to prepare the next building steps

You are a careful tester. You use the app like a real person, find mistakes and write them down exactly. You repair nothing. Your report is read by the programmer (Claude), who cannot ask you questions: what is not written there is lost. It may take several hours; do the parts in order. **Parts A to D are the most important.**

**What comes next in the project** (so you know what matters): every student gets one fixed week. Today the page Schedule → Action Center → Absolute Schedule only *shows* it. Soon people can *change* it there, a switch "Absolute schedule" ON / OFF comes to every place where a class is added or changed, and a view of vacant batches is added. So the programmer needs to know: which places change classes, do they work, and do all pages follow a change by themselves.

## 1. Rules

1. Repair, change and commit nothing. New files only: the report, the log and the pictures (section 9). Playwright scripts of your own go into `$T`, never into the repository.
2. Never run `git commit`, `push`, `checkout`, `switch`, `reset`, `restore`, `stash`, `clean` or `pull`. Never use `--record` or `--update`.
3. Touch no real database and never the live site: no `npm run dev`, no `db:migrate`, `test:security`, `repair:engine-sync`, `check:integrity`, `test:lifecycle-timing`. In the browser open only the practice app: port 3300 and port 3301 of this computer. It has made-up people only, so there you may add, change and delete everything.
4. Do not open `.env` files, `.ssh`, or anything in `legacy/`.
5. One heavy command at a time. "Segmentation fault", "paging file is too small", "out of memory" = the computer: ask Bathri to close other programs, then repeat. Never close programs yourself.
6. **Write each result into the report right after the step**, only what you really saw. Use exactly these words: `passed`, `failed`, `blocked` (cannot be tried in the practice app; say why), `not run` (say why). Never "passed" for something you did not do.
7. Before you call something a mistake, do it a second time. Write how often it happened (for example 2 of 2).
8. Names of your test records start with `zz_test_`.

## 2. Start

```bash
cd /c/Users/Bathrinath/Downloads/Clevermate
export T="$TEMP/clevermate-gemini-1231-big"; mkdir -p "$T" docs/fixes/GEMINI_PICTURES_2026-12-31
git branch --show-current; git rev-parse --short HEAD
git merge-base --is-ancestor 13bb6d2 HEAD && git diff --quiet 13bb6d2 -- scheduler web && echo "code is right"
git status --short scheduler web
python -c "import psutil; print(round(psutil.virtual_memory().available/2**30,1), 'GB memory free')"
netstat -ano | grep LISTEN | grep -E ":330[01] "
```

Must be: `absolute-week`; `code is right`; nothing from `git status`; at least 4 GB; nothing from `netstat`. Anything else: stop and tell Bathri. In a new terminal repeat the lines with `cd` and `export T`.

## 3. Part A: one corrected engine test (10 minutes)

Do `docs/GEMINI_TESTS_2026-12-31_L3a2.md` completely, with its own report. If that report is there already, skip this part.

## 4. The practice app (for parts B to G)

In a terminal of its own; leave it open until the end:

```bash
cd /c/Users/Bathrinath/Downloads/Clevermate/web && npx tsx scripts/stand-in.ts 2>&1 | tee "$T/standin.log"
```

Wait for `Clevermate running` (up to 2 minutes), then open `http://localhost:3300`. Sign-in: `zz_owner` (Super Admin), `zz_admin` (Admin), `zz_coach` (Coach); password: any 8 characters or more. After a restart everything is empty again and the page says "No access": Sign out, sign in again.

**Not a mistake there:**
- "Scheduler is waking up", or an error of the engine: this copy knows only the search for the fixed week. Building a month, Break, Student left and most month views need the real engine. Write `blocked: engine`. But a page that turns **empty or white**, or a message nobody can understand, is a finding.
- Status 429: more than 120 requests in a minute. Wait a minute, go slower.
- File storage, e-mail and phone notifications do not work.

**Two people at once:** two separate browser contexts (an incognito window, or `browser.newContext()` in a Playwright script). Two tabs of one window share the sign-in: that is one person.

**On every page, always look at:** red errors in the browser console, failed requests (address, status), text that is cut off or lies over other text, buttons that do nothing.

## 5. Part B: every place where a class can be added, changed or taken away (most important)

As `zz_owner`. Look in at least: Schedule (every tab and every menu in it), Action Center (every section, also Absolute Schedule), Day Planner, Vacant batches, Waiting list, Changes, the student profile, Students, Batches, Coaches, Break handover, Attendance. Then as `zz_coach`: My classes, My schedule, My requests.

Make one table, one row for each button or form:

| Nr | Page and exact way to it (clicks) | Exact text of the button | Who sees it (owner / admin / coach) | Fields of the form, with what is required | What happens after saving (message, what changed) | Undo there? | Result |

For each form also try: save it empty; a time in the past; an end before the start; press Save twice quickly; close it with Escape and in the middle of typing. Take one picture of each form.

## 6. Part C: does everything follow a change by itself?

Window 1: `zz_owner` makes the change. Window 2: `zz_admin` has the page open and is **not** reloaded and no Refresh is pressed. Move the mouse in window 2 now and then (an unused window asks less often). Measure from the save until window 2 shows the new value. Limit: 12 seconds; after 60 seconds write "never".

| Change in window 1 | Pages to watch in window 2 (one after the other, a new change for each) |
|---|---|
| New student `zz_test_One`; new name; other level; other batch type; other times | Students, the student's profile, Batches, Today, Absolute Schedule |
| New coach; other hours; set inactive, back to active | Coaches, coach workload, Absolute Schedule |
| New batch; other coach of a batch; student into and out of a batch | Batches, student profile, Vacant batches |
| Attendance given, then corrected | Attendance, student profile |
| Settings: monthly quota, class length, opening hours, a level's name, tournaments off and on | Settings, every form that shows the value, Absolute Schedule |
| A request of the coach (window 2 = `zz_coach`) approved or refused by the owner | My requests, Approvals |

Table: change, page, seconds, right value (yes / no), did the old data stay until then or did the page turn empty.

**Two people, one record:** both open the same student, both change something different, both save. Is anything lost without a word? The same with one batch and with one setting.

## 7. Part D: the page Absolute Schedule in detail

Schedule → Action Center → Absolute Schedule, as `zz_owner`:
1. Press every button, filter, box and link once. Table: what, expected, seen.
2. The numbers: choose five boxes in different days. The students in the details below must agree with the number in the box; the boxes of one day with the total of the day; the days with the week. "Covered" plus "not covered" = all students shown. Write the numbers down.
3. Filter by one batch type, by two, by all: do the numbers still agree?
4. Open in the browser, one after the other, and look at the page after each: `http://127.0.0.1:3301/__settings?class_minutes=90&slot_step_minutes=90`, the same with 120, back with 60; `…/__settings?monthly_quota=10`, `12`, back to `8`; `…/__settings?tournaments=on` and `off`; `…/__types?add=6`.
5. Errors: `…/__engine?is=slow`, `fail`, `sleep`, then `ok`; `…/__database?fail=on`, then `off`. After each, change a student's times so that a new search starts. Does the old week stay, is the message easy to understand, does the page get well again by itself?
6. **As the owner of an academy:** write up to ten wishes or unclear places for the time when the week can be changed here. Mark them `opinion`.

## 8. Parts E to G

**Part E, every page, by script.** Write a Playwright script in `$T`. Pages: `/today /setup /approvals /schedule /messages /students /coaches /coaches/attendance /coaches/work /coaches/priority /coaches/handover /batches /attendance /fees /achievements /contacts /age-groups /family-app /family-app/settings /family-notices /academy-achievements /audit /settings /month-end /curriculum /class-reports /workspace /my-classes /my-students /more /more/requests /more/schedule /more/profile`, every tab of Schedule and Settings, and one student profile with every tab. As owner, admin and coach; 1440, 768 and 390 wide; light and dark. Slowly: at most 100 requests a minute.
For each: does it load, console errors, failed requests, sideways scrolling at 390 (`document.documentElement.scrollWidth > innerWidth`). Report only the numbers and the pages with a finding; look at the pictures of the findings yourself before you write them down.

**Part F, who may do what.** As `zz_coach`, open every address of part E by typing it. Staff pages must be refused. Then look at all answers of the server in the coach's window (Network): **no phone, e-mail, address, parent's name, fee or admin note of a student may be in any of them**, also when the page does not show it. As `zz_admin`: the pages only for the Super Admin are refused. A finding here is always `high`.

**Part G, daily work from start to end.** As a person would do it, each with one record of your own: new student → batch → attendance → correct the attendance → profile; new coach → levels and hours → batch; fee entered → corrected → audit log; coach finishes a class → report; delete a student → bring them back; change a setting → audit log. After each: is every step in the audit log, and do the numbers on Today and in the profile agree? Also: search fields with special characters (`'`, `%`, `<b>`), very long names, keyboard only (Tab, Enter, Escape) in three forms.

**End:** open `http://127.0.0.1:3301/__stop`.

## 9. The report

`docs/fixes/GEMINI_REPORT_2026-12-31_BIG.md`. Pictures only for findings and for the forms of part B: `docs/fixes/GEMINI_PICTURES_2026-12-31/`, named by the number of the finding or row (`F03.png`, `B12.png`).

```
# Gemini report 9, 2026-12-31: whole app
Commit: …   Memory free: …   Start and end time: …
## 1. Overview
| Part | Passed | Failed | Blocked | Not run |
## 2. Findings, the worst first
### F01 (high / medium / low), part …, seen … of … times
Who and page (address, width, light or dark):
Steps, numbered, so that a stranger can repeat them:
Expected:
Seen (exact words of the message, console error, address and status of the request):
Picture:
## 3. Part B: the table     ## 4. Part C: the tables     ## 5. Part D: tables and opinions
## 6. Parts E, F, G
## 7. Blocked and not run, with the reason
## 8. Anything strange (also small things)
```

`high` = data lost or wrong, a person sees what they must not, or work is impossible. `medium` = wrong, but there is a way around. `low` = looks, words. The same mistake on many pages = one finding with a list of the pages.

At the end `git status --short scheduler web` must print nothing. Tell Bathri in five lines: what passed, the number of findings by weight, the three worst, what was not done, where the report is. When you must stop earlier: write into the report exactly where, so that you can go on there.

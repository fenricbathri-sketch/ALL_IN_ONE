# Gemini report 9, 2026-12-31: whole app
Commit: c83e4a1   Memory free: 4.5 GB   Start and end time: 2026-12-31T07:22:24+05:30 - 2026-12-31T09:51:27+05:30

## 1. Overview
| Part | Passed | Failed | Blocked | Not run |
|---|---|---|---|---|
| Part A (L3a2) | 0 | 0 | 0 | 1 (skipped: `docs/fixes/GEMINI_REPORT_2026-12-31_L3a2.md` already present) |
| Part B | 19 | 3 | 7 | 0 |
| Part C | 11 | 5 | 4 | 0 |
| Part D | 5 | 0 | 0 | 0 |
| Part E | 71 | 0 | 0 | 0 |
| Part F | 79 | 0 | 0 | 0 |
| Part G | 10 | 0 | 0 | 0 |

## 2. Findings, the worst first

### F01 (high), part C, seen 2 of 2 times
Who and page (address, width, light or dark): `zz_owner` and `zz_admin` in two isolated browser windows on `/students` (`Edit` student modal), 1440px, light.
Steps, numbered, so that a stranger can repeat them:
1. Open `/students` in Window 1 (`zz_owner`) and Window 2 (`zz_admin`).
2. Search the same student (`zz_test_Two` first run; `zz_test_One2` second run) and click `Edit` in both windows so both modals hold the current record.
3. In Window 1 (`zz_owner`), set `chess.com ID` to `zz_owner_2` and click `Save changes`.
4. In Window 2 (`zz_admin`, with its stale modal still open), set `lichess ID` to `zz_admin_2` and click `Save changes`.
Expected: Concurrent save detects the stale edit and warns or blocks overwriting Window 1's newer change (as `Settings → Academy configuration` does).
Seen: Window 2 saved with zero conflict warning (`zz_test_One2's details were saved.`), silently overwriting Window 1's `chess.com ID` back to `—` (toast: `chesscom username: zz_owner_2 → — — zz Admin · People`), 2 of 2 times.
Picture: [F01.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_2026-12-31/F01.png)

### F02 (medium), part B, seen 2 of 2 times
Who and page (address, width, light or dark): `zz_owner` on `/coaches` → `Classes` → `Schedule Class` (`Add New Batch` dialog) and `Edit` (`Edit Batch` dialog), 1440px, light.
Steps, numbered, so that a stranger can repeat them:
1. Open `/coaches`, click `Classes`, click `Schedule Class`.
2. Choose Coach `ARAVIND`, Date `2026-12-01` (past date) or `2026-12-31`, set `Start Time` to `19:00` (`07:00 PM`) and `End Time` to `18:00` (`06:00 PM`).
3. Pick student `A1` and topic `Chessboard introduction`, then click `Add Batch`.
4. Repeat on a second class and also click `Edit` → `Update Batch` on the created row.
Expected: Validation prevents saving when End Time is before Start Time.
Seen: Saved without error 2 of 2 times; table shows `07:00 PM – 06:00 PM` (`2026-12-01` and `2026-12-31`). `Update Batch` also saved `07:00 PM – 06:00 PM` without error. (Also: `Escape` did not close `Add New Batch`.)
Picture: [F02.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_2026-12-31/F02.png)

### F03 (medium), part B, seen 2 of 2 times
Who and page (address, width, light or dark): `zz_owner` on `/students` (`Add student` and `Change preference time`), 1440px, light.
Steps, numbered, so that a stranger can repeat them:
1. Open `/students`, click `Add student`, fill required fields and add a Temporary change, then save.
2. Also click `Change preference time` on a student row, choose `Sunday 9:00 AM–3:00 PM`, and click `Save and send to the Action Center`.
Expected: Live status toast shows human-readable summary of the time preferences changed.
Seen: Toast displays raw JS objects: `Student · time prefs saved · zz_test_B08 / time preferences: [object Object] → [object Object] — zz Owner · People` and `Student · preference requested · zz_test_B08 / availability: [object Object] → [object Object] · time preference: none → none — zz Owner · People`. Also in `Add student`, clicking `Evening 5:00 PM–9:00 PM` preset after an empty-submit validation error did not clear the inline alert `Set at least one day with a time window.`
Picture: [B08.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_2026-12-31/B08.png)

### F04 (medium), part B, seen 2 of 2 times
Who and page (address, width, light or dark): `zz_owner` on `/batches`, 1440px, light.
Steps, numbered, so that a stranger can repeat them:
1. Open `/batches` while the scheduling engine endpoints (`/api/schedule/engine/master/batches`, `/api/schedule/engine/master/students`) return 503 (`Scheduler is waking up…`).
2. Click `+ New batch` in the top-right header twice.
Expected: Either `+ New batch` is disabled while loading/unavailable, or clicking it opens the form / shows an informative message.
Seen: `+ New batch` looks enabled and clickable, and clicking it 2 of 2 times does nothing at all (no dialog, no toast, no error).
Picture: [B07.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_2026-12-31/B07.png)

### F05 (medium), part C, measured across Window 1 / Window 2 live sync
Who and page (address, width, light or dark): `zz_owner` and `zz_admin` in two windows on `/today`, `/settings/academy-config`, `/coaches`, and `/schedule/attention?section=weekly`, 1440px, light.
Steps, numbered, so that a stranger can repeat them:
1. Keep `/today` (`Class quota` card) open in Window 2 (`zz_admin`) and add student `zz_test_Two` in Window 1 (`zz_owner`). Wait 60 seconds without refreshing.
2. Keep `/settings/academy-config` (`Monthly classes`) open in Window 2 and save monthly quota `12 → 10` in Window 1. Wait 60 seconds without refreshing.
3. Also time `Coach set inactive` on `/coaches` (`21.65s`) and `Academy configuration` changes (`class_minutes` `23.95s`, `morning_closes` `22.36s`, `tournaments off` `36.36s`) on `Absolute Schedule`.
Expected: All open pages auto-update within 12 seconds without refresh.
Seen: `/today` (`Class quota` student count `52`) and `/settings/academy-config` (`Monthly classes` `12`) stayed stale for >60 seconds (`never` updated), and 4 other watched updates exceeded the 12s limit (`21.65s`–`36.36s`). Old data stayed visible cleanly throughout.

### F06 (low), part B, seen 1 of 1 time (checked across dialogs)
Who and page (address, width, light or dark): `zz_owner` on `/students` (`Add student` and `Edit student` drawers) and `zz_coach` on `/today` (`Log a class` modal), 1440px, light.
Steps, numbered, so that a stranger can repeat them:
1. Open `/students` and click `Add student` (or `Edit` on a student); inspect `Academy details` (`Student ID`, `Time zone`) and `Level` dropdown.
2. As `zz_coach` on `/today`, open `Log a class` and inspect `Syllabus covered`.
Expected: Default/selected values fit cleanly inside inputs and labels are not duplicated.
Seen: Text is clipped on the right inside `Add/Edit student` controls (`Given automatically on sa`, `IST (India, UTC+5:3`, `Level 1 · Chess Explo`), and `Log a class` displays `Syllabus covered` followed immediately by a duplicate label `Syllabus Covered *`.
Picture: [B08.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_2026-12-31/B08.png)

### F07 (low), part E, seen on `/settings/engine` and `/schedule/attention`
Who and page (address, width, light or dark): `zz_owner` on `/settings/engine` and `/schedule/attention`, 1440px, light.
Steps, numbered, so that a stranger can repeat them:
1. Open `/settings/engine` (or `/schedule/attention`) at 1440×900 desktop width with the left sidebar expanded and enough vertical content for a page scrollbar.
2. Inspect the horizontal tab strip (`role="tablist"`).
Expected: All tabs in the strip are readable at 1440px desktop width without clipping off-edge.
Seen: The rightmost tab is clipped (`Engine r...` on `/settings/engine`; `Tournamen` with `Holidays` pushed off-right on `/schedule/attention`) inside the tab strip container (page horizontal scroll remains 0).
Picture: [F07.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_2026-12-31/F07.png)


## 3. Part B: the table

| Nr | Page and exact way to it (clicks) | Exact text of the button | Who sees it (owner / admin / coach) | Fields of the form, with what is required | What happens after saving (message, what changed) | Undo there? | Result |
|---|---|---|---|---|---|---|---|
| B01 | Schedule → `Waiting lists` | `Add` | owner / admin | `Student` (required; `Add` disabled without it), `Weekday`, `Start time` (required), `Note (optional)` | Toast: `Added to the waiting list (audited).` Entry appears under Waiting lists; double-click created only 1 entry; accepts `03:00`; inline form (Escape N/A) | Yes (`Remove` button) | passed ([B01.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_2026-12-31/B01.png)) |
| B02 | Schedule → `Changes` → `Coach away` | `Coach away` / `Save and suggest a repair` | owner / admin | `Coach`*, `First day`*, `Last day`* (disabled until filled), `Note (optional)` | Rejects past (`Those days have passed.`) and end<start (`Give the first and last day away (at most two months).`). Valid future date saved 1 entry even on double-click (`Engine · coach away entered`); repair call 503 (`Scheduler is waking up…`). Escape closes dialog (retains state on reopen). | No | passed (save) / blocked: engine (repair) ([B02.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_2026-12-31/B02.png)) |
| B03 | Schedule → `Tournaments` → `Tournament` | `Tournament` / `Find players` | owner / admin | `Name`, `Date`, `Start`, `End`, `Levels`, `Batch types`, `Coach`* (required to enable `Find players`) | Past date refused (`A tournament can only be set for today or later.`). End<Start (`19:00`–`18:00`) sent request and returned `2027-01 has no schedule yet…` (400/409). Inline card (Escape does not close; `Close` button closes). | — | blocked: engine (month not built) ([B03.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_2026-12-31/B03.png)) |
| B04 | Schedule → `Tournaments` → `Grand tournament` | `Grand tournament` / `Find players` | owner / admin | `Name`, `Date`, `Start`, `End`, `Batch types`, `Coach — levels 3–6`*, `Coach — levels 7–10`* | `Find players` disabled until both coaches chosen; finding players requires built month schedule. | — | blocked: engine ([B04.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_2026-12-31/B04.png)) |
| B05 | Schedule → `Holidays` → `Add holiday` | `Add holiday` / `Preview` | owner / admin | `Name`*, `Dates` (`One day` / `Date range` / `Several dates`), `Date`/`First day`/`Last day`, `Who` | Rejects empty (`Preview` disabled), end<start (`The last day is before the first day.`), past (`A holiday can only be declared from today on…`). Valid future date preview returns 503 `Scheduler is waking up…`. Escape does not close inline form. | — | blocked: engine (preview/apply) ([B05.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_2026-12-31/B05.png)) |
| B06 | Schedule → `Action Center` → `Compensation` → `New request` | `New request` / `Save without searching` / `Find classes` | owner / admin | `Student`*, `Month`*, `Classes owed`*, `When can the student come?`* (`from`/`to` auto-restricts end>=start), `Sunday override`, `Note (optional)` | Empty disables both save buttons. Double-clicking `Save without searching` created 1 request (`Request saved for A1 — nothing is booked yet.`). Escape closes & resets form. `Find classes` needs engine. | Yes (`Cancel request`) | passed ([B06.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_2026-12-31/B06.png)) |
| B07 | `Batches` → `+ New batch` | `New batch` | owner / admin | Page body shows `Scheduler is waking up…` (503) | Clicking `+ New batch` (2 of 2 times) does nothing while master batches/students fail with 503. | — | failed (silent button, F04) / blocked: engine ([B07.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_2026-12-31/B07.png)) |
| B08 | `Students` → `Add student` | `Add student` | owner / admin | `Student name`*, `Level`*, `Batch type`*, `Weekly availability`*, `Monthly quota`, `Time preference`, `Preferred times` (`Temporary changes` From/To), `Preferred/Assigned coach`, `chess.com/lichess/FIDE`, `Joining date`, `Classes start from` | Empty highlights required fields (`Please fix the marked fields.`). Temp change `To < From` refused with 422 after saving student (`zz_test_B08 was saved, but the preferred times were not…`); fixing & clicking `Add student` updated cleanly without duplicate, but toast showed `[object Object] → [object Object]`. | No (Delete on row) | failed (F03, F06) ([B08.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_2026-12-31/B08.png)) |
| B09 | `Students` row (or Profile) → `Convert…` | `Convert batch type` / `Confirm conversion` | owner / admin | `Effective date (IST)` | Past date rejected (`The effective date can’t be in the past.`). Valid conversion preview returns 503 (`Scheduler is waking up…`). Escape closes dialog. | — | blocked: engine ([B09.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_2026-12-31/B09.png)) |
| B10 | `Students` row (or Profile) → `Change preference time` | `Change preference time` / `Save and send to the Action Center` | owner / admin | `Time preference`, `New weekly availability`*, `Reason (optional)` | Clearing availability fails 422 (`Give at least one day with a time window.`). Double-click save created 1 Action Center ticket (`Preference change pending`), but toast showed `availability: [object Object] → [object Object]`. Escape closes & resets. | No (Action Center ticket) | failed (toast `[object Object]`, F03) ([B10.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_2026-12-31/B10.png)) |
| B11 | `Students` row (or Profile) → `Break` | `Break` / `Apply break` | owner / admin | `Start date (IST)`*, `Expected end date`*, `Reason (optional)` | Empty, before joining date, and end<start all disable `Apply break`. Valid date returns 503 (`Scheduler is waking up…`). Escape closes & resets. | — | blocked: engine ([B11.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_2026-12-31/B11.png)) |
| B12 | `Students` row (or Profile) → `Student left` | `Student left` / `Confirm: student left` | owner / admin | `Leaving date (IST)`*, `Reason`*, `Type LEFT to confirm`* | Empty shows `Type LEFT in this box first.` Before joining date refused (`The leaving date can’t be before the joining date…`). Valid date returns 503 (`Scheduler is waking up…`). Escape closes. | — | blocked: engine ([B12.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_2026-12-31/B12.png)) |
| B13 | `Students` row → `Edit` | `Edit` / `Save changes` | owner / admin | Same fields as `Add student` | Double-click `Save changes` saved cleanly (`Student · updated · zz_test_B08`). Accepted `Classes start from` before joining date (`2026-12-01`). | No | passed ([B13.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_2026-12-31/B13.png)) |
| B14 | Student profile → `Breaks & level` → `Change level` | `Change level` | owner / admin | `Now Level N` select*, `Reason`* (disables button until both filled, though no `*` shown) | Opens confirmation modal `Change level to Level 2?`; confirming returns 503 (`Scheduler is waking up…`). | — | blocked: engine ([B14.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_2026-12-31/B14.png)) |
| B15 | Student profile → `Attendance & quota` → `Save quota` | `Save quota` | owner / admin | `Classes this month` (0–200) | Empty input saved as `0` (`Quota for 2026-12 set to 0 (manual override).`); `-1` rejected (`Quota must be a whole number 0–200.`). | No (can edit again) | passed ([B15.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_2026-12-31/B15.png)) |
| B16 | `Coaches` → row `View / assign classes` | `View / assign classes` | owner / admin | Shortcut button (no form) | Switches to `Coaches → Classes` tab filtered to that coach. | N/A | passed ([B16.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_2026-12-31/B16.png)) |
| B17 | `Coaches` → `Classes` → `Schedule Class` | `Schedule Class` / `Add Batch` | owner / admin | `Coach / Instructor`*, `Date`*, `Batch Type`, `Start Time`*, `End Time`*, `Students`*, `Syllabus Covered`*, `Homework`, `Status` | Empty shows `Pick at least one student from the Students list.` twice. Double-click `Add Batch` created 1 class. **Allowed End Time before Start Time (`19:00`–`18:00`) 2 of 2 times** and past date `2026-12-01`. Escape did not close dialog. | Yes (`Delete` on row) | failed (F02) ([B17.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_2026-12-31/B17.png)) |
| B18 | `Coaches` → `Classes` row → `Edit` | `Edit` / `Update Batch` | owner / admin | Same as `Add New Batch` (except Coach/Date fixed) | Saved `07:00 PM – 06:00 PM` (end before start) without validation. | No | failed (F02) ([B18.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_2026-12-31/B18.png)) |
| B19 | `Coaches` → `Classes` row → `Delete` | `Delete` / `Delete class` | owner / admin | `4-digit deletion PIN`* | Disabled until 4 digits entered; Escape closes dialog cleanly. | No | passed ([B19.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_2026-12-31/B19.png)) |
| B20 | `Coaches` → `Classes` → `Delete Entire Month` | `Delete Entire Month` / `Continue` | owner / admin | `All coaches` or `Select a coach`*, `Month`, `Year` | `Continue` disabled until coach or All coaches selected; Escape closes dialog. | No | passed ([B20.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_2026-12-31/B20.png)) |
| B21 | `Coaches` → `Break handover` → `Break (several days)` → `Record a break` | `Record a break` / `Save break` | owner / admin | `Coach`*, `First day away`*, `Last day away`*, `Note (optional)` | Empty and end<start disable `Save break`; past rejected (`Those days have passed.`). Double-click saved 1 break (`Break recorded…`); class handover needs engine (503). Escape does not close inline form. | Yes (`End break` with Reason*) | passed (record/end) / blocked: engine (handover) ([B21.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_2026-12-31/B21.png)) |
| B22 | `Coaches` → `Break handover` → `Short leave (1–2 days)` | `Show classes` | owner / admin | `Coach`*, `Day`*, `Second day (optional)` | Empty and second<first disable `Show classes`; valid date shows `Scheduler is waking up…` (503). | — | blocked: engine ([B22.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_2026-12-31/B22.png)) |
| B23 | `Approvals` → `Record attendance directly` | `Record attendance (N)` | owner / admin (approvers) | `Date`, `Class`, `Start time`*, `Coach`, `Students who attended`*, `Note` | Empty shows `Choose at least one student.` Before joining date rejected (`Attendance can't be before the joining date…`). Double-click saved 1 attendance (`Recorded 1 attendance.`). Clicking `Today` cleared selected students. | Yes (`Reverse` on `/attendance` drawer) | passed ([B23.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_2026-12-31/B23.png)) |
| B24 | `Attendance & quota` → student row → `Reverse` | `Reverse` | owner / admin | `Reason`* (`Reverse` disabled until non-empty) | Double-click reversed once (`Attendance reversed — the class is back in the quota.`); student quota restored (`1 → 0`). | No | passed ([B24.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_2026-12-31/B24.png)) |
| B25 | Coach: `Today` / `My classes` → `Log a class` | `Log a class` / `Submit (N)` | coach | `Date`*, `Start time`*, `Class / batch name`, `Who attended`*, `Class type`, `Syllabus Covered`*, `Homework`, `Note for the admin` | Empty shows `Tick at least one student who attended.` Escape closes dialog. | Yes (`Withdraw` on `My requests`) | passed ([B25.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_2026-12-31/B25.png)) |
| B26 | Coach: `My workspace` → `+ ADD BATCH` | `+ ADD BATCH` / `Add Batch` | coach | `Batch Type`, `Start Time`*, `End Time`*, `Students`*, `Syllabus Covered`*, `Homework`, `Syllabus document`, `Status` | Same `Add New Batch` form as `Coaches → Classes` (without Coach/Date); `Cancel` closes cleanly. | Yes (`Delete` on class card) | passed ([B26.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_2026-12-31/B26.png)) |
| B27 | Schedule → `Day Planner` / `Week` / `Full schedule` / `Student schedule` / `Coach schedule` / `Month plans` / `Action Center` (`Schedule issues`, `Vacant batches`) | — | owner / admin | Month/schedule views | All show `Scheduler is waking up…` (503) in stand-in. | — | blocked: engine |
| B28 | Coach: `My schedule` (`/more/schedule`) & `My requests` (`/more/requests`) | — | coach | Read-only lists (`My requests` has `Withdraw` when pending) | Both load cleanly; `No classes published for this month` / `No requests`. | — | passed |

## 4. Part C: the tables

Limit: 12 seconds; after 60 seconds = `never`.

| Change in Window 1 (`zz_owner`) | Page watched in Window 2 (`zz_admin` / `zz_coach`) | Seconds | Right value (yes / no) | Old data stayed (did not turn empty) | Result |
|---|---|---|---|---|---|
| New student `zz_test_One` | `Students` (`/students`) | ~2.0 | yes (`Current students 52`, `Zz_test_one`) | yes | passed |
| Rename student `Zz_test_one` → `zz_test_One2` | Student's profile (`/students/.../progress`) | 13.5* | yes (`Zz_test_one2`) | yes | failed (>12s*) |
| Other level (`Level 1` → `Level 2`) | Student's profile (`/students/.../progress`) | 0.31 | yes (`Level 2`) | yes | passed |
| Other batch type (`Group` → `Individual`) | `Absolute Schedule` (`/schedule/attention?section=weekly`) | ≤12.0 | yes (`classes a week: 91 → 94`) | yes | passed |
| Other times (`Evening` → `Sunday 9:00 AM–3:00 PM`) | `Absolute Schedule` (`/schedule/attention?section=weekly`) | 6.75 | yes (`Made Dec 31, 8:11 AM`) | yes | passed |
| New student `zz_test_Two` | `Today` (`/today`, `Class quota` card) | `never` (>60s) | no (stayed `52 students`) | yes | failed |
| New student / batch changes | `Batches` (`/batches`) | — | — | — | blocked: engine |
| New coach `zz_test_coach` | `Coaches` (`/coaches`) | ≤15.0 | yes (`zz_test_coach` visible) | yes | passed |
| Coach hours updated (`Evening` preset) | `Coaches` (`/coaches`) | 6.25 | yes (`5:00 PM`) | yes | passed |
| Coach hours / status | `Coach work` (`/coaches/work`) | — | — | — | blocked: engine |
| Coach set inactive | `Coaches` (`/coaches`) | 21.65 | yes (`Current 21`, `Past 1`) | yes | failed (>12s) |
| Coach set back to active | `Absolute Schedule` (Coach dropdown) | 3.55 | yes (`zz_test_coach` in options) | yes | passed |
| New batch / coach / student in/out | `Batches`, student profile, `Vacant batches` | — | — | — | blocked: engine |
| Attendance given directly (`A1`) | `Attendance & quota` (`/attendance`) | 8.41 | yes (`1`, `8%`) | yes | passed |
| Attendance reversed (`A1`) | Student profile (`Attendance & quota` tab) | 7.59 | yes (`0 counted`) | yes | passed |
| Settings: monthly quota (`12` → `10`) | `Settings → Academy configuration → Monthly classes` | `never` (>60s) | no (stayed `12`) | yes | failed |
| Settings: monthly quota (`10` → `12`) | `Absolute Schedule` | 3.57 | yes (`monthly quota: 10 → 12`) | yes | passed |
| Settings: class length (`60` → `90`) | `Absolute Schedule` | 23.95 | yes (rows `9 → 6`) | yes | failed (>12s) |
| Settings: opening hours (`Morning closes 08:00 → 09:00`) | `Absolute Schedule` | 22.36 | yes (rows `9 → 10`) | yes | failed (>12s) |
| Settings: level 1 renamed (`Chess Explorer` → `zz_test_Lvl1` → back) | `Students` & `Add student` form | 8.83 / 9.27 | yes (`zz_test_Lvl1` / `Chess Explorer`) | yes | passed |
| Settings: tournaments off | `Absolute Schedule` | 36.36 | yes (`T2` removed) | yes | failed (>12s) |
| Coach submits `Log a class` (`zz_test_req`) | `Approvals` (Window 1 = `zz_owner`) | 8.17 | yes (`zz_test_req` appeared) | yes | passed |
| Owner rejects request (`zz_test_reject`) | `My requests` (`/more/requests`, Window 2 = `zz_coach`) | 6.91 | yes (`Rejected`, `zz_test_reject`) | yes | passed |

*Note: Rename measurement (`13.5s`) included manual tab-switch overhead; subsequent direct measurements on profile/students were `0.31s`–`9.27s`.

**Two people, one record:**
- **One student (`Edit student` on `zz_test_Two` and `zz_test_One2`, 2 of 2 times — F01, `high`):** When `zz_owner` saved `chess.com ID` and `zz_admin` (with an already-open stale Edit dialog) saved `lichess ID`, `zz_admin`'s save succeeded with no conflict warning and **silently overwrote `zz_owner`'s `chess.com ID` back to `—`** (toast: `chesscom username: zz_owner_2 → —`).
- **One setting (`Settings → Academy configuration → Monthly classes`):** `zz_owner` changed monthly quota `12 → 10` and saved; `zz_admin` (with stale version) changed `Levels in one class` to `Mixed` and saved. `zz_admin` was blocked with: `Someone else changed the configuration. Reload it and make your change again.` (`Load the newest version (drops your changes)`). Quota stayed `10` (nothing lost).
- **One batch (`Batches`):** `blocked: engine` in stand-in.

## 5. Part D: tables and opinions

### Step 1: Controls on Absolute Schedule

| What | Expected | Seen |
|---|---|---|
| `8 not covered` button | Lists uncovered students with reasons in Details below | Showed `Not covered · 8 students` (e.g., `E1 CMI5001 Level 5 · 8 of 12, 4 missing · The times of this student give too few days a week.`) |
| `Batch type` group (`All`, `Individual`, `Squad`, `Group`) | Filters grid, KPIs, and Details to selected type(s) | Worked; `All` resets |
| `Coach` dropdown | Filters to selected coach | Worked; `All coaches` resets (`w_coach` param) |
| `Level` dropdown | Filters to selected level | Worked; `All levels` resets (`w_level` param) |
| `The numbers show` (`Show classes` / `Show students` / `Show free seats`) | Changes numbers in grid boxes | Switched cleanly (e.g., Mon 5:00 PM showed `7 classes` / `10 students` / `20 free seats`) |
| `Find a student` combobox | Finds student and shows their week in Details | Found `A1`, showed `A1, Group, Level 1 · Monthly quota 12 · 3 days a week · has 12 of 12 · Profile` |
| `View` button | Opens view settings popover | Opened popover with `Rows` (`as the academy`, `30 minutes`, `1 hour`, `1 hour 30`, `2 hours`, `3 hours`), `Hide empty rows` (`9 → 6` rows), `24 hours` (`5:00 PM → 17:00`), `Week numbers at the side`, `Month numbers below`, `Search again` |
| Day column header (`Monday, all classes`) | Shows all classes of that day in Details | Showed Monday's classes below |
| Time row header (`6:00 AM, all days`) | Shows all classes at that time in Details | Showed 6:00 AM classes across all days |
| Empty open slot (`Monday 7:00 AM: open, no class`) | Shows empty state in Details | Showed `Monday 7:00 AM · No class here.` |

### Step 2: Numbers agreement (unfiltered week: `45 / 53` covered, `8 not covered`, `94` classes/week, `376` classes/month)
- Covered (`45`) + Not covered (`8`) = `53` total students shown.
- 5 boxes across different days:
  - `Monday 5:00 PM`: box `7` = Details `7 classes` (`28 classes a month, 10 students, 20 free seats`).
  - `Tuesday 6:00 PM`: box `1` = Details `1 class` (`4 classes a month, 2 students, 6 free seats`).
  - `Wednesday 5:00 PM`: box `12` = Details `12 classes` (`48 classes a month, 18 students, 31 free seats`).
  - `Thursday 6:00 PM`: box `5` = Details `5 classes` (`20 classes a month, 5 students, 17 free seats`).
  - `Sunday 10:00 AM`: box `2` = Details `2 classes` (`8 classes a month, 10 students, 0 free seats`).
- Day column sums = `[18, 16, 21, 19, 9, 7, 4]` = Week footer row `[18, 16, 21, 19, 9, 7, 4, 94]`, Month footer row `[72, 64, 84, 76, 36, 28, 16, 376]`, and all 9 row sums (`13, 0, 0, 2, 2, 49, 24, 4, 0`) match the Week column (`94`).
- `Show students` on `Monday 5:00 PM` showed `10 students`, matching Details `10 students`.

### Step 3: Batch type filter combinations
- 1 batch type (`Individual`): `9 / 15` covered + `6 not covered` = `15`, `classes a week` = `39` = grid sum = footer total.
- 2 batch types (`Individual + Squad`): `21 / 29` covered + `8 not covered` = `29`, `classes a week` = `67` = grid sum = footer total.
- All 3 (`Individual + Squad + Group`): `45 / 53` covered + `8 not covered` = `53`, `classes a week` = `94` = grid sum = footer total.

### Step 4: Stand-in `__settings` and `__types`
- `__settings?class_minutes=90&slot_step_minutes=90` → `120` → `60`: Grid rows adapted (`9 → 6` for 90/120 min, back to `9` rows for 60 min; `cov: 45/53 → 43/53`, `week: 97 → 96`).
- `__settings?monthly_quota=10` → `12` → `8`: KPI `monthly quota` and `2 days a week` updated cleanly (`8`, `53 / 53` covered, `77` classes/week) after the poll cycle.
- `__settings?tournaments=on` → `off`: Sunday tournament rows (`T2`) and legend disappeared, `Tournaments` top tab hid, `53 / 53` covered (`77` classes/week).
- `__types?add=6`: After reload, all 10 batch type pills (`All`, `I`, `S`, `G`, `B`, `C`, `D`, `E`, `F`, `H`) wrapped onto a second row cleanly with zero horizontal overflow (`overflowX: false`).

### Step 5: Error & recovery behaviour
- `__engine?is=slow`, `fail`, `sleep` (after changing `zz_test_Two`'s times): Old week stayed visible (`oldWeekStayed: true`); banner read `Something has changed since this proposal. A new one is being searched, this one stays until then.`
- `__engine?is=ok`: Recovered by itself (~14s) to a fresh `Made` timestamp without reload.
- `__database?fail=on` (triggered via `Search again`): Old week stayed (`oldWeekStayed: true`); alert read `The database refused the request, so nothing was changed (database code XX000). The app tries again by itself. [Try again]`.
- `__database?fail=off`: Recovered cleanly.

### Step 6: Wishes / unclear places as academy owner (`opinion`)
1. `opinion`: When editing a class directly in Absolute Schedule is added, clicking a slot box should show an explicit "Move / Edit / Add class here" action inside the Details panel instead of mixing read-only inspection with accidental edits.
2. `opinion`: When moving a student or class between boxes, show live coach clashes, room/seat capacity, and student availability warnings *before* confirming.
3. `opinion`: Show which students are in `8 not covered` *directly* as a sticky filter or side-by-side drawer so I can drag/place them into open (`·`) or free-seat slots without scrolling up and down between the top banner and Details at the bottom.
4. `opinion`: In `Details` for a slot with 12+ classes (e.g., `Wednesday 5:00 PM`), grouping or filtering by Coach / Level inside Details (or highlighting only the coach I filtered at the top) would make editing much faster.
5. `opinion`: Add an Undo / Discard changes / Publish draft bar at the top (similar to `A proposal, only to look at`) so edits to the fixed week feel safe until published.
6. `opinion`: Show a coach workload summary (hours/classes per coach in the fixed week) alongside the grid, so when I reassign a coach here I immediately see if one coach is overloaded.
7. `opinion`: When `__settings` changes (e.g., `monthly_quota` or `class_minutes`), show a brief "Updating proposal…" indicator right when the change is detected rather than waiting silently for the next poll cycle.
8. `opinion`: Provide a "Compare with current week" diff view before applying edits from Absolute Schedule to live schedules.

## 6. Parts E, F, G

### Part E — Whole-app route sweep (`1440px`, `768px`, `390px` × light & dark mode)
- Script: `%TEMP%\clevermate-gemini-1231-big\part_e.py` (throttled below `85` `/api/` requests/min; zero `429` responses triggered).
- Covered all `59` routes as `zz_owner` (`Super Admin`) — base routes, all `12` `/schedule/:tab` tabs, all `10` `/settings/:tab` tabs, and all `8` `/students/57bcf84f-2960-4d92-af54-2480c0358341/:tab` tabs — plus all `12` coach-accessible routes as `zz_coach` (`71` route checks total, `6` viewport/theme combinations each = `426` layout states).
- **Results (`71` passed, `0` failed, `0` blocked):**
  - `0` JS `pageerror` exceptions, `0` HTTP `4xx`/`500` responses, `0` blank screens, `0` error boundaries, and `0` horizontal page-level overflows (`documentElement.scrollWidth <= window.innerWidth + 1`) at `1440px`, `768px`, and `390px` in both `light` and `dark` modes.
  - Dark mode (`data-theme="dark"`) switched cleanly (`rgb(18, 18, 17)` body / `rgb(27, 26, 25)` cards) across all routes; re-checked `/today`, `/workspace`, and `/schedule/day` after transition settled to confirm KPI cards and batch cards stay dark and readable.
  - Expected `503` responses occurred on engine-dependent endpoints (`/api/engine/*`, `/api/schedule/engine/*`, `/api/vacant-batches`, `/api/waiting-lists/*`, `/api/planning/capacity`) while scheduler is down. Stand-in's `student_class_statuses` RPC stub also returned `read 0 of unknown rows`, triggering `503` (`incomplete list`) on `/api/attendance/status-summary` (`/today`, `/coaches/work`), `/api/class-reports/markers` (`/class-reports`, `/workspace`), and `/api/class-statuses` (`/students/:id/schedule`, `/students/:id/attendance`), with graceful `"Could not be read just now. [Try again]"` UI fallbacks.
  - Minor layout observation (logged in Section 8 / Low): at `1440px` when a vertical scrollbar is present, the rightmost tab in wide tab bars overflows inside its tab strip (`Engine r...` on `/settings/engine`; `Tournamen` and `Holidays` off-right on `/schedule/attention`) with page-level `overflowX = false`.

### Part F — Access control & coach data leak audit
- Scripts: `%TEMP%\clevermate-gemini-1231-big\part_f.py`, `%TEMP%\clevermate-gemini-1231-big\verify_f_pii.py`, `%TEMP%\clevermate-gemini-1231-big\check_all_coach_net.py`.
- **`zz_coach` direct URL access (`67` routes):**
  - Every staff-only, admin-only, and Super Admin-only route (`/approvals`, `/schedule*`, `/messages`, `/coaches*`, `/batches`, `/attendance`, `/month-end`, `/fees`, `/achievements`, `/contacts`, `/age-groups`, `/family-app*`, `/family-notices`, `/academy-achievements`, `/audit`, `/settings*`, `/setup`, `/security/*`) refused access cleanly with `"Page not found · This page does not exist or is not available for your account."` (`/approvals` explained `"Approvals are for the attendance approvers a Super Admin chose. Your own requests are in My Requests."`).
  - Direct navigation to `/students/:id/achievements`, `/students/:id/fees`, and `/students/:id/contact` rendered the read-only coach view (`"Student profile · Level, syllabus, attendance and tournaments. View only."`) with no fee, contact, or achievement tabs.
- **`zz_coach` network response body inspection (`/api/*` + `:3301/rest/v1/*` + `:3301/auth/v1/*`):**
  - Inspected all JSON payloads across coach routes (`/today`, `/workspace`, `/my-classes`, `/my-students`, `/students`, `/students/:id/*`, `/curriculum`, `/class-reports`, `/more*`). `/rest/v1/students` only exposed `id, full_name, chesscom_username, lichess_username, joining_date, level, assigned_coach_id, status, left_at, left_by, created_by, created_at` (zero phone, email, address, parent name, fee, or admin note).
  - Direct `fetch` probes as `zz_coach` to `:3301/rest/v1/students?select=*`, `student_contacts`, and `fee_payments` returned `403` (`"permission denied"`, Postgres `42501`); `/api/fees/history`, `/api/contacts/students/:id`, `/api/records/settings`, `/api/locks` all returned `403` (`"Admins only."`).
- **`zz_admin` Super Admin & Approver checks (`12` routes):**
  - All `7` Super Admin-only routes (`/setup`, `/settings/security`, `/settings/deletion`, `/family-app/settings`, `/security/reset-pin`, `/security/verify-email`, `/security/reset-owner-pin`) plus `/approvals` rendered `"Page not found · This page does not exist or is not available for your account."`; `GET /api/family-app/settings` returned `403` (`"Super Admin only."`). Admin-permitted pages (`/settings/users`, `/audit`, `/fees`, `/contacts`) loaded normally.

### Part G — End-to-end user journeys, edge inputs, and keyboard checks (`10` passed, `0` failed, `0` blocked)
1. **Student created → attendance recorded → reversed → verified everywhere (`passed`):** Created `zz_test_G1` (`CMG1006`, Level 1, Group, Evening availability). Recorded direct attendance via `/approvals?tab=direct` for `2026-12-31` `18:00` with `ZZ COACH`; `/attendance` showed `1` done (`8%`, `11` left) and `/students/:id/attendance` showed `1/12 classes` and `1 counted`. Reversed it with reason `"Part G correction"`; quota restored (`0/12 classes`, `0 counted`, `/attendance` `0` done). Both `Attendance · direct entry` and `Attendance · reversed` appeared in `/audit?module=attendance`.
2. **New coach created → levels & hours set → class scheduled (`passed`):** Created `zz_test_G2` (`zz_test_g2`, eligible L1–L3; note password `Password123` was rightly refused with 400 `"That password is too common and easy to guess..."`), set Evening working hours (`Mon–Sat 5:00 PM–9:00 PM`) via `Edit coach profile` → `Set working hours and preferred times`, and scheduled a class on `Coaches → Classes` (`18:00`–`19:00`, `Zz_test_g1`, `Chessboard introduction`); coach row showed `Classes 1` and `Works: Mon–Sat 5:00 PM–9:00 PM`.
3. **Fee entered → corrected (voided & re-recorded) → verified on Today, student profile & Audit (`passed`):** On `/fees`, marked Dec 2026 paid `₹3,000` (`Initial Part G fee`) for `zz_test_G1`, confirmed `Collected ₹3,000` after counter settled, undid payment (`Wrong amount entered` — undo button stays disabled until reason typed), and recorded corrected `₹2,500` (`Corrected Part G fee`). `/fees` showed `Collected ₹2,500`, `/today` showed `Fees collected in December ₹2,500`, `/students/:id/fees` listed both active and voided payments, and `/audit?module=fees` recorded `Fee · payment recorded` (`₹3000`), `Fee · payment voided`, and `Fee · payment recorded` (`₹2500`).
4. **Coach class log → Weekly class reports & Audit (`passed`):** Signed in as `zz_coach` on `/workspace`, added class on `2026-12-31` (`19:00`–`20:00`, topic `Movement of each piece`). Both `/workspace` and `zz_owner`'s `/class-reports` (`4 student reports · 4 classes`) displayed `Movement of each piece`, and `/audit` recorded `Class · create` and `Class log · students linked`.
5. **Student soft-deleted → restored from Deleted tab → Audit (`passed`):** Deleted `zz_test_G1` (`Reason: Part G delete test`), verified `Deleted 1` tab (`Zz_test_g1 CMG1006 · deleted ... by zz Owner`), clicked `Restore`, confirmed return to `Current students` (`CMG1006`). `/audit` recorded `Student · deleted`, `Student · restored`, and `Student · delete undone`.
6. **Setting changed & restored → Audit (`passed`):** Toggled `Contacts required` on `/settings/validation` and restored it; `/audit` logged `Settings · contacts required · value: false → true` and `true → false`.
7. **Special characters in search boxes (`passed`):** Entered `' OR 1=1--`, `%_%`, `<b>...</b>` across `/students`, `/coaches`, `/class-reports`, and `/audit` search fields; zero crashes, zero unescaped markup execution, clean empty states.
8. **Very long name & long search inputs (`passed`):** Tested `130`-char student name `zz_Long_AAAA...` in `Add student`; input enforces `maxLength=120` (`typedLen: 120`), saved cleanly, and `/students` table stayed within `scrollWidth 1690 <= innerWidth 1707`. Long `130–150`-char search strings across `/students`, `/coaches`, `/class-reports`, `/audit` caused no errors or overflow.
9. **Keyboard-only (`Tab`, `Escape`) in 3 forms (`passed`):** Verified focus traversal (`Tab`) and `Escape` dismissal across `Edit student`, `Add student`, `Fees` payment modal, and `Create Coach Account`; all closed cleanly on `Escape` (note `Add New Batch` exception already logged in F02).
10. **Audit log completeness check (`passed`):** Verified `182` total entries on `/audit` covering student, coach, attendance, fee, class log, and setting mutations by `zz Owner`, `zz Admin`, `ZZ COACH`, and `System`.

## 7. Blocked and not run, with the reason

- Part A (`docs/GEMINI_TESTS_2026-12-31_L3a2.md`): not run (skipped because `docs/fixes/GEMINI_REPORT_2026-12-31_L3a2.md` already exists).
- Part B engine-dependent flows: `Schedule → Day Planner`, `Week`, `Full schedule`, `Student schedule`, `Coach schedule`, `Month plans`, `Action Center → Schedule issues / Vacant batches`, `Batches` master list/create, `Tournaments → Find players` (month not built), `Holidays → Preview` confirm, `Convert batch type` confirm, `Break` confirm, `Student left` confirm, `Change level` confirm, and `Break handover` class hand-over — all `blocked: engine` in stand-in (real Python engine only serves weekly search here; 503 `Scheduler is waking up…`).

## 8. Anything strange (also small things)

- On Schedule month header (`December 2026 Schedule` / `January 2027 Schedule`), the `>` chevron icon button has accessible name `"Next month"` right next to the text button `"Next month"`, so there are two buttons with the name `Next month`.
- On initial page load before sign-in (first tab), `POST http://127.0.0.1:3301/auth/v1/token?grant_type=refresh_token` returned `400 Bad Request` (stale/empty refresh check; did not occur on fresh isolated context).
- On `Add student`, `Classes start from` accepted a date before the joining date (`2026-12-01` vs joining `2026-12-31`) without warning, whereas `Break`, `Student left`, and `Record attendance directly` all block dates before joining date.
- On `Approvals → Record attendance directly`, clicking `Today` clears the `Students who attended` list.
- On `Student profile → Breaks & level`, `Change level` stays disabled until `Reason` is filled, even though `Reason` is not marked with `*`.

# Configuration coverage

Checklist for `prompts/DYNAMIC_ACADEMY_ENGINE_PROMPT.md` Part 10.1. Every page, web API route, scheduler endpoint, engine module
and database rule, with the settings it depends on and its status. The lists were generated on 2026-12-16 from the real route registry, the page
router, the scheduler decorators and a database with every migration applied, so nothing is listed from memory.

**Status**: `not checked` → `fixed` (reads the configuration, tested with two configurations) or `not affected` (with the reason).
The work is done when no row says `not checked`.

**Filled in on 2026-12-17 (step 7e), from the list "Depends on" and a new scan, not by opening each row.** `built` = every setting the row depends on is read
from the configuration since the step named; it becomes `fixed` when the test report of that step is clean. **2026-12-18:** every `built` row is now
`fixed`: the test of steps 4 to 8 and its two retests are clean (`web/.mockcheck/STEPS4_8_REPORT.md`, `STEPS4_8_RETEST_REPORT.md`, `STEPS4_8_RETEST2_REPORT.md`). `step 9` = one academy per database, which is step 9. **Owner, 2026-12-18:** step 9 is not built in Clevermate, which is one academy; those 75 rows are `not affected` here (the multi-branch project's work).
The new scan of the web code, the engine and all functions and rules of a migrated database found eight fixed values that were still in use, all changed in
step 7e: two sentences with "12", the Sunday lock of make-up times, the weekday list of the waiting lists (page, server, database), start times four forms
begin with, the name "Evening" of the availability button, and the weekdays in the engine's "first-choice time" proposals.
The review after it (2026-12-17) found four more, changed too: another coach allowed on every Sunday, 12 classes for an uploaded row without a count,
the fixed hours of a trainer nobody gave any, and "Friday" as the first weekday of the capacity what-if.

**Depends on** — L levels · B batch types · H working days, hours, slots · C coach rules (one class at a time / parallel) · T tournaments ·
Q quota · E engine rules · S timetable style and import · Z time zone. Found by scanning each row's own code; confirmed by hand when the row is checked.
Every row that reads business data also depends on **the academy it belongs to** (Part 6), so that is not repeated.

**Since step 2 (2026-12-16)** levels (L) and batch types (B) are read from the configuration everywhere. Two guards prove it and count what is
left (`web/server/lib/fixedValues.test.ts`, `scheduler/tests/test_fixed_values.py`). So the numbers for L and B in the column "Hard-coded spots"
are the state before step 2. The rows keep their status until step 7, because a row is done only when all its settings are checked.
**Since step 3 (2026-12-17)** the engine and the integrity check follow the coach rules (C): `scheduler/app/engine/coach_capacity.py`. Their page
is Settings → Academy Configuration (step 6).

**Hard-coded spots** — lines that name a batch type, level, day, time or time zone (`B:4` = 4 lines). A scan, not a verdict: some are labels that may stay.

| Part of the checklist | Rows | Fixed | Not affected | Not checked |
|---|---|---|---|---|
| Pages, tabs, shared screens and code | 89 | 73 | 16 | 0 |
| Web API routes and server code | 296 | 140 | 156 | 0 |
| Scheduler endpoints | 153 | 91 | 62 | 0 |
| Engine modules | 90 | 85 | 5 | 0 |
| Database (2 tables came with step 4) | 138 | 62 | 76 | 0 |
| **Total** | **766** | **451** | **315** | **0** |

## 1. Pages

| # | Page | Address | Files | Depends on | Hard-coded spots | Status |
|---|---|---|---|---|---|---|
| P1 | Today (staff and coach) | `/today` | `pages/TodayPage.tsx`, `features/today/*` | L B H T Q Z | B:3 | fixed (step 2, 4a, 4b, 7a) |
| P2 | Approvals | `/approvals` | `pages/ApprovalsPage.tsx` | L B Q Z | – | fixed (step 2, 4a, 7a) |
| P3 | Schedule (12 tabs, below) | `/schedule` | `pages/SchedulePage.tsx` | L B H C T S | – | fixed (step 2, 3, 4a, 4b, 5) |
| P4 | Messages (WhatsApp texts) | `/messages` | `pages/MessagesPage.tsx` | L B H T Z | H:1 | fixed (step 2, 4a, 4b, 7a) |
| P5 | Students + add / edit form, trash, actions | `/students` | `components/students/*`, `features/students/*` | L B H T Q Z | B:16 H:1 T:2 Z:4 | fixed (step 2, 4a, 4b, 7a) |
| P6 | Student profile (every tab) | `/students/:id/:tab` | `pages/StudentProfilePage.tsx`, `pages/CoachStudentPage.tsx`, `features/students/*` | L B H T Q Z | B:15 H:1 T:2 Z:5 | fixed (step 2, 4a, 4b, 7a) |
| P7 | Coaches, coach panel, coach rules | `/coaches` | `components/admin/*`, `features/coaches/*` | L B H C T Z | B:3 H:2 T:2 | fixed (step 2, 3, 4a, 4b, 7a) |
| P8 | Coach attendance | `/coaches/attendance` | `pages/CoachAttendancePage.tsx`, `features/coachAttendance/*` | L B C T Z | – | fixed (step 2, 3, 4a, 7a) |
| P9 | Coach work | `/coaches/work` | `pages/CoachWorkPage.tsx`, `features/schedule/CoachWorkload.tsx` | L B H C T | – | fixed (step 2, 3, 4a, 4b) |
| P10 | Coach priority | `/coaches/priority` | `pages/CoachPriorityPage.tsx` | L E | – | fixed (step 2, 4c) |
| P11 | Break handover | `/coaches/handover` | `pages/BreakHandoverPage.tsx`, `features/handover/*` | L B H C | – | fixed (step 2, 3, 4b) |
| P12 | Batches + vacant batches + compensation | `/batches` | `pages/BatchesPage.tsx`, `features/vacantBatches/*`, `features/compensation/*` | L B H C T Q | B:8 L:1 T:13 Z:1 | fixed (step 2, 3, 4a, 4b) |
| P13 | Attendance & quota | `/attendance` | `pages/AttendancePage.tsx`, `features/attendance/*` | L B T Q Z | – | fixed (step 2, 4a, 7a) |
| P14 | Month-end close | `/month-end` | `pages/MonthEndPage.tsx` | Q S Z | B:1 | fixed (step 4a, 5, 7a) |
| P15 | Fees | `/fees` | `pages/FeesPage.tsx` | L B Z | – | fixed (step 2, 7a) |
| P16 | Achievements | `/achievements` | `pages/AchievementsPage.tsx` | L T Z | L:1 | fixed (step 2, 4a, 7a) |
| P17 | Contacts | `/contacts` | `pages/ContactsPage.tsx` | L B | – | fixed (step 2) |
| P18 | Tournament age segregation | `/age-groups` | `pages/AgeSegregationPage.tsx`, `features/ageSegregation/*` | L B T Z | B:1 | fixed (step 2, 4a, 7a) |
| P19 | Audit log | `/audit` | `pages/AuditPage.tsx` | Z | B:1 Z:2 | fixed (step 7a) |
| P20 | Curriculum | `/curriculum` | `components/curriculum/*` | L | – | fixed (step 2) |
| P21 | Weekly class reports | `/class-reports` | `components/reports/*` | L B H Z | – | fixed (step 2, 4b, 7a) |
| P22 | Settings (10 tabs, below) | `/settings` | `pages/SettingsPage.tsx` | all | B:1 | fixed (step 2, 3, 4a, 4b, 4c, 5, 7a) |
| P23 | Coach workspace (daily class log) | `/workspace` | `components/Workspace.tsx`, `components/BatchModal.tsx`, `components/BatchCard.tsx`, `components/SyllabusPanel.tsx`, `components/DailyReportSection.tsx` | L B H Z | H:3 | fixed (step 2, 4b, 7a) |
| P24 | Coach: My students | `/my-students` | `pages/coach/MyStudentsPage.tsx` | L B Q | B:1 | fixed (step 2, 4a) |
| P25 | Coach: More | `/more` | `pages/coach/MorePage.tsx` | – | – | not affected (uses none of these settings) |
| P26 | Coach: My requests | `/more/requests` | `pages/coach/MyRequestsPage.tsx` | L B | – | fixed (step 2) |
| P27 | Coach: My schedule (+ .ics) | `/more/schedule` | `pages/coach/MySchedulePage.tsx` | L B H C T Z | – | fixed (step 2, 3, 4a, 4b, 7a) |
| P28 | Profile and password | `/more/profile` | `pages/coach/ProfilePage.tsx` | L H | – | fixed (step 2, 4b) |
| P29 | Change password | `/account/password` | `components/LoginScreen.tsx` | – | – | not affected (uses none of these settings) |
| P30 | Login screen | `(no route)` | `components/LoginScreen.tsx` | – | – | not affected (uses none of these settings) |
| P31 | PIN and e-mail recovery | `/security/reset-pin, /verify-email, /reset-owner-pin` | `pages/PinResetPage.tsx` | – | – | not affected (uses none of these settings) |
| P32 | Not found | `*` | `App.tsx` | – | B:2 | not affected (uses none of these settings) |

### Schedule tabs

| # | Tab | File | Depends on | Hard-coded spots | Status |
|---|---|---|---|---|---|
| ST1 | Day Planner | `DayPlanner.tsx`, `ClassEditor.tsx`, `MoveStudentDialog.tsx`, `RescheduleDialog.tsx` | L B H C T | B:4 T:3 | fixed (step 2, 3, 4a, 4b) |
| ST2 | Week | `WeekView.tsx` | L B H T | – | fixed (step 2, 4a, 4b) |
| ST3 | Full schedule | `FullSchedule.tsx` | L B H T | – | fixed (step 2, 4a, 4b) |
| ST4 | Student schedule | `PersonSchedule.tsx` | L B H T Q | – | fixed (step 2, 4a, 4b) |
| ST5 | Coach schedule | `PersonSchedule.tsx` | L B H C T | – | fixed (step 2, 3, 4a, 4b) |
| ST6 | Month plans | `MonthPlans.tsx`, `BuildScheduleDialog.tsx`, `RebuildMonthButton.tsx`, `MonthBar.tsx` | L B S E | B:2 Z:2 | fixed (step 2, 4c, 5) |
| ST7 | Action Center | `ActionCenter.tsx`, `ActionCenterBoard.tsx`, `*` | L B H C T Q | B:6 H:1 | fixed (step 2, 3, 4a, 4b) |
| ST8 | Waiting lists | `WaitingLists.tsx` | L B H E | H:1 | fixed (step 2, 4b, 4c) |
| ST9 | Changes | `EngineChanges.tsx`, `RecentChanges.tsx` | E Z | Z:2 | fixed (step 4c, 7a) |
| ST10 | Capacity | `CapacityPanel.tsx` | L B H C E | H:1 T:1 | fixed (step 2, 3, 4b, 4c) |
| ST11 | Tournaments | `TournamentsPanel.tsx` | L B T | B:3 H:2 T:3 | fixed (step 2, 4a) |
| ST12 | Holidays | `HolidaysPanel.tsx`, `AbsenceSections.tsx` | H T | – | fixed (step 4a, 4b) |

### Settings tabs

| # | Tab | File | Depends on | Hard-coded spots | Status |
|---|---|---|---|---|---|
| SE1 | Academy | `AcademySettings.tsx`, `LogoSettings.tsx`, `TournamentTargetsSettings.tsx`, `MailSettings.tsx` | L T Z | – | fixed (step 2, 4a, 7a) |
| SE2 | Academy configuration → becomes **Academy setup** | `AcademyConfigSettings.tsx` | all | B:1 H:2 T:7 Z:1 | fixed (step 2, 3, 4a, 4b, 4c, 5, 7a) |
| SE3 | Users | `AdminDashboard.tsx` | L | B:1 | fixed (step 2) |
| SE4 | Holidays | `HolidaysPanel.tsx` | H | – | fixed (step 4b) |
| SE5 | Validation | `ValidationSettings.tsx` | – | – | not affected (uses none of these settings) |
| SE6 | Page locks & PINs | `SecuritySettings.tsx`, `ForcePinSettings.tsx`, `OwnerPinForgot.tsx`, `OwnerLoginIdCard.tsx` | – | – | not affected (uses none of these settings) |
| SE7 | Dashboard links | `dashboardLinks.tsx` | – | – | not affected (uses none of these settings) |
| SE8 | Deletion & archive | `managerPages.tsx` | – | – | not affected (uses none of these settings) |
| SE9 | Master data import | `ImportSettings.tsx` | L B H S | – | fixed (step 2, 4b, 5) |
| SE10 | Engine rules | `EngineSettings.tsx`, `EnginePolicySettings.tsx`, `EngineExplained.tsx`, `LearningSuggestions.tsx` | E B H Q | B:3 | fixed (step 2, 4a, 4b, 4c) |

### Shared screens, exports and the PWA

| # | Item | File | Depends on | Hard-coded spots | Status |
|---|---|---|---|---|---|
| X1 | Global search | `features/search/*` | L B | – | fixed (step 2) |
| X2 | Sidebar, bottom bar, titles (hide tournaments when off) | `app/AppShell.tsx`, `lib/navigation.ts` | T | – | fixed (step 4a) |
| X3 | Availability editor and presets | `components/people/AvailabilityEditor.tsx` | H | H:1 | fixed (step 4b) |
| X4 | Topic picker | `components/classForm/*` | L | – | fixed (step 2) |
| X5 | Charts (more than 8 series colours) | `components/charts/*` | L B | B:2 | fixed (step 2) |
| X6 | Level and batch badges, class markers | `features/schedule/shared.tsx`, `features/schedule/ClassMarkers.tsx` | L B T | B:1 | fixed (step 2, 4a) |
| X7 | Shared types: level list 1–10 | `types.ts` | L B | B:1 L:2 H:2 T:2 | fixed (step 2) |
| X8 | Timetable PDF / print | `features/schedule/DispatchDialog.tsx`, `features/schedule/timetables.ts` | L B H Z | Z:1 | fixed (step 2, 4b, 7a) |
| X9 | WhatsApp daily report text | `lib/reportUtils.ts` | L B H | – | fixed (step 2, 4b) |
| X10 | Syllabus text | `lib/syllabus.ts` | L | – | fixed (step 2) |
| X11 | Date helpers | `lib/dateUtils.ts` | H Z | H:5 T:2 Z:1 | fixed (step 4b, 7a) |
| X12 | Break and leave dialogs | `features/absences/RescheduleDialog.tsx` | H C | H:1 | fixed (step 3, 4b) |
| X13 | Dashboard cards and notes | `features/home/*` | – | – | not affected (uses none of these settings) |
| X14 | PWA install and offline notice | `components/PWAInstallButton.tsx`, `components/OfflineIndicator.tsx` | – | – | not affected (uses none of these settings) |

### Shared code used by both browser and server (`web/shared`)

| # | File | Depends on | Hard-coded spots | Status |
|---|---|---|---|---|
| SH1 | `academyConfig.ts` | L B H C T Q S | B:4 H:3 T:12 | fixed (step 2, 3, 4a, 4b, 5) |
| SH2 | `accounts.ts` | C | – | fixed (step 3) |
| SH3 | `ageSegregation.ts` | C T S Z | – | fixed (step 3, 4a, 5, 7a) |
| SH4 | `coachAttendance.ts` | L B H C T S Z | B:2 Z:1 | fixed (step 2, 3, 4a, 4b, 5, 7a) |
| SH5 | `compensationTimings.ts` | H T S | H:1 T:3 | fixed (step 4a, 4b, 5) |
| SH6 | `contactRules.ts` | E | – | fixed (step 4c) |
| SH7 | `dashboardLinks.ts` | H | – | fixed (step 4b) |
| SH8 | `egressBudgets.ts` | L S Z | – | fixed (step 2, 5, 7a) |
| SH9 | `features.ts` | – | – | not affected (uses none of these settings) |
| SH10 | `fide.ts` | Z | – | fixed (step 7a) |
| SH11 | `handover.ts` | L B H C Z | B:3 | fixed (step 2, 3, 4b, 7a) |
| SH12 | `levels.ts` | L C | L:1 | fixed (step 2, 3) |
| SH13 | `lockPresence.ts` | S | – | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| SH14 | `lockTimer.ts` | – | – | not affected (uses none of these settings) |
| SH15 | `messages.ts` | H T S Z | – | fixed (step 4a, 4b, 5, 7a) |
| SH16 | `names.ts` | – | – | not affected (uses none of these settings) |
| SH17 | `operational.ts` | B C Q | – | fixed (step 2, 3, 4a) |
| SH18 | `percentScale.ts` | C S | – | fixed (step 3, 5) |
| SH19 | `privateNotes.ts` | – | – | not affected (uses none of these settings) |
| SH20 | `readColumns.ts` | L B H | – | fixed (step 2, 4b) |
| SH21 | `roles.ts` | L | – | fixed (step 2) |

## 2. Web API routes

263 routes in 37 files, from the live route registry. "Hard-coded spots" is per file, in its heading.

### `absences.ts` — 14 · hard-coded spots: –

| # | Route | What | Who | Depends on | Status |
|---|---|---|---|---|---|
| W1 | `GET /api/absences` | Absence / holiday cases (Action Center sections), with counts | staff | S Z | fixed (step 5, 7a) |
| W2 | `POST /api/absences/:id/options` | Make-up options for one case (engine: same coach first, free seats, every rule) + tournaments | staff | T S Z | fixed (step 4a, 5, 7a) |
| W3 | `POST /api/absences/cancel` | Cancel absence cases (no compensation; reason required) | staff | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W4 | `POST /api/absences/hold` | Put absence cases on hold (note, remind date) | staff | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W5 | `POST /api/absences/reopen` | Undo a Hold / Cancel (case back to open) | staff | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W6 | `POST /api/absences/reschedule/preview` | Preview make-up classes for one or many cases (checked by the engine, nothing saved) | staff | H C S | fixed (step 3, 4b, 5) |
| W7 | `GET /api/change-sets` | Change sets (holiday / make-up / tournament history with Undo) | staff | T S | fixed (step 4a, 5) |
| W8 | `POST /api/change-sets/:id/apply` | Apply a previewed change set (engine all-or-nothing, records, re-publish) | staff | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W9 | `POST /api/change-sets/:id/discard` | Discard a preview | staff | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W10 | `POST /api/change-sets/:id/undo` | Undo an applied change set (refused once a class it created was attended) | staff | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W11 | `GET /api/class-statuses` | "Absent" everywhere: attended / absent / waiting / not submitted / holiday per student per class (coach: own … | user | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W12 | `GET /api/my/absences` | Coach: absences of my own classes and students (read only) | user | C S | fixed (step 3, 5) |
| W13 | `POST /api/schedule/single/options` | One-class options for a student missing classes (engine; nothing saved) | staff | T S | fixed (step 4a, 5) |
| W14 | `POST /api/schedule/single/preview` | Preview booking one class for a student (checked by the engine, nothing saved) | staff | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |

### `academyConfig.ts` — 4 · hard-coded spots: –

| # | Route | What | Who | Depends on | Status |
|---|---|---|---|---|---|
| W15 | `GET /api/academy-config` | Academy Configuration (batch types, levels, hours, morning, tournaments, quota) — read by every form | staff | L H T Q S | fixed (step 2, 4a, 4b, 5) |
| W16 | `PUT /api/academy-config` | Save the configuration (version check, impact confirmation, audited) | staff 🔒settings | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W17 | `POST /api/academy-config/preview` | Check a proposed configuration: errors and what it would affect (changes nothing) | staff 🔒settings | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W18 | `GET /api/academy-config/versions` | Configuration history (who changed what, when, why) | staff 🔒settings | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |

### `accounts.ts` — 12 · hard-coded spots: Z:1

| # | Route | What | Who | Depends on | Status |
|---|---|---|---|---|---|
| W19 | `GET /api/account/availability` | Own teaching hours (what the scheduling engine uses), the Admin's preferred timing (read-only) and the … | user | H S | fixed (step 4b, 5) |
| W20 | `PUT /api/account/availability` | Coach: save own teaching hours (the engine follows them from the next build); checked like the Admin form; … | user | H S | fixed (step 4b, 5) |
| W21 | `PUT /api/account/display` | Own text size and font style (100–175 %, standard / easy to read, bold); follows the person to every device; … | user | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W22 | `POST /api/account/login-id` | The owner changes their own login ID (current password required; owner only, checked in the database; audited) | super_admin | – | not affected (uses none of these settings) |
| W23 | `POST /api/account/password` | Change own password | user | – | not affected (uses none of these settings) |
| W24 | `PATCH /api/account/profile` | Update own profile | user | – | not affected (uses none of these settings) |
| W25 | `POST /api/admin/data/clear-all` | Super Admin + Force delete PIN + DELETE: clear all data (every student, the whole schedule, holidays, … | super_admin 🔒settings | L | fixed (step 2) |
| W26 | `POST /api/admin/users` | Create account (one of the five role combinations; an Admin never creates a Super Admin one) | staff 🔒settings | – | not affected (uses none of these settings) |
| W27 | `PATCH /api/admin/users/:id` | Update account / change role combination (Super Admin) / activate · deactivate; never the owner account | staff 🔒settings | – | not affected (uses none of these settings) |
| W28 | `PUT /api/admin/users/:id/coach` | Add / update coach role | staff 🔒settings | – | not affected (uses none of these settings) |
| W29 | `POST /api/admin/users/:id/delete` | Super Admin: delete an inactive / left account (Coach, Admin, Super Admin) completely; never the owner; … | super_admin 🔒settings | – | not affected (uses none of these settings) |
| W30 | `POST /api/admin/users/:id/reset-password` | Reset password (never the owner account; Admins never a Super Admin) | staff 🔒settings | – | not affected (uses none of these settings) |

### `actionCenter.ts` — 6 · hard-coded spots: –

| # | Route | What | Who | Depends on | Status |
|---|---|---|---|---|---|
| W31 | `GET /api/action-center/clashes` | Reschedule coach clashes waiting for a decision (both classes on each card) | staff | C S | fixed (step 3, 5) |
| W32 | `POST /api/action-center/clashes/:id/dismiss` | Keep the class where it is (with a reason; audited) | staff | C S | fixed (step 3, 5) |
| W33 | `POST /api/action-center/clashes/:id/options` | A clash card: the two ways out (the coach keeps the other class / takes the moved one), each with the free … | staff | C S | fixed (step 3, 5) |
| W34 | `POST /api/action-center/clashes/:id/preview` | Settle a clash the chosen way → a Reschedule change set (apply closes the card; Undo opens it again) | staff | H C S | fixed (step 3, 4b, 5) |
| W35 | `POST /api/action-center/fix-all/preview` | Fix all safe ones: every one-click fix that moves nobody and needs no OK, as ONE change set (one Undo); the … | staff | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W36 | `POST /api/action-center/fix/preview` | Action Center v2: a fix by reference → the engine checks every class → a change set preview (apply / undo … | staff | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |

### `ageSegregation.ts` — 1 · hard-coded spots: –

| # | Route | What | Who | Depends on | Status |
|---|---|---|---|---|---|
| W37 | `GET /api/contacts/age-segregation` | Tournament Age Segregation: current students by Under 7 … Under 30 (overlapping), live age from the date of … | staff 🔒contacts | C T S Z | fixed (step 3, 4a, 5, 7a) |

### `attendance.ts` — 14 · hard-coded spots: –

| # | Route | What | Who | Depends on | Status |
|---|---|---|---|---|---|
| W38 | `GET /api/attendance/approvers` | "Choose approvers": Admin and Super Admin accounts with their approver switch (Super Admins always approve) | approver | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W39 | `PUT /api/attendance/approvers` | Super Admin: choose the Admin approvers (Admin / Admin + Coach accounts, at most 3; audited) | super_admin | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W40 | `POST /api/attendance/direct` | Approver: record attendance directly | approver | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W41 | `POST /api/attendance/finish` | Coach: Finish class (class log + attendance request, one transaction) | user | B S | fixed (step 2, 5) |
| W42 | `GET /api/attendance/history` | Staff: a student's official attendance records (and reversals) | staff | H T S | fixed (step 4a, 4b, 5) |
| W43 | `GET /api/attendance/quota` | Quota dashboard for a month (coach: own students only) | user | T Q S | fixed (step 4a, 5) |
| W44 | `PUT /api/attendance/quota` | Staff: set a student's monthly quota (manual override) | staff | Q S | fixed (step 4a, 5) |
| W45 | `POST /api/attendance/records/:id/correct` | Approver: correct an attendance record (reverse + record the right class/student) | approver | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W46 | `POST /api/attendance/records/:id/reverse` | Approver: reverse an official attendance record | approver | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W47 | `GET /api/attendance/requests` | Requests (approvers: all; everyone else: their own) with roster differences | user | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W48 | `POST /api/attendance/requests/:id/review` | Approver: approve / reject (per student) one request (own requests too, Q59) | approver | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W49 | `POST /api/attendance/requests/:id/withdraw` | Coach: withdraw own pending request | user | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W50 | `POST /api/attendance/requests/approve-matching` | Approver: approve all requests that match the schedule exactly | approver | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W51 | `GET /api/attendance/status-summary` | Official attendance per day and per coach for a date range (So far this month, Coach workload) | staff | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |

### `audit.ts` — 2 · hard-coded spots: –

| # | Route | What | Who | Depends on | Status |
|---|---|---|---|---|---|
| W52 | `GET /api/audit/events` | Audit page: every history by module (who, what, where, when, result, before → after); locked modules only … | staff | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W53 | `GET /api/recent-changes` | Recent changes (feed + pop-ups): schedule, people, Action Center and configuration changes, saved or refused | staff | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |

### `coachAttendance.ts` — 4 · hard-coded spots: –

| # | Route | What | Who | Depends on | Status |
|---|---|---|---|---|---|
| W54 | `GET /api/coach-attendance` | Coach attendance: every coach's numbers for one month | staff | S Z | fixed (step 5, 7a) |
| W55 | `GET /api/coach-attendance/coaches/:id` | Coach attendance: one coach's classes, numbers, weeks and class split for a month or a week | staff | L B H S Z | fixed (step 2, 4b, 5, 7a) |
| W56 | `GET /api/coach-attendance/coaches/:id/months` | Coach attendance: the months with records or published classes for one coach (month picker) | staff | S Z | fixed (step 5, 7a) |
| W57 | `POST /api/coach-attendance/records/:id/verify` | Coach attendance: an admin verifies or overrides one class (Present / Absent / Pending / Cancelled + note), … | staff | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |

### `coachPriority.ts` — 4 · hard-coded spots: Z:1

| # | Route | What | Who | Depends on | Status |
|---|---|---|---|---|---|
| W58 | `GET /api/coach-priority` | Every active level with its coaches in priority order (rank, tier, effective order) | staff 🔒settings | L S | fixed (step 2, 5) |
| W59 | `POST /api/coach-priority/:level/op` | One change to a level’s list: move (up / down / to a place), add, remove (classes untouched, flagged), tier | staff 🔒settings | L S | fixed (step 2, 5) |
| W60 | `POST /api/coaches/:id/depart` | A coach left the academy: off every level list, coaching inactive, future classes kept and returned for review | staff 🔒settings | L S | fixed (step 2, 5) |
| W61 | `PATCH /api/coaches/:id/tier` | A coach’s default tier (PRIMARY, NORMAL, LAST_RESORT) for every level without an override | staff 🔒settings | L S | fixed (step 2, 5) |

### `coachProfile.ts` — 1 · hard-coded spots: H:2 T:1 Z:1

| # | Route | What | Who | Depends on | Status |
|---|---|---|---|---|---|
| W62 | `GET /api/coaches/:id/classes` | A coach’s classes of the month by weekly slot, with batch, type, level, dates and students (names and IDs … | staff | L B H S Z | fixed (step 2, 4b, 5, 7a) |

### `compensationRequests.ts` — 10 · hard-coded spots: T:13

| # | Route | What | Who | Depends on | Status |
|---|---|---|---|---|---|
| W63 | `GET /api/compensation-requests` | Compensation requests (Action Center · Compensation): month / status / student filters, what is left to give | staff | Q S | fixed (step 4a, 5) |
| W64 | `POST /api/compensation-requests` | Create a compensation request (1–10 classes, day-wise times, Sunday override) — nothing is booked | staff | H T S Z | fixed (step 4a, 4b, 5, 7a) |
| W65 | `GET /api/compensation-requests/:id` | One compensation request + its classes as the schedule has them now | staff | H S | fixed (step 4b, 5) |
| W66 | `PUT /api/compensation-requests/:id` | Edit a compensation request (count, times, Sunday override, note) | staff | H T S | fixed (step 4a, 4b, 5) |
| W67 | `POST /api/compensation-requests/:id/approve` | Book the ticked compensation classes (one change set, all-or-nothing, re-sync, Undo) and record them on the … | staff | L Q S | fixed (step 2, 4a, 5) |
| W68 | `POST /api/compensation-requests/:id/cancel` | Cancel a compensation request (reason; the row and the classes already given are kept) | staff | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W69 | `POST /api/compensation-requests/:id/classes/remove` | Take one given compensation class out of the schedule (change set, Undo) and record it on the request | staff | H S | fixed (step 4b, 5) |
| W70 | `POST /api/compensation-requests/:id/classes/replace` | Move one given compensation class to another date / time / coach (change set, Undo) and record it on the … | staff | L H S | fixed (step 2, 4b, 5) |
| W71 | `POST /api/compensation-requests/scan` | Compensation dry run: ranked classes inside the times (saved request or form values) — nothing is saved | staff | H C T Q S Z | fixed (step 3, 4a, 4b, 5, 7a) |
| W72 | `GET /api/compensation-requests/student/:studentId` | Compensation form: a student's level, batch type, quota, classes, coach and own times for a month | staff | L Q S | fixed (step 2, 4a, 5) |

### `contacts.ts` — 9 · hard-coded spots: –

| # | Route | What | Who | Depends on | Status |
|---|---|---|---|---|---|
| W73 | `GET /api/contacts/birthdays` | Birthdays on a day (Today page) | staff 🔒contacts | S Z | fixed (step 5, 7a) |
| W74 | `POST /api/contacts/photo-upload` | Signed one-time upload URL for a person photo | staff 🔒contacts | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W75 | `GET /api/contacts/settings` | "Enable Required Details" toggle state | staff 🔒contacts | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W76 | `PUT /api/contacts/settings` | Turn "Enable Required Details" on / off (changes no records) | staff 🔒contacts | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W77 | `GET /api/contacts/staff` | Coach / staff contact list | staff 🔒contacts | S Z | fixed (step 5, 7a) |
| W78 | `PUT /api/contacts/staff/:id` | Save a coach's contact details | staff 🔒contacts | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W79 | `GET /api/contacts/students` | Student contact list (completeness, missing required) | staff 🔒contacts | S Z | fixed (step 5, 7a) |
| W80 | `GET /api/contacts/students/:id` | One student's contact details (Student Profile tab) | staff 🔒contacts | S Z | fixed (step 5, 7a) |
| W81 | `PUT /api/contacts/students/:id` | Save a student's contact details | staff 🔒contacts | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |

### `dashboardLinks.ts` — 3 · hard-coded spots: –

| # | Route | What | Who | Depends on | Status |
|---|---|---|---|---|---|
| W82 | `GET /api/dashboard-links` | Dashboard links: the link icons every role sees on the home dashboard (only those that are set) | user | H S | fixed (step 4b, 5) |
| W83 | `DELETE /api/dashboard-links/:slot` | Dashboard links: remove one — Admins and Super Admins, audited | staff | H S | fixed (step 4b, 5) |
| W84 | `PUT /api/dashboard-links/:slot` | Dashboard links: set one (label, https:// link, icon) — Admins and Super Admins, audited | staff | H S | fixed (step 4b, 5) |

### `engineEvents.ts` — 9 · hard-coded spots: –

| # | Route | What | Who | Depends on | Status |
|---|---|---|---|---|---|
| W85 | `GET /api/engine-events` | Schedule → Changes: the event log (every change that can touch the schedule), newest first, with each repair | staff | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W86 | `POST /api/engine-events/:id/dismiss` | No repair needed (with a reason; audited); a waiting proposal is discarded | staff | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W87 | `POST /api/engine-events/:id/repair` | Suggest a repair: the engine re-plans the change's neighbourhood (< 1.5 s); ops → a change set preview … | staff | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W88 | `POST /api/engine-events/auto` | Owner Q90: repairs that only add classes (a new or returning student) apply by themselves — run now (also … | staff | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W89 | `POST /api/engine-events/coach-away` | "Coach away": the coach and the days (logged, audited); its repair offers substitutes | staff | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W90 | `POST /api/schedule/reschedule/join-options` | Reschedule into an existing class: the classes on a date the students (all, or the ones picked) can join, … | staff | C S | fixed (step 3, 5) |
| W91 | `POST /api/schedule/reschedule/join-preview` | Reschedule into an existing class → a change set preview: the students join that class (kept exactly as it … | staff | H C S | fixed (step 3, 4b, 5) |
| W92 | `POST /api/schedule/reschedule/options` | Whole-class Reschedule: every coach's time on a date with the rule book's reasons, qualified coaches first … | staff | C S | fixed (step 3, 5) |
| W93 | `POST /api/schedule/reschedule/preview` | Whole-class Reschedule: the slot is checked again → a change set preview; a coach clash saves nothing and … | staff | L H C S | fixed (step 2, 3, 4b, 5) |

### `enginePrefs.ts` — 15 · hard-coded spots: H:1 T:1

| # | Route | What | Who | Depends on | Status |
|---|---|---|---|---|---|
| W94 | `PUT /api/coaches/:id/max-in-a-row` | A coach's most classes in a row (empty = no limit; audited) | staff | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W95 | `PUT /api/coaches/:id/max-per-week` | H9 upgrade 9: a coach's most classes a week, Monday–Sunday (empty = no limit; audited) | staff | T S | fixed (step 4a, 5) |
| W96 | `GET /api/engine/learning` | Learning from history (H9 upgrade 5): suggested scoring weights and students' strictness from accepted / … | staff 🔒settings | E S | fixed (step 4c, 5) |
| W97 | `POST /api/engine/preferences/infer` | Guess preferred times from current routines: dry run first (apply: false), then apply; never over a … | staff | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W98 | `GET /api/engine/rule-book` | The rule book in plain words: every hard rule once, with who may override it | staff | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W99 | `GET /api/engine/shadow` | Engine v2 shadow mode: the newest v1 vs v2 comparisons of a month (numbers only; nothing applied). ?task= … | staff 🔒settings | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W100 | `POST /api/engine/shadow/apply` | Apply the Engine v2 plan to an unpublished month: saved only if a fresh v2 build is exactly the comparison … | staff 🔒settings | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W101 | `GET /api/engine/shadow/apply/:taskId` | Progress / result of applying an Engine v2 plan (records and audits the build once) | staff 🔒settings | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W102 | `POST /api/engine/shadow/run` | Compare v1 and v2 for a month now (a queued, read-only engine task; poll GET /api/engine/shadow?task=...) | staff 🔒settings | L S | fixed (step 2, 5) |
| W103 | `GET /api/engine/shadow/runs/:runId` | One comparison with the Engine v2 proposal: KPIs before / after, who gets a different schedule and why, … | staff 🔒settings | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W104 | `GET /api/engine/switchover` | Engine v2 switch-over check (H8): per compared month v1 vs v2 with every difference explained, the integrity … | staff 🔒settings | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W105 | `GET /api/settings/engine-policy` | Settings → Engine policy: the saved policy and the engine's defaults (golden hour, held seats, churn budget, … | staff 🔒settings | E S | fixed (step 4c, 5) |
| W106 | `PUT /api/settings/engine-policy` | Settings → Engine policy: save (checked by the engine's policy model first; audited before → after) | staff 🔒settings | C E S | fixed (step 3, 4c, 5) |
| W107 | `GET /api/students/:id/time-preferences` | A student's preferred times (ranked starts, strictness, day wishes, temporary changes, source) | staff | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W108 | `PUT /api/students/:id/time-preferences` | Save a student's preferred times (validated and audited by the database; the engine follows on its next read) | staff | C S | fixed (step 3, 5) |

### `export.ts` — 1 · hard-coded spots: –

| # | Route | What | Who | Depends on | Status |
|---|---|---|---|---|---|
| W109 | `GET /api/admin/export` | Super Admin: download a JSON export (locked data only if unlocked now) | super_admin 🔒settings | S Z | fixed (step 5, 7a) |

### `fees.ts` — 7 · hard-coded spots: –

| # | Route | What | Who | Depends on | Status |
|---|---|---|---|---|---|
| W110 | `GET /api/fees/grid` | Fee table January–December for a year | staff 🔒fees | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W111 | `GET /api/fees/history` | A student's fee plans and payments | staff 🔒fees | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W112 | `POST /api/fees/payments` | Mark a month paid (or add an instalment) | staff 🔒fees | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W113 | `PATCH /api/fees/payments/:id` | Correct a payment (amount, date, remarks) | staff 🔒fees | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W114 | `POST /api/fees/payments/:id/void` | Undo a payment (void with a reason; never deleted) | staff 🔒fees | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W115 | `POST /api/fees/plans` | Set a student's monthly fee from a month on (history kept) | staff 🔒fees | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W116 | `GET /api/fees/summary` | Dashboard numbers (year, or one month) | staff 🔒fees | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |

### `forceDelete.ts` — 7 · hard-coded spots: –

| # | Route | What | Who | Depends on | Status |
|---|---|---|---|---|---|
| W117 | `GET /api/force-delete/accounts/:id` | Super Admin: what deleting this account removes (classes, class reports, attendance; students who lose this … | super_admin | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W118 | `POST /api/force-delete/accounts/:id` | Super Admin + Force delete PIN + DELETE: delete an account and everything it made; its students stay with no … | super_admin | – | not affected (uses none of these settings) |
| W119 | `GET /api/force-delete/pages/:page` | Super Admin: what one page's Force delete removes (counts, or the accounts it deletes and keeps) | super_admin | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W120 | `POST /api/force-delete/pages/:page` | Super Admin + Force delete PIN + DELETE: empty one page (Coaches tabs, Class reports, Curriculum, … | super_admin | L | fixed (step 2) |
| W121 | `GET /api/force-delete/pin` | Super Admin: is the Force delete PIN set, and am I the owner (never the PIN) | super_admin | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W122 | `PUT /api/force-delete/pin` | Owner only: set or change the Force delete PIN (4–8 digits, not the deletion PIN); audited without the PIN | super_admin 🔒settings | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W123 | `POST /api/force-delete/students` | Super Admin + Force delete PIN + DELETE: delete one or many students and everything linked, from every page … | super_admin | – | not affected (uses none of these settings) |

### `handover.ts` — 9 · hard-coded spots: –

| # | Route | What | Who | Depends on | Status |
|---|---|---|---|---|---|
| W124 | `POST /api/handover/:id/undo` | Break handover: Undo one handover (the classes go back to the coach; refused once one took place or has … | staff | C S | fixed (step 3, 5) |
| W125 | `POST /api/handover/assign` | Break handover: hand classes to cover coaches — checked again by the engine, one audited change set; never … | staff | L B H C S | fixed (step 2, 3, 4b, 5) |
| W126 | `GET /api/handover/breaks` | Break handover: every coach break (active first) with how many of its classes are handed over | staff | C S Z | fixed (step 3, 5, 7a) |
| W127 | `POST /api/handover/breaks` | Break handover (Mode A): record a coach's break, first to last day (audited; also a "Coach away" event) | staff | C S | fixed (step 3, 5) |
| W128 | `POST /api/handover/breaks/:id/cancel` | Break handover: end a break record (reason required; classes already handed over keep their own Undo) | staff | C S | fixed (step 3, 5) |
| W129 | `POST /api/handover/evaluate` | Break handover: test one coach against the classes — takeable, clashing (with which class), not eligible, … | staff | H C S | fixed (step 3, 4b, 5) |
| W130 | `GET /api/handover/history` | Break handover: the handovers of one coach (or one break), grouped by change set, with Undo state | staff | L B H C S Z | fixed (step 2, 3, 4b, 5, 7a) |
| W131 | `POST /api/handover/pool` | Break handover: the coach's classes in the window (Unassigned) and the ones already handed over (Assigned) | staff | L B H C T S Z | fixed (step 2, 3, 4a, 4b, 5, 7a) |
| W132 | `POST /api/handover/suggest` | Break handover: for each remaining class, the coaches who are level-eligible and clash-free (soft warnings … | staff | L H C Q S | fixed (step 2, 3, 4a, 4b, 5) |

### `holidays.ts` — 3 · hard-coded spots: Z:1

| # | Route | What | Who | Depends on | Status |
|---|---|---|---|---|---|
| W133 | `GET /api/holidays` | Declared holidays and coach leave, with their make-up progress | staff | C S | fixed (step 3, 5) |
| W134 | `POST /api/holidays/:id/compensate/preview` | Preview the suggested make-up of every open case of a holiday (one change set, one Undo) | staff | C E S | fixed (step 3, 4c, 5) |
| W135 | `POST /api/holidays/preview` | Preview a holiday: classes it cancels and a suggested make-up per student (nothing changes) | staff | H E S | fixed (step 4b, 4c, 5) |

### `locks.ts` — 6 · hard-coded spots: B:1

| # | Route | What | Who | Depends on | Status |
|---|---|---|---|---|---|
| W136 | `GET /api/locks` | Lock status per page for me | staff | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W137 | `POST /api/locks/:page/forgot` | Forgot PIN: e-mail a reset link to the recovery-owner Super Admin only | staff | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W138 | `POST /api/locks/:page/lock` | Lock a page again now | staff | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W139 | `POST /api/locks/:page/presence` | Group I, I1: the page is shown until now (the moment of leaving; heartbeats go straight to Supabase with a … | staff | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W140 | `POST /api/locks/:page/unlock` | Unlock a page with its PIN (sets an httpOnly per-page cookie) | staff | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W141 | `POST /api/locks/revoke-all` | Sign-out: end all my unlock sessions | user | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |

### `nav.ts` — 1 · hard-coded spots: –

| # | Route | What | Who | Depends on | Status |
|---|---|---|---|---|---|
| W142 | `GET /api/nav-counts` | Sidebar badges: pending approvals (approvers only), schedule attention | staff | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |

### `notes.ts` — 2 · hard-coded spots: –

| # | Route | What | Who | Depends on | Status |
|---|---|---|---|---|---|
| W143 | `GET /api/notes/me` | My notes: the signed-in person's own private note (read as them; nobody else's, whatever the role) | user | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W144 | `PUT /api/notes/me` | My notes: autosave or clear the signed-in person's own note (optimistic version; 60 saves a minute) | user | S Z | fixed (step 5, 7a) |

### `overview.ts` — 10 · hard-coded spots: B:5 Z:1

| # | Route | What | Who | Depends on | Status |
|---|---|---|---|---|---|
| W145 | `GET /api/month-end` | Month-end close: live counts per step + saved progress | staff | Q S | fixed (step 4a, 5) |
| W146 | `PUT /api/month-end` | Tick / untick a month-end step | staff | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W147 | `GET /api/students/:id/academic` | Group I, I3a: the academic Student Profile for coaches and Admins (one database function, fixed columns: no … | user | L T S | fixed (step 2, 4a, 5) |
| W148 | `GET /api/students/:id/profile` | Student Profile header (no contact / fee / record data) | staff | L B H T Q S | fixed (step 2, 4a, 4b, 5) |
| W149 | `GET /api/students/:id/progress` | Class history and curriculum progress (level-up readiness) | staff | L S | fixed (step 2, 5) |
| W150 | `GET /api/students/:id/syllabus` | Group I, I2: the current level syllabus — done / waiting / continuing / missed / remaining (any order), … | staff | L Q S | fixed (step 2, 4a, 5) |
| W151 | `POST /api/students/:id/syllabus/marks` | Group I, I2: Admin "Mark as learned" — an official topic of any level, or a free concept (goes to Other); … | staff | L S | fixed (step 2, 5) |
| W152 | `POST /api/students/:id/syllabus/marks/:markId/undo` | Group I, I2: undo an Admin "Mark as learned" (kept as a reversal, never deleted); audited | staff | L S | fixed (step 2, 5) |
| W153 | `GET /api/students/:id/timeline` | Group I, I4: the performance timeline, month by month (one database function, fixed columns: no contact, … | user | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W154 | `GET /api/today/staff` | Command Center: classes now & next, approvals, not submitted, quota alerts | staff | L H Q S Z | fixed (step 2, 4a, 4b, 5, 7a) |

### `people.ts` — 8 · hard-coded spots: –

| # | Route | What | Who | Depends on | Status |
|---|---|---|---|---|---|
| W155 | `PUT /api/coach-priority/:level` | Who may teach a level, in priority order (first = first choice) | staff 🔒settings | L S | fixed (step 2, 5) |
| W156 | `PATCH /api/coaches/:id/scheduling` | Edit a coach’s scheduling rules (general / preferred / morning availability, limits, tournament role); … | staff | H T S | fixed (step 4a, 4b, 5) |
| W157 | `GET /api/coaches/scheduling` | Coach scheduling rules (availability, limits, levels and priority) for every coach account | staff | L H S | fixed (step 2, 4b, 5) |
| W158 | `GET /api/live-version` | Change counters for live refresh (schedule data, configuration) | user | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W159 | `GET /api/people/lookup` | Person picker: names for already-chosen IDs (same non-sensitive fields as search) | user | L B S | fixed (step 2, 5) |
| W160 | `GET /api/people/search` | Person picker: students or coaches by name / Student ID (no contacts, fees or records) | user | L S | fixed (step 2, 5) |
| W161 | `POST /api/students` | Create a student (name, level, batch type, weekly availability required; Student ID given) | staff | L H S | fixed (step 2, 4b, 5) |
| W162 | `PATCH /api/students/:id` | Edit a student (missing required details must be completed on edit) | staff | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |

### `planning.ts` — 8 · hard-coded spots: H:1 T:1

| # | Route | What | Who | Depends on | Status |
|---|---|---|---|---|---|
| W163 | `GET /api/planning/capacity` | Capacity: demand vs supply per level / weekday / start, "No coach available", the gap kinds, coach flags … | staff | L B H S | fixed (step 2, 4b, 5) |
| W164 | `POST /api/planning/forecast` | Demand forecast + proactive hiring: the next 1–3 months with the expected new students → a queued engine … | staff | E S | fixed (step 4c, 5) |
| W165 | `POST /api/planning/hiring` | Hiring advice: virtual coaches until another one adds nothing → a queued engine task (Admins / Super Admins) | staff | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W166 | `POST /api/planning/horizon` | The next 2–3 months planned together (fair across months) → a queued engine task (Admins / Super Admins; … | staff | E S | fixed (step 4c, 5) |
| W167 | `POST /api/planning/sandbox` | H9 upgrade 10: the month built twice in memory — as now and with 1–5 changes — and compared → a queued … | staff | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W168 | `POST /api/planning/smallest-change` | H9 upgrade 8: the one changes that would place a student who is short of classes, smallest first, each tried … | staff | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W169 | `GET /api/planning/tasks/:id` | A what-if / hiring / months-ahead / forecast task: queued, running, completed (with the answer) or failed | staff | E S | fixed (step 4c, 5) |
| W170 | `POST /api/planning/whatif` | What-if: one lever → a queued engine task with the KPI change (Admins / Super Admins; nothing applied) | staff | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |

### `records.ts` — 7 · hard-coded spots: –

| # | Route | What | Who | Depends on | Status |
|---|---|---|---|---|---|
| W171 | `GET /api/records` | Tournament & achievement records (optionally one student) | staff 🔒records | T S | fixed (step 4a, 5) |
| W172 | `POST /api/records` | Create a record | staff 🔒records | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W173 | `DELETE /api/records/:id` | Delete a record (soft) | staff 🔒records | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W174 | `PATCH /api/records/:id` | Update a record | staff 🔒records | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W175 | `GET /api/records/fide-default` | A student's current FIDE ID + rating of each format (the profile's values; latest FIDE ID kept for old … | staff 🔒records | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W176 | `GET /api/records/settings` | "Enable Required Details" state | staff 🔒records | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W177 | `PUT /api/records/settings` | Turn "Enable Required Details" on / off | staff 🔒records | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |

### `schedule.ts` — 17 · hard-coded spots: –

| # | Route | What | Who | Depends on | Status |
|---|---|---|---|---|---|
| W178 | `POST /api/schedule/build` | Build a month with the engine (Straight / Mixed); refused for a published month | staff | L S | fixed (step 2, 5) |
| W179 | `GET /api/schedule/build/:taskId` | Progress / result of a queued build | staff | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W180 | `GET /api/schedule/coach-links` | Scheduler coaches and their linked accounts | staff | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W181 | `PUT /api/schedule/coach-links` | Link a scheduler coach to an account | staff | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W182 | `DELETE /api/schedule/engine/*` | Scheduling engine proxy (DELETE) | staff 🔒settings | B E S | fixed (step 2, 4c, 5) |
| W183 | `GET /api/schedule/engine/*` | Scheduling engine proxy (GET) | staff 🔒settings | B E S | fixed (step 2, 4c, 5) |
| W184 | `PATCH /api/schedule/engine/*` | Scheduling engine proxy (PATCH) | staff 🔒settings | B E S | fixed (step 2, 4c, 5) |
| W185 | `POST /api/schedule/engine/*` | Scheduling engine proxy (POST) | staff 🔒settings | B E S | fixed (step 2, 4c, 5) |
| W186 | `PUT /api/schedule/engine/*` | Scheduling engine proxy (PUT) | staff 🔒settings | B E S | fixed (step 2, 4c, 5) |
| W187 | `GET /api/schedule/months` | Month lifecycle: built / published (locked) per month | staff | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W188 | `POST /api/schedule/publish` | Publish a month: lock it (no rebuild; changes through exceptions) + class sessions + quotas | staff | Q S | fixed (step 4a, 5) |
| W189 | `GET /api/schedule/resync` | Re-sync state of every published month (Updating classes… / failed + why) | staff | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W190 | `POST /api/schedule/resync/retry` | Retry re-sync: mark published months again (audited) and wake the worker | staff | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W191 | `POST /api/schedule/resync/run` | Work the re-sync queue for one month inside this request (the page drives it when no background worker runs) | staff | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W192 | `GET /api/schedule/status` | Is the engine configured / awake | staff | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W193 | `POST /api/schedule/unlock` | Unlock a published month (published sessions stay until the next publish) | staff | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W194 | `POST /api/schedule/upload` | Excel upload to the engine | staff 🔒settings | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |

### `security.ts` — 12 · hard-coded spots: B:1

| # | Route | What | Who | Depends on | Status |
|---|---|---|---|---|---|
| W195 | `PUT /api/security/locks/:page` | Turn a page lock on / off | super_admin 🔒settings | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W196 | `POST /api/security/locks/:page/pin` | Set / change a page PIN (current PIN or login password) | super_admin 🔒settings | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W197 | `PUT /api/security/locks/:page/timer` | Group I, I1: lock a page this long after leaving it (15 s / 30 s / 1 min / Off); audited before → after | super_admin 🔒settings | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W198 | `GET /api/security/mail` | E-mail sending: service, sender, whether a key is saved (last 4 characters only), where it comes from | super_admin 🔒settings | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W199 | `PUT /api/security/mail` | Save e-mail sending: service, sender, API key (stored encrypted; empty key = keep the saved one); audited … | super_admin 🔒settings | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W200 | `POST /api/security/mail/test` | Send a test e-mail with the saved settings; answers with the service’s own reason when it refuses | super_admin 🔒settings | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W201 | `GET /api/security/overview` | Locks, PIN status, recent access, recovery set-up | super_admin 🔒settings | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W202 | `POST /api/security/owner-pin/:kind/forgot` | Owner: e-mail a single-use, 30-minute link to reset the Force delete PIN or the deletion PIN (confirmed … | super_admin | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W203 | `POST /api/security/owner-pin/:kind/reset` | Owner: set a new Force delete PIN or deletion PIN with the e-mailed link (owner signed in; PIN rules checked … | super_admin | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W204 | `POST /api/security/recover` | Reset a page PIN with the e-mailed token (owner signed in) | super_admin | C S | fixed (step 3, 5) |
| W205 | `POST /api/security/recovery-email` | Set the recovery e-mail (owner only) and send a verification link | super_admin 🔒settings | H S | fixed (step 4b, 5) |
| W206 | `POST /api/security/recovery-email/verify` | Confirm the recovery e-mail with the link token | super_admin | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |

### `sessions.ts` — 8 · hard-coded spots: –

| # | Route | What | Who | Depends on | Status |
|---|---|---|---|---|---|
| W207 | `GET /api/class-logs/:id/students` | The students linked to a class log (IDs) — owner of the class log or staff | user | B S | fixed (step 2, 5) |
| W208 | `PUT /api/class-logs/:id/students` | Class log ↔ students by ID (picker, requirement 3); the typed class name stays in the log as history | user | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W209 | `GET /api/class-reports/markers` | Weekly Class Reports: tournament, C and "Absent" per class log (a coach: their own class logs only) | user | B T S | fixed (step 2, 4a, 5) |
| W210 | `GET /api/my/sessions` | Coach: my published sessions (with roster names) | user | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W211 | `GET /api/my/sessions.ics` | Coach: my sessions as a calendar file | user | – | not affected (uses none of these settings) |
| W212 | `GET /api/sessions` | Staff: sessions by date range (optionally one coach) | staff | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W213 | `GET /api/students/:id/sessions` | Staff: one student's sessions | staff | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W214 | `GET /api/students/:id/sessions.ics` | Staff: one student's schedule as a calendar file | staff | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |

### `settings.ts` — 10 · hard-coded spots: B:2

| # | Route | What | Who | Depends on | Status |
|---|---|---|---|---|---|
| W215 | `PUT /api/settings/academy` | Settings → Academy: the academy name (used in messages and exports; audited) | staff 🔒settings | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W216 | `PUT /api/settings/accent` | Settings → Academy: the accent colour (one of the listed palettes; audited from → to) | staff 🔒settings | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W217 | `POST /api/settings/delete-pin` | Settings → Deletion & archive: change the 4-digit deletion PIN (current PIN required; rate-limited; audited) | super_admin 🔒settings | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W218 | `PUT /api/settings/deletion` | Settings → Deletion & archive: coach deletion switches and archive retention (audited) | super_admin 🔒settings | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W219 | `PUT /api/settings/fees-module` | Settings → Academy: Fees module on / off (hidden when off; no fee data is deleted) | super_admin 🔒settings | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W220 | `DELETE /api/settings/logo` | Settings → Academy: remove the academy logo (the board mark with the initials shows again; audited) | staff 🔒settings | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W221 | `PUT /api/settings/logo` | Settings → Academy: the academy logo (PNG / JPEG / WebP up to 256 KB, type read from the file itself; … | staff 🔒settings | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W222 | `GET /api/settings/tournament-targets` | Group I, I3a: outside-tournament targets per level (T3); 0 / empty = no target | staff 🔒settings | L T S | fixed (step 2, 4a, 5) |
| W223 | `PUT /api/settings/tournament-targets` | Group I, I3a: save the tournament targets per level (Super Admin only; audited before -> after) | super_admin 🔒settings | L T S | fixed (step 2, 4a, 5) |
| W224 | `PUT /api/settings/validation` | Settings → Validation: the two "Enable Required Details" switches (changes no records; audited) | staff 🔒settings | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |

### `studentLifecycle.ts` — 19 · hard-coded spots: B:4 H:1 T:1 Z:1

| # | Route | What | Who | Depends on | Status |
|---|---|---|---|---|---|
| W225 | `GET /api/student-tickets` | Action Center → Student changes (date tickets synced first; never duplicated) | staff | S Z | fixed (step 5, 7a) |
| W226 | `POST /api/student-tickets/:id/decide` | Decide a ticket (applies its previewed change set first, if any); preference: apply now / next month / reject | staff | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W227 | `POST /api/student-tickets/:id/plans` | The engine plans of a ticket (Same routine / Best fit / Finish soonest) | staff | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W228 | `POST /api/student-tickets/:id/preview` | Preview a chosen plan of a ticket as one change set (nothing changes until it is applied) | staff | S Z | fixed (step 5, 7a) |
| W229 | `POST /api/student-tickets/:id/undo` | Undo a ticket decision (its classes come back; the ticket is open again) | staff | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W230 | `POST /api/students/:id/break` | Break: start, expected end, reason → On break, seat freed, schedule kept as the paused schedule | staff | B S Z | fixed (step 2, 5, 7a) |
| W231 | `POST /api/students/:id/break/:breakId/cancel` | Cancel a break that should not have been applied (kept in the history as cancelled; the seat comes back if … | staff | S Z | fixed (step 5, 7a) |
| W232 | `POST /api/students/:id/break/:breakId/extend` | Break: a new expected end (audited) | staff | S Z | fixed (step 5, 7a) |
| W233 | `POST /api/students/:id/break/:breakId/resume` | Resume (early or on time): Active at once + a Resume — reassign ticket (paused schedule first) | staff | S Z | fixed (step 5, 7a) |
| W234 | `POST /api/students/:id/convert/apply` | Convert: the old seat is released at once, the new batch assigned, the chosen plan booked (change set); no … | staff | B S Z | fixed (step 2, 5, 7a) |
| W235 | `POST /api/students/:id/convert/preview` | Convert preview: classes released from the effective date, batches of the new type with a free seat, the … | staff | L B S Z | fixed (step 2, 5, 7a) |
| W236 | `GET /api/students/:id/fide-history` | FIDE history per format (rating and ID changes); tournament names hidden (Records lock) | staff | T S | fixed (step 4a, 5) |
| W237 | `GET /api/students/:id/fide-history/records` | FIDE history with the tournament names (only after the Achievements / Records unlock) | staff 🔒records | T S | fixed (step 4a, 5) |
| W238 | `POST /api/students/:id/leave` | Student left: date + reason → Left, out of every future class, batch and build; nothing is deleted | staff | S Z | fixed (step 5, 7a) |
| W239 | `GET /api/students/:id/lifecycle` | One student: lifecycle, engine breaks + paused schedules, pending preference change, credit, open tickets | staff | S Z | fixed (step 5, 7a) |
| W240 | `POST /api/students/:id/preference` | Change preference time: a pending request + one Action Center ticket (the live schedule is not touched) | staff | H S | fixed (step 4b, 5) |
| W241 | `POST /api/students/:id/reactivate` | Reactivate a past student (same record, same ID) + a Resume — reassign ticket | staff | S Z | fixed (step 5, 7a) |
| W242 | `GET /api/students/past` | Past Students: leaving date, reason, level at leaving, last class, Student ID | staff | L S | fixed (step 2, 5) |
| W243 | `GET /api/students/status` | Lifecycle of every student (Active / On break / Left); staff also get break dates and what is pending | user | S Z | fixed (step 5, 7a) |

### `studentTrash.ts` — 3 · hard-coded spots: –

| # | Route | What | Who | Depends on | Status |
|---|---|---|---|---|---|
| W244 | `GET /api/student-trash` | Students → Deleted: students deleted with Delete (restorable), newest first | super_admin | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W245 | `POST /api/student-trash` | Delete students so they can be restored: hidden everywhere, classes, seat and quotas kept; audited | super_admin | Q S Z | fixed (step 4a, 5, 7a) |
| W246 | `POST /api/student-trash/restore` | Restore deleted students as they were (same status, seat, classes); a second Restore changes nothing | super_admin | S Z | fixed (step 5, 7a) |

### `system.ts` — 5 · hard-coded spots: –

| # | Route | What | Who | Depends on | Status |
|---|---|---|---|---|---|
| W247 | `GET /api/branding` | The academy name, accent colour and logo address for the sign-in page (nothing else; not secret) | public | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W248 | `GET /api/branding/logo` | The academy logo picture (PNG / JPEG / WebP, checked on upload) for every page and the sign-in page; 404 … | public | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W249 | `GET /api/config-status` | Which server settings are present (booleans only) | public | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W250 | `GET /api/health` | Health check | public | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W251 | `GET /api/supabase/status` | Database connection status | public | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |

### `tournaments.ts` — 3 · hard-coded spots: B:2 L:1 T:2 Z:1

| # | Route | What | Who | Depends on | Status |
|---|---|---|---|---|---|
| W252 | `GET /api/tournaments` | Tournaments of a month: the engine's Sunday tournaments and the academy's own (with Undo) | staff | L H T S | fixed (step 2, 4a, 4b, 5) |
| W253 | `POST /api/tournaments/plan` | Who a tournament on a date converts and who could be added (engine, nothing saved) | staff | T S | fixed (step 4a, 5) |
| W254 | `POST /api/tournaments/preview` | Preview a tournament (conversion + chosen additions), checked by the engine — nothing saved | staff | L B H C T S | fixed (step 2, 3, 4a, 4b, 5) |

### `vacantBatches.ts` — 2 · hard-coded spots: B:1

| # | Route | What | Who | Depends on | Status |
|---|---|---|---|---|---|
| W255 | `GET /api/vacant-batches` | Vacant batches (shared types with an open seat), the students who still need classes and fit, and the … | staff | B C S Z | fixed (step 2, 3, 5, 7a) |
| W256 | `POST /api/vacant-batches/assign` | Put one student into a vacant batch — suggested (still needs classes) or manual override (reason) — one … | staff | L B H C Q S Z | fixed (step 2, 3, 4a, 4b, 5, 7a) |

### `waitingLists.ts` — 7 · hard-coded spots: H:1

| # | Route | What | Who | Depends on | Status |
|---|---|---|---|---|---|
| W257 | `GET /api/waiting-lists` | Waiting lists: who waits for which weekday and time, in request order (open entries; ?all=1 adds the last 90 … | staff | H S Z | fixed (step 4b, 5, 7a) |
| W258 | `POST /api/waiting-lists` | Put a student on the waiting list for a weekday and start time (audited) | staff | H S | fixed (step 4b, 5) |
| W259 | `POST /api/waiting-lists/:id/status` | Waiting-list entry: cancel, the parent said no (declined) or withdraw the offer (back to waiting); its … | staff | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| W260 | `GET /api/waiting-lists/board` | The month's auto-offers (first in line, a seat is free) and golden-hour swaps within the churn budget … | staff | E S | fixed (step 4c, 5) |
| W261 | `POST /api/waiting-lists/prepare` | Send an offer / prepare a swap: the engine checks every change (a change set preview); the entry becomes … | staff | E S | fixed (step 4c, 5) |
| W262 | `GET /api/waiting-lists/reoptimise` | Better places for students already placed (merge a one-student class, the 1st-choice time), within the churn … | staff | H E S | fixed (step 4b, 4c, 5) |
| W263 | `POST /api/waiting-lists/reoptimise/prepare` | Prepare a better place: the engine checks every change (a change set preview of kind reoptimise; apply / … | staff | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |

### Server code behind the routes

| # | File | Depends on | Hard-coded spots | Status |
|---|---|---|---|---|
| SV1 | `netlify/functions/api.mts` | L H S | – | fixed (step 2, 4b, 5) |
| SV2 | `netlify/functions/resync-background.mts` | S | – | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| SV3 | `server/core/actor.ts` | H S | – | fixed (step 4b, 5) |
| SV4 | `server/core/audit.ts` | S | – | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| SV5 | `server/core/autoRepair.ts` | S | – | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| SV6 | `server/core/branding.ts` | S | – | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| SV7 | `server/core/changeSets.ts` | L B H C T E S Z | – | fixed (step 2, 3, 4a, 4b, 4c, 5, 7a) |
| SV8 | `server/core/compress.ts` | L S | – | fixed (step 2, 5) |
| SV9 | `server/core/config.ts` | S | – | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| SV10 | `server/core/contactSync.ts` | S | – | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| SV11 | `server/core/dates.ts` | Z | Z:1 | fixed (step 7a) |
| SV12 | `server/core/egress.ts` | S | – | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| SV13 | `server/core/forget.ts` | B S | – | fixed (step 2, 5) |
| SV14 | `server/core/http.ts` | – | – | not affected (uses none of these settings) |
| SV15 | `server/core/locks.ts` | S | – | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| SV16 | `server/core/passwordCheck.ts` | S | – | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| SV17 | `server/core/photos.ts` | S | – | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| SV18 | `server/core/publish.ts` | L Q S Z | – | fixed (step 2, 4a, 5, 7a) |
| SV19 | `server/core/resync.ts` | S Z | – | fixed (step 5, 7a) |
| SV20 | `server/core/router.ts` | L S | – | fixed (step 2, 5) |
| SV21 | `server/core/scheduler.ts` | S | – | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| SV22 | `server/core/supabase.ts` | S | – | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| SV23 | `server/lib/autoRepair.ts` | – | – | not affected (uses none of these settings) |
| SV24 | `server/lib/compensation.ts` | B H T E Z | B:2 H:2 T:5 Z:1 | fixed (step 2, 4a, 4b, 4c, 7a) |
| SV25 | `server/lib/ics.ts` | – | – | not affected (uses none of these settings) |
| SV26 | `server/lib/logoImage.ts` | S | – | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| SV27 | `server/lib/photoCleanup.ts` | S | – | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| SV28 | `server/lib/secretBox.ts` | S | – | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| SV29 | `server/lib/sessions.ts` | L B H T | B:1 H:1 | fixed (step 2, 4a, 4b) |
| SV30 | `server/lib/staticFiles.ts` | S | – | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| SV31 | `server/apiCore.ts` | S | – | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| SV32 | `server/mailer.ts` | S | – | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| SV33 | `server/security.ts` | H | – | fixed (step 4b) |

## 3. Scheduler endpoints

153 endpoints in 11 files. They are called only by the web server.

### `action_center.py` — 10 · hard-coded spots: B:2 H:1 T:1

| # | Endpoint | What | Depends on | Status |
|---|---|---|---|---|
| E1 | `GET /api/action-center` | Everything that needs the admin this month in one list (Fix now, Your decision, FYI), with counts, a 0-100 | S Z | fixed (step 5, 7a) |
| E2 | `POST /api/action-center/accept` | accept api | – | not affected (uses none of these settings) |
| E3 | `POST /api/action-center/accept-bulk` | Uses each plan in turn; a plan that no longer fits is skipped and reported. One Undo covers them all. | – | not affected (uses none of these settings) |
| E4 | `POST /api/action-center/preview` | Exactly what a plan would change, checked by the same rules as Accept; nothing is saved. | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| E5 | `POST /api/action-center/undo` | undo api | – | not affected (uses none of these settings) |
| E6 | `POST /api/action-center/resolve` | resolve api | – | not affected (uses none of these settings) |
| E7 | `POST /api/action-center/snooze` | Hides the item for this month ("Remind me next month"). | – | not affected (uses none of these settings) |
| E8 | `POST /api/action-center/batch-idea/accept` | Opens the new batch: one class on each remaining <day> of the month at <time> with <coach>, holding every … | L B H Q S Z | fixed (step 2, 4a, 4b, 5, 7a) |
| E9 | `GET /api/action-center/student/{student_id}/week` | The student's week: free start times, booked classes, the recommended plan's classes and free seats. | L B H T Q E S | fixed (step 2, 4a, 4b, 4c, 5) |
| E10 | `GET /api/action-center/coach/{coach}/week` | The coach's week: classes taught and free start times (inside their window and day cap, no overlap). | L H C T S | fixed (step 2, 3, 4a, 4b, 5) |

### `engine_v2/api.py` — 31 · hard-coded spots: –

| # | Endpoint | What | Depends on | Status |
|---|---|---|---|---|
| E11 | `GET /api/v2/rules` | rules api | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| E12 | `POST /api/v2/rules/check` | rules check api | B H T Q S Z | fixed (step 2, 4a, 4b, 5, 7a) |
| E13 | `POST /api/v2/prefs/infer` | infer api | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| E14 | `GET /api/v2/policy/defaults` | policy defaults api | E S | fixed (step 4c, 5) |
| E15 | `POST /api/v2/policy/validate` | The policy as the engine will read it (defaults filled in); 422 with the reason when a value is wrong. | C E S | fixed (step 3, 4c, 5) |
| E16 | `GET /api/v2/shadow/{month}` | shadow api | S Z | fixed (step 5, 7a) |
| E17 | `GET /api/v2/shadow/{month}/runs/{run_id}` | shadow run api | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| E18 | `POST /api/v2/waiting/board` | waiting board api | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| E19 | `POST /api/v2/events/repair` | events repair api | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| E20 | `POST /api/v2/reschedule/options` | reschedule options api | C S | fixed (step 3, 5) |
| E21 | `POST /api/v2/reschedule/check` | reschedule check api | C S | fixed (step 3, 5) |
| E22 | `POST /api/v2/reschedule/join` | MASTER_ENGINEERING_PROMPT A1: the existing classes on to_date the students can join (each with its ops). | C S | fixed (step 3, 5) |
| E23 | `GET /api/v2/action-center` | action center board api | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| E24 | `POST /api/v2/action-center/fix` | action center fix api | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| E25 | `POST /api/v2/action-center/fix-all` | action center fix all api | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| E26 | `POST /api/v2/reschedule/clash` | reschedule clash api | C S | fixed (step 3, 5) |
| E27 | `GET /api/v2/capacity` | capacity api | B S | fixed (step 2, 5) |
| E28 | `POST /api/v2/planning/whatif` | whatif api | B S | fixed (step 2, 5) |
| E29 | `POST /api/v2/planning/hiring` | hiring api | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| E30 | `POST /api/v2/planning/horizon` | horizon api | E S | fixed (step 4c, 5) |
| E31 | `POST /api/v2/planning/sandbox` | sandbox api | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| E32 | `POST /api/v2/explain/smallest` | smallest api | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| E33 | `GET /api/v2/learning` | learning api | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| E34 | `POST /api/v2/planning/forecast` | forecast api | E S | fixed (step 4c, 5) |
| E35 | `GET /api/v2/switchover` | switchover api | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| E36 | `POST /api/v2/reoptimise/board` | reoptimise board api | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| E37 | `POST /api/v2/vacant-batches/board` | vacant board api | B C S | fixed (step 2, 3, 5) |
| E38 | `POST /api/v2/vacant-batches/plan` | vacant plan api | L B C S Z | fixed (step 2, 3, 5, 7a) |
| E39 | `POST /api/v2/handover/pool` | handover pool api | C S | fixed (step 3, 5) |
| E40 | `POST /api/v2/handover/evaluate` | handover evaluate api | C S | fixed (step 3, 5) |
| E41 | `POST /api/v2/handover/suggest` | handover suggest api | C S | fixed (step 3, 5) |

### `main.py` — 2 · hard-coded spots: B:10 L:5 H:1 T:2

| # | Endpoint | What | Depends on | Status |
|---|---|---|---|---|
| E42 | `GET /` | serve spa root | Z | fixed (step 7a) |
| E43 | `GET /{full_path:path}` | serve spa fallback | Z | fixed (step 7a) |

### `routers/attention.py` — 4 · hard-coded spots: –

| # | Endpoint | What | Depends on | Status |
|---|---|---|---|---|
| E44 | `GET /api/schedule/{schedule_id}/output3` | get output3 attention report | Q | fixed (step 4a) |
| E45 | `GET /api/attention-report/{month}` | Returns Attention Required records and metrics for the specified month. | – | not affected (uses none of these settings) |
| E46 | `GET /api/attention/issues` | get attention issues api | C | fixed (step 3) |
| E47 | `POST /api/attention/issues/{issue_id}/resolve` | resolve attention issue api | C | fixed (step 3) |

### `routers/clevermate.py` — 11 · hard-coded spots: B:5 H:1 T:2

| # | Endpoint | What | Depends on | Status |
|---|---|---|---|---|
| E48 | `POST /api/plans/compensation` | compensation plan api | T | fixed (step 4a) |
| E49 | `POST /api/plans/holiday` | holiday plan api | – | not affected (uses none of these settings) |
| E50 | `POST /api/plans/tournament` | tournament plan api | L B H T | fixed (step 2, 4a, 4b) |
| E51 | `POST /api/plans/compensation-request` | Group J (features/09 Feature 1): the dry run of a compensation request — every class the student could take … | H T S | fixed (step 4a, 4b, 5) |
| E52 | `POST /api/plans/compensation-request/context` | Group J: level, batch type, the month's count and classes, the coach and the student's own times (form … | L S Z | fixed (step 2, 5, 7a) |
| E53 | `POST /api/plans/compensation-request/classes` | Group J: the classes in the schedule now that carry this request's C marker (moved / removed elsewhere shows … | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| E54 | `POST /api/plans/student-replan` | Clevermate (features/06 C1 / C2 / C3): the three plan tabs (Same routine · Best fit · Finish soonest) for … | L B H T Q S Z | fixed (step 2, 4a, 4b, 5, 7a) |
| E55 | `POST /api/exceptions/apply-many` | Every change is checked against the schedule as the earlier ones leave it; nothing is saved on a problem. | – | not affected (uses none of these settings) |
| E56 | `GET /api/deleted-classes` | deleted classes api | S Z | fixed (step 5, 7a) |
| E57 | `POST /api/deleted-classes/{exception_id}/restore` | restore deleted class api | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| E58 | `POST /api/exceptions/revert-many` | revert many api | – | not affected (uses none of these settings) |

### `routers/engine.py` — 7 · hard-coded spots: –

| # | Endpoint | What | Depends on | Status |
|---|---|---|---|---|
| E59 | `GET /api/engine/suggestions` | get engine suggestions api | E | fixed (step 4c) |
| E60 | `POST /api/engine/suggestions/accept` | accept engine suggestion api | E | fixed (step 4c) |
| E61 | `GET /api/engine/smart-batches` | get smart batches api | B | fixed (step 2) |
| E62 | `GET /api/engine/consolidation-advisor` | get consolidation advisor api | – | not affected (uses none of these settings) |
| E63 | `POST /api/engine/tasks/enqueue` | enqueue engine task api | – | not affected (uses none of these settings) |
| E64 | `GET /api/engine/tasks/status` | get engine tasks status api | – | not affected (uses none of these settings) |
| E65 | `GET /api/engine/tasks/{task_id}` | get engine task detail api | – | not affected (uses none of these settings) |

### `routers/master.py` — 40 · hard-coded spots: B:7 L:2

| # | Endpoint | What | Depends on | Status |
|---|---|---|---|---|
| E66 | `POST /api/upload` | upload excel data | L B S Z | fixed (step 2, 5, 7a) |
| E67 | `GET /api/data/summary` | get data summary | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| E68 | `GET /api/master/data` | get master data | L B S | fixed (step 2, 5) |
| E69 | `GET /api/master/batches` | get master batches | B S | fixed (step 2, 5) |
| E70 | `GET /api/master/stats` | get master statistics | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| E71 | `GET /api/master/students` | get master students | – | not affected (uses none of these settings) |
| E72 | `GET /api/master/coaches` | get master coaches | L | fixed (step 2) |
| E73 | `POST /api/master/batches` | save master batch | L B C S | fixed (step 2, 3, 5) |
| E74 | `DELETE /api/master/batches/{batch_id:path}` | delete master batch | L B H S Z | fixed (step 2, 4b, 5, 7a) |
| E75 | `POST /api/master/students` | save master student | L B C T S Z | fixed (step 2, 3, 4a, 5, 7a) |
| E76 | `DELETE /api/master/students/{student_id}` | delete master student | L B H Q S Z | fixed (step 2, 4a, 4b, 5, 7a) |
| E77 | `POST /api/master/students/{student_id}/break` | apply student break | C S Z | fixed (step 3, 5, 7a) |
| E78 | `POST /api/master/students/{student_id}/break/{break_id}/resume` | The admin confirms the student is back (early, on time or late); scheduling includes them from return_date. | Z | fixed (step 7a) |
| E79 | `POST /api/master/students/{student_id}/break/{break_id}/cancel` | Removes a break that should not have been applied (it stays in the history as cancelled). | – | not affected (uses none of these settings) |
| E80 | `POST /api/master/students/{student_id}/break/{break_id}/extend` | Clevermate (features/06 C3): a new expected end for a break that is still running (never resumes the student). | C S Z | fixed (step 3, 5, 7a) |
| E81 | `POST /api/master/batches/{batch_id}/members` | Clevermate (features/06 C1 / C3): releases or takes one seat in a master batch without re-sending the whole … | L B S Z | fixed (step 2, 5, 7a) |
| E82 | `POST /api/master/students/{student_id}/leave` | Mark as Left: the student keeps their record and every class before left_date; from left_date they are out of | B S Z | fixed (step 2, 5, 7a) |
| E83 | `POST /api/master/students/{student_id}/reactivate` | Brings a left student back as the same record (same id); their batch and classes are set up again by the … | S Z | fixed (step 5, 7a) |
| E84 | `POST /api/master/students/{student_id}/review` | Keeps the student in Attention Required with this note until the review is marked done. | Z | fixed (step 7a) |
| E85 | `POST /api/master/students/{student_id}/review/resolve` | Review done: the student leaves Attention Required (unless they are still short of classes). | Z | fixed (step 7a) |
| E86 | `GET /api/master/students-left` | list left students | S Z | fixed (step 5, 7a) |
| E87 | `POST /api/master/student/convert-batch` | convert student batch api | B S | fixed (step 2, 5) |
| E88 | `POST /api/master/student/change-level` | change student level api | L | fixed (step 2) |
| E89 | `POST /api/master/coaches` | save master coach | L T S Z | fixed (step 2, 4a, 5, 7a) |
| E90 | `GET /api/master/coaches/priority-matrix` | Returns the centralized Trainer Qualification & Priority Matrix for all 8 academy levels. | L | fixed (step 2) |
| E91 | `POST /api/master/coaches/priority/move` | Moves coach up or down by 1 position within a level's priority sequence. | L C Z | fixed (step 2, 3, 7a) |
| E92 | `POST /api/master/coaches/priority` | update coach priority api | L Z | fixed (step 2, 7a) |
| E93 | `DELETE /api/master/coaches/priority` | delete coach priority api | L Z | fixed (step 2, 7a) |
| E94 | `POST /api/master/coaches/priority/add` | add coach priority api | L Z | fixed (step 2, 7a) |
| E95 | `DELETE /api/master/coaches/{coach_name}` | Deletes, archives, or removes a coach with safe historical schedule preservation (Sections 3, 5, 6). | H S Z | fixed (step 4b, 5, 7a) |
| E96 | `GET /api/coach-availability` | Returns date-specific coach availability, preferred hours, existing engagements, | L H Q S | fixed (step 2, 4a, 4b, 5) |
| E97 | `GET /api/deleted-records` | Returns all deleted and archived records with their audit trails and scopes. | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| E98 | `POST /api/deleted-records` | Saves or logs a deleted/archived record. | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| E99 | `POST /api/deleted-records/{record_id}/scope` | Updates the deletion scope of an existing record (e.g. archive -> permanent). | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| E100 | `POST /api/deleted-records/{record_id}/restore` | Restores an archived or removed coach, batch, or class back into active academy operations. | L S | fixed (step 2, 5) |
| E101 | `DELETE /api/deleted-records/{record_id}/permanent` | Permanently deletes record from database audit logs after explicit confirmation. | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| E102 | `GET /api/download-template` | download excel template | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| E103 | `POST /api/master/forget` | Clevermate force delete (owner 2026-12-04): forget permanently deleted students (codes) and coaches (engine … | B S Z | fixed (step 2, 5, 7a) |
| E104 | `POST /api/master/clear-all` | Wipes all master students, coaches, batches, and generated schedules completely, | B S | fixed (step 2, 5) |
| E105 | `DELETE /api/master/all` | Wipes all master students, coaches, batches, and generated schedules completely, | B S | fixed (step 2, 5) |

### `routers/messages.py` — 4 · hard-coded spots: –

| # | Endpoint | What | Depends on | Status |
|---|---|---|---|---|
| E106 | `GET /api/schedule/{schedule_id}/output1` | get output1 coach schedule | Q | fixed (step 4a) |
| E107 | `GET /api/schedule/{schedule_id}/coach/{coach_name}/export-excel` | Exports a dedicated Excel spreadsheet (.xlsx) for a specific coach's schedule and student roster | – | not affected (uses none of these settings) |
| E108 | `GET /api/schedule/{schedule_id}/coach/{coach_name}/whatsapp` | Generates tailored WhatsApp schedule broadcast text for a specific coach, from the month's effective schedule. | – | not affected (uses none of these settings) |
| E109 | `GET /api/schedule/{schedule_id}/coach/{coach_name}/export-ics` | Exports a standard iCalendar (.ics) file for a coach to automatically add classes to Google/Apple/Outlook … | – | not affected (uses none of these settings) |

### `routers/month_plans.py` — 9 · hard-coded spots: –

| # | Endpoint | What | Depends on | Status |
|---|---|---|---|---|
| E110 | `GET /api/baseline/status` | get baseline status api | S Z | fixed (step 5, 7a) |
| E111 | `GET /api/baseline/template` | download baseline template api | S Z | fixed (step 5, 7a) |
| E112 | `POST /api/baseline/upload` | upload baseline excel api | S Z | fixed (step 5, 7a) |
| E113 | `POST /api/baseline/activate` | activate baseline api | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| E114 | `POST /api/baseline/discard` | discard baseline api | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| E115 | `GET /api/baseline/export-active` | export active baseline api | L B H S Z | fixed (step 2, 4b, 5, 7a) |
| E116 | `GET /api/baseline/actual-completed` | Rule 2: Uploaded Schedule — Actual Completed Schedule Display | H S Z | fixed (step 4b, 5, 7a) |
| E117 | `POST /api/baseline/generate-next-month` | generate next month api | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| E118 | `POST /api/baseline/promote-effective` | promote effective api | S Z | fixed (step 5, 7a) |

### `routers/schedule.py` — 24 · hard-coded spots: B:8 H:4 T:1

| # | Endpoint | What | Depends on | Status |
|---|---|---|---|---|
| E119 | `POST /api/schedule/run` | trigger scheduling run | L B C E S | fixed (step 2, 3, 4c, 5) |
| E120 | `POST /api/schedule/generate` | trigger scheduling run | L B C E S | fixed (step 2, 3, 4c, 5) |
| E121 | `GET /api/schedule/latest/active` | Retrieves the authoritative Effective Schedule for the specified month (Part A1 & A2). | B C T Q S Z | fixed (step 2, 3, 4a, 5, 7a) |
| E122 | `GET /api/schedule/exceptions` | list exceptions api | Z | fixed (step 7a) |
| E123 | `GET /api/schedule/{schedule_id}` | get schedule by id | – | not affected (uses none of these settings) |
| E124 | `GET /api/schedule/{schedule_id}/output2` | get output2 admin schedule | – | not affected (uses none of these settings) |
| E125 | `GET /api/schedule/{schedule_id}/export-monthly-excel` | Exports a full monthly Excel schedule following the exact structure of the reference workbook. | C | fixed (step 3) |
| E126 | `GET /api/schedule/{schedule_id}/validate` | Authoritative server-side schedule integrity validation of the month's effective schedule. | C T Q S | fixed (step 3, 4a, 5) |
| E127 | `GET /api/schedule/{schedule_id}/output5` | get output5 student schedules | – | not affected (uses none of these settings) |
| E128 | `GET /api/schedule/{schedule_id}/student/{student_id}/export-ics` | Exports a standard iCalendar (.ics) file for a student. | Q | fixed (step 4a) |
| E129 | `POST /api/schedule/month-status` | Clevermate month lifecycle: "Finalized" locks the month (publishing) — re-runs are refused and later changes … | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| E130 | `POST /api/schedule/{schedule_id}/status` | update schedule status | – | not affected (uses none of these settings) |
| E131 | `POST /api/schedule/{schedule_id}/validate-override` | Validates manual administrative edit against the complete schedule state. | L B H C S | fixed (step 2, 3, 4b, 5) |
| E132 | `POST /api/schedule/{schedule_id}/manual-edit` | Applies and persists manual administrative edit (Section 37) to the schedule. | L B H C S | fixed (step 2, 3, 4b, 5) |
| E133 | `POST /api/schedule/{schedule_id}/assign-student` | Assigns a student into a class in Output 2. | H C S | fixed (step 3, 4b, 5) |
| E134 | `POST /api/schedule/{schedule_id}/create-class-for-student` | Creates a brand new class assignment for an unscheduled student. | L B H S | fixed (step 2, 4b, 5) |
| E135 | `POST /api/schedule/{schedule_id}/classes` | Creates a new custom class on a specific day/slot for detailed daily schedule planning. | L B H S | fixed (step 2, 4b, 5) |
| E136 | `DELETE /api/schedule/{schedule_id}/class/{class_id}` | Deletes a scheduled class from the schedule. | H S | fixed (step 4b, 5) |
| E137 | `GET /api/effective-schedule` | Returns the single-source-of-truth computed Effective Schedule (Part A1 & A2). | – | not affected (uses none of these settings) |
| E138 | `GET /api/effective-schedule/{month}` | Returns the single-source-of-truth computed Effective Schedule for specified month (encoded once per version). | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| E139 | `POST /api/schedule/exception/validate` | Validates a proposed schedule change against all Part B & Part C rules before applying. | L B H C T S | fixed (step 2, 3, 4a, 4b, 5) |
| E140 | `POST /api/schedule/exception/apply` | Applies an administrator-approved single-occurrence ExceptionRecord (ⓒ). | L H C S | fixed (step 2, 3, 4b, 5) |
| E141 | `POST /api/schedule/exception/{exception_id}/revert` | Reverts a single-occurrence ExceptionRecord (ⓒ) and restores baseline occurrence. | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| E142 | `POST /api/schedule/reassign-batch-coach` | Rule 4: Reassigns all classes of a batch from a deleted or unavailable coach | L B H Q S | fixed (step 2, 4a, 4b, 5) |

### `routers/settings.py` — 11 · hard-coded spots: –

| # | Endpoint | What | Depends on | Status |
|---|---|---|---|---|
| E143 | `POST /api/activity/refused` | The rule window stopped a change before saving it (a never-overridable rule): one Recent Changes line. | H | fixed (step 4b) |
| E144 | `GET /api/activity` | Recent Changes feed, newest first (Attention > General). | – | not affected (uses none of these settings) |
| E145 | `GET /api/health` | health check | – | not affected (uses none of these settings) |
| E146 | `GET /health` | health check | – | not affected (uses none of these settings) |
| E147 | `GET /api/system/egress` | Group H, H1b: database bytes since this engine started. `bytes_read` is what Supabase bills as egress for the | S | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| E148 | `GET /api/config` | get system config | – | not affected (uses none of these settings) |
| E149 | `POST /api/config` | update system config | Z | fixed (step 7a) |
| E150 | `GET /api/engine/settings` | get engine settings api | – | not affected (uses none of these settings) |
| E151 | `POST /api/engine/settings` | update engine settings api | – | not affected (uses none of these settings) |
| E152 | `GET /api/events/stream` | Server-Sent Events endpoint broadcasting ScheduleChanged events in real time. | – | not affected (uses none of these settings) |
| E153 | `GET /api/audit-logs` | get audit logs api | – | not affected (uses none of these settings) |

## 4. Engine modules

Every Python file the engine runs. These are changed first (Parts 3.1–3.7); the endpoints above follow from them.

| # | File | Depends on | Hard-coded spots | Status |
|---|---|---|---|---|
| M1 | `action_center.py` | L B H C T Q E S Z | B:2 H:1 T:1 | fixed (step 2, 3, 4a, 4b, 4c, 5, 7a) |
| M2 | `clevermate_config.py` | L B H T Q E S | B:7 H:10 T:21 | fixed (step 2, 4a, 4b, 4c, 5) |
| M3 | `config.py` | L B H C T Q S Z | B:25 L:16 H:61 T:44 | fixed (step 2, 3, 4a, 4b, 5, 7a) |
| M4 | `constants/batch_naming.py` | L B H S | B:15 L:5 | fixed (step 2, 4b, 5) |
| M5 | `constants/levels.py` | L S | L:5 | fixed (step 2, 5) |
| M6 | `engine/accountability.py` | L B H T Q S | H:1 T:1 | fixed (step 2, 4a, 4b, 5) |
| M7 | `engine/baseline_service.py` | L B H C T Q E S Z | B:8 T:5 | fixed (step 2, 3, 4a, 4b, 4c, 5, 7a) |
| M8 | `engine/batch_builder.py` | L B H C T Q S | B:9 L:1 | fixed (step 2, 3, 4a, 4b, 5) |
| M9 | `engine/clock.py` | H S Z | Z:1 | fixed (step 4b, 5, 7a) |
| M10 | `engine/closures.py` | S | – | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| M11 | `engine/coach_availability_service.py` | L B H C T Q S Z | H:11 T:3 | fixed (step 2, 3, 4a, 4b, 5, 7a) |
| M12 | `engine/coach_ranking.py` | L H C T E S Z | H:3 T:4 | fixed (step 2, 3, 4a, 4b, 4c, 5, 7a) |
| M13 | `engine/coach_selector.py` | L B H C T S | H:4 T:19 | fixed (step 2, 3, 4a, 4b, 5) |
| M14 | `engine/compensation.py` | L B H C T Q E S Z | B:7 T:2 | fixed (step 2, 3, 4a, 4b, 4c, 5, 7a) |
| M15 | `engine/compensation_request.py` | L B H C T Q E S Z | B:1 H:3 T:12 | fixed (step 2, 3, 4a, 4b, 4c, 5, 7a) |
| M16 | `engine/deleted_classes.py` | L B H C T Q S Z | – | fixed (step 2, 3, 4a, 4b, 5, 7a) |
| M17 | `engine/dynamic_scheduler.py` | L B H C T Q E S | B:1 L:1 H:4 T:14 | fixed (step 2, 3, 4a, 4b, 4c, 5) |
| M18 | `engine/effective_schedule_service.py` | L B H C T Q E S Z | B:10 H:3 T:8 | fixed (step 2, 3, 4a, 4b, 4c, 5, 7a) |
| M19 | `engine/engine_queue.py` | S | – | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| M20 | `engine/master_data_service.py` | L B H C T Q S Z | B:6 L:4 H:1 T:1 | fixed (step 2, 3, 4a, 4b, 5, 7a) |
| M21 | `engine/objective.py` | L B H E S | B:2 H:1 | fixed (step 2, 4b, 4c, 5) |
| M22 | `engine/option_builder.py` | L B H C T E S Z | B:5 H:2 T:4 | fixed (step 2, 3, 4a, 4b, 4c, 5, 7a) |
| M23 | `engine/plan_cache.py` | L B H C E S Z | – | fixed (step 2, 3, 4b, 4c, 5, 7a) |
| M24 | `engine/reason_text.py` | L B H C T Q S | B:2 H:4 T:2 | fixed (step 2, 3, 4a, 4b, 5) |
| M25 | `engine/reference_scheduler.py` | L B H C T Q E S Z | B:3 H:1 | fixed (step 2, 3, 4a, 4b, 4c, 5, 7a) |
| M26 | `engine/rule_engine.py` | L B H C T Q S Z | B:6 L:6 H:13 T:16 | fixed (step 2, 3, 4a, 4b, 5, 7a) |
| M27 | `engine/scheduler.py` | L B H C T Q E S Z | B:2 L:2 H:6 T:19 | fixed (step 2, 3, 4a, 4b, 4c, 5, 7a) |
| M28 | `engine/student_status.py` | H C T Q S Z | H:4 T:2 | fixed (step 3, 4a, 4b, 5, 7a) |
| M29 | `engine/suggestion_engine.py` | L B H C T Q E S Z | B:11 L:1 H:8 T:12 | fixed (step 2, 3, 4a, 4b, 4c, 5, 7a) |
| M30 | `engine/time_utils.py` | H C T S | H:16 T:5 | fixed (step 3, 4a, 4b, 5) |
| M31 | `engine/tournaments.py` | L B H C T Q E S Z | B:1 H:5 T:29 | fixed (step 2, 3, 4a, 4b, 4c, 5, 7a) |
| M32 | `engine/validator.py` | L B H C T Q S | B:1 L:1 H:1 T:2 | fixed (step 2, 3, 4a, 4b, 5) |
| M33 | `engine_v2/action_center.py` | L B H C T Q E S Z | B:3 | fixed (step 2, 3, 4a, 4b, 4c, 5, 7a) |
| M34 | `engine_v2/api.py` | L B H C T Q E S Z | – | fixed (step 2, 3, 4a, 4b, 4c, 5, 7a) |
| M35 | `engine_v2/capacity.py` | L B H C T E S Z | H:3 T:2 | fixed (step 2, 3, 4a, 4b, 4c, 5, 7a) |
| M36 | `engine_v2/events.py` | L B H C T Q E S Z | – | fixed (step 2, 3, 4a, 4b, 4c, 5, 7a) |
| M37 | `engine_v2/explain/explain.py` | L H C T Q S | H:2 T:4 | fixed (step 2, 3, 4a, 4b, 5) |
| M38 | `engine_v2/forecast.py` | L B H T Q E S Z | H:2 T:1 | fixed (step 2, 4a, 4b, 4c, 5, 7a) |
| M39 | `engine_v2/golden.py` | H E S Z | B:1 | fixed (step 4b, 4c, 5, 7a) |
| M40 | `engine_v2/handover.py` | L B H C T S Z | – | fixed (step 2, 3, 4a, 4b, 5, 7a) |
| M41 | `engine_v2/horizon.py` | H T Q E S | – | fixed (step 4a, 4b, 4c, 5) |
| M42 | `engine_v2/learning.py` | L B H C T E S Z | – | fixed (step 2, 3, 4a, 4b, 4c, 5, 7a) |
| M43 | `engine_v2/prefs/infer.py` | H T S | – | fixed (step 4a, 4b, 5) |
| M44 | `engine_v2/prefs/models.py` | H T E S Z | H:3 T:1 | fixed (step 4a, 4b, 4c, 5, 7a) |
| M45 | `engine_v2/proposal.py` | L B H C T Q S Z | H:1 T:1 | fixed (step 2, 3, 4a, 4b, 5, 7a) |
| M46 | `engine_v2/reoptimise.py` | L B H C T Q E S Z | B:1 H:1 | fixed (step 2, 3, 4a, 4b, 4c, 5, 7a) |
| M47 | `engine_v2/reschedule.py` | L B H C T Q S Z | T:2 | fixed (step 2, 3, 4a, 4b, 5, 7a) |
| M48 | `engine_v2/rules/__init__.py` | L B H T Q E S Z | – | fixed (step 2, 4a, 4b, 4c, 5, 7a) |
| M49 | `engine_v2/rules/base.py` | L B H T Q E S Z | – | fixed (step 2, 4a, 4b, 4c, 5, 7a) |
| M50 | `engine_v2/rules/families.py` | L B H C T Q E S Z | H:4 T:14 | fixed (step 2, 3, 4a, 4b, 4c, 5, 7a) |
| M51 | `engine_v2/sandbox.py` | L B H E S Z | – | fixed (step 2, 4b, 4c, 5, 7a) |
| M52 | `engine_v2/shadow.py` | L B H T Q E S Z | B:1 | fixed (step 2, 4a, 4b, 4c, 5, 7a) |
| M53 | `engine_v2/smallest.py` | L B H T Q E S Z | H:2 T:1 | fixed (step 2, 4a, 4b, 4c, 5, 7a) |
| M54 | `engine_v2/solver/cpsat.py` | L B H C T Q E S | B:3 H:2 T:1 | fixed (step 2, 3, 4a, 4b, 4c, 5) |
| M55 | `engine_v2/solver/model.py` | L B H C T Q E S Z | B:1 H:2 T:4 | fixed (step 2, 3, 4a, 4b, 4c, 5, 7a) |
| M56 | `engine_v2/solver/place.py` | L B H C T Q E S Z | B:2 T:8 | fixed (step 2, 3, 4a, 4b, 4c, 5, 7a) |
| M57 | `engine_v2/switchover.py` | L B H C T Q E S Z | T:1 | fixed (step 2, 3, 4a, 4b, 4c, 5, 7a) |
| M58 | `engine_v2/vacancies.py` | L B H C T Q E S Z | B:1 H:1 T:1 | fixed (step 2, 3, 4a, 4b, 4c, 5, 7a) |
| M59 | `engine_v2/waiting.py` | L B H C T Q E S Z | – | fixed (step 2, 3, 4a, 4b, 4c, 5, 7a) |
| M60 | `ingestion/excel_parser.py` | L B H C T Q S | B:8 H:5 T:6 | fixed (step 2, 3, 4a, 4b, 5) |
| M61 | `keep_awake.py` | S | – | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| M62 | `lazy.py` | S | – | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| M63 | `main.py` | L B H C T Q E S Z | B:10 L:5 H:1 T:2 | fixed (step 2, 3, 4a, 4b, 4c, 5, 7a) |
| M64 | `models/batch.py` | L B H S | B:4 L:1 H:2 | fixed (step 2, 4b, 5) |
| M65 | `models/coach.py` | L B H T S | H:4 T:5 | fixed (step 2, 4a, 4b, 5) |
| M66 | `models/schedule.py` | L B H T Q S | – | fixed (step 2, 4a, 4b, 5) |
| M67 | `models/student.py` | L B H T Q S Z | B:5 L:1 H:6 T:3 | fixed (step 2, 4a, 4b, 5, 7a) |
| M68 | `outputs/admin_schedule.py` | L B H T S | H:2 T:1 | fixed (step 2, 4a, 4b, 5) |
| M69 | `outputs/attention_issues.py` | L B H C T Q E S Z | B:1 H:4 T:5 | fixed (step 2, 3, 4a, 4b, 4c, 5, 7a) |
| M70 | `outputs/attention_report.py` | L B H Q S | B:3 | fixed (step 2, 4a, 4b, 5) |
| M71 | `outputs/coach_excel.py` | L B H S | – | fixed (step 2, 4b, 5) |
| M72 | `outputs/coach_ics.py` | L B H S Z | B:1 H:2 Z:1 | fixed (step 2, 4b, 5, 7a) |
| M73 | `outputs/coach_schedule.py` | H S | – | fixed (step 4b, 5) |
| M74 | `outputs/monthly_matrix_excel.py` | L H C Q E S | B:1 | fixed (step 2, 3, 4a, 4b, 4c, 5) |
| M75 | `outputs/student_schedule.py` | L B H S Z | B:4 L:4 H:2 Z:1 | fixed (step 2, 4b, 5, 7a) |
| M76 | `routers/attention.py` | C Q S | – | fixed (step 3, 4a, 5) |
| M77 | `routers/clevermate.py` | L B H C T Q S Z | B:5 H:1 T:2 | fixed (step 2, 3, 4a, 4b, 5, 7a) |
| M78 | `routers/engine.py` | B E S | – | fixed (step 2, 4c, 5) |
| M79 | `routers/master.py` | L B H C T Q S Z | B:7 L:2 | fixed (step 2, 3, 4a, 4b, 5, 7a) |
| M80 | `routers/messages.py` | Q S | – | fixed (step 4a, 5) |
| M81 | `routers/month_plans.py` | L B H S Z | – | fixed (step 2, 4b, 5, 7a) |
| M82 | `routers/schedule.py` | L B H C T Q E S Z | B:8 H:4 T:1 | fixed (step 2, 3, 4a, 4b, 4c, 5, 7a) |
| M83 | `routers/settings.py` | H S Z | – | fixed (step 4b, 5, 7a) |
| M84 | `security.py` | L H S Z | – | fixed (step 2, 4b, 5, 7a) |
| M85 | `storage/database.py` | L B H C Q E S Z | B:6 L:1 | fixed (step 2, 3, 4a, 4b, 4c, 5, 7a) |
| M86 | `storage/forget.py` | B T S Z | – | fixed (step 2, 4a, 5, 7a) |
| M87 | `storage/pg_compat.py` | B H C S | – | fixed (step 2, 3, 4b, 5) |
| M88 | `storage/prune.py` | S | – | not affected (uses none of these settings itself; the timetable style is followed in the engine) |
| M89 | `storage/row_cache.py` | B S | – | fixed (step 2, 5) |
| M90 | `utils/time_utils.py` | H S | H:1 | fixed (step 4b, 5) |

## 5. Database

From a database with all 94 migrations applied.

### Rules that fix the academy's shape (must read the configuration)

| # | Table | Rule | Today allows | Status |
|---|---|---|---|---|
| DC1 | `academy_batch_types` | `academy_batch_types_code_check` | `((code = ANY (ARRAY['I', 'S', 'G'])))` | fixed (step 2: 1–50, or the academy's own types) |
| DC2 | `academy_batch_types` | `academy_batch_types_engine_code_check` | `((engine_code = ANY (ARRAY['I', 'L', 'G'])))` | fixed (step 2: 1–50, or the academy's own types) |
| DC3 | `academy_settings` | `academy_settings_id_check` | `((id = 1))` | not affected (one academy; many academies belong to the multi-branch project, owner 2026-12-18) |
| DC4 | `batch_topics` | `batch_topics_level_number_check` | `(((level_number >= 1) AND (level_number <= 10)))` | fixed (step 2: 1–50, or the academy's own types) |
| DC5 | `class_handovers` | `class_handovers_level_number_check` | `(((level_number IS NULL) OR ((level_number >= 1) AND (level_number <= 10))))` | fixed (step 2: 1–50, or the academy's own types) |
| DC6 | `class_sessions` | `class_sessions_batch_type_v2` | `(((batch_type IS NULL) OR (batch_type = ANY (ARRAY['I', 'S', 'G', 'L']))))` | fixed (step 2: 1–50, or the academy's own types) |
| DC7 | `class_sessions` | `class_sessions_level_check` | `(((level IS NULL) OR ((level >= 1) AND (level <= 10))))` | fixed (step 2: 1–50, or the academy's own types) |
| DC8 | `coach_attendance_records` | `coach_attendance_records_class_type_code_check` | `(((class_type_code IS NULL) OR (class_type_code = ANY (ARRAY['I', 'S', 'G']))))` | fixed (step 2: 1–50, or the academy's own types) |
| DC9 | `coach_attendance_records` | `coach_attendance_records_level_number_check` | `(((level_number IS NULL) OR ((level_number >= 1) AND (level_number <= 10))))` | fixed (step 2: 1–50, or the academy's own types) |
| DC10 | `compensation_requests` | `compensation_requests_batch_type_check` | `(((batch_type IS NULL) OR (batch_type = ANY (ARRAY['I', 'S', 'G']))))` | fixed (step 2: 1–50, or the academy's own types) |
| DC11 | `compensation_requests` | `compensation_requests_level_check` | `(((level IS NULL) OR ((level >= 1) AND (level <= 10))))` | fixed (step 2: 1–50, or the academy's own types) |
| DC12 | `curriculum_levels` | `curriculum_levels_level_number_check` | `(((level_number >= 1) AND (level_number <= 10)))` | fixed (step 2: 1–50, or the academy's own types) |
| DC13 | `engine_waiting_list` | `engine_waiting_list_weekday_check` | `(((weekday >= 0) AND (weekday <= 5)))` | fixed (step 7e: Sunday too when the academy teaches on it) |
| DC14 | `level_names` | `level_names_level_check` | `(((level IS NULL) OR ((level >= 1) AND (level <= 10))))` | fixed (step 2: 1–50, or the academy's own types) |
| DC15 | `student_id_counters` | `student_id_counters_batch_type_check` | `((batch_type = ANY (ARRAY['I', 'S', 'G'])))` | fixed (step 2: 1–50, or the academy's own types) |
| DC16 | `student_id_counters` | `student_id_counters_level_check` | `(((level >= 1) AND (level <= 99)))` | not affected (wider than the 50 levels) |
| DC17 | `student_level_history` | `student_level_history_level_check` | `(((level >= 1) AND (level <= 10)))` | fixed (step 2: 1–50, or the academy's own types) |
| DC18 | `student_topic_marks` | `student_topic_marks_level_number_check` | `(((level_number >= 1) AND (level_number <= 10)))` | fixed (step 2: 1–50, or the academy's own types) |
| DC19 | `students` | `students_batch_type_v2` | `(((batch_type IS NULL) OR (batch_type = ANY (ARRAY['I', 'S', 'G']))))` | fixed (step 2: 1–50, or the academy's own types) |
| DC20 | `students` | `students_level_check` | `(((level >= 1) AND (level <= 10)))` | fixed (step 2: 1–50, or the academy's own types) |

### Functions that name a batch type, 10 levels, a weekday or the time zone

| # | Function | Why it is listed | Status |
|---|---|---|---|
| DF1 | `public.absence_case_list` | time zone | fixed (step 7a) |
| DF2 | `public.academy_config_errors` | batch type letters, levels 1–10, Sunday / tournaments | fixed (step 2, 4) |
| DF3 | `public.academy_config_impact` | batch type letters, weekday, time zone, Sunday / tournaments | fixed (step 2, 4, 7a) |
| DF4 | `public.academy_config_json` | Sunday / tournaments, single academy row | fixed (step 4); step 9 (many academies) |
| DF5 | `public.academy_config_preview` | single academy row | not affected (one academy; many academies belong to the multi-branch project, owner 2026-12-18) |
| DF6 | `public.academy_config_save` | Sunday / tournaments, single academy row | fixed (step 4); step 9 (many academies) |
| DF7 | `public.app_owner_id` | single academy row | not affected (one academy; many academies belong to the multi-branch project, owner 2026-12-18) |
| DF8 | `public.att_today` | time zone | fixed (step 7a) |
| DF9 | `public.attendance_review` | time zone | fixed (step 7a) |
| DF10 | `public.availability_errors` | single academy row | not affected (one academy; many academies belong to the multi-branch project, owner 2026-12-18) |
| DF11 | `public.coach_attendance_sync` | batch type letters | fixed (step 2) |
| DF12 | `public.coach_depart` | time zone | fixed (step 7a) |
| DF13 | `public.coach_priority_op` | time zone | fixed (step 7a) |
| DF14 | `public.coach_scheduling_save` | time zone | fixed (step 7a) |
| DF15 | `public.compensation_request_create` | time zone, Sunday / tournaments | fixed (step 4, 7a) |
| DF16 | `public.compensation_request_update` | Sunday / tournaments | fixed (step 4) |
| DF17 | `public.compensation_timings_ok` | Sunday / tournaments | fixed (step 4) |
| DF18 | `public.contact_errors` | time zone | fixed (step 7a) |
| DF19 | `public.demo_seed` | batch type letters, time zone | fixed (step 2, 7a) |
| DF20 | `public.engine_config_json` | single academy row | not affected (one academy; many academies belong to the multi-branch project, owner 2026-12-18) |
| DF21 | `public.engine_event_capture` | time zone | fixed (step 7a) |
| DF22 | `public.engine_event_record` | time zone | fixed (step 7a) |
| DF23 | `public.fees_record_payment` | time zone | fixed (step 7a) |
| DF24 | `public.fide_form_history` | time zone | fixed (step 7a) |
| DF25 | `public.fide_history_add` | time zone | fixed (step 7a) |
| DF26 | `public.ist_today` | time zone | fixed (step 7a) |
| DF27 | `public.level_history_backfill` | levels 1–10, time zone | fixed (step 2, 7a) |
| DF28 | `public.live_version` | single academy row | not affected (one academy; many academies belong to the multi-branch project, owner 2026-12-18) |
| DF29 | `public.next_clevermate_id` | batch type letters | fixed (step 2) |
| DF30 | `public.records_save` | time zone | fixed (step 7a) |
| DF31 | `public.scheduler_required_classes` | single academy row | not affected (one academy; many academies belong to the multi-branch project, owner 2026-12-18) |
| DF32 | `public.student_break_recorded` | time zone | fixed (step 7a) |
| DF33 | `public.student_class_statuses` | time zone | fixed (step 7a) |
| DF34 | `public.student_converted` | batch type letters | fixed (step 2) |
| DF35 | `public.student_lifecycle_rows` | time zone | fixed (step 7a) |
| DF36 | `public.student_preference_decide` | time zone | fixed (step 7a) |
| DF37 | `public.student_preference_save` | Sunday / tournaments | fixed (step 4) |
| DF38 | `public.student_reactivated` | time zone | fixed (step 7a) |
| DF39 | `public.student_save` | batch type letters, time zone, Sunday / tournaments | fixed (step 2, 4, 7a) |
| DF40 | `public.student_ticket_sync` | time zone | fixed (step 7a) |
| DF41 | `public.student_ticket_undo` | time zone | fixed (step 7a) |
| DF42 | `public.student_weekly_pattern` | weekday | fixed (step 4) |
| DF43 | `public.students_before_write` | batch type letters, time zone | fixed (step 2, 7a) |
| DF44 | `public.students_level_history` | levels 1–10 | fixed (step 2) |
| DF45 | `public.students_past_list` | time zone | fixed (step 7a) |
| DF46 | `public.students_restore` | time zone | fixed (step 7a) |
| DF47 | `public.students_soft_delete` | time zone | fixed (step 7a) |
| DF48 | `scheduler.students_view_write` | batch type letters, time zone, Sunday / tournaments | fixed (step 2, 4, 7a) |

### Tables without `academy_id` (Part 6)

| # | Table | Primary key today | Status |
|---|---|---|---|
| DT1 | `app_private.purge_snapshots` | `–` | not affected (one academy; many academies belong to the multi-branch project, owner 2026-12-18) |
| DT2 | `public.academies` | `(id)` | not affected (one academy; many academies belong to the multi-branch project, owner 2026-12-18) |
| DT3 | `public.academy_batch_types` | `(code)` | not affected (one academy; many academies belong to the multi-branch project, owner 2026-12-18) |
| DT4 | `public.academy_config_versions` | `(version)` | not affected (one academy; many academies belong to the multi-branch project, owner 2026-12-18) |
| DT5 | `public.academy_hours` | `(weekday)` | not affected (one academy; many academies belong to the multi-branch project, owner 2026-12-18) |
| DT6 | `public.academy_logo` | `(id)` | not affected (one academy; many academies belong to the multi-branch project, owner 2026-12-18) |
| DT7 | `public.app_secrets` | `(key)` | not affected (one academy; many academies belong to the multi-branch project, owner 2026-12-18) |
| DT8 | `public.attendance_audit` | `(id)` | not affected (one academy; many academies belong to the multi-branch project, owner 2026-12-18) |
| DT9 | `public.attendance_request_students` | `(request_id, student_id)` | not affected (one academy; many academies belong to the multi-branch project, owner 2026-12-18) |
| DT10 | `public.audit_logs` | `(id)` | not affected (one academy; many academies belong to the multi-branch project, owner 2026-12-18) |
| DT11 | `public.batch_students` | `(batch_id, student_id)` | not affected (one academy; many academies belong to the multi-branch project, owner 2026-12-18) |
| DT12 | `public.batch_topics` | `(id)` | not affected (one academy; many academies belong to the multi-branch project, owner 2026-12-18) |
| DT13 | `public.batches` | `(id)` | not affected (one academy; many academies belong to the multi-branch project, owner 2026-12-18) |
| DT14 | `public.class_session_students` | `(session_id, student_id)` | not affected (one academy; many academies belong to the multi-branch project, owner 2026-12-18) |
| DT15 | `public.coach_level_priority` | `(level, profile_id)` | not affected (one academy; many academies belong to the multi-branch project, owner 2026-12-18) |
| DT16 | `public.coach_month_baselines` | `(coach_id, month)` | not affected (one academy; many academies belong to the multi-branch project, owner 2026-12-18) |
| DT17 | `public.coach_profiles` | `(user_id)` | not affected (one academy; many academies belong to the multi-branch project, owner 2026-12-18) |
| DT18 | `public.coach_scheduling` | `(profile_id)` | not affected (one academy; many academies belong to the multi-branch project, owner 2026-12-18) |
| DT19 | `public.curriculum_levels` | `(level_number)` | not affected (one academy; many academies belong to the multi-branch project, owner 2026-12-18) |
| DT20 | `public.curriculum_state` | `(id)` | not affected (one academy; many academies belong to the multi-branch project, owner 2026-12-18) |
| DT21 | `public.curriculum_topics` | `(id)` | not affected (one academy; many academies belong to the multi-branch project, owner 2026-12-18) |
| DT22 | `public.curriculum_versions` | `(version)` | not affected (one academy; many academies belong to the multi-branch project, owner 2026-12-18) |
| DT23 | `public.dashboard_links` | `(slot)` | not affected (one academy; many academies belong to the multi-branch project, owner 2026-12-18) |
| DT24 | `public.engine_event_repairs` | `(event_id)` | not affected (one academy; many academies belong to the multi-branch project, owner 2026-12-18) |
| DT25 | `public.engine_events` | `(id)` | not affected (one academy; many academies belong to the multi-branch project, owner 2026-12-18) |
| DT26 | `public.engine_moves` | `(id)` | not affected (one academy; many academies belong to the multi-branch project, owner 2026-12-18) |
| DT27 | `public.engine_policy` | `(id)` | not affected (one academy; many academies belong to the multi-branch project, owner 2026-12-18) |
| DT28 | `public.engine_waiting_list` | `(id)` | not affected (one academy; many academies belong to the multi-branch project, owner 2026-12-18) |
| DT29 | `public.fee_audit` | `(id)` | not affected (one academy; many academies belong to the multi-branch project, owner 2026-12-18) |
| DT30 | `public.force_pin_attempts` | `(id)` | not affected (one academy; many academies belong to the multi-branch project, owner 2026-12-18) |
| DT31 | `public.level_names` | `(name)` | not affected (one academy; many academies belong to the multi-branch project, owner 2026-12-18) |
| DT32 | `public.level_tournament_targets` | `(level_number)` | not affected (one academy; many academies belong to the multi-branch project, owner 2026-12-18) |
| DT33 | `public.live_counters` | `(name)` | not affected (one academy; many academies belong to the multi-branch project, owner 2026-12-18) |
| DT34 | `public.mail_settings` | `(id)` | not affected (one academy; many academies belong to the multi-branch project, owner 2026-12-18) |
| DT35 | `public.owner_pin_resets` | `(id)` | not affected (one academy; many academies belong to the multi-branch project, owner 2026-12-18) |
| DT36 | `public.page_locks` | `(page_key)` | not affected (one academy; many academies belong to the multi-branch project, owner 2026-12-18) |
| DT37 | `public.page_unlock_sessions` | `(id)` | not affected (one academy; many academies belong to the multi-branch project, owner 2026-12-18) |
| DT38 | `public.password_check_attempts` | `(id)` | not affected (one academy; many academies belong to the multi-branch project, owner 2026-12-18) |
| DT39 | `public.pin_attempts` | `(id)` | not affected (one academy; many academies belong to the multi-branch project, owner 2026-12-18) |
| DT40 | `public.pin_recovery_tokens` | `(id)` | not affected (one academy; many academies belong to the multi-branch project, owner 2026-12-18) |
| DT41 | `public.private_notes` | `(user_id)` | not affected (one academy; many academies belong to the multi-branch project, owner 2026-12-18) |
| DT42 | `public.purged_identities` | `(id)` | not affected (one academy; many academies belong to the multi-branch project, owner 2026-12-18) |
| DT43 | `public.recovery_contacts` | `(profile_id)` | not affected (one academy; many academies belong to the multi-branch project, owner 2026-12-18) |
| DT44 | `public.schedule_clash_cards` | `(id)` | not affected (one academy; many academies belong to the multi-branch project, owner 2026-12-18) |
| DT45 | `public.security_audit` | `(id)` | not affected (one academy; many academies belong to the multi-branch project, owner 2026-12-18) |
| DT46 | `public.student_code_reissues` | `(old_code)` | not affected (one academy; many academies belong to the multi-branch project, owner 2026-12-18) |
| DT47 | `public.student_fide_ids` | `(student_id)` | not affected (one academy; many academies belong to the multi-branch project, owner 2026-12-18) |
| DT48 | `public.student_id_counters` | `(batch_type, level)` | not affected (one academy; many academies belong to the multi-branch project, owner 2026-12-18) |
| DT49 | `public.student_level_history` | `(id)` | not affected (one academy; many academies belong to the multi-branch project, owner 2026-12-18) |
| DT50 | `public.student_time_prefs` | `(student_id)` | not affected (one academy; many academies belong to the multi-branch project, owner 2026-12-18) |
| DT51 | `public.student_topic_marks` | `(id)` | not affected (one academy; many academies belong to the multi-branch project, owner 2026-12-18) |
| DT52 | `public.syllabus_history` | `(id)` | not affected (one academy; many academies belong to the multi-branch project, owner 2026-12-18) |
| DT53 | `public.syllabuses` | `(id)` | not affected (one academy; many academies belong to the multi-branch project, owner 2026-12-18) |
| DT54 | `public.tournament_students` | `(tournament_id, student_id)` | not affected (one academy; many academies belong to the multi-branch project, owner 2026-12-18) |
| DT55 | `public.user_display_prefs` | `(user_id)` | not affected (one academy; many academies belong to the multi-branch project, owner 2026-12-18) |
| DT56 | `scheduler.absolute_baselines` | `(id)` | not affected (one academy; many academies belong to the multi-branch project, owner 2026-12-18) |
| DT57 | `scheduler.active_metadata` | `(key)` | not affected (one academy; many academies belong to the multi-branch project, owner 2026-12-18) |
| DT58 | `scheduler.activity_log` | `(id)` | not affected (one academy; many academies belong to the multi-branch project, owner 2026-12-18) |
| DT59 | `scheduler.assignments_layer` | `(id)` | not affected (one academy; many academies belong to the multi-branch project, owner 2026-12-18) |
| DT60 | `scheduler.batches` | `(batch_id)` | not affected (one academy; many academies belong to the multi-branch project, owner 2026-12-18) |
| DT61 | `scheduler.coach_rules` | `(id)` | not affected (one academy; many academies belong to the multi-branch project, owner 2026-12-18) |
| DT62 | `scheduler.data_version` | `(id)` | not affected (one academy; many academies belong to the multi-branch project, owner 2026-12-18) |
| DT63 | `scheduler.deleted_records` | `(record_id)` | not affected (one academy; many academies belong to the multi-branch project, owner 2026-12-18) |
| DT64 | `scheduler.engine_shadow_runs` | `(id)` | not affected (one academy; many academies belong to the multi-branch project, owner 2026-12-18) |
| DT65 | `scheduler.exception_records` | `(id)` | not affected (one academy; many academies belong to the multi-branch project, owner 2026-12-18) |
| DT66 | `scheduler.historical_coaches` | `(coach_name)` | not affected (one academy; many academies belong to the multi-branch project, owner 2026-12-18) |
| DT67 | `scheduler.schedules` | `(schedule_id)` | not affected (one academy; many academies belong to the multi-branch project, owner 2026-12-18) |
| DT68 | `scheduler.student_prefs` | `(student_id)` | not affected (one academy; many academies belong to the multi-branch project, owner 2026-12-18) |
| DT69 | `public.academy_slot_windows` | `(academy_id, weekday, name)` | fixed (has `academy_id`, step 4b) |
| DT70 | `public.academy_engine_rules` | `(academy_id, key)` | fixed (has `academy_id`, step 4c) |

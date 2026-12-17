# Configuration coverage

Checklist for `prompts/DYNAMIC_ACADEMY_ENGINE_PROMPT.md` Part 10.1. Every page, web API route, scheduler endpoint, engine module
and database rule, with the settings it depends on and its status. The lists were generated on 2026-12-16 from the real route registry, the page
router, the scheduler decorators and a database with every migration applied, so nothing is listed from memory.

**Status**: `not checked` → `fixed` (reads the configuration, tested with two configurations) or `not affected` (with the reason).
The work is done when no row says `not checked`.

**Depends on** — L levels · B batch types · H working days, hours, slots · C coach rules (one class at a time / parallel) · T tournaments ·
Q quota · E engine rules · S timetable style and import · Z time zone. Found by scanning each row's own code; confirmed by hand when the row is checked.
Every row that reads business data also depends on **the academy it belongs to** (Part 6), so that is not repeated.

**Since step 2 (2026-12-16)** levels (L) and batch types (B) are read from the configuration everywhere. Two guards prove it and count what is
left (`web/server/lib/fixedValues.test.ts`, `scheduler/tests/test_fixed_values.py`). So the numbers for L and B in the column "Hard-coded spots"
are the state before step 2. The rows keep their status until step 7, because a row is done only when all its settings are checked.
**Since step 3 (2026-12-17)** the engine and the integrity check follow the coach rules (C): `scheduler/app/engine/coach_capacity.py`. Their page
is Settings → Academy Configuration (step 6).

**Hard-coded spots** — lines that name a batch type, level, day, time or time zone (`B:4` = 4 lines). A scan, not a verdict: some are labels that may stay.

| Part of the checklist | Rows | Not checked |
|---|---|---|
| Pages | 32 | 32 |
| Schedule tabs | 12 | 12 |
| Settings tabs | 10 | 10 |
| Shared screens and exports | 14 | 14 |
| Shared code | 21 | 21 |
| Web API routes | 263 | 263 |
| Server code | 33 | 33 |
| Scheduler endpoints | 153 | 153 |
| Engine modules | 90 | 90 |
| Database rules | 20 | 20 |
| Database functions | 48 | 48 |
| Tables without academy_id | 68 | 68 |
| **Total** | **764** | **764** |

## 1. Pages

| # | Page | Address | Files | Depends on | Hard-coded spots | Status |
|---|---|---|---|---|---|---|
| P1 | Today (staff and coach) | `/today` | `pages/TodayPage.tsx`, `features/today/*` | L B H T Q Z | B:3 | not checked |
| P2 | Approvals | `/approvals` | `pages/ApprovalsPage.tsx` | L B Q Z | – | not checked |
| P3 | Schedule (12 tabs, below) | `/schedule` | `pages/SchedulePage.tsx` | L B H C T S | – | not checked |
| P4 | Messages (WhatsApp texts) | `/messages` | `pages/MessagesPage.tsx` | L B H T Z | H:1 | not checked |
| P5 | Students + add / edit form, trash, actions | `/students` | `components/students/*`, `features/students/*` | L B H T Q Z | B:16 H:1 T:2 Z:4 | not checked |
| P6 | Student profile (every tab) | `/students/:id/:tab` | `pages/StudentProfilePage.tsx`, `pages/CoachStudentPage.tsx`, `features/students/*` | L B H T Q Z | B:15 H:1 T:2 Z:5 | not checked |
| P7 | Coaches, coach panel, coach rules | `/coaches` | `components/admin/*`, `features/coaches/*` | L B H C T Z | B:3 H:2 T:2 | not checked |
| P8 | Coach attendance | `/coaches/attendance` | `pages/CoachAttendancePage.tsx`, `features/coachAttendance/*` | L B C T Z | – | not checked |
| P9 | Coach work | `/coaches/work` | `pages/CoachWorkPage.tsx`, `features/schedule/CoachWorkload.tsx` | L B H C T | – | not checked |
| P10 | Coach priority | `/coaches/priority` | `pages/CoachPriorityPage.tsx` | L E | – | not checked |
| P11 | Break handover | `/coaches/handover` | `pages/BreakHandoverPage.tsx`, `features/handover/*` | L B H C | – | not checked |
| P12 | Batches + vacant batches + compensation | `/batches` | `pages/BatchesPage.tsx`, `features/vacantBatches/*`, `features/compensation/*` | L B H C T Q | B:8 L:1 T:13 Z:1 | not checked |
| P13 | Attendance & quota | `/attendance` | `pages/AttendancePage.tsx`, `features/attendance/*` | L B T Q Z | – | not checked |
| P14 | Month-end close | `/month-end` | `pages/MonthEndPage.tsx` | Q S Z | B:1 | not checked |
| P15 | Fees | `/fees` | `pages/FeesPage.tsx` | L B Z | – | not checked |
| P16 | Achievements | `/achievements` | `pages/AchievementsPage.tsx` | L T Z | L:1 | not checked |
| P17 | Contacts | `/contacts` | `pages/ContactsPage.tsx` | L B | – | not checked |
| P18 | Tournament age segregation | `/age-groups` | `pages/AgeSegregationPage.tsx`, `features/ageSegregation/*` | L B T Z | B:1 | not checked |
| P19 | Audit log | `/audit` | `pages/AuditPage.tsx` | Z | B:1 Z:2 | not checked |
| P20 | Curriculum | `/curriculum` | `components/curriculum/*` | L | – | not checked |
| P21 | Weekly class reports | `/class-reports` | `components/reports/*` | L B H Z | – | not checked |
| P22 | Settings (10 tabs, below) | `/settings` | `pages/SettingsPage.tsx` | all | B:1 | not checked |
| P23 | Coach workspace (daily class log) | `/workspace` | `components/Workspace.tsx`, `components/BatchModal.tsx`, `components/BatchCard.tsx`, `components/SyllabusPanel.tsx`, `components/DailyReportSection.tsx` | L B H Z | H:3 | not checked |
| P24 | Coach: My students | `/my-students` | `pages/coach/MyStudentsPage.tsx` | L B Q | B:1 | not checked |
| P25 | Coach: More | `/more` | `pages/coach/MorePage.tsx` | – | – | not checked |
| P26 | Coach: My requests | `/more/requests` | `pages/coach/MyRequestsPage.tsx` | L B | – | not checked |
| P27 | Coach: My schedule (+ .ics) | `/more/schedule` | `pages/coach/MySchedulePage.tsx` | L B H C T Z | – | not checked |
| P28 | Profile and password | `/more/profile` | `pages/coach/ProfilePage.tsx` | L H | – | not checked |
| P29 | Change password | `/account/password` | `components/LoginScreen.tsx` | – | – | not checked |
| P30 | Login screen | `(no route)` | `components/LoginScreen.tsx` | – | – | not checked |
| P31 | PIN and e-mail recovery | `/security/reset-pin, /verify-email, /reset-owner-pin` | `pages/PinResetPage.tsx` | – | – | not checked |
| P32 | Not found | `*` | `App.tsx` | – | B:2 | not checked |

### Schedule tabs

| # | Tab | File | Depends on | Hard-coded spots | Status |
|---|---|---|---|---|---|
| ST1 | Day Planner | `DayPlanner.tsx`, `ClassEditor.tsx`, `MoveStudentDialog.tsx`, `RescheduleDialog.tsx` | L B H C T | B:4 T:3 | not checked |
| ST2 | Week | `WeekView.tsx` | L B H T | – | not checked |
| ST3 | Full schedule | `FullSchedule.tsx` | L B H T | – | not checked |
| ST4 | Student schedule | `PersonSchedule.tsx` | L B H T Q | – | not checked |
| ST5 | Coach schedule | `PersonSchedule.tsx` | L B H C T | – | not checked |
| ST6 | Month plans | `MonthPlans.tsx`, `BuildScheduleDialog.tsx`, `RebuildMonthButton.tsx`, `MonthBar.tsx` | L B S E | B:2 Z:2 | not checked |
| ST7 | Action Center | `ActionCenter.tsx`, `ActionCenterBoard.tsx`, `*` | L B H C T Q | B:6 H:1 | not checked |
| ST8 | Waiting lists | `WaitingLists.tsx` | L B H E | H:1 | not checked |
| ST9 | Changes | `EngineChanges.tsx`, `RecentChanges.tsx` | E Z | Z:2 | not checked |
| ST10 | Capacity | `CapacityPanel.tsx` | L B H C E | H:1 T:1 | not checked |
| ST11 | Tournaments | `TournamentsPanel.tsx` | L B T | B:3 H:2 T:3 | not checked |
| ST12 | Holidays | `HolidaysPanel.tsx`, `AbsenceSections.tsx` | H T | – | not checked |

### Settings tabs

| # | Tab | File | Depends on | Hard-coded spots | Status |
|---|---|---|---|---|---|
| SE1 | Academy | `AcademySettings.tsx`, `LogoSettings.tsx`, `TournamentTargetsSettings.tsx`, `MailSettings.tsx` | L T Z | – | not checked |
| SE2 | Academy configuration → becomes **Academy setup** | `AcademyConfigSettings.tsx` | all | B:1 H:2 T:7 Z:1 | not checked |
| SE3 | Users | `AdminDashboard.tsx` | L | B:1 | not checked |
| SE4 | Holidays | `HolidaysPanel.tsx` | H | – | not checked |
| SE5 | Validation | `ValidationSettings.tsx` | – | – | not checked |
| SE6 | Page locks & PINs | `SecuritySettings.tsx`, `ForcePinSettings.tsx`, `OwnerPinForgot.tsx`, `OwnerLoginIdCard.tsx` | – | – | not checked |
| SE7 | Dashboard links | `dashboardLinks.tsx` | – | – | not checked |
| SE8 | Deletion & archive | `managerPages.tsx` | – | – | not checked |
| SE9 | Master data import | `ImportSettings.tsx` | L B H S | – | not checked |
| SE10 | Engine rules | `EngineSettings.tsx`, `EnginePolicySettings.tsx`, `EngineExplained.tsx`, `LearningSuggestions.tsx` | E B H Q | B:3 | not checked |

### Shared screens, exports and the PWA

| # | Item | File | Depends on | Hard-coded spots | Status |
|---|---|---|---|---|---|
| X1 | Global search | `features/search/*` | L B | – | not checked |
| X2 | Sidebar, bottom bar, titles (hide tournaments when off) | `app/AppShell.tsx`, `lib/navigation.ts` | T | – | not checked |
| X3 | Availability editor and presets | `components/people/AvailabilityEditor.tsx` | H | H:1 | not checked |
| X4 | Topic picker | `components/classForm/*` | L | – | not checked |
| X5 | Charts (more than 8 series colours) | `components/charts/*` | L B | B:2 | not checked |
| X6 | Level and batch badges, class markers | `features/schedule/shared.tsx`, `features/schedule/ClassMarkers.tsx` | L B T | B:1 | not checked |
| X7 | Shared types: level list 1–10 | `types.ts` | L B | B:1 L:2 H:2 T:2 | not checked |
| X8 | Timetable PDF / print | `features/schedule/DispatchDialog.tsx`, `features/schedule/timetables.ts` | L B H Z | Z:1 | not checked |
| X9 | WhatsApp daily report text | `lib/reportUtils.ts` | L B H | – | not checked |
| X10 | Syllabus text | `lib/syllabus.ts` | L | – | not checked |
| X11 | Date helpers | `lib/dateUtils.ts` | H Z | H:5 T:2 Z:1 | not checked |
| X12 | Break and leave dialogs | `features/absences/RescheduleDialog.tsx` | H C | H:1 | not checked |
| X13 | Dashboard cards and notes | `features/home/*` | – | – | not checked |
| X14 | PWA install and offline notice | `components/PWAInstallButton.tsx`, `components/OfflineIndicator.tsx` | – | – | not checked |

### Shared code used by both browser and server (`web/shared`)

| # | File | Depends on | Hard-coded spots | Status |
|---|---|---|---|---|
| SH1 | `academyConfig.ts` | L B H C T Q S | B:4 H:3 T:12 | not checked |
| SH2 | `accounts.ts` | C | – | not checked |
| SH3 | `ageSegregation.ts` | C T S Z | – | not checked |
| SH4 | `coachAttendance.ts` | L B H C T S Z | B:2 Z:1 | not checked |
| SH5 | `compensationTimings.ts` | H T S | H:1 T:3 | not checked |
| SH6 | `contactRules.ts` | E | – | not checked |
| SH7 | `dashboardLinks.ts` | H | – | not checked |
| SH8 | `egressBudgets.ts` | L S Z | – | not checked |
| SH9 | `features.ts` | – | – | not checked |
| SH10 | `fide.ts` | Z | – | not checked |
| SH11 | `handover.ts` | L B H C Z | B:3 | not checked |
| SH12 | `levels.ts` | L C | L:1 | not checked |
| SH13 | `lockPresence.ts` | S | – | not checked |
| SH14 | `lockTimer.ts` | – | – | not checked |
| SH15 | `messages.ts` | H T S Z | – | not checked |
| SH16 | `names.ts` | – | – | not checked |
| SH17 | `operational.ts` | B C Q | – | not checked |
| SH18 | `percentScale.ts` | C S | – | not checked |
| SH19 | `privateNotes.ts` | – | – | not checked |
| SH20 | `readColumns.ts` | L B H | – | not checked |
| SH21 | `roles.ts` | L | – | not checked |

## 2. Web API routes

263 routes in 37 files, from the live route registry. "Hard-coded spots" is per file, in its heading.

### `absences.ts` — 14 · hard-coded spots: –

| # | Route | What | Who | Depends on | Status |
|---|---|---|---|---|---|
| W1 | `GET /api/absences` | Absence / holiday cases (Action Center sections), with counts | staff | S Z | not checked |
| W2 | `POST /api/absences/:id/options` | Make-up options for one case (engine: same coach first, free seats, every rule) + tournaments | staff | T S Z | not checked |
| W3 | `POST /api/absences/cancel` | Cancel absence cases (no compensation; reason required) | staff | S | not checked |
| W4 | `POST /api/absences/hold` | Put absence cases on hold (note, remind date) | staff | S | not checked |
| W5 | `POST /api/absences/reopen` | Undo a Hold / Cancel (case back to open) | staff | S | not checked |
| W6 | `POST /api/absences/reschedule/preview` | Preview make-up classes for one or many cases (checked by the engine, nothing saved) | staff | H C S | not checked |
| W7 | `GET /api/change-sets` | Change sets (holiday / make-up / tournament history with Undo) | staff | T S | not checked |
| W8 | `POST /api/change-sets/:id/apply` | Apply a previewed change set (engine all-or-nothing, records, re-publish) | staff | S | not checked |
| W9 | `POST /api/change-sets/:id/discard` | Discard a preview | staff | S | not checked |
| W10 | `POST /api/change-sets/:id/undo` | Undo an applied change set (refused once a class it created was attended) | staff | S | not checked |
| W11 | `GET /api/class-statuses` | "Absent" everywhere: attended / absent / waiting / not submitted / holiday per student per class (coach: own … | user | S | not checked |
| W12 | `GET /api/my/absences` | Coach: absences of my own classes and students (read only) | user | C S | not checked |
| W13 | `POST /api/schedule/single/options` | One-class options for a student missing classes (engine; nothing saved) | staff | T S | not checked |
| W14 | `POST /api/schedule/single/preview` | Preview booking one class for a student (checked by the engine, nothing saved) | staff | S | not checked |

### `academyConfig.ts` — 4 · hard-coded spots: –

| # | Route | What | Who | Depends on | Status |
|---|---|---|---|---|---|
| W15 | `GET /api/academy-config` | Academy Configuration (batch types, levels, hours, morning, tournaments, quota) — read by every form | staff | L H T Q S | not checked |
| W16 | `PUT /api/academy-config` | Save the configuration (version check, impact confirmation, audited) | staff 🔒settings | S | not checked |
| W17 | `POST /api/academy-config/preview` | Check a proposed configuration: errors and what it would affect (changes nothing) | staff 🔒settings | S | not checked |
| W18 | `GET /api/academy-config/versions` | Configuration history (who changed what, when, why) | staff 🔒settings | S | not checked |

### `accounts.ts` — 12 · hard-coded spots: Z:1

| # | Route | What | Who | Depends on | Status |
|---|---|---|---|---|---|
| W19 | `GET /api/account/availability` | Own teaching hours (what the scheduling engine uses), the Admin's preferred timing (read-only) and the … | user | H S | not checked |
| W20 | `PUT /api/account/availability` | Coach: save own teaching hours (the engine follows them from the next build); checked like the Admin form; … | user | H S | not checked |
| W21 | `PUT /api/account/display` | Own text size and font style (100–175 %, standard / easy to read, bold); follows the person to every device; … | user | S | not checked |
| W22 | `POST /api/account/login-id` | The owner changes their own login ID (current password required; owner only, checked in the database; audited) | super_admin | – | not checked |
| W23 | `POST /api/account/password` | Change own password | user | – | not checked |
| W24 | `PATCH /api/account/profile` | Update own profile | user | – | not checked |
| W25 | `POST /api/admin/data/clear-all` | Super Admin + Force delete PIN + DELETE: clear all data (every student, the whole schedule, holidays, … | super_admin 🔒settings | L | not checked |
| W26 | `POST /api/admin/users` | Create account (one of the five role combinations; an Admin never creates a Super Admin one) | staff 🔒settings | – | not checked |
| W27 | `PATCH /api/admin/users/:id` | Update account / change role combination (Super Admin) / activate · deactivate; never the owner account | staff 🔒settings | – | not checked |
| W28 | `PUT /api/admin/users/:id/coach` | Add / update coach role | staff 🔒settings | – | not checked |
| W29 | `POST /api/admin/users/:id/delete` | Super Admin: delete an inactive / left account (Coach, Admin, Super Admin) completely; never the owner; … | super_admin 🔒settings | – | not checked |
| W30 | `POST /api/admin/users/:id/reset-password` | Reset password (never the owner account; Admins never a Super Admin) | staff 🔒settings | – | not checked |

### `actionCenter.ts` — 6 · hard-coded spots: –

| # | Route | What | Who | Depends on | Status |
|---|---|---|---|---|---|
| W31 | `GET /api/action-center/clashes` | Reschedule coach clashes waiting for a decision (both classes on each card) | staff | C S | not checked |
| W32 | `POST /api/action-center/clashes/:id/dismiss` | Keep the class where it is (with a reason; audited) | staff | C S | not checked |
| W33 | `POST /api/action-center/clashes/:id/options` | A clash card: the two ways out (the coach keeps the other class / takes the moved one), each with the free … | staff | C S | not checked |
| W34 | `POST /api/action-center/clashes/:id/preview` | Settle a clash the chosen way → a Reschedule change set (apply closes the card; Undo opens it again) | staff | H C S | not checked |
| W35 | `POST /api/action-center/fix-all/preview` | Fix all safe ones: every one-click fix that moves nobody and needs no OK, as ONE change set (one Undo); the … | staff | S | not checked |
| W36 | `POST /api/action-center/fix/preview` | Action Center v2: a fix by reference → the engine checks every class → a change set preview (apply / undo … | staff | S | not checked |

### `ageSegregation.ts` — 1 · hard-coded spots: –

| # | Route | What | Who | Depends on | Status |
|---|---|---|---|---|---|
| W37 | `GET /api/contacts/age-segregation` | Tournament Age Segregation: current students by Under 7 … Under 30 (overlapping), live age from the date of … | staff 🔒contacts | C T S Z | not checked |

### `attendance.ts` — 14 · hard-coded spots: –

| # | Route | What | Who | Depends on | Status |
|---|---|---|---|---|---|
| W38 | `GET /api/attendance/approvers` | "Choose approvers": Admin and Super Admin accounts with their approver switch (Super Admins always approve) | approver | S | not checked |
| W39 | `PUT /api/attendance/approvers` | Super Admin: choose the Admin approvers (Admin / Admin + Coach accounts, at most 3; audited) | super_admin | S | not checked |
| W40 | `POST /api/attendance/direct` | Approver: record attendance directly | approver | S | not checked |
| W41 | `POST /api/attendance/finish` | Coach: Finish class (class log + attendance request, one transaction) | user | B S | not checked |
| W42 | `GET /api/attendance/history` | Staff: a student's official attendance records (and reversals) | staff | H T S | not checked |
| W43 | `GET /api/attendance/quota` | Quota dashboard for a month (coach: own students only) | user | T Q S | not checked |
| W44 | `PUT /api/attendance/quota` | Staff: set a student's monthly quota (manual override) | staff | Q S | not checked |
| W45 | `POST /api/attendance/records/:id/correct` | Approver: correct an attendance record (reverse + record the right class/student) | approver | S | not checked |
| W46 | `POST /api/attendance/records/:id/reverse` | Approver: reverse an official attendance record | approver | S | not checked |
| W47 | `GET /api/attendance/requests` | Requests (approvers: all; everyone else: their own) with roster differences | user | S | not checked |
| W48 | `POST /api/attendance/requests/:id/review` | Approver: approve / reject (per student) one request (own requests too, Q59) | approver | S | not checked |
| W49 | `POST /api/attendance/requests/:id/withdraw` | Coach: withdraw own pending request | user | S | not checked |
| W50 | `POST /api/attendance/requests/approve-matching` | Approver: approve all requests that match the schedule exactly | approver | S | not checked |
| W51 | `GET /api/attendance/status-summary` | Official attendance per day and per coach for a date range (So far this month, Coach workload) | staff | S | not checked |

### `audit.ts` — 2 · hard-coded spots: –

| # | Route | What | Who | Depends on | Status |
|---|---|---|---|---|---|
| W52 | `GET /api/audit/events` | Audit page: every history by module (who, what, where, when, result, before → after); locked modules only … | staff | S | not checked |
| W53 | `GET /api/recent-changes` | Recent changes (feed + pop-ups): schedule, people, Action Center and configuration changes, saved or refused | staff | S | not checked |

### `coachAttendance.ts` — 4 · hard-coded spots: –

| # | Route | What | Who | Depends on | Status |
|---|---|---|---|---|---|
| W54 | `GET /api/coach-attendance` | Coach attendance: every coach's numbers for one month | staff | S Z | not checked |
| W55 | `GET /api/coach-attendance/coaches/:id` | Coach attendance: one coach's classes, numbers, weeks and class split for a month or a week | staff | L B H S Z | not checked |
| W56 | `GET /api/coach-attendance/coaches/:id/months` | Coach attendance: the months with records or published classes for one coach (month picker) | staff | S Z | not checked |
| W57 | `POST /api/coach-attendance/records/:id/verify` | Coach attendance: an admin verifies or overrides one class (Present / Absent / Pending / Cancelled + note), … | staff | S | not checked |

### `coachPriority.ts` — 4 · hard-coded spots: Z:1

| # | Route | What | Who | Depends on | Status |
|---|---|---|---|---|---|
| W58 | `GET /api/coach-priority` | Every active level with its coaches in priority order (rank, tier, effective order) | staff 🔒settings | L S | not checked |
| W59 | `POST /api/coach-priority/:level/op` | One change to a level’s list: move (up / down / to a place), add, remove (classes untouched, flagged), tier | staff 🔒settings | L S | not checked |
| W60 | `POST /api/coaches/:id/depart` | A coach left the academy: off every level list, coaching inactive, future classes kept and returned for review | staff 🔒settings | L S | not checked |
| W61 | `PATCH /api/coaches/:id/tier` | A coach’s default tier (PRIMARY, NORMAL, LAST_RESORT) for every level without an override | staff 🔒settings | L S | not checked |

### `coachProfile.ts` — 1 · hard-coded spots: H:2 T:1 Z:1

| # | Route | What | Who | Depends on | Status |
|---|---|---|---|---|---|
| W62 | `GET /api/coaches/:id/classes` | A coach’s classes of the month by weekly slot, with batch, type, level, dates and students (names and IDs … | staff | L B H S Z | not checked |

### `compensationRequests.ts` — 10 · hard-coded spots: T:13

| # | Route | What | Who | Depends on | Status |
|---|---|---|---|---|---|
| W63 | `GET /api/compensation-requests` | Compensation requests (Action Center · Compensation): month / status / student filters, what is left to give | staff | Q S | not checked |
| W64 | `POST /api/compensation-requests` | Create a compensation request (1–10 classes, day-wise times, Sunday override) — nothing is booked | staff | H T S Z | not checked |
| W65 | `GET /api/compensation-requests/:id` | One compensation request + its classes as the schedule has them now | staff | H S | not checked |
| W66 | `PUT /api/compensation-requests/:id` | Edit a compensation request (count, times, Sunday override, note) | staff | H T S | not checked |
| W67 | `POST /api/compensation-requests/:id/approve` | Book the ticked compensation classes (one change set, all-or-nothing, re-sync, Undo) and record them on the … | staff | L Q S | not checked |
| W68 | `POST /api/compensation-requests/:id/cancel` | Cancel a compensation request (reason; the row and the classes already given are kept) | staff | S | not checked |
| W69 | `POST /api/compensation-requests/:id/classes/remove` | Take one given compensation class out of the schedule (change set, Undo) and record it on the request | staff | H S | not checked |
| W70 | `POST /api/compensation-requests/:id/classes/replace` | Move one given compensation class to another date / time / coach (change set, Undo) and record it on the … | staff | L H S | not checked |
| W71 | `POST /api/compensation-requests/scan` | Compensation dry run: ranked classes inside the times (saved request or form values) — nothing is saved | staff | H C T Q S Z | not checked |
| W72 | `GET /api/compensation-requests/student/:studentId` | Compensation form: a student's level, batch type, quota, classes, coach and own times for a month | staff | L Q S | not checked |

### `contacts.ts` — 9 · hard-coded spots: –

| # | Route | What | Who | Depends on | Status |
|---|---|---|---|---|---|
| W73 | `GET /api/contacts/birthdays` | Birthdays on a day (Today page) | staff 🔒contacts | S Z | not checked |
| W74 | `POST /api/contacts/photo-upload` | Signed one-time upload URL for a person photo | staff 🔒contacts | S | not checked |
| W75 | `GET /api/contacts/settings` | "Enable Required Details" toggle state | staff 🔒contacts | S | not checked |
| W76 | `PUT /api/contacts/settings` | Turn "Enable Required Details" on / off (changes no records) | staff 🔒contacts | S | not checked |
| W77 | `GET /api/contacts/staff` | Coach / staff contact list | staff 🔒contacts | S Z | not checked |
| W78 | `PUT /api/contacts/staff/:id` | Save a coach's contact details | staff 🔒contacts | S | not checked |
| W79 | `GET /api/contacts/students` | Student contact list (completeness, missing required) | staff 🔒contacts | S Z | not checked |
| W80 | `GET /api/contacts/students/:id` | One student's contact details (Student Profile tab) | staff 🔒contacts | S Z | not checked |
| W81 | `PUT /api/contacts/students/:id` | Save a student's contact details | staff 🔒contacts | S | not checked |

### `dashboardLinks.ts` — 3 · hard-coded spots: –

| # | Route | What | Who | Depends on | Status |
|---|---|---|---|---|---|
| W82 | `GET /api/dashboard-links` | Dashboard links: the link icons every role sees on the home dashboard (only those that are set) | user | H S | not checked |
| W83 | `DELETE /api/dashboard-links/:slot` | Dashboard links: remove one — Admins and Super Admins, audited | staff | H S | not checked |
| W84 | `PUT /api/dashboard-links/:slot` | Dashboard links: set one (label, https:// link, icon) — Admins and Super Admins, audited | staff | H S | not checked |

### `engineEvents.ts` — 9 · hard-coded spots: –

| # | Route | What | Who | Depends on | Status |
|---|---|---|---|---|---|
| W85 | `GET /api/engine-events` | Schedule → Changes: the event log (every change that can touch the schedule), newest first, with each repair | staff | S | not checked |
| W86 | `POST /api/engine-events/:id/dismiss` | No repair needed (with a reason; audited); a waiting proposal is discarded | staff | S | not checked |
| W87 | `POST /api/engine-events/:id/repair` | Suggest a repair: the engine re-plans the change's neighbourhood (< 1.5 s); ops → a change set preview … | staff | S | not checked |
| W88 | `POST /api/engine-events/auto` | Owner Q90: repairs that only add classes (a new or returning student) apply by themselves — run now (also … | staff | S | not checked |
| W89 | `POST /api/engine-events/coach-away` | "Coach away": the coach and the days (logged, audited); its repair offers substitutes | staff | S | not checked |
| W90 | `POST /api/schedule/reschedule/join-options` | Reschedule into an existing class: the classes on a date the students (all, or the ones picked) can join, … | staff | C S | not checked |
| W91 | `POST /api/schedule/reschedule/join-preview` | Reschedule into an existing class → a change set preview: the students join that class (kept exactly as it … | staff | H C S | not checked |
| W92 | `POST /api/schedule/reschedule/options` | Whole-class Reschedule: every coach's time on a date with the rule book's reasons, qualified coaches first … | staff | C S | not checked |
| W93 | `POST /api/schedule/reschedule/preview` | Whole-class Reschedule: the slot is checked again → a change set preview; a coach clash saves nothing and … | staff | L H C S | not checked |

### `enginePrefs.ts` — 15 · hard-coded spots: H:1 T:1

| # | Route | What | Who | Depends on | Status |
|---|---|---|---|---|---|
| W94 | `PUT /api/coaches/:id/max-in-a-row` | A coach's most classes in a row (empty = no limit; audited) | staff | S | not checked |
| W95 | `PUT /api/coaches/:id/max-per-week` | H9 upgrade 9: a coach's most classes a week, Monday–Sunday (empty = no limit; audited) | staff | T S | not checked |
| W96 | `GET /api/engine/learning` | Learning from history (H9 upgrade 5): suggested scoring weights and students' strictness from accepted / … | staff 🔒settings | E S | not checked |
| W97 | `POST /api/engine/preferences/infer` | Guess preferred times from current routines: dry run first (apply: false), then apply; never over a … | staff | S | not checked |
| W98 | `GET /api/engine/rule-book` | The rule book in plain words: every hard rule once, with who may override it | staff | S | not checked |
| W99 | `GET /api/engine/shadow` | Engine v2 shadow mode: the newest v1 vs v2 comparisons of a month (numbers only; nothing applied). ?task= … | staff 🔒settings | S | not checked |
| W100 | `POST /api/engine/shadow/apply` | Apply the Engine v2 plan to an unpublished month: saved only if a fresh v2 build is exactly the comparison … | staff 🔒settings | S | not checked |
| W101 | `GET /api/engine/shadow/apply/:taskId` | Progress / result of applying an Engine v2 plan (records and audits the build once) | staff 🔒settings | S | not checked |
| W102 | `POST /api/engine/shadow/run` | Compare v1 and v2 for a month now (a queued, read-only engine task; poll GET /api/engine/shadow?task=...) | staff 🔒settings | L S | not checked |
| W103 | `GET /api/engine/shadow/runs/:runId` | One comparison with the Engine v2 proposal: KPIs before / after, who gets a different schedule and why, … | staff 🔒settings | S | not checked |
| W104 | `GET /api/engine/switchover` | Engine v2 switch-over check (H8): per compared month v1 vs v2 with every difference explained, the integrity … | staff 🔒settings | S | not checked |
| W105 | `GET /api/settings/engine-policy` | Settings → Engine policy: the saved policy and the engine's defaults (golden hour, held seats, churn budget, … | staff 🔒settings | E S | not checked |
| W106 | `PUT /api/settings/engine-policy` | Settings → Engine policy: save (checked by the engine's policy model first; audited before → after) | staff 🔒settings | C E S | not checked |
| W107 | `GET /api/students/:id/time-preferences` | A student's preferred times (ranked starts, strictness, day wishes, temporary changes, source) | staff | S | not checked |
| W108 | `PUT /api/students/:id/time-preferences` | Save a student's preferred times (validated and audited by the database; the engine follows on its next read) | staff | C S | not checked |

### `export.ts` — 1 · hard-coded spots: –

| # | Route | What | Who | Depends on | Status |
|---|---|---|---|---|---|
| W109 | `GET /api/admin/export` | Super Admin: download a JSON export (locked data only if unlocked now) | super_admin 🔒settings | S Z | not checked |

### `fees.ts` — 7 · hard-coded spots: –

| # | Route | What | Who | Depends on | Status |
|---|---|---|---|---|---|
| W110 | `GET /api/fees/grid` | Fee table January–December for a year | staff 🔒fees | S | not checked |
| W111 | `GET /api/fees/history` | A student's fee plans and payments | staff 🔒fees | S | not checked |
| W112 | `POST /api/fees/payments` | Mark a month paid (or add an instalment) | staff 🔒fees | S | not checked |
| W113 | `PATCH /api/fees/payments/:id` | Correct a payment (amount, date, remarks) | staff 🔒fees | S | not checked |
| W114 | `POST /api/fees/payments/:id/void` | Undo a payment (void with a reason; never deleted) | staff 🔒fees | S | not checked |
| W115 | `POST /api/fees/plans` | Set a student's monthly fee from a month on (history kept) | staff 🔒fees | S | not checked |
| W116 | `GET /api/fees/summary` | Dashboard numbers (year, or one month) | staff 🔒fees | S | not checked |

### `forceDelete.ts` — 7 · hard-coded spots: –

| # | Route | What | Who | Depends on | Status |
|---|---|---|---|---|---|
| W117 | `GET /api/force-delete/accounts/:id` | Super Admin: what deleting this account removes (classes, class reports, attendance; students who lose this … | super_admin | S | not checked |
| W118 | `POST /api/force-delete/accounts/:id` | Super Admin + Force delete PIN + DELETE: delete an account and everything it made; its students stay with no … | super_admin | – | not checked |
| W119 | `GET /api/force-delete/pages/:page` | Super Admin: what one page's Force delete removes (counts, or the accounts it deletes and keeps) | super_admin | S | not checked |
| W120 | `POST /api/force-delete/pages/:page` | Super Admin + Force delete PIN + DELETE: empty one page (Coaches tabs, Class reports, Curriculum, … | super_admin | L | not checked |
| W121 | `GET /api/force-delete/pin` | Super Admin: is the Force delete PIN set, and am I the owner (never the PIN) | super_admin | S | not checked |
| W122 | `PUT /api/force-delete/pin` | Owner only: set or change the Force delete PIN (4–8 digits, not the deletion PIN); audited without the PIN | super_admin 🔒settings | S | not checked |
| W123 | `POST /api/force-delete/students` | Super Admin + Force delete PIN + DELETE: delete one or many students and everything linked, from every page … | super_admin | – | not checked |

### `handover.ts` — 9 · hard-coded spots: –

| # | Route | What | Who | Depends on | Status |
|---|---|---|---|---|---|
| W124 | `POST /api/handover/:id/undo` | Break handover: Undo one handover (the classes go back to the coach; refused once one took place or has … | staff | C S | not checked |
| W125 | `POST /api/handover/assign` | Break handover: hand classes to cover coaches — checked again by the engine, one audited change set; never … | staff | L B H C S | not checked |
| W126 | `GET /api/handover/breaks` | Break handover: every coach break (active first) with how many of its classes are handed over | staff | C S Z | not checked |
| W127 | `POST /api/handover/breaks` | Break handover (Mode A): record a coach's break, first to last day (audited; also a "Coach away" event) | staff | C S | not checked |
| W128 | `POST /api/handover/breaks/:id/cancel` | Break handover: end a break record (reason required; classes already handed over keep their own Undo) | staff | C S | not checked |
| W129 | `POST /api/handover/evaluate` | Break handover: test one coach against the classes — takeable, clashing (with which class), not eligible, … | staff | H C S | not checked |
| W130 | `GET /api/handover/history` | Break handover: the handovers of one coach (or one break), grouped by change set, with Undo state | staff | L B H C S Z | not checked |
| W131 | `POST /api/handover/pool` | Break handover: the coach's classes in the window (Unassigned) and the ones already handed over (Assigned) | staff | L B H C T S Z | not checked |
| W132 | `POST /api/handover/suggest` | Break handover: for each remaining class, the coaches who are level-eligible and clash-free (soft warnings … | staff | L H C Q S | not checked |

### `holidays.ts` — 3 · hard-coded spots: Z:1

| # | Route | What | Who | Depends on | Status |
|---|---|---|---|---|---|
| W133 | `GET /api/holidays` | Declared holidays and coach leave, with their make-up progress | staff | C S | not checked |
| W134 | `POST /api/holidays/:id/compensate/preview` | Preview the suggested make-up of every open case of a holiday (one change set, one Undo) | staff | C E S | not checked |
| W135 | `POST /api/holidays/preview` | Preview a holiday: classes it cancels and a suggested make-up per student (nothing changes) | staff | H E S | not checked |

### `locks.ts` — 6 · hard-coded spots: B:1

| # | Route | What | Who | Depends on | Status |
|---|---|---|---|---|---|
| W136 | `GET /api/locks` | Lock status per page for me | staff | S | not checked |
| W137 | `POST /api/locks/:page/forgot` | Forgot PIN: e-mail a reset link to the recovery-owner Super Admin only | staff | S | not checked |
| W138 | `POST /api/locks/:page/lock` | Lock a page again now | staff | S | not checked |
| W139 | `POST /api/locks/:page/presence` | Group I, I1: the page is shown until now (the moment of leaving; heartbeats go straight to Supabase with a … | staff | S | not checked |
| W140 | `POST /api/locks/:page/unlock` | Unlock a page with its PIN (sets an httpOnly per-page cookie) | staff | S | not checked |
| W141 | `POST /api/locks/revoke-all` | Sign-out: end all my unlock sessions | user | S | not checked |

### `nav.ts` — 1 · hard-coded spots: –

| # | Route | What | Who | Depends on | Status |
|---|---|---|---|---|---|
| W142 | `GET /api/nav-counts` | Sidebar badges: pending approvals (approvers only), schedule attention | staff | S | not checked |

### `notes.ts` — 2 · hard-coded spots: –

| # | Route | What | Who | Depends on | Status |
|---|---|---|---|---|---|
| W143 | `GET /api/notes/me` | My notes: the signed-in person's own private note (read as them; nobody else's, whatever the role) | user | S | not checked |
| W144 | `PUT /api/notes/me` | My notes: autosave or clear the signed-in person's own note (optimistic version; 60 saves a minute) | user | S Z | not checked |

### `overview.ts` — 10 · hard-coded spots: B:5 Z:1

| # | Route | What | Who | Depends on | Status |
|---|---|---|---|---|---|
| W145 | `GET /api/month-end` | Month-end close: live counts per step + saved progress | staff | Q S | not checked |
| W146 | `PUT /api/month-end` | Tick / untick a month-end step | staff | S | not checked |
| W147 | `GET /api/students/:id/academic` | Group I, I3a: the academic Student Profile for coaches and Admins (one database function, fixed columns: no … | user | L T S | not checked |
| W148 | `GET /api/students/:id/profile` | Student Profile header (no contact / fee / record data) | staff | L B H T Q S | not checked |
| W149 | `GET /api/students/:id/progress` | Class history and curriculum progress (level-up readiness) | staff | L S | not checked |
| W150 | `GET /api/students/:id/syllabus` | Group I, I2: the current level syllabus — done / waiting / continuing / missed / remaining (any order), … | staff | L Q S | not checked |
| W151 | `POST /api/students/:id/syllabus/marks` | Group I, I2: Admin "Mark as learned" — an official topic of any level, or a free concept (goes to Other); … | staff | L S | not checked |
| W152 | `POST /api/students/:id/syllabus/marks/:markId/undo` | Group I, I2: undo an Admin "Mark as learned" (kept as a reversal, never deleted); audited | staff | L S | not checked |
| W153 | `GET /api/students/:id/timeline` | Group I, I4: the performance timeline, month by month (one database function, fixed columns: no contact, … | user | S | not checked |
| W154 | `GET /api/today/staff` | Command Center: classes now & next, approvals, not submitted, quota alerts | staff | L H Q S Z | not checked |

### `people.ts` — 8 · hard-coded spots: –

| # | Route | What | Who | Depends on | Status |
|---|---|---|---|---|---|
| W155 | `PUT /api/coach-priority/:level` | Who may teach a level, in priority order (first = first choice) | staff 🔒settings | L S | not checked |
| W156 | `PATCH /api/coaches/:id/scheduling` | Edit a coach’s scheduling rules (general / preferred / morning availability, limits, tournament role); … | staff | H T S | not checked |
| W157 | `GET /api/coaches/scheduling` | Coach scheduling rules (availability, limits, levels and priority) for every coach account | staff | L H S | not checked |
| W158 | `GET /api/live-version` | Change counters for live refresh (schedule data, configuration) | user | S | not checked |
| W159 | `GET /api/people/lookup` | Person picker: names for already-chosen IDs (same non-sensitive fields as search) | user | L B S | not checked |
| W160 | `GET /api/people/search` | Person picker: students or coaches by name / Student ID (no contacts, fees or records) | user | L S | not checked |
| W161 | `POST /api/students` | Create a student (name, level, batch type, weekly availability required; Student ID given) | staff | L H S | not checked |
| W162 | `PATCH /api/students/:id` | Edit a student (missing required details must be completed on edit) | staff | S | not checked |

### `planning.ts` — 8 · hard-coded spots: H:1 T:1

| # | Route | What | Who | Depends on | Status |
|---|---|---|---|---|---|
| W163 | `GET /api/planning/capacity` | Capacity: demand vs supply per level / weekday / start, "No coach available", the gap kinds, coach flags … | staff | L B H S | not checked |
| W164 | `POST /api/planning/forecast` | Demand forecast + proactive hiring: the next 1–3 months with the expected new students → a queued engine … | staff | E S | not checked |
| W165 | `POST /api/planning/hiring` | Hiring advice: virtual coaches until another one adds nothing → a queued engine task (Admins / Super Admins) | staff | S | not checked |
| W166 | `POST /api/planning/horizon` | The next 2–3 months planned together (fair across months) → a queued engine task (Admins / Super Admins; … | staff | E S | not checked |
| W167 | `POST /api/planning/sandbox` | H9 upgrade 10: the month built twice in memory — as now and with 1–5 changes — and compared → a queued … | staff | S | not checked |
| W168 | `POST /api/planning/smallest-change` | H9 upgrade 8: the one changes that would place a student who is short of classes, smallest first, each tried … | staff | S | not checked |
| W169 | `GET /api/planning/tasks/:id` | A what-if / hiring / months-ahead / forecast task: queued, running, completed (with the answer) or failed | staff | E S | not checked |
| W170 | `POST /api/planning/whatif` | What-if: one lever → a queued engine task with the KPI change (Admins / Super Admins; nothing applied) | staff | S | not checked |

### `records.ts` — 7 · hard-coded spots: –

| # | Route | What | Who | Depends on | Status |
|---|---|---|---|---|---|
| W171 | `GET /api/records` | Tournament & achievement records (optionally one student) | staff 🔒records | T S | not checked |
| W172 | `POST /api/records` | Create a record | staff 🔒records | S | not checked |
| W173 | `DELETE /api/records/:id` | Delete a record (soft) | staff 🔒records | S | not checked |
| W174 | `PATCH /api/records/:id` | Update a record | staff 🔒records | S | not checked |
| W175 | `GET /api/records/fide-default` | A student's current FIDE ID + rating of each format (the profile's values; latest FIDE ID kept for old … | staff 🔒records | S | not checked |
| W176 | `GET /api/records/settings` | "Enable Required Details" state | staff 🔒records | S | not checked |
| W177 | `PUT /api/records/settings` | Turn "Enable Required Details" on / off | staff 🔒records | S | not checked |

### `schedule.ts` — 17 · hard-coded spots: –

| # | Route | What | Who | Depends on | Status |
|---|---|---|---|---|---|
| W178 | `POST /api/schedule/build` | Build a month with the engine (Straight / Mixed); refused for a published month | staff | L S | not checked |
| W179 | `GET /api/schedule/build/:taskId` | Progress / result of a queued build | staff | S | not checked |
| W180 | `GET /api/schedule/coach-links` | Scheduler coaches and their linked accounts | staff | S | not checked |
| W181 | `PUT /api/schedule/coach-links` | Link a scheduler coach to an account | staff | S | not checked |
| W182 | `DELETE /api/schedule/engine/*` | Scheduling engine proxy (DELETE) | staff 🔒settings | B E S | not checked |
| W183 | `GET /api/schedule/engine/*` | Scheduling engine proxy (GET) | staff 🔒settings | B E S | not checked |
| W184 | `PATCH /api/schedule/engine/*` | Scheduling engine proxy (PATCH) | staff 🔒settings | B E S | not checked |
| W185 | `POST /api/schedule/engine/*` | Scheduling engine proxy (POST) | staff 🔒settings | B E S | not checked |
| W186 | `PUT /api/schedule/engine/*` | Scheduling engine proxy (PUT) | staff 🔒settings | B E S | not checked |
| W187 | `GET /api/schedule/months` | Month lifecycle: built / published (locked) per month | staff | S | not checked |
| W188 | `POST /api/schedule/publish` | Publish a month: lock it (no rebuild; changes through exceptions) + class sessions + quotas | staff | Q S | not checked |
| W189 | `GET /api/schedule/resync` | Re-sync state of every published month (Updating classes… / failed + why) | staff | S | not checked |
| W190 | `POST /api/schedule/resync/retry` | Retry re-sync: mark published months again (audited) and wake the worker | staff | S | not checked |
| W191 | `POST /api/schedule/resync/run` | Work the re-sync queue for one month inside this request (the page drives it when no background worker runs) | staff | S | not checked |
| W192 | `GET /api/schedule/status` | Is the engine configured / awake | staff | S | not checked |
| W193 | `POST /api/schedule/unlock` | Unlock a published month (published sessions stay until the next publish) | staff | S | not checked |
| W194 | `POST /api/schedule/upload` | Excel upload to the engine | staff 🔒settings | S | not checked |

### `security.ts` — 12 · hard-coded spots: B:1

| # | Route | What | Who | Depends on | Status |
|---|---|---|---|---|---|
| W195 | `PUT /api/security/locks/:page` | Turn a page lock on / off | super_admin 🔒settings | S | not checked |
| W196 | `POST /api/security/locks/:page/pin` | Set / change a page PIN (current PIN or login password) | super_admin 🔒settings | S | not checked |
| W197 | `PUT /api/security/locks/:page/timer` | Group I, I1: lock a page this long after leaving it (15 s / 30 s / 1 min / Off); audited before → after | super_admin 🔒settings | S | not checked |
| W198 | `GET /api/security/mail` | E-mail sending: service, sender, whether a key is saved (last 4 characters only), where it comes from | super_admin 🔒settings | S | not checked |
| W199 | `PUT /api/security/mail` | Save e-mail sending: service, sender, API key (stored encrypted; empty key = keep the saved one); audited … | super_admin 🔒settings | S | not checked |
| W200 | `POST /api/security/mail/test` | Send a test e-mail with the saved settings; answers with the service’s own reason when it refuses | super_admin 🔒settings | S | not checked |
| W201 | `GET /api/security/overview` | Locks, PIN status, recent access, recovery set-up | super_admin 🔒settings | S | not checked |
| W202 | `POST /api/security/owner-pin/:kind/forgot` | Owner: e-mail a single-use, 30-minute link to reset the Force delete PIN or the deletion PIN (confirmed … | super_admin | S | not checked |
| W203 | `POST /api/security/owner-pin/:kind/reset` | Owner: set a new Force delete PIN or deletion PIN with the e-mailed link (owner signed in; PIN rules checked … | super_admin | S | not checked |
| W204 | `POST /api/security/recover` | Reset a page PIN with the e-mailed token (owner signed in) | super_admin | C S | not checked |
| W205 | `POST /api/security/recovery-email` | Set the recovery e-mail (owner only) and send a verification link | super_admin 🔒settings | H S | not checked |
| W206 | `POST /api/security/recovery-email/verify` | Confirm the recovery e-mail with the link token | super_admin | S | not checked |

### `sessions.ts` — 8 · hard-coded spots: –

| # | Route | What | Who | Depends on | Status |
|---|---|---|---|---|---|
| W207 | `GET /api/class-logs/:id/students` | The students linked to a class log (IDs) — owner of the class log or staff | user | B S | not checked |
| W208 | `PUT /api/class-logs/:id/students` | Class log ↔ students by ID (picker, requirement 3); the typed class name stays in the log as history | user | S | not checked |
| W209 | `GET /api/class-reports/markers` | Weekly Class Reports: tournament, C and "Absent" per class log (a coach: their own class logs only) | user | B T S | not checked |
| W210 | `GET /api/my/sessions` | Coach: my published sessions (with roster names) | user | S | not checked |
| W211 | `GET /api/my/sessions.ics` | Coach: my sessions as a calendar file | user | – | not checked |
| W212 | `GET /api/sessions` | Staff: sessions by date range (optionally one coach) | staff | S | not checked |
| W213 | `GET /api/students/:id/sessions` | Staff: one student's sessions | staff | S | not checked |
| W214 | `GET /api/students/:id/sessions.ics` | Staff: one student's schedule as a calendar file | staff | S | not checked |

### `settings.ts` — 10 · hard-coded spots: B:2

| # | Route | What | Who | Depends on | Status |
|---|---|---|---|---|---|
| W215 | `PUT /api/settings/academy` | Settings → Academy: the academy name (used in messages and exports; audited) | staff 🔒settings | S | not checked |
| W216 | `PUT /api/settings/accent` | Settings → Academy: the accent colour (one of the listed palettes; audited from → to) | staff 🔒settings | S | not checked |
| W217 | `POST /api/settings/delete-pin` | Settings → Deletion & archive: change the 4-digit deletion PIN (current PIN required; rate-limited; audited) | super_admin 🔒settings | S | not checked |
| W218 | `PUT /api/settings/deletion` | Settings → Deletion & archive: coach deletion switches and archive retention (audited) | super_admin 🔒settings | S | not checked |
| W219 | `PUT /api/settings/fees-module` | Settings → Academy: Fees module on / off (hidden when off; no fee data is deleted) | super_admin 🔒settings | S | not checked |
| W220 | `DELETE /api/settings/logo` | Settings → Academy: remove the academy logo (the board mark with the initials shows again; audited) | staff 🔒settings | S | not checked |
| W221 | `PUT /api/settings/logo` | Settings → Academy: the academy logo (PNG / JPEG / WebP up to 256 KB, type read from the file itself; … | staff 🔒settings | S | not checked |
| W222 | `GET /api/settings/tournament-targets` | Group I, I3a: outside-tournament targets per level (T3); 0 / empty = no target | staff 🔒settings | L T S | not checked |
| W223 | `PUT /api/settings/tournament-targets` | Group I, I3a: save the tournament targets per level (Super Admin only; audited before -> after) | super_admin 🔒settings | L T S | not checked |
| W224 | `PUT /api/settings/validation` | Settings → Validation: the two "Enable Required Details" switches (changes no records; audited) | staff 🔒settings | S | not checked |

### `studentLifecycle.ts` — 19 · hard-coded spots: B:4 H:1 T:1 Z:1

| # | Route | What | Who | Depends on | Status |
|---|---|---|---|---|---|
| W225 | `GET /api/student-tickets` | Action Center → Student changes (date tickets synced first; never duplicated) | staff | S Z | not checked |
| W226 | `POST /api/student-tickets/:id/decide` | Decide a ticket (applies its previewed change set first, if any); preference: apply now / next month / reject | staff | S | not checked |
| W227 | `POST /api/student-tickets/:id/plans` | The engine plans of a ticket (Same routine / Best fit / Finish soonest) | staff | S | not checked |
| W228 | `POST /api/student-tickets/:id/preview` | Preview a chosen plan of a ticket as one change set (nothing changes until it is applied) | staff | S Z | not checked |
| W229 | `POST /api/student-tickets/:id/undo` | Undo a ticket decision (its classes come back; the ticket is open again) | staff | S | not checked |
| W230 | `POST /api/students/:id/break` | Break: start, expected end, reason → On break, seat freed, schedule kept as the paused schedule | staff | B S Z | not checked |
| W231 | `POST /api/students/:id/break/:breakId/cancel` | Cancel a break that should not have been applied (kept in the history as cancelled; the seat comes back if … | staff | S Z | not checked |
| W232 | `POST /api/students/:id/break/:breakId/extend` | Break: a new expected end (audited) | staff | S Z | not checked |
| W233 | `POST /api/students/:id/break/:breakId/resume` | Resume (early or on time): Active at once + a Resume — reassign ticket (paused schedule first) | staff | S Z | not checked |
| W234 | `POST /api/students/:id/convert/apply` | Convert: the old seat is released at once, the new batch assigned, the chosen plan booked (change set); no … | staff | B S Z | not checked |
| W235 | `POST /api/students/:id/convert/preview` | Convert preview: classes released from the effective date, batches of the new type with a free seat, the … | staff | L B S Z | not checked |
| W236 | `GET /api/students/:id/fide-history` | FIDE history per format (rating and ID changes); tournament names hidden (Records lock) | staff | T S | not checked |
| W237 | `GET /api/students/:id/fide-history/records` | FIDE history with the tournament names (only after the Achievements / Records unlock) | staff 🔒records | T S | not checked |
| W238 | `POST /api/students/:id/leave` | Student left: date + reason → Left, out of every future class, batch and build; nothing is deleted | staff | S Z | not checked |
| W239 | `GET /api/students/:id/lifecycle` | One student: lifecycle, engine breaks + paused schedules, pending preference change, credit, open tickets | staff | S Z | not checked |
| W240 | `POST /api/students/:id/preference` | Change preference time: a pending request + one Action Center ticket (the live schedule is not touched) | staff | H S | not checked |
| W241 | `POST /api/students/:id/reactivate` | Reactivate a past student (same record, same ID) + a Resume — reassign ticket | staff | S Z | not checked |
| W242 | `GET /api/students/past` | Past Students: leaving date, reason, level at leaving, last class, Student ID | staff | L S | not checked |
| W243 | `GET /api/students/status` | Lifecycle of every student (Active / On break / Left); staff also get break dates and what is pending | user | S Z | not checked |

### `studentTrash.ts` — 3 · hard-coded spots: –

| # | Route | What | Who | Depends on | Status |
|---|---|---|---|---|---|
| W244 | `GET /api/student-trash` | Students → Deleted: students deleted with Delete (restorable), newest first | super_admin | S | not checked |
| W245 | `POST /api/student-trash` | Delete students so they can be restored: hidden everywhere, classes, seat and quotas kept; audited | super_admin | Q S Z | not checked |
| W246 | `POST /api/student-trash/restore` | Restore deleted students as they were (same status, seat, classes); a second Restore changes nothing | super_admin | S Z | not checked |

### `system.ts` — 5 · hard-coded spots: –

| # | Route | What | Who | Depends on | Status |
|---|---|---|---|---|---|
| W247 | `GET /api/branding` | The academy name, accent colour and logo address for the sign-in page (nothing else; not secret) | public | S | not checked |
| W248 | `GET /api/branding/logo` | The academy logo picture (PNG / JPEG / WebP, checked on upload) for every page and the sign-in page; 404 … | public | S | not checked |
| W249 | `GET /api/config-status` | Which server settings are present (booleans only) | public | S | not checked |
| W250 | `GET /api/health` | Health check | public | S | not checked |
| W251 | `GET /api/supabase/status` | Database connection status | public | S | not checked |

### `tournaments.ts` — 3 · hard-coded spots: B:2 L:1 T:2 Z:1

| # | Route | What | Who | Depends on | Status |
|---|---|---|---|---|---|
| W252 | `GET /api/tournaments` | Tournaments of a month: the engine's Sunday tournaments and the academy's own (with Undo) | staff | L H T S | not checked |
| W253 | `POST /api/tournaments/plan` | Who a tournament on a date converts and who could be added (engine, nothing saved) | staff | T S | not checked |
| W254 | `POST /api/tournaments/preview` | Preview a tournament (conversion + chosen additions), checked by the engine — nothing saved | staff | L B H C T S | not checked |

### `vacantBatches.ts` — 2 · hard-coded spots: B:1

| # | Route | What | Who | Depends on | Status |
|---|---|---|---|---|---|
| W255 | `GET /api/vacant-batches` | Vacant batches (shared types with an open seat), the students who still need classes and fit, and the … | staff | B C S Z | not checked |
| W256 | `POST /api/vacant-batches/assign` | Put one student into a vacant batch — suggested (still needs classes) or manual override (reason) — one … | staff | L B H C Q S Z | not checked |

### `waitingLists.ts` — 7 · hard-coded spots: H:1

| # | Route | What | Who | Depends on | Status |
|---|---|---|---|---|---|
| W257 | `GET /api/waiting-lists` | Waiting lists: who waits for which weekday and time, in request order (open entries; ?all=1 adds the last 90 … | staff | H S Z | not checked |
| W258 | `POST /api/waiting-lists` | Put a student on the waiting list for a weekday and start time (audited) | staff | H S | not checked |
| W259 | `POST /api/waiting-lists/:id/status` | Waiting-list entry: cancel, the parent said no (declined) or withdraw the offer (back to waiting); its … | staff | S | not checked |
| W260 | `GET /api/waiting-lists/board` | The month's auto-offers (first in line, a seat is free) and golden-hour swaps within the churn budget … | staff | E S | not checked |
| W261 | `POST /api/waiting-lists/prepare` | Send an offer / prepare a swap: the engine checks every change (a change set preview); the entry becomes … | staff | E S | not checked |
| W262 | `GET /api/waiting-lists/reoptimise` | Better places for students already placed (merge a one-student class, the 1st-choice time), within the churn … | staff | H E S | not checked |
| W263 | `POST /api/waiting-lists/reoptimise/prepare` | Prepare a better place: the engine checks every change (a change set preview of kind reoptimise; apply / … | staff | S | not checked |

### Server code behind the routes

| # | File | Depends on | Hard-coded spots | Status |
|---|---|---|---|---|
| SV1 | `netlify/functions/api.mts` | L H S | – | not checked |
| SV2 | `netlify/functions/resync-background.mts` | S | – | not checked |
| SV3 | `server/core/actor.ts` | H S | – | not checked |
| SV4 | `server/core/audit.ts` | S | – | not checked |
| SV5 | `server/core/autoRepair.ts` | S | – | not checked |
| SV6 | `server/core/branding.ts` | S | – | not checked |
| SV7 | `server/core/changeSets.ts` | L B H C T E S Z | – | not checked |
| SV8 | `server/core/compress.ts` | L S | – | not checked |
| SV9 | `server/core/config.ts` | S | – | not checked |
| SV10 | `server/core/contactSync.ts` | S | – | not checked |
| SV11 | `server/core/dates.ts` | Z | Z:1 | not checked |
| SV12 | `server/core/egress.ts` | S | – | not checked |
| SV13 | `server/core/forget.ts` | B S | – | not checked |
| SV14 | `server/core/http.ts` | – | – | not checked |
| SV15 | `server/core/locks.ts` | S | – | not checked |
| SV16 | `server/core/passwordCheck.ts` | S | – | not checked |
| SV17 | `server/core/photos.ts` | S | – | not checked |
| SV18 | `server/core/publish.ts` | L Q S Z | – | not checked |
| SV19 | `server/core/resync.ts` | S Z | – | not checked |
| SV20 | `server/core/router.ts` | L S | – | not checked |
| SV21 | `server/core/scheduler.ts` | S | – | not checked |
| SV22 | `server/core/supabase.ts` | S | – | not checked |
| SV23 | `server/lib/autoRepair.ts` | – | – | not checked |
| SV24 | `server/lib/compensation.ts` | B H T E Z | B:2 H:2 T:5 Z:1 | not checked |
| SV25 | `server/lib/ics.ts` | – | – | not checked |
| SV26 | `server/lib/logoImage.ts` | S | – | not checked |
| SV27 | `server/lib/photoCleanup.ts` | S | – | not checked |
| SV28 | `server/lib/secretBox.ts` | S | – | not checked |
| SV29 | `server/lib/sessions.ts` | L B H T | B:1 H:1 | not checked |
| SV30 | `server/lib/staticFiles.ts` | S | – | not checked |
| SV31 | `server/apiCore.ts` | S | – | not checked |
| SV32 | `server/mailer.ts` | S | – | not checked |
| SV33 | `server/security.ts` | H | – | not checked |

## 3. Scheduler endpoints

153 endpoints in 11 files. They are called only by the web server.

### `action_center.py` — 10 · hard-coded spots: B:2 H:1 T:1

| # | Endpoint | What | Depends on | Status |
|---|---|---|---|---|
| E1 | `GET /api/action-center` | Everything that needs the admin this month in one list (Fix now, Your decision, FYI), with counts, a 0-100 | S Z | not checked |
| E2 | `POST /api/action-center/accept` | accept api | – | not checked |
| E3 | `POST /api/action-center/accept-bulk` | Uses each plan in turn; a plan that no longer fits is skipped and reported. One Undo covers them all. | – | not checked |
| E4 | `POST /api/action-center/preview` | Exactly what a plan would change, checked by the same rules as Accept; nothing is saved. | S | not checked |
| E5 | `POST /api/action-center/undo` | undo api | – | not checked |
| E6 | `POST /api/action-center/resolve` | resolve api | – | not checked |
| E7 | `POST /api/action-center/snooze` | Hides the item for this month ("Remind me next month"). | – | not checked |
| E8 | `POST /api/action-center/batch-idea/accept` | Opens the new batch: one class on each remaining <day> of the month at <time> with <coach>, holding every … | L B H Q S Z | not checked |
| E9 | `GET /api/action-center/student/{student_id}/week` | The student's week: free start times, booked classes, the recommended plan's classes and free seats. | L B H T Q E S | not checked |
| E10 | `GET /api/action-center/coach/{coach}/week` | The coach's week: classes taught and free start times (inside their window and day cap, no overlap). | L H C T S | not checked |

### `engine_v2/api.py` — 31 · hard-coded spots: –

| # | Endpoint | What | Depends on | Status |
|---|---|---|---|---|
| E11 | `GET /api/v2/rules` | rules api | S | not checked |
| E12 | `POST /api/v2/rules/check` | rules check api | B H T Q S Z | not checked |
| E13 | `POST /api/v2/prefs/infer` | infer api | S | not checked |
| E14 | `GET /api/v2/policy/defaults` | policy defaults api | E S | not checked |
| E15 | `POST /api/v2/policy/validate` | The policy as the engine will read it (defaults filled in); 422 with the reason when a value is wrong. | C E S | not checked |
| E16 | `GET /api/v2/shadow/{month}` | shadow api | S Z | not checked |
| E17 | `GET /api/v2/shadow/{month}/runs/{run_id}` | shadow run api | S | not checked |
| E18 | `POST /api/v2/waiting/board` | waiting board api | S | not checked |
| E19 | `POST /api/v2/events/repair` | events repair api | S | not checked |
| E20 | `POST /api/v2/reschedule/options` | reschedule options api | C S | not checked |
| E21 | `POST /api/v2/reschedule/check` | reschedule check api | C S | not checked |
| E22 | `POST /api/v2/reschedule/join` | MASTER_ENGINEERING_PROMPT A1: the existing classes on to_date the students can join (each with its ops). | C S | not checked |
| E23 | `GET /api/v2/action-center` | action center board api | S | not checked |
| E24 | `POST /api/v2/action-center/fix` | action center fix api | S | not checked |
| E25 | `POST /api/v2/action-center/fix-all` | action center fix all api | S | not checked |
| E26 | `POST /api/v2/reschedule/clash` | reschedule clash api | C S | not checked |
| E27 | `GET /api/v2/capacity` | capacity api | B S | not checked |
| E28 | `POST /api/v2/planning/whatif` | whatif api | B S | not checked |
| E29 | `POST /api/v2/planning/hiring` | hiring api | S | not checked |
| E30 | `POST /api/v2/planning/horizon` | horizon api | E S | not checked |
| E31 | `POST /api/v2/planning/sandbox` | sandbox api | S | not checked |
| E32 | `POST /api/v2/explain/smallest` | smallest api | S | not checked |
| E33 | `GET /api/v2/learning` | learning api | S | not checked |
| E34 | `POST /api/v2/planning/forecast` | forecast api | E S | not checked |
| E35 | `GET /api/v2/switchover` | switchover api | S | not checked |
| E36 | `POST /api/v2/reoptimise/board` | reoptimise board api | S | not checked |
| E37 | `POST /api/v2/vacant-batches/board` | vacant board api | B C S | not checked |
| E38 | `POST /api/v2/vacant-batches/plan` | vacant plan api | L B C S Z | not checked |
| E39 | `POST /api/v2/handover/pool` | handover pool api | C S | not checked |
| E40 | `POST /api/v2/handover/evaluate` | handover evaluate api | C S | not checked |
| E41 | `POST /api/v2/handover/suggest` | handover suggest api | C S | not checked |

### `main.py` — 2 · hard-coded spots: B:10 L:5 H:1 T:2

| # | Endpoint | What | Depends on | Status |
|---|---|---|---|---|
| E42 | `GET /` | serve spa root | Z | not checked |
| E43 | `GET /{full_path:path}` | serve spa fallback | Z | not checked |

### `routers/attention.py` — 4 · hard-coded spots: –

| # | Endpoint | What | Depends on | Status |
|---|---|---|---|---|
| E44 | `GET /api/schedule/{schedule_id}/output3` | get output3 attention report | Q | not checked |
| E45 | `GET /api/attention-report/{month}` | Returns Attention Required records and metrics for the specified month. | – | not checked |
| E46 | `GET /api/attention/issues` | get attention issues api | C | not checked |
| E47 | `POST /api/attention/issues/{issue_id}/resolve` | resolve attention issue api | C | not checked |

### `routers/clevermate.py` — 11 · hard-coded spots: B:5 H:1 T:2

| # | Endpoint | What | Depends on | Status |
|---|---|---|---|---|
| E48 | `POST /api/plans/compensation` | compensation plan api | T | not checked |
| E49 | `POST /api/plans/holiday` | holiday plan api | – | not checked |
| E50 | `POST /api/plans/tournament` | tournament plan api | L B H T | not checked |
| E51 | `POST /api/plans/compensation-request` | Group J (features/09 Feature 1): the dry run of a compensation request — every class the student could take … | H T S | not checked |
| E52 | `POST /api/plans/compensation-request/context` | Group J: level, batch type, the month's count and classes, the coach and the student's own times (form … | L S Z | not checked |
| E53 | `POST /api/plans/compensation-request/classes` | Group J: the classes in the schedule now that carry this request's C marker (moved / removed elsewhere shows … | S | not checked |
| E54 | `POST /api/plans/student-replan` | Clevermate (features/06 C1 / C2 / C3): the three plan tabs (Same routine · Best fit · Finish soonest) for … | L B H T Q S Z | not checked |
| E55 | `POST /api/exceptions/apply-many` | Every change is checked against the schedule as the earlier ones leave it; nothing is saved on a problem. | – | not checked |
| E56 | `GET /api/deleted-classes` | deleted classes api | S Z | not checked |
| E57 | `POST /api/deleted-classes/{exception_id}/restore` | restore deleted class api | S | not checked |
| E58 | `POST /api/exceptions/revert-many` | revert many api | – | not checked |

### `routers/engine.py` — 7 · hard-coded spots: –

| # | Endpoint | What | Depends on | Status |
|---|---|---|---|---|
| E59 | `GET /api/engine/suggestions` | get engine suggestions api | E | not checked |
| E60 | `POST /api/engine/suggestions/accept` | accept engine suggestion api | E | not checked |
| E61 | `GET /api/engine/smart-batches` | get smart batches api | B | not checked |
| E62 | `GET /api/engine/consolidation-advisor` | get consolidation advisor api | – | not checked |
| E63 | `POST /api/engine/tasks/enqueue` | enqueue engine task api | – | not checked |
| E64 | `GET /api/engine/tasks/status` | get engine tasks status api | – | not checked |
| E65 | `GET /api/engine/tasks/{task_id}` | get engine task detail api | – | not checked |

### `routers/master.py` — 40 · hard-coded spots: B:7 L:2

| # | Endpoint | What | Depends on | Status |
|---|---|---|---|---|
| E66 | `POST /api/upload` | upload excel data | L B S Z | not checked |
| E67 | `GET /api/data/summary` | get data summary | S | not checked |
| E68 | `GET /api/master/data` | get master data | L B S | not checked |
| E69 | `GET /api/master/batches` | get master batches | B S | not checked |
| E70 | `GET /api/master/stats` | get master statistics | S | not checked |
| E71 | `GET /api/master/students` | get master students | – | not checked |
| E72 | `GET /api/master/coaches` | get master coaches | L | not checked |
| E73 | `POST /api/master/batches` | save master batch | L B C S | not checked |
| E74 | `DELETE /api/master/batches/{batch_id:path}` | delete master batch | L B H S Z | not checked |
| E75 | `POST /api/master/students` | save master student | L B C T S Z | not checked |
| E76 | `DELETE /api/master/students/{student_id}` | delete master student | L B H Q S Z | not checked |
| E77 | `POST /api/master/students/{student_id}/break` | apply student break | C S Z | not checked |
| E78 | `POST /api/master/students/{student_id}/break/{break_id}/resume` | The admin confirms the student is back (early, on time or late); scheduling includes them from return_date. | Z | not checked |
| E79 | `POST /api/master/students/{student_id}/break/{break_id}/cancel` | Removes a break that should not have been applied (it stays in the history as cancelled). | – | not checked |
| E80 | `POST /api/master/students/{student_id}/break/{break_id}/extend` | Clevermate (features/06 C3): a new expected end for a break that is still running (never resumes the student). | C S Z | not checked |
| E81 | `POST /api/master/batches/{batch_id}/members` | Clevermate (features/06 C1 / C3): releases or takes one seat in a master batch without re-sending the whole … | L B S Z | not checked |
| E82 | `POST /api/master/students/{student_id}/leave` | Mark as Left: the student keeps their record and every class before left_date; from left_date they are out of | B S Z | not checked |
| E83 | `POST /api/master/students/{student_id}/reactivate` | Brings a left student back as the same record (same id); their batch and classes are set up again by the … | S Z | not checked |
| E84 | `POST /api/master/students/{student_id}/review` | Keeps the student in Attention Required with this note until the review is marked done. | Z | not checked |
| E85 | `POST /api/master/students/{student_id}/review/resolve` | Review done: the student leaves Attention Required (unless they are still short of classes). | Z | not checked |
| E86 | `GET /api/master/students-left` | list left students | S Z | not checked |
| E87 | `POST /api/master/student/convert-batch` | convert student batch api | B S | not checked |
| E88 | `POST /api/master/student/change-level` | change student level api | L | not checked |
| E89 | `POST /api/master/coaches` | save master coach | L T S Z | not checked |
| E90 | `GET /api/master/coaches/priority-matrix` | Returns the centralized Trainer Qualification & Priority Matrix for all 8 academy levels. | L | not checked |
| E91 | `POST /api/master/coaches/priority/move` | Moves coach up or down by 1 position within a level's priority sequence. | L C Z | not checked |
| E92 | `POST /api/master/coaches/priority` | update coach priority api | L Z | not checked |
| E93 | `DELETE /api/master/coaches/priority` | delete coach priority api | L Z | not checked |
| E94 | `POST /api/master/coaches/priority/add` | add coach priority api | L Z | not checked |
| E95 | `DELETE /api/master/coaches/{coach_name}` | Deletes, archives, or removes a coach with safe historical schedule preservation (Sections 3, 5, 6). | H S Z | not checked |
| E96 | `GET /api/coach-availability` | Returns date-specific coach availability, preferred hours, existing engagements, | L H Q S | not checked |
| E97 | `GET /api/deleted-records` | Returns all deleted and archived records with their audit trails and scopes. | S | not checked |
| E98 | `POST /api/deleted-records` | Saves or logs a deleted/archived record. | S | not checked |
| E99 | `POST /api/deleted-records/{record_id}/scope` | Updates the deletion scope of an existing record (e.g. archive -> permanent). | S | not checked |
| E100 | `POST /api/deleted-records/{record_id}/restore` | Restores an archived or removed coach, batch, or class back into active academy operations. | L S | not checked |
| E101 | `DELETE /api/deleted-records/{record_id}/permanent` | Permanently deletes record from database audit logs after explicit confirmation. | S | not checked |
| E102 | `GET /api/download-template` | download excel template | S | not checked |
| E103 | `POST /api/master/forget` | Clevermate force delete (owner 2026-12-04): forget permanently deleted students (codes) and coaches (engine … | B S Z | not checked |
| E104 | `POST /api/master/clear-all` | Wipes all master students, coaches, batches, and generated schedules completely, | B S | not checked |
| E105 | `DELETE /api/master/all` | Wipes all master students, coaches, batches, and generated schedules completely, | B S | not checked |

### `routers/messages.py` — 4 · hard-coded spots: –

| # | Endpoint | What | Depends on | Status |
|---|---|---|---|---|
| E106 | `GET /api/schedule/{schedule_id}/output1` | get output1 coach schedule | Q | not checked |
| E107 | `GET /api/schedule/{schedule_id}/coach/{coach_name}/export-excel` | Exports a dedicated Excel spreadsheet (.xlsx) for a specific coach's schedule and student roster | – | not checked |
| E108 | `GET /api/schedule/{schedule_id}/coach/{coach_name}/whatsapp` | Generates tailored WhatsApp schedule broadcast text for a specific coach, from the month's effective schedule. | – | not checked |
| E109 | `GET /api/schedule/{schedule_id}/coach/{coach_name}/export-ics` | Exports a standard iCalendar (.ics) file for a coach to automatically add classes to Google/Apple/Outlook … | – | not checked |

### `routers/month_plans.py` — 9 · hard-coded spots: –

| # | Endpoint | What | Depends on | Status |
|---|---|---|---|---|
| E110 | `GET /api/baseline/status` | get baseline status api | S Z | not checked |
| E111 | `GET /api/baseline/template` | download baseline template api | S Z | not checked |
| E112 | `POST /api/baseline/upload` | upload baseline excel api | S Z | not checked |
| E113 | `POST /api/baseline/activate` | activate baseline api | S | not checked |
| E114 | `POST /api/baseline/discard` | discard baseline api | S | not checked |
| E115 | `GET /api/baseline/export-active` | export active baseline api | L B H S Z | not checked |
| E116 | `GET /api/baseline/actual-completed` | Rule 2: Uploaded Schedule — Actual Completed Schedule Display | H S Z | not checked |
| E117 | `POST /api/baseline/generate-next-month` | generate next month api | S | not checked |
| E118 | `POST /api/baseline/promote-effective` | promote effective api | S Z | not checked |

### `routers/schedule.py` — 24 · hard-coded spots: B:8 H:4 T:1

| # | Endpoint | What | Depends on | Status |
|---|---|---|---|---|
| E119 | `POST /api/schedule/run` | trigger scheduling run | L B C E S | not checked |
| E120 | `POST /api/schedule/generate` | trigger scheduling run | L B C E S | not checked |
| E121 | `GET /api/schedule/latest/active` | Retrieves the authoritative Effective Schedule for the specified month (Part A1 & A2). | B C T Q S Z | not checked |
| E122 | `GET /api/schedule/exceptions` | list exceptions api | Z | not checked |
| E123 | `GET /api/schedule/{schedule_id}` | get schedule by id | – | not checked |
| E124 | `GET /api/schedule/{schedule_id}/output2` | get output2 admin schedule | – | not checked |
| E125 | `GET /api/schedule/{schedule_id}/export-monthly-excel` | Exports a full monthly Excel schedule following the exact structure of the reference workbook. | C | not checked |
| E126 | `GET /api/schedule/{schedule_id}/validate` | Authoritative server-side schedule integrity validation of the month's effective schedule. | C T Q S | not checked |
| E127 | `GET /api/schedule/{schedule_id}/output5` | get output5 student schedules | – | not checked |
| E128 | `GET /api/schedule/{schedule_id}/student/{student_id}/export-ics` | Exports a standard iCalendar (.ics) file for a student. | Q | not checked |
| E129 | `POST /api/schedule/month-status` | Clevermate month lifecycle: "Finalized" locks the month (publishing) — re-runs are refused and later changes … | S | not checked |
| E130 | `POST /api/schedule/{schedule_id}/status` | update schedule status | – | not checked |
| E131 | `POST /api/schedule/{schedule_id}/validate-override` | Validates manual administrative edit against the complete schedule state. | L B H C S | not checked |
| E132 | `POST /api/schedule/{schedule_id}/manual-edit` | Applies and persists manual administrative edit (Section 37) to the schedule. | L B H C S | not checked |
| E133 | `POST /api/schedule/{schedule_id}/assign-student` | Assigns a student into a class in Output 2. | H C S | not checked |
| E134 | `POST /api/schedule/{schedule_id}/create-class-for-student` | Creates a brand new class assignment for an unscheduled student. | L B H S | not checked |
| E135 | `POST /api/schedule/{schedule_id}/classes` | Creates a new custom class on a specific day/slot for detailed daily schedule planning. | L B H S | not checked |
| E136 | `DELETE /api/schedule/{schedule_id}/class/{class_id}` | Deletes a scheduled class from the schedule. | H S | not checked |
| E137 | `GET /api/effective-schedule` | Returns the single-source-of-truth computed Effective Schedule (Part A1 & A2). | – | not checked |
| E138 | `GET /api/effective-schedule/{month}` | Returns the single-source-of-truth computed Effective Schedule for specified month (encoded once per version). | S | not checked |
| E139 | `POST /api/schedule/exception/validate` | Validates a proposed schedule change against all Part B & Part C rules before applying. | L B H C T S | not checked |
| E140 | `POST /api/schedule/exception/apply` | Applies an administrator-approved single-occurrence ExceptionRecord (ⓒ). | L H C S | not checked |
| E141 | `POST /api/schedule/exception/{exception_id}/revert` | Reverts a single-occurrence ExceptionRecord (ⓒ) and restores baseline occurrence. | S | not checked |
| E142 | `POST /api/schedule/reassign-batch-coach` | Rule 4: Reassigns all classes of a batch from a deleted or unavailable coach | L B H Q S | not checked |

### `routers/settings.py` — 11 · hard-coded spots: –

| # | Endpoint | What | Depends on | Status |
|---|---|---|---|---|
| E143 | `POST /api/activity/refused` | The rule window stopped a change before saving it (a never-overridable rule): one Recent Changes line. | H | not checked |
| E144 | `GET /api/activity` | Recent Changes feed, newest first (Attention > General). | – | not checked |
| E145 | `GET /api/health` | health check | – | not checked |
| E146 | `GET /health` | health check | – | not checked |
| E147 | `GET /api/system/egress` | Group H, H1b: database bytes since this engine started. `bytes_read` is what Supabase bills as egress for the | S | not checked |
| E148 | `GET /api/config` | get system config | – | not checked |
| E149 | `POST /api/config` | update system config | Z | not checked |
| E150 | `GET /api/engine/settings` | get engine settings api | – | not checked |
| E151 | `POST /api/engine/settings` | update engine settings api | – | not checked |
| E152 | `GET /api/events/stream` | Server-Sent Events endpoint broadcasting ScheduleChanged events in real time. | – | not checked |
| E153 | `GET /api/audit-logs` | get audit logs api | – | not checked |

## 4. Engine modules

Every Python file the engine runs. These are changed first (Parts 3.1–3.7); the endpoints above follow from them.

| # | File | Depends on | Hard-coded spots | Status |
|---|---|---|---|---|
| M1 | `action_center.py` | L B H C T Q E S Z | B:2 H:1 T:1 | not checked |
| M2 | `clevermate_config.py` | L B H T Q E S | B:7 H:10 T:21 | not checked |
| M3 | `config.py` | L B H C T Q S Z | B:25 L:16 H:61 T:44 | not checked |
| M4 | `constants/batch_naming.py` | L B H S | B:15 L:5 | not checked |
| M5 | `constants/levels.py` | L S | L:5 | not checked |
| M6 | `engine/accountability.py` | L B H T Q S | H:1 T:1 | not checked |
| M7 | `engine/baseline_service.py` | L B H C T Q E S Z | B:8 T:5 | not checked |
| M8 | `engine/batch_builder.py` | L B H C T Q S | B:9 L:1 | not checked |
| M9 | `engine/clock.py` | H S Z | Z:1 | not checked |
| M10 | `engine/closures.py` | S | – | not checked |
| M11 | `engine/coach_availability_service.py` | L B H C T Q S Z | H:11 T:3 | not checked |
| M12 | `engine/coach_ranking.py` | L H C T E S Z | H:3 T:4 | not checked |
| M13 | `engine/coach_selector.py` | L B H C T S | H:4 T:19 | not checked |
| M14 | `engine/compensation.py` | L B H C T Q E S Z | B:7 T:2 | not checked |
| M15 | `engine/compensation_request.py` | L B H C T Q E S Z | B:1 H:3 T:12 | not checked |
| M16 | `engine/deleted_classes.py` | L B H C T Q S Z | – | not checked |
| M17 | `engine/dynamic_scheduler.py` | L B H C T Q E S | B:1 L:1 H:4 T:14 | not checked |
| M18 | `engine/effective_schedule_service.py` | L B H C T Q E S Z | B:10 H:3 T:8 | not checked |
| M19 | `engine/engine_queue.py` | S | – | not checked |
| M20 | `engine/master_data_service.py` | L B H C T Q S Z | B:6 L:4 H:1 T:1 | not checked |
| M21 | `engine/objective.py` | L B H E S | B:2 H:1 | not checked |
| M22 | `engine/option_builder.py` | L B H C T E S Z | B:5 H:2 T:4 | not checked |
| M23 | `engine/plan_cache.py` | L B H C E S Z | – | not checked |
| M24 | `engine/reason_text.py` | L B H C T Q S | B:2 H:4 T:2 | not checked |
| M25 | `engine/reference_scheduler.py` | L B H C T Q E S Z | B:3 H:1 | not checked |
| M26 | `engine/rule_engine.py` | L B H C T Q S Z | B:6 L:6 H:13 T:16 | not checked |
| M27 | `engine/scheduler.py` | L B H C T Q E S Z | B:2 L:2 H:6 T:19 | not checked |
| M28 | `engine/student_status.py` | H C T Q S Z | H:4 T:2 | not checked |
| M29 | `engine/suggestion_engine.py` | L B H C T Q E S Z | B:11 L:1 H:8 T:12 | not checked |
| M30 | `engine/time_utils.py` | H C T S | H:16 T:5 | not checked |
| M31 | `engine/tournaments.py` | L B H C T Q E S Z | B:1 H:5 T:29 | not checked |
| M32 | `engine/validator.py` | L B H C T Q S | B:1 L:1 H:1 T:2 | not checked |
| M33 | `engine_v2/action_center.py` | L B H C T Q E S Z | B:3 | not checked |
| M34 | `engine_v2/api.py` | L B H C T Q E S Z | – | not checked |
| M35 | `engine_v2/capacity.py` | L B H C T E S Z | H:3 T:2 | not checked |
| M36 | `engine_v2/events.py` | L B H C T Q E S Z | – | not checked |
| M37 | `engine_v2/explain/explain.py` | L H C T Q S | H:2 T:4 | not checked |
| M38 | `engine_v2/forecast.py` | L B H T Q E S Z | H:2 T:1 | not checked |
| M39 | `engine_v2/golden.py` | H E S Z | B:1 | not checked |
| M40 | `engine_v2/handover.py` | L B H C T S Z | – | not checked |
| M41 | `engine_v2/horizon.py` | H T Q E S | – | not checked |
| M42 | `engine_v2/learning.py` | L B H C T E S Z | – | not checked |
| M43 | `engine_v2/prefs/infer.py` | H T S | – | not checked |
| M44 | `engine_v2/prefs/models.py` | H T E S Z | H:3 T:1 | not checked |
| M45 | `engine_v2/proposal.py` | L B H C T Q S Z | H:1 T:1 | not checked |
| M46 | `engine_v2/reoptimise.py` | L B H C T Q E S Z | B:1 H:1 | not checked |
| M47 | `engine_v2/reschedule.py` | L B H C T Q S Z | T:2 | not checked |
| M48 | `engine_v2/rules/__init__.py` | L B H T Q E S Z | – | not checked |
| M49 | `engine_v2/rules/base.py` | L B H T Q E S Z | – | not checked |
| M50 | `engine_v2/rules/families.py` | L B H C T Q E S Z | H:4 T:14 | not checked |
| M51 | `engine_v2/sandbox.py` | L B H E S Z | – | not checked |
| M52 | `engine_v2/shadow.py` | L B H T Q E S Z | B:1 | not checked |
| M53 | `engine_v2/smallest.py` | L B H T Q E S Z | H:2 T:1 | not checked |
| M54 | `engine_v2/solver/cpsat.py` | L B H C T Q E S | B:3 H:2 T:1 | not checked |
| M55 | `engine_v2/solver/model.py` | L B H C T Q E S Z | B:1 H:2 T:4 | not checked |
| M56 | `engine_v2/solver/place.py` | L B H C T Q E S Z | B:2 T:8 | not checked |
| M57 | `engine_v2/switchover.py` | L B H C T Q E S Z | T:1 | not checked |
| M58 | `engine_v2/vacancies.py` | L B H C T Q E S Z | B:1 H:1 T:1 | not checked |
| M59 | `engine_v2/waiting.py` | L B H C T Q E S Z | – | not checked |
| M60 | `ingestion/excel_parser.py` | L B H C T Q S | B:8 H:5 T:6 | not checked |
| M61 | `keep_awake.py` | S | – | not checked |
| M62 | `lazy.py` | S | – | not checked |
| M63 | `main.py` | L B H C T Q E S Z | B:10 L:5 H:1 T:2 | not checked |
| M64 | `models/batch.py` | L B H S | B:4 L:1 H:2 | not checked |
| M65 | `models/coach.py` | L B H T S | H:4 T:5 | not checked |
| M66 | `models/schedule.py` | L B H T Q S | – | not checked |
| M67 | `models/student.py` | L B H T Q S Z | B:5 L:1 H:6 T:3 | not checked |
| M68 | `outputs/admin_schedule.py` | L B H T S | H:2 T:1 | not checked |
| M69 | `outputs/attention_issues.py` | L B H C T Q E S Z | B:1 H:4 T:5 | not checked |
| M70 | `outputs/attention_report.py` | L B H Q S | B:3 | not checked |
| M71 | `outputs/coach_excel.py` | L B H S | – | not checked |
| M72 | `outputs/coach_ics.py` | L B H S Z | B:1 H:2 Z:1 | not checked |
| M73 | `outputs/coach_schedule.py` | H S | – | not checked |
| M74 | `outputs/monthly_matrix_excel.py` | L H C Q E S | B:1 | not checked |
| M75 | `outputs/student_schedule.py` | L B H S Z | B:4 L:4 H:2 Z:1 | not checked |
| M76 | `routers/attention.py` | C Q S | – | not checked |
| M77 | `routers/clevermate.py` | L B H C T Q S Z | B:5 H:1 T:2 | not checked |
| M78 | `routers/engine.py` | B E S | – | not checked |
| M79 | `routers/master.py` | L B H C T Q S Z | B:7 L:2 | not checked |
| M80 | `routers/messages.py` | Q S | – | not checked |
| M81 | `routers/month_plans.py` | L B H S Z | – | not checked |
| M82 | `routers/schedule.py` | L B H C T Q E S Z | B:8 H:4 T:1 | not checked |
| M83 | `routers/settings.py` | H S Z | – | not checked |
| M84 | `security.py` | L H S Z | – | not checked |
| M85 | `storage/database.py` | L B H C Q E S Z | B:6 L:1 | not checked |
| M86 | `storage/forget.py` | B T S Z | – | not checked |
| M87 | `storage/pg_compat.py` | B H C S | – | not checked |
| M88 | `storage/prune.py` | S | – | not checked |
| M89 | `storage/row_cache.py` | B S | – | not checked |
| M90 | `utils/time_utils.py` | H S | H:1 | not checked |

## 5. Database

From a database with all 94 migrations applied.

### Rules that fix the academy's shape (must read the configuration)

| # | Table | Rule | Today allows | Status |
|---|---|---|---|---|
| DC1 | `academy_batch_types` | `academy_batch_types_code_check` | `((code = ANY (ARRAY['I', 'S', 'G'])))` | not checked |
| DC2 | `academy_batch_types` | `academy_batch_types_engine_code_check` | `((engine_code = ANY (ARRAY['I', 'L', 'G'])))` | not checked |
| DC3 | `academy_settings` | `academy_settings_id_check` | `((id = 1))` | not checked |
| DC4 | `batch_topics` | `batch_topics_level_number_check` | `(((level_number >= 1) AND (level_number <= 10)))` | not checked |
| DC5 | `class_handovers` | `class_handovers_level_number_check` | `(((level_number IS NULL) OR ((level_number >= 1) AND (level_number <= 10))))` | not checked |
| DC6 | `class_sessions` | `class_sessions_batch_type_v2` | `(((batch_type IS NULL) OR (batch_type = ANY (ARRAY['I', 'S', 'G', 'L']))))` | not checked |
| DC7 | `class_sessions` | `class_sessions_level_check` | `(((level IS NULL) OR ((level >= 1) AND (level <= 10))))` | not checked |
| DC8 | `coach_attendance_records` | `coach_attendance_records_class_type_code_check` | `(((class_type_code IS NULL) OR (class_type_code = ANY (ARRAY['I', 'S', 'G']))))` | not checked |
| DC9 | `coach_attendance_records` | `coach_attendance_records_level_number_check` | `(((level_number IS NULL) OR ((level_number >= 1) AND (level_number <= 10))))` | not checked |
| DC10 | `compensation_requests` | `compensation_requests_batch_type_check` | `(((batch_type IS NULL) OR (batch_type = ANY (ARRAY['I', 'S', 'G']))))` | not checked |
| DC11 | `compensation_requests` | `compensation_requests_level_check` | `(((level IS NULL) OR ((level >= 1) AND (level <= 10))))` | not checked |
| DC12 | `curriculum_levels` | `curriculum_levels_level_number_check` | `(((level_number >= 1) AND (level_number <= 10)))` | not checked |
| DC13 | `engine_waiting_list` | `engine_waiting_list_weekday_check` | `(((weekday >= 0) AND (weekday <= 5)))` | not checked |
| DC14 | `level_names` | `level_names_level_check` | `(((level IS NULL) OR ((level >= 1) AND (level <= 10))))` | not checked |
| DC15 | `student_id_counters` | `student_id_counters_batch_type_check` | `((batch_type = ANY (ARRAY['I', 'S', 'G'])))` | not checked |
| DC16 | `student_id_counters` | `student_id_counters_level_check` | `(((level >= 1) AND (level <= 99)))` | not checked |
| DC17 | `student_level_history` | `student_level_history_level_check` | `(((level >= 1) AND (level <= 10)))` | not checked |
| DC18 | `student_topic_marks` | `student_topic_marks_level_number_check` | `(((level_number >= 1) AND (level_number <= 10)))` | not checked |
| DC19 | `students` | `students_batch_type_v2` | `(((batch_type IS NULL) OR (batch_type = ANY (ARRAY['I', 'S', 'G']))))` | not checked |
| DC20 | `students` | `students_level_check` | `(((level >= 1) AND (level <= 10)))` | not checked |

### Functions that name a batch type, 10 levels, a weekday or the time zone

| # | Function | Why it is listed | Status |
|---|---|---|---|
| DF1 | `public.absence_case_list` | time zone | not checked |
| DF2 | `public.academy_config_errors` | batch type letters, levels 1–10, Sunday / tournaments | not checked |
| DF3 | `public.academy_config_impact` | batch type letters, weekday, time zone, Sunday / tournaments | not checked |
| DF4 | `public.academy_config_json` | Sunday / tournaments, single academy row | not checked |
| DF5 | `public.academy_config_preview` | single academy row | not checked |
| DF6 | `public.academy_config_save` | Sunday / tournaments, single academy row | not checked |
| DF7 | `public.app_owner_id` | single academy row | not checked |
| DF8 | `public.att_today` | time zone | not checked |
| DF9 | `public.attendance_review` | time zone | not checked |
| DF10 | `public.availability_errors` | single academy row | not checked |
| DF11 | `public.coach_attendance_sync` | batch type letters | not checked |
| DF12 | `public.coach_depart` | time zone | not checked |
| DF13 | `public.coach_priority_op` | time zone | not checked |
| DF14 | `public.coach_scheduling_save` | time zone | not checked |
| DF15 | `public.compensation_request_create` | time zone, Sunday / tournaments | not checked |
| DF16 | `public.compensation_request_update` | Sunday / tournaments | not checked |
| DF17 | `public.compensation_timings_ok` | Sunday / tournaments | not checked |
| DF18 | `public.contact_errors` | time zone | not checked |
| DF19 | `public.demo_seed` | batch type letters, time zone | not checked |
| DF20 | `public.engine_config_json` | single academy row | not checked |
| DF21 | `public.engine_event_capture` | time zone | not checked |
| DF22 | `public.engine_event_record` | time zone | not checked |
| DF23 | `public.fees_record_payment` | time zone | not checked |
| DF24 | `public.fide_form_history` | time zone | not checked |
| DF25 | `public.fide_history_add` | time zone | not checked |
| DF26 | `public.ist_today` | time zone | not checked |
| DF27 | `public.level_history_backfill` | levels 1–10, time zone | not checked |
| DF28 | `public.live_version` | single academy row | not checked |
| DF29 | `public.next_clevermate_id` | batch type letters | not checked |
| DF30 | `public.records_save` | time zone | not checked |
| DF31 | `public.scheduler_required_classes` | single academy row | not checked |
| DF32 | `public.student_break_recorded` | time zone | not checked |
| DF33 | `public.student_class_statuses` | time zone | not checked |
| DF34 | `public.student_converted` | batch type letters | not checked |
| DF35 | `public.student_lifecycle_rows` | time zone | not checked |
| DF36 | `public.student_preference_decide` | time zone | not checked |
| DF37 | `public.student_preference_save` | Sunday / tournaments | not checked |
| DF38 | `public.student_reactivated` | time zone | not checked |
| DF39 | `public.student_save` | batch type letters, time zone, Sunday / tournaments | not checked |
| DF40 | `public.student_ticket_sync` | time zone | not checked |
| DF41 | `public.student_ticket_undo` | time zone | not checked |
| DF42 | `public.student_weekly_pattern` | weekday | not checked |
| DF43 | `public.students_before_write` | batch type letters, time zone | not checked |
| DF44 | `public.students_level_history` | levels 1–10 | not checked |
| DF45 | `public.students_past_list` | time zone | not checked |
| DF46 | `public.students_restore` | time zone | not checked |
| DF47 | `public.students_soft_delete` | time zone | not checked |
| DF48 | `scheduler.students_view_write` | batch type letters, time zone, Sunday / tournaments | not checked |

### Tables without `academy_id` (Part 6)

| # | Table | Primary key today | Status |
|---|---|---|---|
| DT1 | `app_private.purge_snapshots` | `–` | not checked |
| DT2 | `public.academies` | `(id)` | not checked |
| DT3 | `public.academy_batch_types` | `(code)` | not checked |
| DT4 | `public.academy_config_versions` | `(version)` | not checked |
| DT5 | `public.academy_hours` | `(weekday)` | not checked |
| DT6 | `public.academy_logo` | `(id)` | not checked |
| DT7 | `public.app_secrets` | `(key)` | not checked |
| DT8 | `public.attendance_audit` | `(id)` | not checked |
| DT9 | `public.attendance_request_students` | `(request_id, student_id)` | not checked |
| DT10 | `public.audit_logs` | `(id)` | not checked |
| DT11 | `public.batch_students` | `(batch_id, student_id)` | not checked |
| DT12 | `public.batch_topics` | `(id)` | not checked |
| DT13 | `public.batches` | `(id)` | not checked |
| DT14 | `public.class_session_students` | `(session_id, student_id)` | not checked |
| DT15 | `public.coach_level_priority` | `(level, profile_id)` | not checked |
| DT16 | `public.coach_month_baselines` | `(coach_id, month)` | not checked |
| DT17 | `public.coach_profiles` | `(user_id)` | not checked |
| DT18 | `public.coach_scheduling` | `(profile_id)` | not checked |
| DT19 | `public.curriculum_levels` | `(level_number)` | not checked |
| DT20 | `public.curriculum_state` | `(id)` | not checked |
| DT21 | `public.curriculum_topics` | `(id)` | not checked |
| DT22 | `public.curriculum_versions` | `(version)` | not checked |
| DT23 | `public.dashboard_links` | `(slot)` | not checked |
| DT24 | `public.engine_event_repairs` | `(event_id)` | not checked |
| DT25 | `public.engine_events` | `(id)` | not checked |
| DT26 | `public.engine_moves` | `(id)` | not checked |
| DT27 | `public.engine_policy` | `(id)` | not checked |
| DT28 | `public.engine_waiting_list` | `(id)` | not checked |
| DT29 | `public.fee_audit` | `(id)` | not checked |
| DT30 | `public.force_pin_attempts` | `(id)` | not checked |
| DT31 | `public.level_names` | `(name)` | not checked |
| DT32 | `public.level_tournament_targets` | `(level_number)` | not checked |
| DT33 | `public.live_counters` | `(name)` | not checked |
| DT34 | `public.mail_settings` | `(id)` | not checked |
| DT35 | `public.owner_pin_resets` | `(id)` | not checked |
| DT36 | `public.page_locks` | `(page_key)` | not checked |
| DT37 | `public.page_unlock_sessions` | `(id)` | not checked |
| DT38 | `public.password_check_attempts` | `(id)` | not checked |
| DT39 | `public.pin_attempts` | `(id)` | not checked |
| DT40 | `public.pin_recovery_tokens` | `(id)` | not checked |
| DT41 | `public.private_notes` | `(user_id)` | not checked |
| DT42 | `public.purged_identities` | `(id)` | not checked |
| DT43 | `public.recovery_contacts` | `(profile_id)` | not checked |
| DT44 | `public.schedule_clash_cards` | `(id)` | not checked |
| DT45 | `public.security_audit` | `(id)` | not checked |
| DT46 | `public.student_code_reissues` | `(old_code)` | not checked |
| DT47 | `public.student_fide_ids` | `(student_id)` | not checked |
| DT48 | `public.student_id_counters` | `(batch_type, level)` | not checked |
| DT49 | `public.student_level_history` | `(id)` | not checked |
| DT50 | `public.student_time_prefs` | `(student_id)` | not checked |
| DT51 | `public.student_topic_marks` | `(id)` | not checked |
| DT52 | `public.syllabus_history` | `(id)` | not checked |
| DT53 | `public.syllabuses` | `(id)` | not checked |
| DT54 | `public.tournament_students` | `(tournament_id, student_id)` | not checked |
| DT55 | `public.user_display_prefs` | `(user_id)` | not checked |
| DT56 | `scheduler.absolute_baselines` | `(id)` | not checked |
| DT57 | `scheduler.active_metadata` | `(key)` | not checked |
| DT58 | `scheduler.activity_log` | `(id)` | not checked |
| DT59 | `scheduler.assignments_layer` | `(id)` | not checked |
| DT60 | `scheduler.batches` | `(batch_id)` | not checked |
| DT61 | `scheduler.coach_rules` | `(id)` | not checked |
| DT62 | `scheduler.data_version` | `(id)` | not checked |
| DT63 | `scheduler.deleted_records` | `(record_id)` | not checked |
| DT64 | `scheduler.engine_shadow_runs` | `(id)` | not checked |
| DT65 | `scheduler.exception_records` | `(id)` | not checked |
| DT66 | `scheduler.historical_coaches` | `(coach_name)` | not checked |
| DT67 | `scheduler.schedules` | `(schedule_id)` | not checked |
| DT68 | `scheduler.student_prefs` | `(student_id)` | not checked |
| DT69 | `public.academy_slot_windows` | `(academy_id, weekday, name)` | has `academy_id` (step 4b) |
| DT70 | `public.academy_engine_rules` | `(academy_id, key)` | has `academy_id` (step 4c) |

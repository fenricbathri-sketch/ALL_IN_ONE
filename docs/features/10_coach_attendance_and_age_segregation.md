# Feature 10 — Coach Attendance & Performance Tracking + Tournament Age Segregation (owner request 2026-12-07)

> The owner's brief, pasted word for word, is reproduced in full as **§4** below. This file points it at the real
> Clevermate code it must reuse, flags one genuine data-access question it raises, and sets the owner's defaults for
> what the brief leaves open (CLAUDE.md rule 10).

**Built in Clevermate (`ALL_IN_ONE`) only.** Reaches Multi-Branch the normal way — `npm run sync:clevermate`
(`docs/branch/README.md`) — after it ships here. Neither of these two features needs a different route: Feature 1's
new table is branch data (linked to `coach_id`); Feature 2 reads existing branch-scoped contact data and adds no
table of its own.

---

## 1. What this reuses, and the one open question it raises

| The brief asks for | Already exists as | Use it / decide it |
|---|---|---|
| "Read `date_of_birth` from the existing student profile/contact record" | `student_contacts.date_of_birth` — already a real field, added in Feature 01 (`docs/features/01_contacts.md`), validated "not in the future" | Read it from there. Don't add a second DOB field anywhere. |
| Coach profile fields, schedules, qualifications | `staff_contacts` (DOB, phone, emergency contacts — Feature 01) + Academy Configuration's coach qualification/priority/windows (`clevermate_config.py`) | Read these; Feature 1 is a new page, not a new coach record. |
| "Class Type (Group/Squad/Individual) — exact academy naming" | Academy Configuration's `batch_types` (`clevermate_config.py` — confirmed Squad is already named "Squad," engine code `L`) | Read live, never hardcode the three names. |
| `class_origin: EXTRA` (admin-added/ad-hoc/makeup/cover class) | `class_sessions.is_compensation` (a "C" class — `docs/features/05_absence_and_holidays.md`) already marks exactly this: a session that is not part of the coach's originally published regular month | `class_origin = EXTRA` whenever `is_compensation = true`, **or** the session was added after that month's schedule was published/locked (name the exact existing marker — month-end lock / `exception_records` — in K1's discovery before coding). `REGULAR` otherwise. Don't invent a second "is this extra" flag. |
| Same UX conventions as the Student Profile | `StudentProfilePage.tsx` + its drawer/tab components (Group I, `08_student_profile_and_syllabus.md`) | Reuse those components for the new Coach Profile's layout and its Slide-Over Drawer — don't design a second visual language. |
| Student attendance as a hint for coach presence | `attendance_records` (official, per session) | Read-only, exactly as the brief specifies — never writes to it, never lets it auto-set `ABSENT`. |

**The one real design question this raises:** Feature 2's per-category table (§4, item 2.4.8) shows each student's
**Date of Birth** directly — but DOB is Contacts data, which today sits behind the Contacts PIN lock
(`docs/features/01_contacts.md`, `04_fees_and_page_locks.md`) and which Coaches never receive (CLAUDE.md rule 5).
Default (§3, CQ1): Tournament Age Segregation is Admin + Super Admin only, and opens behind the **same Contacts
PIN** as the Contacts page whenever that lock is ON — because it is, in effect, another view of locked contact data.
Coaches never get this page's API, full stop.

## 2. What's genuinely new

Unlike the last feature (Group J), there isn't an existing "coach attendance" or "age segregation" system to extend
— both are new, built on top of the data above:

- **Feature 1 — Coach Attendance & Performance:** a new `coach_attendance_records` table (immutable, snapshot-backed:
  §4 has every column) and a new `Coaches → Coach Attendance / Coach Profile` subpage with the 100%-baseline
  formulas and the clickable-percentage drawer.
- **Feature 2 — Tournament Age Segregation:** a new top-level page computing live age from existing DOB data, with
  24 overlapping `Under 7`–`Under 30` categories, no stored age column anywhere.

## 3. Owner decisions (defaults — build these; CLAUDE.md rule 10)

| # | Question | Default |
|---|---|---|
| CQ1 | Does Tournament Age Segregation need the Contacts PIN? | Yes, when that lock is ON (see §1). Admin + Super Admin only either way. |
| CQ2 | Is the new Coach Profile page PIN-locked? | No — it shows no contact/financial data, only schedule/attendance, same access level as the rest of Coaches. Admin + Super Admin; a coach can see their own via the existing coach login, never another coach's. |
| CQ3 | Week boundaries for "Week 1 through Week 5" | Sunday–Saturday, matching the academy's existing week convention (Schedule/Day Planner), not ISO weeks. |
| CQ4 | What counts as a coach's "regular monthly schedule" for `S_reg`? | Whatever that month's published/locked schedule says for that coach, including students seated into it during the month (brief §1.2) — not a snapshot taken only on day 1. |
| CQ5 | Does a coach's own leave/break (if Clevermate already has one) feed `status = ABSENT` automatically? | No — same rule as student absence: never auto-set from another system. An admin always confirms, per the brief's `ADMIN_VERIFIED` rule. |

## 4. The owner's brief — full spec (verbatim)

*(Preserved in full below; this is the authority for every rule cited above.)*

================================================================================
CLEVERMATE CHESS ACADEMY — FEATURE INTEGRATION PROMPT FOR CLAUDE CODE
================================================================================

ROLE & MISSION
You are integrating TWO major production features into the existing CleverMate Chess Academy Management System:
1. Coach Attendance & Performance Tracking (with 100% Monthly Baseline, Clickable Percentage Drawer, Extra-Class Isolation & Historical Immutability)
2. Automatic Live Student Age Calculation & Tournament Age Segregation (Under 7 to Under 30, Overlapping Eligibility)

CRITICAL NON-BREAKING RULES (MANDATORY)
- Integrate strictly into the existing application. Do NOT rebuild the app, refactor unrelated modules, or change the core architecture unnecessarily.
- Reuse existing Student, Coach, Batch, Level, Schedule, and Attendance records. NEVER create duplicate student or coach records.
- Do NOT modify existing student scheduling logic, coach allocation/qualification rules, student login, or coach login functionality.
- Use additive database schema changes/migrations ONLY (no destructive table drops or column renames).
- Maintain strict database consistency and real-time cross-page state synchronization across all pages.
- Do NOT modify `.env` files, expose secrets, or run `git push`.
- Accuracy, exact formulas, historical data integrity, live age calculations, and compatibility with existing features take highest priority over cosmetic redesigns.

================================================================================
PHASE 0: MANDATORY CODEBASE DISCOVERY (DO THIS FIRST BEFORE ANY EDITS)
================================================================================
Before writing or editing any code, inspect the existing repository and briefly document your findings:
1. Tech stack, directory structure, frontend routing, state management/API layer, and database/ORM setup.
2. Exact existing schemas/fields for:
   - Students (especially Date of Birth field name, format, timezone handling, batch, level, assigned coach).
   - Coaches (profile fields, schedules, qualifications).
   - Class Schedules / Absolute Monthly Schedule (how regular classes, extra/ad-hoc classes, and newly seated students are represented).
   - Student Attendance records (how session attendance is stored).
   - Coach Login view (inspect the exact fields/layout shown to a coach for each scheduled class: date, time, class type such as Group/Squad/Individual, level, batch/student names — Feature 1 MUST match this exact data fidelity).
   - Existing Student Profile & Attendance page (so Feature 1 follows the same UX conventions).

================================================================================
FEATURE 1: COACH ATTENDANCE & PERFORMANCE TRACKING
================================================================================

1.1 LOCATION
- Add a new subpage under the existing Coaches section:
  "Coach Attendance / Coach Profile"
- Provide a complete coach-wise attendance and performance overview comparable to the existing student profile and attendance experience.

1.2 DATA MODEL & HISTORICAL IMMUTABILITY (SNAPSHOT-BACKED)
Create an additive table/collection (e.g., `coach_attendance_records`) linked to existing coaches and scheduled sessions without altering existing tables:
- `id`: Primary key
- `coach_id`: Foreign key to existing coach (`ON DELETE SET NULL`)
- `schedule_session_id`: Nullable reference to the originating scheduled class/session
- `class_date`: Calendar date (`YYYY-MM-DD`, indexed)
- `start_time`, `end_time`: Scheduled slot time (exact format used in Coach Login)
- Immutable Point-in-Time Snapshot Columns (preserved even if future schedules change):
  - `coach_name_snapshot`
  - `class_type_snapshot` (e.g., `Group`, `Squad`, `Individual` — exact academy naming)
  - `level_snapshot` (skill level at the time of class)
  - `batch_or_student_snapshot` (batch name/code and/or assigned student list, matching Coach Login)
- `class_origin`: Enum — `REGULAR` (part of the coach's monthly scheduled classes / regular student seating for that month) | `EXTRA` (admin-added extra, ad-hoc, makeup, or cover class)
- `status`: Enum — `PRESENT` | `ABSENT` | `PENDING` | `CANCELLED`
- `status_source`: Enum — `SCHEDULE_SYNC` | `STUDENT_INFERRED` | `ADMIN_VERIFIED`
- `student_attendance_summary`: Optional text/JSON hint (e.g., "3/4 students present", "0/1 student present")
- `notes`: Optional admin remarks (e.g., "Coach present; student on leave", "1-day planned leave")
- `verified_by`, `verified_at`, `created_at`, `updated_at`
- Unique constraint preventing duplicate records for the same `(coach_id, class_date, start_time, schedule_session_id)` (or natural session key).

Historical Preservation Rules:
- Attendance records MUST be preserved month after month.
- When viewing ANY previous month, read directly from the stored historical `coach_attendance_records` snapshots — NEVER recalculate past months from the current live schedule.
- Any edits to future schedules (reassignments, batch moves, slot changes) MUST NEVER modify, overwrite, or delete previously recorded attendance.
- When a new student enrolls and is seated into a coach's schedule during a month, those newly seated classes apply cleanly for that active month onward as part of that month's regular schedule (never retroactively modifying earlier months).

1.3 ATTENDANCE STATUSES & STUDENT-ABSENCE RULE
Support exactly 4 attendance statuses:
1. `PRESENT`: Coach attended and conducted (or was available for) the scheduled class.
2. `ABSENT`: Coach did not attend / was on leave for the scheduled class.
3. `PENDING`: Scheduled class whose attendance is upcoming or not yet confirmed.
4. `CANCELLED`: Officially cancelled class — MUST NOT count as a coach absence and MUST NOT reduce attendance percentage.

Student Attendance Inference Rule (CRITICAL):
- The system may inspect existing student attendance records for the same session to provide a helpful indicator or pre-suggest `PRESENT` when at least one student attended (ONLY if `status_source != ADMIN_VERIFIED`).
- Student absence MUST NEVER automatically mark the coach as `ABSENT`. A student may be absent while the coach was present and available. In that case, keep coach status as `PENDING` with a clear hint (e.g., "Student(s) absent — verify coach presence") until the admin confirms.
- Admin MUST be able to manually verify or override any session status (`PRESENT`, `ABSENT`, `PENDING`, `CANCELLED`) with optional notes. Once set (`ADMIN_VERIFIED`), background syncs must never overwrite it.

1.4 EXACT ATTENDANCE & EXTRA-CLASS FORMULAS (100% FULL-MONTH BASELINE MODEL)
Because every coach's regular schedule for the full month is known from Day 1 of the month, compute monthly metrics using these exact formulas:

Definitions for a selected period (Month or Week):
- `S_reg` = Count of all `REGULAR` scheduled classes where `status != CANCELLED`
  (`S_reg = P_reg + A_reg + U_reg`)
- `P_reg` = Count of `REGULAR` classes with `status == PRESENT`
- `A_reg` = Count of `REGULAR` classes with `status == ABSENT` (coach leave/absence)
- `U_reg` = Count of `REGULAR` classes with `status == PENDING`
- `C_reg` = Count of `REGULAR` classes with `status == CANCELLED`
- `E_total` = Count of `EXTRA` (admin-added ad-hoc/extra) classes where `status != CANCELLED`
- `E_conducted` = Count of `EXTRA` classes with `status == PRESENT`

Formulas:
1. Monthly / Period Attendance Percentage (100% Full-Month Schedule Baseline):
   - If `S_reg == 0`: display `N/A` (never divide by zero or show `0%`).
   - If `S_reg > 0`:
     `Attendance_Pct = round(((S_reg - A_reg) / S_reg) * 100, 1)`
     Strictly clamp to `[0, 100]`.
   - Leave / Absence Percentage:
     `Absence_Pct = round((A_reg / S_reg) * 100, 1)`
   - Why this formula:
     * On Day 1 of the month (with the full regular monthly schedule known and 0 absences), the coach stands at `100%`.
     * If a coach has 20 regular classes in the month and takes 2 classes of leave (`A_reg = 2`), Attendance % shows `90%` (and Leave/Absent is `10%`), immediately reflecting 1–3 days of leave against the full monthly schedule.
     * In completed historical months (where all classes are finalized as `PRESENT` or `ABSENT`, i.e., `U_reg = 0`), `((S_reg - A_reg) / S_reg) * 100` equals `(P_reg / S_reg) * 100` identically.
2. Extra / Additional Classes Isolation Rule (CRITICAL):
   - Admin-added extra/additional classes (`class_origin = EXTRA`, typically 1–2 extra sessions) MUST NEVER push `Attendance_Pct` above `100%` (e.g., NEVER show `105%` or `110%`), and MUST NEVER cancel out or hide a regular-class absence (`A_reg`) to falsely inflate the percentage back to `100%`.
   - Display Extra Classes cleanly as a separate metric/badge alongside regular counts (e.g., `+2 Extra` or `Extra Classes Conducted: 2`).
3. Total Classes Handled (for monthly coach workload clarity):
   - `Total_Classes_Conducted = P_reg + E_conducted`
   - Clearly display breakdown: `Regular Conducted (P_reg)` + `Extra Conducted (E_conducted)` = `Total Handled`.
4. Leave Days Count (for drawer summary):
   - `Leave_Days = Count of distinct class_date values having at least one REGULAR class with status == ABSENT`.

1.5 INTERACTIVE PERCENTAGE CLICK -> SLIDE-OVER DRAWER (EXACT COACH LOGIN PARITY)
Make the coach's Attendance Percentage (e.g., `90%`, `100%`) a clearly interactive clickable pill/button (with subtle hover cue like "View breakdown"):
- Clicking the Attendance Percentage opens a responsive **Slide-Over Drawer** (without leaving the page).
- Drawer Header:
  - Coach Name, Selected Period (e.g., "December 2026" or "Dec 1 – Dec 7, 2026"), Attendance % badge (e.g., `90% Present` | `10% Absent/Leave`), and quick count chips (`Present`, `Absent/Leave`, `Pending`, `Cancelled`, `+Extra`).
- Drawer Filter Tabs:
  - `All` | `Present` | `Absent / Leave` | `Pending` | `Extra` | `Cancelled`
  - Make it effortless for the admin clicking `90%` to immediately see BOTH the exact dates the coach was **Present** AND the exact dates accounting for the missing **10% Absent/Leave**.
- Drawer Class Rows (MUST mirror the exact details visible in the Coach Login):
  - For every class entry, display:
    1. **Date** (e.g., `Tue, 08 Dec 2026`)
    2. **Time right beside the date** (e.g., `05:00 PM – 06:00 PM`)
    3. **Class Type** (when available: `Group`, `Squad`, `Individual` — exact badge/label from Coach Login)
    4. **Level & Assigned Student(s) / Batch** (exact student name(s) or batch code/name from Coach Login)
    5. **Origin Tag** (`Regular` vs `Extra`)
    6. **Attendance Status Badge** (`Present`, `Absent`, `Pending`, `Cancelled`) + Student Attendance Hint (if available)
    7. **Quick Admin Action** inside the drawer to verify or update status (`Present` / `Absent` / `Cancelled`) and add a note, immediately recalculating the percentage and syncing the main page in real time.

1.6 PAGE LAYOUT & NAVIGATION (`Coaches -> Coach Attendance / Coach Profile`)
A. Individual Coach Profile Section:
   - Coach selector dropdown/list + Coach name and existing profile details.
   - KPI Cards:
     * Attendance % (CLICKABLE -> opens the Slide-Over Drawer)
     * Total Scheduled Classes (Regular)
     * Total Classes Conducted (`P_reg`, plus `+E_conducted Extra` if > 0)
     * Total Attended (`PRESENT`)
     * Total Absent / Leave (`ABSENT` classes + distinct leave days)
     * Pending / Unconfirmed (`PENDING`)
     * Cancelled (`CANCELLED`)
     * Weekly Class Count & Monthly Class Count
B. Weekly & Monthly Period Navigation:
   - Mode toggle: `Weekly` | `Monthly`
   - Quick buttons: `Current Week`, `Previous Week`, `Current Month`, `Previous Month`
   - `< Previous` and `Next >` step controls
   - Historical Month Picker dropdown listing every available previous month (derived from stored attendance records & schedule history)
   - For the selected period, display period summary cards + full class list (Date & Time, Assigned Student/Batch, Class Type & Level, Origin, Status, Admin Verify/Edit control) + Complete Class History view.
C. Monthly Coach Performance Summary Panel:
   - Total classes assigned (regular)
   - Total classes conducted (regular + extra clearly separated)
   - Attendance percentage (clickable -> opens Drawer)
   - Total absences
   - Weekly performance breakdown (Week 1 through Week 5 of the selected month)
   - Class distribution breakdown (by Class Type: Individual / Squad / Group, and by Skill Level)
   - Allows admin to immediately identify exactly how many classes each coach handled during any month.

================================================================================
FEATURE 2: AUTOMATIC LIVE STUDENT AGE CALCULATION & TOURNAMENT AGE SEGREGATION
================================================================================

2.1 LOCATION
- Create a dedicated top-level page in the existing navigation:
  "Tournament Age Segregation"

2.2 AUTOMATIC LIVE AGE CALCULATION (DOB AS SINGLE SOURCE OF TRUTH)
- Read `date_of_birth` directly from the existing student profile/contact record.
- NEVER store calculated age as a permanent column/value in the database.
- Implement a shared, pure, timezone-safe calendar-date age calculator (`calculateExactAge(dobYmd, referenceDateYmd)`):
  - Parse strictly as calendar `YYYY-MM-DD` (NEVER use UTC midnight `Date` conversion that causes +/-1 day timezone drift in IST).
  - Exact calendar formula:
    ```
    age = ref.year - dob.year
    if (ref.month < dob.month) or (ref.month == dob.month and ref.day < dob.day):
        age = age - 1
    ```
  - Leap-year birthday (`Feb 29`): On non-leap years, age increments on `Mar 1` (since `ref.month = 3 > 2`).
  - Automatic Live Daily Updates:
    * Always compute live current age against today's local date dynamically on every fetch/render (and automatically refresh if the calendar date rolls over at midnight while open).
    * When a student's birthday arrives, their calculated age increments automatically without manual admin intervention.
  - Safe Validation:
    * Classify a student's DOB as **Missing / Invalid** if null, empty, unparseable, in the future (`dob > today`), or out of realistic bounds (`age < 2` or `age > 100`).
    * Never throw errors or pollute category lists with missing/invalid DOBs; isolate them cleanly in a dedicated "Missing / Invalid DOB" panel with a direct link to edit the student's profile.

2.3 TOURNAMENT AGE CATEGORIES & OVERLAPPING ELIGIBILITY
Supported Categories:
- Generate programmatically: `Under 7`, `Under 8`, `Under 9`, `Under 10`, `Under 11`, `Under 12`, `Under 13`, `Under 14`, `Under 15`, `Under 16`, `Under 17`, `Under 18`, `Under 19`, `Under 20`, `Under 21`, `Under 22`, `Under 23`, `Under 24`, `Under 25`, `Under 26`, `Under 27`, `Under 28`, `Under 29`, `Under 30` (24 categories total).
- STRICTLY EXCLUDE the `Open` category.

Eligibility Cutoff Rules:
- Provide a configurable **Tournament Date** (defaults to today) and **Eligibility Cutoff Date** (defaults to Tournament Date, editable), plus an optional **Eligibility Rule** selector:
  1. `Exact Age on Cutoff / Tournament Date` (DEFAULT):
     - Student is eligible for `Under N` (`N` in `7..30`) if and only if:
       `0 <= calculateExactAge(dob, cutoffDate) < N`
  2. `Calendar Year / Jan-1 Rule` (Optional FIDE/AICF tournament mode):
     - For cutoff year `Y`, student is eligible for `Under N` if `dob.year >= Y - N` (equivalently, exact age on Dec 31 of `Y - 1` is `< N`).

Overlapping Age Eligibility (CRITICAL — NOT EXCLUSIVE GROUPING):
- A student MUST appear in EVERY category for which they qualify, up to `Under 30`:
  * Age 5  -> Eligible for `Under 7`, `Under 8`, `Under 9`, `Under 10`, ..., `Under 30`.
  * Age 9  -> Eligible for `Under 10`, `Under 11`, `Under 12`, `Under 13`, ..., `Under 30` (NOT `Under 9`).
  * Age 14 -> Eligible for `Under 15`, `Under 16`, `Under 17`, ..., `Under 30` (NOT `Under 14`).
  * Age 30+ -> Counted in Valid DOB total, appears in 0 `Under 7–30` categories (since no `Open` category exists).
- Deduplication Rule:
  * A student MUST NEVER appear twice inside the same category.
  * The same student CAN and MUST appear across all higher eligible categories up to `Under 30`.

2.4 TOURNAMENT AGE SEGREGATION INTERFACE
Top Configuration Panel:
1. Tournament Name (editable text input)
2. Tournament Date (date picker, defaults to today)
3. Eligibility Cutoff Date (defaults to Tournament Date, editable) + Eligibility Rule toggle (`Exact Age on Cutoff Date` default / `Calendar Year Jan-1 Rule`)

KPI Summary Strip:
4. Total Registered Academy Students
5. Total Students with Valid DOB
6. Students with Missing or Invalid DOB (clickable tab/drawer listing those students so admin can fix DOBs quickly)

Age Category Selector & Per-Category View:
7. Dedicated selectable view for EVERY category from `Under 7` through `Under 30` (e.g., clean category selector pills/tabs showing each category name + live eligible student count badge).
8. When the admin selects any category (e.g., `Under 10`), display all deduplicated eligible students in a clean table with:
   - Student Name
   - Date of Birth
   - Live Calculated Age (and Age on Cutoff Date if cutoff date differs from today)
   - Current Batch and Level (from existing student/schedule data)
   - Assigned Coach (from existing schedule/coach assignment)
   - Eligibility Status (e.g., `Eligible for Under 10`)
   - Plus optional search/filter within the selected category.

Automatic Live Updating:
- Any new student registration, DOB correction, batch/level update, or coach reassignment MUST immediately reflect on the Tournament Age Segregation page with zero manual re-segregation.
- Birthdays update ages and category memberships automatically every day.

================================================================================
PHASE 1 -> PHASE 3 EXECUTION & VERIFICATION PLAN
================================================================================
Execute methodically:
1. **Phase 0 (Inspect)**: Inspect codebase, DB schemas, Coach Login view, Student Attendance view, and share a brief integration plan referencing actual file paths.
2. **Phase 1 (Backend & DB)**:
   - Add additive migration/table for `coach_attendance_records` (with snapshot fields + `class_origin`).
   - Implement Coach Attendance service & REST endpoints (period queries, historical months list, drawer session details matching Coach Login, manual admin verification/override, extra-class support, weekly & monthly performance summaries).
   - Implement Tournament Age Segregation service & REST endpoint (timezone-safe exact age calculator, Under 7–30 overlapping eligibility, missing/invalid DOB isolation, live joins to batch/level/coach).
3. **Phase 2 (Frontend & Real-Time Sync)**:
   - Build `Coaches -> Coach Attendance / Coach Profile` subpage + the interactive **Slide-Over Attendance Breakdown Drawer** triggered by clicking the attendance percentage.
   - Build the `Tournament Age Segregation` page with all controls, KPI cards, Missing/Invalid DOB view, and `Under 7`–`Under 30` category views.
   - Ensure cross-page state invalidation/synchronization whenever attendance, schedules, or student DOBs change.
4. **Phase 3 (Mandatory Automated & Manual Verification)**:
   Write and run verification tests (or test scripts) confirming ALL of the following before concluding:
   - [ ] Existing student scheduling, coach allocation/qualification, coach login, and student login remain 100% intact.
   - [ ] 100% Full-Month Baseline test: 20 regular classes with 0 absences = `100%`; marking 2 regular classes `ABSENT` = `90%` (`10%` leave).
   - [ ] Drawer test: Clicking `90%` opens the drawer showing exact Present dates, Absent/Leave dates, time next to each date, and class type/level/batch/student matching Coach Login.
   - [ ] Extra Class Isolation test: Adding 2 `EXTRA` conducted classes to a coach with 20/20 regular classes keeps Attendance % strictly at `100%` (NOT `110%`) and displays `+2 Extra`; adding 2 `EXTRA` classes when the coach had 2 regular absences (`90%`) keeps Attendance % at `90%` + `+2 Extra` (does not hide regular absences).
   - [ ] Cancelled Class test: Marking a class `CANCELLED` excludes it from `S_reg`, does NOT count as absence, and does NOT lower Attendance %.
   - [ ] Student Absent != Coach Absent test: 0 students present keeps coach `PENDING` (never auto-`ABSENT`); admin can verify coach `PRESENT`.
   - [ ] Historical Immutability test: Modifying a future schedule does NOT change any previous month's stored attendance snapshots.
   - [ ] Overlapping Age Eligibility tests:
         * Age 5 -> appears in Under 7 through Under 30 (24 categories), 0 duplicates per category.
         * Age 9 -> appears in Under 10 through Under 30 (21 categories), NOT Under 9.
         * Age 14 -> appears in Under 15 through Under 30 (16 categories), NOT Under 14.
         * Exact birthday boundary: Turning 10 ON the cutoff date -> age 10 (starts at Under 11); turning 10 the day AFTER cutoff date -> age 9 (starts at Under 10).
         * Feb 29 DOB, Missing/Invalid DOB, Age 30+ handling, and ZERO `Open` category anywhere.
   - [ ] Live Sync test: Editing a student's DOB immediately updates age and category counts on Tournament Age Segregation.

Report the exact files modified/created, formulas implemented, and verification results at the end.

---

## 5. Build order & models

| Phase | What it does | Model · effort |
|---|---|---|
| K1 | Discovery (folded in) + Coach Attendance backend: `coach_attendance_records` migration, the 100%-baseline formulas (clamped, zero-guarded), `class_origin` derivation reusing `is_compensation`, the 4 statuses + `status_source` inference rule, historical-immutability enforcement | **Opus 5.5 · xhigh** |
| K2 | Coach Attendance screens: the Coach Profile page (KPI cards, weekly/monthly nav, month picker, performance summary) + the Slide-Over Drawer, reusing Student Profile's components | **Sonnet 5.5 · high** (→ Opus after 2 fails) |
| K3 | Tournament Age Segregation backend: the shared `calculateExactAge` pure function (timezone-safe, leap-year correct), overlapping Under-7–30 eligibility, missing/invalid DOB isolation, cutoff-date + eligibility-rule config, live joins to batch/level/coach, the Contacts-PIN gate (§3 CQ1) | **Opus 5.5 · xhigh** |
| K4 | Tournament Age Segregation screens: config panel, KPI strip, category selector with live counts, per-category table, Missing/Invalid DOB drawer | **Sonnet 5.5 · high** (→ Opus after 2 fails) |
| K5 | Prove it: every item of §4's Phase 3 checklist run and confirmed (100% baseline, drawer parity, extra-class isolation, cancelled-class, student-absent≠coach-absent, historical immutability, every overlapping-age boundary case including Feb 29 and the exact cutoff-day test, live sync); existing scheduling/login/qualification untouched; full regression | **Opus 5.5 · high** |

## 6. Rules for every phase

- No business rule is guessed — §3's defaults are it; anything else gets written down with a default in
  `docs/OPEN_QUESTIONS.md` and building continues.
- Additive migrations only — no destructive drops or renames, exactly as the brief says.
- Nothing is deleted; a corrected admin verification keeps its audit trail, never a silent overwrite.
- Every phase ends with: files changed, tests added, numbers, what to click to see it, next phase/model/send-line.
- `npm run lint`, `npm run build`, `npm run test:offline`, `npm run test:security`, scheduler pytest, and
  `npm run check:integrity` stay green at the end of every phase.
- Never test or benchmark against the live Supabase project — local Postgres or a data copy only.
- `.env` is never touched; no `git push` unless the owner asks.
- Commit only when the owner asks.

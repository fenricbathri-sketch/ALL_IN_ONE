# Consolidated Master Build Prompt: Coach UI Fixes, Break Handover System, Real-Time Compatibility Visualizer & Attendance Sync

## Execution Rules & Guardrails
- **Follow Parts 1 through 7 in strict sequential order** so shared utilities, schemas, and UI standards are built before dependent workflows.
- **Do NOT alter existing core scheduling engine rules** or corrupt historical schedules, quotas, or attendance records.
- **Clarification Rule:** In Part 1.1, if there is any doubt about which exact overview box/card is duplicated across pages, inspect the codebase and ask me to confirm before deleting it.

---

## Part 1: Foundational Coach UI Cleanup, Compact Modals & Level Naming

### 1.1 Scope Coaches Overview Box Strictly to Overview Page
- The Coaches Overview summary/rules box must appear **ONLY** on the **Coaches Overview** page.
- Remove this box completely from every other page and subpage across the application.
- If there is any ambiguity about which component/box is being referenced, ask me to confirm before removing it.

### 1.2 Fix Oversized / Overflowing Modals & Forms (Global Fix)
- **Add New Coach Modal:** Currently, opening "Add New Coach" expands full-screen/overflows so controls and fields are cut off and unusable.
- Refactor the **Add New Coach** modal to be **compact and contained strictly inside the viewport** (e.g., constrained max-width and `max-h-[85vh]`, compact grid spacing, sticky header and action footer, with clean internal vertical scrolling if needed).
- **Global Audit:** Audit all other modals, drawers, and popups across the application (e.g., Edit Coach, Add Student, Edit Class, Break Handover) and apply the same compact, viewport-contained layout fix wherever overflow or full-screen clipping occurs.

### 1.3 Standardize Eligible Levels & Coach Priority Labels
- **Eligible Levels (Badges / Selectors / Profile Views):** Display compact level codes consistently as `L1`, `L2`, `L3`, ... up to `L10`.
- **Coach Priority Page / Priority Matrix:** Display both the level identifier and full level name consistently (e.g., `L1 - Chess Explorer` or `Level 1 - Chess Explorer`) across all levels (`L1` through `L10`).

---

## Part 2: Shared Design System — Universal Dynamic Color Scale

Create a single reusable percentage-to-color utility and apply it consistently across **both** the **Real-Time Compatibility Checker** (progress loader, match donut chart, and coach score badges) AND **all Coach Attendance percentages** (both regular and break/cover attendance):

| Percentage Range | Color Indicator | Semantic Meaning |
| :--- | :--- | :--- |
| **> 100%** | **Sky Blue** | Exceeded monthly baseline via additional/cover classes |
| **96% – 100%** | **Light Green** | Complete / Excellent match or full attendance |
| **90% – 95%** | **Dark Green** | Strong match / High attendance |
| **71% – 89%** | **Blue** | Good match / Solid attendance |
| **50% – 70%** | **Yellow / Sandal** | Average / Incomplete coverage or attendance |
| **21% – 49%** | **Orange / Deep Amber** | Low coverage / Warning |
| **0% – 20%** | **Red** | Critical / Very low |

---

## Part 3: Data Model & Leave/Break Assignment Modes

Extend the class session and coach break data models to support both extended breaks and short 1–2 day leaves without altering recurring schedules or saved coach preferences.

### 3.1 Mode A: Extended Coach Break Duration (Same Pattern as Student Break)
- Admin selects a Coach and defines a **Break Start Date** and **Break End Date**.
- System queries all classes scheduled for that coach within the break window (e.g., 20 classes).
- Coach reassignment applies **ONLY** to sessions inside the break duration; the original coach's regular recurring schedule after the break ends remains completely untouched.

### 3.2 Mode B: Active Coach 1–2 Day Short-Leave Override
- When a coach takes only a 1–2 day leave, Admin does **not** need to trigger a formal Break Duration.
- Allow Admin to explicitly edit and change the assigned coach directly on individual class(es) even while the original coach's status remains **Active**.
- This change affects only the selected session(s) and never alters the coach's recurring schedule.

### 3.3 Session Metadata Requirements (Applies to Both Modes)
When any class is handed over (via Extended Break or Short-Leave Override), store the following metadata on the session record:
- `original_coach_id` (the coach on break/leave)
- `assigned_coach_id` / `cover_coach_id` (the replacement coach taking the class)
- `is_cover_class: true`
- `leave_type`: `"break"` or `"short_leave"`
- `preference_override_reason` (nullable string, stored when preference time is overridden)

---

## Part 4: Coach Break Handover Workspace & Real-Time Compatibility Checker

Build a dedicated **Coach Break Handover Workspace** triggered when handing over a break coach's classes (e.g., 20 classes).

### 4.1 Path A: Direct Handover to a New Coach
- Since a new coach has no clashing existing classes, Admin can assign all break classes directly to the new coach.
- Coach name updates to the new coach only for those break-duration classes (crediting the new coach for those sessions).
- Still run the **Preference Time Exception Check** (Section 4.3) if any class falls outside the new coach's saved preference time.

### 4.2 Path B: Existing Coach Split-View & Real-Time Compatibility Visualizer
Existing coaches always prioritize their **own scheduled classes first** (Priority #1); break classes come second (Priority #2). Clashing with an existing coach's own class is a **hard blocker** (never double-book).

Build a **Split-View Compatibility Workspace**:
- **Left Panel (Break Classes Pool):** Lists all classes belonging to the break coach within the break duration (e.g., 20 total classes) with live status (`Unassigned`, `Matched`, `Assigned`).
- **Right Panel (Coach Compatibility Tester):**
  - Admin selects any existing coach to evaluate how many break classes they can cover without clashing with their own classes.
  - Admin can test multiple coaches one by one to compare coverage (e.g., Coach A: `17/20`, Coach B: `14/20`, Coach C: `13/20`, Coach D: `7/20`) and retain/compare the tested match scores easily.
  - **Real-Time Coach Compatibility Progress Bar & Match Donut Visualizer:**
    1. Immediately upon clicking a coach to check, run a smooth real-time progress bar animating from **`0%` -> `1%, 2%, 3% ... 10%, 20% ... 100%`** with dynamic color transitions matching the Universal Color Scale (Part 2).
    2. Once it hits **`100%`**, display the result directly below using a **Pie / Donut Chart** alongside the match percentage badge and exact numbers (e.g., **`85%`** — `17 Takeable` / `3 Clashing`), styled with the exact color from Part 2.

### 4.3 Exception Rule: Preference Time Override (New & Existing Coaches)
- Coaches can flexibly take classes outside their saved Preference Time when Admin requests and obtains their agreement.
- Therefore, a Preference Time mismatch is a **soft warning**, NOT a hard blocker.
- If any assigned class falls outside the replacement coach's saved Preference Time:
  1. Display a clear warning prompt: **"Violates Coach Preference Time"**.
  2. Require Admin to enter an **Override Reason** before confirming assignment.
  3. **Critical Rule:** Confirming the override assigns the class(es) and logs the reason, but **NEVER modifies or overwrites the coach's saved Preference Time** in their profile.

---

## Part 5: Privacy-Safe Request Sharing, Flexible Assignment & Remaining Classes Engine

### 5.1 Privacy-Safe Copy-Paste Request List
- Below the matched coach's compatible classes (e.g., 17 compatible classes), display a clean, formatted list with a one-click **"Copy Schedule Request"** button so Admin can paste and message the coach for confirmation.
- **Strict Student Privacy Rule:** This copyable list must **NEVER** display student names or student contact info. Include **ONLY**:
  - **Date**
  - **Day**
  - **Time**
  - **Batch Type** (e.g., `Individual (1-to-1)`, `Squad`, `Group`)

### 5.2 Flexible Class Assignment (Supports Any Arbitrary Split)
After messaging the coach, the coach might accept all matched classes OR decline any number of them (e.g., declines 1, 2, 3, 5, or N classes). Support **both** workflows seamlessly:
1. **Option 1 — Select All & Assign:** One-click "Select All" checkbox to assign all matched classes (e.g., all 17) to that coach. If the coach declines a few (e.g., 2 classes), Admin can directly open those specific sessions afterward and explicitly reassign the coach manually.
2. **Option 2 — Selective Checkbox Assignment:** Individual checkboxes next to every matched class so Admin can tick only the confirmed classes (e.g., 15 out of 17) and click **Assign Selected**, automatically keeping the unticked classes in the Remaining Classes pool.

### 5.3 Remaining / Unassigned Classes Panel & Smart Suggestion Engine
- Display all remaining unassigned/clashing classes (e.g., the remaining 3 or 5 classes) in a dedicated **Remaining Classes** section below.
- **Admin Context View:** For each remaining class, display **Date, Day, Time, Batch Type, Level (`L1`–`L10`), and Students** (visible to Admin internally to make informed handover decisions).
- **Strict Eligibility & Zero-Clash Suggestions:**
  - For each remaining class, the engine must automatically scan all other coaches and suggest replacements who satisfy **both** hard rules:
    1. **Strictly Level-Eligible** for that class's level (`L1`–`L10`).
    2. **Zero Time Clash** with their own classes or already-assigned cover classes.
    *(Preference time mismatches are still flagged with a soft warning + override reason).*
  - Admin can directly assign a suggested coach or manually override per class.
- **No-Coach Fallback State:** If **zero** coaches are eligible and clash-free for a remaining class, do not break or show an empty dropdown—explicitly display a clear warning banner on that class:
  > **"No eligible coach available for this class (running out of coaches)."**

---

## Part 6: Attendance Approver, Coach Attendance & Workload Logic

### 6.1 Break Coach Behavior on Approver Page & Attendance Records
- **Hidden from Attendance Approver:** Because the break coach is on leave and their classes have been reassigned to a replacement coach, the original break coach goes inactive ("to sleep") for that break duration and must **NOT** appear on the **Attendance Approver** page for those covered classes.
- **Logged as Absent with Break Tag:** In the **Coach Attendance** module, those missed classes are recorded under the original coach as **Absent** with an explicit badge/reason: **`Absent (Break)`** (or **`Absent (Leave)`** for 1–2 day explicit overrides). They receive zero attendance credit for those sessions.

### 6.2 Covering Coach Behavior on Approver Page & Attendance Metrics
- **Shown on Attendance Approver:** Only the **assigned covering coach** appears on the **Attendance Approver** page for the covered break/leave class.
- Once the Approver approves a class attendance (regular or covered), track and display **three clearly separated metrics** for every coach on the **Coach Attendance** and **Coach Workload** pages:
  1. **Absolute Attendance (Own Priority Classes Only):**
     - Calculated **exclusively** from the coach's own originally scheduled priority classes.
     - Additional/cover classes taken for other coaches must **NEVER** pollute or inflate Absolute Attendance.
     - Styled dynamically with the Universal Color Scale (Part 2).
  2. **Additional / Cover Classes:**
     - Logged and displayed separately (e.g., **`+17 Additional / Cover Classes`**) with an expandable/clickable breakdown of covered dates, times, batch types, and original coach covered.
  3. **Total Attendance Percentage (Against 1st-of-Month Baseline):**
     - Calculated against the coach's baseline monthly class count generated when the schedule is built on the 1st of the month (e.g., `70` classes).
     - **Formula:** `Total Attendance % = ((Own Classes Taken + Additional/Cover Classes Taken) / Monthly Baseline Classes) * 100`
     - **Visual Format:**
       - Large bold percentage on top using the **Universal Color Scale** from Part 2 (e.g., **`119%`** or **`124%`** in **Sky Blue** when `> 100%`; **`70%`** in **Yellow / Sandal**; **`92%`** in **Dark Green**; **`15%`** in **Red**).
       - Directly below the percentage, show the exact real-time class count fraction (e.g., **`87 / 70 classes`**).

---

## Part 7: Real-Time Cross-Page Synchronization & Verification

### 7.1 Instant System-Wide Synchronization
Every break handover assignment, selective checkbox assignment, active 1–2 day explicit coach edit, and attendance approval must propagate **in real time** (without requiring a manual refresh) across all six connected modules:
1. **Day Planner**
2. **Week Scheduler**
3. **Month Scheduler**
4. **Attendance Approver**
5. **Coach Attendance**
6. **Coach Workload**

### 7.2 End-to-End Verification Checklist
Before finishing, verify every case below:
1. Coaches Overview box appears **only** on the Coaches Overview page and nowhere else; "Add New Coach" and all other modals fit compactly inside the viewport without overflow.
2. Eligible levels render as `L1`–`L10`, and Coach Priority shows `L1 - Chess Explorer` (or `Level 1 - Chess Explorer`) formatting.
3. Testing an existing coach on a 20-class break animates smoothly from `0%` to `100%`, renders the Match Donut Chart with the exact Part 2 color scale, and blocks time clashes with the coach's own classes.
4. Assigning a class outside a coach's preference time requires an override reason while keeping the coach's saved preference time untouched.
5. The copy-paste schedule request hides all student names and includes only Date, Day, Time, and Batch Type.
6. Both **Select All** and **Selective Checkboxes** work for any arbitrary split (e.g., 15 assigned, 2 declined, 3 clashing), and Remaining Classes suggest only strictly level-eligible, clash-free coaches (or display the *"running out of coaches"* alert when none exist).
7. Active 1–2 day explicit coach overrides work without creating a break duration.
8. During a break, the original coach is hidden from the Attendance Approver and shows **`Absent (Break)`** in Coach Attendance; the covering coach appears in Attendance Approver, keeps **Absolute Attendance** strictly scoped to their own classes, logs **`+N Additional / Cover Classes`**, and updates **Total Attendance %** (e.g., `124%` in Sky Blue with `87 / 70 classes` below) in real time across all 6 synced views.

---

## Loader & Visualization Technology

Use simple, lightweight, fast and accurate technology for loaders on every page and for all visualizations.

- **One shared loader component** (e.g. `web/src/components/ui/ProgressLoader.tsx`), built with plain CSS / Tailwind and design tokens from `web/src/styles/tokens.css`. Its colour comes from the Part 2 percentage-to-colour utility. Use it on every page that loads data (with a matching skeleton/spinner variant for short waits), not page-specific spinners.
- **Visualizations:** use the chart library the app already depends on, or plain inline SVG (e.g. a single `<circle>` with `stroke-dasharray` for the match donut). Every chart colour comes from the Part 2 utility and tokens.
- **No heavy new dependencies** (no new charting, animation or UI libraries). Animate with CSS transitions or `requestAnimationFrame`; respect `prefers-reduced-motion`.
- **Accurate, not decorative:** the loader and donut must reflect the real computed result (the progress bar finishes when the compatibility check actually returns; the donut shows the exact Takeable / Clashing counts). Never fake numbers or delay a ready result just to finish an animation longer than ~1 second.
- Keep it fast: no layout shift when loaders swap for content, and render lists/charts without blocking the main thread.

# Master Engineering Prompt: System-Level Data-Integrity Fixes, Coach Priority Engine, and Platform UI/Feature Enhancements

You are implementing critical architectural fixes, a unified Coach Priority System, and targeted UI/UX and feature upgrades across this class-scheduling application.

**Strict Architectural Constraints:**

* Fix all data-integrity, rescheduling, deletion, restoration, and synchronization issues at the **underlying architecture level** (database schema/transactions, backend APIs/services, and shared frontend state/cache invalidation).
* Do **NOT** break existing working scheduling engine logic, batch rules, or unrelated features.
* Do **NOT** hard-code coach names, skill levels, or static priority lists in code; all levels, coaches, and priorities must be data-driven from Settings and the database.

---

## Phase 0: Mandatory Codebase & Root-Cause Audit (Before Writing Code)

Before modifying any files, trace and document the exact backend and frontend code paths for:

1. **Reschedule Flow:** Every endpoint, service, and UI handler invoked by the **Reschedule** button—specifically when moving a student from an individual or group class into an **existing batch**. Identify where the destination batch is overwritten, deleted, or replaced with a new individual class.
2. **Class & Student Deletion Flows:** Every delete entry point across all pages (Full Schedule, Today Schedule, Coach Schedules, Student Timetables, Action Center, etc.). Identify why certain deleted classes bypass **Action Center → Deleted Classes** (e.g., hard deletes instead of soft deletes, missing archive writes, inconsistent status flags, or query filters dropping them).
3. **Undo & Restore Flows:** How **Deleted Classes** restoration and **Undo** actions reinstate classes and students, and whether all relational links are preserved.
4. **Action Center, Quota & Completion % Computation:** Identify whether Action Center entries, monthly quotas, and schedule completion percentages are persisted statically (going stale) or dynamically recalculated, and locate every frontend cache/store that fails to refresh after mutations.
5. **Coach Assignment, Settings Levels & UI Layout Touchpoints:** Locate every place coaches are ranked/suggested/assigned, how Settings stores skill levels, where the **Add Student / Add Coach** time-window inputs live, where the **Fees** totals are rendered, every page rendering the **Scheduling Rules** box and **Account Type Permissions** box, the **Coach Workload** subpage routing, and how the **Student Profile** drawer/page is triggered globally.

---

## Part A: Core System-Level Fixes (Data Integrity & Synchronization)

### A1. Reschedule Button — Existing Batch Assignment Bug (System-Wide Fix)

**Generic Repro Scenario (fix the underlying logic for all students and dates):**

* Moving **Student A** from a 1-student individual class (9:00 AM–10:00 AM) into an existing multi-student batch **Batch B** (11:00 AM–12:00 PM) via **Reschedule** currently corrupts/deletes **Batch B** or creates a new individual class instead of attaching **Student A** to **Batch B**.

**Enforce these transactional rules for ALL reschedules:**

* **Target Batch Preservation (Critical):**
  * When an existing batch is selected as the reschedule destination, the destination MUST remain that exact existing batch (same class/batch ID, class type, coach, date, time, and all currently enrolled students).
  * Append/attach the rescheduled student to the existing batch's roster with **duplicate-enrollment protection** so the same student is never enrolled twice.
  * NEVER delete, overwrite, recreate, or convert the destination batch into a new individual class.
* **Source Class Handling:**
  * If the original class had only 1 student (the student being moved), cancel/remove the original class since 0 students remain.
  * If the original class had multiple students, keep the original class completely intact with only the remaining students.
* **Atomicity:** Execute source detachment, source cancellation (if empty), and destination attachment inside a **single atomic database transaction** so partial failures can never leave orphaned students or corrupted/deleted batches.

---

### A2. Deleted Classes — Complete Action Center Integration

Whenever an admin deletes any existing class (individual, squad, or group) from **any** page:

* The deleted class MUST automatically be recorded and displayed under **Action Center → Deleted Classes**.
* Audit every delete endpoint and UI trigger to guarantee no deletion path bypasses the soft-delete/archive mechanism.
* Preserve the complete original class snapshot upon deletion:
  * All assigned students (IDs and enrollment records)
  * Assigned coach
  * Date, start time, and end time
  * Batch/class ID, batch type, level, and all scheduling metadata
  * Deletion timestamp and metadata required for exact restoration
* **Preserve Quota Behavior:** Deleting a class reduces affected students' scheduled counts; any student whose monthly quota becomes incomplete MUST continue appearing in **Action Center**.

---

### A3. Restore Deleted Classes — Dynamic Action Center Synchronization

Ensure full lifecycle consistency for restoring deleted classes (e.g., accidentally deleting a 5-student batch):

* **On Delete:**
  * The deleted class immediately appears in **Action Center → Deleted Classes** with all students and original metadata intact.
  * All affected students automatically appear in **Action Center** for their missing/incomplete monthly quotas.
* **On Restore:**
  * The original class is fully reinstated with all original students and exact scheduling details (coach, date, time, batch metadata).
  * The restored class is immediately removed from **Action Center → Deleted Classes**.
  * Affected students automatically disappear from **Action Center** once restoration resolves their missing quota (no manual clearing). If a student still has other unresolved quota gaps, retain only their remaining unresolved items.
* **Edge-Case Safety:**
  * Make restore **idempotent** (prevent duplicate/double restoration).
  * Wrap restoration + Action Center/quota recalculation in a **single database transaction**.
  * Explicitly detect and safely handle slot or student conflicts introduced between deletion and restoration rather than silently dropping students or corrupting another class.

---

### A4. Dynamic Schedule, Quota, and Completion Percentage Synchronization

Eliminate stale state and disconnected counters across the entire application. Every mutation—class deletion, class restoration, student deletion, student restoration, and rescheduling—must recalculate derived metrics and immediately synchronize across **all** of the following views **without requiring a hard browser refresh**:

1. Student Timetables
2. Coach Schedules
3. Full Schedule
4. Today Schedule
5. Action Center (quota alerts and attention items)
6. Deleted Classes
7. Student Monthly Quotas
8. Student Schedule Completion Percentages

**Implementation Standard:**

* Derive monthly quotas, completion percentages, and Action Center incomplete-quota lists directly from the live active schedule state (or recompute them transactionally inside the same backend mutation handler).
* Trigger unified frontend state/cache invalidation across all affected queries/stores upon every mutation response (e.g., deleting 1 class from a 100%-complete student immediately drops their scheduled count and completion % everywhere; restoring it immediately returns them to 100% everywhere).

---

### A5. Undo and Restore Functionality (Classes & Students)

Audit and fix all **Undo** and **Restore** mechanisms across every deletion flow:

* **Individual Class Deletion:** Cleanly restorable via both **Undo** and **Action Center → Deleted Classes**.
* **Batch/Group Class Deletion:** Cleanly restorable with all enrolled students and metadata intact.
* **Student Deletion:** Cleanly restorable via soft-delete or reversible snapshot that preserves both the student record and their prior class enrollments/schedule links.
* **Post-Restore Synchronization:** Restoring any class or student must reinstate all associated schedule links without breaking referential integrity, automatically clear any Action Center entries resolved by the restoration, and immediately refresh all pages, timetables, quotas, and completion percentages.

---

## Part B: Dynamic Eligibility Levels & Unified Coach Priority System

### B1. Add / Edit Coach — Settings-Driven Eligibility Levels

* On the **Coaches** page inside the **Add Coach** (and **Edit Coach**) modal/form, include an **Eligibility Criteria / Levels** selector.
* **Dynamic Sync with Settings (Mandatory):** Available levels (e.g., `L1`–`L10`) MUST be loaded dynamically from the application's **Settings** level definitions—never hard-coded.
  * Adding new levels in **Settings** immediately makes them selectable in **Add/Edit Coach** and in the Coach Priority Table.
  * Removing or reducing levels in **Settings** immediately updates the available eligibility options to show only currently active levels.
* Saving a newly created `ACTIVE` `TEACHER` coach with selected eligible levels automatically appends them to the **end** of each selected level's `LevelPriority` list with `default_tier = NORMAL`, without disturbing any existing coach's rank.

### B2. Coach Priority System Architecture (Single Source of Truth)

Build a unified **Coach Priority System** integrated directly into the **Coaches** page and scheduling engine. The foundational design rule is that **there is exactly one ranking function (`rank_coaches`)**. Every feature that selects, ranks, or suggests a coach—new-student placement, reschedules, makeup/compensation classes, vacant-class takeovers, tournaments, suggestions, admin "who can take this?" lists, and any solver/optimizer—must call `rank_coaches` and order coaches strictly by its output.

#### 1. Data Model (Single Source of Truth)

```text
Level         { name: str (unique), number: int (unique, 1..N) }   # synced dynamically from Settings

Coach         { id: str (stable, upper-case canonical), display_name: str,
                aliases: [str],                                    # e.g., JONATHAN -> JON
                status: ACTIVE | INACTIVE | DEPARTED,
                role: TEACHER | COORDINATOR,
                default_tier: PRIMARY | NORMAL | LAST_RESORT,      # default NORMAL
                tournaments: ALLOWED | ONLY | EXCLUDED,            # default ALLOWED
                tournament_tier?: Tier,                            # used only when kind = TOURNAMENT
                monthly_target_min: int?, monthly_target_max: int?,# soft info only; never blocks
                weekly_hours: { weekday: [ { start, end, daily_max } ] } }  # hard working hours

LevelPriority { level: str, entries: [ { coach_id, tier_override?: Tier } ] }  # ordered list; 1-based position = rank
```

* **Single Storage Rule:** Qualification and priority rank live **only** in `LevelPriority`; a coach is qualified for a level if and only if they appear in that level's list—never store a duplicate `levels_handled` copy or hard-coded matrix (derive display views on read).
* **Tier Replaces Special Lists:** Never hard-code "bottom", "lowest-priority", or "substitute" coach lists or parse free-text notes; use `effective_tier = tier_override ?? default_tier` (or `tournament_tier ?? tier_override ?? default_tier` for tournaments).
* **Canonical ID Resolution at the Edge:** Normalize every external/UI/import coach name via `canonical_coach_id(name)` (trim, upper-case, resolve aliases); compare only canonical IDs internally.
* **Departed & Coordinator Filtering:** Remove `DEPARTED` coaches from every `LevelPriority` list on load/save, and reject adding any `COORDINATOR` to a `LevelPriority` list with a clear validation message.

#### 2. Pure Ranking Function

Implement `rank_coaches(request: RankRequest, ctx: ScheduleContext) -> RankResult` as a **pure, deterministic, side-effect-free** function with zero database calls inside it. Build `ScheduleContext` once per run (indexing `(coach_id, date) -> sorted [(start, end, class_id)]`, `coach_id -> month_load`, level numbers, and priority positions) so ranking runs in $O(C \times k)$ time and updates in place on placement/rollback.

```text
RankRequest {
  levels: [str]              # levels of every student in the class (1 or more)
  date: date, start_min: int, duration_min: int
  kind: REGULAR | TOURNAMENT | MAKEUP | VACANT_TAKEOVER
  student_id?: str           # provides continuity coach
  exclude_class_ids: [str]   # classes being moved/reassigned, excluded from busy/cap checks
}
RankResult {
  ranked:   [ { coach_id, tier, rank, load, continuity: bool, sort_key: tuple, reason: str } ]
  blocked:  [ { coach_id, rule: str, reason: str } ]
  chosen:   coach_id | None
  why_none: str | None
}
```

#### 3. Step 1 — Hard Filters (Applied in Order; First Failing Rule Recorded in `blocked`)

| # | Rule ID | Filtered Out When |
| --- | --- | --- |
| H1 | `NOT_ACTIVE` | `status != ACTIVE` (departed and inactive never appear in `ranked`) |
| H2 | `COORDINATOR` | `role == COORDINATOR` and `kind != TOURNAMENT` |
| H3 | `NOT_QUALIFIED` | Coach is missing from the `LevelPriority` list of **any** level in `request.levels` (skipped when `kind == TOURNAMENT`) |
| H4 | `TOURNAMENT_EXCLUDED` | (`kind == TOURNAMENT` and `tournaments == EXCLUDED`) OR (`kind != TOURNAMENT` and `tournaments == ONLY`) |
| H5 | `OUTSIDE_HOURS` | `[start, start + duration)` is not fully contained inside one of the coach's windows for that weekday |
| H6 | `DAILY_CAP` | Classes on that date (excluding `exclude_class_ids`) $\ge$ that window's `daily_max` |
| H7 | `OVERLAP` | Any other class for that coach on that date overlaps `[start, start + duration)` using **interval overlap** (e.g., 4:00 and 4:30 collide for 60-min classes) |

*Note: Monthly min/max targets are **soft** and NEVER act as a hard filter; over-target coaches remain eligible and are annotated as informational in `reason`.*

#### 4. Step 2 — Fixed 8-Key Sort Order (Lower Sorts First)

```text
sort_key = (
  K1  continuity    : 0 if coach is student's current or preferred coach (configurable via continuity_beats_tier: true), else 1
  K2  tier          : PRIMARY=0, NORMAL=1, LAST_RESORT=2 (effective tier for the ranking level)
  K3  rank          : 1-based position in the ranking level's LevelPriority list
  K4  under_target  : 0 if load < monthly_target_min (or below config light_coach_monthly_classes, default 5), else 1
  K5  over_target   : 0 if monthly_target_max is unset or load < max, else 1
  K6  load          : total classes this month (fewer first)
  K7  last_assigned : timestamp when coach was last assigned a NEW class by the engine (older first; never = oldest)
  K8  coach_id      : final deterministic tie-breaker only
)
```

* **Mixed-Level Ranking:** Use the **highest level number** among `request.levels` for K2/K3 (never alphabetical or summed ranks).
* **Explainability:** Populate a clear one-line `reason` on every ranked coach (e.g., `"COACH_B: rank 2 for Level 7, normal tier, 14 classes this month (target 20–30)"`) and a per-rule summary in `why_none` when `ranked` is empty (e.g., `"No coach free: 2 already teaching at 5 PM, 1 outside hours, 1 not qualified"`).
* **Solver / Plan Scoring Integration:** Do not invent custom weights; derive cost strictly as `coach_cost = (0-based index in rank_coaches(...).ranked) * step` with no arbitrary rank cap (such as capping at 10 or 12) so lower-ranked coaches remain strictly ordered.

#### 5. Admin Coach Priority Table UI (on the Coaches Page) & Operations

Add a **Coach Priority Table** management interface directly on the **Coaches** page supporting these validated operations (each writing an audit log entry recording `who`, `when`, `level`, and `before -> after`):

* **`move(level, coach, up/down/to_position)`:** Reorders only that level with contiguous `1..n` ranks and no gaps/duplicates.
* **`add(level, coach, position=last)`:** Qualifies coach for that level; rejects coordinators, departed coaches, and duplicates.
* **`remove(level, coach)`:** Disqualifies coach from that level. **Never silently deletes or moves existing classes**—instead flags affected future classes as `COACH_NOT_QUALIFIED`, runs `rank_coaches` with `exclude_class_ids=[that_class]`, and surfaces them for admin approval.
* **`set_tier(coach, tier)` / `set_tier_override(level, coach, tier)`:** Adjusts tier band without altering list position.
* **Coach Departure:** Sets `status = DEPARTED`, strips coach from all `LevelPriority` lists, flags future classes as needing a coach, and retains past history.
* **Alias / Rename:** Adds alias while preserving the immutable canonical `coach_id`.

#### 6. Mandatory Edge Cases & Pitfalls to Avoid

* **Empty level list:** Return `chosen = None` and `why_none = "No active coach is listed for <level>"`; never fall back to an unqualified coach.
* **Multi-date takeovers:** Call `rank_coaches` per date; sort coaches by `(free on all dates first, count of free dates descending, first date's sort_key)` and report exact blocked dates/reasons per coach.
* **Tournaments:** Rank tournament-eligible coordinators first (by configured order & daily limits), followed by eligible teachers using best (lowest) rank across tournament levels; skip H3, preserve `LAST_RESORT`.
* **Preferred coach unavailable/unqualified:** Ignore continuity for that coach, record them in `blocked` with reason, and continue ranking.
* **Inactive coach:** Retain their position in `LevelPriority` while filtering via H1 so reactivation restores their exact rank.
* **Duplicate entries on import:** Refuse on save; keep first occurrence and log warning on load.
* **Strict Pitfalls Prohibited:** No parallel/independent sorting logic in other screens, no inconsistent sentinel ranks (99 vs 999), no prefix-based level matching (e.g. `"Level 1"` matching `"Level 10"`), no raw-name string comparisons, and no alphabetical tie-breaking before `last_assigned`.

---

## Part C: Platform Feature & UI/UX Enhancements

### C1. Auto-Calculate End Time (+1 Hour) for Student & Coach Time Windows

* On the **Students** page (**Add Student** / **Edit Student** time-window inputs) AND the **Coaches** page (**Add Coach** / **Edit Coach** availability/time-window inputs):
  * Whenever the user selects or changes a **"From" / Start Time** (e.g., `5:00 PM`), the paired **"To" / End Time** field MUST **automatically calculate and populate to exactly +1 hour** (e.g., `6:00 PM`).
  * Ensure clean handling of hour rollovers (e.g., `11:00 AM -> 12:00 PM`, `11:30 AM -> 12:30 PM`, `5:30 PM -> 6:30 PM`) while still allowing manual user edits to the End Time afterward.
  * Implement this via a shared reusable time-window input helper/hook so both Students and Coaches behave identically.

### C2. Fees Page — Monthly & Yearly Total Collection Summary

* On the **Fees** page, compute and display a clear summary footer at the bottom of the student fees table showing:
  * **Monthly Total Amount:** Total fees collected for the currently selected month across all listed students (e.g., December total).
  * **Yearly Total Amount:** Cumulative total fees collected for the selected year.
* This calculation MUST work dynamically for **every month** selectable on the Fees page (not hard-coded to a single month) and immediately update whenever fee records are added, updated, deleted, or switched across months/years.

### C3. Remove "Scheduling Rules" Box Outside Overview & Redesign Account Types Box

* **Scheduling Rules Box / Table Cleanup:**
  * **KEEP** the Scheduling Rules box/table **ONLY** on the **Overview** page.
  * **REMOVE** it completely from all of the following pages and sub-views:
    * **Coaches** page (including **Current Active**, **Past Active**, and **All Coaches** sub-views)
    * **Classes** page
    * **Admin** page
    * **Archive** page
* **Compact Redesign of "What Each Account Type Can Do" Card:**
  * Locate the permissions description box listing `Coach`, `Admin`, `Super Admin`, `Admin + Coach`, and `Super Admin + Coach` (currently rendered on both the **Coaches** and **Admin** pages).
  * Redesign it into a **single shared, compact, visually polished component**—for example, a sleek collapsible/expandable summary bar or compact horizontal pill/badge strip with concise role summaries and subtle icons—so it occupies minimal vertical space while looking crisp and professional on both pages.

### C4. Move "Coach Workload" Subpage from Schedule Page to Coaches Page

* Remove the **Coach Workload** subpage/tab from the **Schedule** page navigation.
* Move and integrate it into the **Coaches** page as a dedicated subpage/tab titled **Coach Work** (alongside the existing Coaches subpages).
* Update all internal routes, navigation links, breadcrumbs, and active-tab states so there are no dead links or duplicate entries, and ensure all Coach Workload metrics stay dynamically synchronized with schedule mutations.

### C5. Unified Clickable Coach Profile (Parity with Student Profile)

* Make coach names/rows/cards **clickable across the entire application** (Full Schedule, Today Schedule, Coaches list, Coach Work, Classes, Action Center, etc.), matching the exact global click-to-open UX of **Student Profiles**.
* Clicking any coach opens a comprehensive **Coach Profile** view displaying:
  1. **Coach Overview & Priority Metadata:** Status, role, tier, Settings-synced eligible levels & priority ranks, weekly working hours, and monthly load vs. soft targets.
  2. **Classes, Batches & Students Taught:** Complete list of classes the coach takes, displaying each batch/class name, type, level, schedule day/time, and the enrolled students (with clickable links that navigate to each student's profile).
  3. **Integrated Coach Attendance:** Pull and display the coach's attendance records from the Coaches page's attendance system directly inside the Coach Profile—showing summary KPIs (**Present**, **Absent**, attendance rate/totals) plus a clean attendance history list/breakdown.

---

## Phase 2: Verification & Acceptance Tests

Implement and execute automated and/or end-to-end verification covering **all** scenarios below, confirming zero regressions in existing scheduling features:

### 1. Data-Integrity, Rescheduling, Deletion, Restore & Sync Tests (Part A)

1. **Reschedule Individual → Existing Batch:** Move Student A from a 1-student class (9:00–10:00 AM) into existing 3-student Batch B (11:00 AM–12:00 PM). Assert original 9:00–10:00 AM class is cancelled; Batch B retains its exact ID/type and now has 4 students; no new individual class is created; all 8 views/metrics update immediately without reload.
2. **Reschedule Multi-Student Class → Existing Batch:** Move 1 student from a 3-student class into an existing 4-student batch. Assert source stays active with 2 students; destination stays intact with 5 students; quotas and schedules stay synced.
3. **Delete 5-Student Batch → Action Center → Restore:** Delete a 5-student batch where all 5 students are at 100% completion. Assert on delete: batch appears in Deleted Classes with all 5 students; all 5 students appear in Action Center with decreased completion % and missing quota; batch disappears from all schedule views. Assert on restore: batch returns everywhere with all 5 students; batch disappears from Deleted Classes; all 5 students auto-clear from Action Center and return to 100%.
4. **Individual Class Delete & Undo/Restore:** Delete a 1-student class → verify Deleted Classes entry + quota/% drop → restore via both Undo and Deleted Classes → verify idempotency, full restoration, and Action Center auto-clearance.
5. **Student Delete & Undo/Restore:** Delete a student with active scheduled classes → trigger Undo/Restore → verify student record, class enrollments, schedules, quotas, completion %, and Action Center state restore consistently.

### 2. Coach Priority System Acceptance Tests (Part B — All 22 Required)

| # | Given | Expected Result |
| --- | --- | --- |
| T1 | Level 1, all coaches free, no continuity | `chosen` = first `ACTIVE` non-`LAST_RESORT` coach in Level 1 |
| T2 | First coach teaches at 4:30; request is 4:00 (60 min) | First coach in `blocked` (`OVERLAP`); second coach chosen |
| T3 | First coach at `daily_max` | Blocked `DAILY_CAP`; next coach chosen |
| T4 | Request outside every coach's hours | `chosen = None`; `why_none` counts `OUTSIDE_HOURS` |
| T5 | Rank 1 coach has `LAST_RESORT` tier | Chosen only when all `PRIMARY`/`NORMAL` coaches are blocked |
| T6 | Student's continuity coach is rank 3 and free | Continuity coach chosen (`K1`) |
| T7 | Continuity coach is no longer qualified | Not chosen; listed in `blocked` with `NOT_QUALIFIED` |
| T8 | Mixed class (Level 4 + Level 7) | Only coaches in both lists eligible; sorted by Level 7 priority |
| T9 | Coordinator on regular class vs. tournament | Blocked `COORDINATOR` for regular; ranked first for tournament |
| T10 | Departed coach in imported list | Stripped on load; never appears in `ranked` or `blocked` |
| T11 | Input alias `"Jonathan"` vs. existing class under `"JON"` | Blocked `OVERLAP` via canonical ID resolution |
| T12 | Over-monthly-max coach is only free qualified coach | Still chosen; `reason` notes over monthly target (info only) |
| T13 | Two coaches tied on `K1`–`K6` | Older `last_assigned` wins; flips after re-assignment |
| T14 | Same request run twice on same `ScheduleContext` | Identical `ranked` output (determinism) |
| T15 | Placement, suggestion, makeup, takeover, admin list for same class | Identical coach ordering everywhere |
| T16 | Admin moves coach up 1 slot in Level 2 | Only Level 2 changes; contiguous ranks `1..n` |
| T17 | Admin removes coach with 3 future classes from a level | Classes untouched; 3 `COACH_NOT_QUALIFIED` items returned |
| T18 | New coach onboarded with Level 1 & Level 2 | Appended last in both as `NORMAL`; existing ranks intact |
| T19 | Admin tries adding coordinator to a level | Rejected with clear error message |
| T20 | 4-date takeover; Coach A free 4/4, Coach B free 3/4 (higher rank) | Coach A first; Coach B lists exact blocked date & reason |
| T21 | Level with empty priority list | `chosen = None`, `why_none = "No active coach is listed for <level>"` |
| T22 | Codebase grep check | No module outside `rank_coaches` reads `LevelPriority` positions to sort coaches |

### 3. Feature & UI Enhancement Tests (Part C)

1. **Auto +1 Hour Time Windows:** Selecting `5:00 PM` in From Time auto-sets To Time to `6:00 PM` on both Add/Edit Student and Add/Edit Coach forms.
2. **Dynamic Eligibility Levels:** Adding a new level (e.g., `L11`) or removing a level in Settings immediately updates the Add/Edit Coach eligibility selector and Coach Priority Table.
3. **Fees Totals:** Switching across multiple months displays accurate Monthly Total and Yearly Total at the bottom of the student fees list and recalculates immediately on fee edits.
4. **Layout Cleanup:** Confirm Scheduling Rules box renders **only** on Overview and is absent from Coaches (Current Active, Past Active, All Coaches), Classes, Admin, and Archive; confirm compact Account Types box renders cleanly on both Coaches and Admin pages.
5. **Coach Work Tab Relocation:** Confirm Coach Workload is removed from Schedule page and fully functional under **Coaches → Coach Work**.
6. **Global Coach Profile:** Clicking any coach from any page opens their Coach Profile showing accurate classes, batches, enrolled students, and integrated Present/Absent attendance records.

---

## Required Output Upon Completion

1. **Root-Cause Audit Summary:** Concise breakdown of every bug/gap identified in Phase 0.
2. **Modified & Created Files:** Full list of backend and frontend files changed, with a brief summary of each change.
3. **Verification Report:** Pass/fail results for all Part A (5 tests), Part B (`T1`–`T22`), and Part C (6 tests) acceptance criteria confirming zero regressions.

# Scheduling Engine Optimization, Priority Coach Ownership, Vacant Batch Packing & UI Cleanup

> **Repo conventions:** Before making any changes, follow `CLAUDE.md` (read-only `legacy/`, token-based styling in `web/src/styles/tokens.css`, server/RLS enforcement, audit rows, offline/scheduler tests, and never touch live data).

Inspect this codebase and fix the scheduling engine, coach utilization, priority-coach assignment, vacant-batch packing, and UI issues below. Do not break existing working features, attendance tracking, or hard scheduling constraints (level eligibility, batch rules, coach hours, daily caps, zero double-booking).

---

## Step 0: Audit First (Before Changing Any Code)

Inspect the actual codebase and current schedule data, then briefly report:

1. How the current Build pipeline works (step-by-step from loading coaches/students/batches to saving classes).
2. Exact root causes for why:
   - Newly added coaches receive 0 classes and are ignored by the engine and Coach Workload.
   - Overall coach utilization is stuck under 35% (and drops off at 50–60% without looping back to unused slots).
   - The Priority Coach rule fails and scatters students across random coaches.
   - 60–70% of batches remain vacant (only ~25–30% filled) because new slots keep getting created instead of filling existing batches.
3. Every file that currently renders a Build / Build Schedule button.

---

## Step 1: Required Fixes (Implement in Exact Order)

### 1. Detect & Use ALL Active Coaches (Fix Ignored New Coaches)

- Trace the full pipeline from `Add Coach` → `Database/Settings` → `Priority Table` → `Scheduling Engine` → `Coach Workload`.
- Fix whatever causes newly added coaches (even when all levels, batch eligibility, and preference times are configured) to get 0 classes (e.g., hard-coded coach lists, missing priority-table registration, missing default status/tier/caps, mismatched time formats, or stale caches).
- **Rule:** Whenever 1 or N new active coaches exist, the engine MUST read all of their preference/availability slots and eligible levels and actively use them to schedule students and resolve Action Center gaps.

### 2. Enforce the Strict "Priority Coach" Rule (No Slot Fragmentation)

Fix the broken Priority Coach logic with these exact rules:

- **One Coach Owns a Student's Schedule (Core Rule):**
  - When assigning a student, search all eligible coaches (existing + newly added) to find a coach who can cover 100% of that student's monthly quota within their preference times.
  - If a coach takes a student, that coach is the student's Priority Coach and must take ALL of that student's classes wherever possible.
- **STRICT ANTI-FRAGMENTATION RULE (Critical):**
  - NEVER slice up one coach's time slots and scatter them across different students/batches in a level (e.g., giving Coach A 2 classes of Student 1, 2 classes of Student 2, 2 classes of Student 3). That destroys coach continuity so no student has a real Priority Coach.
  - Commit a coach's recurring slots to fully own a cohesive set of students/batches first.
- **Minor-Gap Makeup Fallback (1–3 Remaining Classes Only):**
  - If no single coach can cover 100% of a student's monthly quota, assign the eligible coach who covers the highest share (e.g., 7–9 out of 10 classes) as the student's Priority Coach.
  - Use 1–2 other eligible, clash-free coaches only to cover the remaining 1–3 leftover/makeup classes so the student still hits 100% monthly quota.
  - Never reject a high-coverage coach (e.g., 8/10 classes) just because 2 classes need a cover coach.

### 3. Fill Existing Vacant Batches First (Strict Packing Policy)

- **Stage 1 — Pack Existing Vacant Batches (Always First):**
  - Before opening any new class or time slot for a Group or Squad student, scan all existing active batches matching the student's level, batch type (Group vs. Squad; keep Individual students isolated), open seat capacity, and overlapping availability.
  - Prefer filling the most-populated non-full compatible batch first (best-fit packing) while preserving the student's Priority Coach continuity.
- **Stage 2 — Open New Slot (Fallback Only):**
  - Create a new batch/slot only when zero existing compatible vacant batches can take the student.
  - Add a vacant-batch consolidation pass during schedule builds to merge fragmented low-occupancy batches of the same level/type/time wherever rules allow.

### 4. Optimize Coach Utilization (Fix <35% → 80% / 90% / 100% Waves)

Current utilization (<35% overall, or stopping at 50–60% per coach and moving on forever) is unacceptable. Replace the premature stop/under-utilization logic with a multi-wave utilization optimizer (strictly honoring level eligibility, batch rules, coach hours, daily caps, and zero overlaps):

- **Compute Utilization Accurately:** `assigned_slots / total_available_preference_slots * 100%`.
- **Wave 1 — 80% Minimum Baseline:**
  - Actively schedule eligible coaches up to 80% utilization before penalizing them for load or walking away from their open slots.
  - Do not dump 100% onto one coach while other eligible coaches sit idle—bring eligible coaches up across the 80% wave cleanly.
- **Wave 2 — Controlled Step-Up (80% → 90%):**
  - Once eligible coaches hit 80%, loop back to them in priority order and step them up in +5% to +10% increments until eligible coaches reach 90%.
- **Wave 3 — Overflow to 100%:**
  - Once eligible coaches reach 90% (or when only one eligible coach fits a needed student slot), return and use their remaining capacity up to 100% instead of leaving students unscheduled.
- **No Wasted Capacity Invariant:** Never finish a build with unscheduled students or open quota gaps while an eligible coach still has matching, conflict-free available slots.

### 5. Apply These Exact Rules System-Wide (Shared Engine Logic)

Do not fix this only for the initial monthly build. Ensure the exact same shared engine/ranking/packing logic drives every scheduling workflow in the app:

- Full Schedule / Engine Builds
- Action Center (gap resolution & coach recommendations)
- Vacant Batches (filling open seats first)
- Compensation Classes (respecting Priority Coach first, then best eligible cover coach)
- Holiday Schedules & Rescheduling (using all active coaches, vacant batches, and full available slots)

### 6. UI Fixes: Coach Workload Uniform Color + Single Centralized Build Button

- **Coach Workload Page — Uniform Color:**
  - Currently, the Coach Workload page renders different colors across coaches/bars.
  - Change it so all coaches use ONE consistent, uniform color (clean, cohesive styling across every coach row/bar/card, while keeping utilization numbers and percentages crystal clear).
- **Centralize the Build Button to ONE Fixed Place:**
  - Remove every duplicate Build / Build Schedule button from all secondary pages, tabs, and toolbars.
  - Keep exactly ONE authoritative Build Schedule button in one fixed primary control location.
  - Wrap it with a simple confirmation modal (showing target month + brief summary) to prevent accidental clicks.

---

## Step 2: Mandatory Verification & Output Report

Run tests and a dry-run build on the current project dataset, then report:

1. **Before vs. After Explanation:** Concise explanation of how the Build engine worked before vs. after.
2. **Root-Cause List:** Exact technical cause found for each bug.
3. **Before vs. After Metrics Table:**
   - Newly added coaches assigned (before vs. after — verify zero eligible new coaches stuck at 0)
   - Overall & per-coach utilization % (before <35% vs. after 80%+ wave targets)
   - Vacant batch count & average batch fill % (before ~25–30% vs. after)
   - % of students with a single Priority Coach covering all (or majority + 1–3 makeup) classes (before vs. after)
   - Student monthly quota fulfillment % (before vs. after)
   - Build button locations removed vs. the single location retained
4. **Checklist Pass/Fail:**
   - [ ] New coaches automatically picked up and utilized
   - [ ] Priority Coach continuity enforced with zero random slot fragmentation
   - [ ] Existing vacant batches packed before creating new slots
   - [ ] Shared rules verified across Schedule, Action Center, Vacant Batches, Compensation, and Holiday Schedules
   - [ ] Coach Workload displays one uniform color for all coaches
   - [ ] Grep confirms only ONE Build Schedule button exists (with confirmation modal)
   - [ ] Zero regressions: no double-bookings, no unqualified level assignments, no out-of-hours placements, batch limits intact
5. **Modified Files:** Exact list of backend and frontend files changed with a 1-line summary per file.

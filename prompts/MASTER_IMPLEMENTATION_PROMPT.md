# Master Implementation Prompt: Coach UI Fixes, Break Handover System, Real-Time Attendance Sync, Neon Operational Visualizations & Global Refresh Fix

(Owner, 2026-12-15. Saved from the chat message.)

## Core Execution Rules & Guardrails
- Execute Parts 1–9 in strict order so shared utilities, colour scales, data models and reusable visualization components exist before dependent pages use them.
- Do NOT alter or break existing core scheduling engine logic or corrupt historical schedules, monthly quotas or attendance records.
- Scenario-agnostic: never hardcode class counts, batch capacities or coach splits — everything is computed from live data for any number of classes (0, 1, 5, 20, 50+) and any split.
- Clarification rule (1.1): if it is ambiguous which overview box is duplicated, inspect the code and ask the owner before deleting it.

## Part 1: Coach UI cleanup, compact modals, level labels
1.1 The Coaches Overview summary/rules box appears ONLY on the Coaches Overview page; removed everywhere else. Any doubt → ask first.
1.2 Add New Coach modal: compact, inside the viewport (max-width, max-h-[85vh], compact grid, sticky header and footer, internal scroll). Audit every other modal, drawer and popup and apply the same fix where clipping or overflow occurs.
1.3 Eligible levels (badges, multi-selects, profiles): L1 … L10. Coach Priority page: code + name ("L1 - Chess Explorer") for all levels.

## Part 2: Colour scales and reusable visualization components
2.1 Scale A — coach compatibility (loader, donut, scores) AND all coach attendance percentages (regular and cover):
  >100 sky blue · 96–100 light green · 90–95 dark green · 71–89 blue · 50–70 yellow/sandal · 21–49 orange/deep amber · 0–20 red.
2.2 Scale B — dark-mode neon palettes:
  - Vacant Batches (green & blue ONLY): open #2EE59D · filled #38BDF8 · track rgba(56,189,248,.12)
  - Schedule Issues, by scheduled fulfillment %: 90–100 #34D399 · 70–89 #818CF8 · 45–69 #FBBF24 · 20–44 #FB923C · 0–19 #F43F5E · missing track rgba(244,63,94,.16)
  - Absence / On-hold: recovered #A78BFA · pending #FDBA74 · track rgba(167,139,250,.14)
2.3 Components: `CoachCompatibilityVisualizer` (determinate linear bar 0→100 % in live Scale A colours, then a radial donut gauge with exact counts and %); `OperationalDonutChart` (compact + summary sizes, hover tooltips, centre metric, subtext fraction, zero/edge guards — never NaN% or Infinity%).

## Part 3: Data model and leave/break modes
3.1 Mode A (break): coach + start–end date; fetch all classes inside; reassigning changes the coach ONLY inside the window.
3.2 Mode B (1–2 day short leave): no formal break needed; change the coach on individual classes while the coach stays Active; never the recurring schedule.
3.3 On every covered session: original_coach_id, assigned/cover_coach_id, is_cover_class true, leave_type break|short_leave, preference_override_reason (nullable).

## Part 4: Break Handover Workspace and compatibility checker
4.1 Path A — new coach: directly assign all break classes; still run the preference-time check.
4.2 Path B — existing coach: own classes first; any time overlap with an own class is a hard blocker. Left: break classes pool (Unassigned / Matched / Assigned). Right: click coaches to test; keep tested scores for comparison. Two stages: bar 0→100 %, then donut with match % and exact breakdown (17 Takeable / 3 Clashing), Scale A.
4.3 Preference-time mismatch = soft warning "Violates Coach Preference Time" + required override reason; NEVER changes the saved preference time.

## Part 5: Request sharing, flexible assignment, remaining classes
5.1 "Copy Schedule Request": ONLY Date, Day, Time, Batch Type (Individual (1-to-1), Squad, Group). NEVER student names or contacts.
5.2 Select All & assign, or tick a subset and Assign Selected; unticked classes stay in Remaining.
5.3 Remaining Classes: Date, Day, Time, Batch Type, Level, Students (admin view). Suggest only strictly level-eligible AND clash-free coaches (own + already-assigned covers); preference mismatch stays a soft warning. Direct or manual assignment per class. None → "No eligible coach available for this class (running out of coaches)."

## Part 6: Approver, coach attendance, workload
6.1 Original coach: hidden from the Attendance Approver for those sessions; Coach Attendance records Absent (Break) / Absent (Leave), zero credit.
6.2 Cover coach: appears on the Approver. Three metrics on Coach Attendance and Coach Workload: Absolute (own priority classes only, Scale A); +N Additional / Cover Classes (expandable: dates, times, batch types, original coach); Total % = (own taken + additional) / monthly baseline (1st of month) × 100, large and bold in Scale A (sky blue >100), with "87 / 70 classes" below.

## Part 7: Operational neon donuts (Scale B + OperationalDonutChart)
- Vacant Batches (standard + advanced): compact donut per card (open vs filled; centre "7 free" or "88% open"; "1 enrolled · 7 open / 8 seats"); Vacant Capacity Summary donut on top.
- Schedule Issues (standard + advanced / more details): compact donut per issue card, colour by scheduled/target %, centre "60%", "3/5 · 2 missing", never crowding warning boxes or links; Schedule Fulfillment Summary donut on top; the expanded More details shows the donut and legend.
- Absence / On-hold: violet + peach recovery donut, recovered vs pending.
- Explicit exclusion: NOT on Holiday Compensation.

## Part 8: Refresh, real-time sync, bug sweep
8.1 Every Refresh button: a genuine fresh fetch (bypassing caches), spinning icon, guard against rapid clicks, updates lists/counts/badges/donuts in place, error toast on failure.
8.2 Every hand-over, selective assignment, short-leave edit, attendance approval, vacant-batch placement and schedule-issue fix shows at once, without manual refresh, on: Day/Week/Month schedulers, Approver, Coach Attendance, Coach Workload, Schedule Issues, Vacant Batches, Absence/On-hold, Advanced / More details.
8.3 Bug sweep in the touched modules only: guard chart maths (zero denominators, negatives, nulls); dark-mode contrast, tooltips, wrapping, no overlapping text; no console errors, unhandled rejections or dead links/buttons. No engine logic changes.

## Part 9: Verification checklist
1. Overview box only on Coaches Overview; Add New Coach and all modals fit the viewport.
2. Eligible levels L1–L10; Coach Priority "L1 - Chess Explorer".
3. Compatibility check animates 0→100 %, donut in Scale A, blocks own-class clashes, Select All and selective checkboxes for any split.
4. Preference overrides need a reason and never modify the saved preference time.
5. Copy request hides all student names; only Date, Day, Time, Batch Type.
6. Remaining Classes suggest only level-eligible clash-free coaches, or the "running out of coaches" message.
7. 1–2 day explicit overrides work without a break duration.
8. Break coaches hidden from the Approver and logged Absent (Break)/(Leave); cover coaches appear; Absolute stays own-only; +N Additional; Total % in Scale A with taken / baseline below.
9. Neon donuts on Vacant Batches, Schedule Issues, Absence/On-hold and Advanced / More details; Holiday Compensation untouched.
10. Every Refresh button spins, fetches live data and updates counts and charts with no console errors; core scheduling logic intact.

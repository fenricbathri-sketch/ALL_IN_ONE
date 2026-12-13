# 11 — Data integrity, one coach ranking, Coach priority, UI upgrades

Source: `MASTER_ENGINEERING_PROMPT.md` (Parts A, B, C). Plan and results: `docs/fixes/PLAN_MASTER_2026-12-13.md`.
Audit before the work: `docs/fixes/PHASE0_AUDIT_2026-12-13.md`. Decisions: `docs/DECISIONS.md` (entries dated 2026-12-13).
Migrations (applied 2026-12-13): `20261231090000_student_soft_delete`, `20261231100000_sessions_live_counter`,
`20261231110000_coach_priority_table`.

## Part A — data integrity

| Feature | Where | Notes |
|---|---|---|
| One change set = one transaction | `scheduler/app/storage/database.py` `save_exception_records_db` | Records and their audit row commit together; reverts are idempotent. |
| Join an existing batch | Reschedule dialog (join mode), Move student dialog; `/api/v2/reschedule/join` | The batch keeps its id and type; no new 1-on-1 class. |
| Deleted classes | Action Center → Deleted classes; `scheduler/app/engine/deleted_classes.py` | Restored whole, once (a second restore is 409); clashes are named. |
| Student delete is undoable | Students → Deleted tab (Super Admin); `/api/student-trash` | Soft delete: status `past` + `deleted_at`; Restore brings everything back. Force delete stays the only permanent delete. |
| Screens in sync | `sessions` counter in `live_version()` | Today, Coach Today, My schedule and quota views refresh after the re-sync publishes. |

## Part B — coach priority

**One ranking.** `scheduler/app/engine/coach_ranking.py` `rank_coaches` (hard rules H1–H7, sort keys K1–K8) and its
readers are the only code that orders coaches. Every placer, suggestion, solver cost, reschedule grid, vacant-class
takeover and tournament order uses them; `tests/test_rank_wiring.py` T22 fails the build if another module reads a
level list position. Tests T1–T22: `test_rank_coaches.py`, `test_rank_wiring.py`, `web/scripts/db/coachPriority.test.ts`.

**Owner rules (2026-12-13).**
- A priority change only affects NEW placements; existing classes keep their coach.
- The monthly maximum is soft (K5): over-target coaches stay eligible. KPI baseline re-recorded with that rule.

**Coaches → Coach priority** (`/coaches/priority`, Settings PIN, staff only):

| Operation | Server | Effect |
|---|---|---|
| Move up / down / to a place | `POST /api/coach-priority/:level/op` → `coach_priority_op` | One level, ranks stay 1..n, audited before → after. |
| Add (last by default) | same | Refuses duplicates, the coordinator, tournament-only and inactive coaches. |
| Remove | same | Never changes a class. Future classes are returned; the Action Center flags each weekly slot COACH_NOT_QUALIFIED (Decisions) with up to 3 suggested listed coaches. |
| Tier per level / default tier | same / `PATCH /api/coaches/:id/tier` | PRIMARY first, LAST_RESORT last; the rank is kept. |
| Coach left | `POST /api/coaches/:id/depart` → `coach_depart` | Off every list, coaching inactive, `departed_at` stamped, history kept; future classes flagged COACH_INACTIVE. Turning coaching back on clears it. |

Before the migration, move / add / remove fall back to the audited `coach_priority_set`; tiers and departure answer
503 `not_ready`. Eligible levels can also be set from Add / Edit Coach (levels from Settings). Aliases are the
"Other spellings" field of Coach rules.

## Part C — UI

| Item | Where |
|---|---|
| C1 To = From + 1 hour | `endAfterStart` in `shared/academyConfig.ts`, used by `AvailabilityEditor` (students and coaches) |
| C2 Fees totals | Fees page: "Collected (all students)" row per month, monthly and yearly totals (from `fees_summary`) |
| C3 Coach rules on Coaches only | Coaches → Overview; compact account-types card |
| C4 Coach work | `/coaches/work`; `/schedule/workload` redirects |
| C5 Coach profile | `src/features/coaches/CoachPanel.tsx` + `GET /api/coaches/:id/classes` — status, role, tier, levels with place and tier, weekly hours, load vs target, classes with students (clickable), attendance KPIs and history. Staff only; no contact data. |

## Security

All new routes are staff only; Coach priority and departure are behind the Settings PIN
(`scripts/security-offline.ts` checks 5 routes). Coaches never receive the coach profile, the student trash or any
priority data. Every change writes an audit row in the same transaction.

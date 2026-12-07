# Coach Attendance & Tournament Age Segregation — prompt for Claude Code (Group K · Step 13)

Full plan, the owner's brief in full, reuse map, and every decision: **`docs/features/10_coach_attendance_and_age_segregation.md`**.
Read it before phase K1.

**This is built in Clevermate (`ALL_IN_ONE`) only.** Reaches Multi-Branch the normal way after it ships here —
`cd web && npm run sync:clevermate` in the Multi-Branch Clevermate folder (same as every other Clevermate upgrade;
see `COMPENSATION_PROMPT.md`'s own note on this if you need the full mechanism again).

## What to send, phase by phase

Switch the model and effort first, then send the line. Claude stops after every phase and waits for the owner's OK.

| Phase | What it does | Model · effort | Send |
|---|---|---|---|
| K1 | Discovery + Coach Attendance backend | **Opus 5.5 · xhigh** | `Group K: do phase K1 from COACH_AGE_PROMPT.md` |
| K2 | Coach Attendance screens | **Sonnet 5.5 · high** (→ Opus after 2 fails) | `Group K: do phase K2` |
| K3 | Tournament Age Segregation backend | **Opus 5.5 · xhigh** | `Group K: do phase K3` |
| K4 | Tournament Age Segregation screens | **Sonnet 5.5 · high** (→ Opus after 2 fails) | `Group K: do phase K4` |
| K5 | Full verification (every Phase-3 checklist item) | **Opus 5.5 · high** | `Group K: do phase K5` |

**Why xhigh, not max, on K1/K3:** there's no security/data-isolation stake here the way Multi-Branch's RLS or Engine
v2's solver had — but the formulas and date math are exact-or-wrong (clamping, zero-guards, leap-year boundaries,
the exact cutoff-day test), and getting one subtly wrong is easy and costly to miss. xhigh, not a cheaper tier, is
the honest call for the two backend phases; K2/K4 are UI wiring on top of already-correct numbers, where Sonnet is
the honest call.

---

## Instructions for Claude (read first, every session)

1. **Read, in order:** `CLAUDE.md` → the newest section of `docs/PROGRESS.md` →
   `docs/features/10_coach_attendance_and_age_segregation.md` (all of it — §1 names every existing file to reuse) →
   `docs/features/01_contacts.md` (where `date_of_birth` already lives) → `docs/features/05_absence_and_holidays.md`
   (`is_compensation`, the pattern `class_origin` reuses) → `docs/features/08_student_profile_and_syllabus.md` (the
   UI components K2 reuses). Read only the application code the current phase needs.
2. **Before K1's code:** list what exists (10 §1's table is the starting point — confirm it against the real files:
   tech stack, routing, DB/ORM, the Coach Login view's exact fields, the Student Attendance view). This folds in the
   owner's "Phase 0 discovery" — report it, don't skip it, just don't treat it as its own separate stop.
3. **Say which model and effort the table recommends.** If the owner is on a different one, wait for them to switch.
4. **Reuse first:**
   - `date_of_birth` comes from `student_contacts` / `staff_contacts` — never a second DOB field.
   - `class_origin = EXTRA` reuses `is_compensation` (plus anything else K1's discovery finds that marks a session
     as added after that month's schedule was published) — never a second "is this extra" flag.
   - Class-type names (`Group`/`Squad`/`Individual`) come from Academy Configuration, live — never hardcoded.
   - K2's layout and drawer reuse `StudentProfilePage.tsx`'s existing components — don't invent a second visual
     language for the same job.
5. **No guessed business rules.** 10 §3 has the defaults (CQ1–CQ5); anything not covered there gets a sensible
   default written to `docs/OPEN_QUESTIONS.md` and building continues.
6. **Non-negotiable correctness rules, every phase:**
   - `Attendance_Pct` is always clamped to `[0, 100]` and shows `N/A` (never `0%`) when `S_reg == 0`.
   - Extra classes never push the percentage above 100% and never mask a regular absence.
   - A student's absence never auto-sets the coach to `ABSENT` — only ever `PENDING` with a hint, until an admin
     confirms; once `ADMIN_VERIFIED`, no background sync overwrites it.
   - A past month's stored `coach_attendance_records` rows are never recalculated or rewritten by a later schedule
     change — read historical months straight from the snapshot.
   - No calculated age is ever stored as a column — it's computed live, every time, from `date_of_birth`.
   - Dates are parsed as calendar `YYYY-MM-DD`, never run through a UTC-midnight `Date` conversion (the IST
     drift the brief warns about).
   - Tournament Age Segregation shows DOB directly, so it sits behind the Contacts PIN when that lock is ON (10 §1,
     §3 CQ1) and is never reachable by a coach's token.
7. **Safety, every phase:**
   - Additive migrations only — no drops, no renames.
   - `.env` is never touched. No `git push` unless the owner asks.
   - Existing student scheduling, coach allocation/qualification, student login, and coach login are untouched.
   - Never run anything against the live Supabase project — local Postgres or a data copy only.
8. **Checks at the end of every phase:** `npm run lint`, `npm run build`, `npm run test:offline`,
   `npm run test:security`, scheduler pytest, `npm run check:integrity`.
9. **Report and stop.** At the top of `docs/PROGRESS.md`, write "Group K — phase Kx": files changed; tests added and
   suite totals; what the owner should click to see it; questions; next: "switch to <model> · <effort>, then send
   `Group K: do phase K(x+1)`." Update `FEATURE_MAP.md` (next free section letter), `DECISIONS.md`, and
   `SECURITY_MATRIX.md` for any new route. Add `prompt.md` requirement + Build-order + Group-table rows the way
   requirements 17–19 were added — **check the current next-free requirement number / Step / Group letter first**,
   don't assume K/13/20, confirm against the live files (Group J may have already taken some of these). Commit only
   when the owner asks. Add one line to the Progress log below.

---

## Phase prompts (follow the matching section of 10)

- **K1:** the `coach_attendance_records` migration (10 §4's full column list, including every snapshot column and
  the unique constraint on `(coach_id, class_date, start_time, schedule_session_id)`); the service computing
  `S_reg`/`P_reg`/`A_reg`/`U_reg`/`C_reg`/`E_total`/`E_conducted` and the two formulas (10 §4 item 1.4), both
  clamped and zero-guarded; the 4 statuses with the student-absence inference rule (`STUDENT_INFERRED` only ever
  suggests, never forces, and never overrides `ADMIN_VERIFIED`); the admin verify/override endpoint; historical
  immutability (a past month's rows are read, never recomputed, when a later schedule changes).
- **K2:** the Coach Profile page (coach selector, KPI cards, weekly/monthly toggle with quick buttons and a
  historical month picker, the Monthly Performance Summary panel with Week 1–5 breakdown and class-type/level
  distribution); the Slide-Over Drawer (header with period + badges + chips, the 6 filter tabs, each row matching
  Coach Login's exact fields, the inline verify/override action that recalculates and syncs the page live).
- **K3:** the shared `calculateExactAge(dobYmd, referenceDateYmd)` pure function exactly as specified (10 §4 item
  2.2, including the Feb 29 rule); missing/invalid DOB classification; the 24 `Under 7`–`Under 30` categories with
  overlapping eligibility (both the Exact-Date default rule and the optional Calendar-Year/Jan-1 rule); the
  Contacts-PIN gate; live joins to batch/level/coach for the per-category table.
- **K4:** the configuration panel (tournament name, tournament date, cutoff date, eligibility-rule toggle); the KPI
  strip (total students, valid DOB, missing/invalid DOB with its own drawer); the category selector with live
  per-category counts; the per-category table (name, DOB, live age, age on cutoff if different, batch, level, coach,
  eligibility status) with search/filter; everything re-renders live on any DOB/batch/level/coach change and on a
  midnight date rollover while the page is open.
- **K5:** every checkbox in 10 §4's Phase 3 list, run and confirmed — including the exact-boundary test (turning 10
  on the cutoff date vs. the day after) and the Feb 29 case — plus a full regression pass confirming nothing existing
  moved.

---

## Progress log
- (Claude adds one line per phase: date · phase · model used · status · key numbers.)
- 2026-12-07 · K1 · Opus 5.5 · built, waiting for the owner's OK · 1 migration (`coach_attendance_records` + sync / verify / months), 4 Admin-only routes, 30 new tests (10 formula, 9 route, 11 database); offline 49/49 security, 144/144 unit, 312/312 database; scheduler 556/556 (1 skipped); live security + check:integrity not run (live project).
- 2026-12-07 · K2 · Sonnet 5.5 · built, waiting for the owner's OK · Coaches → Coach attendance page + breakdown drawer; EXTRA now follows `is_compensation` (owner); offline 49/49 security, 145/145 unit, 312/312 database; scheduler 556 passed (1 skipped); screens checked on made-up data (desktop + phone); live security + check:integrity not run (live project).
- 2026-12-07 · K3 · Opus 5.5 · built, waiting for the owner's OK · `shared/ageSegregation.ts` (exact age, Under 7–30 overlapping, exact + calendar-year rules, Missing / Invalid DOB), 1 migration (`tournament_age_roster`, a function only), `GET /api/contacts/age-segregation` behind the Contacts PIN, 22 new tests; offline 50/50 security, 161/161 unit, 318/318 database; scheduler 556 passed (1 skipped); live security + check:integrity not run (live project).
- 2026-12-07 · K4 · Sonnet 5.5 · built, waiting for the owner's OK · Records → Tournament ages page (`/age-groups`, Contacts PIN), cutoff pickers, 24 groups, Missing / Invalid DOB → Fix in Contacts; 2 new tests; offline 50/50 security, 163/163 unit, 318/318 database; scheduler 556 passed, 1 skipped; screens checked on made-up data (desktop + phone); live security + check:integrity not run (live project).
- 2026-12-07 · K5 · Opus 5.5 · done, waiting for the owner's OK · every Phase 3 box verified end to end (8 tests, real routes on PGlite, mutation-checked); regression: only additive changes to 2 existing functions; offline 50/50 security, 163/163 unit, 326/326 database; scheduler 556 passed, 1 skipped; live security + check:integrity not run (live project). Group K complete.

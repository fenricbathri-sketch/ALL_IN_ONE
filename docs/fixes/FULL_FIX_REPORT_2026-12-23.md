# Full-project fix: final report (2026-12-23)

The task list is `CLAUDE_CODE_FULL_PROJECT_FIX.md`: 49 tasks plus Addendum CUST-01..10. The evidence for every item (cause, changed
files, tests, what is left) is in `docs/fixes/FULL_FIX_LEDGER_2026-12-23.md`; this file is the summary. **Nothing is committed,
pushed, deployed or applied to a live database.** All checks ran locally: temp SQLite, in-memory PGlite, fakes. None of this is
production verification.

## Every item

| ID | Status | Left open (short; full text in the ledger) |
|---|---|---|
| SCH-01 | fixed + verified | Undo/Versions restore of a set-aside not re-tested (unchanged code path) |
| SCH-02 | fixed + verified | Old live records with no evidence will show as `review` in Build's left list (owner may want to see how many) |
| SCH-03 | fixed + verified (unit + route) | Concurrent acceptance: two previews read the month separately (the second save is not re-checked under a lock; existing behaviour). |
| SCH-04 | fixed + verified (engine + DB parity); golden/KPI NOT yet run | Golden + KPI run 2026-12-23: KPI pass; golden differs only by the SCH-02 field (NEW-01). |
| SCH-05 | investigated: no defect proven; 1 finding open (owner Q127) | Not proven, so not changed: (1) |
| SCH-06 | fixed + verified | Fallback run when every month is protected (`month_runs or [target_dates]`) |
| SCH-07 | fixed + verified (pytest) | Stale acceptance: `class_suggestions.find` already works the chosen suggestion out again against the schedule as it is (unchanged). |
| SCH-08 | fixed + verified (pytest) | Timeouts are simulated by reporting UNKNOWN after a real solve (the stand-in cannot make CP-SAT time out at a chosen pass). |
| SCH-09 | fixed + verified (pytest, PGlite, unit) | Who may press Check again: staff (the same people who can Build, which runs this check itself); the bulk repair stays Super Admin (DECISIONS). |
| SCH-10 | fixed + verified (pytest) | Multi-month runs record nothing per month (unchanged: no month baseline from them). |
| APP-01 | fixed + verified (unit) | No durable offline outbox (decision: unsent work stays in the open form with a clear message; see DECISIONS 2026-12-23). |
| APP-02 | fixed + verified (unit, fake client) | Fake client: the real PostgREST embedded-filter (`!inner` + dot filter) |
| APP-03 | fixed + verified (unit for the gate; pages by reading + lint) | No React/DOM test tooling in this repo (none added: no installs), so the page wiring is checked by reading and in the browser prompt (A → B → A, … |
| APP-04 | fixed + verified (unit, fakes) | `attendance_quota_rows` (per student) |
| APP-05 | fixed + verified (unit) | SQL still rounds to 2 decimals (only reachable without the API). |
| APP-06 | fixed + verified (unit, fakes) | Not proven against real PostgREST (`count` on an RPC, `.range` on a set-returning function); check once on staging. |
| APP-07 | fixed + verified (unit, fake client) | Coach "My requests" also gets oldest-first for pending (harmless). |
| APP-08 | fixed + verified (unit for the paging; wiring by reading + lint) | Not browser-walked (mobile layout and keyboard in the browser prompt) |
| APP-09 | fixed + verified | Not done: a documented split-file workflow (refusing is the safe choice; one academy's file is far below 5,000). |
| APP-10 | fixed + verified (unit) | Other routes keep their own shape checks (not swept); the 62-day maximum is inclusive of 63 calendar days (unchanged) |
| APP-11 | fixed + verified (unit, fake client) | Other `const { data } = … maybeSingle()` reads that ignore errors (accounts.ts:119,125, compensationRequests.ts:79, excelStart.ts:42, … |
| DB-01 | fixed + verified (PGlite) | Not changed: `absence_detect` still opens a case for a listed student who LEFT before the class date (stale list; not refused by any trigger). |
| DB-02 | fixed + verified (PGlite + unit) | Hint is per request: two pending regular classes at 1 remaining are not flagged together (unchanged hint semantics). |
| DB-03 | verified (no defect) + open (owner Q125) | Which number to show during the re-sync window for a break student with bookings: OPEN_QUESTIONS 125. |
| DB-04 | fixed + verified (unit, fakes) | Check is in the server route, not SQL (the bookkeeping RPC has no class time); an attendance submit racing the removal in the same second is not … |
| DB-05 | fixed (2 defects) + verified (unit, fakes); rest verified by reading | UI does not yet show `resync_failed` (Month plans → Retry re-sync is the recovery); compensation/vacant/handover/autoRepair callers still use the … |
| PERF-01 | verified (no defect) + open risk | Open: a restart during a build loses that task (the page says Build again; whether its half-written plan is saved was not traced in this pass). |
| PERF-02 | fixed + verified (unit) | Not timed against a live engine (no live calls in this pass) |
| PERF-03 | verified by reading (no defect proven) | No DOM test tooling in the repo (none installed), so tab sleep and wake and concurrent viewers are left to the browser prompt |
| PERF-04 | partly verified; profiling open | Open (owner): a new profile of large synthetic schools (query count, response bytes, render cost, peak memory) |
| PERF-05 | partly verified; open | Open (owner): API latency, data transferred and resource use were not measured again (no live calls); no hosting-cost promise is made |
| SEC-01 | verified + 1 fixed (with SEC-03) | A role removed in another server instance reaches it within 30 s (by design). |
| SEC-02 | verified (intended behaviour) | What was already on screen stays visible while offline until the next answer (by design) |
| SEC-03 | fixed + verified (unit) | Not browser-walked (multi-tab expiry is in the browser prompt). |
| SEC-04 | partly verified; inventory open | Open: a complete object and permission inventory in migration order (public, scheduler, private schemas, grants, RLS per table) |
| SEC-05 | verified (dispatcher) + partly (handlers) | Open: a handler-level test for every route, generated from `server/routes/index.ts`, was not built |
| SEC-06 | verified for the parts changed + 1 note | Note: `joining_date` reaches the coach for a student who is not allowed into a class yet. |
| SEC-07 | open (not rehearsed) | Open (owner): a restore rehearsal with disposable synthetic source and destination stores (counts, relationships, quotas, fee totals, audit, … |
| SEC-08 | partly verified; open | Open: where those stored worker errors are shown, and whether an upstream error could carry a student value, was not traced with synthetic … |
| SEC-09 | verified + open | Open: the type is the one the browser declares and the bucket checks; the bytes and dimensions of a photo are never checked by the server (the … |
| SEC-10 | verified + 1 fixed (APP-09) | Large stress files not tried (by the task's rule); the `ws._cells` walk depends on openpyxl keeping cells there (read_only=False today; with a … |
| SEC-11 | verified + open (owner) | Open (owner): (1) |
| SEC-12 | verified for this work's changes | Open: a sweep of every sensitive mutation (denials, approvals, role changes, recovery, overrides, publication, undo) |
| SEC-13 | verified (headers) + open (browser) | Open: service-worker update, offline start-up and the public branding exceptions in isolated browser profiles are left to the browser prompt |
| SEC-14 | open (not compared) + 1 note | Note (PERF-01): the scheduler must run as one process (`WEB_CONCURRENCY` unset), or the one-worker queue assumption breaks |
| SEC-15 | verified + 1 fixed (APP-05) + open | Open: a retried "add instalment" after a lost reply records a second instalment (no idempotency key; needs a column + unique index = a new … |
| SEC-16 | verified + fixed (DB-05, SCH-09, PERF-02) | Open: a restart during a build (PERF-01) |
| SEC-17 | open (browser prompt) | Open: sign-in, a protected page, leave and return, role change, account switch, a coach class submission, approver review, payment and logout in … |
| SEC-18 | verified; regenerated at sign-off | Record ownership (a coach's own classes and students), field filtering (coach-safe profile) |
| CUST-01 | fixed + verified (PGlite) | How IDs continue after 999 = owner (OPEN_QUESTIONS 124). |
| CUST-02 | fixed + verified | Members endpoint (`/members`) |
| CUST-03 | fixed + verified | Not changed: in-memory ACTIVE_DATA is updated before the SQLite writes (pre-existing order; a failed student write leaves memory ahead until reload). |
| CUST-04 | fixed + verified (pytest) | Batches already stored with min 0 keep it until edited (then refused with a clear message). |
| CUST-05 | fixed + verified (pytest) | Level mixing rules are the engine's at build (not this editor). |
| CUST-06 | fixed + verified (unit) | Batch names are kept as typed (identity) |
| CUST-07 | fixed + verified (unit) | Engine-written sentences that name levels keep the engine's order. |
| CUST-08 | fixed + verified (unit) | Not browser-walked |
| CUST-09 | fixed + verified (PGlite) | Concurrency (by reading): delete locks the settings row and the level/type row, and non-past students on a removed level are refused by the … |
| CUST-10 | fixed + verified (unit, fakes) | Audit rows and picker refresh come from the existing SQL (one per committed delete) |
| NEW-01 | closed: recorded again 2026-12-23 (owner OK, Q122) | Owner approval to re-record: `python -m bench.golden_snapshot --record --reason "SCH-02 origin field on new exception records"`. |
| NEW-02 | closed: recorded again 2026-12-23 (owner OK, Q126) | Owner approval to record (Q126, together with Q122) |
| NEW-03 | fixed (6) + verified (unit for the server ones); 1 page open | Open: `WeeklyReportsPage.tsx:33` (report markers → `{}`), `:236–237` (student and coach pickers → empty), `:324`, `:345` (syllabus pickers → empty) |

## Tests (last full runs, this checkout)

| Suite | Passed | Failed | Skipped | Note |
|---|---|---|---|---|
| web `npm run lint` (tsc) | clean | 0 | — | |
| web `npm run test:unit` | 365 | 0 | 0 | one CUST-08 test added after this run: `sampleStudentId.test.ts` 6/6 |
| web `npm run test:offline` | 63 security + 365 unit + 468 database (PGlite) | 0 | 0 | exit 0 |
| web `npm run check:contrast` | clean | 0 | — | |
| web `npm run build` | exit 0 | 0 | — | chunk-size warning only |
| scheduler `python -m pytest -q -p no:cacheprovider` (temp SQLite) | 1,210 | 1 | 2 | the 1 = `test_golden_snapshot`, since recorded again (below) |
| scheduler golden + KPI after the re-record (`test_golden_snapshot.py`, `test_kpi_gate.py`) | 9 | 0 | 0 | |
| golden snapshot `--config current` | identical to `docs/fixes/golden_diff_2026-12-23_cust04.txt` | — | — | that baseline = NEW-01 + NEW-02 |
| KPI gate | inside pytest, passed | 0 | — | not re-recorded |

The golden snapshot was recorded again on 2026-12-23 with your OK (Q122 + Q126). 38 of 555 answers changed: the 22 you approved
(origin field, batch sizes) plus 16 that hold the recording day, which the snapshot pins so they stay the same on later days. The
golden gate is now `tests/test_golden_snapshot.py` itself.

## Migrations waiting, in order (not applied)

1. `20261231246000` (CUST-01: student ID counter after 999)
2. `20261231247000` (CUST-09: what "in use" means for levels and batch types)
3. `20261231248000` (DB-01: attendance class date and eligibility; `GET /api/attendance/eligibility` needs it)
4. `20261231249000` (SCH-09: `schedule_month_clash_checked`; "Check again" after a build needs it)

The next free number is `20261231250000`. Order of release: `npm run db:migrate:dry` → `npm run db:migrate` → deploy the scheduler →
deploy the web. The web calls functions from 248000 and 249000, so it must come last. Run the scheduler as one process
(`WEB_CONCURRENCY` unset; DEPLOYMENT.md §2). After release: `npm run check:integrity`, and watch the build summary for
`clash_check: "failed"`.

## Your decisions (answered 2026-12-23)

- 122 + 126: golden recorded again. 123: month two's cover coach is chosen afresh. 124: an ID past 999 is refused with a message.
  125: the quick estimate stays until the re-sync. 127: closed; the class-kind rule replaces it (`docs/features/15_class_kind.md`).
- Still open in the ledger: a lock file and `pip-audit` in CI (SEC-11); an idempotency key for a retried "add instalment"
  (SEC-15); naming `joining_date` in the coach-safe field list (SEC-06).

## Not verified yet (no claim of full coverage)

- Browser: every changed screen at 360 / 768 / 1440 px, light and dark, slow and failing answers, sign-out and account switch. A
  standalone prompt for a browser agent is ready: `docs/qa/FULL_FIX_BROWSER_WALK_2026-12-23.md` (made-up data on a stand-in
  backend; never the live project).
- The full user journey of the delivery section (build → publish → coach submits → approver → absence repair → undo → resync) on an
  isolated environment, and a second synthetic academy end to end.
- A full database permission inventory (SEC-04), handler tests for every route (SEC-05), a backup restore rehearsal (SEC-07), worker
  error text with synthetic failures (SEC-08), deployment parity (SEC-14), new large-school profiling (PERF-04/05).
- `WeeklyReportsPage.tsx` still shows a failed picker or marker read as empty (NEW-03).

## Skills

The egm skills can be started only by you (and they review design documents, not code). skill-finder is not installed any more.
/skill-doctor is a command you type yourself. /run-skill-generator does not exist on this machine. deep-research was not needed
(no web research). mattpocock-skills:diagnosing-bugs stood in for /debug. The advisor was used. No skill was downloaded.

## Continue from here

1. Answer questions 122–127 (122 and 126 decide whether CI can go green).
2. Run the browser prompt and read its report.
3. Review the local diff, then commit, release in the order above, and run `check:integrity` afterwards.

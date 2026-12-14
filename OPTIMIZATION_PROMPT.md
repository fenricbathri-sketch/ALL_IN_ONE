# Clevermate — End-to-end cost, memory and speed optimization (v1 hardening pass)

You are working on **Clevermate** (this repository). Read `CLAUDE.md` first and follow every rule in it. Then read
`docs/ARCHITECTURE.md`, `docs/DEPLOYMENT.md`, `docs/DECISIONS.md` and `docs/PROGRESS.md`.

The app is feature-complete (all 6 modules, including the newest Break handover / Short leave work under
Coaches). **This pass adds no features and changes no behaviour.** Its only goal: make the whole app run for a full
month on Railway for **about $0.50 of usage (hard ceiling $1.00)**, while getting **faster**, staying **exactly as
accurate**, keeping **live sync between screens**, and staying **portable** to any other host (Render, Fly, Netlify,
a VPS, Docker).

Work through it in phases. **Phase 0 (measure) comes first and nothing is changed before its report exists.**

---

## 0. Ground rules for this pass

1. **No behaviour regressions.** Every screen shows the same data, the same numbers and the same order as before.
   Scheduling results, quotas, attendance %, money, audit rows: identical. If an optimisation could change a result,
   do not do it.
2. **Security unchanged.** RLS, `SECURITY DEFINER` functions, route `auth`/`page` declarations, coach-safe payloads,
   audit rows. Trimming a payload must never *add* a field; check `npm run test:security` after every server change.
3. **Ask before** (stop and wait for a yes): any database migration, any deploy or Railway / Supabase setting change,
   any git commit or push, deleting a cache or feature flag the owner can see, changing a dependency's major version.
   Everything else (reading, measuring, editing code locally, running tests) just do.
4. **Measure, change, measure again.** Each change gets a before/after number. A change that does not move a number
   is reverted.
5. **Portable first.** Prefer fixes in our own code (smaller answers, fewer requests, less memory) over
   Railway-only switches. Where a host setting is needed, put it behind an env variable with a safe default and
   document it in `docs/DEPLOYMENT.md` for Railway **and** for a generic Docker host.
6. **Never touch `legacy/`**, never use the live MKCA SQLite file, never put real personal data in fixtures.
7. Keep `npm run lint`, `npm run test:offline`, scheduler `pytest`, and `python -m bench.kpi_gate` green throughout.

---

## 1. The budget (why the numbers matter)

Railway bills by the second for what a running container uses (checked in the Railway docs on 2026-12-14; re-check
the current rates before you start and correct this table if they changed):

| Resource | Price | What $0.50 buys for a whole month |
|---|---|---|
| Memory | $10 per GB-month | ~50 MB held **all month**, or ~150 MB held 1/3 of the time |
| CPU | $20 per vCPU-month | ~0.025 vCPU held all month |
| Network egress (public) | $0.05 per GB | 10 GB |
| Builds, image storage | free | — |

**Consequence:** two services that are always on cannot fit the budget. The web server at ~100 MB plus the engine at
~200–350 MB, both awake 24/7, cost about $3–4.50 a month in memory alone. The budget only works if:

- **both services sleep when nobody uses them** (Railway *Serverless*; a sleeping service costs nothing), and
- **while awake they are small** (memory) and **quiet** (CPU, egress).

Working target to plan against (Phase 0 replaces it with real numbers):

| Item | Target |
|---|---|
| web service awake | ≤ 8 h a day (only while staff use it), ≤ 80 MB RSS idle, ≤ 150 MB peak |
| engine awake | only while a request or queued task needs it, ≤ 160 MB RSS idle, ≤ 400 MB during a full build |
| CPU average over the month | ≤ 0.01 vCPU combined |
| Railway public egress | ≤ 2 GB / month |
| Supabase egress (separate free quota) | ≤ 2 GB / month (of the free 5 GB) |
| Projected Railway bill | **≤ $0.50**, alarm at $0.75, never > $1.00 |

---

## 2. Phase 0 — Measurement audit (do this first, change nothing)

Produce `docs/perf/BASELINE_<date>.md` with the tables below. Use the Railway dashboard / Railway MCP tools
(`get-service-metrics`, `http-response-time`, `http-requests`, `get-bill`) for the live numbers if you have access;
otherwise ask me to paste them. Run the local measurements yourself.

**A. Cost & uptime (last 30 days, per service: web `ALL_IN_ONE`, `scheduler`)**
average + peak memory, average + peak CPU, egress GB, hours awake, current projected bill. Is Serverless on? What
wakes each service (list every timer, thread, pool keep-alive, health ping, cron)?

**B. Every API route** — run the app locally against a seeded demo database (`npm run seed:demo`, never real data)
and record, for each route in `web/server/routes/*.ts` that a screen calls:
response size raw / gzipped, number of Supabase calls and bytes (`X-Supabase-Bytes` header already exists — see
`web/server/core/egress.ts`), number of engine calls, server time p50 / p95 over 20 runs.

**C. Every screen** — for each page in `web/src/pages` (sidebar order), with the browser's network panel or
Playwright: requests on first open, bytes on first open, requests and bytes on a second open, requests per minute while
left open and idle, time to usable (p50 / p95 over 5 loads).

**D. Front-end bundle** — `npm run build`: size of every JS/CSS chunk raw + gzip + brotli, fonts, images, the PWA
precache list size. Which pages are in the first-load chunk.

**E. Memory** — web server RSS after start, after one pass through every screen, after 30 minutes idle; engine RSS
after start, after each heavy endpoint (month build, Action Center, Capacity, Break handover tester), after 30
minutes idle. List every in-process cache with its current size (`row_cache.stats()`, `plan_cache`,
`_EFFECTIVE_CACHE`, `_PARSE_CACHE`, `clevermate_config._CACHE`, `getBranding()`, `sharedCache.ts` in the browser, …).

**F. Database** — from Supabase (`pg_stat_statements`, advisors, `get_advisors`): top 20 queries by total time and
by rows returned, missing / unused indexes, sequential scans on big tables, connection count over a day.

**G. Accuracy baseline** — save golden outputs to compare against after every phase: the engine KPI gate,
`npm run check:integrity`, and a JSON snapshot (demo data) of: one month's schedule, Action Center list, coach
attendance %, coach work table, Break handover pool + tester result, quotas, fees totals.

End Phase 0 with a **ranked list of hotspots** (estimated $ / month and ms saved each) and **stop for my go-ahead**.

---

## 3. Known hotspots to check (found by reading the code — verify, don't assume)

### 3.1 Things that keep the services awake (biggest cost lever)

- `scheduler/app/keep_awake.py` pings its own `/api/health` every 10 min when `KEEP_AWAKE_URL` /
  `RENDER_EXTERNAL_URL` is set. On Railway this must be **off** (`KEEP_AWAKE=0`, and default off unless on Render).
- Railway treats **any outbound packet** (DB connections, keep-alives, NTP, background threads) as activity; a
  service sleeps 5–10 min after its last outbound traffic. Audit every source:
  - engine: Postgres pool in `scheduler/app/storage/pg_compat.py` (close idle connections after N seconds; no TCP
    keep-alive pings while idle), `plan_cache.warm_month` background warmers, `engine-warm-start` and
    `master-sync-soon` threads in `scheduler/app/main.py`, the engine task queue (`engine_queue.py`), the
    `/api/events` stream.
  - web: the in-process re-sync worker (`web/server/core/resync.ts`, `inProcessKicker`), `getBranding()` refreshes,
    anything polling the engine (task status polls in `planning.ts`, `enginePrefs.ts`, `schedule.ts`), any
    `setInterval` in `server.ts` or `server/**`.
  - Each must finish its work and then go **fully quiet**. Queued work must survive a sleep (it already lives in the
    database: the worker picks it up on the next wake — confirm and test that).
- The browser's live check `web/src/lib/useLiveVersion.ts` already calls Supabase `live_version()` directly, not our
  server — good, it does **not** wake Railway. Keep it that way. Make sure no other screen calls our API on a timer:
  `AgeSegregationPage.tsx` (30 s interval), `ActionCenterBoard.tsx` (4 s × 45 polls), `CapacityPanel.tsx` (2 s polls),
  `RecentChanges.tsx`, `ChartCard.tsx` (15 s tick — check it is render-only), the Coach panel's "refreshes by itself"
  and the Break handover workspace. Move them onto `useLiveVersion` counters, or poll with back-off and a hard stop,
  and only while the tab is visible.
- Wake-up cost: measure cold start of both services. Make the first request after sleep fast: lazy imports (pandas /
  ortools already load on first use — keep it so), no cache pre-warming on boot unless Phase 0 shows it pays off.
- The "Scheduler is waking up…" 503 + retry flow (`web/server/core/scheduler.ts`) must keep working when the engine
  sleeps; make the web app send one wake call on sign-in (already exists — verify) and never more than one at a time.

### 3.2 Egress / ingress / data traffic

- **web → engine over Railway's private network.** `SCHEDULER_URL` should be the engine's `*.railway.internal`
  address on Railway (private traffic is not billed as public egress — verify in the current docs), with the public
  URL only as a fallback. Env-driven, so other hosts still work. Confirm a private-network request wakes a sleeping
  engine.
- **Compression.** `web/server/core/compress.ts` gzips JSON ≥ 1 KB at level 6, synchronously (`gzipSync` blocks the
  event loop). Measure brotli vs gzip and async vs sync; prefer brotli when the browser accepts it, async for large
  bodies. Compress engine → web answers too (the engine sends JSON uncompressed today — add GZip middleware in
  FastAPI and `Accept-Encoding` in `schedulerFetch`, or measure that private network makes it unnecessary).
- **Payload trimming.** For every route in Phase 0 table B over 20 KB: return only the fields the screen renders
  (14 server files use `select('*')`: `changeSets.ts`, `people.ts`, `compensationRequests.ts`, `export.ts`,
  `schedule.ts`, `studentLifecycle.ts`, `absences.ts`, `holidays.ts`, …). Short, stable JSON; no repeated
  per-row objects that could be a lookup table; no nulls / defaults the UI already assumes. The month schedule
  (~2 MB raw) is the top candidate.
- **Conditional requests.** Big read-only answers (month schedule, Action Center, coach lists, curriculum) get an
  `ETag` built from the `live_version` counters; the browser sends `If-None-Match` and gets `304` with no body.
  Today every `/api/*` answer is `Cache-Control: no-store` (`server.ts`); keep `no-store` for anything personal or
  locked, use `private, no-cache` + ETag where safe.
- **Pagination / windowing** on every list that can grow: audit log, students (current + past), Recent changes,
  coach attendance class list, cover classes table, hand-overs made, waiting lists, reports. Server-side limit + cursor,
  never "download all, filter in the browser".
- **Supabase egress** (separate free quota, but the same idea): `X-Supabase-Bytes` per route; any route over
  256 KB is already logged — fix every one of them.
- **Static assets.** Hashed files under `/assets/` → `Cache-Control: public, max-age=31536000, immutable`; `index.html`
  and the manifest stay `no-cache`. Serve pre-compressed `.br` / `.gz` files built at build time (no compression work
  at runtime). Check the PWA precache (`vite.config.ts` `globPatterns`) does not download every page and every font
  weight on first visit; precache the shell only, runtime-cache the rest.
- **Evaluate (ask before switching):** serving the built front end as a Railway static site / any CDN (free,
  unmetered on Railway per its docs) so the container only answers `/api/*`. The server currently rewrites
  `index.html` and the manifest with the academy name (`sendIndex` in `server.ts`) — that would move to the client
  or to `/api/branding`. Report the saving and the trade-off; do not do it without a yes.

### 3.3 Front-end bundle and screen speed

- `web/src/App.tsx` lazy-loads only the dev chart gallery: **every page is in the first download.** Split by route
  with `React.lazy` + `Suspense` (with the existing loading state component), and split big feature folders
  (schedule, Break handover workspace, charts, Excel import/export) into their own chunks. Prefetch the next likely
  page on hover / idle, not on load.
- Fonts: three families are bundled (`@fontsource-variable/figtree`, `jetbrains-mono`, `atkinson-hyperlegible`).
  Ship only the subsets and weights used; `font-display: swap`; load the accessibility font only when the user turns it on.
- `lucide-react`: import icons individually; confirm tree-shaking in the build report.
- Charts (`web/src/components/charts/*`): render only when visible; no timers when off-screen.
- One request per screen where possible (combine the 3–4 small calls a page makes on open into one endpoint
  or reuse `sharedCache.ts`), and never the same request twice at once.
- Target: first load ≤ 200 KB JS gzip for the sign-in + home path; every click that does not change data answers
  from memory or with a 304.

### 3.4 Memory — keep only caches that pay off

**Rule for every cache (write it in `docs/DECISIONS.md` and apply it everywhere):**
A cache stays only if **all** are true:
1. **Hit rate ≥ 50 %** in a realistic session (measured, not guessed), and
2. a hit saves **≥ 50 ms or ≥ 1 DB / engine round trip or ≥ 20 KB of transfer**, and
3. it has a **hard size cap** (entries *and* bytes) and a **TTL or version key**, and
4. it is **cleared on the change that makes it stale** (the `live_version` counters / engine data version), so it can
   never show old data, and
5. its memory cost while idle is **≤ 10 % of the service's idle RSS**.
Otherwise remove it. Caches that are cheap to rebuild and rarely hit are waste. When in doubt: smaller cap,
shorter TTL, and drop everything after N minutes idle so the container is small when Railway samples it.

Apply it to, at least:
- engine: `storage/row_cache.py` (64 MB default cap — likely far too big for this academy's size; measure actual use
  and set the cap from data), `engine/plan_cache.py` (1,500 entries + background warming of every student's plans
  after each change — warm on demand instead if Phase 0 shows the warmer costs more CPU than it saves),
  `effective_schedule_service._EFFECTIVE_CACHE` (24 entries, 30 s TTL), `time_utils._PARSE_CACHE` (20,000 entries),
  `clevermate_config._CACHE`.
- web server: `getBranding()` (fine — tiny), any module-level Maps in `server/core` / `server/routes`.
- browser: `web/src/lib/sharedCache.ts` (12 keys, 5 min) — confirm it holds no duplicates of the same month.
- Also: free big objects after a request (pandas DataFrames, solver models), set `SOLVER_WORKERS=1`, run uvicorn
  with one worker, consider `MALLOC_ARENA_MAX=2` for Python and `--max-old-space-size` / `--max-semi-space-size` for
  Node so idle RSS stays low (measure; keep only what helps). Remove temporary files and in-memory buffers of
  uploads/exports once sent.

### 3.5 CPU

- Profile the 5 slowest engine endpoints (`py-spy` or cProfile, demo data) and the 5 slowest web routes. Fix the top
  hot paths without changing results (the KPI gate and golden snapshots must match exactly).
- No work repeated per request that could be computed once per data version.
- No JSON parse → stringify round trips of big bodies in the web server when it only passes an engine answer
  through (stream or pass the bytes through).
- Background work (re-sync, plan warming, auto-repair) runs in one short burst, then the process is idle.

### 3.6 Database

- Indexes for every filter / join in the top queries from Phase 0 F (dates, `coach_id`, `student_id`, `month`,
  status). Drop indexes that are never used. Use `EXPLAIN (ANALYZE, BUFFERS)` before/after.
- No N+1 patterns (loop of single-row calls); batch with `in (...)` or one RPC.
- Move heavy aggregations (attendance %, coach work, quotas, totals) into SQL functions / views when that returns
  fewer bytes than shipping rows to Node — keeping money and quota math in the database as `CLAUDE.md` requires.
- Connection pooling: engine uses the Supabase **transaction / session pooler**, a small pool (1–3), idle timeout so
  it closes connections when idle (also needed for sleep). Web uses supabase-js over HTTP (no pool to tune) — keep.
- Supabase free plan pauses a project after a week with no activity — note it in the docs; do not add a keep-alive
  that wakes Railway.
- Any index / function change is a migration: **write it, show it to me, wait for a yes before applying.**

### 3.7 Response time

- Set targets per route class and report them: reads p50 ≤ 150 ms / p95 ≤ 500 ms (warm), writes p50 ≤ 300 ms /
  p95 ≤ 1 s, engine builds keep their current queued flow with a progress bar. Cold start (wake from sleep):
  web ≤ 3 s, engine ≤ 6 s to first answer.
- Both Railway services and Supabase in the same region (Singapore — see `docs/DEPLOYMENT.md` 2026-12-03). Verify.
- Optimistic UI only where the server's answer cannot differ (no optimistic money, quota or schedule changes).

### 3.8 Real-time sync and accuracy across the 6 modules

The live sync (`useLiveVersion` counters → each screen reloads only when its counter moved; `queueResync()` for
published months) must keep working **exactly** as now, including the Break handover workspace, Coach panel,
Coach attendance, Day planner, Approvals (cover coach shown after a hand-over), and Settings.
Write an automated check (Playwright, demo data) for each module: change something in tab A → tab B shows it within
one check interval, with no full-page reload and no extra requests beyond the one changed resource.

---

## 4. Phases after Phase 0

Do them in this order; after each phase: tests green, golden outputs identical, before/after table updated,
**stop and show me the diff summary before committing.**

1. **Sleep-ready** (3.1): no keep-awake on Railway, quiet pools and threads, timers moved to `useLiveVersion`,
   wake flow tested. Show me the Railway Serverless settings to turn on for both services (I switch them, or you do
   it after my yes).
2. **Traffic** (3.2): private network, compression, ETag / 304, trimmed payloads, pagination, static caching.
3. **Bundle & screens** (3.3).
4. **Memory & caches** (3.4) — with the cache table: name, size before/after, hit rate, kept / capped / removed, why.
5. **CPU & database** (3.5, 3.6) — migrations only after my yes.
6. **Speed & sync verification** (3.7, 3.8).
7. **Budget guard:** a small read-only script `npm run cost:estimate` that reads Railway metrics (when a token is set)
   or takes pasted numbers, and prints the projected month bill; a Railway usage alert at $0.75 (ask before setting).
   Document a "how to keep it under $0.50" checklist in `docs/DEPLOYMENT.md`, plus the same settings for a generic
   Docker / VPS host.

---

## 5. Final report

`docs/perf/OPTIMIZATION_REPORT_<date>.md` with one before/after table:

| Metric | Before | After | Change |
|---|---|---|---|
| Projected Railway bill / month | | | |
| Web: idle RSS / peak RSS / hours awake per day | | | |
| Engine: idle RSS / peak RSS / hours awake per day | | | |
| Average CPU (vCPU) | | | |
| Railway public egress / month | | | |
| Supabase egress / month | | | |
| First-load JS (gzip) | | | |
| Requests + KB per screen (each page) | | | |
| Idle requests per minute (screen left open) | | | |
| API p50 / p95 (each top route) | | | |
| Cold start web / engine | | | |
| Cache table (each cache) | | | |
| Tests / KPI gate / golden outputs | | | identical? |

Plus: what was removed and why, what was kept and why (cache rule), anything that needs my action on Railway or
Supabase, and any remaining risk to the $0.50 target. Update `docs/DECISIONS.md`, `docs/DEPLOYMENT.md` and
`docs/PROGRESS.md`.

Start now with Phase 0. Do not change any code until the Phase 0 report is written and I have said go.

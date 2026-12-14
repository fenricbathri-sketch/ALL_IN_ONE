# Clevermate — Optimisation report, 2026-12-14

Follows `OPTIMIZATION_PROMPT.md` and the Phase 0 baseline `docs/perf/BASELINE_2026-12-14.md`. The goal is under $0.50
a month on Railway, with a hard ceiling of $1.00. Nothing in this pass changes what any user can see, do or is allowed
to do: every change is speed, size or memory only.

## What changed

| # | Change | Where | Status |
|---|---|---|---|
| 1 | Engine closes idle database connections after 120 s (the engine can sleep) | `scheduler/app/storage/pg_compat.py` | **live** (6950d7d) |
| 2 | Railway Serverless ON for both services | Railway settings | **live**, both services showed *Sleeping* from 14:10 UTC |
| 3 | Built files pre-compressed (`.br` / `.gz`) and sent compressed; a year's cache for hashed `/assets/*` only; a missing `/assets/*` file is a 404 | `web/scripts/precompress.ts`, `web/server/lib/staticFiles.ts`, `web/server.ts`, `npm run build` | built, needs a deploy |
| 4 | Pages load on first open (route splitting); the student panel's profile loads on first open; an old tab after a deploy reloads once by itself | `web/src/App.tsx`, `web/src/app/lazyPage.tsx`, `AppShell.tsx`, `StudentPanel.tsx` | built, needs a deploy |
| 5 | Sidebar badge asks the engine for the count only (`count_only=1`); its two lookups run together | `scheduler/app/routers/attention.py`, `web/server/routes/nav.ts` | built, needs a deploy (either order) |
| 6 | Engine gzip level 9 → 6 | `scheduler/app/main.py` | built, needs a deploy |
| 7 | openpyxl (and numpy) load on first Excel use, not at start-up | `reference_scheduler.py`, `baseline_service.py`, `monthly_matrix_excel.py` | built, needs a deploy |
| 8 | Academy settings and coach list: lists that open together share one request | `features/academy/api.ts`, `features/schedule/lookups.ts` | built, needs a deploy |
| 9 | 19 security rules use `(select auth.uid())` (the same rules, worked out once per query); 17 foreign-key indexes; one duplicate index dropped | migration `20261231140000_perf_rls_initplan_fk_indexes.sql` | built and tested, **not applied to live** (needs the owner's yes) |
| 10 | `npm run cost:estimate` and the "under $0.50" checklist | `web/scripts/cost-estimate.ts`, `docs/DEPLOYMENT.md` §6 | built |

## Before / after

| Metric | Before | After | Change |
|---|---|---|---|
| Projected Railway bill / month | $1.76 (both awake 24 h) | **≈ $0.11** at this week's use (`npm run cost:estimate`); ≈ $0.68 if both are awake 8 h a day | −94 % at today's use |
| Hours awake per day | 24 / 24 | only while used + 5–10 min (both *Sleeping* 14:10 UTC) | sleep works |
| Engine memory at start | openpyxl + numpy loaded at import | loaded on first Excel use | **−18.4 MB** (measured directly: memory added by importing them after start-up) |
| Engine import time (this machine) | + 0.43 s for openpyxl / numpy | without them | **−0.43 s** per wake |
| Main JS on the wire (first load) | **1,656–1,690 KB** (sent raw) | **172 KB** (brotli) | −90 % |
| Sign-in + Today, everything on the wire | ≈ 1,750 KB raw (one chunk) | **224 KB** brotli / 262 KB gzip (25 files) | −87 % |
| Repeat visit, hashed assets | revalidated every load (`max-age=0`) | 0 requests (`immutable`, one year) | |
| PWA precache per new version | 2,006 KiB raw | same files, ≈ 0.5 MB on the wire (compressed) + fonts 246 KB | ≈ −60 % |
| `nav-counts` | two lookups one after the other; engine sends the full list (191 KB at 200 students) | together; engine sends `{total, counts}` | one round trip less, no list |
| Engine gzip of the 2.5 MB month schedule | 69 ms (level 9) | 37 ms (level 6), +5 % bytes on the private link | −32 ms |
| Security rules evaluating `auth.uid()` per row | 19 | 0 (after the migration is applied) | |
| Unindexed foreign keys / duplicate indexes | 17 / 1 | 0 / 0 (after the migration) | |
| Idle requests per minute (open tab) | 0 to Railway | 0 | unchanged |
| Tests | lint ✅ · security 54 · unit 209 · DB 359 · scheduler 614 passed / 1 skipped | lint ✅ · offline security 54/54 · unit 218/218 · DB 363/363 · **scheduler 615 passed / 1 skipped** (SQLite, KPI gate inside) | +13 new tests |
| Engine goldens (same academy file, last commit vs now, captured on a quiet machine) | 26 | **26 / 26 byte-identical** | identical |

Sign-in + Today is 262 KB gzip, above the ≤ 200 KB target: what is left in the main file is the framework itself
(react-dom, the Supabase client with its unused Realtime part, the router). Splitting further gains little.

## Checks

- **Engine goldens:** the last commit (a worktree of `6950d7d`) and this code, on the same 200-student academy file:
  26 / 26 byte-identical. One capture taken while the test suite was running differed in one field
  (`v2_action_center … together.status` "queued" vs "running"); the last commit itself flips between those two runs,
  so it is timing, not this change.
- **Browser (Playwright), old build vs new build side by side**, both production-style builds against the same
  stand-in backend (made-up data, no live database), signed in as a Super Admin, 26 addresses each: the same pages
  work on both. Today, Schedule, Week, Tournament ages and Month-end fail on **both** builds with the same errors
  (the stand-in's answers lack fields those pages read, e.g. Today: `reading 'length'`), so they are not caused by
  this change. The new build loads each page's file on first open; no page failed to load.
- **Static files (built server):** the main script is sent as brotli (172 KB) or gzip (203 KB) with `immutable`,
  plain to a client without compression; `sw.js` keeps `max-age=0`; a missing `/assets/…js` is a 404.
- **Not checked in a browser:** a Coach's pages (the stand-in signs in as the owner only; coach pages use the same
  loader), the student panel opening from a student name (no clickable student in the stand-in data), and the
  stale-tab reload after a real deploy.

## Waiting for the owner

1. **Commit and push.** All of the above is uncommitted (plus the earlier security fix files).
2. **Apply the migration** `20261231140000` (`cd web && npm run db:migrate`): speed only, same rules.
3. **Decision: the engine pre-wake at staff sign-in** (`AppShell.tsx`, `/api/schedule/status?wait=3000`). Removing it
   keeps the engine asleep until a schedule page is really opened (Today opens it anyway, so the saving is small for
   staff who start on Today); the cost is a ~5–6 s wait on the first schedule page. Recommendation: keep it.
4. **Railway settings** (each needs a yes): `MALLOC_ARENA_MAX=2` on the engine (measure memory a week before and
   after); a usage alert at $0.75.
5. **Railway plan** before the trial ends (~2026-12-25): Hobby keeps Singapore.

## Kept on purpose

- The badge's 5-minute limit (the engine's issue list reads data the schedule version may not cover).
- The 74 "unused" indexes: tables are mostly empty in production; re-check after a month of real use.
- V8 memory flags on the web: peaks reach 289 MB, a tight limit would crash instead of slow down.
- The engine's start-up warm-up: it makes the first Action Center fast; with sleep it runs on each wake (8 CPU-s on
  200 students). Revisit if the bill shows CPU.
- Passing the engine's gzip bytes straight through the web: a larger change for a small gain at today's data size.
- `select('*')` in 8 server files: answers average under 5 KB today; trim when the academy grows.

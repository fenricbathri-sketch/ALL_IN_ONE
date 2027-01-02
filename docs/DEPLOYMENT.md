# Deploying Clevermate

Three pieces: **Supabase** (database, auth, storage) · **scheduler** (Python engine, Render) · **web** (React app + API, Netlify).
The two old sites keep running untouched until go-live. Never point anything at the old Supabase project.

## 1. Supabase (new project)

1. Create the project (region close to India). Note: Project URL, publishable (anon) key, secret (service-role) key,
   and the **Session pooler** connection string (Database → Connect).
2. Authentication → Providers → Email: keep enabled, turn **off** "Confirm email" (logins use internal
   `@accounts.clevermate.invalid` addresses). Attack Protection: add the Turnstile **secret** if you use Turnstile.
3. `web/.env` (never committed):
   ```
   VITE_SUPABASE_URL=…            VITE_SUPABASE_ANON_KEY=…
   SUPABASE_SERVICE_ROLE_KEY=…    SUPABASE_DB_URL=<session pooler string>
   APP_URL=https://<your-site>    IP_HASH_PEPPER=<long random>   (APP_URL: the address links in e-mails open; on Railway / Netlify the site's own public address is used when it is not set — set it for a custom domain)
   MAIL_PROVIDER=resend|brevo     MAIL_API_KEY=…   MAIL_FROM="Clevermate <no-reply@your-domain>"
   SCHEDULER_URL=https://<render-service>   SCHEDULER_TOKEN=<long random, same as the engine>
   ```
4. `cd web && npm ci && npm run db:migrate` — applies every file in `supabase/migrations` once, in order.
5. Scheduler database role (SQL editor, as `postgres`):
   ```sql
   alter role scheduler_engine with login password '<strong password>';
   ```
   The engine's `SCHEDULER_DB_URL` = the pooler string with user `scheduler_engine.<project-ref>` and that password
   (or keep the `postgres` user and set `SCHEDULER_DB_ROLE=scheduler_engine`).
6. `npm run bootstrap -- --username <ID> --name "<Full name>" --recovery-email <owner e-mail>` — creates the first
   Super Admin (one-time password printed once) and makes them the PIN-recovery owner. Sign in, change the password,
   open the printed link to verify the recovery e-mail.

## 2. Scheduler (Render)

- New Web Service from this repo, **root directory `scheduler`**, Docker (`scheduler/Dockerfile`), or use `scheduler/render.yaml`.
- Env: `SCHEDULER_DB_URL`, `SCHEDULER_DB_ROLE=scheduler_engine`, `SCHEDULER_TOKEN` (≥ 20 chars, same value as the web app),
  optional `ACADEMY_NAME`. No disk is needed.
- **One process (full fix 2026-12-23, PERF-01).** The engine keeps its build queue in memory with one worker thread, so it
  must run as one process: keep `WEB_CONCURRENCY` unset (uvicorn reads it as the number of workers). After a restart a
  build that was running is unknown, and the page says "Build again".
- **Class kind (owner 2026-12-23, docs/features/15_class_kind.md).** Migration `20261231250000_class_kind.sql` (Sunday pairs
  3&4 / 5&6 / 7&8 / 9&10 and tournaments without limits, as a configuration change with history; `tournament_max_size`
  nullable; `attendance_quota_rows` replaced, same signature). Order: **deploy the engine first**, then apply the migration,
  then deploy the web app. The engine from before reads the player cap as a number and fails on the empty cap the migration
  writes; the new engine takes both. The engine's configuration changes, so months built before the migration are
  reported out of date afterwards, as after the cover limit of 2026-12-20: a published month only shows the note (its
  classes stay), a draft says "Re-run the engine". No new variable. The tournament coach rule of 2026-12-24 (§7) goes out with the
  same release and the same order: the new web app asks the engine for `GET /api/tournaments/coaches` and shows no suggestion without it.
  Make-ups against a rule (§7a) add migrations `20261231251000_makeup_rule_reason_audit.sql` and
  `20261231252000_missed_extra_tournament_absent.sql`; the new web app asks the engine for
  `POST /api/plans/makeup-check` before it previews one make-up class, so the engine goes first here too.
- **Fee payments (2026-12-24).** Migration `20261231253000_fee_payment_once.sql` goes in with the ones above, before the web app: the new
  web app sends a key with every payment, so a double click or a repeated request is written once. The old web app keeps working
  after the migration.
- **Which engine is live (2026-12-24).** The engine names its database connections with the commit it was built from
  (`clevermate-scheduler abc1234`). `cd web && npm run engine:live -- <commit>` waits until that version is connected: run it between the
  push of the engine and `npm run db:migrate`.
- **Undo (2026-12-24).** The new web app asks the engine before it undoes several changes (`revert-many` with `check`), one more reason
  for engine first.
- **CI minutes.** `Bathri-X/ALL_IN_ONE` is private: GitHub Free includes 12 US dollars of runner time a month (Linux 0.006 a minute, Windows
  0.010; every job rounded up to a whole minute), and without a payment card every run is blocked when that is used up: each commit is red
  within seconds although nothing is wrong with it. A public repository runs free. Settings → Billing and licensing shows what is used.
- Optional `SCHEDULER_DB_IDLE_CLOSE_SECONDS` (default `120`): database connections unused this long are closed, so a
  host that sleeps idle services (Railway Serverless) can put the engine to sleep. `0` keeps them open forever (the
  behaviour before 2026-12-14). The first query after a quiet spell reconnects (~0.1 s).
- **Same region as the database (2026-11-23).** Every engine request reads Postgres many times; a distant database
  multiplies that wait. Render has no Mumbai region, so put **both** in Singapore: Supabase region *Southeast Asia
  (Singapore)* = ap-southeast-1, Render region *Singapore* (`render.yaml` sets it). The region of a Render service is
  fixed: to move it, create a new service in Singapore with the same env vars, then delete the old one.
- **Never asleep, fast to wake.** On Render the engine pings its own `/api/health` every 10 min (`app/keep_awake.py`,
  `KEEP_AWAKE_MINUTES`), so the free plan does not sleep. One always-on free service uses ~744 of the workspace's 750
  free hours a month: keep it the only free service in that Render workspace (otherwise all of them stop when the hours
  run out). Optional safety net: a free external monitor (e.g. cron-job.org or UptimeRobot) opening
  `https://<service>.onrender.com/api/health` every 10 min. If it does wake from sleep, start-up is short: pandas and the
  v2 solver load on first use (~12 s → ~1.5 s of imports measured), the image has no test packages and is compiled at
  build time, and the web app sends a wake-up call the moment a staff member signs in.
- The web app shows "Scheduler is waking up…" and retries if it ever is asleep.
- Health: `GET /api/health` (open). Everything else needs `Authorization: Bearer <SCHEDULER_TOKEN>`.
- **Engine v2 (Group H, H3).** `SOLVER_WORKERS` (default 1, `render.yaml` sets it) = the solver's threads. The answer
  depends on this number only, never on the machine, so leave it at 1 unless you move to a plan with more CPU (then the
  answer may differ once from the 1-thread answer). Measured (memory in use, the figure a Linux container counts): a
  v2 build of 200 new students ~175 MB, 1,000 new students ~370 MB with 1 thread; 8 threads needed ~490 MB for 200. The
  engine's own caches come on top, so a single build placing ~1,000 brand-new students would leave little of the 512 MB;
  a normal month places a few dozen. Migration `20261207000000_engine_v2_proposals.sql` adds the proposal column and lets
  the engine prune old comparisons — apply it (`cd web && npm run db:migrate`) **before** deploying this engine.
- **Compensation classes outside the quota (Group J, J5, owner Q94).** Migration `20261216000000_compensation_outside_quota.sql` (replaces `attendance_quota_rows`, same signature). Apply it (`cd web && npm run db:migrate`); no engine or web deploy needed for it. Migrations `20261214000000` and `20261215000000` were applied to the live database on 2026-12-02.
- **Vacant Batch Management — backend (Group J, J3).** Migration `20261215000000_vacant_batches.sql` (change set kind `vacant_batch` and its bookkeeping functions; no new table). Apply it, deploy the engine (`POST /api/v2/vacant-batches/board` and `/plan`, read-only), then the web app (`/api/vacant-batches`). No new variable. The screens (Action Center → Vacant batches, J4) are part of the web app: no further migration or variable.
- **Compensation Management — backend (Group J, J1).** Migration `20261214000000_compensation_requests.sql` (table `public.compensation_requests`, change set kind `compensation_request`, its bookkeeping functions; staff-only RLS). Apply it, deploy the engine (three read-only endpoints under `/api/plans/compensation-request`), then the web app (`/api/compensation-requests/*`). No new variable. Order matters: a web app without the migration answers 500 on these routes; an engine without the new endpoints answers "scheduler_error". The screens (Action Center → Compensation, J2) are part of the web app: no further migration or variable; deploy the web app after the migration and the engine.
- **Coach burnout limits (Group H, H9 upgrade 9).** Migration `20261218000000_coach_fairness.sql` (column `coach_scheduling.max_per_week`, the coaches view re-created with it, the audited save). Apply it **before** deploying the engine (the engine reads `max_per_week` and `max_in_a_row` from the view), then deploy the web app (Coaches → Scheduling rules → Most classes a week). Without the migration only "in a row" works. No new variable.
- **Learning from history (Group H, H9 upgrade 5) + Group J speed pass.** Migration `20261217000000_engine_v2_learning.sql` (read-only views `scheduler.engine_decision_history` and `scheduler.engine_offer_history`; the engine role may read them). Apply it, deploy the engine (`GET /api/v2/learning`; the faster vacant-batch board), then the web app (Settings → Engine rules → Learned from your decisions). No new variable. Without the migration the card shows no decisions.
- **Demand forecast + proactive hiring (Group H, H9 upgrade 4).** Migration `20261213000000_engine_v2_forecast.sql` (the read-only view `scheduler.engine_join_history`; the engine role may read it). Apply it, deploy the engine (`POST /api/v2/planning/forecast`, a queued task `v2_forecast`; 5–7 month builds, ~5 min at 200 students), then the web app (Schedule → Capacity → Demand forecast). No new variable. Without the migration the forecast says "Not enough history".
- **Months ahead (Group H, H9 upgrade 3).** No migration, no new variable. Deploy the engine first (`POST /api/v2/planning/horizon`, a queued task `v2_horizon`; 2–3 builds, about 45 s a month for a large academy on Starter), then the web app (Schedule → Capacity → Months ahead). Settings → Engine rules gains **Fair across months** (off) and **look back … months** (2).
- **Better places within the churn budget (Group H, H9 upgrade 2).** Migration `20261211000000_engine_v2_reoptimise.sql` (change set kind `reoptimise`, H4's budget bookkeeping). Apply it, deploy the engine (`POST /api/v2/reoptimise/board`), then the web app.
- **Switch-over check (Group H, H8).** No migration, no new variable. Deploy the engine first (`GET /api/v2/switchover`; every comparison now also stores an integrity check of both builds), then the web app (Settings → Engine rules → Switch-over check). Comparisons made before this deploy show "not checked": compare those months again.
- **Capacity, what-if, hiring; faster checks (Group H, H7).** No migration, no new variable. Deploy the engine first (new `GET /api/v2/capacity`, `POST /api/v2/planning/whatif` / `hiring`, the queued tasks `v2_whatif` / `v2_hiring`, and the faster apply-many check), then the web app (Schedule → Capacity, `/api/planning/*`).
- **Action Center v2 part 2 (Group H, H6 part 2).** Migration `20261210000000_action_center_clash_cards.sql` (the coach-clash cards; H5's change-set bookkeeping replaced to close / reopen them). Apply it, deploy the engine (new `POST /api/v2/action-center/fix-all`, `POST /api/v2/reschedule/clash`), then the web app (Fix all safe ones, clash cards, safe repairs applied by themselves — the `resync-background` function now also runs them). No new environment variable.
- **Engine v2 Action Center board (Group H, H6 part 1).** No migration, no new environment variable. Deploy the engine **first** (new endpoints `GET /api/v2/action-center` and `POST /api/v2/action-center/fix`, and the background task `action_center_plan`), then the web app (the new default view of Schedule → Action Center and `POST /api/action-center/fix/preview`). The old view is one click away ("All plans (advanced)"), so a web app deployed before the engine shows the old list's data and an error only on the new view.
- **Engine v2 events, fast repair, whole-class Reschedule (Group H, H5).** Migration `20261209000000_engine_v2_events.sql` (the append-only event log filled by triggers on `audit_logs` / `attendance_audit`, the repair state, change set kinds `event_repair` / `class_reschedule`). Apply it **before** deploying the web app; deploy the engine first (new endpoints `/api/v2/events/repair`, `/api/v2/reschedule/options`, `/api/v2/reschedule/check`, and the `move_class` op of apply-many). No new environment variable.
- **Engine v2 golden hour, waiting lists, swaps (Group H, H4).** Migration `20261208000000_engine_v2_waiting_lists.sql`
  (waiting lists, the append-only moves log, two read-only engine views, change set kinds `waiting_offer` /
  `golden_swap`) — apply it **before** deploying the engine and the web app; the engine reads
  `scheduler.engine_waiting_list` / `scheduler.engine_moves` and treats a missing view as "nobody waiting". No new
  environment variable.

- **Region (2026-12-03): run both Railway services in Singapore.** They were in US East (`iad`) while Supabase is in Singapore, so every database round trip crossed the Pacific (live POST p50 2.1 s, p95 13.5 s, p99 30 s). Railway → each service (ALL_IN_ONE and scheduler) → Settings → Deploy → Regions → Southeast Asia (Singapore) → Deploy. Reversible the same way.
- **Text size and font (2026-12-03).** Migration `20261219000000_display_prefs.sql`; apply it before deploying the web app (without it the T button's Save fails; pages still work at normal size). No new variable.
- **Academy name and colour (2026-12-04, fix plan step 4).** Migration `20261225000000_academy_accent.sql`; apply it before deploying the web app (without it Settings → Academy → Colour answers with an error and everyone sees the default ink colour; the name works either way). New public route `GET /api/branding` (name + colour only). No new variable.
- **Academy logo (2026-12-04).** Migration `20261226000000_academy_logo.sql`; apply it before deploying the web app (without it Settings → Academy → Logo answers with an error and the board mark shows; nothing else changes). New public route `GET /api/branding/logo`. No new variable, no storage bucket.
- **Force delete (2026-12-04).** Migration `20261227000000_force_delete.sql`, then deploy the **engine** (new `POST /api/master/forget`) and the **web app** together. The migration replaces the old *Delete coach permanently* and Clear all functions, so the old web app's two buttons answer with an error until the new one is live (nothing is deleted). If the engine is deployed later, deletes still work: the forget step stays pending and the re-sync worker retries it, and publishing already drops deleted people's classes. Then the owner creates the **Force delete PIN** in Settings → Page locks & PINs. No new variable.
- **One engine replica.** Saves are serialised by an in-process lock (2026-12-03); keep the scheduler at 1 replica.

## 3. Web (Netlify)

- New site from this repo, **base directory `web`** (uses `web/netlify.toml`). Node 22.
- Env (Site settings → Environment): everything from `web/.env` except `SUPABASE_DB_URL`. `VITE_TURNSTILE_SITE_KEY` optional.
- The build writes the deployment's Supabase origin into the Content-Security-Policy (`scripts/write-headers.ts`) and
  fails in production if `VITE_SUPABASE_URL` is missing.
- Only production builds run (preview / branch deploys are skipped so tests never use production keys).
- **Re-sync worker (Fix round 1):** `netlify/functions/resync-background.mts` is deployed with the site — nothing to
  set (it is woken by the API function with an HMAC of `SCHEDULER_TOKEN`). It re-publishes published months after a
  change, up to 15 minutes per run. If the site's Netlify plan has no background functions, an open Month plans or
  Today page finishes the queue itself (one month per call) — slower, still automatic; Month plans shows "Updating
  classes…" and Retry re-sync either way.
- After a deploy: `TEST_API_BASE=https://<site> npm run test:lifecycle-timing` (one temporary student, removed
  afterwards) times Convert and Student left and checks the background re-sync; `npm run check:integrity` compares
  every published month with the engine. `npm run repair:engine-sync` (dry run unless `--apply`) repairs what a
  cut-off request left behind.

## 3b. Moving to a new Supabase project (same data, e.g. a new region)

1. Create the new project (Singapore), put its values in `web/.env` (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`,
   `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_DB_URL` = the **Session pooler** string), run `npm run db:migrate`. Do **not** run
   `bootstrap`: the copy brings the existing accounts.
2. Add the OLD project's session-pooler string as `OLD_SUPABASE_DB_URL` (and, for the photos, `OLD_SUPABASE_URL` +
   `OLD_SUPABASE_SERVICE_ROLE_KEY`) to `web/.env`.
3. `npm run copy:project` — **dry run**: reads both, writes nothing, saves a report of counts in
   `scripts/migrate-legacy/reports/` (counts only).
4. Ask everyone to stop saving changes for a few minutes, then `npm run copy:project -- --apply`. One transaction on the
   new project (all or nothing); the old project is only read. It copies every table of `public` and `scheduler`, the
   logins (`auth.users`, `auth.identities`: same passwords) and the photo files, and checks every row count and every
   foreign key before it commits. Old unpublished schedule drafts and old superseded Month-plan versions are left
   behind (owner Q80). People sign in again once (sessions are not copied).
5. In the new project's SQL editor: `alter role scheduler_engine with login password '<strong password>';`
6. Point Render (`SCHEDULER_DB_URL` = pooler string with user `scheduler_engine.<project letters>`) and Netlify (the three
   Supabase variables; **Clear cache and deploy**) at the new project. Check `npm run check:integrity`.
7. Keep the old project, untouched, until the new one is checked.
`--rerun` replaces an earlier copy, and is refused if the new project was changed since. Tests: `scripts/db/copyProject.test.ts`.

## 4. Import the old data (once, before go-live)

```bash
cd web
cp ../legacy/mkca/backend/data/chess_scheduler.db /private/scheduler_copy.db      # a COPY; never the live file
npm run migrate:legacy -- --scheduler-db /private/scheduler_copy.db --manager-dir /private/manager-export   # dry run + report
npm run migrate:legacy -- --scheduler-db /private/scheduler_copy.db --manager-dir /private/manager-export --apply
```

Review the report in `scripts/migrate-legacy/reports/` (unmatched names, composite sibling records, unresolved levels),
link scheduler coaches to accounts (Coaches page), then in **Schedule → Month Plans** publish the current and next month.

## 5. Go-live checklist

- `npm run test:security` against the deployed API (`TEST_API_BASE=https://<site>`) — live suite now runs.
- Settings → Page locks & PINs: set the three PINs, turn the locks on, test "Forgot PIN".
- Settings → Validation / Academy: toggles, academy name, Fees module.
- Supabase → Database → Backups: confirm daily backups (Pro plan: point-in-time recovery). Super Admins can download a
  JSON export in Settings → Page locks & PINs → Backup / export.
- Switch the old sites to read-only, then retire them once staff use Clevermate.
- **E-mail honesty (2026-12-04).** No migration. Nothing is e-mailed until Settings → Page locks & PINs → *E-mail sending* has a service, sender and API key (or the `MAIL_*` variables); the screens now say so instead of "sent". Resend without your own domain: sender `onboarding@resend.dev`, and it delivers only to the address the Resend account was opened with. Brevo: the sender must be verified in Brevo (a Gmail address works).
- **Handover: owner login ID + Forgot PIN for the owner's PINs (2026-12-04).** Migration `20261228000000_owner_pin_reset.sql` (after 20261227000000). Then deploy the web app. No new variable. Forgot-PIN links need e-mail sending set up and a confirmed recovery e-mail. **At handover**: the client signs in with the owner account, then in Settings → Page locks & PINs changes the login ID, the recovery e-mail (and opens its confirmation link), the e-mail sending account, the Force delete PIN, the deletion PIN (Deletion & archive) and the page PINs; and the password with Change password.
- **Clear all also clears the last import note (2026-12-05).** Migration `20261229000000_clear_all_import_notes.sql` (after 20261228000000): replaces `public.data_clear_all` only, no data changes. Deploy the web app after it (force deletes no longer wait for a sleeping engine).
- **Force delete and Clear all work on Supabase (2026-12-05).** Migration `20261230000000_safeupdate_where.sql` (after 20261229000000): replaces `app_private.purge_touch` and `public.data_clear_all` only, no data changes. Without it every Force delete and Clear all is refused with database code 21000 ("UPDATE requires a WHERE clause").
- **Security sweep + Clear all leaves no month behind (2026-12-05).** Migration `20261231000000_clear_all_build_guard.sql` (after 20261230000000): replaces `public.data_clear_all` and `public.schedule_month_record_build` only, no data changes. Deploy the web app **and** the scheduler (new engine check; the Dockerfile adds `--no-server-header`). No new variable: on Railway the web server now trusts one proxy hop by itself (set `TRUST_PROXY` only to override). If Today still shows an old month after this: run `npm run db:migrate` — without `20261230000000` Clear all is refused with database code 21000 and nothing is cleared.
  Supabase dashboard settings to confirm once (they cannot be set from the code): Authentication → *Secure password change* ON and *Minimum password length* 8 (a signed-in browser can otherwise change its own password straight through Supabase without the current one or Clevermate's rules); Authentication → *Bot and abuse protection* → CAPTCHA (Turnstile) ON with the same site key as `VITE_TURNSTILE_SITE_KEY`, so the "verify you're human" check is enforced by Supabase and not only shown; Authentication → Sessions: an inactivity timeout (e.g. 12 h) if the plan offers it.
- **Security sweep, part 2 (2026-12-06).** Order: deploy the web app and the scheduler first, then run `npm run db:migrate` (migrations `20261231010000_password_check_lockout.sql` — new table `password_check_attempts` and two functions — and `20261231020000_app_settings_owner_private.sql` — column grants and `app_owner_id()`; no data changes). The new web app works on either side of the migration. Check the scheduler's start-up log once: an `SCHEDULER_TOKEN is unsafe` line means the token must be replaced (same new value on the web app and the scheduler).
- **My notes + dashboard links (2026-12-12).** Migrations `20261231050000_private_notes.sql` and `20261231060000_dashboard_links.sql` (additive: two new tables and their functions). Run `npm run db:migrate`, then deploy the web app (no scheduler change). The web server reads notes as the signed-in person, so it needs `VITE_SUPABASE_ANON_KEY` (or `SUPABASE_ANON_KEY`) at run time; the account and system routes already use it, so it should be set; confirm it on Railway's web service. Without it the notes card says the server is not configured (503) and everything else works.
- **Optimisation pass (2026-12-14).** Migration `20261231140000_perf_rls_initplan_fk_indexes.sql` (speed only: 19 security rules written as `(select auth.uid())`, the same rules; 17 foreign-key indexes; one duplicate index dropped). Run `npm run db:migrate`, then deploy the web app and the scheduler in either order (the web reads the engine's new count-only answer and still understands the old one). `npm run build` now also writes `.br` / `.gz` copies of the built files (`scripts/precompress.ts`); the server sends them with a year's cache for `/assets/*`. Pages load on first open (route splitting): after a deploy an open tab reloads once by itself when it asks for a page file of the old build.
- **Master prompt Parts 1–9 (2026-12-15).** Migration `20261231160000_absence_cases_live_counter.sql` (one trigger: holding, cancelling or reopening an absence moves the attendance counter, so other people's screens follow at once). Run `npm run db:migrate`; before or after the web deploy, the app works either way. No scheduler change.
- **Dynamic academy, step 1 (2026-12-16).** Migration `20261231180000_dynamic_config_model.sql` (new columns and functions for the academy configuration; no table is removed). Order: `npm run db:migrate:dry` → read the report → `npm run db:migrate` → deploy the scheduler → deploy the web app. Schedules stay the same at every point in between (the old engine was checked with the new configuration, the new engine with the old one).
  - **The dry run** tries every migration that is not applied yet in one transaction, reports what changes and takes everything back. Run it at a quiet moment: saves wait for the few seconds it takes. If it says the database was busy, run it again. If more files are listed than this one, their changes are in the report too.
  - **A correct report for this migration:** `academy_config_versions` and `audit_logs` each have 1 row more (2 more if a level had a Friday tournament); changed values only in `academy_settings` (`version`, `updated_at`) and `scheduler.data_version`, and `curriculum_levels` (`tournament_day`) if there was a Friday; new columns; **no line with "REMOVED"**; in the configuration only `version` is "changed" (and `tournament_day` "friday" → "none"), everything else is "new"; "What the Settings page would refuse about it: none". Anything else: do not migrate, look first. "NOT compared" lists tables the login cannot fully read; that alone is no problem (`private_notes` can be there: its row security also applies to the owner of the table).
  - A dry run uses up some automatic ID numbers, so the IDs in `audit_logs` can have a gap afterwards. No audit row was deleted.
  - Until the web app is deployed, the old Settings page still offers "Friday" for a level. The database refuses to save it; that page then only says "Some settings need fixing" without marking the field.
- **Dynamic academy, step 2 (2026-12-16).** Migration `20261231190000_dynamic_levels_and_types.sql` (after 20261231180000): levels and batch types follow the academy's configuration. It changes column rules and functions only: no row, no value and no column changes, and no table is added or removed. Order as in step 1: `npm run db:migrate:dry` → read the report → `npm run db:migrate` → deploy the scheduler → deploy the web app. If step 1 is not live yet, both files run together in this one go.
  - **A correct report for this file alone** (step 1 is already live): no row, value, column or engine setting changes.
  - **A correct report for step 1 and step 2 together:** the one of step 1 above. `academy_config_versions` and `audit_logs` 1 row more each (2 more if a level had a Friday tournament), values only in `academy_settings` (`version`, `updated_at`) and `scheduler.data_version`, the new columns of step 1, only `version` "changed" in the configuration, **no line with "REMOVED"**, and nothing the Settings page would refuse. Anything else: do not migrate, look first.
  - Nothing looks different for Clevermate afterwards, apart from a few words (`docs/DECISIONS.md`, 2026-12-16, Step 2). Adding or hiding a level or type gets its page in step 6.
- **Dynamic academy, step 3 (2026-12-17).** Migration `20261231200000_coach_capacity.sql` (after 20261231190000): a coach's own rule for classes at the same time reaches the engine. It replaces one view (`scheduler.coaches`) and nothing else. Order as in step 1: `npm run db:migrate:dry` → read the report → `npm run db:migrate` → deploy the scheduler → deploy the web app. Steps that are not live yet run together in this one go.
  - **A correct report for this file alone:** no row, value, column or engine setting changes. Together with steps 1 and 2: the report described there.
  - Nothing changes for Clevermate: "A coach teaches one class at a time" stays on. The button for it gets its page in step 6.
- **Dynamic academy, step 4b (2026-12-17).** Migration `20261231210000_slot_windows.sql` (after 20261231200000): named opening windows, one new table. It fills the table once from the hours and the morning saved today, so it must run after the last change of the opening hours has been saved. Order as in step 1: `npm run db:migrate:dry` → read the report → `npm run db:migrate` → deploy the scheduler → deploy the web app. The earlier scheduler and web app work with the new database: they read hours and morning as before. Steps that are not live yet run together in this one go.
  - **A correct report for this file alone:** 1 new table (`public.academy_slot_windows`); more rows only there (13 for the standard hours: 6 evenings, 6 switched-off mornings and the Sunday); changed values only in `scheduler.data_version`; in the configuration only lines that start with "new      windows.*"; nothing the Settings page would refuse. Look at `name`, `opens` and `closes` there: they must be the opening hours you know.
  - Nothing changes for Clevermate: the windows say what the hours and the morning said. Adding windows gets its page in step 6.
- **Dynamic academy, step 4c (2026-12-17).** Migration `20261231220000_engine_rules.sql` (after 20261231210000): the engine rules, one new table. It takes over the values saved today, once. So don't change engine settings or the golden hour between the migration and the two deploys: the earlier web app would save the suggestion weights where the new engine no longer looks. Order as in step 1.
  - **A correct report for this file alone:** 1 new table (`public.academy_engine_rules`, 74 rows); 1 new column (`academy_settings.move_classes_of_closed_days`, on); changed values only in `scheduler.data_version`; in the configuration only lines that start with "new", all in `engine_rules` or `scheduling.move_classes_of_closed_days`. Where `value` differs from `default_value`, it must be a number you changed yourself.
- **Dynamic academy, step 4d (2026-12-17).** Migration `20261231230000_not_built_yet.sql` (after 20261231220000): settings the engine can't follow yet are refused. Two functions only; no table, row, value or engine setting changes, so a correct report for this file alone is empty. Order as in step 1.
- **Dynamic academy, step 5 (2026-12-17).** Migration `20261231233000_timetable_style.sql` (after 20261231230000): the timetable style. Functions only, so a correct report for this file alone is empty. Order as in step 1. Nothing changes for Clevermate: its style stays "Build".
- **Dynamic academy, step 6 (2026-12-17).** Migration `20261231234000_settings_pages.sql` (after 20261231233000): a signed-in browser may no longer call `academy_config_json()`. One right is taken away, no rows change, so a correct report is empty. The web server never used that way in, so the order is as in step 1.
- **Dynamic academy, step 7a (2026-12-17).** Migration `20261231235000_time_zone.sql` (after 20261231234000): the functions and views that had India time written in them ask `public.academy_tz()`. No rows change: the setting already holds `Asia/Kolkata`. The engine needs the new package `tzdata` (in `scheduler/requirements.txt`; the Docker build installs it).
- **Dynamic academy, step 8 (2026-12-17).** Migration `20261231236000_academy_setup.sql` (after 20261231235000): two new functions for the setup wizard. No rows change, so a correct report is empty. Nothing changes for Clevermate: its setup is done and it has students, so the wizard never opens and refuses to save.
- **Dynamic academy, step 7e (2026-12-17).** Migration `20261231237000_sunday_waiting_list.sql` (after 20261231236000): the waiting list accepts Sunday where the academy teaches on Sundays. One wider rule and one function; no rows change, so a correct report is empty. Nothing changes for Clevermate.
- **Dynamic academy, live (2026-12-18).** The migrations `20261231180000` to `20261231237000` were applied to the live database with the owner's OK, after a clean dry run (`PLAN_DYNAMIC_ACADEMY.md` §7). Still to do: deploy the scheduler, then the web app; until both are live, don't change engine settings, the golden hour or opening hours. Then `npm run check:integrity`.
- **The family app (2026-12-28; live: steps 1 to 5 done, no Firebase key yet, the switch in step 7 is off).** `docs/features/16_family_app.md`. Migrations `20261231254000_family_app.sql`,
  `20261231254100_academy_achievements.sql` (also makes the private bucket `academy-achievements`) and
  `20261231254200_family_clear_all.sql`. They add tables and functions, and replace `public.audit_module` and `app_private.purge_all_only` (the list of tables that Clear all empties);
  no student record changes. Order:
  Clevermate goes first and is the main place for the family server and staff screens; Multi-Branch follows in its own project (Bathri, 2026-12-28).
  1. `main` gets these same 6 commits, last one `e2ceda6` (never squash, rebase or cherry-pick: Multi-Branch's later sync needs them). If a push to `main` deploys the site, do steps 2 and 3 **before** the push: the database must be ready before the new code.
  2. `npm run db:migrate:dry`, read the report, then `npm run db:migrate`.
  3. On the web service: `FAMILY_TOKEN_PEPPER` (32+ random characters, a new one, never the Multi-Branch one; changing it later stops
     every code) and `FAMILY_APP_ORIGINS` (the web app's exact address, if there is one). Leave `FAMILY_TEST_MODE` unset. For pushes:
     `FAMILY_FCM_SERVICE_ACCOUNT`, from the **same Firebase project** as the app. All `FAMILY_*` variables: `web/.env.example`.
  4. Deploy the web app **on a host that keeps `web/server.ts` running** (Railway). On Netlify no push goes out and no due account is
     deleted. No scheduler deploy.
  5. Check: `GET <site>/api/family/v1/meta` answers `success: true`; `POST …/auth/start` with `{"family_code":"CLEV-AAAA-AAAA"}` answers 401
     `invalid_code` (503: the pepper is missing or too short).
  6. The mobile app must be built with `APP_API_SERVERS=CLEV=https://<site>`: an app built without it does not know this server.
  7. Super Admin: Records → Mobile app → App settings → "Families can sign in to the app". It is **off** until then.
  Undo: turn that switch off, or deploy the version before; the new tables can stay.
- **Absolute Weekly Schedule, only to look at (L2; LIVE since 2026-12-30, all seven steps done).** `docs/features/17_absolute_weekly_schedule.md`. Migrations
  `20261231257000_weekly_plan.sql` and `20261231258000_weekly_plan_routes.sql`: seven new tables, their functions, one new refresh counter;
  they replace `live_version`, the functions of Clear all and of the Force deletes (account, students), and two checks of the academy settings
  (start times may be up to 180 minutes apart, before 120). No new variable. The tab changes no class, no student and no month.
  Order: **engine, migrations, web app.** The branch mixes engine and web commits, so the first push is one fixed commit, **`2b15d11`**: its engine is
  the tested one (`scheduler/app`, `requirements.txt` and `Dockerfile` equal the end of the branch) and it has no tab and no route yet.
  Never push a later commit before the migrations are in: the website would show the tab without its tables.
  All in Git Bash, in the root folder; `R=https://github.com/fenricbathri-sketch/ALL_IN_ONE.git`:
  1. Compare both copies: `git fetch origin main && git merge-base --is-ancestor FETCH_HEAD absolute-week && echo ok`, the same with `git fetch $R main`.
     No "ok": stop.
  2. `git switch main && git merge --ff-only absolute-week` (only on this computer).
  3. Engine: `git push $R 2b15d11:main`, then `cd web && npm run engine:live -- 2b15d11`. A sleeping engine has no connection: open a schedule page of
     the live site once. Not seen within 10 minutes: stop. The website is built again by this push too, that is fine: it still works like before.
  4. `npm run db:migrate:dry`. Right is: exactly the two files; new tables `weekly_*` (seven); one row more in `live_counters`; **no** value
     changed in rows that were there, nothing removed, the engine's configuration unchanged. Harmless: "NOT compared" for
     `private_notes` or a family table, and "busy" (run it again). Anything else: stop and ask. Then `npm run db:migrate`.
  5. Website: `git push $R main:main`, then `git push origin main:main`.
  6. Wait until the live page has the new `assets/index-*.js` (the engine can restart too; a search it cuts off needs one click on "Search again"). Look: `/api/health` is 200; Action Center → "Absolute Schedule" opens, the first search ends, the seconds are written down
     (18 on Bathri's computer); a coach does not see it and gets 403 from `/api/weekly-plan`; Today, Day Planner and Settings open as before.
  7. The setting that belongs to this release (Bathri, 2026-12-30): Settings → the academy setup → Batch types → **Individual → "Most classes from a second coach": 1**
     (before: empty = no limit), Save. It is audited and can be taken back in the same place. The monthly Build reads it too: an Individual
     can get fewer classes from the next Build when the main coach is full. Months that are built keep their classes, but will say "out of date".
     At once: suggestions for make-up and compensation classes of Individuals put a second coach above the limit last or leave them out, and the
     tab searches once more.
     The standard for new academies stays as it is, because the golden snapshot is made from it.
  **Take back** (both tried in a throw-away copy, 2026-12-30). Never use `git revert` here: some of these commits also hold the migrations.
  - Only the engine is live (after step 3, before step 4). Not from local `main`, it has the tab:
    `git switch -c l2-takeback 2b15d11`, `git restore --source=79f54c5 --staged --worktree -- scheduler`, commit, `git push $R l2-takeback:main`.
    (`79f54c5` was live before; compare it with step 1.) Before a new try, merge this commit into `main` and bring the engine back.
  - The website is live (after step 5): on `main`, one new commit, `git restore --source=2b15d11 --staged --worktree -- web ':(exclude)web/supabase/migrations'`,
    then push it to both. The website is as before, the migrations stay in the folder.
  - The new tables **must stay**: Clear all and the Force deletes (account, students) use them now.
  - If step 7 was done: empty the field again and save.
- **Absolute Weekly Schedule, the trial run (L3; released 2027-01-01, `668d592`).** `docs/features/17_absolute_weekly_schedule.md`, section 16. In the
  tab the view "Try as a month" is new; it saves nothing. Migration `20261231260000_weekly_plan_view.sql`: one view for the engine,
  `scheduler.weekly_plan`, which nothing reads yet; no table, row or value changes. No new variable. Order: **engine, migration, website**, because the
  page asks an address of the new engine. Steps 1, 3, 4 and 6 of L2 above, with these differences:
  1. Both copies must still be at the `main` this branch was made ready for. Then the engine alone, as one commit on `main`:
     `git switch main && git restore --source=absolute-week --staged --worktree -- scheduler`, commit, push it to `$R`, `npm run engine:live -- <that commit>`.
  2. `npm run db:migrate:dry`. Right is: exactly the one file, one new view, no row or value changed, the engine's configuration unchanged. Then `npm run db:migrate`.
  3. `git merge absolute-week`, build, push `main` to both copies.
  4. Look: the tab opens, "Try as a month" ends with a report for this month and the next one, the saved month is the same as before, a coach gets 403.
  **Take back:** put `web` (without `web/supabase/migrations`) and `scheduler` back to the `main` before it, as one new commit. The view may stay.
- **Absolute Weekly Schedule, changing the saved week (L4a; NOT live, on the branch `absolute-week`; needs Bathri's yes).** `docs/features/17_absolute_weekly_schedule.md`,
  section 17. Migration `20261231263000_weekly_plan_changes.sql`: new functions only, and three checks of tables (`weekly_class_terms` loses the one on level numbers and
  gets "a class ends on the day it starts"; `change_sets` knows the kind `weekly_plan`). No row or value changes. No new variable. No page uses it before L4b, so it can go
  out together with L4b. Order: **engine, migration, website**, because the server asks an address of the new engine and functions of the new database. Steps as for L3 above;
  right in the dry run is: exactly the one file, no row or value changed, the engine's configuration unchanged.
  **Take back:** the website and the engine as for L3. The functions may stay: nobody calls them then. A week that was saved meanwhile stays in its tables and changes no month.

## 6. Keeping the Railway bill under $0.50

Check the projection any time with `cd web && npm run cost:estimate` (pass the numbers from Railway → each service → Metrics, e.g. `-- --hours 8 --web-mb 110 --engine-mb 100`). Baseline and reasons: `docs/perf/BASELINE_2026-12-14.md`, results: `docs/perf/OPTIMIZATION_REPORT_2026-12-14.md`.

- [ ] **Serverless ON** for both services (Railway → service → Settings → Serverless). Memory while awake is ~95 % of the bill.
- [ ] Both services and Supabase in **Singapore**.
- [ ] Engine variable `SCHEDULER_DB_IDLE_CLOSE_SECONDS` unset (default 120) or > 0 — `0` keeps database connections open and the engine never sleeps.
- [ ] No `KEEP_AWAKE_URL` / `RENDER_EXTERNAL_URL` on Railway (they turn the engine's keep-awake ping on).
- [ ] No uptime monitor or cron pinging the site (each ping wakes it for 5–10 minutes).
- [ ] After a deploy, Railway → Deployments shows **Sleeping** for both services within ~10 minutes of the last request.
- [ ] A usage alert at $0.75 (Railway → Workspace → Usage → alerts) so a surprise shows before the $1 ceiling.
- [ ] Once a month: `npm run cost:estimate` with the month's hours awake; if it is over $0.50, the memory while awake is the lever (see the report).

**Same settings on a generic Docker host / VPS:** run each service with a memory limit (web `--memory 256m`, engine `--memory 320m`; the measured peaks are 289 MB and 240 MB, so do not go lower), keep `SCHEDULER_DB_IDLE_CLOSE_SECONDS` at its default, put both behind a proxy that starts them on demand only if the host bills by the hour awake (on a fixed-price VPS, sleep saves nothing), and serve the web app's `dist/` through the Node server (it sends the pre-compressed files) or any proxy that honours `.br` / `.gz` siblings.

# Security sweep — 2026-12-05

The owner's 25-area checklist, checked against what Clevermate actually has. Areas for features Clevermate does not have
(payment gateway, AI features, public sign-up, parent/student logins, native mobile apps) are skipped.
Decisions for every fix: `docs/DECISIONS.md` (2026-12-05 entries).

## Fixed in this sweep

| Area | Problem | Fix | Test |
|---|---|---|---|
| Business logic / data | After Settings → Clear all, Today still showed a month (e.g. January, 200 students): a month build that was already running saved its result after the wipe, and browsers kept cached engine answers for up to 5 minutes | Clear all stamps `scheduler.active_metadata['data_cleared_at']`; the engine refuses to save a run that started before the stamp moved (409); `schedule_month_record_build` refuses a summary with an old stamp; browsers drop cached answers right after Clear all / any Force delete; Today's schedule card refreshes live | `web/scripts/db/purge.test.ts`, `scheduler/tests/test_clear_all_build_guard.py` |
| Authorization / API | Engine proxy: an encoded `?` or `#` (`…/engine/master/clear-all%3F`) slipped past the blocked-path list and the Settings-PIN check, letting any Admin run the engine's own wipe without the Super Admin check, PIN or audit | Path split into segments, empty / `.` / `..` / backslash / control characters refused, every segment forwarded percent-encoded; `schedulerFetch` refuses `?`, `#`, `//`, whitespace | `web/server/lib/engineProxyPath.test.ts` |
| DoS / logging | No `trust proxy` on Railway: the whole academy shared one rate-limit bucket and every log line had the proxy's address | `trust proxy` = 1 hop on Railway (`TRUST_PROXY` overrides) | — |
| File upload | Excel import: JSON body limit 1 MB refused workbooks over ~750 KB; no check on the unpacked size (zip bomb) | 12 MB body limit on the upload route only; engine refuses workbooks over 200 MB unpacked, 2000 entries or 200:1 ratio | `scheduler/tests/test_xlsx_unpacked_size.py` |
| Privacy / storage | Photos of deleted students and staff, and replaced photos, stayed in the `people-photos` bucket | Deleted people's folders emptied after Force delete / Clear all / account delete; replaced photos tidied after a card save (fresh uploads kept 15 min) | `web/server/lib/photoCleanup.test.ts`, `forceDeleteRoutes.test.ts` |
| Authentication | Passwords like `Password123`, `chess123` or one containing the login ID were accepted | Common-password list, "one letter + digits" refused, login ID refused; generated temporary passwords obey the same rules | `web/server/lib/passwords.test.ts` |
| Server | Scheduler sent a `server: uvicorn` header | `--no-server-header` | — |

## Checked and already fine

- Headers: CSP, X-Frame-Options, HSTS (production), nosniff, no `x-powered-by`; no CORS (same-origin only).
- Sessions: page-lock cookies HttpOnly + SameSite=Strict + Secure in production; page locks idle-lock after 30 minutes.
- Roles come from `profiles` on the server, never from token metadata; RLS + `SECURITY DEFINER` functions; every route declares `auth`/`page` (offline registry suite).
- Login errors are generic; CAPTCHA (Turnstile) on sign-in when configured.
- Mail links use `APP_URL`, not the request's Host header.
- Injection: dynamic SQL only from whitelists; no PostgREST string filters built from input.
- Achievement evidence links must be `https://` (database check); logo upload checks the file's magic bytes; storage buckets are private.
- Scheduler: token compared with `compare_digest`, API docs behind the token, container runs as non-root.
- PWA: the service worker caches no API answers; no source maps shipped.
- Dependencies: `npm audit --omit=dev` = 0. The 4 moderate dev-only advisories (vite-plugin-pwa → workbox-build → glob/minimatch) only affect the build machine; the only fix is a breaking downgrade, so they are left.

## For the owner to confirm (outside the code)

- Supabase dashboard → Auth: "Secure password change" on, minimum length 8, CAPTCHA enforced, session inactivity timeout set (Clevermate has no app-wide idle sign-out of its own).
- Run `cd web && npm run db:migrate` on the live project (migrations `20261230…` and `20261231…`), then redeploy **both** the web app and the scheduler.

## Not done

- `scheduler/requirements.txt` uses `>=` ranges, so each build takes the newest versions; pinning them is a separate change.
  `pip-audit -r scheduler/requirements.txt` (2026-12-06): no known vulnerabilities.
- Two-factor sign-in is not a Clevermate feature.

## Part 2 — 2026-12-06 (findings from a second review)

| Severity | Finding | Result | Test |
|---|---|---|---|
| Critical | Scheduler: `/health` + `X-Matched-Path: /api/…` reached any engine route without `SCHEDULER_TOKEN` (the path rewrite ran after the token check) | Fixed: no path header is trusted; start-up error when the token looks like an unevaluated command or is low-variety | `scheduler/tests/test_security.py` |
| High | Engine proxy: unused paths gave any Admin more than their pages (`audit-logs`, `master/data`, `events/stream`, engine `DELETE master/students/{id}`, hand-written deleted-records entries); engine `config` outside the Settings lock | Fixed: refused (404 / 409); `config` behind the Settings PIN | `web/server/lib/engineProxyPath.test.ts` |
| High | Engine `change-level` "without level history" | Not a bypass: it is the Level card's own path; the database trigger writes the level history on every path and the proxy audits it. Kept | — |
| Medium | Current-password checks had no per-person lockout | Fixed: 5 wrong in 15 minutes → 15-minute lock (429), audited, booked before the check | `web/scripts/db/passwordLockout.test.ts`, `web/server/lib/passwordCheck.test.ts` |
| Low | A Coach could read `app_settings.recovery_owner_id` | Fixed: column hidden; staff get it from `app_owner_id()` | `web/scripts/db/appSettingsPrivate.test.ts` |
| Low | Coaches read the `students` table directly | Kept: their screens need the roster; no contact, fee, notes or leaving-reason data is in it (owner decision 2026-11-23) | `web/scripts/db/studentNotes.test.ts` (notes stay hidden) |
| Low | 30-second role cache per server copy | Kept: every database write re-checks the role | — |
| Low | Migrations not yet applied on live | Operational: deploy, then `npm run db:migrate` (`docs/DEPLOYMENT.md`) | — |

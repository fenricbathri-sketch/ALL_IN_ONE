# Family app in Clevermate: progress

Asked by Bathri on 2026-12-28: "Just push that feature to Clevermate." The family app and the family code were built first in the
Multi-Branch product; the branch `family-app` (6 commits from `222bb12`, last one `e2ceda6`) builds them for Clevermate: one academy,
no branches.

**Clevermate is the main place for the family server and the staff screens (Bathri, 2026-12-28).** New work on them is done here.
Clevermate goes first and does not wait for Multi-Branch, which follows later in its own project. The phone app itself stays in the
Multi-Branch repository.

**State (2026-12-28):** on `main` with the same 6 commits; the three migrations are applied to the live database (dry run first: 18 new
empty tables, no existing row changed). `FAMILY_TOKEN_PEPPER` is set and the live check passed (`/meta` answers, a made-up code gets 401).
**Still open:** the switch "Families can sign in to the app" (off), the Firebase key, and the phone app built for this server.

## Done

| Part | State |
|---|---|
| Baseline before any change (2026-12-28) | lint, 71 offline security checks, 385 unit tests, 475 database tests: all pass |
| 1. Database | `20261231254000_family_app.sql`, `20261231254100_academy_achievements.sql`, `20261231254200_family_clear_all.sql` + 47 tests in `web/scripts/db/family*.test.ts` |
| 2. Server | `server/family/*`, `server/routes/{family,academyAchievements}.ts`, login level `family`, rate limits, CORS, push worker; 6 new security checks; tried on a local production-mode server (preflight, `/meta`, refusals) |
| 3. Screens | Menu → Records: Mobile app, Family notices, Academy achievements; Mobile app → App settings (Super Admin). Audit lines under People → Family app |
| 4. Checks | Type check 0 errors; offline security 77 / 77; unit 424 / 424; database 523 / 523; all migrations on a real PostgreSQL 17. Screens opened in a real browser with made-up data as Super Admin, Admin (phone size) and Coach (refused, no menu entry). Not run: scheduler tests (no Python file changed) and the live security suite (needs a Supabase project) |
| 5. Docs | `docs/features/16_family_app.md`, NAVIGATION, DEPLOYMENT, ARCHITECTURE, PROGRESS |
| Security review | Every family database function compared with the original: only branch filters went. No browser can call any of the 116 functions, every staff function checks the role, all tables and the picture store are closed. Nothing found |
| 6. Mobile app | One app, the server chosen by the code's letters (`APP_API_SERVERS`), in the Multi-Branch repository, commit `c0f0d41`. `verify:live` against a local Clevermate: 63 / 63. In a browser, with the main server switched off, a CLEV code signs in here |

## Next steps

1. ~~Baseline tests + lint.~~ 2. ~~Finish the SQL, port its tests, call every `family_*` function at least once, clear-all test.~~
3. ~~Server.~~
4. ~~Screens.~~
5. ~~Docs, full checks, push `family-app`.~~ 6. ~~The mobile app.~~
7. **Go live in Clevermate:** ~~`main`, the live database, the secret, the live check~~; left is the switch:
   `docs/DEPLOYMENT.md` §5, last entry. `main` must get these same 6 commits (no squash, no rebase, no cherry-pick).
8. **Afterwards, in the Multi-Branch project: its sync.** Nothing here waits for it. First its sync catches up to `222bb12` (four older
   commits wait there since 2026-12-24). Then `git merge -s ours e2ceda6` marks the 6 commits as already there, because it has its own
   copy of this feature. Name exactly `e2ceda6`, never `main`: `-s ours` on `main` would also drop everything newer. Then it syncs the
   later commits as usual. Steps: its `docs/branch/README.md` → "The family app". It refuses `CLEV` as an academy code.
9. ~~The docs of both products.~~

History, not needed any more (this is how the shared files were taken over): in the Multi-Branch repository, branch `family-api`, run
`git diff b7f80a9d family-api -- web/server/core/router.ts web/server/core/http.ts web/server/security.ts web/server.ts web/netlify/functions/api.mts web/server/routes/index.ts`
and take only the family hunks.

## Choices made

Also in `docs/DECISIONS.md` (2026-12-28).

- Code letters `CLEV`, fixed in `public.family_code_prefix()`, not a setting: the app finds this server by them. No Multi-Branch
  academy may use the same letters.
- Achievements for the whole academy: Super Admin only; an Admin posts for chosen students (as in Multi-Branch). No "branches" audience.
- Messages go to all families (`family_message_send(p_actor, p_title, p_body, p_key)`, no branch).
- **Known gap, to tell Bathri**: a family whose last student is deleted for good stays, visible to Super Admins only, with its
  guardians' contacts and no delete button (the same in Multi-Branch).
- Never name anything in Clevermate `visible_branches`, `require_feature`, `actor_academy`, `try_uuid`, `branch_frozen`, `freezes` or
  `branches`: the sync would carry it over the real ones. The helper here is `app_private.family_uuid`.

## Facts found

- Clevermate has no staff ticks (`shared/features.ts` is engine switches): role + page lock is the rule.
- `audit_logs` has no branch / academy column; holidays, classes and tournaments have no branch. `student_month_json` and the
  syllabus functions match Multi-Branch except the branch filters and one newer Clevermate rule (missed extra tournament).
- CI runs on `main` and pull requests only; pushing `family-app` starts nothing.
- `test:unit`, `test:db` and `test:offline` use globs, so new tests run by themselves. The purge test does not look at
  `app_private`: the clear-all test for the family tables is in `familyPosts.test.ts`.
- No `supabase/rollback` folder here. `safeupdate.test.ts` fails on an UPDATE / DELETE without its own WHERE.
- The app needs a non-empty `branch_name`: the database sends the academy's name, and one entry in `branches`.
- An event may take an old alert away while the app is off (a cancelled tournament, a corrected level). It never writes one.

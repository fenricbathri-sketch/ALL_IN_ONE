# Family app in Clevermate: progress

Asked by Bathri on 2026-12-28: "Just push that feature to Clevermate." The family app and the family code were built first in the
Multi-Branch product; this branch (`family-app`, from `222bb12`) builds them for Clevermate: one academy, no branches.

**Three things wait for Bathri's yes:** moving Clevermate `main`, changing the live database (`npm run db:migrate`), and anything
on Railway (variables, deploy). Pushing the branch `family-app` was asked for.

## Done

| Part | State |
|---|---|
| Baseline before any change (2026-12-28) | lint, 71 offline security checks, 385 unit tests, 475 database tests: all pass |
| 1. Database | `20261231254000_family_app.sql`, `20261231254100_academy_achievements.sql`, `20261231254200_family_clear_all.sql` + 47 tests in `web/scripts/db/family*.test.ts` |

## Next steps

1. ~~Baseline tests + lint.~~ 2. ~~Finish the SQL, port its tests, call every `family_*` function at least once, clear-all test.~~
3. **Server**: copy `server/family/*`, `server/routes/{family,academyAchievements}.ts` and their tests in `server/lib` (familyRoutes,
   familyPush, familyForm, academyAchievements, postForm) from Multi-Branch. Remove `asSystem` / `core/branch`, `finishAcademyDeletes`,
   branch_id in messages, branch_ids in posts; `academyCode` / `academyForCode` use `public.family_code_prefix()` and the academy's
   name. Router login level `family`, rate limits, Retry-After, error words; CORS only for `/api/family/v1` and the logo; the app's
   headers; the push worker in `server.ts` (`inProcessKicker` takes no second argument here: check). Security registry + matrix: a
   staff token is refused on family routes, a family token on staff routes, a coach is refused, an Admin without the PIN is refused
   on locked pages.
4. **Screens**: `src/features/family/*`, `src/features/achievements/*`, `src/lib/{apiUpload,photoPrep}.ts`, navigation + `App.tsx`,
   without the branch parts, colours from tokens. Audit page labels for module `family_app`. `.env.example`: `FAMILY_*` (its own
   `FAMILY_TOKEN_PEPPER`).
5. **Docs, full checks, push `family-app`.**
6. **The mobile app** (`CLEAVERMATE_APP` in the Multi-Branch repository): one app, the server chosen by the code's letters;
   `verify:live` against a local Clevermate with made-up data.
7. **Before Clevermate `main` moves**: Multi-Branch must not run the 254000 / 254100 files (a fresh database would break on
   `family_notices.branch_id`, a live one would lose its branch filters for a moment). Idea: a list of upstream files it skips, in its
   `migrate.ts` and test harness; the clear-all file gets a normal `__branch.sql` adapter. Prove it on a fresh and an upgraded
   database. The hourly sync reads Clevermate `main`. The family tests here have the same file names as Multi-Branch's own: the sync
   must keep Multi-Branch's.
8. Update the docs of both products: the feature now belongs in Clevermate too (Bathri 2026-12-28).

What to take from the shared files: in the Multi-Branch repository, branch `family-api`, run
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

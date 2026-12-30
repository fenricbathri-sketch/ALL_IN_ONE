# Gemini report 2, 2026-12-30: weekly plan routes (L2f)

Commit of web/: `491bee3` (branch `absolute-week`, clean `web/` and `scheduler/`)   Free at the start: 3.9 GB disk, 6.4 GB memory

## In short
All steps passed with 0 failures and 0 skips: `npm run lint` (exit 0), security registry (`77/77`), routes (`25/25`), numbers (`16/16`), DB fingerprint (`7/7`), DB weekly-plan tables/functions (`12/12`), roles (`19/19`), purge (`10/10`), and neighbours (`15/15`).
Nothing failed.
Nothing is not proven (no tests were skipped).

| Step | Passed | Failed | Skipped | Time | Remark |
|---|---|---|---|---|---|
| 1 Types | pass | 0 | 0 | 5 s | `npm run lint` (`tsc --noEmit`) exit code 0 |
| 1 Security registry | 77 | 0 | 0 | 5 s | `Offline security: 77 passed, 0 failed.` (exit code 0) |
| 2 Routes | 25 | 0 | 0 | 1.10 s | `weeklyPlanRoutes.test.ts`: `25 passed, 0 failed` |
| 2 Numbers | 16 | 0 | 0 | 0.61 s | `weeklyPlan.test.ts`: `16 passed, 0 failed` |
| 3 Fingerprint | 7 | 0 | 0 | 17.87 s | `weeklyPlanInput.test.ts`: `7 passed, 0 failed` |
| 3 Tables and search functions | 12 | 0 | 0 | 11.57 s | `scripts/db/weeklyPlan.test.ts`: `12 passed, 0 failed` |
| 4 Roles | 19 | 0 | 0 | 15.38 s | `scripts/db/roles.test.ts`: `19 passed, 0 failed` |
| 4 Purge | 10 | 0 | 0 | 18.68 s | `scripts/db/purge.test.ts`: `10 passed, 0 failed` |
| 4 Neighbours | 15 | 0 | 0 | 2.13 s | `egress`, `fixedValues`, `engineProxyPath`: `15 passed, 0 failed` |

## Failures
None. All steps passed with 0 failures and 0 skips.

## Anything strange
None. No errors, retries, or memory issues observed; `docs/fixes/GEMINI_REPORT_2026-12-30.md` was left untouched.

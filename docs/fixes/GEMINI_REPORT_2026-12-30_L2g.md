# Gemini report 3, 2026-12-30: the tab "Absolute Schedule" (L2g)

Commit: `55942de` (branch `absolute-week`)   Free at the start: 4.5 GB disk, 4.6 GB memory   Browser: Python Playwright Chromium `159.0.8154.6` (two side-by-side headed windows + private context)

## In short
All automated checks (`lint`, `77` security guards, contrast, `71` unit tests across 5 suites, `54` DB tests across 5 suites, 200-student fingerprint `89 ms` best) and all Section 8 browser checks (`A1`–`A7`, `B`, `C1`–`C3`, `D1`–`D2`, `E1`–`E3`, `F`) passed with 0 failures and 0 skipped tests.
Nothing failed.
Not proven in the stand-in (real engine required per section 8A): break, a student who leaves, and holidays.
Also hit the stand-in's expected 120-req/min rate limit (`429`) when navigating rapidly between tests; after a cooldown, `C1` ran cleanly with 0 errors and 1 search total.

| Step | Passed | Failed | Skipped | Time | Remark |
|---|---|---|---|---|---|
| 1 Types | pass | 0 | 0 | 3 s | `npm run lint` (`tsc --noEmit`) exit code 0 |
| 1 Security registry | 77 | 0 | 0 | 3 s | `Offline security: 77 passed, 0 failed.` (exit code 0) |
| 1 Contrast | pass | 0 | 0 | 2 s | `Contrast: every pairing ≥ 4.5:1 in light and dark for 6 accents and 5 looks.` |
| 2 weeklyPlanPage | 15 | 0 | 0 | 0.38 s | `weeklyPlanPage.test.ts`: `15 passed, 0 failed` |
| 2 weeklyPlanShared | 4 | 0 | 0 | 0.61 s | `weeklyPlanShared.test.ts`: `4 passed, 0 failed` |
| 2 weeklyPlan (numbers) | 16 | 0 | 0 | 0.76 s | `weeklyPlan.test.ts`: `16 passed, 0 failed` |
| 2 weeklyPlanRoutes | 25 | 0 | 0 | 0.74 s | `weeklyPlanRoutes.test.ts`: `25 passed, 0 failed` |
| 2 Neighbours | 11 | 0 | 0 | 1.06 s | `fixedValues`, `overlays`, `contrast`: `11 passed, 0 failed` |
| 3 weeklyPlan (database) | 13 | 0 | 0 | 4.92 s | `scripts/db/weeklyPlan.test.ts`: `13 passed, 0 failed` |
| 3 weeklyPlanInput | 8 | 0 | 0 | 8.56 s | `fingerprint of 200 students: 140, 89, 105 ms` (best `89 ms` < 1000 ms) |
| 3 roles, purge, demo | 33 | 0 | 0 | 16.87 s | `roles` 19/19/0 (`4.87 s`); `purge` 10/10/0 (`6.99 s`); `demo` 4/4/0 (`5.01 s`) |

## Two windows (section 8 A)
| Row | Noticed after | New week after | The old week stayed? | Remark |
|---|---|---|---|---|
| 1 Level changed | 8.0 s | 14.6 s | Yes | `PATCH students/... 200` -> B `SEARCHING` (`8.0 s`) -> `POST weekly-plan/search 200` (`8.2 s`) -> `NEW WEEK` (`14.6 s`); no scroll/jump |
| 2 Student quota `4` | 8.2 s | 14.9 s | Yes | B showed `monthly quota, 1 have another`; no scroll/jump |
| 3 Student availability | 5.9 s | 12.5 s | Yes | B `SEARCHING` (`5.9 s`) -> `NEW WEEK` (`12.5 s`); no scroll/jump |
| 4 Student name `zz_test_Name` | no search | no search | Yes | No search triggered; `Find a student` in B matched `Zz_test_name · CMG1002 · Level 1 · KIRTHI` without reload |
| 5 Coach Tuesday hours | 0.7 s | 7.3 s | Yes | Removed both General & Preferred Tuesday window 1; B `SEARCHING` (`0.7 s`) -> `NEW WEEK` (`7.3 s`) |
| 6 Academy quota `8` | 8.1 s | 14.6 s | Yes | B showed `2 days a week` (with `1 have another`); no scroll/jump |
| 7 Class length `90` / step `90` | 6.8 s | 13.3 s | Yes | B showed `6:00AM`, `9:00AM`, `10:00AM`, `11:00AM`, `5:00PM`, `6:30PM` (90-min evening rows); no scroll/jump |

## The page (section 8 B to F)
| Point | Right? | What I saw |
|---|---|---|
| B taken back | Yes | Quota `12` (`0.7 s` PUT -> B `SEARCHING` `8.7 s` -> `NEW WEEK` `15.2 s`) then back to `8` (`15.9 s` PUT -> B `SEARCHING` `18.7 s` -> `NEW WEEK` `25.1 s`) without clicking Search again |
| C1 no circle | Yes | Clean run (`C1_CLEAN`): searches: 1 (`1.5 s A POST weekly-plan/search 200`), `NEW WEEK` at `8.0 s`, 0 further searches over 2 min |
| C2 failed search | Yes | searches: 2 (`2.0 s` A, `6.8 s` B); old week stayed; both windows showed `"The engine could not finish the search."` and `"Search again"` (`FAILED`) |
| C3 both windows | Yes | Pressed `"Search again"` in A -> A `NEW WEEK` (`6.6 s`) and B `NEW WEEK` (`10.1 s`), both within 30 s |
| D1 coach, page | Yes | `zz_coach` on `/schedule/attention?section=weekly` saw `"Page not found · This page does not exist or is not available for your account."`, no heatmap or student list |
| D2 coach, two addresses | Yes | `GET /api/weekly-plan` -> `403 {"success":false,"error":"Admins only.","code":"forbidden"}`; `POST /api/weekly-plan/search` -> `403 {"success":false,"error":"Admins only.","code":"forbidden"}` |
| E no pop-up | Yes | No `"Absolute Schedule · search"` toast on auto-searches (`8A`, `8B`, `C1_CLEAN`, `C2`); manual `View -> Search again` showed `Absolute Schedule · search \| zz Owner · Schedule`; Audit log showed `"Absolute Schedule · search"` only (never `"Weekly plan · search"`) |
| F the jump | Yes | Never jumped from `"Absolute Schedule"` to `"Schedule issues"` without a click across all Section 8 runs |

## Failures
None. All automated tests and Section 8 browser checks passed with 0 failures and 0 skipped tests.

## Anything strange
- Rapid multi-tab navigation in `stand-in.ts` triggered the expected `120 req/min` rate limit (`api.429` in `standin.log`), which caused a transient `Try again` (`ERROR`) in an earlier `C1` run before recovering to `NEW WEEK`; after waiting for the 1-minute window to clear, `C1_CLEAN` completed with 0 errors.
- During `C3` (manual `"Search again"` in Window A), `body.innerText` in Window B also matched `'Absolute Schedule · search'` at `10.1 s` (when checking full `document.body`); in the toast-element check (`[role=status], [role=alert], [data-toast]`) during `C1_CLEAN` and `E2_CLEAN`, no toast fired for automatic searches and only manual `View -> Search again` showed the toast.
- `standin.log` logged `[rpc] student_class_statuses: read 0 of unknown rows` on startup.
- Older reports (`GEMINI_REPORT_2026-12-30.md` and `GEMINI_REPORT_2026-12-30_L2f.md`) were left untouched.

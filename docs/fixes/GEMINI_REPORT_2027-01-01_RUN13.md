# Gemini report 13, 2027-01-01: the trial run of a month (L3d), and one corrected width
Commit: 320698a   Memory free: 6.7 GB   Start and end time: 2027-01-01T16:53:00+05:30 - 2027-01-01T17:48:46+05:30
Logs: `docs/fixes/GEMINI_LOG_RUN13.txt`   Pictures: `docs/fixes/GEMINI_PICTURES_RUN13/`   Temp `$T`: removed (0 failures)

## 1. Engine and Web Tests (Sections 3 and 4)

| Command | Exit code | Passed | Failed | Skipped | Time | Last line of the log |
|---|---:|---:|---:|---:|---|---|
| `pytest ... tests/test_weekly_trial.py` (`trial`) | 0 | 78 | 0 | 0 | 0m16.900s | `trial, exit code: 0` (`78 passed, 3 warnings in 14.22s`) |
| `pytest ... tests/test_weekly_maker.py` (`maker`) | 0 | 198 | 0 | 0 | 1m23.679s | `maker, exit code: 0` (`198 passed, 3 warnings in 81.91s`) |
| `pytest ... tests/test_weekly_checks.py` (`checks`) | 0 | 91 | 0 | 0 | 0m7.940s | `checks, exit code: 0` (`91 passed, 3 warnings in 6.25s`) |
| `pytest ... tests/test_tournament_coach.py tests/test_weekly_consistency_and_formats.py` (`changes`) | 0 | 47 | 0 | 0 | 0m43.122s | `changes, exit code: 0` (`47 passed, 3 warnings in 41.49s`) |
| `pytest ... tests/test_weekly_search.py tests/test_fixed_values.py tests/test_rank_wiring.py tests/test_scratch_academy.py tests/test_fixplan_step2.py` (`neighbours`) | 0 | 168 | 0 | 0 | 4m10.677s | `neighbours, exit code: 0` (`168 passed, 3 warnings in 248.89s`) |
| `pytest ... tests/test_golden_snapshot.py` (`golden`) | 0 | 4 | 0 | 0 | 2m8.836s | `golden, exit code: 0` (`4 passed, 3 warnings in 127.45s`) |
| `npm run lint` (`types`) | 0 | — | — | — | 0m5.118s | `types, exit code: 0` |
| `npx tsx --test server/lib/weeklyPlanRoutes.test.ts` (`routes`) | 0 | 35 | 0 | 0 | 0m4.418s | `routes, exit code: 0` (`35 passed, 0 failed, 0 skipped`) |
| `npx tsx scripts/security-offline.ts` (`security`) | 0 | 77 | 0 | 0 | 0m3.594s | `security, exit code: 0` (`Offline security: 77 passed, 0 failed.`) |
| `npx tsx --test server/lib/*.test.ts` (`unit`) | 0 | 520 | 0 | 0 | 0m13.562s | `unit, exit code: 0` (`520 passed, 0 failed, 0 skipped`) |
| `npm run build` (`build`) | 0 | — | — | — | 0m39.271s | `build, exit code: 0` (`Done in 104ms`) |

## 2. Browser checks (Section 5)

| Box / Check | Width (target) | Real `innerWidth` | (a) overflow count | (b) both times readable | (c) × whole & clear | Picture | Result |
|---|---:|---:|---:|---|---|---|---|
| `Temporary changes` (`Sunday`) | 1440 | 1440 | 0 | Yes (`10:00 AM`, `12:30 PM`, `w=128`) | Yes | [T_1440.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_RUN13/T_1440.png) | passed |
| `Temporary changes` (`Sunday`) | 400 | 400 | 0 | Yes (`10:00 AM`, `12:30 PM`, `w=128`) | Yes (wraps cleanly below) | [T_400.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_RUN13/T_400.png) | passed |
| `Temporary changes` (`Sunday`) | 390 | 390 | 0 | Yes (`10:00 AM`, `12:30 PM`, `w=128`) | Yes (wraps cleanly below) | [T_390.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_RUN13/T_390.png) | passed |
| `Temporary changes` (`Sunday`) | 375 | 375 | 0 | Yes (`10:00 AM`, `12:30 PM`, `w=121`) | Yes (wraps cleanly below) | [T_375.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_RUN13/T_375.png) | passed |
| `Temporary changes` (`Sunday`) | 360 | 360 | 0 | Yes (`10:00 AM`, `12:30 PM`, `w=128`, stacked) | Yes (beside `12:30 PM`) | [T_360.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_RUN13/T_360.png) | passed |
| `Weekly availability` (`Sunday`) | 390 | 390 | 0 | Yes (`10:00 AM`, `12:30 PM`, `w=128`) | Yes | [W_390.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_RUN13/W_390.png) | passed |

## 3. Failed tests

None (0 failures across all Section 3 engine tests, Section 4 web tests, and Section 5 browser checks).

## 4. Anything strange (also small things)

- **Headed Chrome on Windows OS (`min-width ≈ 434px`) vs headless Chromium**: Because Windows clamps headed browser windows below ~434px, Section 5 viewport emulation ran in headless Chromium via Playwright, confirming exact `window.innerWidth` for all 6 rows (`1440`, `400`, `390`, `375`, `360`, and `390`).
- **Narrow hint line wrapping (`<= 400px`)**: In `Temporary changes` and `Weekly availability` at `360–400px`, the subtle academy hint wraps `"PM"` onto a second line (`"5:00 PM–9:00\nPM"`, `"9:00 AM–3:00\nPM"`), cosmetic only.
- **Stand-in stderr output**: `[rpc] student_class_statuses: read 0 of unknown rows` appeared four times in `standin.log` during page loads (non-fatal; `stand-in.ts` exited with code 0 on `/__stop`).
- **End-of-run check**: `stand-in.ts` stopped cleanly (`{"done":"/__stop","engine":"ok","broken":false}`), ports `3300`/`3301` have zero listeners, `$T` deleted cleanly, and `git -C /c/Users/Bathrinath/Downloads/Clevermate status --short scheduler web` printed nothing.

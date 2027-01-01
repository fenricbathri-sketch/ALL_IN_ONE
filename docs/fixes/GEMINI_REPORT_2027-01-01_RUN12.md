# Gemini report 12, 2027-01-01: two corrections of run 11, and the four checks of the month (L3c)
Commit: 782f7e4   Memory free: 4.7 GB   Start and end time: 2027-01-01T14:25:00+05:30 - 2027-01-01T14:46:04+05:30
Logs: `docs/fixes/GEMINI_LOG_RUN12.txt`   Pictures: `docs/fixes/GEMINI_PICTURES_RUN12/`   Kept `$T`: `C:\Users\BATHRI~1\AppData\Local\Temp\clevermate-gemini-0101-run12` (kept because Step 2 at 390px failed)

## 1. Web and Engine Tests (Sections 3 and 4)

| Command | Exit code | Passed | Failed | Skipped | Time | Last line of the log |
|---|---:|---:|---:|---:|---|---|
| `npm run lint` | 0 | — | — | — | 3.69s | `types, exit code: 0` |
| `npx tsx --test scripts/db/noSilentOverwrite.test.ts` | 0 | 7 | 0 | 0 | 8.35s | `two people, exit code: 0` |
| `npx tsx scripts/security-offline.ts` | 0 | 77 | 0 | 0 | 2.87s | `security, exit code: 0` (`Offline security: 77 passed, 0 failed.`) |
| `npx tsx --test server/lib/*.test.ts` | 0 | 510 | 0 | 0 | 12.09s | `unit, exit code: 0` |
| `npm run check:contrast` | 0 | — | — | — | 1.26s | `contrast, exit code: 0` |
| `npx tsx --test --test-concurrency=2 --test-shard=1/3 scripts/db/*.test.ts` | 0 | 194 | 0 | 0 | 73.25s | `part 1, exit code: 0` |
| `npx tsx --test --test-concurrency=2 --test-shard=2/3 scripts/db/*.test.ts` | 0 | 189 | 0 | 0 | 69.96s | `part 2, exit code: 0` |
| `npx tsx --test --test-concurrency=2 --test-shard=3/3 scripts/db/*.test.ts` | 0 | 182 | 0 | 0 | 84.27s | `part 3, exit code: 0` |
| `npm run build` | 0 | — | — | — | 18.82s | `build, exit code: 0` (`Done in 81ms`) |
| `pytest tests/test_weekly_checks.py` (`checks`) | 0 | 82 | 0 | 0 | 7.28s | `checks, exit code: 0` (`82 passed, 3 warnings in 5.56s`) |
| `pytest tests/test_weekly_maker.py` (`maker`) | 0 | 170 | 0 | 0 | 55.92s | `maker, exit code: 0` (`170 passed, 3 warnings in 54.43s`) |
| `pytest tests/test_weekly_search.py tests/test_fixed_values.py tests/test_rank_wiring.py tests/test_scratch_academy.py tests/test_fixplan_step2.py` (`neighbours`) | 0 | 168 | 0 | 0 | 188.41s | `neighbours, exit code: 0` (`168 passed, 3 warnings in 187.00s`) |
| `pytest tests/test_golden_snapshot.py` (`golden`) | 0 | 4 | 0 | 0 | 108.85s | `golden, exit code: 0` (`4 passed, 3 warnings in 107.90s`) |

## 2. Browser checks (Section 5)

| Step | Box / Check | Width (target) | Real `innerWidth` | (a) overflow count | (b) both times readable | (c) × whole & clear | Picture | Result |
|---|---|---:|---:|---:|---|---|---|---|
| 1 | `Students → Edit → Weekly availability` | 1440 | 1440 | 0 | Yes (`10:00 AM`, `12:30 PM`) | Yes | [S1_1440.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_RUN12/S1_1440.png) | passed |
| 1 | `Students → Edit → Weekly availability` | 768 | 768 | 0 | Yes (`10:00 AM`, `12:30 PM`) | Yes | [S1_768.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_RUN12/S1_768.png) | passed |
| 1 | `Students → Edit → Weekly availability` | 556 | 556 | 0 | Yes (`10:00 AM`, `12:30 PM`) | Yes | [S1_556.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_RUN12/S1_556.png) | passed |
| 1 | `Students → Edit → Weekly availability` | 434 | 434 | 0 | Yes (`10:00 AM`, `12:30 PM`) | Yes | [S1_434.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_RUN12/S1_434.png) | passed |
| 1 | `Students → Edit → Weekly availability` | 412 | 412 | 0 | Yes (`10:00 AM`, `12:30 PM`) | Yes | [S1_412.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_RUN12/S1_412.png) | passed |
| 1 | `Students → Edit → Weekly availability` | 390 | 390 | 0 | Yes (`10:00 AM`, `12:30 PM`) | Yes | [S1_390.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_RUN12/S1_390.png) | passed |
| 1 | `Students → Edit → Weekly availability` | 360 | 360 | 0 | Yes (`10:00 AM`, `12:30 PM`) | Yes | [S1_360.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_RUN12/S1_360.png) | passed |
| 1 | `Students → Edit → Weekly availability` | 320 | 320 | 0 | Yes (`10:00 AM`, `12:30 PM`) | Yes (wraps cleanly below) | [S1_320.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_RUN12/S1_320.png) | passed |
| 2 | `Students → Edit → Temporary changes` (+ `From`/`To` `dd-mm-yyyy`) | 1440 | 1440 | 0 | Yes (`10:00 AM`, `12:30 PM`; dates whole) | Yes | [S2_1440.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_RUN12/S2_1440.png), [S2_1440_dates.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_RUN12/S2_1440_dates.png) | passed |
| 2 | `Students → Edit → Temporary changes` (+ `From`/`To` `dd-mm-yyyy`) | 768 | 768 | 0 | Yes (`10:00 AM`, `12:30 PM`; dates whole) | Yes | [S2_768.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_RUN12/S2_768.png), [S2_768_dates.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_RUN12/S2_768_dates.png) | passed |
| 2 | `Students → Edit → Temporary changes` (+ `From`/`To` `dd-mm-yyyy`) | 434 | 434 | 0 | Yes (`10:00 AM`, `12:30 PM`; dates whole) | Yes | [S2_434.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_RUN12/S2_434.png), [S2_434_dates.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_RUN12/S2_434_dates.png) | passed |
| 2 | `Students → Edit → Temporary changes` (+ `From`/`To` `dd-mm-yyyy`) | 412 | 412 | 0 | Yes (`10:00 AM`, `12:30 PM`; dates whole) | Yes | [S2_412.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_RUN12/S2_412.png), [S2_412_dates.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_RUN12/S2_412_dates.png) | passed |
| 2 | `Students → Edit → Temporary changes` (+ `From`/`To` `dd-mm-yyyy`) | 390 | 390 | 0 | **No** (`10:00 AM` clips right side of `M` to `10:00 AN` at `w=111px`, `2 of 2`; `12:30 PM` and `dd-mm-yyyy` dates whole) | Yes | [S2_390.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_RUN12/S2_390.png), [S2_390_retry2.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_RUN12/S2_390_retry2.png), [S2_390_dates.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_RUN12/S2_390_dates.png) | **failed (2 of 2)** |
| 2 | `Students → Edit → Temporary changes` (+ `From`/`To` `dd-mm-yyyy`) | 360 | 360 | 0 | Yes (`10:00 AM`, `12:30 PM`; dates whole) | Yes (wraps cleanly below) | [S2_360.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_RUN12/S2_360.png), [S2_360_dates.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_RUN12/S2_360_dates.png) | passed |
| 2 | `Students → Edit → Temporary changes` (+ `From`/`To` `dd-mm-yyyy`) | 320 | 320 | 0 | Yes (`10:00 AM`, `12:30 PM`; dates whole) | Yes (stacked cleanly) | [S2_320.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_RUN12/S2_320.png), [S2_320_dates.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_RUN12/S2_320_dates.png) | passed |
| 3 | `Students → Change preference time` | 1440 | 1440 | 0 | Yes (`10:00 AM`, `12:30 PM`, `w=128`) | Yes | — | passed |
| 3 | `Students → Change preference time` | 434 | 434 | 0 | Yes (`10:00 AM`, `12:30 PM`, `w=128`) | Yes | — | passed |
| 3 | `Students → Change preference time` | 390 | 390 | 0 | Yes (`10:00 AM`, `12:30 PM`) | Yes | [S3_390.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_RUN12/S3_390.png) | passed |
| 3 | `Students → Change preference time` | 360 | 360 | 0 | Yes (`10:00 AM`, `12:30 PM`) | Yes | [S3_360.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_RUN12/S3_360.png) | passed |
| 4 | `Coaches → Scheduling rules → Edit → General availability` | 1440 | 1440 | 0 | Yes (`10:00 AM`, `12:30 PM`, `w=128`) | Yes | — | passed |
| 4 | `Coaches → Scheduling rules → Edit → Preferred timing` | 1440 | 1440 | 0 | Yes (`10:00 AM`, `12:30 PM`, `w=128`) | Yes | — | passed |
| 4 | `Coaches → Scheduling rules → Edit → Morning availability` | 1440 | 1440 | 0 | Yes (`10:00 AM`, `12:30 PM`, `w=128`) | Yes | — | passed |
| 4 | `Coaches → Scheduling rules → Edit → General availability` | 434 | 434 | 0 | Yes (`10:00 AM`, `12:30 PM`, `w=128`) | Yes | — | passed |
| 4 | `Coaches → Scheduling rules → Edit → Preferred timing` | 434 | 434 | 0 | Yes (`10:00 AM`, `12:30 PM`, `w=128`) | Yes | — | passed |
| 4 | `Coaches → Scheduling rules → Edit → Morning availability` | 434 | 434 | 0 | Yes (`10:00 AM`, `12:30 PM`, `w=128`) | Yes | — | passed |
| 4 | `Coaches → Scheduling rules → Edit → General availability` | 390 | 390 | 0 | Yes (`10:00 AM`, `12:30 PM`) | Yes | [S4_general_390.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_RUN12/S4_general_390.png) | passed |
| 4 | `Coaches → Scheduling rules → Edit → Preferred timing` | 390 | 390 | 0 | Yes (`10:00 AM`, `12:30 PM`) | Yes | [S4_preferred_390.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_RUN12/S4_preferred_390.png) | passed |
| 4 | `Coaches → Scheduling rules → Edit → Morning availability` | 390 | 390 | 0 | Yes (`10:00 AM`, `12:30 PM`) | Yes | [S4_morning_390.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_RUN12/S4_morning_390.png) | passed |
| 4 | `Coaches → Scheduling rules → Edit → General availability` | 360 | 360 | 0 | Yes (`10:00 AM`, `12:30 PM`, `w=118`) | Yes | — | passed |
| 4 | `Coaches → Scheduling rules → Edit → Preferred timing` | 360 | 360 | 0 | Yes (`10:00 AM`, `12:30 PM`, `w=118`) | Yes | — | passed |
| 4 | `Coaches → Scheduling rules → Edit → Morning availability` | 360 | 360 | 0 | Yes (`10:00 AM`, `12:30 PM`, `w=118`) | Yes | — | passed |
| 5 | `Schedule → Action Center → Compensation → New request → When can the student come?` | 1440 | 1440 | 0 | Yes (`10:00 AM`, `12:30 PM`, `w=128`) | Yes | — | passed |
| 5 | `Schedule → Action Center → Compensation → New request → When can the student come?` | 434 | 434 | 0 | Yes (`10:00 AM`, `12:30 PM`, `w=128`) | Yes | — | passed |
| 5 | `Schedule → Action Center → Compensation → New request → When can the student come?` | 390 | 390 | 0 | Yes (`10:00 AM`, `12:30 PM`) | Yes | [S5_390.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_RUN12/S5_390.png) | passed |
| 5 | `Schedule → Action Center → Compensation → New request → When can the student come?` | 360 | 360 | 0 | Yes (`10:00 AM`, `12:30 PM`) | Yes | [S5_360.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_RUN12/S5_360.png) | passed |
| 6 | `Students → Edit → Save & reopen Monday window check` (at `390px`) | 390 | 390 | 0 | Monday `Window` added `8:00 PM – 9:00 PM`, removed 1st window `6:00 PM – 8:00 PM`, saved cleanly, reopened showing only `8:00 PM – 9:00 PM` | Yes | [S6_390.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_RUN12/S6_390.png), [S6_reopen_390.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_RUN12/S6_reopen_390.png) | passed |

## 3. Failed tests

- **Browser Step 2 (`Students → Edit → Temporary changes`), width `390` (`innerWidth=390`), check `(b)` — failed (`2 of 2`)**:
  - In the `Sunday` row inside `Temporary changes`, the `from` `<select>` (`aria-label="Sunday window 1 from"`) shrinks to `111px` wide (due to nested card border/padding inside `Temporary changes`, while the row still keeps `[From] to [To] [×]` on one line). As a result, `"10:00 AM"` is visually clipped on the right behind the select chevron padding and reads `"10:00 AN"` ([S2_390.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_RUN12/S2_390.png), verified again in [S2_390_retry2.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_RUN12/S2_390_retry2.png)).
  - At `360px` (`S2_360.png`), `×` wraps to the next line so the selects widen to `114px` and `"10:00 AM"` is readable; at `320px` (`S2_320.png`) the selects stack (`128px`). In the outer boxes without the nested `Temporary changes` card padding (Steps 1, 3, 4, 5 at `390px`), selects stay `128px` and do not clip.

## 4. Anything strange (also small things)

- **Headed Chrome on Windows OS (`min-width ≈ 434px`) vs headless Chromium**: As seen in prior Windows runs, OS-headed Chrome clamps window widths below ~`434px`, so all Section 5 browser viewport tests were run in headless Chromium via Playwright (`window.innerWidth` verified equal to every target width `1440, 768, 556, 434, 412, 390, 360, 320` ±0px).
- **`Temporary changes` delete (`×`) wrap at `434px`**: In [S2_434_dates.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_RUN12/S2_434_dates.png), `"Why"` wraps below `From`/`To` while its `×` icon ends up alone on a line below `"From"` instead of beside `"To"`/`"Why"` (cosmetic/minor, no overlap).
- **Day header range wrapping at narrow widths (`<= 556px`)**: Subtle academy hint text wraps `"PM"` onto a new line (`"5:00 PM–9:00\nPM"`, `"9:00 AM–3:00\nPM"`).
- **Stand-in stderr log**: `[rpc] student_class_statuses: read 0 of unknown rows` appeared twice in `standin.log` during page loads (non-fatal).
- **End-of-run check**: `stand-in.ts` stopped cleanly (`__stop`), ports `3300`/`3301` have zero listeners, `git status --short scheduler web` is clean (empty). Kept `$T` (`C:\Users\BATHRI~1\AppData\Local\Temp\clevermate-gemini-0101-run12`) because Step 2 (`390px`) failed.

# Gemini report 10, 2026-12-31: the corrections of run 9 (F01 to F07)
Commit: 21314ae   Memory free: 4.4 GB   Start and end time: 2026-12-31T20:03:41+05:30 - 2026-12-31T20:42:00+05:30

## 1. Automatic tests (Section 3)

| Command | Passed | Failed | Skipped | Time / Exit | Status |
|---|---:|---:|---:|---|---|
| `npm run lint` | — | — | — | 3.1s / exit 0 | passed |
| `npx tsx --test server/lib/run9Fixes.test.ts` | 8 | 0 | 0 | 2.2s / exit 0 | passed |
| `npx tsx --test scripts/db/noSilentOverwrite.test.ts` (run 1) | 0 | 7 | 0 | 5.8s / exit 1 | failed |
| `npx tsx --test scripts/db/noSilentOverwrite.test.ts` (retry) | 0 | 7 | 0 | 3.8s / exit 1 | failed |
| `npx tsx scripts/security-offline.ts` | 77 | 0 | 0 | 2.4s / exit 0 | passed |
| `npx tsx --test server/lib/*.test.ts` | 510 | 0 | 0 | 11.7s / exit 0 | passed |
| `npm run check:contrast` | — | — | — | 0.8s / exit 0 | passed |
| `npm run build` | — | — | — | 18.4s / exit 0 | passed |
| `scripts/db/*.test.ts` (`--test-shard=1/3`) | 194 | 0 | 0 | 77.8s / exit 0 | passed |
| `scripts/db/*.test.ts` (`--test-shard=2/3`) | 182 | 7 | 0 | 74.4s / exit 1 | failed (`noSilentOverwrite.test.ts` 7/7) |
| `scripts/db/*.test.ts` (`--test-shard=3/3`) | 182 | 0 | 0 | 69.2s / exit 0 | passed |

## 2. Browser checks (Section 5)

| Nr | Result | What was seen | Picture |
|---|---|---|---|
| 1 (F01) | passed | A saved `chess.com ID` (`zz_chess_1`), B saved `lichess ID` (`zz_lichess_1`) from already-open stale modal; both values present on row | — |
| 2 (F01) | passed | A saved `zz_chess_A2`; B changed `chess.com ID` (`zz_chess_B2`) + `lichess ID` (`zz_lichess_B2`) and clicked Save; nothing saved, yellow box showed `chess.com ID: theirs zz_chess_A2; yours zz_chess_B2` with `Use theirs` / `Keep mine` | [S02.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_RUN10/S02.png) |
| 3 (F01) | passed | B clicked `Use theirs`, then `Save changes`; row updated to `zz_chess_A2` + `zz_lichess_B2` | — |
| 4 (F01) | passed | Availability conflict box showed `theirs Mon–Sat 5:00 PM–9:00 PM · Sun 9:00 AM–3:00 PM; yours Sun 9:00 AM–3:00 PM`; clicking `Keep mine` + `Save changes` saved B's Sunday-only availability with no second yellow box | — |
| 5 (F01) | passed | B saw `zz_test_two was saved, but the preferred times were not: Someone else saved other preferred times while this form was open.` + `Show theirs (drops yours)`; clicking `Show theirs` showed A's choice and choosing a new time saved cleanly | [S05.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_RUN10/S05.png) |
| 6 (F01) | passed | Saving unmodified Edit modal closed without write and showed `Nothing was changed for zz_test_two.` | — |
| 7 | passed | Saving `Classes start from` = `2026-12-01` (before `2026-12-31` Joining date) showed `Not before the joining date.`; changing to `2026-12-31` cleared the message immediately and saved cleanly | — |
| 8 (F02) | passed | `Coaches` → `ZZ COACH` calendar icon (`View / assign classes`) → `Schedule Class` → pressing `Escape` immediately closed dialog with no confirm prompt | — |
| 9 (F02) | passed | Typing homework + `Escape` opened `Close without saving?`; second `Escape` returned to form with homework preserved (`hw_chk` / `zz_test_hw_step9`); clicking outside asked `Close without saving?` again | [S09.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_RUN10/S09.png) |
| 10 (F02) | passed | Opening student dropdown by typing `z` and pressing `Escape` closed only the student dropdown while keeping `Add New Batch` dialog open | — |
| 11 (F02) | passed | `19:00`–`18:00` refused (`The end time must be after the start time.`); `19:00`–`20:00` saved; editing to `18:30` refused (`The end time must be after the start time.`) | [S11.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_RUN10/S11.png) |
| 12 (F02) | passed | Over-midnight class `23:30`–`00:30` (`zz_test_midnight_topic`) saved cleanly (`2026-12-31 11:30 PM – 12:30 AM`) | — |
| 13 (F03) | passed | Student profile `Change preference time` emitted toast `availability: Sun 9:00 AM–3:00 PM → Mon–Sat 5:00 PM–9:00 PM · Sun 9:00 AM–3:00 PM` and `/audit` showed the same readable text (no `[object Object]`) | [S13.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_RUN10/S13.png) |
| 14 (F03) | passed | `Add student` empty submit showed `Set at least one day with a time window.`; clicking `Evening 5:00 PM–9:00 PM` immediately cleared the alert | — |
| 15 (F04) | passed | On `/batches` while scheduler is waking, `New batch` is disabled and shows `New batch opens as soon as the scheduler is awake.` beside it | [S15.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_RUN10/S15.png) |
| 16 (F05) | passed | B on `/today` (`Class quota`), A added `zz_test_sync16_c`; while moving mouse in B, count updated `53 → 54 students` in `11.47s` (within 12s) | — |
| 17 (F05) | passed | B on `Settings → Academy configuration → Monthly classes` (`12`), `__settings?monthly_quota=10` triggered; B updated to `10` in `7.02s` (within 12s) | — |
| 18 (F05) | passed | B typed `14` (unsaved), `__settings?monthly_quota=9` triggered; `14` stayed and yellow box appeared in `9.78s`; clicking `Load the newest version (drops your changes)` loaded `9` | [S18.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_RUN10/S18.png) |
| 19 (F05) | passed | Mocked first `**/api/attendance/quota*` after adding `zz_test_sync19_b` with HTTP 429 (`quota429Count: 1`); B on `/today` recovered and updated `55 → 56 students` in `16.48s` (within 20s) | — |
| 20 (F05) | passed | 3× `Coaches` status toggles synced to B in `3.52s`, `5.17s`, `4.80s` (all ≤12s); 3× `Absolute Schedule` updates (`class_minutes` & `slot_step_minutes` `90 → 60 → 90`) synced in `1.54s`, `2.02s`, `2.55s` | — |
| 21 (F06) | passed | `Add student` and `Edit student` at `1440`, `768`, and `390` wide had zero clipping (`scrollWidth === clientWidth`) on `Student ID`, `Time zone`, `Level`, and `Batch type` | — |
| 22 (F06) | passed | `zz_coach` on `/my-classes` → `Log a class`: `"Syllabus Covered *"` appears once | — |
| 23 (F07) | failed (partial, 390px) | `1440` & `768` (light & dark): no tab cut off on `/settings/engine`, `/settings/academy-config`, `/schedule/attention` (`tlSw === tlCw`); `390` single swipe row and `/settings/engine` (`Engine rules`) + `/settings/academy-config` scrolled active tab cleanly into sight, **but on fresh `390px` load of `/schedule/attention` (`2 of 2` times) `Action Center` right edge clipped `18px` past container (`actRight 419 > tlRight 401`, cutting off final `r`)** | [S23_1440.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_RUN10/S23_1440.png), [S23_390.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_RUN10/S23_390.png), [S23_attention_390_fail.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_RUN10/S23_attention_390_fail.png) |
| 24 | passed | `Edit student` open while B updated `CMG1001`: at `1440` toast moved bottom-left (`l:16..396`) away from `Save changes` (`l:1463..1580`), at `390` toast moved top (`t:80..156`) away from `Save changes` (`t:890..926`); zero overlap | [S24.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_RUN10/S24.png), [S24_390.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_RUN10/S24_390.png) |
| 25 | passed | `Approvals → Record attendance directly`: selected `Zz_test_two` (`Record attendance (1)`), changed date to `2026-12-28`, clicked `Today` — `Zz_test_two` stayed on the list (`Record attendance (1)`) | — |
| 26 | passed | Student `Attendance & quota`: saved `11`, cleared input to empty and clicked `Save quota` — refused (`Quota must be a whole number 0–200.`), not saved as `0` | — |
| 27 | passed | Schedule month header arrows have accessible names `aria-label="One month earlier"` and `aria-label="One month later"` | — |
| 28 | passed | Student profile → `Breaks & level` (`Change level`): both `Now Level 1*` and `Reason*` have `*` | — |
| 29 | passed | `Edit student`: `Escape` immediately closed unmodified form; typing + `Escape` showed `Close without saving?`; second `Escape` returned to form with edited value preserved; `Cancel` closed without prompt | — |
| 30 | passed | Mocked `GET **/time-preferences*` with `503`: `Edit student` displayed `The preferred times could not be loaded, so they can’t be changed now.` + `Try again`; unmocking and clicking `Try again` loaded `1st choice start` and fields cleanly | — |
| 31 (F01) | passed | On `/contacts`, B opened `CMG1003`; A renamed `CMG1003 → zz_test_two_renamed31` in `/students`; B filled only `zz_test_two31@example.com` and saved — both new name (`zz_test_two_renamed31`) and email (`zz_test_two31@example.com`) persisted | — |
| 32 | passed | On `/contacts → Coaches`, edited `zz_coach` changing only Personal phone number (`9876543210`), saved, reopened — `9876543210` saved and all other fields remained intact | — |

## 3. Failures (exact steps, expected, seen, how often)

### Automated test failure: `scripts/db/noSilentOverwrite.test.ts` (seen `2 of 2` runs; also accounted for all `7` failures in `db` shard `2/3`)
- Steps: In `web/`, ran `npx tsx --test scripts/db/noSilentOverwrite.test.ts` (`$T/new2.log`, `exit 1`) and re-ran it once alone (`$T/new2_retry.log`, `exit 1`).
- Expected: `7` passed, `0` failed, exit code `0`.
- Seen (`2 of 2` runs): `tests 7`, `pass 0`, `fail 7` — every test failed inside setup with Postgres error `22023` (`public.students_before_write()`) on `params: [..., '{"full_name":"Made Up One","level":3,"batch_type":"G","availability":{"0":[["17:00","21:00"]],"2":[["17:00","21:00"]]},"joining_date":"2030-03-01"}', '{}']`:
  - `✖ two people, two fields: both stay` — `error: Joining date can't be more than a month in the future.`
  - `✖ two people, the same field: the second is stopped and sees the value of now; nothing of that save is kept` — `error: Joining date can't be more than a month in the future.`
  - `✖ no false alarm: the same new value, another spelling, the order of the days, a credit of 2.50` — `error: Joining date can't be more than a month in the future.`
  - `✖ a field nobody asked to compare is saved as before; a coach is refused` — `error: Joining date can't be more than a month in the future.`
  - `✖ classes do not start before the joining date; an older student with such dates can still be edited` — `error: Joining date can't be more than a month in the future.`
  - `✖ preferred times: nobody saves over times they have not seen` — `error: Joining date can't be more than a month in the future.`
  - `✖ a class log ends after it starts; over midnight up to three hours; an older row can still be finished` — `error: Joining date can't be more than a month in the future.`

### Browser failure: Step 23 (`/schedule/attention` at `390px` fresh load, seen `2 of 2` times)
- Steps: Set mobile viewport `390×844` and navigate directly to `http://localhost:3300/schedule/attention`. Inspect the `[role="tablist"]` scroll position and `Action Center` active tab bounding box.
- Expected: `390px` shows one swipeable row and the chosen active tab (`Action Center`) is completely in sight right after loading.
- Seen (`2 of 2` times): `One row` passed (`distinctRows: 1`), and `/settings/engine` (`Engine rules`) + `/settings/academy-config` (`Academy configuration`) both scrolled cleanly into sight, **but on `/schedule/attention` `scrollLeft=359` stopped slightly short of showing the whole `Action Center` label (`tlRight=401`, `actLeft=306`, `actRight=419`), clipping the rightmost ~`18px` (`"Action Cente"` visible)**.
- Picture: [S23_attention_390_fail.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_RUN10/S23_attention_390_fail.png)

## 4. Anything strange (also small things)

- Notice inside `Edit student` at `390px` width ([S24_390.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_RUN10/S24_390.png)), the scrollable form body shows a horizontal scrollbar above `Cancel` / `Save changes`.
- On `/schedule/attention?section=weekly` (Step 20), changing `__settings?class_minutes=90&slot_step_minutes=90` updates the fixed-week row count cleanly (`9 → 6 → 9 → 6` in `1.54s`, `2.02s`, `2.55s`), as a stand-in note alongside `class_minutes`.
- Note on `$T`: Kept `%TEMP%\clevermate-gemini-1231-run10` per Section 6 ("keep it when something failed").

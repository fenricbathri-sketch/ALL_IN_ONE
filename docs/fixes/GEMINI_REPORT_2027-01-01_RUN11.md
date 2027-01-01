# Gemini report 11, 2027-01-01: the last corrections of run 10, and the Sundays of the fixed week (L3b)
Commit: e982c3d   Memory free: 4.9 GB   Start and end time: 2027-01-01T12:22:12+05:30 - 2027-01-01T13:02:00+05:30

## 1. Web and Engine Tests (Sections 3 and 4)

| Command | Passed | Failed | Skipped | Time / Exit | Last line of log |
|---|---:|---:|---:|---|---|
| `npm run lint` | — | — | — | 4.2s / exit 0 | `> tsc --noEmit` |
| `npx tsx --test scripts/db/noSilentOverwrite.test.ts` | 6 | 1 | 0 | 9.7s / exit 1 | `diff: 'simple'` (`AssertionError: the days in another order`) |
| `npx tsx --test --test-concurrency=2 --test-shard=2/3 scripts/db/*.test.ts` | 188 | 1 | 0 | 223.9s / exit 1 | `diff: 'simple'` (`AssertionError: the days in another order`) |
| `npm run build` | — | — | — | 71.2s / exit 0 | `Done in 1226ms` |
| `pytest tests/test_weekly_maker.py` (`maker`) | 170 | 0 | 0 | 117.74s / exit 0 | `170 passed, 3 warnings in 117.74s (0:01:57)` |
| `pytest` (`changes`: 7 files) | 190 | 0 | 0 | 260.65s / exit 0 | `190 passed, 4 warnings in 260.65s (0:04:20)` |
| `pytest` (`neighbours`: 5 files) | 167 | 0 | 1 (`not proven`: `tests\test_weekly_search.py:276`) | 479.58s / exit 0 | `167 passed, 1 skipped, 3 warnings in 479.58s (0:07:59)` |
| `pytest tests/test_golden_snapshot.py` (`golden`) | 4 | 0 | 0 | 575.43s / exit 0 | `4 passed, 3 warnings in 575.43s (0:09:35)` |

## 2. Browser checks (Section 5)

| Nr | Result | What was seen | Picture |
|---|---|---|---|
| 1 | passed | At exact `390×844` across `3` fresh loads each (`9` total): `/schedule/attention` (`Action Center`: `actLeft=261, actRight=374, tlRight=374, scrollLeft=404`), `/settings/engine` (`Engine rules`: `actLeft=273, actRight=374, tlRight=374, scrollLeft=803`), and `/settings/academy-config` (`Academy configuration`: `actLeft=104, actRight=276, tlRight=374, scrollLeft=0`) — active tab completely in sight (`inSight: true`) on all `9` loads | [B01_schedule_attention_390.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_RUN11/B01_schedule_attention_390.png), [B01_settings_engine_390.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_RUN11/B01_settings_engine_390.png), [B01_settings_academy-config_390.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_RUN11/B01_settings_academy-config_390.png) |
| 2 | passed | `/schedule/attention` at `390×844`: scrolled tab strip to `scrollLeft: 0` (`firstTabLeft: 16 === tlLeft: 16`) and waited `15.5s` — stayed at `scrollLeft: 0` (`firstTabLeft: 16`, not pulled back) | [B02_attention_swiped_left.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_RUN11/B02_attention_swiped_left.png) |
| 3 | passed | `/schedule/attention` (`1440`: `tlSw=1120 === tlCw=1120`; `768`: `tlSw=464 === tlCw=464`) and `/settings/engine` (`1440`: `tlSw=1120 === tlCw=1120`; `768`: `tlSw=464 === tlCw=464`) — `0` clipped tabs | [B03_schedule_attention_1440.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_RUN11/B03_schedule_attention_1440.png), [B03_settings_engine_768.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_RUN11/B03_settings_engine_768.png) |
| 4 | passed at `390×844`; reproduces at `434px` (`412–434px`) | Added `zz_test_two` (`Level 1`, `Group`, `Evening`) and opened `Edit` via row `button[aria-label="Edit"]`. At true `390×844` (`iw=390`), `Weekly availability` wrapped cleanly (`scrollerSw=389 === scrollerCw=389`, `formSw=349 === formCw=349`, **no** horizontal scrollbar). In Windows headed Chrome (`setViewportSize(390)` enforces `iw=434`), `Weekly availability*` (`div.divide-y > div.flex.flex-wrap`) keeps `w-24` (`96px`) beside `div.flex-1.min-w-[14rem].space-y-1.5` (`224px` min stays on same row -> allotted `246px` while `from <select> to <select> [X]` content needs `288px`), making `Monday`–`Saturday` `scrollWidth=404 > formCw=376` (`+29px` overflow) and triggering the horizontal scrollbar above `Cancel` / `Save changes` | [B04_edit_390.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_RUN11/B04_edit_390.png), [B04_edit_headed.png](file:///c:/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_PICTURES_RUN11/B04_edit_headed.png) |

## 3. Failures (FAILED lines and E lines)

### Web DB test failure: `scripts/db/noSilentOverwrite.test.ts` (seen `2 of 2` times: standalone & in `db2`)
- Test: `✖ no false alarm: the same new value, another spelling, the order of the days, a credit of 2.50` (`scripts\db\noSilentOverwrite.test.ts:44:1`)
- Error: `AssertionError [ERR_ASSERTION]: the days in another order` (`false !== true`, `actual: false`, `expected: true`). All other `6` tests in `noSilentOverwrite.test.ts` and all `188` other tests in `db` shard `2/3` passed.

## 4. Anything strange (also small things)

- `neighbours` (`tests/test_weekly_search.py:276`): `1` skipped (`the clock stopped the solver: this computer is too busy to compare`) — marked `not proven` per instructions.
- `Step 4` explanation (`434px` vs `390px`): Because Windows headed Chrome clamps window width at `434px` (or on `412–434px` phones), `div.flex-1.min-w-[14rem]` (`224px`) fits on the same flex row next to `w-24` (`96px`) + `gap-2` (`8px`) = `328px <= 350px` (`monRow` inner width at `434`), preventing wrap while the unwrapped `<select> to <select> [Remove]` row needs `288px` > `246px`. At true `390px`, `328px > 323px`, so it wraps cleanly and hides the scrollbar.
- `$T` (`%TEMP%\clevermate-gemini-0101-run11`) was preserved per Section 6 because `noSilentOverwrite.test.ts` failed `1` test (`the days in another order`).

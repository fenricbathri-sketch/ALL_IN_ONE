# Gemini report 4, 2026-12-30: a lost request (L2g, short)

Commit: `ec418bb` (branch `absolute-week`)   Memory free at the start: 7.9 GB   Browser: Python Playwright Chromium `159.0.8154.6` (two side-by-side headed windows)

## In short
Passed: `npm run lint` (exit 0), `weeklyPlanPage.test.ts` (`17/17`), `weeklyPlanShared.test.ts` (`4/4`), and Points `1`, `2`, `3`, `4`, `6`, `7`, `7b`, and `8` in two side-by-side Chromium windows (`5, 10, 20, 40, 60 s` retry backoff + stop, no engine-fail retry, click while waiting, no circle).
Failed: none (`0` unit failures; `0` browser failures on completed points).
Not proven: Point `5` (`follows again` on focus return) — Playwright left `document.hasFocus() === true` in both popup windows simultaneously, so OS `blur`/`focus` events never fired on `B`.

| Step | Passed | Failed | Skipped | Remark |
|---|---|---|---|---|
| Types | pass | 0 | 0 | `npm run lint` (`tsc --noEmit`) exit code 0 |
| weeklyPlanPage | 17 | 0 | 0 | `weeklyPlanPage.test.ts`: `17 passed, 0 failed` |
| weeklyPlanShared | 4 | 0 | 0 | `weeklyPlanShared.test.ts`: `4 passed, 0 failed` |

| Point | Right? | What I saw (seconds between the lines) |
|---|---|---|
| 1 load refused once | Yes | `PUT` at `0.1 s` -> `GET REFUSED` (`2.4 s`), `WEEK + red line, repeats` -> `5.2 s` later `SEARCHING` / `POST 200` (`7.6 s`) -> `WEEK` (`14.2 s`) |
| 2 search refused once | Yes | `PUT` at `0.1 s` -> `POST REFUSED` (`7.2 s`), `OLD + red line, repeats` -> `5.3 s` later `SEARCHING` / `POST 200` (`12.5 s`) -> `WEEK` (`18.9 s`) |
| 3 connection cut twice | Yes | `PUT` at `0.1 s` -> `POST CUT` (`1.9 s`), `OLD + red line, repeats` -> `+5.1 s` `POST CUT` (`7.0 s`) -> `+10.2 s` `SEARCHING` / `POST 200` (`17.2 s`) -> `WEEK` (`23.7 s`) |
| 4 refused every time | Yes | `POST REFUSED` 6 times: `6.3 s`, `+5.1 s` (`11.4`), `+10.1 s` (`21.5`), `+20.2 s` (`41.7`), `+40.2 s` (`81.9`), `+60.1 s` (`142.0`), then stopped; ended `OLD + red line` (no `"repeats"`); old week stayed |
| 5 follows again | not proven | Retried after Point 4 (`zzRefuse('POST', 0)`): Playwright left `document.hasFocus() === true` in both windows (`WIN_FOCUS`/`WIN_BLUR` never fired), so no `POST` fired within 30 s |
| 6 the engine fails | Yes | `PUT` `0.2 s` -> `OLD` (`5.5 s`) -> `SEARCHING` / `POST 200` (`8.3 s`) -> `FAILED` (`15.4 s`); only 1 `POST`, old week stayed, `"could not finish"` & `"Search again"` shown |
| 7 Search again | Yes | Clicked `"Search again"` in B -> `SEARCHING` (`0.0 s`) -> `POST 200` (`0.2 s`) -> `WEEK` (`7.0 s`) |
| 7b click while it waits | Yes | `PUT` `0.2 s` -> `POST REFUSED` (`8.6 s`, `OLD + red line, repeats`) -> clicked `"Search again"` once -> `POST REFUSED` (`9.3 s`) -> `+10.1 s` `SEARCHING` / `POST 200` (`19.4 s`) -> `WEEK` (`26.6 s`) |
| 8 no circle, two windows | Yes | `PUT` `0.1 s` -> `SEARCHING` (`1.5 s`) -> `POST 200` (`1.6 s`) -> `WEEK` (`8.4 s`); 1 `POST` total over 2 min, both windows ended `WEEK` |

## The lists of zzShow()

### Point 1 (`load refused once`)
```text
0.0 s  A  POST academy-config/preview 200
0.1 s  A  PUT academy-config 200
2.4 s  B  GET REFUSED
2.4 s  B  WEEK + red line, repeats
7.6 s  B  SEARCHING
7.7 s  B  POST weekly-plan/search 200
14.2 s  B  WEEK
```

### Point 2 (`search refused once`)
```text
0.0 s  A  POST academy-config/preview 200
0.1 s  A  PUT academy-config 200
7.2 s  B  POST REFUSED
7.3 s  B  OLD + red line, repeats
12.5 s  B  SEARCHING
12.5 s  B  POST weekly-plan/search 200
18.9 s  B  WEEK
```

### Point 3 (`connection cut twice`)
```text
0.0 s  A  POST academy-config/preview 200
0.1 s  A  PUT academy-config 200
1.9 s  B  POST CUT
1.9 s  B  OLD + red line, repeats
7.0 s  B  POST CUT
17.2 s  B  SEARCHING
17.2 s  B  POST weekly-plan/search 200
23.7 s  B  WEEK
```

### Point 4 (`refused every time`) & Point 5 (`follows again` — retry)
```text
0.0 s  A  POST academy-config/preview 200
0.1 s  A  PUT academy-config 200
9.9 s  B  POST REFUSED
10.0 s  B  OLD + red line, repeats
15.1 s  B  POST REFUSED
25.2 s  B  POST REFUSED
45.4 s  B  POST REFUSED
85.5 s  B  POST REFUSED
145.7 s  B  POST REFUSED
145.7 s  B  OLD
145.8 s  B  OLD + red line
274.3 s  A  POST engine-events/auto 200
274.4 s  A  POST engine-events/auto 200
```
### Point 6 (`the engine fails`)
```text
0.0 s  A  POST academy-config/preview 200
0.2 s  A  PUT academy-config 200
5.5 s  B  OLD
8.3 s  B  SEARCHING
8.5 s  B  POST weekly-plan/search 200
15.4 s  B  FAILED
```

### Point 7 (`Search again`)
```text
0.0 s  B  SEARCHING
0.2 s  B  POST weekly-plan/search 200
7.0 s  B  WEEK
```

### Point 7b (`click while it waits`)
```text
0.0 s  A  POST academy-config/preview 200
0.2 s  A  PUT academy-config 200
8.6 s  B  POST REFUSED
8.7 s  B  OLD + red line, repeats
9.3 s  B  POST REFUSED
9.3 s  B  SEARCHING
9.4 s  B  OLD + red line, repeats
19.4 s  B  SEARCHING
19.6 s  B  POST weekly-plan/search 200
26.6 s  B  WEEK
```

### Point 8 (`no circle, two windows`)
```text
0.0 s  A  POST academy-config/preview 200
0.1 s  A  PUT academy-config 200
0.8 s  A  POST engine-events/auto 200
0.9 s  A  POST engine-events/auto 200
1.5 s  A  SEARCHING
1.6 s  A  POST weekly-plan/search 200
8.4 s  A  WEEK
```

## Failures and anything strange
- **Point 5 (`follows again`)**: Marked `not proven`. In both attempts, `pA.bring_to_front()` / `.click()` and `pB.bring_to_front()` / `.click()` in Playwright left `document.hasFocus() === true` on both windows simultaneously (`WIN_BLUR`/`WIN_FOCUS` never fired in `B`), so `useWeeklyPlan`'s `window` `'focus'` listener could not be triggered through Playwright popup clicks (needs manual OS mouse click between windows to prove).
- **Point 8 setup retry**: On the continuous `6 -> 7 -> 7b -> 8` script, `#ac-quota` was not visible after `7b` without re-opening Settings, so Point 8 was run cleanly on a fresh browser session (`12 -> 10`).
- **Stand-in log**: Two `api.429` entries occurred on `/api/schedule/engine/action-center` and `/api/schedule/engine/schedule/latest/active` at `10:49:24Z` during Point 8 navigation (zero `429` on `/api/weekly-plan`), plus `[rpc] student_class_statuses: read 0 of unknown rows`. Older reports were left untouched.

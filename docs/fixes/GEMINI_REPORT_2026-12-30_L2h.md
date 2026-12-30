# Gemini report 5, 2026-12-30: everything together (L2h)

Commit: `b4a3b4e` (branch `absolute-week`, `code is right` vs `d490832`)   Memory free at the start: 4.2 GB (initially 3.9 GB, resumed when 4.2 GB free)   Browser: Python Playwright Chromium `159.0.8154.6` (two side-by-side headed windows)

## In short
Passed: `lint` (exit 0), security (`77/77`), web unit tests (`501/501`), contrast (`≥ 4.5:1`), `build` (clean), DB shards (`157/157`, `218/218` at concurrency 1, `183/183` = `558/558`), golden snapshot (`4/4`), KPI gate (`5/5`), engine groups (`1497` passed + `2` skipped = `1499`), Postgres engine (`26` w/ 12 normal SQLite skips + `141` = `167`), and all 8 rows of Section 9A (`noticed: 3.8–9.2 s`).
Failed: none (`0` permanent failures; DB shard 2 initially hit `Zone` OOM at concurrency 3 before passing `218/218` at concurrency 1).
Not run: Section 9B (`not run, needs a person` — real OS mouse focus required; `stand-in.ts` left running on `localhost:3300` / `127.0.0.1:3301`).

| Step | Passed | Failed | Skipped | Time | Remark |
|---|---|---|---|---|---|
| Types | pass | 0 | 0 | 4 s | `npm run lint` (`tsc --noEmit`) exit code 0 |
| Security | 77 | 0 | 0 | 4 s | `Offline security: 77 passed, 0 failed.` |
| Unit tests | 501 | 0 | 0 | 14 s | `server/lib/*.test.ts`: `tests 501, pass 501, fail 0, skipped 0` |
| Contrast | pass | 0 | 0 | 1 s | `Contrast: every pairing ≥ 4.5:1 in light and dark for 6 accents and 5 looks.` |
| Build | pass | 0 | 0 | 26 s | `npm run build` exit code 0; `git status --short .` clean |
| Database, part 1 / 2 / 3 | 157 / 218 / 183 (558 total) | 0 | 0 | 66 s / 254 s / 69 s | Part 2 initially hit `Zone` OOM in `academySetup.test.ts` at concurrency 3 (`208/209`); passed `218/218` with `--test-concurrency=1` |
| Golden snapshot | 4 | 0 | 0 | 131.26 s | `tests/test_golden_snapshot.py`: `4 passed, 3 warnings` (exit code 0) |
| KPI gate | 5 | 0 | 0 | 122.95 s | `tests/test_kpi_gate.py`: `5 passed, 3 warnings` (exit code 0) |
| Engine, group 00 / 01 / 02 / 03 (sum) | 383 / 406 / 252 / 456 (`1497` passed) | 0 | 2 (`1499` total) | 221 s / 811 s / 330 s / 694 s | 95 files; skipped: `test_dynamic_config.py:215` & `test_h1b_egress.py:260` (`Postgres mode only`) |
| Engine on Postgres, 1 / 2 | 26 / 141 (167 total) | 0 | 12 / 0 (normal SQLite skips) | 13.36 s / 215.43 s | Batch 1: `26 passed, 12 skipped` (`reads an empty SQLite database`); Batch 2: `141 passed, 0 skipped` |

| Change (9 A) | Noticed, s | New week, s | Right? |
|---|---|---|---|
| 1 Add student `zz_test_New` | 3.8 | 11.5 | Yes (`43 / 51 students covered`, old stayed) |
| 2 Coach inactive | 9.2 | 16.3 | Yes (old stayed) |
| 3 Coach active | 8.1 | 15.7 | Yes (old stayed) |
| 4 Coach priority L4 remove | 4.6 | 11.6 | Yes (old stayed) |
| 5 Batch types Squad max `5` | 6.4 | 14.3 | Yes (old stayed) |
| 6 Monday Evening closing `20:00` | 5.1 | 12.7 | Yes (Monday 8:00 PM showed `closed`, old stayed) |
| 7 Tournaments off | 8.9 | 16.7 | Yes (`tournament players` header disappeared; `T` text only in legend) |
| 8 Tournaments on | 4.5 | 12.1 | Yes (`tournament players` restored on Sunday, old stayed) |

Coming back with a real mouse (9 B): **not run, needs a person** (Playwright cannot send a real OS window blur/focus click between side-by-side windows; `stand-in.ts` left running for Bathri).

## The lists of zzShow()

### 9A Row 1 (`Add student zz_test_New`)
```text
0.0 s  A  POST students 201
3.8 s  B  SEARCHING
4.2 s  B  POST weekly-plan/search 200
11.5 s  B  WEEK
```

### 9A Row 2 (`Coach inactive`)
```text
0.0 s  A  PUT admin/users/780c4779-b955-42ea-b292-8351b572a179/coach 200
9.2 s  B  SEARCHING
9.4 s  B  POST weekly-plan/search 200
16.3 s  B  WEEK
```

### 9A Row 3 (`Coach active`)
```text
0.0 s  A  PUT admin/users/780c4779-b955-42ea-b292-8351b572a179/coach 200
8.1 s  B  SEARCHING
8.5 s  B  POST weekly-plan/search 200
15.7 s  B  WEEK
```

### 9A Row 4 (`Coach priority L4 remove`)
```text
0.0 s  A  POST coach-priority/4/op 200
4.6 s  B  SEARCHING
4.7 s  B  POST weekly-plan/search 200
11.6 s  B  WEEK
```

### 9A Row 5 (`Batch types Squad max 5`)
```text
0.0 s  A  POST academy-config/preview 200
0.3 s  A  PUT academy-config 200
6.7 s  B  SEARCHING
7.0 s  B  POST weekly-plan/search 200
14.6 s  B  WEEK
```

### 9A Row 6 (`Monday Evening closing 20:00`)
```text
0.0 s  A  POST academy-config/preview 200
0.2 s  A  PUT academy-config 200
5.3 s  B  SEARCHING
5.5 s  B  POST weekly-plan/search 200
12.9 s  B  WEEK
```

### 9A Row 7 (`Tournaments off`)
```text
0.0 s  A  POST academy-config/preview 200
0.2 s  A  PUT academy-config 200
9.1 s  B  SEARCHING
9.4 s  B  POST weekly-plan/search 200
16.9 s  B  WEEK
```

### 9A Row 8 (`Tournaments on`)
```text
0.0 s  A  POST academy-config/preview 200
0.2 s  A  PUT academy-config 200
4.7 s  B  SEARCHING
4.9 s  B  POST weekly-plan/search 200
12.3 s  B  WEEK
```

## Failures and anything strange
- Initial Section 3 preflight at 16:57 IST saw `3.9 GB` memory free (< 4 GB); resumed at 18:03 IST with `4.2 GB` free.
- **Step 2 part 2 (`--test-concurrency=3`):** `scripts/db/academySetup.test.ts` crashed with `# Fatal process out of memory: Zone` (`208/209`). Passed `10/10` alone and `218/218` on retry with `--test-concurrency=1` (`254 s`).
- **Step 3 / Step 4:** Deprecation warnings in pytest (`on_event`, `datetime.utcnow()`, `PytestRemovedIn10Warning`); zero failures.
- **Section 9B:** Not run (`not run, needs a person`); `scripts/stand-in.ts` left running on `http://localhost:3300` / `http://127.0.0.1:3301` so Bathri can execute the 5 real-mouse steps and stop it via `http://127.0.0.1:3301/__stop` afterwards. Temp folder `$T` (`%TEMP%\clevermate-gemini-1230-L2h`) retained while `stand-in.ts` is running.

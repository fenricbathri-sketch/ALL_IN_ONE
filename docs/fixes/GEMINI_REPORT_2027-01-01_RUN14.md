# Run 14
Startup passed. Branch `absolute-week`, commit `2d2a772`, 4.0 GB memory free. Code check passed, scheduler/web status empty, both practice ports free.

| Command | Result | Exit | Passed | Failed | Skipped | Real time | Observed result |
|---|---|---:|---:|---:|---:|---|---|
| `time timeout 1800 python -m pytest -q -rfEs --tb=short -o truncation_limit_lines=60 -o truncation_limit_chars=0 -p no:cacheprovider --basetemp="$T/bt" tests/test_weekly_compare.py` | passed | 0 | 25 | 0 | 0 | 0m9.394s | 25 passed, 3 warnings in 7.06s |
| `time timeout 1800 python -m pytest -q -rfEs --tb=short -o truncation_limit_lines=60 -o truncation_limit_chars=0 -p no:cacheprovider --basetemp="$T/bt" tests/test_weekly_trial.py` | passed | 0 | 79 | 0 | 0 | 0m10.808s | 79 passed, 3 warnings in 8.71s |
| `time timeout 1800 python -m pytest -q -rfEs --tb=short -o truncation_limit_lines=60 -o truncation_limit_chars=0 -p no:cacheprovider --basetemp="$T/bt" tests/test_weekly_maker.py` | passed | 0 | 198 | 0 | 0 | 2m4.278s | 198 passed, 3 warnings in 122.27s (0:02:02) |
| `time timeout 1800 python -m pytest -q -rfEs --tb=short -o truncation_limit_lines=60 -o truncation_limit_chars=0 -p no:cacheprovider --basetemp="$T/bt" tests/test_weekly_checks.py` | passed | 0 | 91 | 0 | 0 | 0m13.767s | 91 passed, 3 warnings in 11.49s |
| `time timeout 1800 python -m pytest -q -rfEs --tb=short -p no:cacheprovider --basetemp="$T/bt" tests/test_tournament_coach.py tests/test_weekly_consistency_and_formats.py` | passed | 0 | 47 | 0 | 0 | 0m48.293s | 47 passed, 3 warnings in 46.24s |
| `time timeout 1800 python -m pytest -q -rfEs --tb=short -p no:cacheprovider --basetemp="$T/bt" tests/test_weekly_search.py tests/test_fixed_values.py tests/test_rank_wiring.py tests/test_scratch_academy.py tests/test_fixplan_step2.py` | passed | 0 | 168 | 0 | 0 | 5m1.190s | 168 passed, 3 warnings in 299.49s (0:04:59) |
| `time timeout 1800 python -m pytest -q -rfEs --tb=short -p no:cacheprovider --basetemp="$T/bt" tests/test_golden_snapshot.py` | passed | 0 | 4 | 0 | 0 | 2m6.461s | 4 passed, 3 warnings in 124.58s (0:02:04) |
| `time npm run lint` | passed | 0 | - | - | - | 0m3.497s | (blank line) |
| `time npx tsx --test server/lib/weeklyPlanTrial.test.ts` | passed | 0 | 19 | 0 | 0 | 0m2.670s | ℹ tests 19 ℹ pass 19 ℹ fail 0 ℹ skipped 0 |
| `time npx tsx --test server/lib/weeklyPlanRoutes.test.ts` | passed | 0 | 39 | 0 | 0 | 0m2.691s | ℹ tests 39 ℹ pass 39 ℹ fail 0 ℹ skipped 0 |
| `time npx tsx scripts/security-offline.ts` | passed | 0 | 77 | 0 | 0 | 0m2.618s | Offline security: 77 passed, 0 failed. |
| `time npx tsx --test server/lib/*.test.ts` | passed | 0 | 543 | 0 | 0 | 0m11.982s | ℹ tests 543 ℹ pass 543 ℹ fail 0 ℹ skipped 0 |
| `time npm run check:contrast` | passed | 0 | - | - | - | 0m1.156s | Contrast: every pairing ≥ 4.5:1 in light and dark for 6 accents and 5 looks. |
| `time npm run build` | passed | 0 | - | - | - | 0m19.003s | Done in 75ms |

## Practice app

| Step | Result | Observed |
|---|---|---|
| A1 | not proven | Pressed the view switch. The tester read the selector before its options appeared. On the later owner sign-in, the page showed Nothing tried yet, February 2027 and January 2027. The initial URL, selection and empty state were not captured together. |
| A2 | not proven | The first Try produced a February 2027 report. A missing month label in the tester script interrupted recording of the startup messages and disabled controls. |
| A3 | passed | students lose a class ? 8 ? still short ? 0 ? another time, coach or number ? 20 ? unchanged ? 22; Both months in numbers ? What ? 	Saved month	Trial month	Difference ? Classes	370	364	−6 ? Classes of all students ? monthly quotas together 600 ? 	600	568	−32 ? Students complete	50	42	−8 ? Students short	0	8	+8; ['Rules, asked about both months', 'What the trial month could not do', 'Loses a class: 8', 'Still short: 0', 'Something else changes: 20', 'Not compared']; student rows [8, 0, 20]; Saved month built 29 Dec 2026, 10:15 AM, not published. It is shown as everybody sees it today, with its single changes. |
| A4 | passed | I ? E1 ? CMI5001 ?  ? − Loses 4 classes ?  ? 12 before, 8 now, monthly quota 12 ?  ? Saved month ? Monday 6:00 PM, KEERTHIGA, 4 dates ? Trial month ? nothing else ?  ? Different: 4 dates only in the saved month. ?  ? The same in both: Wednesday 6:00 PM, JOTHI PRAKASH, 4 dates · Thursday 7:00 PM, JOTHI PRAKASH, 4 dates ?  ? The times of this student give too few days a week. Ask the family for another day. |
| A5 | passed | Show 22 unchanged; 22 entries; Hide 22 unchanged; closed True |
| A6 | passed | E1; http://localhost:3300/schedule/attention?section=weekly&student=015235b9-1bba-419d-a214-6f18d5d0587d; fixed-week detail: E1CMI5001 ? every week ? 8 of 12; report identical True; progress lines [] |
| B1 | passed | No difference: every student has the same dates, times and coaches in both months.; rounded-md border px-3 py-2 text-sm bg-success-50 border-success-200 text-success-800 mt-4; ['Rules, asked about both months', 'What the trial month could not do', 'Loses a class: 0', 'Still short: 8', 'Something else changes: 0', 'Not compared']; before/now/quota [('8', '8', '12'), ('8', '8', '12'), ('8', '8', '12'), ('8', '8', '12'), ('8', '8', '12'), ('8', '8', '12'), ('8', '8', '12'), ('8', '8', '12')] |
| B2 | passed | February 2027 ? The checks found 2 faults in the trial month, so it is not shown. Nothing was saved, and the saved month stays as it is. ? Run again; rounded-md border px-3 py-2 text-sm bg-danger-50 border-danger-200 text-danger-800 flex flex-wrap items-center gap-x-3 gap-y-1 mt-3; tables 0 |
| B3 | passed | February 2027 ? February 2027 was never built the old way, so there is nothing to compare it with. This is the trial month alone. ? classes ? 364 ? classes of all students ? 568 of 600 ? students complete ? 42 ? students still short ? 8 ? Rules ? in how many classes each one speaks ? Rule	Trial month ? Most classes a coach has in one day ? Better not ? 	4 ? What the trial month could not do ? Left out; column headings ['Rule', 'Trial month', 'Most classes a coach has in one day\nBetter not'] |
| B4 | passed | January 2027 ?  ? This month is made as if none of its classes had been held yet, so days that are over are in it too. ?  ? students lose a class ? 8 ? still |
| C1 | passed | The engine could not finish the trial run. Start it again. Nothing was changed.; rounded-md border px-3 py-2 text-sm bg-danger-50 border-danger-200 text-danger-800 flex flex-wrap items-center gap-x-3 gap-y-1 mb-4; Run again visible True; identical B4 report True |
| C2 | passed | The engine finishes another task first, for example a search. The trial run starts by itself.; The engine was restarted and no longer knows this trial run. Nothing was changed.; identical B4 report True |
| C3 | passed | The scheduling engine is waking up. The trial run goes on by itself.; February 2027 after 11.1s |
| C4 | passed | The engine finishes another task first, for example a search. The trial run starts by itself.; after return: Writing the fixed week on the dates of January 2027. This takes a few seconds.; identical C3 report True; final January 2027 after 27.4s |
| D1 | not proven | Below Try, the yellow warning changed from 'Students, coaches, settings or the schedule have changed since this result.' to 'There is a newer proposal for the fixed week. This result was made from the one before.' The screenshot shows Run again and the January report (8, 0, 20, 22). The full report text differed across the warning transition. The tester did not capture which text changed or independently count trial starts. See D1_failed.png. |
| D2 | passed | Run disabled the month selector True; report January 2027; Run again visible after 15s False |
| D3 | passed | January 2027; identical report after 5s True; Run again visible False |
| E1 | passed | C ? L ? Clevermate ? Today ? My workspace ? My students ? Curriculum ? More ? Shrink menu ? zz Coach ? Coach ? Password ? Sign out ? Search ? Ctrl K ? Back ? Page not found ?  ? This page does not exist or is not available for your account. ?  ? Go to Today |

| View | Result | innerWidth | Page overflow / elements outside report | Readable and layout correct | Picture |
|---|---|---:|---|---|---|
| 1440_light | passed | 1440 | 0 0 | yes (28 student rows checked) | 1440_light.png |
| 768_light | passed | 768 | 0 0 | yes (28 student rows checked) | 768_light.png |
| 390_light | passed | 390 | 0 0 | yes (28 student rows checked) | 390_light.png |
| 390_dark | passed | 390 | 0 0 | yes (28 student rows checked) | 390_dark.png |
| 1440_dark | passed | 1440 | 0 0 | yes (28 student rows checked) | 1440_dark.png |

## Failures and observations

No engine or web test failed. A1 and A2 had tester observation errors. D1 failed a full-text equality check, which did not establish whether the app reran the trial. The temporary logs and browser script were retained for those checks.

At 768 px the left navigation remained open and the summary figures wrapped. All five viewport overflow checks returned 0 0. The practice server acknowledged the stop switch and exited with code 0.
Final scheduler/web status was empty.

# Gemini report, 2026-12-30

Commit of scheduler/: `2b15d11` (branch `absolute-week`, clean `scheduler/`)   Free at the start: 3.9 GB disk, 6.3 GB memory

## In short
All steps passed with 0 failures and 0 skips: golden snapshot (`555/555` before and current), calendar file (`36/36`), neighbours (`62/62`), weekly search (`1a` + `122/122`), `weekly_week` bench (all `OK`, `124`/`130`/`127` complete), and web `npm run lint` + `weeklyPlan.test.ts` (`16/16`).
Nothing failed.
Nothing is not proven (no tests were skipped).

| Step | Passed | Failed | Skipped | Time | Remark |
|---|---|---|---|---|---|
| 1 Golden snapshot, before | 555 of 555 | 0 | 0 | ~116 s | `before: 555 of 555 answers identical` |
| 1 Golden snapshot, current | 555 of 555 | 0 | 0 | ~147 s total | `current: 555 of 555 answers identical` (exit code 0) |
| 2 Calendar file | 36 | 0 | 0 | 3.61 s | `36 passed, 9 warnings` (`test_class_length_from_start.py`) |
| 2 Neighbours | 62 | 0 | 0 | 107.97 s | `62 passed, 3 warnings` (`test_concurrency`, `test_h9_sandbox`, `test_parallel_classes`, `test_coach_capacity`) |
| 3a One small test | 1 | 0 | 0 | 2.58 s | `test_one_coach_when_one_can` passed |
| 3b Weekly search | 122 | 0 | 0 | 136.35 s | `122 passed, 3 warnings` (`test_weekly_search.py`) |
| 4 Bench | 6 runs / all `OK` | 0 | 0 | 15 s | 12 classes: 124 (126 w/ 2nd coach); 8 classes: 130/130; 10 classes: 127/130; zero `NOT OK`/`LOOK` |
| 5 Types / page's numbers | 16 | 0 | 0 | 4 s + 1.59 s | `npm run lint` exit 0; `weeklyPlan.test.ts`: `16 passed, 0 failed` |

## Failures
None. All steps passed with 0 failures and 0 skips.

## Output of the bench

```text
busy.db · fixed weekly times only

12 classes a month · limit for a second coach: academy {'I': None, 'L': None, 'G': None} (None = no limit)
  Students, coaches                            130, 14
  Classes needed (all students together)       1560
  Complete                                     124
  … of them with one coach only                124
  Complete when the proposals are accepted     126
  Short                                        6
  Why short                                    {'no_seat': 6}
  Why short, without a proposal                {'no_seat': 4}
  Weekly classes / classes a month             230 / 920
  Students whose number is no multiple of 4    0
  Second coach for a part, by itself           0
  Taken out by the last check                  0
  Solver                                       feasible/feasible
  Same answer every time                       True
  Seconds                                      2.5

12 classes a month · limit for a second coach: 1 / 2 / 3 {'I': 1, 'L': 2, 'G': 3} (None = no limit)
  Students, coaches                            130, 14
  Classes needed (all students together)       1560
  Complete                                     124
  … of them with one coach only                124
  Complete when the proposals are accepted     126
  Short                                        6
  Why short                                    {'no_seat': 6}
  Why short, without a proposal                {'no_seat': 4}
  Weekly classes / classes a month             230 / 920
  Students whose number is no multiple of 4    0
  Second coach for a part, by itself           0
  Taken out by the last check                  0
  Solver                                       feasible/feasible
  Same answer every time                       True
  Seconds                                      2.4

8 classes a month · limit for a second coach: academy {'I': None, 'L': None, 'G': None} (None = no limit)
  Students, coaches                            130, 14
  Classes needed (all students together)       1040
  Complete                                     130
  … of them with one coach only                130
  Complete when the proposals are accepted     130
  Short                                        0
  Why short                                    {}
  Why short, without a proposal                {}
  Weekly classes / classes a month             164 / 656
  Students whose number is no multiple of 4    0
  Second coach for a part, by itself           0
  Taken out by the last check                  0
  Solver                                       feasible
  Same answer every time                       True
  Seconds                                      1.2

8 classes a month · limit for a second coach: 1 / 2 / 3 {'I': 1, 'L': 2, 'G': 3} (None = no limit)
  Students, coaches                            130, 14
  Classes needed (all students together)       1040
  Complete                                     130
  … of them with one coach only                130
  Complete when the proposals are accepted     130
  Short                                        0
  Why short                                    {}
  Why short, without a proposal                {}
  Weekly classes / classes a month             164 / 656
  Students whose number is no multiple of 4    0
  Second coach for a part, by itself           0
  Taken out by the last check                  0
  Solver                                       feasible
  Same answer every time                       True
  Seconds                                      1.3

10 classes a month · limit for a second coach: academy {'I': None, 'L': None, 'G': None} (None = no limit)
  Students, coaches                            130, 14
  Classes needed (all students together)       1300
  Complete                                     127
  … of them with one coach only                123
  Complete when the proposals are accepted     127
  Short                                        3
  Why short                                    {'no_seat': 3}
  Why short, without a proposal                {'no_seat': 3}
  Weekly classes / classes a month             234 / 788
  Students whose number is no multiple of 4    130
  Second coach for a part, by itself           4
  Taken out by the last check                  0
  Solver                                       feasible/feasible
  Same answer every time                       True
  Seconds                                      2.5

10 classes a month · limit for a second coach: 1 / 2 / 3 {'I': 1, 'L': 2, 'G': 3} (None = no limit)
  Students, coaches                            130, 14
  Classes needed (all students together)       1300
  Complete                                     127
  … of them with one coach only                123
  Complete when the proposals are accepted     127
  Short                                        3
  Why short                                    {'no_seat': 3}
  Why short, without a proposal                {'no_seat': 3}
  Weekly classes / classes a month             234 / 788
  Students whose number is no multiple of 4    130
  Second coach for a part, by itself           4
  Taken out by the last check                  0
  Solver                                       feasible/feasible
  Same answer every time                       True
  Seconds                                      2.5

Check
  OK      12 classes, limit academy: nobody above the monthly number
  OK      12 classes, limit academy: short and complete told apart
  OK      12 classes, limit academy: nothing taken out by the last check
  OK      12 classes, limit academy: under 60 seconds
  OK      12 classes, limit academy: the monthly number was used
  RESULT  12 classes, limit academy: 124 complete (plan file 89), 126 with a second coach (plan file 107)
  OK      12 classes, limit 1 / 2 / 3: nobody above the monthly number
  OK      12 classes, limit 1 / 2 / 3: short and complete told apart
  OK      12 classes, limit 1 / 2 / 3: nothing taken out by the last check
  OK      12 classes, limit 1 / 2 / 3: under 60 seconds
  OK      12 classes, limit 1 / 2 / 3: the monthly number was used
  RESULT  12 classes, limit 1 / 2 / 3: 124 complete (plan file 89), 126 with a second coach (plan file 107)
  OK      8 classes, limit academy: nobody above the monthly number
  OK      8 classes, limit academy: short and complete told apart
  OK      8 classes, limit academy: nothing taken out by the last check
  OK      8 classes, limit academy: under 60 seconds
  OK      8 classes, limit academy: the monthly number was used
  RESULT  8 classes, limit academy: 130 complete (plan file 123), 130 with a second coach (plan file 124)
  OK      8 classes, limit 1 / 2 / 3: nobody above the monthly number
  OK      8 classes, limit 1 / 2 / 3: short and complete told apart
  OK      8 classes, limit 1 / 2 / 3: nothing taken out by the last check
  OK      8 classes, limit 1 / 2 / 3: under 60 seconds
  OK      8 classes, limit 1 / 2 / 3: the monthly number was used
  RESULT  8 classes, limit 1 / 2 / 3: 130 complete (plan file 123), 130 with a second coach (plan file 124)
  OK      10 classes, limit academy: nobody above the monthly number
  OK      10 classes, limit academy: short and complete told apart
  OK      10 classes, limit academy: nothing taken out by the last check
  OK      10 classes, limit academy: under 60 seconds
  OK      10 classes, limit academy: the monthly number was used
  OK      10 classes, limit 1 / 2 / 3: nobody above the monthly number
  OK      10 classes, limit 1 / 2 / 3: short and complete told apart
  OK      10 classes, limit 1 / 2 / 3: nothing taken out by the last check
  OK      10 classes, limit 1 / 2 / 3: under 60 seconds
  OK      10 classes, limit 1 / 2 / 3: the monthly number was used
  OK      12 classes: both limits give the same numbers
  OK      8 classes: both limits give the same numbers
```

## Anything strange
- Minor deprecation warnings in pytest: `PytestRemovedIn10Warning` (`anyio`), FastAPI `@app.on_event("startup")` (`scheduler/app/main.py:801`), and `datetime.utcnow()` (`scheduler/app/outputs/coach_ics.py:51`, `scheduler/app/outputs/student_schedule.py:171`).
- `bench.weekly_week` printed `SECURITY WARNING SCHEDULER_TOKEN is not set: only requests made directly on this computer will be answered` (expected local run).
- No memory errors, retries, or skipped tests occurred.

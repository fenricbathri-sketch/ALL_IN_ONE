# Run 15
Startup passed. absolute-week at 2853960, 4.0 GB free. Both listings empty, code is right, scheduler/web clean, port 55432 free.

| Command | Exit | Passed | Failed | Skipped | Real | Result | Observation |
|---|---:|---:|---:|---:|---|---|---|
| view | 0 | 10 | 0 | 0 | 0m17.355s | passed |  |
| lint | 0 | - | - | - | 0m7.508s | passed | (blank line) |
| security | 0 | 77 | 0 | 0 | 0m5.356s | passed |  |
| unit | 0 | 543 | 0 | 0 | 0m14.285s | passed |  |
| contrast | 0 | - | - | - | 0m1.758s | passed | Contrast: every pairing ≥ 4.5:1 in light and dark for 6 accents and 5 looks. |
| build | 0 | - | - | - | 0m44.909s | passed | Done in 987ms |
| db1 | 0 | 194 | 0 | 0 | 1m19.146s | passed |  |
| db2 | 0 | 199 | 0 | 0 | 1m12.303s | passed |  |
| db3 | 0 | 182 | 0 | 0 | 1m56.477s | passed |  |
| Web status | 0 | - | - | - | - | passed | empty. Database 194 + 199 + 182 = 575 |
| golden | 0 | 4 | 0 | 0 | 4m10.065s | passed |  |
| kpi | 0 | 5 | 0 | 0 | 3m14.072s | passed |  |
| File count | 0 | - | - | - | - | passed | 99 files |
| split | 0 | - | - | - | - | passed | Four groups |
| engine00 | 0 | 386 | 0 | 0 | 3m57.914s | passed |  |
| engine01 | 0 | 413 | 0 | 2 | 18m0.629s | passed |  |
| engine02 | 0 | 288 | 0 | 0 | 8m26.257s | passed |  |
| engine03 | 0 | 807 | 0 | 0 | 13m39.516s | passed |  |
| postgres1 | 0 | 26 | 0 | 12 | 0m29.892s | passed |  |
| postgres2 | 0 | 141 | 0 | 0 | 5m21.744s | passed |  |
| postgres3 | 0 | 88 | 0 | 0 | 0m13.776s | passed |  |

Database parts 194 + 199 + 182 = 575 passed.

Engine groups 386 + 415 + 288 + 807 = 1896 total, including 1894 passed and 2 skipped.

## Skipped tests

~~~
SKIPPED [1] tests\test_dynamic_config.py:215: Postgres mode only
SKIPPED [1] tests\test_h1b_egress.py:260: Postgres mode only
SKIPPED [10] tests\test_dynamic_config.py:51: reads an empty SQLite database
SKIPPED [1] tests\test_dynamic_config.py:84: reads an empty SQLite database
SKIPPED [1] tests\test_dynamic_config.py:184: reads an empty SQLite database
~~~

## Failures and observations

No failed tests. The skips were specific to the database mode. The initial report reader had a character encoding error. The original view log supplied the counts and the recorded real time.

The test server printed PGlite with Clevermate migrations listening on postgresql://postgres@127.0.0.1:55432/postgres. Each Postgres command used that SCHEDULER_TEST_PG_URL. The server terminal exited with code 1 after the requested Ctrl+C. Port 55432 after Ctrl+C: no listener.
Final scheduler/web Git status was empty.

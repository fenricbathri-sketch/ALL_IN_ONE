# Run 16 | 2027-01-02

forms-no-overwrite at 47d9807. Startup recheck passed with 5.9 GB free and 311 packages. Earlier check stopped at 3.5 GB.

| Command | Exit | Passed | Failed | Skipped | Real time | Result | Notes |
|---|---|---|---|---|---|---|---|
| Forms DB | 0 | 29 | 0 | 0 | 0m8.465s | passed | Two shell quoting errors before launch |
| forms-unit | 0 | 51 | 0 | 0 | 0m5.954s | passed |  |
| batch | 0 | 17 | 0 | 0 | 0m22.230s | passed |  |
| lint | 0 | - | - | - | 0m3.348s | passed |  |
| security | 0 | 77 | 0 | - | 0m2.683s | passed |  |
| unit | 0 | 564 | 0 | 0 | 0m13.323s | passed |  |
| contrast | 0 | - | - | - | 0m1.314s | passed | Contrast: every pairing ≥ 4.5:1 in light and dark for 6 accents and 5 looks. |
| build | 0 | - | - | - | 0m46.053s | passed | Done in 854ms |
| Database 1 | 0 | 193 | 0 | 0 | 1m45.294s | passed | |
| Database 2 | 0 | 226 | 0 | 0 | 1m14.013s | passed | |
| Database 3 | 0 | 185 | 0 | 0 | 1m14.659s | passed | 193 + 226 + 185 = 604 |
| Web git status | 0 | - | - | - | - | passed | No output |
| Golden | - | - | - | - | - | not finished | Terminal stopped before exit line. Two assertions showed subprocess return code 3221225794. |
| Golden retry | - | - | - | - | - | not finished | Terminal stopped again before exit line. Two FAILED lines. No clock match. |
| KPI | 0 | 5 | 0 | 0 | 3m0.835s | passed | 3 warnings |
| List scheduler tests | 0 | - | - | - | - | passed | 99 files |
| Split scheduler files | 0 | - | - | - | - | passed | |
| Engine 00 | 0 | 386 | 0 | 0 | 3m27.740s | passed | Errors 0 |
| Engine 01 | 0 | 413 | 0 | 2 | 14m38.520s | passed | Errors 0 |
| Engine 02 | 0 | 298 | 0 | 0 | 6m12.066s | passed | Errors 0 |
| Engine 03 | 0 | 807 | 0 | 0 | 8m43.473s | passed | Errors 0 |
| PGlite server | 1 | - | - | - | - | not finished | Listening on 127.0.0.1 port 55432. Stopped intentionally with Ctrl+C after part 4. |
| Postgres 1 | 0 | 26 | 0 | 12 | 0m14.604s | passed | Expected SQLite-only skips |
| Postgres 2 | 0 | 150 | 0 | 0 | 4m10.954s | passed | 3 warnings |
| Postgres 3 | 0 | 88 | 0 | 0 | 0m17.004s | passed | 3 warnings |
| Postgres 4 | 0 | 26 | 0 | 0 | 0m15.729s | passed | 3 warnings |
| netstat | 0 | - | - | - | - | passed | netstat returned 0. Final grep returned 1 with no listener on 55432 as required. |

Database tests 193 + 226 + 185 = 604 passed.

Scheduler groups 386 + (413 + 2 skipped) + 298 + 807 = 1906 total. 1904 passed, 2 skipped, 0 failed, 0 errors.

## Golden snapshot failures

Both attempts printed two failures and two passes before the terminal closed without an exit line. Neither contained "stopped by the clock". Counts are left blank in the table per the unfinished-run rule.

### golden.log
~~~
E   AssertionError: the engine's answers changed:
E     
E     
E   assert 3221225794 == 0
E    +  where 3221225794 = CompletedProcess(args=['C:\\Users\\Bathrinath\\AppData\\Local\\Programs\\Python\\Python314\\python.exe', '-m', 'bench.golden_snapshot', '--config', 'current'], returncode=3221225794, stdout='', stderr='').returncode
E   AssertionError: the engine's answers changed:
E     
E     
E   assert 3221225794 == 0
E    +  where 3221225794 = CompletedProcess(args=['C:\\Users\\Bathrinath\\AppData\\Local\\Programs\\Python\\Python314\\python.exe', '-m', 'bench.golden_snapshot', '--config', 'before', '--only', 'build_v1'], returncode=3221225794, stdout='', stderr='').returncode
FAILED tests/test_golden_snapshot.py::test_every_answer_is_the_recorded_one
FAILED tests/test_golden_snapshot.py::test_the_configuration_from_before_still_gives_the_same_month
~~~

### golden2.log
~~~
E   AssertionError: the engine's answers changed:
E       current  build_v1           20 answers   15.9 s
E       current  build_v2_main       4 answers   50.5 s
E       current  build_v2_other      8 answers   72.5 s
E       current  build_v2_more       8 answers   58.1 s
E       current  api               238 answers   26.4 s
E     
E        ~~~~^^
E       File "C:\Users\Bathrinath\Downloads\Clevermate-forms\scheduler\bench\golden_snapshot.py", line 1147, in main
E         answers = run_all(cases, configs, args.workers)
E       File "C:\Users\Bathrinath\Downloads\Clevermate-forms\scheduler\bench\golden_snapshot.py", line 1001, in run_all
E         for case, config, answers, secs in pool.map(lambda j: run_child(*j), jobs):
E                                            ~~~~~~~~^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
E       File "C:\Users\Bathrinath\AppData\Local\Programs\Python\Python314\Lib\concurrent\futures\_base.py", line 645, in result_iterator
E         yield _result_or_cancel(fs.pop())
E               ~~~~~~~~~~~~~~~~~^^^^^^^^^^
E       File "C:\Users\Bathrinath\AppData\Local\Programs\Python\Python314\Lib\concurrent\futures\_base.py", line 312, in _result_or_cancel
E         return fut.result(timeout)
E                ~~~~~~~~~~^^^^^^^^^
E       File "C:\Users\Bathrinath\AppData\Local\Programs\Python\Python314\Lib\concurrent\futures\_base.py", line 447, in result
E         return self.__get_result()
E                ~~~~~~~~~~~~~~~~~^^
E       File "C:\Users\Bathrinath\AppData\Local\Programs\Python\Python314\Lib\concurrent\futures\_base.py", line 396, in __get_result
E         raise self._exception
E       File "C:\Users\Bathrinath\AppData\Local\Programs\Python\Python314\Lib\concurrent\futures\thread.py", line 86, in run
E         result = ctx.run(self.task)
E       File "C:\Users\Bathrinath\AppData\Local\Programs\Python\Python314\Lib\concurrent\futures\thread.py", line 73, in run
E         return fn(*args, **kwargs)
E       File "C:\Users\Bathrinath\Downloads\Clevermate-forms\scheduler\bench\golden_snapshot.py", line 1001, in <lambda>
E         for case, config, answers, secs in pool.map(lambda j: run_child(*j), jobs):
E                                                               ~~~~~~~~~^^^^
E       File "C:\Users\Bathrinath\Downloads\Clevermate-forms\scheduler\bench\golden_snapshot.py", line 992, in run_child
E         raise RuntimeError(f"{case} ({config}) failed:\n{(p.stderr or p.stdout)[-3000:]}")
E     RuntimeError: api_writes (current) failed:
E     
E     
E   assert 1 == 0
E    +  where 1 = CompletedProcess(args=['C:\\Users\\Bathrinath\\AppData\\Local\\Programs\\Python\\Python314\\python.exe', '-m', 'bench....rror(f"{case} ({config}) failed:\\n{(p.stderr or p.stdout)[-3000:]}")\nRuntimeError: api_writes (current) failed:\n\n').returncode
E   AssertionError: the engine's answers changed:
E     
E     
E   assert 3221225794 == 0
E    +  where 3221225794 = CompletedProcess(args=['C:\\Users\\Bathrinath\\AppData\\Local\\Programs\\Python\\Python314\\python.exe', '-m', 'bench.golden_snapshot', '--config', 'before', '--only', 'build_v1'], returncode=3221225794, stdout='', stderr='').returncode
FAILED tests/test_golden_snapshot.py::test_every_answer_is_the_recorded_one
FAILED tests/test_golden_snapshot.py::test_the_configuration_from_before_still_gives_the_same_month
~~~
## Skips
~~~
/tmp/clevermate-gemini-0102-run16/engine01.log:SKIPPED [1] tests\test_dynamic_config.py:215: Postgres mode only
/tmp/clevermate-gemini-0102-run16/engine01.log:SKIPPED [1] tests\test_h1b_egress.py:260: Postgres mode only
/tmp/clevermate-gemini-0102-run16/postgres1.log:SKIPPED [10] tests\test_dynamic_config.py:51: reads an empty SQLite database
/tmp/clevermate-gemini-0102-run16/postgres1.log:SKIPPED [1] tests\test_dynamic_config.py:84: reads an empty SQLite database
/tmp/clevermate-gemini-0102-run16/postgres1.log:SKIPPED [1] tests\test_dynamic_config.py:184: reads an empty SQLite database
~~~

## Anything strange

The first startup check stopped at 3.5 GB free. No programs were closed. The first two shell parsing attempts did not launch tests. The line before the types exit code was blank. The PGlite server was interrupted intentionally. The port check printed nothing as required. Temporary logs retained because both golden runs lack exit lines.

Final git status returned 0 with no output. Combined log size 176537 bytes.

# Finish class keeps an Admin's correction (HANDOVER.md, "Exactly what is left", point 1)

**Bathri, 2027-01-02:** "we are always go with the last update […] when the coach request is approved, so when the coach can just see the approved request, it shows only page 12. […] we don't do confusion things." So: no question box here. Contacts: nothing to build, the last save counts as today.

**Example:** the coach sends homework "Page 10"; the Admin corrects it to "Page 12"; the coach sends the waiting request once more, only for the attendance. It must stay "Page 12", for the Admin and for the coach, also after the approval. When the coach changes the homework after that, the coach's text counts (the last update).

**What was wrong (read in the code, 2027-01-02; the first description to Bathri was wrong in one point):** "Edit" on a waiting request already opens with the corrected text. The correction was lost only (a) when the coach's form was already open while the Admin corrected, and (b) when the form opened empty although a request for the same class waited ("Log a class", same date and time; or the list of requests was not loaded yet).

**How it is solved:** the form sends only the details the coach changed since it opened (`changedLog`), the server passes on only what was sent (`finishLog`), the database keeps what is not sent. An older window sends everything and works as before. Attendance (who is ticked) is replaced by each submit, as today. The coach's own list of classes and the Admin's pages read the same class log, so nothing else has to change.

## Where

Folder `C:\Users\Bathrinath\Downloads\Clevermate-forms`, branch **`finish-class-keeps`**, made from `main` (`9b7aa08`), commit `60267d5`. Not pushed, not live. The engine (`scheduler/`) is not touched.

| File (in `web/`) | What |
|---|---|
| `supabase/migrations/20261231262000_finish_class_keeps_corrections.sql` | `finish_class`, three lines different from the live body (20261231248000): the class type is kept when it is not sent. Grants as before |
| `server/routes/attendance.ts` | `finishLog` |
| `src/features/attendance/editRequest.ts` | `changedLog`, `EMPTY_LOG` |
| `src/features/attendance/FinishClassForm.tsx` | uses them |
| `scripts/db/finishClassKeeps.test.ts` | new, 6 tests |
| `server/lib/editRequest.test.ts` | 2 new tests (4 in the file) |

## Steps, in this order

- [x] 1. Code and tests written, types clean (2027-01-02, cycle 49). **No test has run, nobody has looked at the page.**
- [ ] 2. Look at it in the stand-in with two people (`npx tsx scripts/stand-in.ts`, HANDOVER section 5; zz_admin and a coach, each window with its own `X-Forwarded-For`): cases (a) and (b) above, "Edit" opened after the correction, the coach changes the same detail afterwards, a first class with nothing written. Correct what is found.
- [ ] 3. Write `docs/GEMINI_TESTS_2027-01-02_RUN18.md` for the tester (ChatGPT "Astra 6.3", Bathri: give it as much testing as useful, browser too). Pattern: the files of run 16 and 17, their rules stay (only test, change nothing, never the live site or a real database). In it: the new database file alone (6), `editRequest.test.ts` (4), then types, security (77), all unit tests (564 + 2 = 566), all database tests (604 + 6 = 610), contrast, build; then the browser part with two windows in the stand-in, the cases of step 2 and the six forms of `docs/PLAN_no_silent_overwrite_2027-01-01.md`. **Not** the engine suites, the golden snapshot and the KPI gate: the engine has not changed since run 16 and 17. Count the tests again before writing numbers.
- [ ] 4. Two helpers read that file (`egm:egm-comprehension`, `egm:egm-implementation-readiness`); correct it; put the short prompt with its name into HANDOVER section 4; give it to Bathri.
- [ ] 5. Work the report in, each number compared with the log. A failed new test can be a mistake in the test: look first.
- [ ] 6. Release, only when nothing failed (Bathri's yes for tested work: HANDOVER, top). No engine step. Look at both GitHub copies; `main` forward to this branch; `npm run db:migrate:dry` (only one function: no row, no value), `npm run db:migrate`; push to both; live check; then `main` into `absolute-week`.
- [ ] 7. Tell Bathri, then L4.

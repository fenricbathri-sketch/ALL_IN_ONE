# Finish class keeps an Admin's correction (HANDOVER.md, "Exactly what is left", point 1)

**Bathri, 2027-01-02:** "we are always go with the last update […] when the coach request is approved, so when the coach can just see the approved request, it shows only page 12. […] we don't do confusion things." So: no question box here. Contacts: nothing to build, the last save counts as today.

**Example:** the coach sends homework "Page 10"; the Admin corrects it to "Page 12"; the coach sends the waiting request once more, only for the attendance. It must stay "Page 12", for the Admin and for the coach, also after the approval. When the coach changes the homework after that, the coach's text counts (the last update).

**What was wrong (read in the code, 2027-01-02; the first description to Bathri was wrong in one point):** "Edit" on a waiting request already opens with the corrected text. The correction was lost only (a) when the coach's form was already open while the Admin corrected, and (b) when the form opened empty although a request for the same class waited ("Log a class", same date and time; or the list of requests was not loaded yet).

**How it is solved (corrected in cycle 50):** the form sends its whole class log and the names of the details the coach changed since it opened (`sentLog`, `changed`), the server passes both on (`finishLog`). Into a request that still waits the database saves only the changed ones. When none waits any more, because it was **withdrawn** while the form was open, a new class log begins and gets everything the form shows. (The first version sent only the changes: after a withdrawal homework, note and topics would have been lost. Found by reading, before any test.) An older window sends no `changed` and works as before. Attendance (who is ticked) is replaced by each submit, as today. The coach's own list of classes and the Admin's pages read the same class log, so nothing else has to change.

## Where

Folder `C:\Users\Bathrinath\Downloads\Clevermate-forms`, branch **`finish-class-keeps`**, made from `main` (`9b7aa08`), commits `60267d5`, `0a08f70`. Not pushed, not live. The engine (`scheduler/`) is not touched.

| File (in `web/`) | What |
|---|---|
| `supabase/migrations/20261231262000_finish_class_keeps_corrections.sql` | `finish_class`, a few lines different from the live body (20261231248000): `changed`, and the class type is kept when it is not among them. Grants as before |
| `server/routes/attendance.ts` | `finishLog` |
| `src/features/attendance/editRequest.ts` | `sentLog`, `EMPTY_LOG` |
| `src/features/attendance/FinishClassForm.tsx` | uses them |
| `scripts/db/finishClassKeeps.test.ts` | new, 8 tests |
| `server/lib/editRequest.test.ts` | 2 new tests (4 in the file) |
| `scripts/stand-in.ts` | new switch `/__class?start=09:00`: a class of today for zz_coach; without it "Edit" could not be seen there |

## Steps, in this order

- [x] 1. Code and tests written, types clean (2027-01-02, cycle 49). **No test has run, nobody has looked at the page.**
- [x] 2. Looked at in the stand-in with a coach, an Admin and the Super Admin, each in a window of their own (2027-01-02, cycle 50). **All as Bathri wants it:** the form open since before the correction, only attendance changed: stays "Page 12"; topics and class type of the Admin stay too; "Edit" opens with the corrected text; the coach changes it afterwards: the coach's text counts, and the Admin sees it; "Log a class" again for the same time with nothing written: one class, "Page 12"; withdrawn in another window while the form was open: nothing lost; an empty first class is saved; approved while the form was open: "already reviewed", nothing changed.
  Two older rules of the Admin's form "Edit" (Coaches → Classes), seen there, not changed: a **demo** class has no homework there, so a switch to Demo empties the homework; and it saves only with at least one topic, although a coach may submit without one.
- [x] 3. `docs/GEMINI_TESTS_2027-01-02_RUN18.md` written (2027-01-02, cycle 50): the new tests (8 and 4), types, security 77, unit 566, database 612, contrast, build; then the browser: 11 rows for Finish class, a short look at the six forms. Without the engine suites, golden snapshot and KPI gate: the engine has not changed.
- [x] 4. Read by both helpers and corrected (22 points). The one who read the code traced all 12 new tests by hand: all should pass, no mistake in the function, no older test breaks. That is reading, not a test run. After the corrections the changed browser steps were tried once in the stand-in with `--engine`: the build, a compensation request, the topic search, and both rounds in all six forms: right every time ("Use theirs" in five, "Keep mine" in the class log). Once a row of the results list was not there within 7 seconds while three scripts ran together; not seen again. The prompt: HANDOVER, section 4. **Waiting for the tester.**
  Accepted, as before: every send of the coach sets the class to "completed", also when an Admin had set another status.
- [ ] 5. Work the report in, each number compared with the log. A failed new test can be a mistake in the test: look first.
- [ ] 6. Release, only when nothing failed (Bathri's yes for tested work: HANDOVER, top). No engine step. Look at both GitHub copies; `main` forward to this branch; `npm run db:migrate:dry` (only one function: no row, no value), `npm run db:migrate`; push to both; live check; then `main` into `absolute-week`.
- [ ] 7. Tell Bathri, then L4.

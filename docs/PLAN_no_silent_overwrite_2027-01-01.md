# No silent overwriting in the other forms (HANDOVER.md, section 4, point 5 d)

Bathri's yes: 2027-01-01, "yes for all". The student form has it since `20261231259000` (live). This file holds the findings and the progress for the other six. Live only with a yes of its own for that release.

## Where the work is

- **Folder `C:\Users\Bathrinath\Downloads\Clevermate-forms`, branch `forms-no-overwrite`**, made from `main` (`907c19b`) as a second working folder (git worktree). Not in the normal folder: Gemini tests there, and a change of `web/` or `scheduler/` would spoil its run. Not on `main` directly: a release of L3 goes through `main`, and untested forms must not go live with it.
- Packages were installed there once with `npm ci --ignore-scripts` (for the type check only). No `.env` is there, and none belongs there.
- When all is tested: `main` is moved forward to this branch, then merged into `absolute-week`. Then the folder can go: `git worktree remove ../Clevermate-forms`.
- Documents (this file, HANDOVER, DECISIONS) are changed only on `absolute-week`, so that nothing clashes later.
- Migration: `20261231261000_no_silent_overwrite_forms.sql`. One file for all forms, until it is live. `260000` is the view of L3f on the other branch. Either of the two may go live first: `scripts/migrate.ts` remembers the files by name, a lower number is still applied later.

## The rule, the same as in the student form

1. The form sends only what was changed, and for each of these fields what it was when the form got it (`seen`).
2. The database compares under the lock of the row, in the transaction of the save. Different fields: both are kept. The same field, changed by somebody else to another value: nothing is saved, answer 409 `stale` with the values of now (`details.current`).
3. Somebody else set it to the same value, or a Save is repeated after a lost answer: no conflict. So compare values, never `updated_at`.
4. No `seen` (a window opened before the update, an import): saved as before.
5. The form shows both values: "Use theirs" / "Keep mine". Then Save again.

Shared parts, built once: `app_private.form_stale_fields(now, seen, fields)` in the database, `web/src/lib/formChanges.ts`, `web/src/components/FormConflict.tsx`.

## The six forms, one tick box and one commit each, in this order

- [x] **1. Outside tournament results.** *(Written 2027-01-01, `98966d1`; tests not run.)* `records_save(actor, id, fields)` (`20261127000000`) already locks the row and puts only the sent fields on top, so only the comparison is missing. Route `PATCH /api/records/:id` (`web/server/routes/records.ts`), page Records.
- [x] **2. Compensation requests.** *(Written 2027-01-01, `82ab294`; tests not run.)* `compensation_request_update` (`20261214000000`) takes all four values by position: count, times, Sunday, note. It needs a checked one with `seen`; the refusals for cancelled requests and for fewer classes than already given stay. Route `PUT /api/compensation-requests/:id`; form `web/src/features/compensation/RequestDialog.tsx`. "Find classes" saves too.
- [x] **3. Coach rules.** *(Written 2027-01-01, `a29a3f2`; tests not run.)* `coach_rules_save` (`20261222000000`) calls `coach_scheduling_save`, then the two limits. The fields lie in two tables, `coach_scheduling` and `profiles` (exact name, FIDE): lock and compare both. Times through `availability_clean`, other names and daily limits are lists. The coach's own free times (`coach_own_availability_save`) are a second writer of the same row. Form: `CoachRuleForm` in `web/src/features/coaches/CoachRules.tsx`; it sends every field today.
- [x] **3b. The coach's own free times.** *(Written 2027-01-01, `715cead`; tests not run.)* The other writer of the same row: `coach_own_availability_save(p_actor, p_availability)`, route in `web/server/routes/accounts.ts` (about line 726). It has no `seen`, so a page the coach opened before an Admin's change still puts the old hours back. The same comparison under the lock.
- [ ] **4. Accounts. GO ON HERE.** `updateUser` (`web/server/routes/accounts.ts`) reads the account, then writes `profiles` directly: the comparison must be in the database, in one step with the write. Only name, e-mail, phone, availability; role and status are sent only when changed. Afterwards it follows up sign-in and contact, and that must not happen after a conflict. The owner and last-Super-Admin guards answer through the text of the database error: keep these texts. Levels (`saveLevels`) send single add / remove steps: nothing to do.
- [ ] **5. Class logs. The difficult one.** The browser writes `batches` itself (`web/src/lib/storage.ts`, `web/src/lib/classSave.ts`). `saveClassCore` takes "0 rows changed" for "does not exist yet": it inserts, gets `23505`, and then updates without any condition. So a condition on the update alone would still overwrite, and a repeat after a lost answer would be a false conflict (APP-01). Idea: a function with the rights of the caller (`security invoker`), so that row security, column rights and triggers stay as they are. The list of students (`class_log_link_students`) and the topics are two more writes that replace everything: both need `seen`.
- [ ] **6. A batch's student list. Last, because the engine changes.** `BatchesPage.tsx` saves through `engine.saveBatch` to `POST /master/batches`, `save_master_batch` in `scheduler/app/routers/master.py:148`. The check belongs there, inside the write. Release order then: engine, migration, website. "One student, one batch": a saved list also takes students out of other batches.

- [ ] **7. Look at the forms in the stand-in** (`npx tsx scripts/stand-in.ts`, Claude's work, only while Gemini does not test): two windows, the same field, "Use theirs" and "Keep mine", also 390 wide. The student form too: its box is the shared one now.
- [ ] **8. Gemini's test file** (run 16): all web suites of this branch, and the new tests. Two helpers check it first, as always.

For each form, tests in `web/scripts/db/` (written, not run; they go into Gemini's run 16): the same field, different fields, the same value and a repeated Save, no `seen`, a coach is refused.

## Progress

(date, form, commit, what was found)
- **2027-01-01, form 1, `98966d1` (cycle 44).** With the shared parts; the student form uses them too now (its conflict box and `studentChanges.ts` got shorter, the behaviour is the same: run its tests again). New function `records_save_checked`; the link to an academy tournament is saved in the same transaction (before, a refused link came after the save). Category and FIDE details are one piece: one of them changed = all four are compared. Tests: `web/scripts/db/noSilentOverwriteForms.test.ts` (8), `web/server/lib/formChanges.test.ts` (5). Checked only: types, all migrations load, the function saves and answers "stale".
- **Form 2, `82ab294`.** New function `compensation_request_update_checked`: only the sent values, the others stay as they are now. The times and the Sunday override are one piece. Nothing changed = nothing is written (before, each Save wrote an audit row). The route test `compensationRoutes.test.ts` names the new function. 3 new tests.
- **Form 3, `a29a3f2`, `8e88ad7`.** New function `coach_rules_save_checked`: rules, both limits, FIDE and spelling (two tables, both locked). Found while tracing: (1) new **general** times take the preferred ones along, or the check "preferred lies inside general" would not run. Not the other way round: preferred times alone must not bring back older general hours of the form over newer ones of the coach; (2) other spellings and the scheduling name are stored in capitals, so the comparison ignores capitals there, or a repeated Save would be a false conflict. 4 new tests.
- **Form 3b, `715cead` (cycle 45).** New function `coach_own_availability_save_checked`. It compares and answers only the hours, because the same row holds comments and limits a coach must not see. The card "My teaching hours" stays open after a save: it goes on from the hours the server answered, or the second save would be a conflict with the first one. Nothing changed in the card = the hours of now are fetched first. A paused coach and an Admin are still refused (403). 3 new tests.
- **How each form was built, do the next ones the same way:** one pure function "the form's values as they are saved", with the names of the database; `opened` = these values and the record at opening; `changedFields(opened, now, { groups })` at Save; on 409 `stale` the box `FormConflict`, and `settle(theirs, take)` with `startFrom`. Server: `seenFields(body, keys)`. Save is switched off while the box is open.
- **Checked so far:** types, all migrations load, each new function called once (saves, and answers "stale"). **No test ran.** Nobody has looked at the forms in a browser.
- **For tests:** functions in `app_private` cannot be called through `t.service` (refused, seen 2027-01-01); use `t.db.query`. No route and no form is finished before its second writer is looked for: that is how 3b was found.

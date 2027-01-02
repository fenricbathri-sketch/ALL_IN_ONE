# Finish class keeps an Admin's correction (HANDOVER.md, "Exactly what is left", point 1)

**Bathri, 2027-01-02:** "we are always go with the last update […] when the coach request is approved, so when the coach can just see the approved request, it shows only page 12. […] we don't do confusion things." So: no question box here. Contacts: nothing to build, the last save counts as today.

**Example:** the coach sends homework "Page 10"; the Admin corrects it to "Page 12"; the coach sends the waiting request once more, only for the attendance. It must stay "Page 12", for the Admin and for the coach, also after the approval. When the coach changes the homework after that, the coach's text counts (the last update).

**What was wrong (read in the code, 2027-01-02; the first description to Bathri was wrong in one point):** "Edit" on a waiting request already opens with the corrected text. The correction was lost only (a) when the coach's form was already open while the Admin corrected, and (b) when the form opened empty although a request for the same class waited ("Log a class", same date and time; or the list of requests was not loaded yet).

**How it is solved (corrected in cycle 50):** the form sends its whole class log and the names of the details the coach changed since it opened (`sentLog`, `changed`), the server passes both on (`finishLog`). Into a request that still waits the database saves only the changed ones. When none waits any more, because it was **withdrawn** while the form was open, a new class log begins and gets everything the form shows. (The first version sent only the changes: after a withdrawal homework, note and topics would have been lost. Found by reading, before any test.) An older window sends no `changed` and works as before. Attendance (who is ticked) is replaced by each submit, as today. The coach's own list of classes and the Admin's pages read the same class log, so nothing else has to change.

## Where

Folder `C:\Users\Bathrinath\Downloads\Clevermate-forms`, branch **`finish-class-keeps`**, made from `main` (`9b7aa08`), commits `60267d5`, `0a08f70`. **Live since 2027-01-02.** The engine (`scheduler/`) is not touched.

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
- [x] 5. The report of run 18 worked in (2027-01-02, 14:35; each number compared with the log). **Every automatic test passed:** new ones 8 and 4, types, security 77, unit 566, database 186 + 234 + 192 = 612, contrast, build. **Browser:** rows 1, 2, 4 to 10 passed (7 in the second try: the first had picked the same student twice); all six forms passed, both rounds and "Keep mine".
  - Row 3 "not proven" only because the Admin's form "Edit" shows neither the note nor who attended; the Super Admin saw both right. Nothing is open.
  - Row 11 (phone, dark) works; marked **"failed" for one thing only:** the grey hint in the guest field is cut off at "(name or Student" at 390 wide. The same text is live today (`9b7aa08`), not from this change; the field works. Looked at in the picture `11-top.png`. Shorten it some day with another change.
  - Under "strange": 429 (request limit, known), 409 and 400 in the console where the app refuses on purpose.
- [x] 6. **The release (done 2027-01-02, result below).** **Only from `../Clevermate-forms`,** because another chat builds L4 in the folder `Clevermate` (branch `absolute-week`) at the same time. Never switch the branch there, never run `db:migrate` there: it would take unfinished L4 migrations along. Bathri's yes for a release with the cut-off hint: the prompt below, when Bathri sends it. No engine step (`scheduler/` unchanged).
  1. In `../Clevermate-forms`: branch `finish-class-keeps`, `git status --short` empty, `git diff --quiet 0a08f70 -- scheduler web && echo ok`. Look at both GitHub copies (HANDOVER, section 5, step 2, with `finish-class-keeps` instead of `main`): both "ok".
  2. Local `main` forward without a checkout: `git fetch . finish-class-keeps:main` (refuses by itself when it is no fast-forward).
  3. Database, in `../Clevermate-forms/web` (it has no `.env`; the script gets the one of the main folder, never open or print it): `npx tsx --env-file=../../Clevermate/web/.env scripts/migrate.ts --dry-run`. **It must name exactly one new file, `20261231262000_finish_class_keeps_corrections.sql`, and no changed row or value.** Anything else: stop, tell Bathri. Then the same line without `--dry-run`. The automatic check refuses it: do not work around it, tell Bathri.
  4. `npm run build` there; push `main:main` to both copies, the official one first (addresses: HANDOVER, section 5, step 3), never with force.
  5. Live check: the `assets/index-*.js` name on the live page equals `web/dist/assets`, `/api/health` 200, the page opens. Finish class itself needs a class of a published month or "Log a class": with a `zz_test_` class only if it can be taken away again afterwards; otherwise write "seen in the stand-in only".
  6. `main` into `absolute-week` is done by the L4 chat, after one of its own commits: write that here as open.
- [x] 7. Write the result here and tick it. In `HANDOVER.md` change only the lines about Finish class (top, point 1; section 3: last live commit and migration; section 6: newest commit), directly before the commit and with a new look at the file, because the L4 chat writes in it too; do not raise the cycle. Commit by name: `git commit -m "…" -- <files>`. Then tell Bathri: also that Multi-Branch can be synced now.

## Result of the release, 2027-01-02

- **Before:** folder clean, code equal to `0a08f70`; both GitHub copies stood at `9b7aa08`, both "ok". Local `main` moved forward without a checkout.
- **Database:** the dry run named only `20261231262000_finish_class_keeps_corrections.sql`; 3030 rows before and after, no value changed. Applied; a second dry run: "Every migration is already applied".
- **Website:** built, pushed without force to both copies (`9b7aa08` to `0a08f70`), official one first. New version on the live page after about 45 seconds.
- **Live check:** `/api/health` 200; the live page serves `index-C7LB2OxB.js`. The build of point 4 has another name (`index-wfeofyDC.js`), because that folder has no `.env` and so no public Supabase address. Built once more with it, the name is the same as live. For the next release from such a folder, in `web/`: `node --env-file=../../Clevermate/web/.env node_modules/vite/bin/vite.js build --outDir <temporary folder>`, and compare that name.
- **In the browser:** Today opens in the new version, no failed request, no error. The test browser held the old version until its service worker and caches were removed (known).
- **Finish class itself: seen in the stand-in only.** The signed-in account has no Coach role (`/my-classes` is refused, as it should be), and no test class was made on the live site.
- **Open:** `main` into `absolute-week`: the L4 chat, after one of its own commits. Multi-Branch can be synced (HANDOVER, section 6). The folder `../Clevermate-forms` can go. The cut-off hint in the guest field: some day, with another change.

## The prompt for the release (a new session, beside the L4 chat)

```
Model and effort I set: Opus 5.6, high. If you are not running on it, tell me first.
Folder: c:\Users\Bathrinath\Downloads\Clevermate. Only the release of Finish class, nothing else.
Read docs/PLAN_finish_class_2027-01-02.md completely, then HANDOVER.md, sections 2, 5 and 6.
My rules and decisions are in them: follow them, do not ask me again, do nothing twice.

Astra's report (run 18) is finished and worked in: all tests passed. The only "failed" is a hint text that
is cut off on a phone; it is live like that today. I say yes: release it with that.
NEXT STEP: steps 6 and 7 of that plan, in their order, exactly as written.
Another chat builds L4 in the folder Clevermate, branch absolute-week, at the same time: change no code
there, switch no branch there, run no db:migrate there, do not raise the cycle.
ALLOWED: the release from ../Clevermate-forms: one migration (262000), push to both GitHub copies, live check.
ASK ME FIRST: what cannot be undone, and when the dry run shows more than that one migration.

Save the result in the plan file and commit. At the end tell me in simple words: what is live, what is left,
what you need from me.
```

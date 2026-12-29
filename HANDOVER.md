# HANDOVER: Clevermate, from one session to the next

**Cycle 6 · last updated 2026-12-29.** Bathri often deletes the whole chat, so this file is the memory between sessions.
Bathri is the owner of the academy and of this app; the words of the project are explained in CLAUDE.md. This file is never deleted. Every session reads it first and updates it before it stops (section 7).

---

## 1. The prompt for a new session (always the same)

```
Read HANDOVER.md in the Clevermate folder completely, then CLAUDE.md. HANDOVER.md is the only
memory from the last session: I delete the chats.
Do the tasks in HANDOVER.md section 4 yourself, in order, starting with the first one that is
not ticked. Follow the steps written there exactly and leave none out. Follow the rules in section 2.
Test everything yourself, in a real browser through the Playwright MCP; do not give me test steps to do.
Ask me only for things that only I can do.
After each finished task, and always before you stop or the chat gets too long, update HANDOVER.md
for the next cycle as its section 7 says: raise the cycle number, tick what is done, write exactly
where you stopped and what comes next, add a line to the log, and commit it. The next session must
be able to go on from that file alone.
At the end tell me in simple words: what is done, what you tested, what is left, and give me the
prompt for the next session.
```

---

## 2. Rules and permissions

**From Bathri (2026-12-28)**
- The current live data is **demo data for testing**. Claude may add, change and remove records on the live site to test, without asking
  each time. What counts is that everything works properly.
- Claude tests by itself and does not hand test steps back.
- Simple words in every answer.
- Claude may push to both GitHub copies (allowed 2026-12-18) when Bathri asks, or when a task in section 4 says to release.
- One academy only. Multi-Branch is a different project: never edit it, its database or its Railway project from here.

**Still ask first, because it cannot be undone or breaks sign-ins**
- Settings → *Clear all data*, the Force deletes, deleting the owner's account.
- Changing or printing any secret, key, password or PIN. `FAMILY_TOKEN_PEPPER` must **never** change: every family code would stop.
- Deleting or rewriting git history. Never force-push.

**Always**
- If the demo data becomes a real academy's data, the permission above ends. Look before writing: if names look real, ask.
- Test records get names starting with `zz_test_`, and are removed afterwards as far as that works without a Force delete or a PIN; the rest is listed in section 7. Audit rows stay (append-only).
- Never put real names, phones, family codes, keys or PINs in files, tests, commits or this file.
- Never read `.env*`, `.ssh` or credentials. `gh` and `git remote` are blocked. Do not work around a refused command. "The automatic check" in this file is Claude Code's own check of each command.
- A migration goes live only after a dry run; if it would change or remove existing rows in a way the task did not ask for, ask first.
- Live migrations are never edited (all up to `20261231255000`). A fix is a new, later file.
- Leave these untracked files alone, they are not Claude's: `.claude/`, `.vscode/`, `ACADEMY_TEST_PLAN.md`,
  `CLAUDE_CODE_FULL_PROJECT_FIX.md`, `CLAUDE_CODE_LOGICAL_FIXES.md`, `docs/qa/`, root `package-lock.json`. Stage files by name, never `git add -A`.

---

## 3. What is done

State on 2026-12-29: last code commit `dd76f2d`, live. `main` on both GitHub copies: `2e353dd` (only this file is newer than the code). Local `main` has a few more commits of this file, not pushed.

| # | Work | Commit | State |
|---|---|---|---|
| 1 | Family app + family code merged from `origin/family-app`: the same 6 commits, last one `e2ceda6`, no squash | `e2ceda6` | live |
| 2 | Live database: `20261231254000`, `254100`, `254200` applied after a clean dry run (18 new empty tables, no existing row changed) | | live |
| 3 | `FAMILY_TOKEN_PEPPER` set by Bathri in Railway. `/api/family/v1/meta` answers `success: true`; the made-up code `CLEV-AAAA-AAAA` gets 401 | | live |
| 4 | Docs: Clevermate goes first and is the main place for the family server and staff screens | `fffde60`, `9d5fd20`, `a895bf6` | done |
| 5 | "No access" no longer flashes while a page loads (before: 6 of 10 reloads; after: 0 of 13) | `4422cc9` | live |
| 6 | **My coaching** menu for Admin + Coach and Super Admin + Coach: My classes (Finish class, Log a class), My workspace, My students, My schedule, My requests; own classes and students only. Tab titles for the family pages | `cd7a031` | live |
| 7 | Live test of My coaching and the family app (tasks A and B): all passed, three wrong texts found | | done |
| 8 | Those three texts fixed, with a test; migration `20261231255000_account_delete_message.sql` (a message only) | `80bb939` | live |
| 9 | Finish class on a scheduled class tested on the live site as Admin + Coach (task E) | | done |
| 10 | Bug found by it and fixed: **Edit** of a waiting class opened blank (absent student ticked again, homework, note and syllabus empty), and Submit saved that over the real one. It now opens with what was submitted; when that cannot be loaded, Submit is blocked. No migration | `c90869a`, `e205315` | live |
| 11 | Workspace follows the account type (Bathri, 2026-12-29). It already did since row 6; two gaps closed: a coaching switch the database did not save was reported as done, and a plain Admin saw "My requests waiting" on Today with a link they may not open. No migration | `e062ddb` | live |
| 12 | Nothing behind a card may be seen (task H): one shared layer `web/src/components/ui/Overlay.tsx` for every box, full colour, page behind locked; the browser's yes/no boxes became the app's; Back on a phone returns to the old place; the offline message shows above a box. No migration | `251c926`, `dd76f2d` | live |
| 13 | Change role says what happens to classes when coaching stops (task G) | `bb11a17` | live |

**Tests of the last version (`dd76f2d`), all run again on 2026-12-29 (cycle 6), all pass:** type check, 77 offline security checks, 438 unit tests, 526 database tests,
1337 scheduler tests (2 skipped), contrast check. The live page files are identical to the tested build; `/api/health` 200 and the family address answers.
Not run: the live part of `npm run test:security`. Without a server on port 3000 that command ends with an error; that is not a fault of the app.

**Tested on 2026-12-29, the boxes (task H), in a real browser with made-up data (section 5, "Testing without live data"):**
- 18 boxes at 1440 wide in light, 12 at 390 in dark, 5 at 768, and one box in each of the other five looks: full colour, whole window covered, the page not reachable and not moving
  (wheel, keys, finger), same place after closing. Before the change the page behind moved by up to 1127 pixels.
- Two boxes: Escape closes only the top one, typed text stays. Saving, toasts above a box, printing the Dispatch text, the phone menu with Back: all work.
- The "Forgot" card is most likely "Settings PIN needed" (Coaches → Create / Edit account while Settings is locked): the only box of the app with "Forgot PIN?" in it. The PIN screen
  of a locked page is a page, not a box: menu and header stay, no data of the page shows. A browser's own password box cannot be changed by the app.
- **Live site after the release:** Add student at 1440 and 390, search, phone menu: the same result, no new console errors. The "Forgot" card not there, because the Settings lock is off.
- **Not tested:** a real iPhone or Android phone (Safari on iPhone has known faults with locking a page; there is a second guard for it in the code).

**Tested on the live site on 2026-12-28, with `zz_test_` records:**
- **My coaching** as a real Admin + Coach: first sign-in and new password, the menu, all five pages (also at phone width), Log a class,
  "Pending approval", Approve by the Super Admin, the count going up, Withdraw, only its own student and requests. Approving its own request: 403.
- **Family app:** code, sign-in, consent (403 before it), home, profile, attendance, homework, syllabus, events, alerts, leave notice
  (sent twice = one), token refresh, sign out, new code (the old one stops), account deletion and Delete now,
  the web deletion form and closing its request. With the family off, or the app's switch off, sign-in and an open session are refused.
- **Staff side:** answer to a leave notice, a message, an achievement with a picture (preview, publish, take down, delete), app settings.
- **Refused as it should be:** another family's child 404, a student's internal id 404, a staff sign-in on family routes 401, a family token on staff
  routes 401. No admin note and no internal id of a student or coach in 47 answers, and no field for fees (no fee record was made to look for).

**Tested on 2026-12-29 with `zz_test_` records:**
- **Live site, Admin + Coach:** a scheduled class shows in My classes with Finish class; one student unticked; Pending approval; the approver sees
  "1 absent" and the coach's note; approved; the present student +1, the absent one 0 and one open case under Action Center → Absences; no button any
  more after the approval; Cancel of the case; Reverse.
- **The fixed Edit:** the local app (`npm run dev`) with the same test records: opens as submitted, saves a change, and the blocked / Try again case.
- **Super Admin + Coach:** the same path only in the in-memory database (a permanent test). Not on the live site: the automatic check refused to
  give the test account Super Admin rights.
- The class was one row put straight into `class_sessions`, shaped as publishing writes it, because **no month is published** on the live site.
  Publishing itself was not tested there.

**Tested on 2026-12-29, the workspace by account type:**
- **In the browser** (the local app with the new code, the live database, account `zz_test_h8kf8`, its window left open): Admin + Coach has My coaching with
  all five pages. Changed to Admin: the menu went by itself after 40 seconds, the open workspace page closed ("for accounts with the Coach role"), no "My requests waiting" on
  Today. Changed back to Admin + Coach: the menu came back after 6 seconds, with the 5 old classes.
- **By a permanent test** (`web/server/lib/accountTypes.test.ts`, the real route with a stand-in database): new accounts of all five types; Admin ↔ Admin + Coach; Super Admin ↔
  Super Admin + Coach; Admin + Coach ↔ Super Admin + Coach; Coach → Admin; name and coach profile kept, nothing deleted, the published months asked to follow.
- **Not in a browser:** the two Super Admin types. The automatic check did not let Claude give a live test account Super Admin rights. Bathri agreed to it on 2026-12-29: task I3.

**Not tested yet:** tasks I5, I3 and I4 in section 4; Publish on the live site (left to Bathri); real phones; phone notifications.

---

## 4. What to do next, in this order

Mark each task `[x]` with the date and one line of result.

- [x] **A. Test My coaching on the live site.** 2026-12-28: everything works (section 3).
- [x] **B. Test the family app on the live site.** 2026-12-28: everything works (section 3). The switch is off again, as it was.
- [x] **C. Fix what A and B found.** 2026-12-28: three wrong texts, `80bb939`, live and checked again.
- [x] **D. The Multi-Branch sync text** (section 6) was given to Bathri on 2026-12-28. It has grown since: the text in section 6 is the one to run.

- [x] **E. Finish class on a scheduled class.** 2026-12-29: works on the live site as Admin + Coach; one bug found (Edit opened blank) and fixed. Super Admin
  + Coach passed in the in-memory database only (section 3). All undone.
- [x] **F. Release the Edit fix.** 2026-12-29: pushed to both, live; the live page files are identical to the tested build, `/api/health` 200.

- [x] **H. Nothing behind a card may be seen.** 2026-12-29: built, tested, live and looked at again on the live site (section 3, row 12).
- [x] **G. Workspace by account type.** 2026-12-29: text corrected, released to both, live files identical to the tested build, `/api/health` 200. On the live site with `zz_test_h8kf8`:
  Admin + Coach has all five My coaching pages; changed to Admin they went after 29 seconds and the open page closed; changed back they returned after 27 seconds. Undone.

**Asked by Bathri on 2026-12-29: test the rest yourself through the Playwright MCP, on the live site.** Test records `zz_test_`, undo afterwards, write each result here.
- [x] **I1. Edit** of a waiting class. 2026-12-29: passed on the live site at phone size as Admin + Coach: opens with the absent student, topic, homework and note as submitted; a change is saved and
  shows when opened again; Withdraw works. The class was one row put into `class_sessions` (removed again).
- [x] **I6. Phones** in Playwright. 2026-12-29, live site, sign-in, Today and the five My coaching pages, iPhone 13 (Safari engine) and Pixel 7 (Chrome), with touch: nothing too wide, no errors, the menu hides the
  whole page and the page stays in place. A real phone and its notifications (Firebase key) cannot be tested from here.

**Next, in this order. Bathri said yes to I5, I3 and I4 on 2026-12-29. I4 goes last, because it deletes every `zz_test_` account and student.**
- [ ] **I5. The one-time code by e-mail** (family app). The address is in Bathri's prompt, never in this file. Sending is set up (Brevo; Settings → Page locks & PINs → E-mail sending).
  1. Playwright on the live site, signed in as Super Admin. If it is not signed in, ask Bathri to sign in in that window.
  2. Students → Deleted: Restore `zz_test_One`. Mobile app page: make a family `zz_test_Family` with this student and the address as sign-in e-mail; "One-time code" must be on ("when_email"). Write down how the
     settings were, then switch "Families can sign in to the app" on. Make the family code.
  3. Ask Bathri to be ready. Then `POST /api/family/v1/auth/start` with `family_code`: the answer must be `next: "otp"` with a masked address. The code has 6 digits and lives 10 minutes: ask Bathri to read it out.
  4. `POST /api/family/v1/auth/verify` with `challenge_id` and `otp`: first a wrong code (refused), then the right one (a session), then the same one again (refused). `GET /me` with the session works.
  5. Undo: family off, the settings as they were, the address taken out of the family, `zz_test_One` deleted again. No mail came: ask about spam, read the server's answer, look at the sender in Brevo.
- [ ] **I3. My coaching as Super Admin + Coach** on the live site. Bathri agreed that `zz_test_h8kf8` gets Super Admin rights for some minutes.
  1. As the signed-in Super Admin, in Playwright: Coaches → Admins: Reset password and Activate `zz_test_h8kf8`, then Change role to Super Admin + Coach. If the automatic check refuses, stop this task, go on with I4 and
     tell Bathri; no other way round.
  2. Sign in as the test account in a separate window (`browser_tabs` new, with `isolatedContext`), so Bathri's own sign-in stays. Look at the five pages: `/my-classes`, `/workspace`, `/my-students`, `/more/schedule`, `/more/requests`.
  3. Restore `zz_test_One` and `zz_test_Two` (Students → Deleted). Put one class for today into `class_sessions` with both in `class_session_students`: `session_key` `zz_test_i3`, 06:00 to 07:00, `kind` regular, `source` scheduler, `status`
     scheduled, the test account as coach. Finish it with one absent, Edit it (opens as submitted), then Withdraw. Only its own classes, students and requests may show in My coaching.
  4. At once afterwards: role back to Admin + Coach, Deactivate, the class row removed, both students deleted again. Do this also when a step failed.
- [ ] **I4. The live part of `npm run test:security`.** Bathri agreed to all it does on the live database: a temporary Super Admin, `zz_test_` accounts and students deleted for good, their names taken out of the audit rows,
  the curriculum changed and put back, and one try to switch off all Super Admins to prove the database refuses.
  1. First make sure that protection is really there: find the last-Super-Admin guard in the migrations and run its offline database test. No guard or no test: do not run the live part, tell Bathri.
  2. Write down before: number of students, accounts, active Super Admins, curriculum topics. The Settings lock must be off.
  3. `npm run dev` (port 3000 must be free), then `npm run test:security`. The PIN checks are skipped without a PIN: that is fine.
  4. After: the same numbers except the `zz_test_` records, no `zz_test_` left (accounts, students, curriculum), all Super Admins active, the live site works. Stop the server and its Node process.
  5. Bring the list of leftover test records in section 7 up to date.

**Not for Claude:** I2, publish January. Bathri said on 2026-12-29 to leave it. Do not press it; only remind (list below). Looked at that day: there is no unpublish, a published month is never built again, and January
is "Out of date": 383 classes, 40 of 52 students complete, 42 classes missing, 5 old changes to decide. Building it again before publishing is the advice.

**When nothing is open,** a session does only this: ask for new wishes, check that the live site answers, remind Bathri of the list below, update this file. Do not run all tests
again when no code changed since the last run (section 3), and do not make up work. New wishes of Bathri go here as the next tasks.

**Only Bathri can do these, remind them:**
- **Check and publish January** when the plan is right: Schedule → Month plans → Publish & lock. December 2026 and January 2027 are only drafts, so no coach sees a
  scheduled class in My classes and nobody can finish one. December is optional: few days are left, and its past classes would show as "Not submitted".
- Run the sync text (section 6) in the Multi-Branch project. It is up to date now.
- Have the phone app built there with `APP_API_SERVERS=CLEV=https://allinone-production-baff1c39.up.railway.app`.
- Set `FAMILY_FCM_SERVICE_ACCOUNT` (Firebase, the same project as the app) for phone notifications.
- Decide when "Families can sign in to the app" stays on.
- If they want the last test records gone: delete the five class logs with the deletion PIN, and Force delete the rest (list in section 7).
- Know that all four page locks (Contacts, Fees, Records, Settings) are switched off on the live site: every Admin opens these pages without
  a PIN. Fine for demo data; switch them on in Settings → Page locks & PINs before real data comes in.

**Known and accepted, build only if Bathri asks:** no delete button for a family whose last student was deleted for good; no phone notification for a
new achievement.

---

## 5. How things work here

**Release**
1. Commit the work on `main`, files by name. Then test. All in `web/` except the last; run them side by side, because one after another is slow:

   | Check | Command |
   |---|---|
   | Types | `npm run lint` |
   | Security, unit and database tests in one | `npm run test:offline` |
   | the same in parts | `npx tsx scripts/security-offline.ts` · `npx tsx --test server/lib/*.test.ts` · `npx tsx --test --test-concurrency=3 --test-shard=1/3 scripts/db/*.test.ts` (then 2/3, 3/3) |
   | Contrast | `npm run check:contrast` |
   | Build | `npm run build` |
   | Only when a file in `scheduler/` changed | in `scheduler/`: `python -m pytest -q -p no:cacheprovider` (about 30 minutes in one piece: groups of `tests/test_*.py` side by side should be faster, not tried yet) |

2. Look at both GitHub copies before anything goes live: `git fetch origin main`, then `git merge-base --is-ancestor FETCH_HEAD main && echo ok`; the same with
   `git fetch https://github.com/fenricbathri-sketch/ALL_IN_ONE.git main`. No "ok" means somebody else pushed: stop, push nothing, look at the new commits, tell Bathri.
3. A new migration: `npm run db:migrate:dry`, read the report (only the changes you meant), then `npm run db:migrate`. The database goes **before** the code. The next free
   number is `20261231256000`. If `scheduler/` changed too, that goes first of all: push only that commit (`git push https://github.com/fenricbathri-sketch/ALL_IN_ONE.git <commit>:main`), wait for `npm run engine:live -- <commit>`, then migrate, then push the rest.
   Then push without force to both: `git push https://github.com/fenricbathri-sketch/ALL_IN_ONE.git main:main` (official; **a push here deploys the live site**, about 1 minute)
   and `git push origin main:main` (the `Bathri-X` copy, does not deploy).
   The automatic check sometimes refuses the push. Then update and commit this file first, and make the same push once more as the last call of the turn, so Bathri can allow it.
4. Live check: the `assets/index-*.js` name on the live page equals the one in `web/dist/assets`; `/api/health` 200; the changed page works.
   If the live site is broken: `git revert` the bad commit, test, push that, and tell Bathri. Never rewrite history; a migration is put right by a new one.

**Facts**
- Live site: https://allinone-production-baff1c39.up.railway.app (Railway service `ALL_IN_ONE`). The Railway account connected to Claude shows
  only Multi-Branch, so Railway settings of Clevermate are Bathri's to change.
- `npm run dev` (port 3000) uses the **live** database. Family codes cannot be made there: the secret is only on the live site.
- Many reloads in a row bring 429 for a minute, and the first call after a pause can bring 503 while the engine wakes up. Neither is a bug.
- A browser may show the old version once or twice after a release: reload.
- The coach picker in the student form shows only coaches who teach that level.
- The family code routes: `POST /api/family-app/families/:id/code` needs `seen_hint`; without it 409 when a code exists.
- "New class" in the Day Planner reaches the coaches only in a **published** month. In a draft month there are no `class_sessions` at all.
- Opening the Action Center board or Schedule → Changes runs the automatic repairs: a `student_added` of the last 72 hours can get classes. While test
  students are active, open a section directly instead: `/schedule/attention?section=absences`.
- Undo a tested scheduled class in this order: cancel the absence case, remove the class row, then Reverse the attendance. Otherwise Reverse opens a new absence case.
- The workspace menu, its pages and Finish class all follow one thing: the account's coach profile is `active`. "+ Coach" switches it on, a downgrade switches it off; the row is
  never deleted. An open window follows by itself, usually within a minute.
- A downgraded person leaves the Coaches → Current list and is found under Coaches → Admins.
- The owner's own account cannot go through Change role. From the code (not tried): the owner can add coaching to it with Add Coach role in Coaches → Admins.
- Before `npm run dev`: port 3000 must be free. Stopping the task leaves the Node server running; stop that process too.
- In Finish class, a student's name opens the profile; the tick box marks absent.

**Testing without live data:** `createTestDb()` in `web/scripts/db/harness.ts` makes an in-memory database with all migrations. A small local HTTP server
(not in the repository: write it in a temporary folder) that answers Supabase's `/auth/v1/user`, `/rest/v1/rpc/*` and `/rest/v1/<table>` from it lets the real `server.ts` run against it. Set in the
environment: `PORT`, `SUPABASE_URL`, `VITE_SUPABASE_URL`, made-up keys, and `SCHEDULER_URL` to a dead address. Stop everything you started afterwards.

---

## 6. Text for the Multi-Branch project

Up to date on 2026-12-29.

Update the last commit here before giving it to Bathri. Commits that change only documents may be left out of the list.

```
Sync from Clevermate. Its last code commit is dd76f2d (repository fenricbathri-sketch/ALL_IN_ONE).
Read docs/branch/README.md, "The family app", first. Keep this order:
1. Sync normally up to 222bb12 (four older commits are still waiting) and run the tests.
2. Run: git merge -s ours e2ceda6
   Use exactly e2ceda6, never main. This marks Clevermate's 6 family commits as already
   here, because this project has its own copy of the family app.
3. Sync the rest as usual, up to dd76f2d: commits that change only documents, 1 sign-in fix (4422cc9),
   "My coaching" for Admin + Coach and Super Admin + Coach (cd7a031), three corrected
   texts (80bb939), the fix of Edit on a waiting class (c90869a, its test e205315), the workspace by
   account type (e062ddb), one shared full-colour layer behind every box (251c926, dd76f2d) and a text in Change role
   (bb11a17). If this project has boxes of its own, move them onto components/ui/Overlay.tsx; the test
   server/lib/overlays.test.ts names them. The migration 20261231255000 re-creates the whole function account_delete
   to change one message: if this project has its own version, keep it and change only the message. Keep this project's
   branch rules: a person sees only their own classes and students, in their own branches.
4. Keep this project's own FAMILY_TOKEN_PEPPER, and never allow CLEV as an academy code.
Run all tests. Ask me before you change the live database or push to main.
```

---

## 7. How to update this file for the next cycle

Do this after each finished task, and always before stopping:
1. Raise the cycle number and the date at the top, once per session.
2. Section 4: tick what is finished with its result, add what was found or newly asked, and keep the order. The next session starts at the first
   open task. If a task is half done, write exactly where it stopped.
3. Section 3: the new commit on `main`, what is live, which tests ran, and what is not tested. Only facts that were checked.
4. Sections 2, 5 and 6: correct what is no longer true, and put the newest code commit in section 6.
5. Keep it short: when section 3 has more than about 15 rows, move the oldest to `docs/PROGRESS.md`; the same for test notes older than two cycles.
6. Leftover `zz_test_` records on the live site: list them here, or write "none".
7. Commit this file by name. A commit that changes only documents can wait for the next release, because every push to the official copy restarts the live site.
8. Give Bathri the prompt from section 1.

**Leftover test records on the live site:** the inactive account `zz_test_h8kf8` (Admin + Coach; Coaches → Past) and the students CMI1009 and
CMI1010 (`zz_test_One` / `zz_test_Two`, in Students → Deleted). Their four attendance records are reversed, their two absence cases are cancelled, and count for nothing. Delete of the
account is refused by design, because official records stay; only a Force delete removes account and students. Also its six class logs `zz_test_Class A`,
`B`, `C` of 2026-12-28 and `zz_test_Scheduled 1`, `2`, `3` of 2026-12-29 (Coaches → Classes; Delete there needs the deletion PIN) and its six requests (four approved, two withdrawn). No test class is left in the schedule.

## 8. Log

| Cycle | Date | In one line |
|---|---|---|
| 1 | 2026-12-28 | Family app merged and live, "No access" flash fixed, My coaching built and live, all tested off the live data |
| 2 | 2026-12-28 | My coaching and the family app tested on the live site, three wrong texts fixed and live (`80bb939`) |
| 3 | 2026-12-29 | Finish class tested on a scheduled class; Edit of a waiting class fixed and live (`c90869a`) |
| 4 | 2026-12-29 | Workspace by account type checked, two gaps fixed and tested (`e062ddb`), stopped before the release (task G); new wish written down: nothing behind a card may be seen (task H, not started) |
| 5 | 2026-12-29 | Nothing behind a card can be seen (task H) and the Change role text built and tested (`251c926`, `bb11a17`, `dd76f2d`); both released and checked on the live site; nothing open |
| 6 | 2026-12-29 | No task was open; every offline test run again, also database and scheduler, and the live site checked: all fine. No code changed. The last released code read through once more: no bug. A fresh reader checked this file; release steps, permissions and "nothing open" made exact. Then task I: Edit and phone sizes passed on the live site; Bathri said yes to I5, I3 and I4 (next session), and to leave I2 |

# HANDOVER: Clevermate, from one session to the next

**Cycle 4 · last updated 2026-12-29.** Bathri often deletes the whole chat, so this file is the memory between sessions.
It is never deleted. Every session reads it first and updates it before it stops (section 7).

---

## 1. The prompt for a new session (always the same)

```
Read HANDOVER.md in the Clevermate folder completely, then CLAUDE.md. HANDOVER.md is the only
memory from the last session: I delete the chats.
Do the tasks in HANDOVER.md section 4 yourself, in order, starting with the first one that is
not ticked. Follow the steps written there exactly and leave none out. Follow the rules in section 2.
Test everything yourself; do not give me test steps to do. Ask me only for things that only I can do.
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
- One academy only. Multi-Branch is a different project: never edit it, its database or its Railway project from here.

**Still ask first, because it cannot be undone or breaks sign-ins**
- Settings → *Clear all data*, the Force deletes, deleting the owner's account.
- Changing or printing any secret, key, password or PIN. `FAMILY_TOKEN_PEPPER` must **never** change: every family code would stop.
- Deleting or rewriting git history. Never force-push.

**Always**
- If the demo data becomes a real academy's data, the permission above ends. Look before writing: if names look real, ask.
- Test records get names starting with `zz_test_`, and are removed afterwards. Audit rows stay (append-only).
- Never put real names, phones, family codes, keys or PINs in files, tests, commits or this file.
- Never read `.env*`, `.ssh` or credentials. `gh` and `git remote` are blocked. Do not work around a refused command.
- Live migrations are never edited (all up to `20261231255000`). A fix is a new, later file.
- Leave these untracked files alone, they are not Claude's: `.claude/`, `.vscode/`, `ACADEMY_TEST_PLAN.md`,
  `CLAUDE_CODE_FULL_PROJECT_FIX.md`, `CLAUDE_CODE_LOGICAL_FIXES.md`, `docs/qa/`, root `package-lock.json`. Stage files by name, never `git add -A`.

---

## 3. What is done

State on 2026-12-29: `main` = `398bce0` on both GitHub copies and on the live site. Local `main` is ahead with `e062ddb` (row 11) and documents:
**not pushed, not live** (task G).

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
| 11 | Workspace follows the account type (Bathri, 2026-12-29). It already did since row 6; two gaps closed: a coaching switch the database did not save was reported as done, and a plain Admin saw "My requests waiting" on Today with a link they may not open. No migration | `e062ddb` | **not pushed, not live** |

**Tests of the last version (2026-12-29):** type check, build, 77 security checks, 434 unit tests, 526 database tests: all pass on `e062ddb`. In an earlier
run one database test file (`timeprefs`) crashed inside Node itself while the parts ran side by side; alone it passed 5 of 5. The scheduler tests were not run, because no
scheduler file changed.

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
- **Not in a browser:** the two Super Admin types. The automatic check does not let Claude give a live test account Super Admin rights. Do not try again.

**Not tested yet:** clicking through the fixed Edit on the live site itself (the same code passed in the local app on the same database); My coaching as Super Admin + Coach on the live site; Publish on the live site; the one-time
code by e-mail (it needs a real mailbox); real phones; phone notifications.

---

## 4. What to do next, in this order

Mark each task `[x]` with the date and one line of result.

- [x] **A. Test My coaching on the live site.** 2026-12-28: everything works (section 3).
- [x] **B. Test the family app on the live site.** 2026-12-28: everything works (section 3). The switch is off again, as it was.
- [x] **C. Fix what A and B found.** 2026-12-28: three wrong texts, `80bb939`, live and checked again.
- [x] **D. The Multi-Branch sync text** (section 6) is up to date and was given to Bathri on 2026-12-28.

- [x] **E. Finish class on a scheduled class.** 2026-12-29: works on the live site as Admin + Coach; one bug found (Edit opened blank) and fixed. Super Admin
  + Coach passed in the in-memory database only (section 3). All undone.
- [x] **F. Release the Edit fix.** 2026-12-29: pushed to both, live; the live page files are identical to the tested build, `/api/health` 200.

- [ ] **H. Nothing behind a card may be seen (do this one first; task G, step 2 then releases both together).**
  **What Bathri saw (2026-12-29):** they used "Forgot" (mail / PIN); a card came up in the middle of the screen, and the page behind was visible through and around it, also
  while moving the card or page from top to bottom. **What Bathri wants:** whatever opens above the screen (a card, a PIN or passcode box, a mail box, a form, a confirmation, a side panel,
  the search, the phone menu), nothing of the page behind can be seen: not through it, not around it, not while scrolling. It must be so everywhere, and break nothing.
  **Read in the code, not tried yet:**
  - The layer behind a card is see-through: `--cm-overlay` in `web/src/styles/tokens.css` (light, line 150: 45% dark; dark mode, line 318: 60% dark), used as `bg-overlay`. The cards
    themselves are `bg-surface`; check in every look that this is a full colour.
  - Nothing stops the page behind from scrolling while a card is open (no scroll lock anywhere in `web/src`).
  - The boxes: `Modal` and `Drawer` in `web/src/components/ui/Modal.tsx` (most of the app); with their own layer: `components/admin/AccountModals.tsx`, `components/BatchModal.tsx`,
    `components/HistorySearchModal.tsx`, `features/search/GlobalSearch.tsx`, `features/schedule/DispatchDialog.tsx`, the phone menu in `app/AppShell.tsx`. Small pop-ups that belong to a button
    (`ClassMarkers.tsx`, menus, tooltips, toasts) stay small, but must have a full colour. `TopicPicker.tsx` line 295 uses `bg-overlay` only as a hover colour: give it another token.
  - "Forgot" places: `components/ui/LockedScreen.tsx` ("Forgot PIN?"), `features/settings/OwnerPinForgot.tsx`, `pages/PinResetPage.tsx`, the sign-in page.
  - `Modal` and `Drawer` are drawn inside the page, not in `document.body`: inside a parent with `transform`, `filter` or `backdrop-filter` a `fixed` box covers only that parent. Check it.
  **Steps, in this order:**
  1. **See it first.** Find the exact "Forgot" card of Bathri and take a picture before any change. If it turns out to be the browser's own box (password manager), say so: the app cannot
     change that one. Search all of `web/src` for other boxes (`fixed inset-0`, `role="dialog"`, `aria-modal`, `createPortal`, `window.confirm`, `window.prompt`) and make the full list.
  2. **Fix it in one place, not page by page:** one shared backdrop that every box above uses, with a full, not see-through colour from a new token (light, dark and every look). No blur or
     lighter shade instead: Bathri wants nothing visible. Draw the boxes in `document.body` if step 1 shows they can be cut off by a parent.
  3. **Lock the page behind** while any box is open: it does not scroll by wheel, touch or keyboard, and it returns to the same place after closing. With two boxes open (a student panel over a
     form) the lock stays until the last one closes, and only the top one is seen. No jump of the page when the scroll bar goes. Long cards still scroll inside.
  4. **Keep what works:** Escape closes only the top box, a click outside closes where it did before, the focus goes in and comes back, typed text is not lost, z-order, toasts stay readable
     above the box, printing. Phone: the card with the keyboard open, the safe area.
  5. **Test and verify with the Playwright MCP** (real browser, before and after pictures). Sizes 1440×900, 768×1024 and 390×844; light, dark and the other looks. At least: the "Forgot" card,
     a page's PIN box, Settings PIN, add / edit student, student panel over a form, Finish class, Change role, a delete confirmation, New class, Dispatch, search (Ctrl K), the phone menu.
     For each: a picture; the backdrop's computed colour has alpha 1 and opacity 1; it covers the whole window; `document.elementFromPoint` at the four corners and the edges gives the
     box or its backdrop, never the page; after wheel and touch scrolling the page behind has not moved; after closing it is at the same place and scrolls again; no new console errors.
     Never send a real mail or save a changed PIN in this test: open the card, look, close it. Changing or printing a PIN is not allowed (section 2). If the Playwright browser says "already in
     use", do not stop a browser you did not start: use its isolated tab, else the chrome-devtools MCP, and say so. Off the live data: the stand-in backend; the local app uses the live database.
  6. Add a permanent test that fails when a box brings its own see-through layer or does not use the shared backdrop. Run lint, `npm run check:contrast`, security, unit tests and build
     (database tests are not needed if no database file changed). Note it in `docs/DECISIONS.md` and `docs/PROGRESS.md`, commit by name, tick H. Then go on with task G.
  7. After the release in task G: look at the "Forgot" card, one form and the phone menu once more on the live site.

- [ ] **G. Workspace by account type: finish and release.** Bathri's rule: Coach, Admin + Coach and Super Admin + Coach have the workspace; a plain Admin or Super Admin does
  not. Promoting gives it, downgrading takes it away. The name, past classes and past attendance stay; only the present and coming things change.
  **Built, tested and committed as `e062ddb`; stopped here because Bathri asked to stop.** What is left, in this order:
  1. Small text, `web/src/components/admin/AccountModals.tsx`, the yellow box of Change role: it says "Their classes, students and password are not changed" also for a
     downgrade. When coaching stops, say instead that past classes and attendance stay and that coming classes will need a new coach (Action Center). Run lint, unit tests and build
     (no database file is touched, so the database tests of `e062ddb` still count), commit.
  2. Release: section 5, step 3 (check both remotes are behind, push both). No migration. If the push is refused, end the turn with that call so Bathri can allow it.
  3. Live check: section 5, step 4. Then once on the live site with `zz_test_h8kf8`: Coaches → All coaches → Edit account → Active, Reset password, sign in in a separate
     browser window, see My coaching; Change role to Admin → it goes; back to Admin + Coach (Admins tab) → it returns. Only these two types.
  4. Undo: reset its password to a random one, set the account Inactive (it must end as Admin + Coach, inactive, as in section 7).
  5. Put the last pushed commit and this work into section 6, tick G here, update sections 3, 7 and 8, commit.

After H and G nothing is open. If Bathri has no new wish, say so and remind them of the list below. New wishes of Bathri go here as the next tasks.

**Only Bathri can do these, remind them:**
- **Check and publish January** when the plan is right: Schedule → Month plans → Publish & lock. Both months are only drafts, so no coach sees a
  scheduled class in My classes and nobody can finish one. December is optional: few days are left, and its past classes would show as "Not submitted".
- Run the sync text in the Multi-Branch project (after tasks H and G, so it is done once).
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
1. In `web/`: `npm run lint`, `npm run test:offline`, `npm run build`. Scheduler files changed: also the scheduler tests.
   These are slow one after another. Run lint, security, unit tests, build, and the database tests in parts (`--test-shard=1/3` and so on) side by side.
2. A new migration: `npm run db:migrate:dry`, read the report, then `npm run db:migrate`. The database goes **before** the code. The next free
   number is `20261231256000`.
3. Commit on `main`. Fetch, check with `git merge-base --is-ancestor` that both remotes are behind, then push without force to both:
   `git push https://github.com/fenricbathri-sketch/ALL_IN_ONE.git main:main` (official; **a push here deploys the live site**, about 1 minute)
   and `git push origin main:main` (the `Bathri-X` copy, does not deploy).
   The automatic check sometimes refuses the push. Then end the turn with that call as the last one, so Bathri can allow it.
4. Live check: the `assets/index-*.js` name on the live page equals the one in `web/dist/assets`; `/api/health` 200; the changed page works.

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
that answers Supabase's `/auth/v1/user`, `/rest/v1/rpc/*` and `/rest/v1/<table>` from it lets the real `server.ts` run against it. Set in the
environment: `PORT`, `SUPABASE_URL`, `VITE_SUPABASE_URL`, made-up keys, and `SCHEDULER_URL` to a dead address. Stop everything you started afterwards.

---

## 6. Text for the Multi-Branch project

**Not up to date until tasks H and G are done:** the workspace commit and the card commit are missing in it.

Update the last commit here before giving it to Bathri. Commits that change only documents may be left out of the list.

```
Sync from Clevermate. Its main is now e205315 (repository fenricbathri-sketch/ALL_IN_ONE).
Read docs/branch/README.md, "The family app", first. Keep this order:
1. Sync normally up to 222bb12 (four older commits are still waiting) and run the tests.
2. Run: git merge -s ours e2ceda6
   Use exactly e2ceda6, never main. This marks Clevermate's 6 family commits as already
   here, because this project has its own copy of the family app.
3. Sync the rest as usual, up to e205315: 4 docs commits, 1 sign-in fix (4422cc9),
   "My coaching" for Admin + Coach and Super Admin + Coach (cd7a031), three corrected
   texts (80bb939), and the fix of Edit on a waiting class (c90869a, its test e205315). Its migration 20261231255000 re-creates the whole function account_delete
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
4. Sections 2, 5 and 6: correct what is no longer true, and put the newest commit in section 6.
5. Keep it short: when section 3 has more than about 15 rows, move the oldest to `docs/PROGRESS.md`.
6. Leftover `zz_test_` records on the live site: list them here, or write "none".
7. Commit this file by name. A commit that changes only documents can wait for the next release, because every push restarts the live site.
8. Give Bathri the prompt from section 1.

**Leftover test records on the live site:** the inactive account `zz_test_h8kf8` (Admin + Coach; Coaches → Past) and the students CMI1009 and
CMI1010 (`zz_test_One` / `zz_test_Two`, in Students → Deleted). Their four attendance records are reversed, their two absence cases are cancelled, and count for nothing. Delete of the
account is refused by design, because official records stay; only a Force delete removes account and students. Also its five class logs `zz_test_Class A`,
`B`, `C` of 2026-12-28 and `zz_test_Scheduled 1`, `2` of 2026-12-29 (Coaches → Classes; Delete there needs the deletion PIN) and its five requests (four approved, one withdrawn). No test class is left in the schedule.

## 8. Log

| Cycle | Date | In one line |
|---|---|---|
| 1 | 2026-12-28 | Family app merged and live, "No access" flash fixed, My coaching built and live, all tested off the live data |
| 2 | 2026-12-28 | My coaching and the family app tested on the live site, three wrong texts fixed and live (`80bb939`) |
| 3 | 2026-12-29 | Finish class tested on a scheduled class; Edit of a waiting class fixed and live (`c90869a`) |
| 4 | 2026-12-29 | Workspace by account type checked, two gaps fixed and tested (`e062ddb`), stopped before the release (task G); new wish written down: nothing behind a card may be seen (task H, not started) |

# HANDOVER: Clevermate, from one session to the next

**Cycle 2 · last updated 2026-12-28.** Bathri often deletes the whole chat, so this file is the memory between sessions.
It is never deleted. Every session reads it first and updates it before it stops (section 7).

---

## 1. The prompt for a new session (always the same)

```
Read HANDOVER.md in the Clevermate folder completely, then CLAUDE.md. Do the tasks in
HANDOVER.md section 4 yourself, in order, starting with the first one that is not done.
Follow its rules in section 2. Test everything yourself; do not give me test steps to do.
Ask me only for things that only I can do.
After each finished task, update HANDOVER.md. Before you stop, or before the chat gets
too long, bring HANDOVER.md fully up to date for the next session as section 7 says.
At the end tell me in simple words: what is done, what you tested, what is left, and give
me the prompt for the next session.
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

State on 2026-12-28: `main` = `80bb939` on both GitHub copies and on the live site. This file is in a later commit that changes documents only and is not pushed yet.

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

**Tests of the last version:** type check, build, 77 security checks, 425 unit tests, 525 database tests: all pass. The scheduler tests were
not run, because no scheduler file changed. The live page files are identical to the tested build.

**Tested on the live site on 2026-12-28, with `zz_test_` records:**
- **My coaching** as a real Admin + Coach: first sign-in and new password, the menu, all five pages (also at phone width), Log a class,
  "Pending approval", Approve by the Super Admin, the count going up, Withdraw, only its own student and requests. Approving its own request: 403.
- **Family app:** code, sign-in, consent (403 before it), home, profile, attendance, homework, syllabus, events, alerts, leave notice
  (sent twice = one), token refresh, sign out, new code (the old one stops), account deletion and Delete now,
  the web deletion form and closing its request. With the family off, or the app's switch off, sign-in and an open session are refused.
- **Staff side:** answer to a leave notice, a message, an achievement with a picture (preview, publish, take down, delete), app settings.
- **Refused as it should be:** another family's child 404, a student's internal id 404, a staff sign-in on family routes 401, a family token on staff
  routes 401. No admin note and no internal id of a student or coach in 47 answers, and no field for fees (no fee record was made to look for).

**Not tested yet:** Finish class on a *scheduled* class on the live site (task E); My coaching as Super Admin + Coach on the live site; the one-time
code by e-mail (it needs a real mailbox); real phones; phone notifications.

---

## 4. What to do next, in this order

Mark each task `[x]` with the date and one line of result.

- [x] **A. Test My coaching on the live site.** 2026-12-28: everything works (section 3).
- [x] **B. Test the family app on the live site.** 2026-12-28: everything works (section 3). The switch is off again, as it was.
- [x] **C. Fix what A and B found.** 2026-12-28: three wrong texts, `80bb939`, live and checked again.
- [x] **D. The Multi-Branch sync text** (section 6) is up to date and was given to Bathri on 2026-12-28.

- [ ] **E. Finish class on a scheduled class, on the live site.** Log a class is tested there; a class from the schedule only off the live data. It needs a
  published class for a `zz_test_` coach without disturbing the real month: find the smallest safe way first (for example one manual class on a
  free day), check Finish class with one student unticked, approve, then undo all of it. Do the same once as Super Admin + Coach.

New wishes of Bathri go here as the next tasks.

**Only Bathri can do these, remind them:**
- Run the sync text in the Multi-Branch project.
- Have the phone app built there with `APP_API_SERVERS=CLEV=https://allinone-production-baff1c39.up.railway.app`.
- Set `FAMILY_FCM_SERVICE_ACCOUNT` (Firebase, the same project as the app) for phone notifications.
- Decide when "Families can sign in to the app" stays on.
- If they want the last test records gone: delete the three class logs with the deletion PIN, and Force delete the rest (list in section 7).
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
- In Finish class, a student's name opens the profile; the tick box marks absent.

**Testing without live data:** `createTestDb()` in `web/scripts/db/harness.ts` makes an in-memory database with all migrations. A small local HTTP server
that answers Supabase's `/auth/v1/user`, `/rest/v1/rpc/*` and `/rest/v1/<table>` from it lets the real `server.ts` run against it. Set in the
environment: `PORT`, `SUPABASE_URL`, `VITE_SUPABASE_URL`, made-up keys, and `SCHEDULER_URL` to a dead address. Stop everything you started afterwards.

---

## 6. Text for the Multi-Branch project

Update the last commit here before giving it to Bathri. Commits that change only documents may be left out of the list.

```
Sync from Clevermate. Its main is now 80bb939 (repository fenricbathri-sketch/ALL_IN_ONE).
Read docs/branch/README.md, "The family app", first. Keep this order:
1. Sync normally up to 222bb12 (four older commits are still waiting) and run the tests.
2. Run: git merge -s ours e2ceda6
   Use exactly e2ceda6, never main. This marks Clevermate's 6 family commits as already
   here, because this project has its own copy of the family app.
3. Sync the rest as usual, up to 80bb939: 4 docs commits, 1 sign-in fix (4422cc9),
   "My coaching" for Admin + Coach and Super Admin + Coach (cd7a031), and three corrected
   texts (80bb939). Its migration 20261231255000 re-creates the whole function account_delete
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
CMI1010 (`zz_test_One` / `zz_test_Two`, in Students → Deleted). Their two attendance records are reversed and count for nothing. Delete of the
account is refused by design, because official records stay; only a Force delete removes account and students. Also its three class logs `zz_test_Class A`,
`B`, `C` of 2026-12-28 (Coaches → Classes; Delete there needs the deletion PIN) and its three requests (two approved, one withdrawn).

## 8. Log

| Cycle | Date | In one line |
|---|---|---|
| 1 | 2026-12-28 | Family app merged and live, "No access" flash fixed, My coaching built and live, all tested off the live data |
| 2 | 2026-12-28 | My coaching and the family app tested on the live site, three wrong texts fixed and live (`80bb939`) |

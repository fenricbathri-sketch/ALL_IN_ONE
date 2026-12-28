# HANDOVER: Clevermate, from one session to the next

**Cycle 1 · last updated 2026-12-28.** Bathri often deletes the whole chat, so this file is the memory between sessions.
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
- Live migrations are never edited (all up to `20261231254200`). A fix is a new, later file.
- Leave these untracked files alone, they are not Claude's: `.claude/`, `.vscode/`, `ACADEMY_TEST_PLAN.md`,
  `CLAUDE_CODE_FULL_PROJECT_FIX.md`, `CLAUDE_CODE_LOGICAL_FIXES.md`, `docs/qa/`, root `package-lock.json`. Stage files by name, never `git add -A`.

---

## 3. What is done

State on 2026-12-28: `main` = `cd7a031` on both GitHub copies and on the live site. This file is in a later commit that changes documents only.

| # | Work | Commit | State |
|---|---|---|---|
| 1 | Family app + family code merged from `origin/family-app`: the same 6 commits, last one `e2ceda6`, no squash | `e2ceda6` | live |
| 2 | Live database: `20261231254000`, `254100`, `254200` applied after a clean dry run (18 new empty tables, no existing row changed) | | live |
| 3 | `FAMILY_TOKEN_PEPPER` set by Bathri in Railway. `/api/family/v1/meta` answers `success: true`; the made-up code `CLEV-AAAA-AAAA` gets 401 | | live |
| 4 | Docs: Clevermate goes first and is the main place for the family server and staff screens | `fffde60`, `9d5fd20`, `a895bf6` | done |
| 5 | "No access" no longer flashes while a page loads (before: 6 of 10 reloads; after: 0 of 13) | `4422cc9` | live |
| 6 | **My coaching** menu for Admin + Coach and Super Admin + Coach: My classes (Finish class, Log a class), My workspace, My students, My schedule, My requests; own classes and students only. Tab titles for the family pages | `cd7a031` | live |

**Tests of the last version:** type check, build, 77 security checks, 425 unit tests, 524 database tests: all pass. The scheduler tests were
not run, because no scheduler file changed.

**My coaching, whole path** (real server, throw-away database with the real migrations, made-up people): finish, log a class, withdraw, untick an
absent student, My students, My requests, approval and the count (1 of 12) all work. Another coach's class: refused (404). Approving without being
an approver: refused (403).

**Not tested yet:** My coaching with a real sign-in on the live site; the Approve button after such a request; a real family code and family sign-in
on the live site; saving in Family notices and Academy achievements on the live site; real phones; phone notifications.

---

## 4. What to do next, in this order

Mark each task `[x]` with the date and one line of result.

- [ ] **A. Test My coaching on the live site.**
  1. Open the live site in the Playwright browser. On 2026-12-28 it was signed in as a Super Admin **without** the Coach role. If it is signed
     out, ask Bathri to sign in in that window; never ask for the password in the chat.
  2. In Coaches, make a temporary `zz_test_` account with the role Admin + Coach, and a temporary `zz_test_` student for that coach.
  3. Sign in as that account in a separate browser context. Check: the My coaching menu; Log a class with the test student; Submit;
     "Pending approval"; My students shows only the test student; My requests shows only its own.
  4. As the Super Admin, click **Approve** in Approvals. Check "Approved" and the student's count.
  5. Submit and withdraw one more.
  6. Clean up: reverse the test attendance, then remove the test student and account by the normal way in the app. If that needs a PIN,
     ask Bathri to type it, or leave the record inactive and write it here.
- [ ] **B. Test the family app on the live site.**
  1. With a `zz_test_` student: Records → Mobile app → Make family code. Never write the code in a file or in the chat.
  2. Turn on App settings → "Families can sign in to the app" (it is off). Remember its state first.
  3. Call the app's own routes (`docs/features/16_family_app.md`, list in `docs/SECURITY_MATRIX.md`): start, verify if asked, home, the child's
     profile, attendance, homework, leave notice, refresh, sign out. Check that another student's id is refused, and that no fee, admin note or
     internal id is in any answer.
  4. Staff side: answer the leave notice, send one message, and write, preview, publish and take down one achievement. A message and a
     post for everybody reach every family, so do this only while no real family is signed in.
  5. Clean up, and set the switch back as it was. Leaving it on is Bathri's decision.
- [ ] **C. Fix whatever A and B find.** Find the real cause, add a test, run all checks, release (section 5), test again on the live site.
- [ ] **D. Give Bathri the Multi-Branch sync text** (section 6), with the newest commit in it. The sync itself runs in the Multi-Branch project.

**Only Bathri can do these, remind them:**
- Run the sync text in the Multi-Branch project.
- Have the phone app built there with `APP_API_SERVERS=CLEV=https://allinone-production-baff1c39.up.railway.app`.
- Set `FAMILY_FCM_SERVICE_ACCOUNT` (Firebase, the same project as the app) for phone notifications.
- Decide when "Families can sign in to the app" stays on.

**Known and accepted, build only if Bathri asks:** no delete button for a family whose last student was deleted for good; no phone notification for a
new achievement.

---

## 5. How things work here

**Release**
1. In `web/`: `npm run lint`, `npm run test:offline`, `npm run build`. Scheduler files changed: also the scheduler tests.
   These are slow one after another. Run lint, security, unit tests, build, and the database tests in parts (`--test-shard=1/3` and so on) side by side.
2. A new migration: `npm run db:migrate:dry`, read the report, then `npm run db:migrate`. The database goes **before** the code. The next free
   number is `20261231255000`.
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
- In Finish class, a student's name opens the profile; the tick box marks absent.

**Testing without live data:** `createTestDb()` in `web/scripts/db/harness.ts` makes an in-memory database with all migrations. A small local HTTP server
that answers Supabase's `/auth/v1/user`, `/rest/v1/rpc/*` and `/rest/v1/<table>` from it lets the real `server.ts` run against it. Set in the
environment: `PORT`, `SUPABASE_URL`, `VITE_SUPABASE_URL`, made-up keys, and `SCHEDULER_URL` to a dead address. Stop everything you started afterwards.

---

## 6. Text for the Multi-Branch project

Update the last commit here before giving it to Bathri. Commits that change only documents may be left out of the list.

```
Sync from Clevermate. Its main is now cd7a031 (repository fenricbathri-sketch/ALL_IN_ONE).
Read docs/branch/README.md, "The family app", first. Keep this order:
1. Sync normally up to 222bb12 (four older commits are still waiting) and run the tests.
2. Run: git merge -s ours e2ceda6
   Use exactly e2ceda6, never main. This marks Clevermate's 6 family commits as already
   here, because this project has its own copy of the family app.
3. Sync the rest as usual, up to cd7a031: 3 docs commits, 1 sign-in fix (4422cc9) and
   "My coaching" for Admin + Coach and Super Admin + Coach (cd7a031). Keep this project's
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

**Leftover test records on the live site:** none.

## 8. Log

| Cycle | Date | In one line |
|---|---|---|
| 1 | 2026-12-28 | Family app merged and live, "No access" flash fixed, My coaching built and live, all tested off the live data |

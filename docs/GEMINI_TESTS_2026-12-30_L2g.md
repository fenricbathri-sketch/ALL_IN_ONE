# Test run 3 for Gemini, 2026-12-30: the tab "Absolute Schedule" (L2g)

You test a new, unreleased page of the Clevermate app and write one report. You repair nothing. Everything you need is in this file.
Most of these tests have never run before: failures are expected and are useful results.

- **Folder:** `C:\Users\Bathrinath\Downloads\Clevermate` (Windows 11). Use **Git Bash** for all commands.
- **Branch:** `absolute-week`. Do not switch it.
- **Your report:** a new file, `docs/fixes/GEMINI_REPORT_2026-12-30_L2g.md`, in the form of section 9. Write each result into it **right after the step**. Leave the two older reports as they are.
- **Time:** never stop a step because it is quiet; the longest wait of each step is given.
- **You need a browser** for sections 7 and 8. If you cannot use one, do sections 4 to 6, write "not run: no browser" for the rest, and tell Bathri.

## 1. What is tested

The Absolute Schedule gives every student one fixed week. The app **searches** this week by itself and shows it as a coloured table (the *heatmap*: start times down, seven days across). The week it found is called a *proposal*. When a student, a coach or a setting changes, the proposal is out of date, and every open window must notice it and search again **by itself**, without a click.

| Part | Files |
|---|---|
| The page | `web/src/features/weeklyPlan/` |
| How often a window asks for changes (every 10 seconds while it is used) | `web/src/lib/useLiveVersion.ts` |
| The tables and the *fingerprint*, a value that changes only when something changes that can change a weekly time | `web/supabase/migrations/20261231257000_weekly_plan.sql`, `20261231258000_weekly_plan_routes.sql` |
| The *stand-in*: the whole app on this computer with made-up people, without the internet | `web/scripts/stand-in.ts` |

All data is made up. No real database and no internet is used.

## 2. Rules (no exceptions)

1. **Change no file of the repository** except your report. No repair, also not a small or obvious one. Do not edit a test to make it pass.
2. Never run `git commit`, `push`, `checkout`, `switch`, `reset`, `restore`, `stash`, `clean` or `pull`. `git status`, `git log`, `git diff` are fine.
3. Touch no real database: no `npm run dev`, `db:migrate`, `db:migrate:dry`, `test:security`, `repair:engine-sync`, `check:integrity`. In the browser open only `http://localhost:3300` and `http://127.0.0.1:3301`, never the live site.
4. Do not open `.env` files, `.ssh`, or anything in `legacy/`.
5. **One step after the other, never two at the same time.** This computer runs out of memory otherwise.
6. Temporary files only in `$T` (section 3), never in the repository.
7. When a test fails: run its file once more. Fails again: write the full name of each failed test and its error (expected / actual, at most 40 lines each) into the report, then go on with the next step.

## 3. Before you start

```bash
cd /c/Users/Bathrinath/Downloads/Clevermate
export T="$TEMP/clevermate-gemini-1230-L2g"; mkdir -p "$T"
git branch --show-current
git merge-base --is-ancestor 55942de HEAD && git diff --quiet 55942de -- web scheduler && echo "code is right"
git status --short web scheduler
df -h /c | tail -1
python -c "import psutil; v=psutil.virtual_memory(); print(round(v.available/2**30,1), 'GB memory free')"
netstat -ano | grep LISTEN | grep -E ":330[01] "
cd web
```

| Must be | If not |
|---|---|
| branch `absolute-week` | stop, write it into the report |
| the line `code is right` | stop, write down `git log -3 --oneline` |
| `git status` prints nothing | stop, write down what it prints |
| at least 2 GB free on `C:` and 4 GB memory free | ask Bathri to free space or to close old Claude chats and browser windows, then go on |
| `netstat` prints nothing | something uses port 3300 or 3301: stop and ask Bathri |

All commands below run in the folder `web`. Copy each line completely: the exit code is only right when it is printed in the same line. **0 = passed.** In a new terminal, set `T` again and go into `web`.

## 4. Step 1: types, security registry, contrast (longest wait 10 minutes)

```bash
npm run lint 2>&1 | tee "$T/lint.log"; echo "exit code: ${PIPESTATUS[0]}"
npx tsx scripts/security-offline.ts 2>&1 | tee "$T/security.log"; echo "exit code: ${PIPESTATUS[0]}"
npm run check:contrast 2>&1 | tee "$T/contrast.log"; echo "exit code: ${PIPESTATUS[0]}"
```

- The first prints no line with `error`. The second checks that every address of the app has a guard. The third checks that all text is readable in every look, light and dark, with the colours of the heatmap. Write down the last line of each, and every line that says something failed.

## 5. Step 2: the unit tests (longest wait 5 minutes each)

```bash
npx tsx --test server/lib/weeklyPlanPage.test.ts 2>&1 | tee "$T/page.log"; echo "exit code: ${PIPESTATUS[0]}"
npx tsx --test server/lib/weeklyPlanShared.test.ts 2>&1 | tee "$T/shared.log"; echo "exit code: ${PIPESTATUS[0]}"
npx tsx --test server/lib/weeklyPlan.test.ts 2>&1 | tee "$T/numbers.log"; echo "exit code: ${PIPESTATUS[0]}"
npx tsx --test server/lib/weeklyPlanRoutes.test.ts 2>&1 | tee "$T/routes.log"; echo "exit code: ${PIPESTATUS[0]}"
npx tsx --test server/lib/fixedValues.test.ts server/lib/overlays.test.ts server/lib/contrast.test.ts 2>&1 | tee "$T/neighbours.log"; echo "exit code: ${PIPESTATUS[0]}"
```

- Must come out: `fail 0` in all five, with 15, 4, 16, 25 and 11 tests.
- `weeklyPlanShared` loads files that belong to the browser. If one cannot be loaded (for example `window is not defined`, `import.meta.env`, `Cannot find module`), that is a limit of the test and not a mistake of the app: write the message down under Skipped, with "not proven", not under Failed. What it should prove is looked at again in section 8, points A and E.

## 6. Step 3: the database tests (longest wait 20 minutes each)

```bash
npx tsx --test scripts/db/weeklyPlan.test.ts 2>&1 | tee "$T/plan.log"; echo "exit code: ${PIPESTATUS[0]}"
npx tsx --test scripts/db/weeklyPlanInput.test.ts 2>&1 | tee "$T/input.log"; echo "exit code: ${PIPESTATUS[0]}"
npx tsx --test scripts/db/roles.test.ts 2>&1 | tee "$T/roles.log"; echo "exit code: ${PIPESTATUS[0]}"
npx tsx --test scripts/db/purge.test.ts 2>&1 | tee "$T/purge.log"; echo "exit code: ${PIPESTATUS[0]}"
npx tsx --test scripts/db/demo.test.ts 2>&1 | tee "$T/demo.log"; echo "exit code: ${PIPESTATUS[0]}"
```

- Must come out: `fail 0` in all five; 13 tests in the first, 8 in the second.
- For `roles`, `purge` and `demo` write down the numbers after `tests`, `pass` and `skipped`. 0 tests = failed; skipped tests = "not proven".
- `Migration … failed` means a new database file is wrong: copy the whole message and name it at the top of the report.
- The second one prints `fingerprint of … students: … ms`. **Write this line into the report.** The best of the three times must be under 1000 ms.

## 7. Step 4: start the app with made-up people

In a terminal of its own, in the folder `web`:

```bash
npx tsx scripts/stand-in.ts
```

Wait for the line `Clevermate running` (up to 2 minutes). Leave this terminal open until section 8 is finished.

1. Open `http://localhost:3300`. Sign in as `zz_owner` with the password `standin-1234`. If the page says "No access", press Sign out and sign in again.
2. Open `http://localhost:3300/schedule/attention?section=weekly`. After at most 20 seconds a coloured table with numbers is there, and above it "42 / 50 students covered" or a similar number.
3. Open the same address in a **second window** of the same browser. Put both windows **side by side, so that no part of either is covered**: a covered window counts as hidden and stops asking. From now on: the left one is **window A** (here you change something), the right one is **window B** (here you only watch).

**The recorder.** In both windows open the console (F12) and paste this block. In window B write `'B'` instead of `'A'` in the first line. It writes down when something was saved, when a search was asked for, and what the page says.

```js
window.zzName = 'A';
(() => {
  const put = (what) => { const l = JSON.parse(localStorage.getItem('zz_log') || '[]'); l.push([Date.now(), window.zzName, what]); localStorage.setItem('zz_log', JSON.stringify(l)); };
  const real = window.fetch;
  window.fetch = async (...a) => {
    const answer = await real(...a);
    const method = String(a[1]?.method || a[0]?.method || 'GET').toUpperCase(), url = String(a[0]?.url || a[0]);
    if (method !== 'GET' && url.includes('/api/')) put(`${method} ${url.replace(/^.*\/api\//, '')} ${answer.status}`);
    return answer;
  };
  let before = '';
  setInterval(() => {
    const t = document.querySelector('main')?.innerText || '';
    const now = /Try again/.test(t) ? 'ERROR' : !/students covered/.test(t) ? 'another page' : /being searched/.test(t) ? 'SEARCHING' : /waking up/.test(t) ? 'WAKING' : /have changed since/.test(t) ? 'OLD' : /Search again/.test(t) ? 'FAILED' : 'NEW WEEK';
    if (now !== before) { before = now; put(now); }
  }, 100);
  window.zzShow = () => { const l = JSON.parse(localStorage.getItem('zz_log') || '[]'); const t0 = l[0]?.[0]; return l.map(([t, w, x]) => `${((t - t0) / 1000).toFixed(1)} s  ${w}  ${x}`).join('\n'); };
  window.zzClear = () => localStorage.removeItem('zz_log');
})();
```

- Dock the console at the bottom of its own window, never as a window of its own: it would cover the page. If the browser refuses to paste, type `allow pasting`, press Enter and paste again.
- What the words mean: **SEARCHING** = the page says that a new week is being searched. **NEW WEEK** = the week on the screen fits the data. **OLD** = something has changed and no search runs yet; right if SEARCHING follows. **WAKING** = the engine is not ready. **FAILED** = the search did not finish; right only in C2 (it also appears while the View menu is open: ignore that). **ERROR** = the page could not load the week: never right. **another page** = this window is not on the Absolute Schedule.
- `zzClear()` empties the list, `console.log(zzShow())` prints it. Both windows share one list.
- **After a reload the recorder is gone: paste it again.** In window A, change pages with the menu of the app, not with the address line, then it stays.
- At most 120 requests a minute are allowed. "Too many requests" is no mistake: wait one minute.

## 8. Step 5: the page

Read points E1 and F now: you watch for both from the first row on.

In A, B and C: click once on an empty place at the top of window B **less than 20 seconds before every save**, and before "Search again" in C3. A window nobody uses asks less often, on purpose: after a minute every 30 seconds, after 5 minutes every 2 minutes.

If a box "Confirm the configuration change" opens when you save in Settings: do what it asks for (type `CONFIRM`) and press "Save configuration". The time counts from there.

In B and C, "the academy's quota" always means Settings → Academy configuration → Monthly classes → **Classes per student per month**, never the field of one student.

### A. Two windows: every change shows up by itself

For **each** row: (1) in window A open the page of the row and fill in the change, but do not save yet, (2) type `zzClear()` in the console of window A, (3) click once on an empty place at the top of window B, (4) save in window A within 20 seconds, (5) touch nothing for 30 seconds, (6) copy the output of `zzShow()` into the report.

| | Change in window A | Window B must show |
|---|---|---|
| 1 | Students → first student → Edit → Level: another level → Save changes | SEARCHING, then NEW WEEK |
| 2 | Students → second student → Edit → Monthly quota: `4` → Save changes | SEARCHING, then NEW WEEK. The numbers at the top say "monthly quota, 1 have another" |
| 3 | Students → third student → Edit → remove one time window of one day → Save changes | SEARCHING, then NEW WEEK |
| 4 | Students → fourth student → Edit → Student name: `zz_test_Name` → Save changes | **no** search. SEARCHING in B = failed. After the 30 seconds type the new name into "Find a student" in window B: it is found without a reload. In the table of times write "no search" |
| 5 | Coaches → tab Coaches → first coach → the hat symbol "Edit coach profile" → "Set working hours and preferred times" → "Remove Tuesday window 1" **twice**: once under General availability, once under Preferred timing (leave Morning availability alone) → Save | SEARCHING, then NEW WEEK. If only the one under General availability is removed, the save is refused with a message: that is right |
| 6 | Settings → Academy configuration → Monthly classes → Classes per student per month: `8` → Save | SEARCHING, then NEW WEEK. "monthly quota 8", "2 days a week" |
| 7 | the same place → Opening hours → Class length (minutes): `90` and Start times every (minutes): `90`, the one at the bottom beside Class length, not the ones inside a window → Save | SEARCHING, then NEW WEEK with rows every 1 hour 30 (5:00 PM, 6:30 PM) |

- Work out two times for each row: **noticed** = from the last saved line of A (`PATCH …` or `PUT …`) to SEARCHING in B; **new week** = from the same line to NEW WEEK in B.
- Expected: noticed after 0 to 12 seconds, the new week about 7 seconds later. **More than 12 seconds until noticed = failed.**
- Look also: did window B jump, scroll or lose its place? Did the old week stay on the screen until the new one came? (It must.)
- In between, "0 / 50" or another small number is right: the old week is counted against the new monthly quota until the new week is there.
- A break, a student who leaves, and holidays need the real scheduling engine. The stand-in does not have it, so "Scheduler is waking up" there is right. Write them down as "not proven".

### B. A change that is taken back

`zzClear()`. In window A set the academy's quota to `12`, wait for NEW WEEK in window B, then set it back to `8`. Window B must search **again by itself** (SEARCHING, then NEW WEEK), without a click on "Search again".

### C. It never goes round in a circle

In points 1 and 2, bring window A back to the Absolute Schedule right after saving, with the menu: Schedule → Action Center → Absolute Schedule. Only then touch nothing.

1. `zzClear()`, change the academy's quota once (to `10`), then touch nothing for 2 minutes. Count the lines `POST weekly-plan/search` in `zzShow()`. Right: at least one in total, at most two for each window, **none later than 30 seconds after the save, or after window A is back on the Absolute Schedule, whichever is later**, and both windows end with NEW WEEK.
2. Open `http://127.0.0.1:3301/__engine?is=fail` in a third tab (it answers with a short text), then close this tab. `zzClear()`, change the academy's quota to `12`, wait 2 minutes. Right: the same numbers as in point 1, but both windows end with FAILED: the page says "The engine could not finish the search." and offers "Search again", and the old week stays on the screen.
3. Open `http://127.0.0.1:3301/__engine?is=ok` and close the tab. Press "Search again" in one window. **Both** windows must show NEW WEEK within 30 seconds.

### D. A coach is refused

1. In a **private window** sign in as `zz_coach`, password `standin-1234`. Open `http://localhost:3300/schedule/attention?section=weekly`. Right: "Page not found", no heatmap, no list of students. Write down what appears.
2. In the console of this private window:

```js
(async () => {
  const key = Object.keys(localStorage).find((k) => (localStorage.getItem(k) || '').includes('access_token'));
  const token = JSON.parse(localStorage.getItem(key)).access_token;
  for (const [method, url] of [['GET', '/api/weekly-plan'], ['POST', '/api/weekly-plan/search']]) {
    const r = await fetch(url, { method, headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: method === 'POST' ? '{"auto":false}' : undefined });
    console.log(method, url, r.status, (await r.text()).slice(0, 200));
  }
})();
```

Both must say **403**, and the text must have no name of a student. Close the private window.

### E. No pop-up for a search the app starts by itself

1. During A, B and C: did a small message "Absolute Schedule · search" pop up in a corner? It must not after an automatic search. A message for the change itself is right.
2. Press View → "Search again" in one window. For this one a message may pop up.
3. Menu → Audit log: the searches are in the list as "Absolute Schedule · search", never "Weekly plan · search".

### F. Watch: the jump

During the whole section 8: does the page ever go from "Absolute Schedule" to "Schedule issues" **without a click**? It was seen once and never found again. If it happens: write down the time, your last action, the address line and the output of `zzShow()`. A click on the tab "Action Center" at the top does open "Schedule issues"; that is right.

### End

Open `http://127.0.0.1:3301/__stop`. The terminal of section 7 ends by itself. `netstat -ano | grep LISTEN | grep -E ":330[01] "` prints nothing.

## 9. The report

Only what you saw. Not run = "not run" and why. Skipped = "not proven", never "passed".

```
# Gemini report 3, 2026-12-30: the tab "Absolute Schedule" (L2g)

Commit: …   Free at the start: … GB disk, … GB memory   Browser: …

## In short
(at most five lines: what passed, what failed, what is not proven)

| Step | Passed | Failed | Skipped | Time | Remark |
|---|---|---|---|---|---|
| 1 Types | | | | | |
| 1 Security registry | | | | | |
| 1 Contrast | | | | | |
| 2 weeklyPlanPage | | | | | |
| 2 weeklyPlanShared | | | | | |
| 2 weeklyPlan (numbers) | | | | | |
| 2 weeklyPlanRoutes | | | | | |
| 2 Neighbours | | | | | |
| 3 weeklyPlan (database) | | | | | |
| 3 weeklyPlanInput | | | | | fingerprint: … ms |
| 3 roles, purge, demo | | | | | |

## Two windows (section 8 A)
| Row | Noticed after | New week after | The old week stayed? | Remark |
|---|---|---|---|---|

## The page (section 8 B to F)
| Point | Right? | What I saw |
|---|---|---|
| B taken back | | |
| C1 no circle | | searches: … |
| C2 failed search | | searches: … |
| C3 both windows | | |
| D1 coach, page | | |
| D2 coach, two addresses | | |
| E no pop-up | | |
| F the jump | | |

## Failures
(per group: names, the error of each one)

## Anything strange
(warnings, runs that had to be repeated, memory, things that looked wrong or were hard to read)
```

When you are done: remove only your own folder `$T`, commit nothing, and tell Bathri in three lines what passed, what failed, and that the report is in `docs/fixes/GEMINI_REPORT_2026-12-30_L2g.md`.

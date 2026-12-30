# Test run 4 for Gemini, 2026-12-30: a lost request on the tab "Absolute Schedule" (L2g, short)

You test one correction of the Clevermate app and write one report. You repair nothing. Everything you need is in this file. It takes about 30 minutes.

- **Folder:** `C:\Users\Bathrinath\Downloads\Clevermate` (Windows 11). Use **Git Bash** for all commands.
- **Branch:** `absolute-week`. Do not switch it.
- **Your report:** a new file, `C:\Users\Bathrinath\Downloads\Clevermate\docs\fixes\GEMINI_REPORT_2026-12-30_L2g2.md`, in the form of section 7. Write each result into it **right after the step**. Leave the older reports as they are.
- **You need a browser with two windows side by side** for sections 5 and 6. Without one, do section 4, write "not run: no browser" for the rest, and tell Bathri.

## 1. What is tested

The page Schedule → Action Center → Absolute Schedule shows one fixed week for all students. When a student, a coach or a setting changes, every open window notices it within about 10 seconds, asks for a new search, and shows the new week, without a click.

In your last report a window got "Too many requests". That led to a real mistake: when one request of a window was refused or lost at the wrong moment, the window stayed on the old week until somebody clicked. **New:** the window repeats the request by itself after 5, 10, 20, 40 and 60 seconds, then it stops until something changes or somebody comes back to the window. While it waits, a red line says "The app tries again by itself." It must never go round in a circle, and it must not repeat a search that the engine has answered with "failed".

Changed files: `useWeeklyPlan.ts`, `logic.ts` and `WeeklySection.tsx` in `web/src/features/weeklyPlan/`, and the test `web/server/lib/weeklyPlanPage.test.ts`.

## 2. Rules (no exceptions)

1. **Change no file of the repository** except your report. No repair, also not a small one.
2. Never run `git commit`, `push`, `checkout`, `switch`, `reset`, `restore`, `stash`, `clean` or `pull`.
3. Touch no real database: no `npm run dev`, `db:migrate`, `db:migrate:dry`, `test:security`, `repair:engine-sync`, `check:integrity`. In the browser open only `http://localhost:3300` and `http://127.0.0.1:3301`, never the live site.
4. Do not open `.env` files, `.ssh`, or anything in `legacy/`.
5. One step after the other, never two at the same time.
6. Temporary files only in `$T` (section 3), never in the repository.
7. When something fails: do it once more. Fails again: write down what you saw, with the output of `zzShow()` or the error, then go on.

## 3. Before you start

```bash
cd /c/Users/Bathrinath/Downloads/Clevermate
export T="$TEMP/clevermate-gemini-1230-L2g2"; mkdir -p "$T"
git branch --show-current
git merge-base --is-ancestor ec418bb HEAD && git diff --quiet ec418bb -- web scheduler && echo "code is right"
git status --short web scheduler
python -c "import psutil; v=psutil.virtual_memory(); print(round(v.available/2**30,1), 'GB memory free')"
netstat -ano | grep LISTEN | grep -E ":330[01] "
cd web
```

Must be: branch `absolute-week`; the line `code is right`; `git status` prints nothing; at least 3 GB memory free; `netstat` prints nothing. Anything else: stop, write it into the report and tell Bathri. (If only the memory line gives an error, read the free memory in the Task Manager and go on.) All commands below run in the folder `web`; in a new terminal repeat the lines with `cd` and `export T` first.

## 4. Step 1: types and unit tests (a few seconds each, longest wait 5 minutes)

```bash
npm run lint 2>&1 | tee "$T/lint.log"; echo "exit code: ${PIPESTATUS[0]}"
npx tsx --test server/lib/weeklyPlanPage.test.ts 2>&1 | tee "$T/page.log"; echo "exit code: ${PIPESTATUS[0]}"
npx tsx --test server/lib/weeklyPlanShared.test.ts 2>&1 | tee "$T/shared.log"; echo "exit code: ${PIPESTATUS[0]}"
```

Must come out: exit code 0 three times; 17 tests and `fail 0` in the second, 4 tests and `fail 0` in the third.

## 5. Step 2: start the app with made-up people

In a terminal of its own, in the folder `web`: `npx tsx scripts/stand-in.ts`. Wait for the line `Clevermate running` (up to 2 minutes). Leave this terminal open until the end.

1. Open `http://localhost:3300`, sign in as `zz_owner` with the password `standin-1234`. "No access": press Sign out and sign in again.
2. **Window B** (you only watch): `http://localhost:3300/schedule/attention?section=weekly`. Wait until the coloured table is there.
3. **Window A** (here you change something), a second window of the same browser: Settings → Academy configuration → Monthly classes. **Window A stays in Settings during the whole section 6**, except where a point says otherwise.
4. Put both side by side, so that **no part of window B is covered**: a covered window stops asking.

In **both** windows open the console (F12, docked at the bottom, never a window of its own) and paste this block. In window A write `'A'` instead of `'B'` in the first line. If the browser refuses to paste, type `allow pasting`, press Enter and paste again. After a reload it is gone: paste it again.

```js
window.zzName = 'B';
(() => {
  const put = (what) => { const l = JSON.parse(localStorage.getItem('zz_log') || '[]'); l.push([Date.now(), window.zzName, what]); localStorage.setItem('zz_log', JSON.stringify(l)); };
  const real = window.fetch;
  let stop = { method: '', left: 0, how: '' };
  window.zzRefuse = (method, times, how = '429') => { stop = { method, left: times, how }; return `the next ${times} ${method} of the week: ${how}`; };
  window.fetch = async (...a) => {
    const method = String(a[1]?.method || a[0]?.method || 'GET').toUpperCase(), url = String(a[0]?.url || a[0]);
    if (url.includes('/api/weekly-plan') && method === stop.method && stop.left > 0) {
      stop.left -= 1;
      put(`${method} ${stop.how === 'cut' ? 'CUT' : 'REFUSED'}`);
      if (stop.how === 'cut') throw new TypeError('Failed to fetch');
      return new Response(JSON.stringify({ success: false, error: 'Too many requests. Try again in 20 seconds.', code: 'rate_limited' }), { status: 429, headers: { 'content-type': 'application/json', 'retry-after': '20' } });
    }
    const answer = await real(...a);
    if (url.includes('/api/') && (method !== 'GET' || (url.includes('/api/weekly-plan') && answer.status !== 200))) put(`${method} ${url.replace(/^.*\/api\//, '')} ${answer.status}`);
    return answer;
  };
  let before = '';
  setInterval(() => {
    const t = document.querySelector('main')?.innerText || '';
    const week = !/students covered/.test(t) ? 'another page' : /being searched/.test(t) ? 'SEARCHING' : /have changed since/.test(t) ? 'OLD' : /could not finish/.test(t) ? 'FAILED' : 'WEEK';
    const now = week + (/tries again by itself/.test(t) ? ' + red line, repeats' : /Try again/.test(t) ? ' + red line' : '');
    if (now !== before) { before = now; put(now); }
  }, 100);
  window.zzShow = () => { const l = JSON.parse(localStorage.getItem('zz_log') || '[]'); const t0 = l[0]?.[0]; return l.map(([t, w, x]) => `${((t - t0) / 1000).toFixed(1)} s  ${w}  ${x}`).join('\n'); };
  window.zzClear = () => localStorage.removeItem('zz_log');
})();
```

`zzClear()` empties the list, `console.log(zzShow())` prints it; both windows share one list. `zzRefuse(…)` is typed in the console of **window B**: it makes the next requests of this window fail, nothing else.

**WEEK** = the week on the screen, nothing special. **SEARCHING** = a new week is being searched. **OLD** = something has changed and no search runs. **FAILED** = the engine could not finish. **+ red line, repeats** = the red line with "The app tries again by itself."

## 6. Step 3: the page

"Change the quota to 10" always means in window A: Settings → Academy configuration → Monthly classes → **Classes per student per month** → `10` → Save. If a box "Confirm the configuration change" opens, do what it asks for and press "Save configuration". The number must be different from the one that is there. When it is already there (a point is done a second time): save `9`, wait until window B shows WEEK, then start the point again. Wait one minute between two points (not between 4 and 5), so that the real limit of 120 requests a minute is not reached.

Before each point except 5: `zzClear()`; then the `zzRefuse` line in window B, if there is one; then click once on an empty place at the top of window B, less than 20 seconds before you save.

| | In window B first | Quota | Then touch nothing for | Must come out |
|---|---|---|---|---|
| 1 | `zzRefuse('GET', 1)` | `10` | 40 s | `GET REFUSED`, red line with "repeats"; about 5 s later `POST weekly-plan/search 200`, SEARCHING, then WEEK **without** a red line |
| 2 | `zzRefuse('POST', 1)` | `12` | 40 s | `POST REFUSED`, OLD + red line with "repeats"; about 5 s later `POST … 200`, SEARCHING, WEEK without a red line |
| 3 | `zzRefuse('POST', 2, 'cut')` | `8` | 60 s | `POST CUT`, about 5 s later `POST CUT`, about 10 s later `POST … 200`, SEARCHING, WEEK |
| 4 | `zzRefuse('POST', 99)` | `10` | 4 minutes | `POST REFUSED` six times, about 5, 10, 20, 40 and 60 s apart, then **no more**; at the end OLD + red line **without** "repeats". The old week stays on the screen the whole time |
| 5 | at once after point 4, no `zzClear()`, no save: `zzRefuse('POST', 0)`, then click once into window A, then once on an empty place at the top of window B | do not change it | 30 s | coming back is enough: `POST … 200`, SEARCHING, WEEK. No click on a button |
| 6 | open `http://127.0.0.1:3301/__engine?is=fail` in a new tab of **window A**, close the tab | `8` | 2 minutes | exactly **one** `POST … 200`, SEARCHING, then FAILED and "Search again"; no second POST, the old week stays |
| 7 | open `http://127.0.0.1:3301/__engine?is=ok` in a new tab of **window A**, close the tab, press "Search again" in window B | – | 30 s | SEARCHING, then WEEK |
| 7b | `zzRefuse('POST', 2)` | `12` | 40 s, but first: when the red line with "repeats" appears, click "Search again" once, within 4 seconds | `POST REFUSED` twice, about 10 s after the second one SEARCHING and `POST … 200`, then WEEK. No second click |
| 8 | nothing. **After** saving, at once: in window A use the menu (not the address line, that deletes the pasted block) Schedule → Action Center → Absolute Schedule | `10` | 2 minutes | at least one `POST` line in total, at most two for each window, none later than 30 s after window A is back on the page; both windows end with WEEK |

- A line `GET weekly-plan 429` (without the word REFUSED) means the real limit was reached. The window must then recover by itself too: write it down, wait two minutes, do the point again.
- SEARCHING may stand just before or just after its `POST … 200`: both are right.
- Print the list in **window A**. A click into the console of window B can count as coming back to the window.
- `GET REFUSED` in point 1 must stand after the `PUT` of window A. If it stands before, the point does not count: do it again.
- In point 5 lines `POST REFUSED` before you typed `zzRefuse('POST', 0)` do not count.
- Still SEARCHING at the end of a point: wait up to 2 minutes more. WEEK by then = passed; note the time.

Copy the output of `zzShow()` of every point into the report. The first line of A is the save (`PUT …`); up to 12 seconds until window B reacts are right. If the row says "about 5 s", 4 to 8 seconds are right; for 10, 20, 40 and 60 seconds allow up to 4 seconds more.

**End:** open `http://127.0.0.1:3301/__stop`. The terminal of section 5 ends by itself. `netstat -ano | grep LISTEN | grep -E ":330[01] "` prints nothing.

## 7. The report

Only what you saw. Not run = "not run" and why. Skipped = "not proven", never "passed".

```
# Gemini report 4, 2026-12-30: a lost request (L2g, short)

Commit: …   Memory free at the start: … GB   Browser: …

## In short
(at most four lines)

| Step | Passed | Failed | Skipped | Remark |
|---|---|---|---|---|
| Types | | | | |
| weeklyPlanPage | | | | |
| weeklyPlanShared | | | | |

| Point | Right? | What I saw (seconds between the lines) |
|---|---|---|
| 1 load refused once | | |
| 2 search refused once | | |
| 3 connection cut twice | | |
| 4 refused every time | | |
| 5 follows again | | |
| 6 the engine fails | | |
| 7 Search again | | |
| 7b click while it waits | | |
| 8 no circle, two windows | | |

## The lists of zzShow()
(one block for each point)

## Failures and anything strange
```

When you are done: remove only your own folder `$T`, commit nothing, and tell Bathri in three lines what passed, what failed, and that the report is in `docs/fixes/GEMINI_REPORT_2026-12-30_L2g2.md`.

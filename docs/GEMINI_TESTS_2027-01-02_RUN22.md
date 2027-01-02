# Test run 22, 2027-01-02: the corrections of the code review (step L4b)

For the tester, ChatGPT "Astra 6.3". Commands about 2 minutes, then a short browser part. This run decides whether L4a and L4b may go live.

**What was changed since run 21:** only five files of the page, `web/src/features/weeklyPlan/`. A code review found mistakes that show only when an answer comes late or not at all, for example: Save pressed, another box clicked, the save refused, and nobody was told.

**Read `docs/GEMINI_TESTS_2027-01-02_RUN20.md` first** (same folder as this file). Its section 1 (rules) and the beginning of its section 5 (the stand-in, the two windows, "A window nobody uses …", "Where things are") count here too, with `clevermate-run22` for the temporary folder and RUN22 for the report, log and pictures. Do not run its commands or rows again, only those below. Something fails: no second run (except the two cases of its rule 8), no repair.

## 1. Start

```bash
ls /c/Users/Bathrinath/Downloads/Clevermate/docs/fixes | grep RUN22
export T="$TEMP/clevermate-run22"; mkdir -p "$T"; ls "$T"
cd /c/Users/Bathrinath/Downloads/Clevermate-test/web; pwd; git rev-parse --short HEAD
git diff --quiet bcfdb69 -- . ../scheduler && echo "code is right"
git diff --name-only 337dcff -- . ../scheduler
git status --short
python -c "import psutil; print(round(psutil.virtual_memory().available/2**30,1), 'GB memory free')"
netstat -ano | grep LISTEN | grep -E ":(3300|3301|3302|3303) "
```

Must be: nothing from both `ls`; `/c/Users/Bathrinath/Downloads/Clevermate-test/web`; `bcfdb69`; "code is right"; exactly five files of `web/src/features/weeklyPlan/`: `ChangeBox.tsx`, `WeekDetails.tsx`, `WeeklySection.tsx`, `useWeekChange.ts`, `weeklyPlan.css`; nothing from `git status`; at least 4 GB; nothing from `netstat`. Anything else: stop and tell Bathri (the owner).

## 2. The commands

```bash
time npm run lint > "$T/lint.log" 2>&1; echo "types, exit code: $?" | tee -a "$T/lint.log"
time npx tsx --test server/lib/*.test.ts > "$T/unit.log" 2>&1; echo "unit, exit code: $?" | tee -a "$T/unit.log"; grep -E "^(#|ℹ) (tests|pass|fail|skipped)" "$T/unit.log"
time npx tsx scripts/security-offline.ts > "$T/security.log" 2>&1; echo "security, exit code: $?" | tee -a "$T/security.log"; tail -3 "$T/security.log"
time npm run check:contrast > "$T/contrast.log" 2>&1; echo "contrast, exit code: $?" | tee -a "$T/contrast.log"; tail -2 "$T/contrast.log"
time npm run build > "$T/build.log" 2>&1; echo "build, exit code: $?" | tee -a "$T/build.log"; tail -3 "$T/build.log"
```

Must come out: exit code 0 everywhere; unit **609** passed, security **77**, nothing failed, nothing skipped. The database and engine tests are not run: nothing there changed since run 20.

## 3. The browser

Start the stand-in in a terminal of its own:

```bash
export T="$TEMP/clevermate-run22"; cd /c/Users/Bathrinath/Downloads/Clevermate-test/web; echo "$T"; pwd
npx tsx scripts/stand-in.ts --engine 2>&1 | tee "$T/standin.log"
```

The first line is also the one for every other new terminal. Then the windows A and B as in run 20, section 5. Then row 1 of run 20 (take over the proposal), **and load the page in A again**, so that the message with Undo of the whole week is gone. If the stand-in stops by itself: start it again with `standin2.log`, do row 1 **of run 20** again, load A again, and go on with the row where it stopped (row 7 of run 20: first its row 6).

**Late and lost answers.** These two lines go into your script; they change only the page that is open, and `normal()` or a reload ends it:

```python
DELAY = """(o) => { const f = window.__f || (window.__f = window.fetch.bind(window)); window.fetch = async (u, i) => { if (new RegExp(o.re).test(String(u.url || u))) { await new Promise((r) => setTimeout(r, o.ms)); if (o.fail === 'lost') throw new TypeError('Failed to fetch'); if (o.fail) return new Response(JSON.stringify(o.fail), { status: 409, headers: { 'Content-Type': 'application/json' } }); } return f(u, i); }; }"""
def delay(what, ms, fail=None): A.evaluate(DELAY, {'re': what, 'ms': ms, 'fail': fail})
def normal(): A.evaluate("() => { if (window.__f) window.fetch = window.__f; }")
REFUSED = {'success': False, 'error': 'The week has changed. Look again', 'message': 'The week has changed. Look again', 'code': 'stale'}
```

**"At once" = the very next line of your script:** no waiting, no reading, no picture between the two clicks. Was the answer there before the second click, that is a mistake in your script: do the row again. Call `normal()` after each row, and Cancel a form that is still open.

| Row | In A | Must be |
|---|---|---|
| 1 | A box with two students or more: **Weeks** of one student, take one week away, wait until Save can be pressed. `delay('weekly-plan/apply', 1200, REFUSED)`, Save, and at once click another box | A red message "Not saved" with "The week has changed. Look again" |
| 2 | The same with `delay('weekly-plan/apply', 1200)`: Save, and at once **Move** of another student in the same box | The message with Undo comes (the weeks are saved), and the form "Move …" is still open. It may say "The week has changed while this was open": right, it was your own save. Then Undo |
| 3 | `delay('weekly-plan/preview', 0, 'lost')`, then **Move** of a student with all fields chosen: "The connection was lost. Nothing was saved." and "Check again". Now `normal()`, `delay('weekly-plan$', 1500)`, press "Check again" and at once choose another Day. Wait 3 seconds | The Day you chose last is still there |
| 4 | As row 3: the lost check, then `normal()`, `delay('weekly-plan$', 1500)`, and press "Check again". But now, instead of another Day, at once **Cancel**. Wait 3 seconds | No form comes back |
| 5 | `delay('weekly-plan/apply', 0, 'lost')`, switch a student OFF | "The connection was lost", "It is not known whether this was saved. Look at the week before you try again." Nowhere "Nothing was changed" |
| 6 | The day **Sunday**, a tournament with students of two batch types. **Weeks** of the first one, then above the heatmap the button of the **other** batch type | The form is still there. Cancel, then "All" |
| 7 | "… not covered", **Add a time** of the first student, then **Add a time** of the last one | The form is for the last student, all of its title can be seen below the bar at the top, and the keyboard is in its field Day (`document.activeElement`) |
| 8 | **Delete** of a student, then only the key Escape. The same with **Weeks** | The form is closed, the keyboard is on the button you had pressed |
| 9 | In a page of its own `http://127.0.0.1:3301/__engine?is=fail`, then `…/__settings?monthly_quota=10`. Move the mouse in A every few seconds, up to a minute | The fixed week stays. A yellow line: "… Your fixed week stays as it is." with the button "Search again" (before it a grey line with the same last words and no button: wait for the yellow one). Then `…/__engine?is=ok` and `…/__settings?monthly_quota=12`. When the students show "… of 12" again, press "Search again" once; go on when the yellow line is gone. A line about a newer proposal is right |
| 10 | A box with two students or more, Monday to Saturday, no tournament: switch one student with "12 of 12" OFF. Then **Add a class** on the same weekday at another start for this student ("A new class"; "Does it replace another time?" stays on "No, one more time"; reason if it asks), Save. Click the first box again: now ON of the first time is a second class on one day. `delay('weekly-plan/preview', 1500)`, switch the first time ON, and at once **Move** of another student in the same box | The message "Not switched on", and the form "Move …" is still open. Cancel. `normal()`, ON again: the form with "Switch on" opens; the button stays grey and a red line stands there: right, write no reason. Cancel |
| 11 | **Add a class** on a weekday at the **last** start of the list (8:00 PM) for one student of "… not covered", Save. Then click the time **8:00 PM** at the left of the heatmap and switch OFF everybody who is still ON there. In a page of its own `http://127.0.0.1:3301/__settings?class_minutes=90&slot_step_minutes=90`; move the mouse in A, up to a minute | The heatmap has other rows now, but 8:00 PM is still there; a click on this time shows the cards with the students "off", and ON can be pressed (do not press it). Then `…/__settings?class_minutes=60&slot_step_minutes=60` |

After row 11 wait until the rows of one hour and "monthly quota 12" are back and no search is running. A line about a newer proposal is right.

**Once more from run 20, exactly as written there,** because these files were changed: its rows **3, 6, 7, 11, 13, 14**, in this order. Row 3 begins there with "The same student": take a student with "12 of 12". Rows 3, 6 and 7: a Squad or Group class, Monday to Saturday, never a tournament. For these three the text above the table in 5a of run 20 counts too (the same box in both windows, how to measure, 30 seconds, "Undo"). Both windows must have the page open.

**In all rows:** an empty page or an answer 500 makes the row `failed`. Failed requests in the console in rows 1, 3, 4, 5, 9 and 10 are made on purpose.

**End:** `http://127.0.0.1:3301/__stop`. After half a minute the `netstat` line must print nothing.

## 4. The report

```bash
tail -n +1 "$T"/*.log > /c/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_LOG_RUN22.txt
git -C /c/Users/Bathrinath/Downloads/Clevermate-test status --short
```

`git status` must print nothing. The report: `/c/Users/Bathrinath/Downloads/Clevermate/docs/fixes/GEMINI_REPORT_2027-01-02_RUN22.md`, in it: commit and memory; one row for each command (exit code, passed, failed, skipped, time); one row for each of the 11 rows and the 6 rows of run 20 (what you saw, for rows 3, 6 and 7 of run 20 also the seconds until B had it, one word of rule 6); each failure complete, with a picture in `docs/fixes/GEMINI_PICTURES_RUN22/`; "Anything strange". Tell Bathri in three lines: what passed, what failed, where the report is.

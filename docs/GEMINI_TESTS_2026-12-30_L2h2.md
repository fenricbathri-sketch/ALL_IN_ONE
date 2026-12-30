# Test run 6 for Gemini, 2026-12-30: eight small corrections on the page "Absolute Schedule" (L2h)

About 10 minutes. Only the page and its numbers changed after `b4a3b4e`: nothing in `scheduler/`, no migration, no server route. So only these tests run again.

## 1. Rules

1. Only test: repair, change and commit nothing. Never touch a real database or the live site. Do not read `.env` files.
2. Write into the report only what you really saw, right after each step. Not run = "not run" and why. Never "passed" for something skipped.
3. The report: `docs/fixes/GEMINI_REPORT_2026-12-30_L2h2.md`.
4. All commands in Git Bash. In a new terminal set `T` again.
5. Do not run two big commands side by side when less than 4 GB of memory is free.

## 2. Check at the start

```bash
cd /c/Users/Bathrinath/Downloads/Clevermate
git branch --show-current                                   # absolute-week
git status --short web scheduler                            # prints nothing
git diff --stat b4a3b4e HEAD -- scheduler web/supabase web/server/routes   # prints nothing
grep -c "fullestWeek" web/shared/weeklyPlan.ts              # 2 or more
```

Something else: stop and tell Bathri.

If a stand-in of the last test still runs, stop it: open `http://127.0.0.1:3301/__stop`. It has the old page. A connection error means that none runs: go on.

## 3. Step 1: the tests (about 1 minute)

```bash
cd /c/Users/Bathrinath/Downloads/Clevermate/web
T="$(cygpath "$TEMP")/clevermate-gemini-1230-L2h2"; mkdir -p "$T"
npm run lint > "$T/lint.log" 2>&1; echo "types, exit code: $?"
npx tsx scripts/security-offline.ts > "$T/security.log" 2>&1; echo "security, exit code: $?"; tail -1 "$T/security.log"
npx tsx --test server/lib/*.test.ts > "$T/unit.log" 2>&1; echo "unit, exit code: $?"; grep -E "^(#|ℹ) (tests|pass|fail|skipped)" "$T/unit.log"
npm run check:contrast > "$T/contrast.log" 2>&1; echo "contrast, exit code: $?"
npm run build > "$T/build.log" 2>&1; echo "build, exit code: $?"; git status --short .
```

Must come out: exit code 0 five times, security `77 passed, 0 failed`, unit tests `502` with `fail 0` and `skipped 0`, and the last command prints nothing.

## 4. Step 2: the page

In a terminal of its own: `cd /c/Users/Bathrinath/Downloads/Clevermate/web && npx tsx scripts/stand-in.ts`. Wait for `Clevermate running` (up to 2 minutes).

Open `http://localhost:3300`, sign in as `zz_owner` with the password `standin-1234` ("No access": Sign out, sign in again). Then open `http://localhost:3300/schedule/attention?section=weekly` and wait for the coloured table (after a new start up to 30 seconds). Window 1440 wide. Playwright is allowed.

| | Do this | Must come out |
|---|---|---|
| 1 | Make the window narrower in steps: 1440, 1100, 900, 800, 768, 390. Look at the boxes with several batch types each time. The mistake was only where the table is about 461 to 488 wide inside: in the console `document.querySelector('.wk-table').getBoundingClientRect().width`, it is about 470 at window width 800; if not between 465 and 485, change the window a little. Write this number down and look at the same boxes at this width | Every letter with its number (I, S, G …) is completely visible at the bottom of its box, nothing is cut off. For example Monday 5:00 PM has three types. No box with several types: write "not run" |
| 2 | Window 1440. Click the chip "Group" above the table. Point at a box with "·" | Its label (tooltip; in the console the attribute `aria-label`) says "open, no class in this filter"; the line under the table says "· open, no class in this filter" |
| 3 | Click "All" | Both say "open, no class" again, without "in this filter" |
| 4 | Click "… not covered" at the top. Go to the first student's name with Tab, press Enter. Then `document.activeElement.className` in the console | The student's classes stand below; the answer is `wk-details`. The next Tab goes on inside or right after the details, not at the top of the page. Try the Tab in a second pass without the console and without a click in between |
| 5 | Click a box in the middle of the table and press the arrow keys alone. Click a middle box again, then press Alt + Left. Afterwards open the address of the page again | With a real keyboard: the browser goes one page back. Playwright does not go back by itself, that is no failure; then use the lines under this table. The arrow keys alone still move from box to box |
| 6 | "… not covered" again, in the console: `[...document.querySelectorAll('.wk-details h3 .sr-only')].map(x => x.innerText)` | The name of a batch type for every student (Individual, Squad, Group), none empty, as many as students are shown. `[]` is a failure |
| 7 | Look at the rows of the table | A larger gap only before 9:00 AM and before 5:00 PM, not between the other rows (the normal case) |

Three of the eight corrections cannot be seen in the stand-in and are checked only by the unit tests of step 1: the gap in a window with a longer step of its own, the reason of a student who is already in the proposal, and the number of students in an overfull class.

Row 5 with Playwright, while a box in the middle has the focus. Must answer `false true` (not blocked, the focus stayed):

```js
(() => { const x = document.activeElement, e = new KeyboardEvent('keydown', { key: 'ArrowLeft', altKey: true, bubbles: true, cancelable: true }); x.dispatchEvent(e); return `${e.defaultPrevented} ${document.activeElement === x}`; })()
```

**End:** open `http://127.0.0.1:3301/__stop`. `netstat -ano | grep LISTEN | grep -E ":330[01] "` prints nothing. Remove only your own folder `$T`, but keep it when something failed.

## 5. The report

```
# Gemini report 6, 2026-12-30: eight corrections on the page (L2h)

Commit: …   Memory free: … GB   Browser: …

| Step | Result | Numbers |
|---|---|---|
| Types / security / unit / contrast / build | | |
| Page 1 … 7 (one line each) | | |

## Failures and anything strange
(also small things)
```

`git status --short web scheduler` must print nothing at the end. Tell Bathri in three lines what passed, what failed and where the report is.

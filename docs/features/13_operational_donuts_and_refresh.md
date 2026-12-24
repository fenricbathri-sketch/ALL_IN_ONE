# 13 — Operational donuts and the one Refresh (MASTER_IMPLEMENTATION_PROMPT, 2026-12-15)

Owner prompt: `prompts/MASTER_IMPLEMENTATION_PROMPT.md`, Parts 1–9. Parts 3–6 (break handover, coach attendance figures) were
built on 2026-12-14 and are described in `12_break_handover.md`. This file covers what was added on 2026-12-15.

## Donuts (Part 7, Scale B)

One component, `web/src/components/charts/OperationalDonutChart.tsx`; the maths is in `web/shared/operational.ts` and always
comes from the live rows, so any number of students, batches or seats works. Nothing to measure → an empty ring and "—",
never `NaN%`.

| Where (Schedule → Action Center) | Ring | Middle | Below |
|---|---|---|---|
| Vacant batches, top | open / filled seats of every vacant batch | % open | filled · open / seats |
| Vacant batches, each batch | the same for one class of the batch | free seats | enrolled · open / seats |
| Schedule issues, top (simple and advanced view) | scheduled / missing classes of the students who are short | % scheduled | scheduled / target |
| Schedule issues, each "missing classes" card; larger with a legend under **More details** | the same for one student | % scheduled | scheduled / target · missing |
| Absences, On hold, top | recovered / pending make-ups of the chosen month | % recovered | recovered / total · pending |
| Holiday compensation | none (owner: untouched) | | |

Definitions:

* **Open seats** = the seats free on every remaining date. A batch with none of those counts the most that is free on one
  date, and says "on some dates". Filled = capacity − open.
* **Fulfillment** counts only students with missing classes, so it is hidden when nobody is short. It is not the academy's
  overall quota figure (that is "Quotas met" in the month bar).
* **Recovered** = missed classes with a make-up booked. **Pending** = to decide + on hold. Cancelled, closed and undone cases
  count on neither side. On hold includes holiday classes, because its list does.

Colours are the tokens `--cm-neon-*` in `web/src/styles/tokens.css`: the owner's exact values in dark mode, darker steps of
the same hues in light mode. Each part has a tooltip (mouse and keyboard), a legend or a figure beside it, and a table view.

## Refresh (Part 8)

`RefreshButton` → `refreshAll()` (`web/src/lib/refresh.ts`) is the only refresh. It reloads every open list, count, badge and
chart, not only the panel it sits on.

* Reads skip the browser cache and the shared copies. The icon spins until every read is back.
* One refresh at a time: pressing again joins the running one.
* If a read fails, what was on screen stays and one message says so. The message goes away when a refresh works.
* A screen takes part by following the live counters (`useLiveVersion`); return the load's promise. Guard against slow
  answers with `useLatest()`, and never replace loaded data with an error or an empty list.
* Data that follows no counter is passed as `also`.

Every Schedule tab uses the button in the page header. The account loader takes part too: a failed reload keeps the
signed-in account on screen.

`20261231160000_absence_cases_live_counter.sql` makes hold / cancel / reopen of an absence move the attendance counter, so
other people's screens follow at once. Without it they follow at the next attendance change or Refresh.

## Tests

`web/server/lib/operational.test.ts` (figures, empty and odd values) · `web/scripts/db/absences.test.ts` (the counter) ·
`npm run check:contrast`.

## Full fix 2026-12-23: parts that could not be read (APP-04, APP-03)

- Today and Month-end read every row (paged, exact counts). A part that fails is `null` and named in `unavailable`; the answer is
  still 200. The page shows "—" / "Could not be read" with Try again, never 0, "all clear" or "not submitted". Month-end ticks
  are disabled for a part that is unknown.
- Month-end, Fees, the student profile and the coach's My Students accept only the newest request's answer, for the month, year
  or student shown. A Month-end tick goes only for the month on screen.
- The offline copy of a coach's classes belongs to the signed-in account. It is removed when the session ends for any reason or
  another account signs in (SEC-01/03).

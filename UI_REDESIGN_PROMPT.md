# UI redesign: live charts on every page, switchable themes

> Prompt / plan for the implementer (a Claude session or a person). Written 2026-12-12 at the owner's request:
> "every page with bar, graph, charts … especially Home … realtime … multiple UI options to switch, not only dark and
> light … attractive, interactive, creative, professional". Read this whole file before writing code.
> Model: Opus 5.5 at high effort. The work is long but mostly design judgement, not search.

## 0. Read first, in this order

1. `CLAUDE.md` (the non-negotiable rules still win over anything here: tokens only, security on the server, no real data
   in screenshots, `legacy/` read-only).
2. Skills. Load them with the Skill tool before the step that needs them and follow them literally:
   - **`dataviz`**: before writing ANY chart, stat tile, meter, legend or chart colour. Its procedure is the law for
     charts: pick the form, then colour, then **run `scripts/validate_palette.js`** for every palette in every theme,
     then mark specs (≤ 24px bars, 4px rounded data end, 2px lines, 2px surface gaps, hairline grid), hover tooltip by
     default, a table view for every chart, check `references/anti-patterns.md`.
   - **`unslop`**: for the page chrome around the charts (spacing on the 4px grid, quiet neutrals, one accent, sentence
     case, no glows/gradients/emoji, motion rules). The direction already exists (section 1) — do not invent a new one.
   - **`frontend-design`**: for layout composition of Home and the dashboards.
   - Optional: Canva (the owner has Canva Pro connected) only for marketing/empty-state illustrations if ever needed.
     The in-app UI is built in code; do not depend on Canva.
3. `docs/reference/MAP_*.md` for the area you touch (known bugs per area).

## 1. Direction (keep it — it is already in `web/src/styles/tokens.css`)

- **Product**: a chess academy's staff app — schedule, attendance, quota, fees, students, coaches.
- **Character**: calm, exact, a little warm.
- **World**: a tournament hall — wooden boards, score sheets in ink, the clock.
- **Moments**: the charts. Chrome stays quiet; the colour and craft go into one main chart per page.
- **Signature**: figures in mono like a score sheet; the live dot ("Live · updated 12s ago") on pages that follow live data.

## 2. What "every page has charts" means here (and what it does not)

- Every page gets visualizations **that fit its data** (table in section 6). Not decoration: each chart answers a
  question the page's user asks.
- **Hierarchy** (dataviz + unslop): one main chart per page, clearly the biggest; everything else smaller and a
  different kind (KPI tiles, meter list, ranked bars, sparkline in a tile). Never four same-size charts in a row.
- **Pie / donut** (owner asked for them): use a donut only for one whole split into ≤ 6 parts that is read at a glance
  (e.g. fees paid vs pending, today's classes by status). Where parts are compared, use ranked bars. More than 6 parts →
  bars or a table. This is a deliberate rule from the dataviz skill; tell the owner when asked.
- Forms to use: KPI tile (+delta, + optional 12-point sparkline), hero figure, line / area (trend over days or months),
  vertical and horizontal bars, stacked bars (split over time), tall/thin segmented bar, donut (rule above), meter and
  meter list (ratio vs limit: quota used, capacity), radial gauge (one score 0–100: month health), heatmap (weekday × hour
  load, calendar month), dumbbell (before → after), small multiples.
- **No dual axes, no rainbow, no 9th colour.** Status colours only mean status.

## 3. Real-time: how charts update instantly

The app already has ONE live channel — `web/src/lib/useLiveVersion.ts` (Supabase `public.live_version()` counters,
30 s poll while used, back-off when idle, immediate check after own writes via `refreshLiveVersion()`). Build on it:

1. **Extend the counters, not the transport.** Add `fees`, `records` and `students` counters (idempotent migration:
   `live_counters` rows + statement triggers on `fee_payments`/`fee_plans`, `tournament_records`, `students`) and add
   them to `KINDS`. Counters return version numbers only — safe for every signed-in active account.
2. **Do not** add Supabase Realtime `postgres_changes` channels: they would bypass the locked endpoints and could send
   fee/contact rows to coaches (rule 5). **Do not** shorten the poll interval (egress budget, decision H1b).
3. Every chart is fed by the page's own state (the same load the table uses), so a reload after a counter moves redraws
   tables, tiles and charts together. Own writes call `refreshLiveVersion()` → other screens in the same tab update at once.
4. **Animate the change**: values tween (≈ 320 ms, the token ease) from the old to the new value — bars grow, donut arcs
   sweep, numbers count. Refetch keeps the frame (previous render at reduced opacity, no skeleton flash).
   `prefers-reduced-motion` → no tween.
5. Pages that follow live data show the **live dot** with "updated Ns ago" (signature detail).
6. Filters (month, coach, level) sit in one row above the charts and scope every chart + table on the page.

## 4. Chart kit (build once, reuse everywhere): `web/src/components/charts/`

Plain SVG + React, no chart library (keeps the bundle small and every colour on tokens). Each component:
tokens only, hover/focus tooltip (values lead), keyboard focusable marks, `aria-label`, a "Table" toggle on the
`ChartCard`, responsive (ResizeObserver), empty / loading / error states, tweened values.

`ChartCard` (title, subtitle, live dot, actions, table view) · `StatTile` (label, value, delta vs named period,
sparkline) · `Sparkline` · `BarChart` (vertical / horizontal, single / grouped / stacked, reference line) ·
`LineChart` (multi-series, area variant, crosshair) · `Donut` · `SegmentedBar` (thin / tall) · `Meter` + `MeterList` ·
`Gauge` · `Heatmap` · `Legend` · `useTween` · `useChartSize`.
Fold the existing `features/fees/PaidPendingDonut.tsx` into `Donut`.

## 5. Themes: more than light and dark

A per-person **look** (`data-skin` on `<html>`, stored in localStorage like `lib/theme.ts`, chosen in the Display
dialog with live preview swatches). Light / dark / system still exists for the Classic look.

| Look | Mode | Feel |
|---|---|---|
| Classic | light / dark / system | today's graphite tournament hall; uses the academy's accent |
| Paper | light | warm cream score sheet, ink-blue accent |
| Arctic | light | cool grey-blue, crisp, steel-blue accent |
| Midnight | dark | deep navy night session, sky accent |
| Forest | dark | green-black board felt, mint accent |
| Contrast | light | maximum contrast, black ink, thick focus ring |

Each look remaps neutrals, surfaces, nav, accent (except Classic), shadows, radius and the **chart palette**
(`--cm-chart-1..8`, `--cm-seq-*`, `--cm-chart-grid/axis/ink`). Every chart palette is validated with the dataviz
validator against that look's own `--cm-surface`; `npm run check:contrast` covers every look.
Remove nothing the academy accent does today (Settings → Academy still sets Classic's accent).

## 6. Page → data → charts → live kinds

| Page | Main chart | Supporting | Follows |
|---|---|---|---|
| **Today / Home (staff)** | Classes this month per day: attended vs scheduled (area + line) | KPI row (classes today, approvals waiting, not submitted, quota alerts, fees collected — locked → "Locked"); today's classes by status (donut); month health gauge; quota segmented bar (0 / ≤ 2 / ok); fees paid vs pending donut (locked endpoint); coach load ranked bars | schedule, config, attendance, fees, records |
| **Today (coach)** | My classes this month (bars per week, done vs left) | KPI tiles (today, this week, requests pending); my request status donut | schedule, attendance |
| Approvals | Pending requests by age (bars: today, 1–2 d, 3+ d) | by coach ranked bars; matches vs needs review segmented bar | attendance |
| Schedule (all tabs) | Weekday × hour load heatmap | classes per day line; coach workload ranked bars vs capacity (meter list); action-center issues by group donut | schedule |
| Messages | Messages sent per coach (ranked bars) | KPI: sent / pending | schedule |
| Students | Students by level (bars 1–10) | KPI (active, past, new this month); by batch type donut; joined per month line (12 m) | students, accounts, schedule |
| Student profile | Attendance per month (columns) | syllabus progress meter list; FIDE rating line; quota meter | attendance, curriculum, records |
| Coaches / accounts | Classes per coach this month (ranked bars) | roles donut; active vs inactive segmented bar | accounts, schedule |
| Coach attendance | Present / absent / pending per coach (stacked bars) | month KPI; daily trend line | coach_attendance |
| Batches | Batch fill vs capacity (meter list) | by type donut; size distribution bars | schedule |
| Class reports | Classes logged per week (bars) | topics covered ranked bars | class_logs |
| Curriculum | Topics per level (bars) | coverage meter | curriculum |
| Attendance & quota | Quota used vs allowed (meter list / distribution bars) | KPI (at 0, ≤ 2 left); attendance by day line | attendance, schedule |
| Month-end close | Checklist progress gauge | steps done segmented bar | attendance, fees |
| Fees (locked) | Collected per month, 12 months (columns) | paid vs pending donut; pending amount by month line; KPI tiles | fees |
| Achievements (locked) | Results per month (stacked bars by position band) | podium count donut; top students ranked bars | records |
| Contacts (locked) | Contacts completeness meter list | birthdays per month bars | students |
| Tournament ages | Students per age group (bars) | DOB missing meter | students, config |
| Audit log | Events per day (columns, 30 d) | by category ranked bars; by actor ranked bars | audit |
| Settings | (no main chart) theme picker with live previews; engine policy explainer | — | config |
| My requests / My schedule / My students / Profile (coach) | My requests by status donut / classes per week bars / my students by level bars | KPI tiles | attendance, schedule |

Every chart only uses data that the page's user may already see. Locked data (fees, achievements, contacts) is read
only through its locked endpoint; a 423 shows the "Locked" state instead of the chart. Coaches get coach-safe data only.
If a chart needs an aggregate the page does not load yet, prefer computing it on the client from data already loaded;
a new endpoint must declare `auth` (+ `page` for locked data) and get a security test (coach refused, admin without PIN
refused for locked pages).

## 7. Order of work

1. Tokens (chart palette per look) + validator run · themes (`data-skin`, Display dialog, check:contrast) · live
   counters migration + `KINDS` · chart kit.
2. Home: staff and coach.
3. Data-heavy pages: Fees, Attendance & quota, Coach attendance, Schedule/Coach workload, Students, Achievements,
   Audit, Month-end.
4. Everything else in section 6.
After each step: `npm run lint`, `npm run test:offline`, `npm run build`; scheduler tests if the engine was touched.

## 8. Guardrails

- Local dev uses the live Supabase project: do not create test records through the UI to "see a chart move". Use
  `npm run seed:demo` / PGlite (`npm run db:test-server`) or look at existing data read-only.
- Screenshots may show real children's names (rule 8): never share them outside the machine; crop or use demo data.
- `git push` / `git remote` are denied for Claude on purpose. Commit only when the owner asks; give them the push
  commands instead.
- Record design decisions in `docs/DECISIONS.md` (date + decision + why).

## 9. Definition of done (per page)

Main chart + supporting charts per section 6 · tokens only (no hex in components) · works in all six looks, light and
dark · hover + keyboard tooltip · table view · empty / loading / error / locked states · tween on change ·
updates within one live check after another person's change and at once after an own write · phone layout (charts
stack, ≥ 11px text) · lint, offline tests and build green.

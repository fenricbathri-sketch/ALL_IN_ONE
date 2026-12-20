# Plan: same coach per batch type (owner 2026-12-20)

**Session 4 (2026-12-20): Step 3 built** (migration `20261231239000_cover_max_classes.sql`, Settings number box, web tests), re-measured with Squad 2 (totals identical to the 2b column below), KPI gate and golden snapshot re-recorded (DECISIONS). Not committed; migration not applied to live.

**Session 3 (2026-12-20), owner answers: the setting is a NUMBER, `cover_max_classes` (null = no limit). Clevermate: Individual null,
Squad 2, Group 3; new types and the other templates: null; one second coach stays fixed; 2b kept. Done in the engine
(`coach_load.cover_limit`), templates, `academyConfig.ts`, golden `config_current.json`, tests (test_14 params None/3, test_dynamic_config
COVER_PINS), explain text without a fixed "3". Wherever this plan says always / mostly, read null / a number. Step 3 below: the column is
`cover_max_classes int null check (>= 0)`, seed null for one-on-one, 2 for Squad (name/code match, one-time), 3 for the rest of the live
types; Settings: a number box "Most classes from a second coach", empty = no limit; a NEW type defaults to null. The cost table below was
measured with Squad uncapped: re-measure before re-recording kpi/golden.**

Status (2026-12-20, second session): **Steps 1, 2, 2b and 4 built and tested; Step 3 (web migration + Settings UI) and Step 5
(re-record, docs, commit) wait for the owner's OK on the measured cost (table below).**

| KPI gate scenario (made-up, March 2030) | before | Steps 1–2 (coach rule) | + 2b (Individual first) | option B: + solver weights I×4, S×2 (not built) |
|---|---|---|---|---|
| v1 classes / fully placed / with none | 1019 / 70 / 4 | 1018 / 71 / 4 | 914 / 63 / 11 | same as 2b |
| v1 classes given I / S / G | 141 / 260 / 554 | 140 / 260 / 554 | 307 / 218 / 315 | same |
| v2 classes / fully placed / with none | 1040 / 70 / 1 | 1040 / 69 / 1 | 949 / 55 / 3 | 944 / 61 / 9 |
| v2 classes given I / S / G | 236 / 246 / 558 | 239 / 245 / 556 | 280 / 176 / 493 | 313 / 243 / 388 |
| coach-limits classes / fully / none | 709 / 37 / 20 | 713 / 38 / 20 | 698 / 34 / 12 | 523 / 23 / 37 |
| coach-limits given I / S / G | 18 / 172 / 519 | 23 / 172 / 518 | 83 / 210 / 405 | 129 / 199 / 195 |
| students with 3+ coaches (all scenarios) | 4 | 0 | 0 | 0 |

Totals fall with 2b because one Individual hour serves 1 student and a Group hour up to 8. Built: 2b as an order only (greedy passes
and make-ups); the CP-SAT objective stays type-blind. Golden snapshot: see PROGRESS.

Was: planned, nothing built yet. Builds on top of the uncommitted pack-pass work (place.py, explain.py, golden snapshot,
test_13, DECISIONS/PROGRESS entries of 2026-12-20). One commit at the end, after the owner says yes. Never push without the word.

## The owner's rules

| Batch type setting | Rule |
|---|---|
| **Same coach: always** (to start: one-on-one types and Squad) | One coach for every class. If that coach cannot give them all, **one** second coach fills **every** missing class, even when only 1 is missing. No cap on the second coach's count (the main coach still takes the most). Never a third coach. |
| **Same coach: mostly** (Group and every other type) | The main coach takes the most. **One** second coach takes **at most 3** classes. Never a third coach. |
| Everywhere | Monthly build, make-ups, pack pass, every place a coach is chosen for a student's class. |
| Coach leave | A one-day substitute is allowed and **does not count** toward the limit. |
| Not counted | A shortfall caused by the student's own days. Students with last month's classes keep their coach (as today). |

Question 120 **answered (owner 2026-12-20): yes** — "Individual first, Squad second, Group third" is also the **placement order** when
coach hours are scarce (Step 2b). Baseline numbers before any change: scratchpad `measure_base.json` (copied into PROGRESS at the end).

## Step 1 — one shared rule (scheduler)

- `scheduler/app/config.py` (`BatchTypeConfig`, line ~125) + `app/academy_defaults.py`: new field `same_coach: "always" | "mostly"`.
  Missing value: one-on-one types → `always`, others → `mostly` (old configs and tests keep working).
- `scheduler/app/engine/coach_load.py:31-32`: replace `COVER_CLASSES, COVER_COACHES = 3, 2` with a helper, e.g.
  `cover_limit(batch_type, config) -> (max_cover_classes | None, max_other_coaches=1)`. Fix the comment.

## Step 2 — every path calls it

1. v2 `place.py` `_fill` (lines ~674/677): today 2 *other* coaches → 1.
2. v2 `place.py` `_sweep`: today gives the gap to any coach, then the next → third/fourth coaches. Restrict to main + existing cover
   coach (or one new cover coach when none). This partly ends "nobody stays short while a coach has a free hour"
   (DECISIONS 2026-12-20 line ~765, `test_6`) — write that in DECISIONS.
3. v2 routine layer: check `engine_v2/solver/model.py` / `cpsat.py` — can a student get weekly routines with 2+ coaches? If yes,
   `always` types break before make-ups start; add the limit there.
4. `_rescue` + pack: inherit through `_fill`; test asserts pack never makes a third coach. The pack side effects the owner was asked
   about (DECISIONS "Pack pass") are answered by these rules: rewrite that entry and the PROGRESS entry.
5. v1 `app/engine/dynamic_scheduler.py:417-419`.
6. "Everywhere": `compensation.py`, `compensation_request.py`, `reschedule.py`, `vacancies.py`, `waiting.py`, `option_builder.py`,
   `suggestion_engine.py`, `consolidate.py` — grep where a coach is chosen for an existing student's class.
   **Done:** `compensation_request.py` (recommended set: one other coach, cap 3 for "mostly"), `compensation.py` (an option that would
   break the rule is ranked last and marked `over_coach_rule`, still shown), `option_builder.py` (a two-coach plan only when the main
   coach teaches more, and the 2nd at most 3 for "mostly"; one-on-one plans keep one coach as before, although the build may give an
   Individual a cover coach). **Unchanged, by reason:** `consolidate.py` (moves all of a
   student's classes with one coach to one other coach: the number of coaches never grows), `reschedule.py` (one date of a whole
   class: a substitute), `vacancies.py` / `waiting.py` (lists for the Admin's choice, already the batch's own coach's students first).
7. Leave substitutes (`events.py`): find how a substitute class is marked; leave those out of the coach count.
8. `engine_v2/explain/explain.py`: new reason when the limit causes the shortfall ("a third coach is not allowed for this batch type",
   "the cover coach already has 3"), so the Action Center shows the true cause.

Already true, no change: the routine layer (`cpsat.py` ~390, `add_at_most_one` over the per-coach `p` vars) gives each student's weekly
routines one coach. Also `bench/schedule_quality.py:38,230` has its own copy of 3/2: switch it to the helper (measured on its own).

## Step 2b — placement order Individual → Squad → Group (question 120)

- New `placement_rank` in `config.py` (−distribution weight, then smallest max size, then list order). `batch_type_rank` stays for the
  order of names in sentences (`reason_text.py`, `option_builder.py`, `compensation_request.py`, `batch_type_names`): no text changes.
- Use it in `model.py` (~240 order key, ~403 needs), `place.py` `_dated_answer` (~543) and `short_order` (make-ups, rescue, sweep),
  v1 `dynamic_scheduler.py:672`.
- Check the CP-SAT objective (`class_weights`): a sort order alone may not give Individuals the hours. Test with a small scarce-hours case;
  if needed, a type factor in the weights. Measure separately from Steps 1–2.

Pack pass: no separate test; tests 14–15 read the v2 result after the pack pass, and pack trials re-run `_fill`. Checked: `_close_small`
refills through `_fill`; `_dated_answer` uses v1's placer (`_plan`, `fill_gaps` changed; `open_together` keeps each student's main coach).

## Step 3 — setting in the database and Settings page (web)

**Must go in the same commit as the template edits already made** (`web/shared/academyTemplates/*.json` and `academyConfig.ts` now carry
`same_coach`): check that the save/validate function accepts the key, or revert those template edits if Step 3 is postponed.

- New migration: `same_coach text not null default 'mostly' check (same_coach in ('always','mostly'))` on the batch types table
  (see `20261231180000_dynamic_config_model.sql:48` for `fill_order`).
- Seed once: `always` where one-on-one, or where the type's name/code matches Squad. List in the dry run which types became `always`.
  (Owner refused name matching as ongoing behaviour, not as a one-time seed — note in DECISIONS.)
- Recreate the config-JSON function and the save/validate function with their **latest full bodies** (defined in `20261231180000`,
  `20261231190000`, maybe later — grep every migration). Add `same_coach` to read, validate and update.
- `web/src/features/settings/academySetup/BatchTypesCard.tsx`: a "Same coach" select (always / mostly); forced `always` for
  one-on-one. Update the web type `BatchTypeConfig`.
- Tests: `web/scripts/db/dynamicConfig.test.ts`, `levelsAndTypes.test.ts` (pinned key lists). Audit: the save function already
  audits config changes — check.
- `npm run db:migrate:dry` only. Never apply to live without the owner. After the migration: `npm run db:engine-config`.

## Step 4 — tests (v1 and v2, parametrized like `test_coach_waves_and_packing.py`)

- Tighten `test_5` to exactly one other coach.
- `always` type: the second coach fills more than 3 classes.
- `mostly` type: the second coach is capped at 3; a free third coach is **not** used; the student is short with the new explain reason.
- Leave substitute does not count.
- Pack never produces a third coach.

## Step 5 — measure, then ask

- KPI gate and golden will likely get worse (the sweep loses its third coach). Measure the drop in classes and show the owner before
  `python -m bench.kpi_gate --update --reason "…"` or `python -m bench.golden_snapshot --record --reason "…"`.
- Run: the 3 test files, then the full scheduler suite, `npm run lint`, `npm run test:offline`.
- Update DECISIONS, PROGRESS, `docs/reference/MAP_scheduler_engine.md`. Ask the owner before the one commit.

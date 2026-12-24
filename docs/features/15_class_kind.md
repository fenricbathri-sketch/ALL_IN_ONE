# 15 · Class kind: Regular class or Tournament (owner master rule, 2026-12-23)

The owner gave this rule on 2026-12-23 as the final one ("this is the master final, just follow this"). It replaces Q127 and
widens Q78 (Sundays are tournaments). Answers to the follow-up questions are in §2 and Q128. Status: **built 2026-12-23** (local diff, not committed; migration `20261231250000_class_kind.sql` not applied). What was built: §6.

## 1. The owner's rule (as given)

1. **Every Sunday is a tournament day.** A student who is in the schedule on a Sunday plays a tournament there, unless an admin
   explicitly makes it a regular class for that student.
2. **Exceptions happen.** When an admin creates a class by hand, on any day (not only Sunday), the app asks:
   **Regular class or Tournament?**
   - Tournament on another day (Monday–Saturday) is accepted.
   - Regular class on a Sunday is accepted.
3. **Tournaments have no limit.**
   - No cap on players: one tournament may have any number of students (50 or 100 are fine).
   - A student may play any number of tournaments in a month.
   - An admin may explicitly run a tournament at any time, and it must be accepted.
4. **Over the monthly classes is allowed when an admin gives it.** A student who already has all their monthly classes may still get
   another tournament or regular class from an admin. It may be a make-up after a leave, or an extra for a student with perfect
   attendance. It must be accepted, never refused for the quota.
5. **Sunday pairs.** Levels 3 & 4 play one tournament, 5 & 6 one, 7 & 8 one, 9 & 10 one.
6. **Who is eligible.** Only students of Levels 3–10 play the Sunday tournaments. Levels 1 and 2 are not eligible.
7. **Admin override.** An admin may explicitly put a student of any level with any students in a tournament.

## 2. Follow-up answers (owner, 2026-12-23)

| Question | Answer |
|---|---|
| What has no limit? | Players per tournament (free, any number); tournaments per student per month (any number); an admin-made tournament is always accepted. A tournament still counts as a class the student attended. Going over the monthly classes is allowed when an admin gives it (make-up or extra). |
| A tournament on a day the student already has a regular class | **The tournament is extra.** The student keeps the regular class and also plays. This replaces today's rule, where the class became the tournament or the student gave up their last class of the month. |
| Levels 1, 2 and any level above 10 | Not eligible for the Sunday tournaments ("only those students can attend"). |
| Admin putting a student into another level's tournament | Allowed with a **short reason**, shown in the history and written to the audit log. Coaches can never do it. |

**Interpretation (safest reading, to confirm in the walk-through):** "not eligible" (rule 6) is about the automatic Sunday
tournaments. The admin override (rule 7, with its reason) still lets an admin place a Level 1 or 2 student, or a level above 10,
in a tournament, because rule 7 says "any level".

## 3. What exists today (map, 2026-12-23)

- `class_sessions.kind` ∈ `regular | tournament | demo | extra` (`web/supabase/migrations/20261115000000_clevermate_core.sql:290`);
  details in `class_sessions.tournament`.
- Two tournament modes (`20261126000000_tournaments.sql` header):
  - **Automatic:** the engine builds Sunday tournaments, each eligible level its own unless levels share a group, 1 hour at
    `tournament_sunday_slots` (09:00, 10:00, 11:00), run by the level's coach, inside the monthly classes.
  - **Academy tournaments** (manual / grand / weekday) through a change set on the Tournaments page (preview → apply → undo).
    A student's regular class that day *becomes* the tournament; a student without a class that day gives up their last class
    (never over the quota). **Both parts change under §2 (extra, over quota allowed when the admin gives it).**
- Level groups: `curriculum_levels.tournament_day` (`none | sunday`) and `tournament_group` (1–20). The engine's group id is
  `T{tournament_group or number}` (`scheduler/app/clevermate_config.py:200-206`), so levels with the same group number play
  together. Use group numbers that cannot collide with an ungrouped level's number (e.g. 3, 5, 7, 9).
- Limits in the configuration (`web/shared/academyConfig.ts` `tournaments`, `scheduler/app/academy_defaults.py`):
  `min_size` 2, `max_size` 20, `per_student_per_month` (null), `scheduling.tournaments_count_in_quota` (null),
  `scheduling.regular_classes_on_sunday` (null = each engine as before; `closures.py:40-52`, `coach_load.py:68`).
- Strict grouping check: `scheduler/app/engine/rule_engine.py:377 check_tournament_grouping` (also a `friday_levels` clause),
  used by the validator (`rule_engine.py:731`), `baseline_service.py`, `master_data_service.py`.
- Hand-made classes in the engine: `POST /api/schedule/{schedule_id}/create-class-for-student` (`routers/schedule.py:771`),
  `POST /api/schedule/{schedule_id}/classes` (`:859`), `POST /api/schedule/exception/validate` (`:1032`, already takes
  `is_tournament`), `POST /api/schedule/exception/apply` (`:1089`), revert (`:1191`). Web: `src/features/schedule/engineApi.ts`
  (`is_tournament`, `tournament` on classes), the Tournaments page (`src/features/absences/TournamentsPanel.tsx`, change sets in
  `web/server/core/changeSets.ts`).
- Engine v1 places regular Sunday classes while `regular_classes_on_sunday` is null; Engine v2 does not (Q78). Under rule 1 a
  Sunday is a tournament for both engines.

### 3.1 Every hand-made class path (step 1, mapped 2026-12-23)

How the choice reaches `class_sessions.kind`: an engine exception record keeps `after.tournament` (a dict) →
`effective_schedule_service` copies it onto the class (`target_cls` / `new_cls["tournament"]`) → `classify_tournament` says
"tournament" when the dict is there (Clevermate profile) → `web/server/lib/sessions.ts` publishes `kind = 'tournament'` and
`tournament = {...}`. No dict = a regular class. Nothing else decides the kind.

| Path | Screen → server → engine | Carries the choice |
|---|---|---|
| New class by hand | Day planner / Full schedule → `ClassEditor` (mode new) → `newClassProposal` → `checkChange` (`/schedule/exception/validate`) → `saveChange` (`/schedule/exception/apply`) through the staff-only engine proxy | **Yes (this feature):** the question "Regular class or Tournament?" sets `after.tournament` |
| Add a student to a class | `ClassEditor` (edit) → `addStudentProposal` → validate / apply | The class keeps its kind; validate now uses the class's own `tournament` (it ran the regular-class rules before) |
| Tournaments page | `TournamentsPanel` → `/api/tournaments/plan` → `/preview` → change set apply (`apply-many`) | Already a tournament (`tournament.kind` manual / grand); now extra (§4 step 4) |
| Make-up / compensation | Absences, Holidays, Compensation requests → `optionOp` (`add_class` new class, or `add_student` into a class or a tournament) | A make-up keeps its own kinds (join a class, join a tournament, new class); not asked again |
| New student's classes | `studentLifecycle.ts` `add_class` (engine-planned) | Regular classes the engine planned; not hand-made |
| Action Center fixes | engine `add_class` / `add_student` ops | Engine suggestions; not hand-made |
| API only (no screen calls them) | engine `POST /api/schedule/{id}/create-class-for-student`, `POST /api/schedule/{id}/classes` | Not changed: no screen calls them (a regular class, as before) |

### 3.2 Design decisions for the build (2026-12-23; also in `docs/DECISIONS.md`)

- The choice travels as `after.tournament = {kind: 'by_hand', label, levels, duration_minutes, extra: true}`. Regular = no dict.
- `tournament.extra = true` marks a tournament made under this rule (by hand, and Tournaments-page tournaments from now on). The
  engine's month count leaves its seats out (seats that are make-ups already count as make-ups), so a rebuild never sets aside
  or trims a regular class because of it. Attendance counts it as attended but it never uses a class of the month (Q128);
  a class an admin gives over the month's classes (a regular one) counts, and is shown as "extra classes", never as an error.
- "One Class Per Student Per Day" (since Q134 saved only with a reason, §7a; at one time never) keeps refusing two regular classes or two tournaments on one day. A
  regular class and a tournament on one day are allowed when their times do not overlap; at the same time they are still
  refused (a student cannot be in two places). The Action Center's "Two classes on one day" follows the same rule.
- Override (rule 7): a student whose level is not one of the tournament's own `levels` breaks the hard, overridable rule
  "Tournament Across Levels": saved only with the admin's kind and reason (the existing rule-exception flow, ≥ 5 characters),
  kept on the exception record and in the engine audit row of the same transaction, plus the web audit line. A Sunday
  (automatic) tournament also keeps its eligibility check. A hand-made tournament's levels are the class level's Sunday group
  (e.g. Level 3 → Levels 3 and 4), else the class level alone.
- `max_size` null = no cap (column made nullable). The Settings field empty = "No limit".
- v1 follows the Sunday rule in the Clevermate profile only (the reference profile and its tests keep their old Sundays).

## 4. Build plan (each step: failing test first, then the code, then docs; migrations start at `20261231250000`, not applied)

1. **Map before building.** Trace every hand-made class path, from each web screen through the server and the engine routes to
   `class_sessions.kind` at publish (how `is_tournament` / `tournament` becomes `kind = 'tournament'`). List each place that has to
   carry the choice.
2. **Configuration (migration 250000, a configuration change with history, copied from the block in `20261126000000`):**
   - Levels 3–10 `tournament_day = 'sunday'`, groups 3&4 → 3, 5&6 → 5, 7&8 → 7, 9&10 → 9.
   - Levels 1, 2 and above 10 `tournament_day = 'none'`.
   - `max_size` = no cap (null, or a value the checks read as "no cap"); `per_student_per_month` = null.
   - The Settings screens must show "no limit".
   - Only levels that exist. Audited. Version bump.
   - Defaults for a new academy in `academy_defaults.py` / `shared/academyConfig.ts`.
   - Never hard-code level numbers in engine code: the groups are data.
3. **The question on every hand-made class: "Regular class or Tournament?"** (staff only; coaches never create classes this way):
   - The default answer is Tournament on a Sunday and Regular class on other days.
   - The choice travels to the saved class (`is_tournament`) and to `class_sessions.kind` at publish.
   - A regular class on a Sunday and a tournament on a weekday are both accepted, and survive a rebuild: Build's set-aside and
     v2's Sunday rule must not drop them.
4. **Tournament is extra, and admin-given classes may go over the monthly classes.**
   - Change the academy-tournament apply: the student keeps their regular class, and no "last class of the month" is given up.
   - An admin-made tournament or class beyond the quota is accepted. Attendance counts it (over quota or as a make-up), with the
     quota math in SQL, inside the existing attendance functions. If `attendance_submit` / `finish_class` / `absence_detect` change,
     copy the 248000 bodies.
   - Check how over-quota attendance is shown (`over_quota_attended`) so the admin sees "extra" or "make-up", never an error.
5. **Admin override across levels or groups.**
   - A staff-only override flag on the tournament or class, with a required short reason, written to the audit log in the same
     transaction.
   - Every grouping check respects it: `check_tournament_grouping` (and its `friday_levels` clause), the validator, the baseline
     and master-data checks, and Build's set-aside.
   - Prove a coach is refused, with a test.
6. **Sunday = tournament for both engines.**
   - A student scheduled on a Sunday plays a tournament unless an admin made it a regular class.
   - v1 follows the same rule as v2. The setting `regular_classes_on_sunday` keeps its meaning: ON = regular Sunday classes for
     everyone.
7. **Gates.**
   - Golden: the Sunday pairs and the v1 Sunday rule change the engine's answers. Record again only with this reason (the owner
     approved this change on 2026-12-23): `--record --reason "class kind: Sunday pairs 3&4/5&6/7&8/9&10, tournaments without
     limits, v1 Sunday = tournament (owner 2026-12-23)"`. Measure the effect on a temporary configuration first. `npm run db:engine-config` is safe: it builds an
     in-memory database from the migrations and writes `scheduler/bench/golden/config_current.json` (never the live database).
   - KPI: never re-record. If the KPI changes, stop and ask.
   - Route `auth` plus a coach-refused test, the audit row in the same transaction, empty, error and mobile states,
     `npm run lint`, `test:offline`, and the scheduler tests.

## 5. Open (ask the owner before building, if still unclear)

- Who runs a paired Sunday tournament (e.g. Level 3 & 4): **answered 2026-12-24, §7** (any coach, the fewest classes first).
- With four pairs and three Sunday slots (09:00, 10:00, 11:00), two pairs share a slot (different coaches) or a fourth slot is
  needed. The engine decides today; check that it still places all four. **Checked 2026-12-23 (golden snapshot, made-up
  academies):** both engines place all four pairs on every Sunday of the main academy (one tournament per pair; no regular
  Sunday class). In the smaller made-up academies every pair gets a tournament when one of its levels had one before; a pair
  whose levels had none before (not enough Sunday players) still has none.

## 6. Built (2026-12-23)

| Step | What | Where | Tests |
|---|---|---|---|
| 1 | The map of every hand-made class path | §3.1 | – |
| 2 | Sunday pairs 3&4 / 5&6 / 7&8 / 9&10, Levels 1–2 and above 10 not eligible, no player cap, no most-a-month limit: a change with history (version, snapshot, audit row), only for levels that exist. `tournament_max_size` nullable (empty = no cap); the engine reads empty as one very large number (`TOURNAMENT_NO_CAP`). Settings → Tournaments: most players empty = "No limit". New-academy defaults (`clevermate_standard.json`, `academy_defaults.py`) | migration 250000, `clevermate_config.py`, `TournamentsCard.tsx` | `scripts/db/classKind.test.ts`, `tests/test_dynamic_config.py` |
| 3 | The class editor asks **Regular class or Tournament?** on every new class (Tournament by default on a Sunday); the choice travels as `after.tournament` (`kind: 'by_hand'`, the level's Sunday group as its levels, `extra: true`) to `class_sessions.kind`. The browser check uses the class's own kind (it ran the regular-class rules before). API-only routes are left as they were (no screen calls them) | `ClassEditor.tsx`, `changes.ts`, `routers/schedule.py` validate | `tests/test_class_kind.py` (validate + apply through the API) |
| 4 | A tournament is **extra**: the Tournaments page keeps everyone's regular class (no remove / cancel, no "last class of the month"); a student whose class is at the same time is left out. `tournament.extra` seats never use a class of the month: the engine count (`month_count.counted`, `extra_classes`) and `attendance_quota_rows` (the latest body, from 244000, plus this clause; a make-up seat stays a make-up; tournaments published before keep counting). Over the month's classes is shown as "extra classes" (warning), never as an error | `compensation.tournament_plan`, `routes/tournaments.ts`, `TournamentsPanel.tsx`, migration 250000, `attendance.ts`, Approvals / Attendance / My students / Student profile / Month end | `tests/test_class_kind.py`, `server/lib/tournamentClassKind.test.ts`, `scripts/db/classKind.test.ts` |
| 5 | Override across levels: a student whose level is not one of the tournament's own levels breaks **Tournament Across Levels** (hard, overridable): saved only with the admin's kind and reason, kept on the exception record and in its engine audit row (same transaction); the web audit line names the class kind, the rule and the reason. The Sunday tournaments keep their eligibility check. Coaches are refused (403) on every path | `rule_engine.py`, `routes/schedule.ts` `editedClass` | `tests/test_class_kind.py`, `scripts/security-offline.ts` (5 new checks) |
| 6 | Sunday = tournament for v1 too (Clevermate profile): no regular Sunday class unless "Regular classes on Sunday" is ON. "One Class Per Student Per Day" (never overridable) lets a regular class and a tournament share a day when not at the same time, also in apply-many and the Action Center's "Two classes on one day" | `closures.py`, `rule_engine.py`, `routers/clevermate.py`, `attention_issues.py` | `tests/test_days_off_and_tournaments.py`, `tests/test_class_kind.py` |
| 7 | KPI: v1 moved (the KPI month has automatic tournaments off), owner OK (Q128) → baseline recorded with the reason. Golden: recorded with the §4 step 7 reason after measuring (last on 2026-12-24: an earlier recording held a build the solver's wall clock had stopped on a busy computer, so a build answer now says when that happens and `--record` refuses it; DECISIONS 2026-12-24). The golden's "before" check gives the 2026-12-16 document what migration 250000 writes (`bench/golden_snapshot.seeded()`, overwriting, as the migration does). The fingerprint pins of the current configuration moved on purpose (`CLASS_KIND_PINS`); the pins of the 2026-12-16 document did not | `bench/kpi_baseline.json`, `bench/golden/snapshot.json.gz`, `bench/golden_snapshot.py` | `tests/test_kpi_gate.py`, `tests/test_golden_snapshot.py`, `tests/test_dynamic_config.py` |
| 8 | **The whole-schedule rule check follows the class kind** (2026-12-24, was the release blocker: every month with Sunday pairs said "Validation Failed", also in the Excel file). A tournament may hold its own levels (without levels of its own: one tournament group); a regular class and a tournament on one day stand together when not at the same time; an extra tournament never uses a class of the month; a coordinator may run a tournament; the day, time, coach hours and batch types of a tournament an admin made are the admin's choice (also on a day a student is marked not free; the academy's opening hours still count). Still found: a student outside the tournament's levels (also when every player is), two of a kind on one day, two classes at the same time. **Who runs a pair (Q130):** the first version (a coach of both levels first) was replaced the same day by the owner's rule in §7. **Saving:** an admin's own tournament, or a student who joins one, is no longer refused for the coach's levels (the rule book calls it a soft rule); a regular class still is | `validator.py`, `tournaments.py`, `month_count.extra_seat`, `routers/schedule.py` `apply_exception_api` | `tests/test_class_kind_rule_check.py` |

Left as it was, on purpose: a make-up that joins a tournament (Absences / Compensation) keeps its own flow; a batch of
several engine adds that joins a tournament still takes the fast path's one-class-a-day check (a new tournament never does).
The engine's rule text still says "Each eligible level plays its own Sunday tournament" (only "2 or more players" is new):
the text is part of the configuration fingerprint, and a new sentence would mark the months of an academy that already
groups levels "out of date" with no change of its own. The Tournaments page says "Each eligible level or group of levels".

Release order: the engine first, then migration 250000, then the web app (`docs/DEPLOYMENT.md`). The engine from before reads
the player cap as a number and would fail on the empty cap the migration writes.

## 7. Who runs a tournament (owner rule, 2026-12-24; answers Q130). Built, local diff

The owner's rule: **any coach can run a tournament, level does not matter. The coach with the fewest classes takes it.** An exception for
one day stays on that day and is information, not a mistake. When the academy uploads its own Excel, its Sundays are followed.

| Part | How it works now | Where |
|---|---|---|
| Who may run one | Every active coach, also with the role "Tournaments only" and the academy's coordinator (before, the engine left both out). Not: a coach with the role "excluded", one who is on leave or a break, outside their hours, busy, or at their most classes of the day or week. "Last resort" only when nobody else can | `tournaments.TournamentCoaches` |
| Who takes it | The fewest classes of that month (every class counts, tournaments too). Equal: the coach of the levels first. Equal coaches therefore take turns between Sundays. The engine tries other splits of the day's coaches before it leaves a tournament without one | the same class |
| When it is decided | Again after the month's other classes are placed, so the real numbers count | `settle_tournament_coaches`, `scheduler._run_engine` |
| The academy's Excel | A Sunday class with 2 or more students, one of whom may play, is a tournament with the coach and time written there. Every month built after that month is published keeps both; new students of the level join it. A coach who is away, or who runs another one at that time, is replaced on that day only. Different coaches on different Sundays are one tournament, and the most common one repeats for all its players. Somebody left alone in it plays with the others of their level. One student alone, regular Sundays ON, manual tournaments, or a month before the academy's tournaments start (`tournaments_auto_from`; so the Sundays of an Excel for December 2026 are not followed in January: owner 2026-12-24, Q132): it stays a regular class | `mark_excel_sunday`, `excel_sundays`, `routers/excel_start.py`, `reference_scheduler.py` |
| Levels from the Excel | The upload adds the levels a coach teaches in the file. Running a Sunday tournament is not teaching, so it adds no level | `excel_sunday_rule` (engine) and `web/server/lib/excelMatch.ts` |
| Only that day | A tournament never becomes part of the weekly pattern | `baseline_service.compute_recurring_patterns` |
| Information, not a mistake | A tournament's rule break that an admin saved with a reason is listed as information: Validate shows "N for information", the Excel file has a sheet INFORMATION. It never stops a month. Also information: the Excel's own coach outside their hours or above their most classes of the day. Only for tournaments; a regular class saved with a reason stays a violation (owner 2026-12-24, Q131) | `validator.py`, `FullSchedule.tsx`, `monthly_matrix_excel.py` |
| Suggestions | The class form and the Tournaments page name the free coach with the fewest classes under the coach field; the admin presses Choose, nothing is chosen for them. The same order in a break handover, in rescheduling a tournament, and for the tournament of a coach who left. Handover and reschedule show a coach who is not at work then, or at their most classes, last and with the reason: an admin may still choose them | `GET /api/tournaments/coaches`, `SuggestedCoach.tsx`, `handover.py`, `reschedule.py`, `effective_schedule_service.py` |
| Its ID | `TRN_<day>_L<levels>_<start>`, never the coach who runs it: another coach may run it after the next build, and what an admin changed in it still finds it (also changes saved with the old ID). A tournament of the academy's Excel also has the coach written there, who does not change. When a saved change no longer finds its ID: the tournament of that day for the same levels, else the one with more than half of the players it had, else none (Build sets the change aside and says so); never another tournament | `tournaments.tournament_id`, `effective_schedule_service.py` |
| Saving | No level check for a tournament's coach, also when a batch is given to another coach; regular classes keep it | `routers/schedule.py` |

**Security.** All of it is behind the staff-only engine proxy. An admin's reason never reaches a coach: it is not in the class's `tournament`
data; Validate, the monthly Excel and the staff's schedule answer have it, and all refuse a coach (`scripts/security-offline.ts`).

**Tests.** `scheduler/tests/test_tournament_coach.py`, `scheduler/tests/test_excel_sunday.py`, `web/server/lib/excelMatch.test.ts`.

**Found and repaired on the way.**

- `reassign-batch-coach` with only class IDs gave the new coach **every** class of the month. Now only those classes. (No screen sends only IDs.)
- The Excel reader returned a level's place in the academy's own order instead of its number: with a changed order, "Level 3" could be saved as
  Level 4. `config.level_id()` now gives the number. While the order is 1, 2, 3, … nothing was wrong.
- A tournament moved to another month (`move_class`) became a regular class there. It stays a tournament.
- "Give the class to X" (a coach who left) moved **every** Sunday of the month, and "Level 3" also took "Level 3 + Level 4 Sunday Tournament"
  along. A tournament now goes alone; its name only matches in full.
- The ID of a tournament held the coach's name. With "fewest classes first" the coach can change with every build; a change an admin had
  made was then lost, or became a second, regular class for the same players.
- In the class form, a tournament moved to another month became a regular class there (`moveProposal`). It stays a tournament.
- Handover and reschedule offered a coach who does not work on Sundays first, because they have the fewest classes.
- The Excel's Sundays: two coaches taking turns could split one tournament in two, two level pairs of one coach became one tournament.
- (Second review, 2026-12-24.) A change of a tournament that is not built any more (too few players) could cancel or change **another** tournament
  of that day: one shared player, or the same coach and time, was enough. See "Its ID".
- Giving a tournament to another coach kept its player list of that day for ever: somebody who joined the academy later did not play, somebody
  who moved up played twice. A saved change now only takes out and adds the players the admin did.
- Attendance stopped at 40 players (Finish class, the review, direct entry), and a review cut a longer list without a word. Now 500, which only
  stops a broken request; the check of who may be marked asks in parts of 40.
- Validate: one excused tournament made a coach's whole day information; now the reason covers that tournament only, and for a coach's hours
  only the coach, day and start it was given for. "The Excel says so" needs the Excel's time too, and for the most classes of a day every class.
- A second guest from another level: the check said "Already like this" and the save refused. Both now ask for the reason.
- Class form: the student search showed one level only; for a tournament it shows everybody. "Different level" compares with the tournament's levels.
- Tournaments page: a preview from before a change could be saved; switching to the grand tournament kept the other form's fields; a failed
  load showed "Loading…" for ever. Full schedule: Validate's answer stayed for another month and after a repair.
- Reschedule did not show why a coach comes last. It does now.
- Texts from before the 2026-12-23 rule on the Tournaments page and in Settings ("the level's coach", "one class of the 12") are corrected.

**Known limits (not new with this rule, not changed).**

- A build does not look at classes an admin made by hand in that month: it can give their coach a tournament at the same time. Validate shows
  the overlap afterwards. The suggestions in the forms do count them.
- The start of a tournament is chosen by how many players can come; whether a coach is free then comes second.
- The most classes a week of a coach is counted inside one month, so a week over two months can go over it.
- Only with a most-players limit (the academy has none): when a group is split in two, a change saved for the second part can miss after a build
  that shares out the players differently.
- Only when "Regular classes on Sunday" is switched ON after an Excel month: the Excel's coach can get a regular class and a tournament at one time.
- When no coach is free for a Sunday tournament, the engine knows why but no page says it.
- Reschedule: a day keeps its dot ("a free slot") when the only free coaches for the tournament do not work then; the reason is next to the coach.
- A **regular** class given to another coach keeps the player list of the day it was changed (as before this rule).

### 7a. Missed extra tournaments and make-ups (owner 2026-12-24, Q133; built the same day, not applied or released)

| Rule | Where |
|---|---|
| A missed **extra** tournament opens no absence case. A make-up seat in it, an engine's Sunday tournament and a regular class do, as before. The student still shows as absent. | `absence_detect` (migration `20261231248000`), `app_private.missed_extra_tournament` (migration `20261231252000`) |
| A holiday on an extra tournament owes nothing: no case, no suggested make-up, and it is not counted as a class of the month. | `compensation.holiday_plan` (`nothing_owed`), `holiday_cancelled` in the effective schedule, `server/routes/holidays.ts` |
| The app never books a make-up by itself. It lists the absence and suggests; an admin chooses and confirms. | unchanged |
| The admin may choose a **new class** or a **seat in any class of a day, of any level or batch type**. | Action Center → Absences → Reschedule → *Choose it yourself* |
| A make-up may break a rule with a reason (5 characters or more). The engine names the rules, the preview shows them, and the audit log keeps the rules and the reason. | `POST /api/plans/makeup-check` (engine), `makeupAgainstRules` (`server/routes/absences.ts`), `change_set_applied` (migration `20261231251000`) |

**Ordinary classes too (owner 2026-12-24, Q134).** Two rules that no reason could change before (Q73) now show the warning and accept a reason, for
a make-up and for an ordinary class: a second class of a student that day **at another time**, and mixed batch types. The reason must be given
for that rule by name (`rule_engine.ASK_BY_NAME`): a reason for another rule says nothing about it. Still refused, because a reason can't make
them work: the student in two classes at one time, the coach in two classes at one time (unless parallel classes are on), a day on a break (end
the break first). The engine itself never plans or suggests such a class. The Reschedule window of the Day planner offers no
such day and points to *Edit*, which asks for the reason. A class saved against a rule stays listed by Validate (Q131), and the Action Center shows "Two classes on
one day". A Build leaves it for the admin (`clashing_changes`, reason `approved`), as long as the two classes are at different times.

**After such a class is saved (review 2026-12-24).** One table for what happens later, each line with a test (`tests/test_after_a_second_class.py`):

| What | Rule | Where |
|---|---|---|
| A day that has passed | Adding, moving or deleting a class there shows the warning "Past Date" and asks for a reason that names it (before: saved without a word). Example: on 24 December an admin corrects a class of 20 December and writes "the class was at 6 PM". A make-up, a move from the Reschedule window and the engine's suggestions still never go into the past. | `rule_engine.past_date`, `schedule/exception/validate` and `apply`; delete box in `ClassEditor` |
| Undo | Refused with the names when it would put a student or a coach in two places at one time. Undo of a holiday asks for all its changes together before the first one is taken back. | `engine/undo_check.py`, `server/core/changeSets.ts` |
| Restore of a deleted class, handover to a new coach | An approved second class at another time is no obstacle; two places at one time always is. | `deleted_classes._conflicts`, `engine_v2/handover.py` |
| "Give the class to …" | Only classes from today on. A class at a time the new coach already teaches stays on the list, and the message says how many. | `reassign-batch-coach`, `awayNote` |
| Edit with a new student list and a new time | What is checked is what is saved: who leaves, who joins, then the move with the new list. | `editSteps` (`features/schedule/changes.ts`) |
| Length of a class | Rules about time use the class's own length (a tournament of 90 minutes ends after 90 minutes, not after 60). | `Placement.minutes` |
| The engine's five older direct edits (`manual-edit`, `assign-student`, `create-class-for-student`, `classes`, `class/<id>`) | Not reachable any more: no screen used them and they skipped these checks. | `BLOCKED` in `server/routes/schedule.ts` |

**Left as it is.** With a most-players limit, the rule text in Settings still says "run by that level's coach": the text is part of the
configuration's fingerprint, and changing it would mark the built months of such an academy out of date. Without a limit (the academy after
migration 250000) it says the new rule.

# 14. Dynamic academy configuration

Any academy describes how it works in Settings; the scheduling engine and every page run only from that description. Built from
`prompts/DYNAMIC_ACADEMY_ENGINE_PROMPT.md`; plan and progress in `docs/PLAN_DYNAMIC_ACADEMY.md`; every page, route and endpoint in
`docs/CONFIG_COVERAGE.md`. Our own academy is the saved template **Clevermate standard**.

## 1. Rules of the model

1. **One store, one document.** Settings live in the tables below. `public.academy_config_json()` turns them into one JSON document; the web
   reads it through `server/core/config.ts`, the engine through `scheduler/app/clevermate_config.py`. Nobody reads a setting anywhere else.
2. **One writer.** `public.academy_config_save()` checks, previews, versions and audits every change in one transaction.
3. **Adding never breaks.** New keys are only added, so the database, the engine and the web can be updated one after the other.
   - *Saving:* a new key that is missing keeps its value (`app_private.cfg_complete`). That covers the topics `basics`, `coach_rules` and
     `timetable`, single keys of every topic, and single keys of a listed level, batch type or weekday. A topic that existed before, or a
     level, batch type or weekday that is not listed at all, is still an error: it would mean a broken page, not an older one.
   - *Reading:* a key that is missing means the Clevermate standard. For the engine these values are in one file,
     `scheduler/app/academy_defaults.py`; a test compares them with `web/shared/academyTemplates/clevermate_standard.json`.
4. **Nothing in use is deleted.** A level or batch type is hidden (`active = false`); the preview lists who must move first.
5. **Undo** puts an older version through the same check, preview and save.
6. **Every build names its version.** `config_version` is in the engine's answer and in `schedule_months.build_summary`. It is not a
   setting: a new version with the same settings does not make a built month "Out of date".
7. **A new setting does not make old months "Out of date".** The engine compares a built month with today's settings by a fingerprint. A
   setting added after step 0 counts only when it differs from the standard (`ADDED_SETTINGS` and `original_form` in
   `academy_defaults.py`). A step that takes a field away must put the old value back there.

## 2. The document

Value in the last column = Clevermate standard.

### 2.1 `basics` (`academy_settings`)

| Key | Meaning | Values | Standard |
|---|---|---|---|
| `mode` | How classes are held | `online`, `offline`, `hybrid` | `online` |
| `timezone` | What "today" and every printed time follow, in the engine, the database, the server and the pages (Settings → Opening hours). Class times are stored as written and never shift | any IANA zone | `Asia/Kolkata` |
| `week_starts_on` | First day of a week in week views, the spread of classes over a month and a coach's most classes a week. Class reports and Coach attendance always run Sunday to Saturday (question 103) | 0 Monday … 6 Sunday | 0 |
| `level_display` | How a level is shown on every page, in calendars and Excel files. The sentences the engine and the database write keep "Level 3" | `number` ("Level 3", "L3"), `name` ("Beginner") | `number` |
| `template_key` | The template the academy started from | a template key | `clevermate_standard` |
| `setup_done` | The setup wizard was finished or skipped (§3); off = it opens by itself for a Super Admin | yes / no | yes |

The academy's name stays in Settings → Academy (`app_settings.academy_name`).

### 2.2 `levels` (`curriculum_levels`, 1 to 50)

| Key | Meaning | Standard |
|---|---|---|
| `number` | Stable key, never changes | 1–10 |
| `name`, `short_code` | Shown names ("Tactics Starter", "L3"). No two levels have the same short name; empty = `L` + number | the curriculum's names, `L1`–`L10` |
| `sort_order` | Order in every list; also what "next level" means | 1–10 |
| `rating_min`, `rating_max` | The form for a new student suggests the level its FIDE rating fits | empty |
| `isolated` | Never shares a class with another level | 1 and 2 |
| `tournament_day` | `sunday` = plays the regular tournaments, `none` = does not | 3–10 `sunday` |
| `tournament_group` | Levels with the same number play together | empty (each its own) |
| `active` | Off = **removed**: gone from every list about today, old records keep it | all on |

**Removed levels (2026-12-22, `docs/LEVELS_CUSTOMIZABLE_PLAN_2026-12-22.md`).** Every picker, filter, chart and count shows the
levels in use, in the `sort_order`, plus a removed level only while a shown record still has it, marked "(removed)" (one helper:
`shownLevels` / `levelList` in `shared/levels.ts`; the Curriculum page, the topic picker and "Mark as learned" use `inUseLevels`).
Name look-ups (`levelLabel`, `levelCode`) keep every level. A removed level keeps its place in the order, so its neighbours never
become neighbours for the engine. Settings → Levels folds the removed levels under *Removed levels* with **Bring back** and
**Delete**: `POST /api/academy-config/levels/:level/delete` → `academy_level_delete` (staff, Settings PIN, audited; refused while the
level is in use, ever used, or the only level of a slot window). Coach rows of a removed level stay and are filtered when read
(`levelsNow()` in `server/core/config.ts`). After a Delete or Bring back every open screen reloads the levels (live `config` /
`curriculum` versions, `AuthContext`). "Next level" in the student profile is the next level in use in the order.

**Deleting a batch type (owner 2026-12-22).** Like a level: in Settings → Batch types a type in use has **Remove** (hidden when
saved) and **Delete** (Save hides it, then it is erased if nothing ever used it); a hidden type has **Bring back** and **Delete**
(behind a strict confirm, not while there are unsaved changes). `POST /api/academy-config/batch-types/:code/delete` →
`academy_batch_type_delete` (staff, Settings PIN, audited with the whole row, one new configuration version). Refused while the type
is in use, when anything ever had it under any of its spellings (code, the engine's code, name, other spellings: students of any
status, classes, the engine's batches, ID counters, compensation requests, coach attendance, handovers, tournaments), or when a slot
window is only for it (an empty list would mean every type). It is taken out of the other slot windows and the tournament types; ID
counters are never touched. The setup wizard does not erase hidden types.

**ID start (`academy_settings.student_id_start`).** New student IDs are the start + the batch type + the level's counter (`CMG3001`).
Clevermate's start is `CM`. The setup wizard suggests the academy's initials (`shared/studentIds.ts`); Settings → Batch types →
Student IDs changes it (`GET / PUT /api/academy-config/id-start`, Settings PIN, audited). IDs already given never change.

### 2.3 `batch_types` (`academy_batch_types`, any number)

| Key | Meaning | Standard (Individual / Squad / Group) |
|---|---|---|
| `code` | 1–4 letters, never changes | `I` / `S` / `G` |
| `engine_code` | The code stored in built schedules; equals `code` for new types | `I` / `L` / `G` |
| `aliases` | Other spellings accepted in imports | – / `L` / – |
| `name` | Shown name | |
| `min_size`, `max_size` | Students per class | 1–1 / 4–4 / 7–8 |
| `one_on_one` | The coach has only this student | yes / no / no |
| `under_size_policy` | Fewer than `min_size`: `flag` (allowed, shown in the Action Center), `block` (the engine starts none that small; staff still can, and a class that exists is never closed), `allow` (not shown) | `flag` |
| `monthly_quota` | Monthly quota of this type (1–31). Used only while `scheduling.quota_scope` is `batch_type`; then every type in use needs one | empty |
| `class_minutes` | Length for this type; empty = the window's or the academy's. **Not built yet, refused (§2.9)** | empty |
| `level_mixing` | `same_level`, `neighbour_levels`, `any`; empty = the academy's | empty |
| `can_run_parallel` | May run beside another class of the same coach | no |
| `distribution_weight` | Above 1: these students are placed earlier | 1 |
| `fill_order` | `fill_existing_first` or `balance_sizes` | `fill_existing_first` |
| `cover_max_classes` | Most classes ONE second coach may give a student in a month when the main coach can't give them all (never a third coach; Sundays and a one-day leave substitute don't count). 0–31; empty = no limit. A new type starts empty (owner 2026-12-20) | empty / 2 / 3 |
| `student_id_prefix` | Start of new student IDs; empty = `CM` + code | empty |
| `sort_order`, `active` | Order; hidden when off | 1 / 2 / 3, on |

Batch types never mix. Which types play tournaments is `tournaments.batch_types` (one place only).

### 2.4 `windows`, `hours` and `morning` (`academy_slot_windows`; copies in `academy_hours` and `academy_settings`)

**`windows` is the one place for opening times** (since build step 4b): any number of named windows per weekday.

| Key | Meaning |
|---|---|
| `weekday`, `name` | 0 = Monday … 6 = Sunday. Morning, Afternoon, Evening or the academy's own name, once per weekday |
| `opens`, `closes` | "HH:MM". Windows in use never overlap; one may start where another ends |
| `kind` | `standard`, or `permission_only` (only students who prefer mornings or have an exception) |
| `class_minutes`, `slot_step_minutes` | Length of a class, distance between start times; empty = the academy's (60 and 60). An own `class_minutes` is **not built yet, refused (§2.9)** |
| `batch_types`, `levels` | Only these may use the window; empty = all |
| `active` | Off = kept, but not used |

Standard: Monday–Saturday Evening 17:00–21:00, Sunday Day 09:00–15:00, and a switched-off permission-only Morning 06:00–08:00 Monday–Saturday.

- **Days off.** A weekday without a window in use is a weekly day off. Nothing of any kind is planned on it, also not a class repeated from a
  published month. With a fixed monthly count (`quota_mode` `fixed`, the standard) its students get their count on other days; with
  `usual_weekdays` the switch `scheduling.move_classes_of_closed_days` decides: on (the standard), they get as many classes on other days; off,
  the classes of that weekday fall away and are not owed. A holiday of one date is not moved in that mode. Every part of the engine asks
  `scheduler/app/engine/closures.py`, where a day off is a holiday of the whole academy. A published month itself never changes, and an Admin
  may still add a class by hand with a reason.
- **Breaks.** Between two windows with a break no class may start or run. Windows that follow each other without a break count as one. The
  availability of students and coaches is still checked from the first opening to the last closing of a day.
- **`hours` and `morning` are worked out from the windows** (first opening to last closing of the standard windows; the permission-only ones)
  and stay in the document for pages, older versions and "undo" that know only them. When such a page changes them, the change goes into the
  windows. It is refused only where it can't be clear which window is meant: "This day has several opening windows."
- `academy_hours` and the morning columns of `academy_settings` are copies for the database's own functions (`availability_errors`,
  `students_view_write`). Only `cfg_write_hours` writes them.

### 2.5 `coach_rules` (`academy_settings`; per coach in `coach_scheduling`)

| Key | Meaning | Standard |
|---|---|---|
| `one_class_at_a_time` | A coach teaches one class at a time | yes |
| `max_parallel_classes` | Most classes at the same minute when it is off | 2 (2–6) |
| `max_students_at_once` | Most students of those classes together; empty = no limit | empty |
| `parallel_same_level_only` | Parallel classes have the same level | yes |

Only types with `can_run_parallel` may be doubled; a `one_on_one` class always has the coach alone. A coach may have `parallel_mode`
(`academy_default`, `one_only`, `parallel`) and own limits.

**How it works (build step 3).** One file answers "may this coach take this class at this time?":
`scheduler/app/engine/coach_capacity.py` (`clash`, `too_many_students`). Both engines, saved changes, Reschedule, handover, vacant
batches, suggestions, make-ups and the month checks ask it; the integrity check has the same rule in SQL (`web/scripts/integrity/checks.ts`).

- Switch on: any other class in those minutes is a clash, as always. It wins over a coach's own setting.
- Switch off: the limits count for the fullest minute, so 5:00 and 6:00 beside a class at 5:30 are two at once, not three.
- `one_only` keeps one coach at one class at a time. A coach's empty limit means the academy's.
- A tournament always has the coach alone. A class with an unknown level is never "the same level".
- Every parallel class counts for the day, the week and the month. For "classes in a row" a start time counts once.

**Telling parallel classes apart.** In a built month the second class of a coach at one time has the class id `CLS_<date>_<COACH>_<slot>_2`.
Across the weeks a weekly class is named `COACH`, the second one `COACH|2` (the part before `|` is always the coach): classes of different
weeks that share the most students belong together (`weekly_tracks`). So next month's draft repeats each of them on its own.

### 2.6 `tournaments` (`academy_settings`)

| Key | Meaning | Standard |
|---|---|---|
| `enabled` | Master switch; off = no tournaments anywhere | yes |
| `sunday_enabled` | The regular tournaments, always on Sunday | yes |
| `mode` | `automatic` (the engine builds them), `manual` | `automatic` |
| `sunday_slots`, `min_size`, `max_size`, `batch_types` | Start times, players, who plays | 9:00, 10:00, 11:00; 2–20; all |
| `every_sunday`, `per_student_per_month` | Every Sunday of the month, or at most this many a month for each student (empty = no limit) | yes, empty |
| `coordinator_*`, `excluded_profile_ids`, `lowest_priority_profile_ids` | Who runs them | none |
| `grand` | `enabled`, `groups`, `starts`, `ends`, `date_rule` (the date the form suggests: `by_hand` = none, or e.g. `last_saturday`) | on, 3–6 and 7–10, 19:00–20:30, by hand |

A class on any day can be marked "Tournament class" by hand while the master switch is on. **Class kind (2026-12-23, `docs/features/15_class_kind.md`):** a new class
made by hand asks "Regular class or Tournament?" on every day; the standard academy plays the Sunday tournaments in pairs (Levels 3 & 4,
5 & 6, 7 & 8, 9 & 10 share a `tournament_group`; Levels 1–2 none); "Most players" empty = no cap (`tournament_max_size` null; the
engine reads it as `TOURNAMENT_NO_CAP`); a tournament an admin makes is extra (`tournament.extra`, never uses a class of the month).
Any coach may run a tournament, the one with the fewest classes of the month first (2026-12-24, §7 there).

**Since step 4:** `enabled` off = the engine builds none, nobody is asked for a tournament place, and none can be added by hand (the planned
ones stay listed). `sunday_enabled` off = no regular Sunday tournaments, but one can be added by hand. `per_student_per_month`: a level then
plays only that many Sundays, spread over the month and the same ones for the whole level, so there are enough players.

**Regular classes on Sunday** (`scheduling.regular_classes_on_sunday`): empty = each engine as before (v2 none, v1 when everybody is free);
off = none in either engine, also no repeated one, only tournaments; on = both engines plan Sundays like other days. Then the rule of one
main coach for a student holds on Sundays too (`closures.coach_may_differ`); otherwise Sunday is the day another coach may take over. Staff can always ask for a
Sunday make-up with the Sunday override.

### 2.7 `scheduling` and `timetable` (`academy_settings`)

| Key | Meaning | Standard |
|---|---|---|
| `monthly_quota`, `quota_mode` | Classes a month; fixed or following the usual weekdays | 12, `fixed` |
| `quota_scope` | `academy` = one monthly quota for everyone; `batch_type` = each batch type's own (Settings → Monthly classes, owner 2026-12-29). A student's own number (`students.monthly_classes`) always wins. The rule is `app_private.monthly_count`; the browser's copy is `defaultMonthlyQuota` | `academy` |
| `level_mixing` | `straight` (own level only) or `mixed` (one level apart when nothing else fits) | `straight` |
| `tournaments_count_in_quota` | A tournament uses one class of the quota | yes |
| `max_classes_per_student_per_day` | 1. More is **not built yet, refused (§2.9)** | 1 |
| `move_classes_of_closed_days` | With `usual_weekdays`: the classes of a weekday the academy closes move to other days (off = they fall away) | yes |
| `regular_classes_on_sunday` | yes = both engines plan Sundays; no = neither does; empty = as each engine does today (v2 none, v1 a free Sunday hour) | empty |
| `timetable.style` | `build`, `follow` (the uploaded timetable is locked and repeated), `mixed` (locked batches first) | `build` |
| `timetable.new_students_policy` | `engine_places` or `fill_free_seats_first` | `engine_places` |

**The timetable style (build step 5).** The academy's own timetable is the last published month: uploaded as Excel in Schedule → Month plans
and published, or built and published here. `scheduler/app/engine/timetable_style.py` is the one place that answers whether it is locked.

| | `build` | `mixed` | `follow` |
|---|---|---|---|
| A class of the published month repeats | yes; a full one is split, extra ones are dropped at the monthly count | exactly as it is | exactly as it is |
| Classes a student is short of the monthly count | added | added around the locked ones | none: the timetable decides the number (`quota_mode` must be `usual_weekdays`) |
| A locked Sunday class | a tournament replaces it | stays; those students play no Sunday tournament | as `mixed` |
| Sunday tournaments | inside the monthly count; regular classes make room | only as many as the count has room for beside the locked classes | on top of the timetable |
| Students without a class | the engine places them | the same | the same |
| Golden-hour swaps and "Better places" | proposed | none | none |
| Excel upload | guesses a missing batch type or level | refuses the row with its number: batch type, level or coach missing or unknown | as `mixed` |

What staff ask for always works: Reschedule, a manual change, a break, a student's new level or preferences. Holidays and a coach's leave day
still take a class out that date. `fill_free_seats_first`: a new student joins a class with a free seat before the engine opens a new one, also at a
less wanted time, but never at the price of a class the student could have had.

### 2.8 `engine_rules` (`academy_engine_rules`, one row per rule)

Each row holds the rule's key, group, name, plain meaning, kind, default, smallest and largest value, and the academy's value. The document
carries `{key: value}`; a save may name only some rules. The Settings page of step 6 lists the rows, so a new rule needs no page work.

| Group | What | Keys |
|---|---|---|
| `golden_hour` | Golden and flexible times, held seats, premiums | `golden_*`, `flexible_*`, `premium_*`, … |
| `moves`, `months` | How often a student is moved, make-up classes, months planned ahead | `churn_*`, `makeup_policy`, `months_ahead`, … |
| `plan_costs` | What the month plan of engine v2 avoids (higher = worse) | `cost_*` |
| `suggestions` | Points for suggestions and the Action Center (higher = better) | `score_*` |
| `limits` | Search limits; only a Super Admin changes them | `limit_*` |

- `cost_*` and `score_*` stay two lists: they drive two different parts and their numbers can't be compared.
- **Which engine builds (v1, shadow, v2) is not a rule.** It stays in `public.engine_policy`, so undoing a configuration never switches the engine.
- Changing a rule makes no built month "Out of date", as before. `move_classes_of_closed_days` does: it changes how many classes there are.
- The engine reads the rules from the configuration (`scheduler/app/engine_rules.py`). The earlier ways in still work and write the same rows:
  `engine_policy_get` / `_save`, the view `scheduler.engine_policy`, and the weights of the engine settings (`engine_rules_save`).
- A coach never gets the rules.

### 2.9 Settings that are refused until they are built (since step 4d)

The keys exist, but the engine can't follow them yet, so the database refuses them with a clear message instead of saving a setting that does
nothing: an own class length of a batch type or a window (empty, or the same as the academy's), and more than one class a day for a student.
The check is `app_private.cfg_check_not_built`; building one means taking its part out there. The academy's own class length works.

### 2.10 The Settings pages (since step 6)

| Page | Shows | Files |
|---|---|---|
| Settings → Academy Configuration | Levels, Batch types, Opening hours, Coach rules, Tournaments, Monthly classes, Timetable style, History: one draft, one check, one save | `AcademyConfigSettings.tsx`, `academySetup/*` |
| Settings → Engine rules | Every row of `academy_engine_rules` by group, with its limits and "back to the standard"; which engine builds is a card of its own | `EngineRulesEditor.tsx`, `EnginePolicySettings.tsx` |

- Both are behind the Settings PIN (the engine rules are in no answer without it) and save through `academy_config_save`. Every message of the check is listed at the save bar with its place, so
  none can point at nothing. Time limits (`advanced`) are changed by a Super Admin only.
- **Going back to an older version** fills the draft (`configFromVersion` in `web/shared/academyConfig.ts`); it is then checked and saved like
  any change. What the old version does not know keeps its value. A level or batch type added since is hidden. Level names and engine rules stay.
- **Not on the page, because nothing follows them:** online / offline, "a tournament counts as a class" (it always does).
- The browser can't ask the database for the document any more (it has the engine rules in it); a coach's page gets it without them.

## 3. Setup wizard and templates (since step 8)

Page `/setup` (`web/src/pages/SetupPage.tsx`), Super Admin only, behind the Settings PIN. It opens by itself instead of Today while
`basics.setup_done` is off; "Set up later" puts it off for this visit and "Keep the settings as they are" ends it without a change. While the
academy has no current students, Settings → Academy configuration links to it.

Steps: template, levels, batch types, opening hours (with time zone and first day of the week), coach rules, classes and timetable, tournaments,
finish. The template fills in all of them, so every step can be passed over. They are the cards of the Settings page; only here the names of
levels can be changed. Nothing is saved before "Finish".

| Template (`web/shared/academyTemplates/`) | Levels | Batch types | Coach rules | Timetable | Tournaments |
|---|---|---|---|---|---|
| `clevermate_standard` | 10 | Individual, Squad, Group | one class at a time | Build, 12 a month | Sunday and grand |
| `offline_big_group` | 3 | Group 4–15 | up to 3 groups, 20 students | Follow, usual weekdays | only by hand |
| `online_rating_batches` | 7 by rating | Individual, Group 5–12 | one class at a time | Follow, usual weekdays | Sunday |
| `private_coaching` | 4 | Individual, Pair, Pod 3–4 | one class at a time | Build, 8 a month | none |
| `practice_hall` | 4 | Individual, Group 6–10, Supervised play 4–30 | up to 2 classes of Supervised play, 40 students | Mixed, 12 a month | only by hand |
| `blank` | 1 | Class 2–10 | one class at a time | Build, 12 a month | none |

- Each file is a whole configuration. `configFromTemplate()` puts it over the one the academy has: levels and batch types the template doesn't
  have are hidden; tournament people, time zone and the first month of automatic tournaments stay. In the templates other than the standard the
  golden hour is off and the order of times follows the demand, because those two depend on the standard's hours.
- `academy_setup_apply()` (migration `20261231236000_academy_setup.sql`) saves everything in one transaction: renamed levels (a curriculum version
  and an audit line each), then `academy_config_save()`. **It refuses an academy that has current students**, so it can never write over a working one.
- Tests: `web/scripts/db/academySetup.test.ts`, `web/server/lib/academyTemplates.test.ts`, `scheduler/tests/test_templates.py` (a month per template,
  both engines).

## Full fix 2026-12-23 (ledger `docs/fixes/FULL_FIX_LEDGER_2026-12-23.md`)

- **Batch size (CUST-04).** An empty minimum or maximum on the batch form means the batch type's rule (shown as such). The
  engine refuses a minimum below 1, a maximum above the type's maximum, and a minimum above the maximum, each with a plain reason.
- **Level and trainer (CUST-05).** A batch is saved only with a level the academy has, and a trainer who is active and may
  teach that level. The form marks a kept trainer "(not for this level now)" and warns before Save.
- **Level names and order (CUST-06/07).** Search finds a level by its number, its name or "Level N". Lists and ranges of levels
  follow the order in Settings ("Level 2–4" only when they are next to each other there).
- **Sample student ID (CUST-08).** The hint under "ID start" is a sample made the database's way (the type's own start wins,
  then the level, then 001), labelled as a sample. It never reserves a number.
- **Deleting levels and types after Save (CUST-10).** Each marked item is deleted on the newest version. "In use" is refused and
  the rest goes on. A stale version or a lost answer stops the rest, and the settings are read again. Each item then says what
  happened (deleted, in use, not deleted, not tried). A Save whose answer was lost keeps the draft; a second Save is refused safely
  if the first went through.

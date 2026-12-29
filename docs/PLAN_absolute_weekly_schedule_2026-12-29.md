# Absolute Weekly Schedule: checking the idea

> **THINKING ONLY. Status 2026-12-29 (cycle 11): not finished.** Nothing is built. No code, setting, database or live record was changed, and no test of the app was run.
> Done: K1 (section 3.7), K3 (section 3.8), K2 and K2b (section 9.1), K4 (section 9.3). Next: K5. The new findings are in 9.1; **what they change in the design is only proposed there** and goes into sections 2, 5 and 7.3 after K4.
> Building is **ON HOLD** until Bathri says yes in the chat. The steps that are left are in `HANDOVER.md`, section 4, **Task K**.
> The opinion in section 2 is a first one. It becomes final only after those steps.
> **Bathri, 2026-12-29:** they are only developing the idea for now; it does not go straight into the Clevermate site. No month is published yet. They answered my ten doubts the same day: **section 7.1, final, do not ask them again.**

Marks used here:
- **[code]** read in the code, with the place
- **[docs]** a decision that was written down earlier
- **[idea]** my own reasoning, not proven
- **[not checked]** still to look up

Paths without a folder in front start at `scheduler/app/`.

---

## 1. What Bathri wants

Today classes can land on different days and times. Bathri wants **one fixed week per student** that repeats every week and every month, for the student and
the coach, and never more classes than the monthly quota. The two design texts are in the appendix, word for word: **A** is the first, **B** the second.

The task is: read the whole scheduler, compare it with the two texts, check the logic, give an opinion, and list what could be removed and what must be decided. Not build.

---

## 2. Opinion so far

1. **The idea is good and fits this app.** [idea, from section 3]
2. **It is less new than it looks.** The engine already works out a weekly routine, but it does not store it: it guesses it again from the last published month. The main change is to store the
   week as a real record and make every month a copy of it.
3. **The month stays only for counting** (quota, attendance, %). **Build, check and publish go away:** every month follows the weekly schedule by itself (Bathri, answer 9). This is the biggest technical change, because today
   the classes that coaches see are made only when a month is published (step K1). (Fees do not use the quota: section 9.1, point 6.)
4. **It goes by the weekday** (Bathri): the 1st, 2nd, 3rd and 4th Tuesday of the month, not date numbers (section 5, point 1).
5. **No odd dates any more.** A student without a complete week stays at 49 / 50 until an Admin has asked them for another day and set it (Bathri, answer 7). This will happen: on 2026-12-20 the 13 short students of January
   (demo data) were all short because their own free days were too few (`docs/DECISIONS.md`).
6. **Task J goes first** (monthly quota per batch type, on hold): its quota order and its hard limit are the base of this plan.

---

## 3. How it works today

### 3.1 How a month is made [code]

`_run_engine` (`engine/scheduler.py:483`), in this order:
1. Read the last **published** month before this one (`load_absolute_source`, `engine/reference_scheduler.py:155`).
2. **Guess** each student's week from it (`derive_recurring_patterns`, `:210`): a weekday seen on at least 2 dates (`MIN_RECURRING_OCCURRENCES`, `:18`), with the most common time and coach.
3. Sort the students (`classify_students`, `engine/scheduler.py:189`): has a week = "recurring"; not in that month = "new".
4. Put the week on every matching date (`project_recurring_classes`, `engine/reference_scheduler.py:408`) and take out classes of coaches on leave.
5. Sunday tournaments, then cut to the quota (`_fit_recurring_to_quota`, `engine/scheduler.py:320`).
6. Place new students and missing classes with the solver (`engine_v2/solver/`), then check everything.

### 3.2 Why the days look random: three separate causes

1. **No month is published on the live site** (December 2026 and January 2027 are only drafts). Then there is no month to read a week from, so **every Build places every student as new**.
   [code: `_latest_locked_source`, `engine/reference_scheduler.py:78`; state of the live site from `HANDOVER.md`]
2. **Most changes made after the Build are forgotten, also those made before publishing** (publishing only sets a mark on the run, `storage/database.py:1284`; the saved classes stay as built). The week is read from the month "as locked, without later changes"; only changes with the mark `permanent` are added (`routine_overrides`, `:102`). A student who
   joined after publishing is not in that month, so the next month places them as new again. [code] **Checked in K1: a re-publish does not change this.** It reads the month from the engine and writes only to
   Clevermate's own tables; the locked month in the engine stays as it was (section 3.7, point 3).
3. **Inside one month, "most classes" wins over "same weekly time".** The solver first finds a real weekly routine (weekday, start, coach: `engine_v2/solver/model.py`, `cpsat.py`). Then `engine_v2/solver/place.py` puts missing
   classes on other free dates (`_fill` `:678`, `_sweep` `:723`, `_rescue` `:800`), and a second answer made date by date (`_dated_answer`, `:557`) is taken when it places more classes. `_score` (`:472`) counts classes and
   fairness, not regular times. [code; measured once with made-up data: 5 % of the classes, section 3.8]

Also: **a class every second week cannot be kept today.** Two dates in a month count as "every week", one date counts as nothing. [code, step 2 of 3.1]

### 3.3 Which changes the next month remembers [code]

| Change | Remembered? | Where |
|---|---|---|
| Booked waiting-list offer, golden-hour swap | yes | `engine_v2/waiting.py:349`, `:354`, `:492` to `:503` |
| Suggested fill of a vacant batch (not the manual override; owner Q95) | yes | `engine_v2/vacancies.py:430`, `:441` |
| "Better place" move | yes | `engine_v2/reoptimise.py:93`, `:95` |
| Coach removed, or coach with new hours | yes | `engine_v2/events.py:671` |
| **New student placed in a running month** | **no** | `engine_v2/events.py:538`, `:353`: made without the mark |
| Back from a break, reactivated | no, but the old weekly time is tried first | `engine_v2/events.py:469` |
| Level changed; new coach added | no | `engine_v2/events.py:555`, `:733` |
| Coach away for some days | no, and that is right | `engine_v2/events.py:671` |
| Add class, Change, Reschedule, Move student by hand | no | in `web/server` and `web/src` the mark is used only for vacant batches |

**Checked in K1 and K2: every "no" stays true**, and the mark is made nowhere else (the word `permanent` searched in `scheduler/app`, `web/server`, `web/src`). **The most important "no" was missing in the table: Action Center itself.** A plan used there
(`engine_v2/action_center.py:507`), a single class added there (`web/server/routes/absences.ts:296`) and the plans of the student changes (`planOps`, `web/server/routes/studentLifecycle.ts:200`) never get the mark. What an Admin solves in Action Center in one month is
unknown to the Build of the next month.

The owner's rule behind the mark is Q87 (2026-11-24): "once a student gets the schedule, that schedule is permanent". Text A's "Absolute" switch is the same idea, for every change.

### 3.4 What is missing for the "Absolute" switch [code]

- **A new class loses the mark.** `_build` (`routers/clevermate.py:467`) keeps it only for `add_student` and `remove_student`, not for `add_class`. New students often get a new class, so this is the most important gap.
- A class moved into **another month** loses it (`_build_move`, `:472`; only the same-month record keeps it).
- **Stopping a weekday alone cannot be stored.** `routine_overrides` reads added students and moves; a removal alone is skipped. So "Tuesday OFF" has no place today.
- Moving one student (`_build_move_student`, `:533`) is ready: it passes the mark on when it gets one.

### 3.5 Quota, joiners, tournaments, attendance

- **Quota** [code, Task J, not live]: the student's own number, then the batch type, then the academy. With a fixed number a Build never gives more; an Admin may add more by hand. Tournaments and classes cancelled by a holiday
  count; make-ups and extra tournaments do not (`engine/month_count.py`).
- **Joiners** [code]: `mid_month_fit_quota` (`engine/student_status.py:122`), owner 2026-12-21: "a month is 4 weeks", a week is the quota divided by 4, and a joiner gets one week's share for every **full** week left.
  So the 4-week month of text B is already Bathri's own rule. Breaks reduce the quota by the share of days (`adjusted_quota`, `:88`).
- **Tournaments** [code] (`engine/tournaments.py`): every Sunday, one start per level group, Levels 3 to 10 in pairs; Levels 1, 2 and above 10 do not play. **The coach is chosen again for each Sunday** (fewest classes that month, owner
  2026-12-24), so it can change from Sunday to Sunday. A quota of 4 gives 4 tournaments and no regular class (`engine/scheduler.py:347`).
- **Attendance** [code] (`web/supabase/migrations/20261231256000_monthly_quota_scope.sql:536` to `:547`): Present and Absent count only regular and extra classes, **no tournaments**. A missed class stays Absent after a make-up, as text B wants (Q84).
  Make-ups given on request come **on top of** the quota (Q94). So the example of text B (quota 12, 4 tournaments attended, 8 missed, 6 make-ups) does not show 10 / 12 today: tournaments are not in Present, and request
  make-ups raise the total to 18. [worked out from the SQL, not run]

### 3.6 Today and the new way side by side

| | Today | With a stored week |
|---|---|---|
| Where the week comes from | guessed from the last published month | stored; only people change it |
| New student in a running month | that month only | goes into the week, stays |
| First goal | most classes | same weekly time |
| Fifth Tuesday | cut away by the quota | free; used only when a class was lost (holiday, change in the month) |
| A new month | Build, check, Publish | comes by itself from the week; the solver only helps to make the week |
| Not enough room | odd dates | shown as 49 / 50 |

### 3.7 What depends on publishing today (step K1) [code]

**1. Who makes the classes.** One path only. `publishNow` (`web/server/routes/schedule.ts:285`) locks the month in the engine, then `publishMonth` (`web/server/core/publish.ts:18`) reads the whole month from the engine
(`/api/effective-schedule/{month}`, `:21`) and writes four things: the classes and their students (`publish_class_sessions`, `:43`), classes cancelled by a holiday (`:48`), the month's numbers (`seed_monthly_quotas`, `:54`) and the coach attendance rows (`:58`).
After a later change the same `publishMonth` runs again in the background (`web/server/core/resync.ts:106`), but **only for months whose state is `locked`** (`schedule_resync_request`, `20261129000000_resync_queue_lifecycle_keys.sql:33`). A draft month has no row in `class_sessions` at all.

**2. Who needs them.** Without rows in `class_sessions` these stay empty or refuse:

| Reader | Where |
|---|---|
| My classes, My schedule, calendar file, a student's classes | `web/server/routes/sessions.ts:95` |
| Finish class, approving, direct attendance | `attendance_submit`, `attendance_direct`, `finish_class` (look the class up by its id) |
| Absences: a student is "absent" only against the class's own list | `absence_detect` (`20261231248000_attendance_class_date_eligibility.sql:200`) |
| Attendance numbers and %, "My students" | `attendance_quota_rows`, `student_month_json` (`20261231256000_monthly_quota_scope.sql:391`, `:461`); `web/server/routes/attendance.ts:84` |
| Coach attendance | `coach_attendance_sync` (latest: `20261231190000_dynamic_levels_and_types.sql:734`) |
| Family app: next class, attendance, tournament alerts | `20261231254000_family_app.sql:424`, `:435`, `:2174` |
| Tournaments page; Today counts; coach profile; coach priority check; taking coaching away | `web/server/routes/tournaments.ts:92`; `admin_dashboard_stats`; `coachProfile.ts:80`; `coachPriority.ts:57`; `accounts.ts:111` |
| The week that is kept for a student on a break | `student_weekly_pattern` (`20261127000000_student_lifecycle.sql:1198`): **a third place that guesses the week**, from the last published month |

These ask for the month's *state* instead: Build and Unlock (`web/server/routes/schedule.ts`), adding a tournament (`tournaments.ts:31`, the month must be built), the engine's source for the next month (`_latest_locked_source`), the rule `PUBLISHED_MONTH`
(`engine_v2/rules/families.py:543`; its list `_locked_months`, `engine_v2/api.py:78`, in fact takes every month with an active plan, also drafts), Month plans, Month health, Month-end and the Excel start.
The Day Planner, Action Center and the timetables do **not** need publishing: they read the engine's month, also a draft.

**3. The older question: does a re-publish write later changes into the locked month? No.** `publishMonth` only reads from the engine. The saved month (`absolute_baselines`) is written only by a Build (`main.py:1426`), by a plan that is activated
(`routers/month_plans.py:125`), by the Excel start (`routers/excel_start.py:93`; in "add" mode also in a published month) and by a Force delete (`storage/forget.py:166`). So cause 2 of section 3.2 is true.
- One way by hand exists: Month plans → "Save effective schedule as new version" → Activate. It leaves out every class with the ⓒ mark (`routers/month_plans.py:372`), so moved, edited and repaired classes are missing in it. It is no real way out. [read, not tried]
- **Found on the way, not part of this task:** nothing refuses "Activate" for a published month: not the engine (`routers/month_plans.py:125`), not the server (`web/server/routes/schedule.ts:162` looks only at blocking errors), and the page shows the button
  (`web/src/features/schedule/MonthPlans.tsx:175`). "Use" of a saved version is refused there. [read, not tried] It goes away with publishing; until then tell Bathri and change nothing without their yes.

**4. How past dates stay unchanged today.** The saved month is frozen; the engine never plans or changes a past day (`PAST_CLASS`, `engine_v2/rules/families.py:546`); a student who leaves keeps the classes before that day. An Admin may still correct a class on a past day
by hand, with a warning and a reason (`engine/rule_engine.py:525`; Bathri, Q135, 2026-12-24).
But a re-publish always writes the **whole** month, past days too, and cancels every class the engine no longer names (`20261202010000_publish_only_changes.sql:87`). That is safe only because the saved month is frozen.
**With a stored week this guard falls away:** when Tuesday becomes Wednesday on the 10th, making the month again from the week would also move the 3rd. So the new maker must never write a date before today by itself. An Admin's own correction of a past day stays possible.

**5. What must make the classes instead** [idea]. Not much new is needed, because the whole chain behind `publishMonth` can stay:
- One maker: weekly schedule + one-time changes + holidays, breaks, tournaments → the classes of this month and the next one, **from today on**. The overlay for one-time changes exists already (`_build_effective_schedule`,
  `engine/effective_schedule_service.py:198`): only its base changes, from the saved month to the classes made from the week.
- It runs when the weekly schedule or a one-time change is saved (the queue of `resync.ts` stays, only the condition "locked" goes) and once every night, so a new month appears by itself.
- **There is no daily timer today.** The one in the database was switched off (`20261124010000_step4_people_rules.sql:9`), the web server has none, and both services sleep when nobody uses them (`docs/perf/OPTIMIZATION_REPORT_2026-12-14.md:12`), so a timer inside the server would not be
  reliable. Needed: a timer in the database or at Railway, and as a second guard the check "are both months there?" when the first page of a day opens.
- Every class keeps one fixed key: weekly class + date. Attendance, absences, coach attendance and Undo all hang on `session_key`, and a one-time change looks for its class by this id first; a new key would cut them off.
- The month's numbers (`seed_monthly_quotas`) come from the same run. Without a row the app already shows the student's own number (end of `attendance_quota_rows`, `20261231256000_monthly_quota_scope.sql`).

**6. What hangs on Build, not on publishing.** Each of these needs a new place when Build goes:
- Preference changes "from next month" start with the Build of that month (`student_preferences_due`, called only in `web/server/routes/schedule.ts:373`).
- The check for clashing changes after a Build (`web/server/routes/schedule.ts:344`), and the choice Straight / Mixed.
- Small classes are merged by itself during a Build (`engine/consolidate.py`, called in `engine/scheduler.py:464`, `:476` and `engine_v2/solver/place.py:546`).
- The Build summary on Today and Month health, the last two steps of the Month-end page (`web/src/pages/MonthEndPage.tsx:48`, `:49`), the Excel start (it writes a month, not a week).

### 3.8 Measured once (step K3), made-up data only

One Build each with Engine v2 on the two made-up academies of `scheduler/bench/schedule_quality.py`. "Away from the usual time" = a class at a weekday and start that the student has fewer than three times in that month (tournaments are off in both academies; the coach is not looked at).

| Made-up academy | Students complete | Classes away from the usual time |
|---|---|---|
| Nothing published before (130 students, quota 12, January 2027) | 126 of 130 | **78 of 1542 (5 %), and they touch 47 of 130 students (36 %)** |
| January published, February 2027 built (95 students, quota 12) | 95 of 95 | 0 of 1140. Of the 888 classes of last month's students, 16 (2 %) are at a time they did not have in January |

- What it says: cause 3 of section 3.2 (odd dates inside one month) is real but small, about 1 class in 20, and it touches about every third student. When a month was published before, almost everything repeats. So on the live site **cause 1 (nothing is published) and cause 2 (changes are
  forgotten) probably weigh more** than cause 3. [idea; the live data was not measured]
- What it does not say: February 2027 has exactly 28 days, which is the easiest month there is. And the second question of K3 (how many students cannot get a complete fixed week from their own free days) is **not measured**: the made-up students always have at least 3 free weekdays, so
  the answer 0 means nothing. The only real hint stays 2026-12-20: 13 students of January were short because of their own free days (section 2, point 5).
- Not needed again. The script was in the temporary folder and is not kept.

### 3.9 What happens when only fixed times are allowed (measured in cycle 11), made-up data only

The same made-up academy as the first row of 3.8 (130 students, 14 coaches, very busy on purpose, January 2027). "Fixed week" = every weekly time of the student is there 4 times at the same weekday and start. The solver ran as it is; the three functions that put classes on odd dates were switched off inside
the test program only, and a simple search for one more fixed weekly time took their place. No file of the app was changed.

| | Today (odd dates allowed) | Fixed times only, one coach | Fixed times only, a second coach may take a whole weekly time |
|---|---|---|---|
| **3 weekday times** each (quota 12, no Sunday tournament) | 126 of 130 complete, but only **75** have a fixed week | **89** of 130 (68 %) | **107** of 130 (82 %) |
| **2 weekday times** each (quota 12, where 4 are Sunday tournaments) | 130 of 130 complete, but only **96** have a fixed week | **123** of 130 (95 %) | **124** of 130 (95 %) |

- **Good news:** also today most students would fit into a fixed week, and more of them get one when the program looks for it (75 becomes 89 to 107; 96 becomes 123). For a student who plays on Sunday it works almost always.
- **The price:** students who need three weekday times (Levels 1 and 2, or not free on Sunday) are harder. In a very busy academy about every third of them starts as "not covered". Today the odd dates hide this.
- **The second coach matters a lot here:** 18 more students are covered when one other coach may take a whole weekly time. This is question 1 of section 7.3.
- What it does not say: the made-up students always have at least 3 free weekdays, a real academy may have less; my search was a simple one, a better one may find more; six times more time for the solver changed nothing. In the second row the Sundays were not built, the students simply needed 8 classes.

---

## 4. The two texts, point by point

| Point | Verdict | Why |
|---|---|---|
| A1 One fixed week, repeated | fits | The engine already works it out; it must be stored |
| A2 Stop at the quota | fits | Built in Task J, not live. Counted by weekday it is only a safety check |
| A3 Page "Absolute Schedule" | fits, new | No table for a weekly plan in `web/supabase/migrations`. `web/src/features/schedule/WeekView.tsx` and `PersonSchedule.tsx` exist; what can be used again: section 9.1, point 3 |
| A4 Permanent change, Absolute ON / OFF | fits, half there | Sections 3.3 and 3.4. ON must **replace** a time when the week is already full. A change counts in the same month (answer 4) |
| A5 Weightage | fits with a correction | Store **which weeks**, not only the weight (section 5, point 2) |
| B1 7 days × 4 | fits with a correction | Counted by weekday, as Bathri explained. A February of 28 days has no free days for make-ups |
| B2 Multiple of 4 + rest | right for 1 to 28 | 29 to 31 cannot be done with one class a day in 4 weeks. Students without the Sunday tournament: at most 24. Settings allow 1 to 31 |
| B3 Four attendance numbers | decided (answer 10) | Changes two things of today: tournaments in Present / Absent, and Q94 |
| B4 Weekly view, coverage 49 / 50, filters, live totals | fits, new | Monthly total = the sum of the weeks each class runs, not always × 4 |

---

## 5. Corrections the design needs [idea]

1. **Count by the weekday. Corrected by Bathri on 2026-12-29:** the weekly schedule is Sunday to Saturday and "it's all about day". When the 1st is a Tuesday, the fresh month starts from that Tuesday, and the quota ends inside the month. So a weekly time runs on the
   1st, 2nd, 3rd and 4th Tuesday of the month (the same for each weekday), and a 5th one stays free. **Do not say or show "Week 1 = days 1 to 7": Bathri rejected that.** For the weights, "week 1 and week 3" must mean the 1st and 3rd of that weekday, not calendar weeks:
   when the 1st is a Tuesday, the first Sunday is already in the second calendar week, so a Sunday with 0.50 would run once instead of twice (Bathri said yes to this, answer 1). Bathri must know: a weekly time gives 48 classes a year; about 4 weeks a year have none.
2. **Store four ticks (1st, 2nd, 3rd, 4th of that weekday), not only the weight.** The weight is then just the number of ticks divided by 4. "2 Wednesdays + 2 Thursdays alternating" needs Wednesday in 1 + 3 and Thursday in 2 + 4; a weight of 0.50 alone cannot say that.
3. **0.50 = the 1st and 3rd; when the batch is full on those, the 2nd and 4th** (Bathri, answer 1).
4. **Check seats, coach time and coach limits for each of the 4 weeks**, not once for "the week". For seats and coach clashes this is exact, because the 1st Wednesday is the same date for everybody. Only a coach's "most classes a week" must be checked on the real calendar: when a month starts on a Thursday, the 1st Wednesday (7) and the 2nd Thursday (8) are in the same week,
   so a student with Wednesday 1 + 3 and Thursday 2 + 4 has both days in one week and none in the next. Then two students with 0.50 (weeks 1 + 3 and 2 + 4) can share one seat or one coach hour.
5. **Store the weekly class with its students**, not loose rows per student: weekday, start, coach, batch type, weeks; each student in it with their own weeks and dates.
6. **"Valid from" and "valid to" dates behind ON / OFF.** A change counts from its day on, in the same month too (Bathri, answer 4). Past dates never change. OFF frees the seat at once (answer 5); ON checks seat and coach again.
7. **Absolute ON for a student whose week is full** must ask which weekly time it replaces. Otherwise the quota is broken or the class is silently dropped.
8. **Another name in the code.** "absolute" already means something else there: `origin="absolute"`, `load_absolute_source`, the table `absolute_baselines`, `absolute_schedule_derived_coaches`. The page may be called Absolute Schedule; the code should say, for
   example, `weekly_plan`.
9. **One-time changes stay as they are today:** exceptions on top of a month, with Undo. The week is not touched.
10. **The check moves to the moment of saving.** Without publishing nobody looks at a month before it starts. So seat, coach, "one class a day" and the quota must be checked when the weekly schedule is saved. What does not fit is not saved, or shows in Action Center.

---

## 6. What could be removed later

**Nothing is safe to remove now.** Only after two good months on the new way, and only after the callers are checked (step K2).

Callers looked up in K2 (2026-12-29).

| Part | Why it could go | Who uses it, what to do first |
|---|---|---|
| Build, drafts, month plans, Publish & lock, "Out of date", the condition "locked" in the background queue (`web/server/core/resync.ts`; in `web/src/features/schedule/`: `BuildScheduleDialog.tsx`, `MonthPlans.tsx`, `rebuild.ts`, `ResyncNotice.tsx`) | every month follows the week by itself (answer 9) | everything in 3.7: the readers (point 2) and what hangs on Build (point 6). The queue itself stays |
| Guessing the week, engine: `derive_recurring_patterns`, `MIN_RECURRING_OCCURRENCES`, `routine_overrides` | the week is stored | `engine/scheduler.py:512`, `:866`, `:999`; `engine/reference_scheduler.py:351`, `:484`; `engine/validator.py:61`; `engine_v2/events.py:459` (a student who comes back); tests `test_absolute_v3_rules.py`, `test_excel_sunday.py`. (`dynamic_scheduler.py:805`, `events.py:110` and `bench/schedule_quality.py` read only the month, not the guess) |
| Guessing the week, second place: `compute_recurring_patterns` (`engine/baseline_service.py:606`) | the same | only `generate_next_month_draft` (`:656`), the button "Generate from previous month" (`routers/month_plans.py:342`), and `test_excel_sunday.py` |
| Guessing the week, third place: `student_weekly_pattern` in the database (`20261127000000_student_lifecycle.sql:1198`) | the same | the kept week of a break and of Student left (`20261129010000_lifecycle_joining_date.sql:51`): read it from the stored week |
| Cutting to the quota: `_fit_recurring_to_quota` | the week gives the exact number | only `engine/scheduler.py:584`, `:590` |
| Odd dates in `engine_v2/solver/place.py`: `_fill`, `_sweep`, `_rescue`, `_dated_answer` | fixed times only | called only inside `place.py`. But the whole solver also runs for a new, returning or changed student and a new coach (`engine_v2/events.py:346`), Action Center's joint plan (`engine_v2/action_center.py:125`) and the what-if pages (`engine_v2/capacity.py:143`, `engine_v2/smallest.py:44`). Safer than removing: a switch "weekly times only" |
| The older engine's placer (`engine/dynamic_scheduler.py`) | one engine | `engine/scheduler.py:670`; the fallback and the second answer of the new engine (`engine_v2/solver/place.py:324`, `:567`); bench and many tests. **`PlacementState` in the same file must stay**, the new solver is built on it |
| `engine_v2/horizon.py` (classes a student was short go first next month) | 4 weeks always give the quota | off by default. `engine/scheduler.py:647`; the panel "Months ahead" (`engine_v2/api.py:464`, `web/src/features/schedule/CapacityPanel.tsx:490`); `bench/horizon_h9.py`, `test_h9_horizon.py`, golden snapshot |
| Merging small classes by itself (`engine/consolidate.py`) | nothing may move silently in a stored week | the three places in 3.7, point 6. As a proposal it stays useful ("Better places", `engine_v2/reoptimise.py`, does this already) |
| Quota by "usual weekdays"; timetable styles build / follow / mixed (`engine/timetable_style.py`) | one way only | `engine/scheduler.py`, `validator.py`, `consolidate.py`, `engine_v2/waiting.py`, `reoptimise.py`; Settings (`academySetup/RulesCards.tsx:105`), setup wizard (`web/src/pages/SetupPage.tsx:241`), tests |

**Keep:** the rule book (`engine_v2/rules`), coach checks, the solver's weekly routine (it makes the proposal for the week), tournaments, make-ups, holidays, breaks, hand-over, changes with Undo, attendance, Action Center,
vacant batches, waiting lists.

---

## 7. What Bathri decided, and what is still open

### 7.1 The ten answers (2026-12-29)

**Final for the design. Do not ask them again.** They are not in `docs/DECISIONS.md` yet, because the app does not work like this: they go there with a "yes, build it" (step K11).

| # | Asked | Bathri's words | What it means |
|---|---|---|---|
| 1 | 0.50 on Wednesday = the 1st and 3rd Wednesday? If full on those, the 2nd and 4th? | "yes." | The 1st and 3rd of that weekday; when the batch is full on those, the 2nd and 4th |
| 2 | The 2nd Tuesday is a holiday and the month has a 5th Tuesday: by the app, or by hand? | "we can do both, priority is holiday tuesday is here or sometimes, we may give the sunday and put the sunday in the extra tuesday. ok?" | Both. First choice: the app puts the lost class on the extra (5th) Tuesday by itself. By hand an Admin can also do it another way, for example give the class on a Sunday and put the Sunday class on the extra Tuesday. (The second half is my reading; Bathri was told so in the chat) |
| 3 | A student with quota 12 joins on the 15th, 6 fixed days are left | "yes only get 6 and from next month will follow exactly the Absolute week scheduler" | Only the fixed days that are left, the full week from the next month. Replaces the rule of 2026-12-21 (only full weeks count) |
| 4 | On the 10th Tuesday becomes Wednesday with Absolute ON | "from the same month , it should change. if any problem arise, action center will show , admin will take the problem. all we have to do is finnish the monthly quota within the month. either the studnet present or absent thats not our engine problem. our Priority work is Set a Absolute week schedule and assign a complete monthly quota classes perfectly." | The rest of the same month changes too. **The engine has two jobs: set the weekly schedule, and put the complete monthly quota inside the month.** Present or absent is not its business. Problems show in Action Center, the Admin solves them |
| 5 | A day is OFF: is the seat kept? | "off means that is Vacant. this studnet will going to other seats. any student in academy who needs a class that time, the student can take." | The seat is free at once, for any student who needs that time |
| 6 | OFF for the whole batch or one student? | "only to that student, we will do later for whole batch." | One student. The whole batch comes later |
| 7 | Quota 12, but only Tuesday and Sunday possible (8) | "that not going to happen, admin will ask the any other day to that studnet and will assign other day and available time." | The app never fills with one-time classes on odd days. It shows the student as not complete; the Admin asks for another day and sets it as a fixed day |
| 8 | The same coach every Sunday? | "the coach with fewest classes, see there is no restrictipns any coach can take the tpurnament classes." | As today (`engine/tournaments.py:88`): the coach with the fewest classes of the month, any coach, whatever level they teach. The Sunday time is fixed, the coach can change |
| 9 | Does a new month come by itself, or is it checked and published? | "nope, it just simply follow the absolute week schedule. no need for check and publish" | No Build, no draft, no publish. Every month comes by itself from the weekly schedule |
| 10 | 4 present, 8 absent, 10 compensation classes attended | "absent % and number shows as per the 8 against the 12 and present is also a 4/12 and compensation is just 10. the overall present is 14 /12 and need tpo show the % for that month" | Present 4 / 12 (33 %), Absent 8 / 12 (67 %), Compensation 10 (only the number), Overall Present 14 / 12 (117 %). It may go above 100 %. Tournaments count as Present / Absent (text B). Compensation does not raise the 12: replaces Q94 for these numbers |

Also decided earlier, not to ask again: two classes on one day for a student must never happen (Bathri, 2026-12-20, `docs/DECISIONS.md`). This holds for the engine and for the weekly schedule. Since 2026-12-24 an Admin may add a second one
by hand, at another time, with a warning and a reason (Q134, `docs/DECISIONS.md:889`).

### 7.2 What follows from the answers [idea]

1. **How a month is filled:** the 1st to 4th of each fixed weekday. When one is lost (a holiday, or a change in the middle of the month), the 5th one is used. If the quota still cannot be reached inside the month, Action Center shows the student.
   Example: the month starts on a Wednesday, and on the 10th Tuesday becomes Wednesday. Tuesday 7 is done; Wednesday 15, 22 and 29 (the 5th) follow: 4 in total.
2. **The check moves to the moment of saving** (section 5, point 10).
3. **Past dates never change.** Today a published month is locked; in the new way the date does that.
4. **The classes for the coaches must be made without publishing** (step K1).

### 7.3 Still open, with a suggested default

Show these as one short list Bathri can accept with one "yes" (step K10).

| # | Question | Default |
|---|---|---|
| 1 | Where does the first weekly schedule come from? | The solver proposes it for the whole academy; an Admin checks it once before it is switched on |
| 2 | How far ahead are the months there? | This month and the next one, always |
| 3 | A joiner: a 5th weekday, and the % of the first month? | Every fixed day that is left, also a 5th one, never above the quota. The % is against the classes they could get (6 / 6), not against 12 |
| 4 | A class moved to the 5th Tuesday because of a holiday: Absolute or Compensation? | Absolute: it is the same class on another date |
| 5 | A class cancelled by the academy that has no new date? | It shows as Holiday, not Absent, and stays in Action Center until it has a date |
| 6 | Absolute ON for a student whose week is already full? | The app asks which weekly time it replaces |
| 7 | 0.25 and 0.75? | As text B: the 1st; the 1st, 2nd and 3rd. When full, another free one |
| 8 | On which days are compensation classes? | Any day with a free seat; the app offers the free days at the end of the month first |
| 9 | Highest quota? | 28; 24 for students who do not play on Sunday; a clear message above that |
| 10 | Level or batch type changes and a weekly time no longer fits? | It goes to Action Center as "needs a new time"; nothing moves silently |
| 11 | A coach leaves or gets new hours? | A new coach is proposed for the weekly class, the Admin confirms. A few days away stays a one-time cover |
| 12 | A missed compensation class? A class without attendance yet? | Its own small number, not Absent. No attendance yet shows as "waiting" |
| 13 | Quota 4 for a student who plays on Sunday? | Only the 4 tournaments, as today |
| 14 | Who may change the weekly schedule? | Admin and Super Admin. Coaches see only their own classes |
| 15 | There is a rule that can keep a coach out of tournaments (`TOURNAMENT_COACH`, `engine_v2/rules/families.py:539`). Bathri said "no restrictions" | Keep the setting, but off for every coach. The list comes from the academy's settings (`clevermate_config.py:237`); how it is filled on the live site was not looked at |

**New in K2 (2026-12-29), found in the code; proposals until K4.** Put them into the same list for Bathri in K6.

| # | Question | Default |
|---|---|---|
| 16 | **A second coach.** Today a Squad student may have at most 2 classes a month with a second coach, a Group student 3 (Bathri, 2026-12-20; `engine/coach_load.py:37`, `:40`). One weekly class with a second coach is already 4. So a full weekly time with another coach breaks this rule | All weekday classes of a Squad or Group student are with one coach. When that does not work, the app shows it and the Admin may allow a second coach for one weekly time. Never a third. Sunday tournaments do not count, as today |
| 17 | **A new student.** Today the engine places them by itself, without a click (Bathri, Q90), but only for the running month | The app proposes the full week, an Admin confirms it with one click, because it stays for good. Until then the student is "not covered" |
| 18 | **An extra tournament** made by an Admin (not one of the fixed Sundays). Today: attended = counted, but uses no class of the month; missed = shown as absent, owes nothing (Q128, Q133) | Attended counts with the compensation classes (text B: "extra/makeup classes attended"); missed is not Absent. The 12 do not change |
| 19 | **Preference changes "from next month"** start with the Build of that month today | They start on the 1st by themselves. A weekly time that no longer fits goes to Action Center |
| 20 | **Small classes are merged by the Build** today, without asking | Only as a proposal; nothing in the weekly schedule moves by itself |
| 21 | **A student on a break.** Today the seat is free on the break days, and the old weekly time is tried first when they come back | The same: the weekly times are kept as "paused", the seat is free, on return a card in Action Center offers the old times first and an Admin confirms with one click, as today |
| 22 | **How many compensation classes?** Text B says any number; today one request has 1 to 10 (`20261214000000_compensation_requests.sql:71`) | Keep 10 for one request; several requests for one student in one month are already allowed (section 9.1, point 8) |
| 23 | **The first weekly schedule** can also come from the Excel start, which today writes one month with dates | The Excel start fills the weekly schedule; a time that is there only once in the file becomes a question |

---

## 8. How it could be built later (only after a clear yes)

Bathri, 2026-12-29: this does not go straight into the Clevermate site.

0. Task J goes live.
1. The week is stored (classes, students, the four ticks, valid from / to) and shown on its page, with ON / OFF for one student and the check at saving.
2. The months are made from the week by itself, without publishing. Behind a switch, so the old way keeps working; both are compared on the same month.
3. Absolute ON / OFF in Action Center, Add class and Change / Reschedule. New students go into the week first.
4. The four attendance numbers.
5. After two good months: remove the old parts of section 6. ON / OFF for a whole batch comes after that.

Each step can be released alone and switched back.

---

## 9. What was read, and what is left to read

**Read completely:** `docs/reference/MAP_scheduler_engine.md`, `MAP_scheduler_api.md`; `docs/features/03`, `05`, `09`, `15`; `engine/`: `reference_scheduler.py`, `dynamic_scheduler.py`, `timetable_style.py`, `weeks.py`, `month_count.py`, `closures.py`,
`student_status.py`, `tournaments.py`; `engine_v2/solver/`: `model.py`, `cpsat.py`, `place.py`; `engine_v2/events.py`; `models/`: `batch.py`, `student.py`, `schedule.py`.

**Read in part:** `engine/scheduler.py` (lines 1 to 720), `routers/clevermate.py` (455 to 575), the attendance functions of `20261231256000_monthly_quota_scope.sql`, the start of `docs/features/07`; `docs/DECISIONS.md` and `docs/OPEN_QUESTIONS.md` only searched.

**Read in cycle 10, completely:** `web/server/lib/sessions.ts`, `web/server/core/publish.ts`, `resync.ts`, `changeSets.ts`; the publish and queue migrations (`20261202010000`, `20261129000000` part 1); `docs/features/14` section 2.7.
**Read in cycle 10, in part:** `effective_schedule_service.py` (105 to 760), `web/server/routes/schedule.ts` (60 to 470), `studentLifecycle.ts` (1 to 330), `sessions.ts` (routes, 1 to 190), `events.py` (353 to 372, 455 to 556), `action_center.py` and `engine_v2/action_center.py` (heads, the list, the summary),
the heads of all other files in the table below, and every place in them that names a week, a weekday or the mark.

**The questions of step K2.** The answers are in 9.1.

| Files | Question |
|---|---|
| `web/server/lib/sessions.ts`, `web/server/core/resync.ts`, everything that reads `class_sessions`, `monthly_quotas` or a published / locked month; in the scheduler what writes the locked month (`absolute_baselines`) | **K1:** what depends on publishing today, and what must make these records when there is no publishing? And the older question: does a re-publish write later changes into the locked month? |
| `web/server/core/changeSets.ts`, `web/server/routes/studentLifecycle.ts` | How is a change saved, and where would the Absolute switch go in? |
| `scheduler/app/action_center.py`, `engine_v2/action_center.py`, `engine/option_builder.py` | How does Action Center choose days for a new student? Can "49 / 50 covered" become one of its cases? |
| `web/src/features/schedule/`: `RescheduleDialog.tsx`, `ChangeDialog.tsx`, `ClassEditor.tsx`, `MoveStudentDialog.tsx`, `WeekView.tsx`, `PersonSchedule.tsx` | Which screens get the switch? Which can be used again for the weekly view? |
| `engine_v2/waiting.py`, `vacancies.py`, `reschedule.py`, `reoptimise.py`, `horizon.py`, `handover.py` | Which of them read or change the weekly time? |
| `engine/coach_capacity.py`, `coach_load.py`, `consolidate.py`, `compensation.py`, `compensation_request.py`, `effective_schedule_service.py` | Seats and coach limits per week; make-ups |
| Fees in `web/` (search for the quota) | Do fees use the quota or the number of classes? |
| `docs/DECISIONS.md` of 2026-12-17, 2026-12-21, 2026-12-24, 2026-12-29; `docs/OPEN_QUESTIONS.md` Q40, Q74 to Q87; `docs/features/06`, `07` (rest), `14` section 2.7 | Which earlier decisions would change? |

### 9.1 The answers (K2, 2026-12-29) [code, unless marked]

**1. How is a change saved, and where would the Absolute switch go in?** Two ways exist today:
- **Change sets** (`web/server/core/changeSets.ts`): preview (`:127`, the engine checks without saving) → apply (`:151`, the engine saves all or nothing) → the app's own records in one database transaction (`bookkeep`, `:199`) → the queue → Undo (`:235`). Used by Reschedule, moving one student, a single class from
  Action Center, student changes, waiting lists, vacant batches, compensation, holidays, tournaments, handover. An operation may carry any extra field (`EngineOp`, `:41`), so the mark passes through already.
- **Directly to the engine**, class by class, without a change set: the Day Planner's editor and the remove / drag dialog (`saveChange`, `web/src/features/schedule/changes.ts:189`, through the proxy in `web/server/routes/schedule.ts`).
- So the switch belongs into the change set: ON writes the weekly schedule in `bookkeep`, in the same transaction, and Undo takes both back. The Day Planner's direct way should first move onto change sets; otherwise the switch must be built twice.

**2. How does Action Center choose days for a new student? Can "49 / 50 covered" become a case?**
- It counts the month, not the week: a card "missing 4 of 12 classes in January" (`_missing_item`, `action_center.py:188`).
- It offers three kinds of plan (`engine/option_builder.py`, head of the file): **"Same routine" already looks for a weekly time** (weekday + start + coach); **"Best fit" and "Finish soonest" may take a different day every week**; on top, up to 15 single dates per card (`engine_v2/action_center.py:410`). The
  recommended fix comes from one joint plan for everybody who is short (`:109`). These, not only the Build, are where different days come from in a running month.
- A new student in a running month is placed from tomorrow on by the same solver (`_place`, `engine_v2/events.py:538`).
- "49 / 50" fits: one new kind of card ("no complete week") beside the causes in `engine_v2/action_center.py:50`, and one new number in `_summary` (`action_center.py:532`). In the new way only "Same routine" stays for the week; the other two are for compensation classes.

**3. Which screens get the switch, which can be used again?** (all in `web/src/features/schedule/`)

| Screen | What it does today | In the new way |
|---|---|---|
| `ClassEditor.tsx` | new class, edit, add student | gets the switch |
| `MoveStudentDialog.tsx` | one student into another class | gets the switch |
| `RescheduleDialog.tsx` | a whole class to another day, or students into another class | the switch only for "students into another class"; the whole batch comes later (answer 6) |
| `ChangeDialog.tsx` | remove a student, drag and drop | gets the switch (OFF for one weekday) |
| `actionCenter/SingleClassDialog.tsx`, `FixPreview.tsx`, `OptionSets.tsx` | the fixes of Action Center | get the switch |
| `WeekView.tsx` (86 lines, only to look at) | coaches × the 7 dates of one real week | the frame helps little: text B wants weekdays × times of the day |
| `actionCenter/WeekDrawer.tsx` (83 lines) | one student's or coach's week: classes, free times, free seats (`action_center.py:912`, `:952`) | **the best start** for the drawer |
| `PersonSchedule.tsx`, `timetables.ts` | one person's month; the list of all students' timetables | stay for the month; the list is the model for "all students" |

**4. Which engine files read or change the weekly time?**

| File | The week in it |
|---|---|
| `engine_v2/waiting.py` | works by weekday and start; a booked offer or swap changes the week for good (`:349`, `:492`) |
| `engine_v2/vacancies.py` | a "vacant batch" **is** a weekly class (weekday + start + coach, `:110`); a suggested fill is for good, an override only this month (`:430`) |
| `engine_v2/reoptimise.py` | moves one weekly time for good (`:93`), at most 3 a month and one student once in 3 months (Q69) |
| `engine_v2/reschedule.py`, `handover.py` | one class on one date; never the week |
| `engine_v2/horizon.py` | only compares the weeks of months (`:97`) and lets short students go first |

The first three already think in weekly classes. With a stored week they can point to the record instead of finding the class again on every date.

**5. Seats, coach limits, make-ups.**
- `engine/coach_capacity.py` answers "may this coach take this class at this time?" for one date. It can be asked once for each of the 4 weeks. It also already tells two weekly classes of one coach at the same time apart (`weekly_tracks`, `:253`).
- `engine/coach_load.py` counts how full a coach is by the month (`:1` to `:25`). For the week: number of weekly classes × ticks.
- **Conflict found:** the limit for a second coach is counted by the month (2 for Squad, 3 for Group), one weekly class is 4. See 7.3, question 16.
- Make-ups (`engine/compensation.py`, `compensation_request.py`) look for free seats date by date and may go into the next month. They need no weekly schedule and can stay as they are.
- `engine/effective_schedule_service.py` puts the one-time changes on top of the saved month, first by class id, then by date + time + coach. That is why the fixed key (3.7, point 5) matters.

**6. Fees: no.** A fee is an amount per student and month (`20261120000000_fees.sql:12`, `:81`, `:101`). Neither the quota nor the number of classes is used. Nothing changes there.

**7. Which earlier decisions would change?** (`docs/DECISIONS.md`, line numbers of 2026-12-29)

| Decision | With the new way |
|---|---|
| N5 and Q87 (2026-11-24, line 454): only marked changes reach the next month; Q95 (line 514): a suggested fill stays, an override is for this month | replaced by the switch: Absolute ON or OFF |
| A joiner gets only full weeks (2026-12-21, line 822) | replaced by answer 3: every fixed day that is left |
| Attendance % without tournaments and without make-ups of an absence (Q82, Q84, line 425); requested make-ups bring their own allowance (Q94, lines 502 and 517) | replaced by answer 10 for the four numbers |
| New students are placed by themselves (Q90, lines 462 and 472) | open: 7.3, question 17 |
| At most one second coach, 2 or 3 classes a month (2026-12-20, lines 775 to 784) | open: 7.3, question 16 |
| Follow and Mixed (2026-12-17, lines 736 and 737; 2026-12-29) | fall away with the old way |
| Stay as they are: one class a day for a student (Q134 lets an Admin add a second one with a reason), every Sunday is a tournament (line 864), any coach with the fewest classes runs it (line 879), a past day only with a reason (Q135, line 897), a break takes out the classes on its days (Q74, Q75), at most 3 engine moves a month (Q69), coach lists count only for new students | no change |

**8. The short rest (step K2b, cycle 11).**
- **Convert, level change, preferred times, return from a break, Reactivate** (`web/server/routes/studentLifecycle.ts:345`, `:645`): all take the student out from a date on and then place them with a plan **for one month**, as a change set made by `planOps`, which has no mark. So none of them reaches
  the next month by itself. In the new way each of them must change the weekly schedule first; the month follows. When no plan is chosen, a card waits in Action Center today ("Conversion pending", "Resume: reassign"); that stays.
- **Break:** the batch seat is free at once and the week is kept as the "paused schedule" (`student_break_recorded`; `docs/features/06` C3), nothing comes back by itself. Default 21 of section 7.3 says the times come back when there is room; **today an Admin always confirms it** (06, "No auto-resume"; Q68). Default 21 is corrected.
- **Student left:** out of every later class from the leaving date on, nothing is deleted. In the new way: "valid to" = the leaving date.
- **Several compensation requests for one student in one month are allowed** (no unique index in `20261214000000_compensation_requests.sql:86`, no check in `compensation_request_create` or `web/server/routes/compensationRequests.ts:304`). So "any number" of text B works already: 10 in one request, as many requests as needed, only for this month or later.
- **A class of today** may not be moved or taken away once it has started or attendance is in (DB-04, 2026-12-23, compensation classes). The maker of section 3.7 needs the same guard: "from today on" is not enough, it must leave every class that has started or has attendance.
- **"Existing" means "published" today** (2026-12-21: a student who is new in a month that is not published is planned afresh). Without publishing the word needs a new meaning: existing = is in the weekly schedule.
- **A coach who is deleted or stops** (2026-12-21): the class keeps day, time and students and says "Coach needed". The weekly class must do the same; this fits default 11.
- **A student's own number and start date count at once**, from the running month on (2026-12-21). So a changed number is one more event that starts the maker, and a higher number makes the week incomplete (49 / 50).
- **Every class has a kind**, Regular or Tournament (2026-12-23, `docs/features/15_class_kind.md`), and regular classes on Sunday are only possible when the academy's switch is ON. The weekly class must store its kind.
- **"Most classes a week" of a coach** (`docs/features/07`, H9 upgrade 9) is counted by the real calendar week. With ticks by the weekday a real week can be fuller than one week of the plan looks: see section 5, point 4.
- `docs/OPEN_QUESTIONS.md` Q40 is about where the engine runs (hosting). Nothing to do with the week.

**9. Two more facts found while preparing K6 (cycle 11).**
- **A month with five Sundays takes a regular class away, often in the middle of the month.** All five tournaments stay, and one regular class more than usual is taken out of the week that has the most classes, the latest one first (`_fit_recurring_to_quota`, `engine/scheduler.py:320`; `trim_evenly`, `engine/tournaments.py:502`). So quota 12 becomes
  5 + 7 and one fixed weekday has a hole. This is one more reason why the weeks of a month do not look alike.
- **The word "batch" has two meanings, and one of them is followed by nobody.** People → Batches keeps a batch with name, ID, level, type, a fixed trainer, its days and times as free text (`weekly_slots`, e.g. "Mon 08:00 PM") and its students, one batch per student (`models/batch.py:13` to `:26`, `web/src/pages/BatchesPage.tsx:198`). The engine reads neither the
  trainer nor the days when it makes a month (`master_batches`: "accepted for compatibility only", `engine/dynamic_scheduler.py:776`). The classes are made from the students alone. Vacant batches calls something else a batch: weekday + start + coach (point 4).
  Text B wants the batch name and ID on each block, so the two must be brought together: section 7.3.
- The first day of the week is a setting of the academy (`week_starts_on`, the standard is Monday; `engine/weeks.py`). Text B wants Sunday to Saturday: the new page follows the setting, and Bathri can set it to Sunday.

### 9.3 What the advisor said (step K4, cycle 11), and what I do with it

| # | Advice | Followed? |
|---|---|---|
| a | The causes are right, but sort them by what one sees: **from month to month** = 1 and 2; **inside one month** = 3 and a new **4: Action Center's "Best fit", "Finish soonest" and single dates** (9.1, point 2). Text A complains first about different days across weeks, so about 3 and 4. The 5 % is probably too low (made-up students always had 3 free weekdays, tournaments off) | yes: 3.2 |
| b1 | The quota stop is more than a safety check. The month starts on a Wednesday, on the 10th Wednesday becomes Tuesday: Wed 1, 8 and Tue 14, 21, 28 = 5 for one weekly time. Say which date falls away | yes. Calendar checked. Rule: every weekly time gives at most 4 × its weight in a month; the last date falls away |
| b2 | The 5th Sunday: "every Sunday is a tournament" against "the 5th weekday stays free". January 2027 has five Sundays | yes: new question |
| b3 | The class on a 5th weekday may be for one student alone and costs a coach hour. First join another fitting class, then open one, else Action Center | yes: new question |
| b4 | Compensation classes on the last days of the month compete with lost classes for the same dates: lost classes first | yes: question 8 |
| b5 | One-time changes on a weekly class that changes or goes OFF later need a rule: keep them when they still fit, else Action Center, never drop them silently | yes: new question |
| b6 | The maker must fill the engine's month too, not only `class_sessions`: Day Planner, Action Center and the rule checks read the engine's month | yes: 3.7, point 5 |
| b7 | With two months always there, one missed night does no harm. A timer in the database cannot run the maker by itself (it lives in the web server and the engine), it must call them. A failed run must be visible, because nobody checks months any more | yes: 3.7, point 5 |
| c | Second coach: keep the default, correct the reason. A 0.50 time is 2 classes (allowed for Squad), 0.75 is 3 (allowed for Group); only a full weekly time breaks the limit. Keep Bathri's numbers as the automatic limit, an Admin may allow a full one with a reason. The price: more students are shown as not covered | yes: question 16 |
| d3 | The joiner: "also a 5th one" is against answer 3 (6 classes) and the rule of the 5th weekday. Joining on 15 January 2027 with Tuesday, Saturday, Sunday: 8 with the 5th dates, 6 without | yes. Calendar checked: question 3 |
| d17 | One click for every new student overturns Q90 without need. When a complete week fits, place it by itself, with Undo; a card only when it does not fit | yes: question 17 |
| d18, d22 | 18 is a change from today, say so. 22 is no question any more | yes |
| e | The smaller way (the mark `permanent` on everything + months that publish themselves) repairs most of causes 1 and 2, but cannot hold weights, "Tuesday OFF", shared 0.50 seats or a true 49 / 50, because the week is still guessed. **Best is the middle way: store the week and only replace the place where the engine gets it from** (`derive_recurring_patterns`, `routine_overrides`). Putting it on the dates, the one-time changes, `publishMonth` and the queue stay. A new input, not a new engine | yes: section 2 |

Also from it: as soon as one month is published, cause 1 is gone without building anything.

---

## 10. Topics for the outside research (step K5)

Use general words only. Never put the name of the app, the academy or Bathri into a search.
1. Music, tutoring and language schools: fixed weekly lessons with a fixed number per month ("four-lesson month"), and what they do with a fifth week.
2. Alternating weeks (A / B weeks) in timetable software: how seats and teacher time are counted per week.
3. Make-up lessons, joining in the middle of a month, and how attendance is shown beside make-ups.

---

## 11. How the final answer to Bathri must look (step K10)

In the chat, in simple words, short:
1. The verdict in one or two sentences.
2. Why the days look random today (the causes of section 3.2 that are still true after K1).
3. What fits, and what must be corrected, with one small example each.
4. What could be removed later, and what stays.
5. The rules as Bathri decided them (section 7.1) with one example month, then the open defaults (section 7.3) as one list for a single "yes".
6. Which of the named skills were used, and which do not exist or were left out, in one or two lines.
7. "Nothing was built. I wait for your yes."

---

## Appendix: the two design texts of Bathri (2026-12-29), word for word

Only the example student's name was replaced by "Example Student".

### Text A

~~~text
# Logic Verification Request: Absolute Weekly Schedule System with Weightages & Strict Monthly Quota Cap

**IMPORTANT: DO NOT WRITE OR MODIFY ANY CODE YET.**
First, read and analyze the current scheduling codebase thoroughly, verify the proposed logic below against our existing architecture, identify any gaps, conflicts, or edge cases, and discuss your findings with me so we can finalize the design before building.

---

## Context & Problem
Currently, when a new student joins or schedules are built for a month, Action Center and the scheduler can assign classes on different/random days and times across weeks. Instead of random weekly variations inside a monthly schedule, we want to move to an **Absolute Weekly Schedule** model for both new students and the entire academy—so every student and coach follows a consistent, repeating weekly routine month after month.

---

## Proposed Logic to Verify

### 1. Core Concept: Absolute Weekly Schedule (Replicated Month-to-Month)
- Define **one fixed weekly template (Absolute Schedule)** per student (and aligned with their assigned coach/batch).
- Once set, that weekly template automatically replicates across the weeks of the current month and continues repeating identically in every upcoming month.
- **Example (illustrative only):**
  - A student (e.g., *Example Student*) has a monthly quota of `12` and 3 fixed weekly slots:
    - Tuesday `7:00 PM – 8:00 PM`
    - Saturday `7:00 PM – 8:00 PM`
    - Sunday `11:00 AM – 12:00 PM`
  - Those 3 weekly slots replicate across 4 weeks to fulfill the `12`-class monthly quota, and repeat the exact same way every following month for both the student and the coach.

### 2. Hard Monthly Quota Cap (Strict Stop Rule)
- Every student's schedule generation is strictly capped by their **Monthly Quota**.
- Even if a calendar month has extra occurrences of a scheduled weekday (e.g., a 5th Tuesday or extra days in a 30/31-day month), **the moment the student reaches their monthly quota, generation stops**. Never schedule extra classes beyond the monthly quota.

### 3. Dedicated "Absolute Schedule" Page
Add a dedicated **Absolute Schedule** page displaying all students' repeating weekly templates. Each student's schedule entries should display:
- **Student Name & ID**
- **Batch Type** (e.g., Individual, Squad, Group, or any configured batch)
- **Day of Week** (e.g., Tuesday, Saturday, Sunday)
- **Time Slot & Assigned Coach**
- **Weightage** (`1`, `0.75`, `0.50`, `0.25`)
- **ON / OFF Toggle** beside each day/slot:
  - **ON:** Active — continues replicating automatically every month.
  - **OFF:** Inactive — stops replicating in future months (and can also be deleted).

### 4. Permanent Day Changes & "Absolute" Toggle on Class Actions
- **Permanent Switch:** If a student wants to permanently drop one day (e.g., Tuesday) and move to another (e.g., Wednesday), the admin turns **OFF** / deletes Tuesday on the Absolute Schedule and adds Wednesday based on vacant batch capacity and coach availability. Future months automatically follow the updated pattern.
- **"Absolute" Button/Toggle in Action Center, Add Class, and Change/Reschedule Flows:**
  - **Absolute = ON (Permanent):** Saves the class/change into the student's Absolute Weekly Schedule so it repeats every month automatically.
  - **Absolute = OFF (One-Time / Temporary):** Used for absences, compensation classes, or one-off reschedules — applies only to that specific date without altering the student's repeating Absolute Schedule.

### 5. Weightage System (For Partial-Month / Alternating-Week Exceptions)
Most students use weightage `1` (every week), but for occasional exceptions where a student splits days across weeks (for example, dropping 4 Tuesdays and taking 2 Wednesdays + 2 Thursdays alternating), each absolute slot supports a **Weightage**:
- **`1.0` (`1`):** Repeats every week (all 4 weeks of the month).
- **`0.75`:** Occurs 3 weeks out of 4 (skips 1 week).
- **`0.50`:** Occurs 2 weeks out of 4 using an alternating 1-week interval (e.g., Week 1 ON, Week 2 OFF, Week 3 ON, Week 4 OFF — repeating cleanly each month; paired alternating days like Thursday can run on the alternate weeks).
- **`0.25`:** Occurs 1 week out of 4 (once per month).
- All weightage combinations still strictly respect the **Hard Monthly Quota Cap** (once the monthly quota is hit, no more classes are generated).

---

## What I Need From You Right Now (Verification & Discussion)
Read our entire existing scheduling system, database schema, Action Center, batch capacity logic, coach availability checks, and monthly build flow, then answer:
1. **Architecture Fit:** Does this Absolute Weekly Schedule + Weightage + ON/OFF + Hard Quota Cap logic fit cleanly with how our current scheduler, batches, coaches, and Action Center work?
2. **Edge Cases & Conflicts:** Flag any edge cases we should decide on before coding (e.g., week-offset handling for `0.50` / `0.75` / `0.25` weightages across months, mid-month student joins, holidays, batch seat reservations when a slot is `0.50`, coach conflicts, or migration of existing schedules).
3. **Refinements:** Suggest any cleaner ways to structure this without overcomplicating it.

Wait for my confirmation after our discussion before making any code changes.
~~~

### Text B

~~~text
# Logic Verification Request: Shift from Monthly Scheduler to Absolute Weekly Scheduler

**IMPORTANT: DO NOT WRITE OR MODIFY ANY CODE YET.**
Read our entire existing scheduling codebase first. Compare the **Absolute Weekly Scheduler** design below against our current monthly scheduler, verify every part of the logic, flag any gaps or edge cases, and identify any existing features or code that would become redundant if we adopt this as our primary scheduling engine. Wait for my approval after our discussion before coding.

---

## 1. Core Idea: 7-Day Absolute Weekly Schedule (4-Week Replication)
Instead of generating a 30-day monthly schedule where classes can shift across days/times, schedule **1 fixed Absolute Week (7 days)** per student and replicate it **4 times per month** (and identically every following month).

- **Why this works:** Every calendar month has at least 4 full weeks (4 occurrences of every weekday). Setting one clean weekly pattern for students and coaches guarantees fixed-day continuity and drastically reduces scheduling complexity.
- **Example (12-class quota):** 2 regular weekday classes + 1 Sunday tournament = **3 fixed weekly slots × 4 weeks = 12 classes/month**.
- **Month-End Buffer:** Because 4 full weeks cover 28 days, the remaining 2–3 days at the end of 30/31-day months stay naturally light/free for academies to handle leave makeups, compensation classes, or extra sessions (outside the Absolute Schedule).
- **Hard Quota Cap:** Once a student hits their monthly quota, stop generating classes for that month. Never exceed the monthly quota even if a month has a 5th occurrence of a weekday.

---

## 2. Universal Quota Algorithm: Multiple of 4 + Weightage
Handle **any** student monthly quota (multiples of 4, even, or odd) using one simple formula:

`Monthly Quota = (Nearest Lower Multiple of 4) + Remainder (0, 1, 2, or 3)`

- **Base Weekly Slots (Weightage `1.00`):**
  - Divide the multiple of 4 by 4 to get the number of full weekly slots (runs all 4 weeks):
    - `4` → 1 slot/week
    - `8` → 2 slots/week
    - `12` → 3 slots/week
    - `16` → 4 slots/week
    - `20` → 5 slots/week
- **Remainder Slot (Partial Weightage):**
  - If there is a remainder (e.g., quota `10` = `8` base + `2` remainder), assign the remainder to a weighted slot:
    - **`0.25` (Remainder 1):** Runs 1 week/month → **Week 1** (default, adjustable).
    - **`0.50` (Remainder 2):** Runs 2 weeks/month → **Week 1 & Week 3** (1-week interval; Week 2 & Week 4 off).
    - **`0.75` (Remainder 3):** Runs 3 weeks/month → **Week 1, Week 2, Week 3** (Week 4 kept free for month-end compensation buffer).
    - **`1.00` (Full):** Runs all 4 weeks/month.

---

## 3. Attendance & Compensation Tracking Rules
Keep Absolute Schedule attendance strictly separate from admin-granted compensation classes:

- If a student misses an Absolute Schedule class, it stays permanently recorded as **Absent** (compensation classes never erase original absences).
- Admins can grant any number of compensation classes independently; these do not alter the Absolute Schedule.
- Track and display 4 clear metrics against the student's monthly quota (example: quota `12`, attended `4` tournaments, missed `8` regular classes, took `6` compensation classes):
  1. **Absolute Present:** Scheduled absolute classes attended (`4`).
  2. **Absolute Absent:** Scheduled absolute classes missed (`8` — kept accurate).
  3. **Compensation Present:** Extra/makeup classes attended (`6`).
  4. **Overall Month Present:** `Absolute Present + Compensation Present` against the monthly quota (`4 + 6 = 10 / 12`).

---

## 4. Absolute Weekly Schedule View (UI & Controls)
Make the Absolute Weekly Schedule accessible from both **Action Center** and the **Absolute Schedule / Student Schedule page** (opening as a weekly calendar/drawer view):

- **Weekly Calendar Grid:**
  - **Columns:** Days of the week (`Sun` – `Sat`).
  - **Rows:** Academy operating time slots.
  - Each class block is **color-coded by batch type**. Clicking a block expands/shows the batch name, ID, enrolled students, and **ON/OFF toggles** to manage active recurring slots.
- **Academy Student Coverage Counter:**
  - Display total covered vs. total active students (e.g., `50 / 50 covered`).
  - If any student has an incomplete/unassigned weekly schedule (e.g., `49 / 50`), surface them in **Action Center** to resolve.
- **Multi-Select Batch Filters:**
  - Filter by `All`, any single batch (`Individual`, `Squad`, `Group`, or custom batches), or any combination (e.g., `Individual + Squad`, `Individual + Group`, `Squad + Group`).
- **Live Class Counters:**
  - Show total classes in the 1-week template and the projected monthly total (`Weekly Classes × 4`), updating dynamically per day and per active batch filter.

---

## What to Verify & Report Back
After reading the entire codebase, give me a clear, concise analysis covering:
1. **Logic Verification:** Does this 7-day Absolute Weekly Schedule + `(Multiple of 4 + Weightage)` + Attendance split logic hold up cleanly across our entire app?
2. **Comparison with Current Scheduler:** How does this compare to our current monthly scheduling engine, and what exact parts of the current codebase become **redundant or safe to remove** once this becomes the primary engine?
3. **Edge Cases to Decide Together:** Flag any practical edge cases (e.g., mid-month joins, holidays, weightage seat-sharing in batches, coach availability checks, or migrating existing data) so we can finalize the exact spec before building.
~~~

### What Bathri wrote around the two texts

Before: "save this we will do this in later.now i give you to think in /godmode. just think and check. same dont build anything until get my permission to build. all you have to do is just read the prompt and think , compare with existing scheduler. ok?"
("save this" is Task J.)

After: "think. after your thinking , tell me your opinion about this. use /advisor /egm:egm-bootstrap /egm:egm-brainstorm /egm:egm-lite /egm:egm-draft /egm:egm-resolve /egm:egm-review /egm:egm-review-loop /deep-research /debug /run-skill-generator
/skill-finder:skill-finder /skill-doctor /anthropic-skills:skill-finder /archify finish it properly. /deep-research"

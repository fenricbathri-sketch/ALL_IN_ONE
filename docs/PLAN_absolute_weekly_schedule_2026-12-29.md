# Absolute Weekly Schedule: checking the idea

> **BUILDING ALLOWED by Bathri, 2026-12-29 (cycle 12):** "all 18 accepted , and Build B also". Task J goes first, then section 8 step by step (Task L in `HANDOVER.md`). Nothing of it is built yet. The opinion was given in cycle 11; Bathri accepted the 18 defaults (7.3). No code, setting, database or live record was changed, and no test of the app was run.
> Read first: the words (start of section 3, and 5.1), the opinion (section 2), the rules (5.2) with the example month (5.3), the open questions (7.3), Bathri's own questions (12). Sections 3, 6 and 9 are the evidence.
> The steps are in `ABSOLUTE_WEEKLY_SCHEDULE.md` (main folder). How it must look (heatmap drawer): `docs/features/17_absolute_weekly_schedule.md`.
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

**What the new way must do:** one fixed week for each student, kept until a person changes it · every month made from it by itself · exactly the monthly number, never more by itself · a change counts from its day on · one can see at once who has no complete week.

**What it does not do:** no change of the fees · no change of a past month · no ON / OFF for a whole batch yet (answer 6) · no filling of gaps with classes on odd days (answer 7) · nothing for several academies.

---

## 2. My opinion (final, step K6)

**Yes. The idea is right and it fits this app. I would build it, the "middle way": the app stores the week, and the week writes the months. The rest of the machine stays.** The engine gets a new source, the stored week; it is not a second engine beside it (what is really new: 5.8, point 9).

**Why it is right**
1. Families, students and coaches live by the week, and the engine already does too: its solver, the waiting lists, vacant batches and "Better places" work with weekly times (section 9.1, point 4). Only one thing is missing: a place where the week is kept. Today it is guessed again for every month (3.1).
2. It works for most students. In a test with made-up data 123 of 130 students (95 %) who need only two weekday times got both as fixed times. Their Sunday tournament was not part of the test (3.9).
3. A change is made once. Today, what an Admin solves in Action Center is unknown to the next month (3.3).
4. Some other schools work like this: four lessons a month on a fixed weekday, a 5th week is for make-up lessons or a break. About as many teach in the 5th week too, for the same fee (section 10).

**What Bathri should know before saying yes**
1. **Some students will show as "not covered":** their fixed times do not add up to the monthly number. Those who need three weekday times are the hard ones: in a very busy made-up academy about every third of them at the start (3.9). Today odd dates hide this. An Admin then asks for another day (answer 7), allows a second coach (7.3, question 1), or gives the student their own smaller monthly number.
   The only number from the live demo data: on 2026-12-20 13 students of January were short because their own free days were too few.
2. **A month has a 5th date of a weekday (for example a 5th Saturday) only about 1 time in 3.** A year has 84 cases (7 weekdays in 12 months), 29 of them have a 5th date. When there is one and a seat is free, a class lost by a holiday goes there by itself. When not, the app proposes a day and an Admin confirms it.
3. **A weekly time gives 48 classes a year.** About 4 times a year its day comes without a class, always at the end of a month. With three weekdays these are single days, not a free week. Families should hear this at the start, best as dates ("no class on Saturday 30 January"), not as a rule.
4. **Nobody looks at a month before it starts any more.** So the check must happen when the week is saved, and when the app could not write a month, the page Today must say so.

**The strongest argument against it.** In the hardest case tested (a very busy made-up academy, everybody needs three weekday times) 126 of 130 students get all their classes today, because the engine may use any date; but only 75 have the same times every week. With fixed times only, 89 to 107 of them do at the start. (These numbers come from made-up data and a simple search. A search made for fixed weeks may find more; nobody has measured that yet.) If "everybody has 12 classes" counts more than "always the same time", today's way is better. I still agree with Bathri's choice (answer 7): a family can plan with
a fixed time, and a missing time is visible and can be solved once, for good. But the choice should be made with this number in mind.

**Other ways I looked at**

| Way | Why not |
|---|---|
| Change nothing, only publish every month | The next Build then repeats the times (measured in 3.8), so cause 1 of section 3.2 is gone without building anything. But what is changed after the Build is still forgotten, and the different days inside a month stay. When to publish is Bathri's decision |
| The smaller way: the mark `permanent` on every change, plus months that publish themselves | Repairs most of "the next month forgets it", and "Tuesday OFF" could be added to it with little work. It cannot keep a class every second week, two students sharing one seat, or a true 49 / 50, because the week would still be guessed |
| **What Settings already has:** Timetable style "Follow my timetable" or "Mixed" (`web/src/features/settings/academySetup/RulesCards.tsx:105`). Every class then repeats from the last published month as it is; Mixed also adds what a student is short of the monthly number | The cheapest first help, nothing to build. But it needs a published month, does not know changes made after the Build unless they have the mark, still guesses the week, and Mixed still adds classes on odd dates. **It is a good bridge** while the new way is not built. Not tried in this task |
| A new weekly engine beside the old one | Two rule books that must always agree. The old engine already finds weekly times |
| Real calendar weeks (for example Sunday to Saturday), or a fixed rhythm of two weeks through the year | In the first, the first and the last week of a month are often only half there, so the monthly number does not hold; Bathri counts by the weekday. The second gives 2 or 3 classes in a month, so the monthly number would not hold |
| Write the classes straight into the tables of coaches and families, without the engine's month | Day Planner, Action Center and the rule checks read the engine's month. They would then see another month than the coaches |

**Order:** Task J goes live first (monthly quota per batch type): its quota order and its hard limit are the base of this plan. Then section 8, step by step, behind switches.

---

## 3. How it works today

**Words of today's app**

| Word | What it means |
|---|---|
| Batch type | how many students share a class. Standard: Individual 1, Squad 4, Group 7 to 8. An academy can add its own |
| Quota (monthly quota) | how many classes a student gets in one month, normally 12 |
| Engine, solver | the program that makes the schedule (folder `scheduler/`). The solver is its part that searches for the best places; "Engine v2" (`engine_v2/`) is the newer half of the engine |
| Build | the button that lets the engine make one whole month. The result is a **draft** |
| Publish (lock) | an Admin makes the draft valid. Only then coaches and families see its classes |
| Action Center | the page with everything an Admin must solve, for example "missing 4 of 12 classes", each with proposals |
| Change set | one saved change with everything that belongs to it: look at it first, apply, Undo |
| Compensation class, make-up | an extra class for a missed one |
| Tournament | every Sunday, for Levels 3 to 10. It counts as one class |
| The mark `permanent` | a flag on a change that tells the next Build to repeat it |
| Q87, N5, DB-04 | numbers of earlier questions and decisions, in `docs/DECISIONS.md` |
| K1 to K11, Task J | the steps of this study and the task before it, in `HANDOVER.md` |

### 3.1 How a month is made [code]

`_run_engine` (`engine/scheduler.py:483`), in this order:
1. Read the last **published** month before this one (`load_absolute_source`, `engine/reference_scheduler.py:155`).
2. **Guess** each student's week from it (`derive_recurring_patterns`, `:210`): a weekday seen on at least 2 dates (`MIN_RECURRING_OCCURRENCES`, `:18`), with the most common time and coach.
3. Sort the students (`classify_students`, `engine/scheduler.py:189`): has a week = "recurring"; not in that month = "new".
4. Put the week on every matching date (`project_recurring_classes`, `engine/reference_scheduler.py:408`) and take out classes of coaches on leave.
5. Sunday tournaments, then cut to the quota (`_fit_recurring_to_quota`, `engine/scheduler.py:320`).
6. Place new students and missing classes with the solver (`engine_v2/solver/`), then check everything.

### 3.2 Why the days look random: five causes

**From one month to the next**
1. **No month is published on the live site** (December 2026 and January 2027 are only drafts). Then there is no month to read a week from, so **every Build places every student as new**.
   [code: `_latest_locked_source`, `engine/reference_scheduler.py:78`; state of the live site from `HANDOVER.md`]
2. **Most changes made after the Build are forgotten, also those made before publishing** (publishing only sets a mark on the run, `storage/database.py:1284`; the saved classes stay as built). The week is read from the month "as locked, without later changes"; only changes with the mark `permanent` are added (`routine_overrides`, `:102`). A student who
   joined after publishing is not in that month, so the next month places them as new again. [code] A re-publish does not change this: it reads the month from the engine and writes only to Clevermate's own tables (section 3.7, point 3).

**Inside one month**

3. **"Most classes" wins over "same weekly time".** The solver first finds a real weekly routine (weekday, start, coach: `engine_v2/solver/model.py`, `cpsat.py`). Then `engine_v2/solver/place.py` puts missing
   classes on other free dates (`_fill` `:678`, `_sweep` `:723`, `_rescue` `:800`), and a second answer made date by date (`_dated_answer`, `:557`) is taken when it places more classes. `_score` (`:472`) counts classes and
   fairness, not regular times. [code; measured with made-up data in 3.8: 5 % of the classes, but about every third student has one]
4. **Action Center picks days one by one.** "Best fit", "Finish soonest" and the single dates may use a different day every week; only "Same routine" looks for a weekly time (section 9.1, point 2). [code]
5. **A 5th Sunday takes a regular class away**, often in the middle of the month (section 9.1, point 9). [code]

Text A complains first about different days "across weeks", so about 3, 4 and 5. Which cause weighs most on the live data was not measured.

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
| **Action Center: a plan used there, a single class added there, the plans of the student changes** | **no** | `engine_v2/action_center.py:507`; `web/server/routes/absences.ts:296`; `planOps`, `web/server/routes/studentLifecycle.ts:200` |

The mark is made nowhere else (the word `permanent` searched in `scheduler/app`, `web/server`, `web/src`). The last line is the most important one: what an Admin solves in Action Center in one month is unknown to the Build of the next month.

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
  So the 4-week month of text B is already Bathri's own rule. A break takes out the student's own planned classes (Q74, Q75, `docs/DECISIONS.md:250`); the share of days is only used when nothing is planned yet (`adjusted_quota`, `:88`).
- **Tournaments** [code] (`engine/tournaments.py`): every Sunday, one start per level group, Levels 3 to 10 in pairs; Levels 1, 2 and above 10 do not play. **The coach is chosen again for each Sunday** (fewest classes that month, owner
  2026-12-24), so it can change from Sunday to Sunday. A quota of 4 gives 4 tournaments and no regular class (`engine/scheduler.py:347`).
- **Attendance** [code] (`web/supabase/migrations/20261231256000_monthly_quota_scope.sql:536` to `:547`): Present and Absent count only regular and extra classes, **no tournaments**. A missed class stays Absent after a make-up, as text B wants (Q84).
  Make-ups given on request come **on top of** the quota (Q94). So the example of text B (quota 12, 4 tournaments attended, 8 missed, 6 make-ups) does not show 10 / 12 today: tournaments are not in Present, and request
  make-ups raise the total to 18. [worked out from the SQL, not run]

### 3.6 Today and the new way side by side

| | Today | With a stored week |
|---|---|---|
| Where the week comes from | guessed from the last published month | stored; only people change it (only a new student's first week may be set by the app, question 3) |
| New student in a running month | that month only | goes into the week, stays |
| What an Admin solves in Action Center | that month only | "every week from now on" or "only this date" |
| First goal | most classes | same weekly time |
| Fifth Tuesday | cut away by the quota | free; used only when a class was lost |
| Fifth Sunday | the tournament counts, a regular class falls away | free, like every 5th weekday (7.3, question 2) |
| A class every second week | not possible | possible (ticks) |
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

**5. What must make the classes instead** [idea]. Only one new part, called **the maker** here. Everything behind it can stay:
- **What it does:** it takes the weekly schedule, the holidays, the breaks, the joining and leaving dates and the tournaments, and writes the engine's **saved month** (`absolute_baselines`), the same record a Build writes today. Then the old chain runs unchanged: one-time changes on top (`_build_effective_schedule`,
  `engine/effective_schedule_service.py:198`), `publishMonth`, `class_sessions`. So Day Planner, Action Center and the rule checks, which read the engine's month, always see the same month as coaches and families.
- **What it has chosen once stays** (kept as a small record of its own, 5.8, point 3): the coach of a Sunday, the new date of a lost class. It chooses again only when that is no longer possible. Otherwise the coach "with the fewest classes" could be another one every night.
- **What it never touches:** a date before today, a class that has started, a class with attendance in it (also attendance that still waits for approval). It writes only the rest of the month.
- **The month counts as published as soon as it is written.** So everything that asks for the state of a month (point 2) keeps working. But today "published" also means "never write it again": the engine refuses to save such a month (`main.py:1436`). This second meaning must move from the month to the date (5.8, point 2).
- **When it runs:** after a change of the week, of a student's dates or number, of a holiday or a break (the queue of `resync.ts` stays, only the condition "locked" goes), and when the first page of a day is opened, so a new month appears in time.
- **There is no daily timer today.** The one in the database was switched off (`20261124010000_step4_people_rules.sql:9`), the web server has none, and both services sleep when nobody uses them (`docs/perf/OPTIMIZATION_REPORT_2026-12-14.md:12`). Not needed at the start: "after every change" and "the first page of the day" are enough, because two months are always there. If a gap shows up later: a timer in the database or at Railway that **calls** the maker (it lives in the web server and
  the engine, the database cannot run it alone). As a second guard the first page opened on a day asks "are both months there?". Because two months are always there, one missed night does no harm.
- **Every class keeps one fixed key: weekly class + date.** Attendance, absences, coach attendance and Undo all hang on `session_key`, and a one-time change looks for its class by this id first; a new key would cut them off. It also makes a second run harmless: the same class is written again, not twice.
- **A one-time change whose class is gone** needs a clear rule. Today an added or removed student is then set aside without a word (`unmatched_changes`, `engine/effective_schedule_service.py:563`), and a moved class is made again from the change itself (`:465` to `:470`). In the new way it becomes a card in Action Center (section 5.2, rule 12).
- **The month's numbers** (`seed_monthly_quotas`) come from the same run. Without a row the app already shows the student's own number (end of `attendance_quota_rows`, `20261231256000_monthly_quota_scope.sql`).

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

- What it says: cause 3 of section 3.2 (odd dates inside one month) is about 1 class in 20, and it touches about every third student. The share is probably too low: the made-up students always have 3 free weekdays and there were no tournaments. When a month was published before, almost everything repeats
  (causes 1 and 2 of section 3.2 are gone then). The live data was not measured.
- What it does not say: February 2027 has exactly 28 days, which is the easiest month there is. And the second question of K3 (how many students cannot get a complete fixed week from their own free days) is **not measured**: the made-up students always have at least 3 free weekdays, so
  the answer 0 means nothing. The only real hint stays 2026-12-20: 13 students of January (demo data) were short because their own free days were too few (`docs/DECISIONS.md`).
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
- **How full the academy is matters** (three weekday times each, same 14 coaches, fewer students):

| Students | Complete today, with odd dates | Fixed week today | Fixed times only, one coach | Fixed times only, second coach allowed |
|---|---|---|---|---|
| 130 | 126 (97 %) | 75 (58 %) | 89 (68 %) | 107 (82 %) |
| 100 | 99 (99 %) | 58 (58 %) | 75 (75 %) | 82 (82 %) |
| 70 | 70 (100 %) | 40 (57 %) | 58 (83 %) | 59 (84 %) |

  Even with half the students about every sixth one is "not covered" at the start. So "not covered" is a normal state that the page must show well, not a rare mistake.
- What it does not say: the made-up students always have at least 3 free weekdays, a real academy may have less; my search was a simple one, a better one may find more; six times more time for the solver changed nothing. In the second row the Sundays were not built, the students simply needed 8 classes.

---

## 4. The two texts, point by point

| Point | Verdict | Why |
|---|---|---|
| A1 One fixed week, repeated | fits | The engine already works it out; it must be stored |
| A2 Stop at the quota | fits | Built in Task J, not live. The first 12 dates of a month are always the 1st to 4th of each weekday, because every 4th one is on the 28th or earlier and every 5th one on the 29th or later. So text A ("stop") and text B ("4 weeks") say the same. In a month with a change the stop needs one more rule (5.2, rule 5) |
| A3 Page "Absolute Schedule" | fits, new | No table for a weekly plan in `web/supabase/migrations`. What can be used again: section 9.1, point 3 |
| A4 Permanent change, Absolute ON / OFF | fits, half there | Sections 3.3 and 3.4. ON must **replace** a time when the week is already full. A change counts in the same month (answer 4) |
| A5 Weightage | fits with a correction | Store **which weeks**, not only the weight. "2 Wednesdays + 2 Thursdays alternating" needs Wednesday in 1 + 3 and Thursday in 2 + 4; a weight of 0.50 alone cannot say that |
| B1 7 days × 4 | fits with a correction | Counted by weekday, as Bathri explained. The free days at the end of a month are 0 to 3, and only in 1 of 3 cases the weekday one needs |
| B2 Multiple of 4 + rest | right for 1 to 28 | 29 to 31 cannot be done with one class a day in 4 weeks. Students without the Sunday tournament: at most 24, as long as regular classes on Sunday are off in Settings. Settings allow 1 to 31 |
| B3 Four attendance numbers | decided (answer 10) | Changes two things of today: tournaments in Present / Absent, and Q94 |
| B4 Weekly view, coverage 49 / 50, filters, live totals | fits, new | The monthly total is the sum of the weeks in which each class runs, not always × 4. The batch name and ID on a block need the rule of 7.3, question 16 |

---

## 5. The rules of the new way

The numbers in [ ] show where a rule comes from: A and B are the texts, "answer" is section 7.1, "question" is a default of section 7.3 that Bathri has not accepted yet.

### 5.1 The words

- **Weekly class:** a class that repeats. It has a weekday, a start, a coach, a level, a batch type, a kind (Regular or Tournament) and its students. On a date it takes place when at least one of its students comes that day.
- **Weekly time:** the place of one student in one weekly class.
- **Ticks:** in which weeks the student comes: the 1st, 2nd, 3rd and 4th of that weekday in the month. The **weight** is the number of ticks divided by 4: 1, 0.75, 0.50 or 0.25.
- **Monthly number:** the quota: the student's own number, else the number of the batch type, else the number of the academy (Task J).
- **The maker:** the new part of the program that writes the classes of a month from the weekly schedule. It takes the place of the monthly Build (3.7, point 5).
- **Covered:** all ticks of a student together are exactly the monthly number, and none of these times is marked "needs a new time" or "Coach needed". 12 = 4 + 4 + 4. 10 = 4 + 4 + 2. "49 / 50" counts these students; a student on a break is not counted.
- **Lost class:** a weekly class that cannot take place on its date: a holiday, or the coach is away and there is no substitute.
- **"Every week from now on" and "Only this date":** the two choices for a change. In text A they are Absolute ON and OFF. Better words are needed, because ON / OFF already means something else beside a weekly time (OFF = this time stops). The page may still be called Absolute Schedule.
  "From now on" can also be a later day, for example the 1st of the next month. Then no month is mixed.

### 5.2 The rules

1. **Only people change the week.** The app proposes. It never moves or removes a weekly time by itself. One exception: the first week of a new student, when it fits completely. [A1; questions 3, 10, 11]
2. **A month is the week, written on dates.** Each weekly time runs on its ticked dates. The 5th of a weekday stays free. [answers 1, 9]
3. **Never more than the monthly number.** The ticks of a student cannot be more than the monthly number. When the week is full, the app asks which time the new one replaces. [A2]
4. **A lost class moves to another date of the same weekly time, later in the same month,** if a seat is free. The app does this by itself. It tries the 5th date first (Saturday 9 is a holiday, so the class is on Saturday 30). A student who comes only in some weeks can also get a week without a tick (comes on the 1st and 3rd Saturday, so the 2nd or 4th is possible). When there is no such date, Action Center shows it with a ready proposal (often one of the free days at the end of the month) and an Admin confirms it or gives another day. [answer 2]
5. **A change "every week from now on" counts from its day on, in the same month.** What is done at the old time stays and counts. Then the next **ticked** dates of the new time follow, until this weekly time has given what it still had to give in this month: normally 4, with a weight of 0.50 only 2, for somebody who joined late only what was left. The student's number for the month is always a hard stop. If one is missing, a 5th or an unticked date of that weekday is used, when seat and coach are free on it. One too many: the last one falls away. One too few: Action Center. [answer 4]
6. **Who joins during a month** gets the ticked dates from the start date on, no 5th one, and the full week from the next month. The monthly number of that month is what was left (6 of 6). The same for a break, for leaving and for a new monthly number: that month counts what was held and what is left. [answer 3; questions 4 and 18]
   A time that is **added** for a student who was not covered works like rule 5: ticked dates first, then a 5th one, but never above the monthly number (Saturday added on 10 January: 16, 23, 30). [question 4]
7. **OFF frees the seat at once,** for this student only, from that day on. ON again only when the place is still free. The monthly number stays, so without another time the student is "not covered" and Action Center shows what is missing. Delete takes the time off the list; classes that were held stay. [answers 5, 6]
8. **"Only this date" never changes the week.** A weekly class that is moved to another date stays the same class: Present or Absent, not Compensation.
9. **The past stays.** The app never changes a date before today, a class that has started, or a class with attendance. An Admin may still correct a past class by hand, with a reason, as today (Q135).
10. **The check comes when somebody saves.** For each ticked week: a free seat; the coach is free, at work and inside the limits; the student is free and has no other class that day; level and batch type fit. The same is checked for every real date still ahead in the months that are already written, because compensation classes, moved classes and leave stand there too, and the week does not know them. When the week fits and only single dates clash, the week is saved and those dates go to Action Center. What does not fit is not saved, and the reason is shown. Where an Admin may go over a rule with a reason today (for example a coach who is not listed for the level), this stays possible.
11. **This month and the next one are always there.** After every change, and when the first page of a day is opened, the app writes what is missing. Before it writes, it checks the result (5.8, point 4). A single class that may not stand there is left out and goes to Action Center. When the run itself is wrong, the old month stays and the page Today says so.
12. **One-time changes stay when their weekly class changes later,** if they still fit. If not, they show in Action Center. Nothing disappears without a word. [question 17]
13. **The Sunday tournament is a weekly time with a fixed start.** The coach is chosen for each Sunday when the month is written: the one with the fewest classes. After that the coach stays for this Sunday, unless they cannot come. Only a coach named in the academy's own Excel is the same every Sunday, as today (2026-12-24). [answer 8; for the 5th Sunday question 2]
14. **Four numbers show the month,** each against the monthly number: **Present** (weekly classes attended, tournaments too), **Absent** (weekly classes missed; stays, also after a compensation class), **Compensation** (extra classes attended, only the number), **Overall** (Present + Compensation; may be above 100 %). The numbers stand beside the percent, "14 of 12 = 117 %", so everybody sees where it comes from. [answer 10]
   A lost class (holiday, or the coach is on leave) without a new date is neither Present nor Absent, and the monthly number stays 12 (Bathri, 2026-11-17).

### 5.3 One month as an example: January 2027

"Example Student", monthly number 12: Tuesday 7 PM, Saturday 7 PM, Sunday tournament 11 AM. January 2027 starts on a Friday; it has five Fridays, Saturdays and Sundays. The dates were worked out with a small calendar program, not with the app.

| Case | Tuesday | Saturday | Sunday | Together |
|---|---|---|---|---|
| The normal month | 5, 12, 19, 26 | 2, 9, 16, 23 | 3, 10, 17, 24 | **12 of 12**; Saturday 30 and Sunday 31 are free |
| Monthly number 10, Saturday with 0.50 | 5, 12, 19, 26 | 2, 16 | 3, 10, 17, 24 | **10 of 10** |
| Joins on Friday the 15th | 19, 26 | 16, 23 | 17, 24 | **6 of 6**; from February 12 |
| Saturday the 9th is a holiday | 5, 12, 19, 26 | 2, 16, 23, **30** | 3, 10, 17, 24 | **12 of 12**, by itself |
| Tuesday the 26th is a holiday (Republic Day) | 5, 12, 19 | 2, 9, 16, 23 | 3, 10, 17, 24 | **11 of 12**: January has no 5th Tuesday. Action Center; an Admin can give, for example, Sunday the 31st |
| On the 10th Tuesday becomes Wednesday, every week | 5, then **Wednesday** 13, 20, 27 | 2, 9, 16, 23 | 3, 10, 17, 24 | **12 of 12** |
| Break from the 10th to the 20th | 5, 26 | 2, 9, 23 | 3, 24 | **7 of 7**, when an Admin confirms the return and the seats are still free (question 12). Today the same number; 8 only when the break is known before the Build |

Four more changes in the same month, to show rule 5:
- **In a shortened month:** the student who joined on the 15th (6 of 6) changes on the 20th from Tuesday to Wednesday. Tuesday 19 is done, one class of this time is left: Wednesday 20. Wednesday 27 falls away, it would be the 7th of 6.
- **With 0.50:** on the 10th Tuesday (1st + 3rd) becomes Wednesday (1st + 3rd). Tuesday 5 is done, then Wednesday 20, the 3rd one. Wednesday 13 is not ticked, so it is not used.
- **One too many:** on the 10th Friday becomes Tuesday. Friday 1 and 8 are done, then Tuesday 12 and 19. Tuesday 26 would be the fifth, it falls away.
- **One too few:** on the 12th, before the class, Tuesday becomes Monday. Tuesday 5 is done, then Monday 18 and 25. That is 3, and January has no 5th Monday. Action Center shows one missing class.

**The four numbers at the end of the month:**

| Case | Present | Absent | Compensation | Overall |
|---|---|---|---|---|
| Bathri's example (answer 10): 4 attended, 8 missed, 10 compensation classes | 4 / 12 = 33 % | 8 / 12 = 67 % | 10 | 14 / 12 = 117 % |
| Text B: 4 tournaments attended, 8 regular classes missed, 6 compensation classes | 4 / 12 = 33 % | 8 / 12 = 67 % | 6 | 10 / 12 = 83 % |
| The student who joined on the 15th, one class missed | 5 / 6 = 83 % | 1 / 6 = 17 % | 0 | 5 / 6 = 83 % |

### 5.4 How often the special cases come

Worked out on the calendar for all months of 28 years; no data of the app was used.

| Case | How often |
|---|---|
| A weekday has a 5th date in a month | 29 of 84 (7 weekdays x 12 months) in a year (35 %); each weekday in 4 or 5 months of a year |
| A change in the middle of a month (every pair of weekdays, every day) | right by itself 64 %; one too many, the last falls away 18 %; one too few, the 5th one repairs it 13 %; one too few, Action Center 5 %. Never more than one, for one change in a full month |
| A student has two half times, for example the 1st and 3rd Wednesday and the 2nd and 4th Thursday. How often do both fall into the same real week? | It depends on how far apart the two days are. Wednesday and Thursday (1 day apart): about 1 month in 7. Tuesday and Saturday (4 days apart): about 4 months in 7 |
| A joiner gets more or fewer classes than with today's rule of full weeks | the same 44 %, more 35 %, fewer 21 % |

The third line follows from counting by the weekday (answer 1). The number of classes in the month is always right; only the rhythm is then "two in one week, none in the next". For two halves the app should propose neighbouring days first.

### 5.5 What the design must have

1. **The weekly class with its students is stored,** not loose rows per student: rule 5.1, with from-date and to-date for every weekly time. Then one can also see later how the week looked on a day in the past.
2. **Seats, coach and limits are checked for each of the 4 weeks**, not once for "the week". For the seats and clashes of the week itself this is exact (single dates: rule 10), because the 1st Wednesday is the same date for everybody. So two students with 0.50 (1 + 3 and 2 + 4) can share one seat or one coach hour. Only a coach's "most classes a week" must be checked on the real calendar (5.4, third line).
   Adding up the weights is **no** check: two students with 0.50 in the **same** weeks are 1.0 together and still need two seats. The smallest size of a batch type is looked at per week too: two halves on one seat are only one student on each date. And a seat that is free only in the 2nd and 4th week must be shown like that in Vacant batches and in the waiting lists.
3. **Another name in the code.** "absolute" already means something else there: `origin="absolute"`, `load_absolute_source`, the table `absolute_baselines`, `absolute_schedule_derived_coaches`. The page may be called Absolute Schedule; the code should say, for example, `weekly_plan`.
4. **The switch belongs into the change sets** (section 9.1, point 1), so the week, the dates, the audit row and Undo go together. Undo of a weekly change gives the old time back from today on; it never changes a past class. The freed seat may be taken by then: Undo makes the check of rule 10 again, and when the place is gone it says who has it and offers a proposal.
5. **Say what happened.** After saving, the message names the dates that changed, for example "Tuesday 7 PM stops. Wednesday 7 PM: 13, 20 and 27 January, then every week". This also shows a wrong choice at once.
   Before saving, it lists the one-time changes that would lose their class. Families and coaches see dates, also the free ones at the end of a month: for a student with three weekdays "the 5th week is off" is not clear, a list of dates is.
6. **Security as everywhere in the app:** the week is written only by Admin and Super Admin, through functions of the database that write an audit row in the same step. Coaches read only their own classes, families only their own child's, checked by the server and the database, not by hiding buttons. The new tables hold no contact data and no fees. Security tests come with each step.

### 5.6 Checked from other sides

The questions come from the skill `egm-brainstorm`, which Bathri named.

| Question | Answer |
|---|---|
| Is it needed, or does something smaller do? | Needed for "every week from now on", halves and 49 / 50. The smaller way repairs only the forgetting (section 2) |
| What does it cost to run? | No month build by the solver any more. After a change two months are written instead of one, in the background. Without a night run nobody wakes the servers [not measured] |
| Is it easy to use? | One choice in words for each change, one page, one number. The risk is the wrong choice. Against it: section 5.5, point 5, and Undo |
| How does old data move? | History stays as it is. The first week is a proposal an Admin checks (question 7). Paused schedules of breaks, booked waiting-list offers and the changes with the mark `permanent` are read into the week once |
| Is there a way back? | Yes, but not without loss. The months the maker wrote count as published, so the old Build would repeat their full weekly times. Half times would be lost: two dates count there as "every week", one date as nothing (3.2). So the old Build should be able to read the stored week, or this must be said before the switch |
| Does one see when something goes wrong? | Today shows "written until 28 February, last run 2:10", or a red card. Every change of the week has an audit row |
| What will be hard to keep up later? | Two ways side by side. So the old one goes after two good months (section 6). And two words with two meanings: "absolute" (5.5) and "batch" (question 16) |
| Which conflict does the idea accept? | "The same time every week" against "12 classes in every month". It is solved in this order: the 5th weekday, another seat, a person |

### 5.7 What can go wrong, and what catches it

| What can go wrong | What catches it |
|---|---|
| A new weekly time deletes the one-time changes | Rule 12: they stay when they fit, else a card in Action Center. The list before saving (5.5, point 5) |
| A wrong weekly time is saved and fills two months at once | The check at saving (rule 10), the message with the dates (5.5, point 5), Undo, the audit row |
| A run fails, and nobody notices | Each month remembers from which state of the week it was written. When the week is newer, the first page of a day tries again, and Today shows a red card with "Try again" (the job of `ResyncNotice.tsx` today) |
| A run works, but writes a wrong, short or empty month | The four checks before writing (5.8, point 4). Without them two months could be empty at once: `publishMonth` accepts an empty list, and the database then cancels what is not named |
| A past class or a class with attendance is changed | Rule 9, guarded by the database too, not only by the program |
| A class is written twice | One fixed key for each class and date, unique in the database, **and** only one writer for each date (5.8, point 1); an added class has a key of its own, so the key alone does not help |
| A class that was cancelled for one date comes back with the next run (a known mistake in other programs, section 10) | One-time changes are kept apart from the week and put on top each time, as today (3.7, point 5). A cancelled date stays there as "cancelled", it is never simply deleted |
| Two Admins change the same week at the same time | The second one gets "the week has changed, look again" and nothing is saved. This is new: today a second change is refused only when it breaks a rule. It is compared for each student and weekly class, so two Admins with different students do not stop each other |
| At the start many students show as "not covered" | The proposal shows the number before anything is switched on; nothing starts until an Admin accepts it (question 7) |
| The maker has a fault nobody saw in the tests | It is behind a switch, and one month is made both ways and compared before it is used (section 8, step 2) |

### 5.8 Nine points the review added (step K7) [idea, the places in the code were read]

These are for the person who builds it. Points 1 to 3 must be settled before the first table is made.

1. **One writer for each date.** "Every week from now on" saves only the week, and only the maker writes its dates. "Only this date" saves only a one-time change. If a weekly change were also saved as dated changes, as `permanent` does today, the same class could stand there twice, because an added class makes an own one (`engine/effective_schedule_service.py:524`),
   or a student whose day is OFF could come back. The preview is a trial run of the maker for both months; it also gives the list of dates for the message. Undo of a weekly change gives the week back, and the maker writes again.
   One case needs a test of its own: today, moving the only student out of a class saves "delete this class" by its key. With a fixed key this could also delete the class for the next student who joins it.
2. **"Visible" and "frozen" are two things.** Visible belongs to the month. Frozen belongs to the date: past, started, or with attendance. The from-date and to-date of a weekly time already give the right past; the guard in the database is the second safety. `publish_class_sessions` writes whole months today and must learn it. An Admin's correction of a past class (Q135) needs its own way through.
3. **Choices are stored, not guessed again.** The coach of a Sunday and the new date of a lost class get a small record with the reason ("holiday on the 9th"). The class on the new date has a key of its own and the note "in place of the 9th"; the two count once. When the holiday is taken back, the new date goes away again if it is still ahead; if it was already held, the old one does not come back. Then a month = the week + these choices + the one-time changes + the calendar, and it can be thrown away and made again with the same result.
4. **Four checks before a month is written.** Nobody can go over them, there is no "write it anyway".
   - (a) No hard rule is broken. (b) Nobody is above the monthly number (compensation classes and classes an Admin added are not counted here). If one of these fails, only the class concerned is left out; it becomes a card in Action Center and the rest of the month is written.
   - (c) No frozen date changes. (d) Every ticked date is accounted for: it is written, or there is a reason why not (holiday, leave, break, a card). If one of these fails, the program has a fault: the old month stays and Today shows a red card. (d) is what catches a short or empty month.
   - This is no return of "check and publish" (answer 9): normally nobody sees it.
5. **Every change that should last writes the week,** before the maker makes a month that is really used: waiting-list offers, swaps, "Better places", suggested fills, a new coach, a new level, Convert, the return from a break (the table in 3.3). Otherwise they would be forgotten again.
6. **Halves need the most care** and there is nothing to copy (section 10). How many students need one was not counted. The ticks are stored from the first day, and the page can show them. **Count first:** if nobody needs a half, halves can be opened later as a step of their own. If somebody does (every monthly number that is not a multiple of 4), halves must be ready before the switch, or these students would get a short month.
7. **Where the week lives:** in tables of the web database, with a read-only view for the engine, as other settings already do. `recurring_slots` of a student, which some parts of the engine read today (`engine/rule_engine.py:494`), is then filled from the week, so there are not two weeks.
8. **Holidays and rules entered later** have no from-date in the week. So the guard for past dates stays necessary.
9. **What is really new work:** the tables of the week and the page; the search "fixed weekly times only" for the whole academy (in 3.9 it was only a test program; with today's search only 75 and 96 students have a fixed week); the maker; the choices "every week" and "only this date" in every window. **The maker calls the functions that are there** (`run_existing_schedule`, `engine/scheduler.py:777`, puts a week on
   dates with holidays, leave and tournaments already) and gives them the stored week instead of the guessed one. It must not get date rules of its own, or there would be two rule books.
   **But this function also merges small classes, splits too large ones and trims to the quota** (`engine/scheduler.py:575` to `:588`). For the maker these three are off from the first run, not only when the old parts go (section 6): rule 1 and question 11 forbid moving by itself, and trimming would take a regular class in a month with five Sundays. The ticks are applied before the function is called. [code]

---

## 6. What could be removed later

**Nothing is safe to remove now.** Only after two good months on the new way, and only when everything that uses a part has a new place. Who uses what was looked up on 2026-12-29:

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
| Days, times and trainer of a batch as typed text (`weekly_slots`, `fixed_trainer`) | they come from the weekly schedule (question 16) | People → Batches (`web/src/pages/BatchesPage.tsx:198`), the Excel upload (`ingestion/excel_parser.py:340`), deleting a coach (`storage/database.py:802`), Force delete (`storage/forget.py:77`). The engine does not read them |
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

### 7.2 What follows from the answers

It is written as rules in section 5.2 now, with an example month in 5.3.

### 7.3 One list, each with my default: ACCEPTED by Bathri

**Bathri, 2026-12-29 (cycle 12): "18 is ok".** Read as: all 18 defaults are accepted (Bathri was told so in the chat and can still correct it). Do not ask them again. Confirmed the same day: "all 18 accepted".

**The Absolute button, in Bathri's words (2026-12-29):** "if we add a one class randomly there should show a button absolute schedule, if we enable that it should carry that has a absolute schedule. so it follows every week and every month as it is, if we didnt enable that it just like a compensation."
- **What it means:** the switch is shown as "Absolute schedule" wherever a class is added. ON: the class goes into the fixed week (when the week is full, rule 3 asks which time it replaces). OFF: one single class; attended counts as Compensation, a missed one is not Absent, the monthly number does not change.
- A fixed class that is only **moved** to another date is no added class: it stays Present or Absent (rule 8).
- The name of the switch is Bathri's; the text under it says "Every week from now on" or "Only this date". It starts OFF or ON by nobody's guess: the Admin chooses (question 9).

One "yes" from Bathri accepts them all. Questions 1 to 6 change an earlier rule of theirs or have a price, so they should look at those. Of the others, 18 also changes a rule of today. 8, 11, 12, 13, 14 and 17 only follow from earlier answers: Bathri says something only when one is wrong. **"Yes" to this list is not a "yes, build it"**: two separate answers (section 11). (The numbers are new since cycle 11. In 9.1 and 9.2 they are adapted; older commits use the old ones.)

| # | Question | Default | Why, or the price |
|---|---|---|---|
| **1** | **A second coach for a whole weekly time?** Settings → Batch types already has the number ("Most classes from a second coach"). Today a Squad student may have at most 2 classes a month with a second coach, a Group student 3 (Bathri, 2026-12-20; `engine/coach_load.py:37`, `:40`). One whole weekly time is 4 | The app looks for one coach first. When only a second coach makes the week complete, Action Center shows that as a ready proposal and an Admin confirms it with one click. Small times (0.50 for Squad, up to 0.75 for Group) are inside the old rule and need no click. Never a third coach. Sundays do not count, as today | With made-up data 18 of 130 more students get a complete week this way (3.9). The old rule was made against changing substitutes; a fixed second coach on a fixed day is not that. The other way is to set the number to 4 in Settings: nothing to build, but then also single classes with a second coach are allowed up to 4 |
| **2** | **The 5th Sunday.** Every Sunday is a tournament (Bathri, 2026-12-23), but the 5th weekday of a month is free. January 2027 has five Sundays | On a 5th Sunday only students who lost a class play, and those an Admin adds; whoever gets this Sunday in place of a lost class, of any weekday: Present or Absent. An additional class: Compensation. Nobody goes above the monthly number by itself. If only one student is left, there is no tournament (it needs two): Action Center | Today the 5th tournament counts and a regular class falls away (9.1, point 9) |
| **3** | **A new student: by itself or with a click?** Today the engine places them by itself (Q90), but only for the running month | By itself, at once, when a complete week fits with one coach, or with a second coach inside the limits of question 1, with Undo. Otherwise the student is "not covered" and Action Center shows the best proposal | Fits "no need for check" (answer 9). The place stays for good, so the message must name it |
| **4** | **The 5th date in the month a student starts.** Who joins on 3 January with Tuesday, Saturday, Sunday gets 11, although Saturday 30 would be free | Only the ticked days that are left, no 5th one. The first month then counts 11 of 11. **Different:** a time added for a student who was already here and not covered may use the 5th date, up to the monthly number (Saturday added on 10 January: 16, 23, 30) | Joining: answer 3, "only get 6". Added time: answer 4, the full number inside the month. Today the rule of full weeks would give the joiner 12 here |
| **5** | **A class on the 5th date for one student alone?** After a holiday the whole batch comes on that date. After a change of one student it would be a class for one | First a free seat in another class of that day that fits. If there is none, the class runs for one student when the coach is free. Else Action Center | It can cost a coach hour for one student |
| **6** | **An extra tournament** made by an Admin, not one of the fixed Sundays | Attended counts as Compensation. Missed is not Absent. The monthly number does not change | A change: today a missed one is shown as absent (Q128, Q133) |
| 7 | Where does the first weekly schedule come from? | The app proposes it for the whole academy in one search for as many complete fixed weeks as possible, an Admin can mark times that must stay, checks it once and switches it on. The Excel start fills the same page; a time that is only once in the file becomes a question | |
| 8 | How far ahead are the months there? | This month and the next one, always | |
| 9 | What is preset, "every week" or "only this date"? | Nothing: the Admin chooses each time. Only on the card "no complete week" it is "every week", and for absences and compensation "only this date" | A preset would be clicked away without reading |
| 10 | A weekly time no longer fits (new level, new batch type, new preferred times, coach leaves or has new hours, a changed setting) | It stays, is marked "needs a new time" or "Coach needed", and Action Center shows a proposal. Until it is solved the dates stay in the month with the mark; only what a hard rule forbids is not written, and the student counts as not covered. When the Sunday tournament comes or goes with the new level or batch type, the proposal also says which weekday stops or is added. Preferred times "from next month" start on the 1st. A setting that touches many students says how many before it is saved; then there is one proposal for all, as in question 7 | Nothing moves by itself. A coach who is away for some days: a substitute for those dates, as today |
| 11 | Small classes: today the Build merges them without asking | Only as a proposal | |
| 12 | A student on a break | The weekly times are kept as "paused", the seats are free. On return Action Center offers the old times first and an Admin confirms with one click | As today (Q68) |
| 13 | Who may change the week? | Admin and Super Admin. Coaches and families see only their own classes | |
| 14 | The highest monthly number? | 28; for students without the Sunday tournament 24, as long as the academy's switch for regular classes on Sunday is off (when it is on, 28 too). A clear message above that | One class a day, 4 weeks |
| 15 | Compensation classes: on which days, and what if one is missed? | Any day with a free seat. Lost classes have the first right to the free days at the end of the month. A missed one is a small number of its own, not Absent. A class without attendance yet shows as "waiting" | |
| 16 | People → Batches has its own days, times and trainer, typed by hand, and the engine reads none of them (9.1, point 9) | The batch shows days, times and coach from the weekly schedule; they are not typed there any more. Name, ID and sizes stay. The weekly class stores to which batch it belongs; only the first proposal takes the batch most of its students are in, and an Admin can change it | Two places for the same thing would soon disagree |
| 17 | A one-time change on a weekly class that later stops or moves | It stays when it still fits, else it shows in Action Center | |
| 18 | A new monthly number in the middle of a month, for example 12 becomes 8 on 15 January (Tuesday stops) | Like joining: this month counts what was held and what is left of the new week (6 + 4 = 10). The next month has the full new number. The Admin can also let it start on the 1st | Today the new number counts at once and Action Center shows who is above it (2026-12-21) |

**Already decided, not asked again** (so Bathri sees that nothing was forgotten):
- 0.25 = the 1st; 0.75 = the 1st, 2nd and 3rd; when full, other ones (text B).
- A holiday class that gets another date is the same class, so Present or Absent, not Compensation (Q82 and Q84, `docs/DECISIONS.md:425`). Without a new date it is "Holiday", never Absent (`:384`), waits in Action Center, and the monthly number stays (`:134`).
- A student with the number 4 who plays on Sunday has only the 4 tournaments (Task J).
- Any coach may run a tournament (answer 8). The setting that can keep a coach out (`TOURNAMENT_COACH`, `engine_v2/rules/families.py:539`; the list comes from `clevermate_config.py:237`) stays empty. Whether somebody is on it on the live site was not looked at.
- Any number of compensation classes: 10 in one request, several requests in one month are possible today (9.1, point 8). Most other schools set a limit (section 10). Here an Admin decides each time, so families should hear "as the academy allows", not "as many as you want".

---

## 8. How it could be built later (only after a clear yes)

Bathri, 2026-12-29: this does not go straight into the Clevermate site.

0. **Task J goes live.**
   *Optional bridge, only if Bathri wants it:* Settings → Timetable style "Follow my timetable" or "Mixed" (section 2). It needs a published month.
1. **The week is shown, only to look at.** The tables of the week, the app's proposal for the whole academy, the page with the grid, the filters, the live totals and "49 / 50". Nothing can be changed there yet, because a change made now would be lost when the proposal is made again in step 3; the page says so. The months are still made the old way, so nothing can break. This step already gives the two numbers nobody knows today: **how many real students get a complete fixed week, and how many need a half.** After it Bathri can still stop.
2. **The maker** (section 3.7, point 5) writes the months from the week, behind a switch in Settings. In this step it only compares, as a **trial run that saves nothing** (the saved month has one place only, a second result would replace the first), side by side with the old way: who is complete, which times differ. It writes nothing that coaches or families see. The four checks (5.8, point 4) are part of it.
3. **"Every week" or "only this date"** in Action Center, Add class, Change and Reschedule. Before that the Day Planner's direct way of saving moves into the change sets (9.1, point 1). Saving in the page, ON / OFF and the check at saving (rule 10) come here too. Everything in 5.8, point 5 changes the week first: new students, Convert, a new level, preferred times, the return from a break, waiting-list offers, swaps, "Better places", suggested fills, a new coach. What hangs on Build (3.7, point 6) gets its new place here, because from the switch on no Build makes the real months. **Only when all this is ready, the switch of step 2 is turned on for a real month:** steps 2 and 3 go live together, and the proposal for the week is made again and accepted on that day. Halves are ready before the switch when step 1 shows that somebody needs one; otherwise they are opened after it (5.8, point 6).
4. **The four attendance numbers.**
5. **After two good months**, and only with a yes of its own, the old parts of section 6 go. After this step there is no way back to the old Build. OFF for a whole batch comes after that (answer 6).

Steps 1 and 4 can be released alone. Steps 2 and 3 belong together. Each has a switch; what is lost on the way back is written in 5.6.

---

## 9. What was read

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
- **Conflict found:** the limit for a second coach is counted by the month (2 for Squad, 3 for Group), one weekly class is 4. See 7.3, question 1.
- Make-ups (`engine/compensation.py`, `compensation_request.py`) look for free seats date by date and may go into the next month. They need no weekly schedule and can stay as they are.
- `engine/effective_schedule_service.py` puts the one-time changes on top of the saved month, first by class id, then by date + time + coach. That is why the fixed key (3.7, point 5) matters.

**6. Fees: no.** A fee is an amount per student and month (`20261120000000_fees.sql:12`, `:81`, `:101`). Neither the quota nor the number of classes is used. Nothing changes there.

**7. Which earlier decisions would change?** (`docs/DECISIONS.md`, line numbers of 2026-12-29)

| Decision | With the new way |
|---|---|
| N5 and Q87 (2026-11-24, line 454): only marked changes reach the next month; Q95 (line 514): a suggested fill stays, an override is for this month | replaced by the switch: Absolute ON or OFF |
| A joiner gets only full weeks (2026-12-21, line 822) | replaced by answer 3: every fixed day that is left |
| Attendance % without tournaments and without make-ups of an absence (Q82, Q84, line 425); requested make-ups bring their own allowance (Q94, lines 502 and 517) | replaced by answer 10 for the four numbers |
| New students are placed by themselves (Q90, lines 462 and 472) | open: 7.3, question 3 |
| At most one second coach, 2 or 3 classes a month (2026-12-20, lines 775 to 784) | open: 7.3, question 1 |
| Follow and Mixed (2026-12-17, lines 736 and 737; 2026-12-29); there it was said that no second copy of a timetable is needed, because classes repeat from the published month | fall away with the old way. The reason of then no longer holds: without publishing there is no month to repeat from, and halves and OFF cannot be read from a month |
| "Month Plans and the plan options must stay" (feature list in `docs/ARCHITECTURE.md`, rule 4 in `CLAUDE.md`) | Month plans go later, with a yes from Bathri to section 6. The feature list must be changed then |
| A Sunday tournament of the academy's own Excel keeps its time and its coach (2026-12-24, line 880) | stays, see rule 13 |
| Stay as they are: one class a day for a student (Q134 lets an Admin add a second one with a reason), every Sunday is a tournament (line 864), any coach with the fewest classes runs it (line 879), a past day only with a reason (Q135, line 897), a break takes out the classes on its days (Q74, Q75), at most 3 engine moves a month (Q69), coach lists count only for new students | no change |

**8. The short rest (step K2b, cycle 11).**
- **Convert, level change, preferred times, return from a break, Reactivate** (`web/server/routes/studentLifecycle.ts:345`, `:645`): all take the student out from a date on and then place them with a plan **for one month**, as a change set made by `planOps`, which has no mark. So none of them reaches
  the next month by itself. In the new way each of them must change the weekly schedule first; the month follows. When no plan is chosen, a card waits in Action Center today ("Conversion pending", "Resume: reassign"); that stays.
- **Break:** the batch seat is free at once and the week is kept as the "paused schedule" (`student_break_recorded`; `docs/features/06` C3), nothing comes back by itself. **An Admin always confirms the return today** (06, "No auto-resume"; Q68), and so does question 12 of section 7.3.
- **Student left:** out of every later class from the leaving date on, nothing is deleted. In the new way: "valid to" = the leaving date.
- **Several compensation requests for one student in one month are allowed** (no unique index in `20261214000000_compensation_requests.sql:86`, no check in `compensation_request_create` or `web/server/routes/compensationRequests.ts:304`). So "any number" of text B works already: 10 in one request, as many requests as needed, only for this month or later.
- **A class of today** may not be moved or taken away once it has started or attendance is in (DB-04, 2026-12-23, compensation classes). The maker of section 3.7 needs the same guard: "from today on" is not enough, it must leave every class that has started or has attendance.
- **"Existing" means "published" today** (2026-12-21: a student who is new in a month that is not published is planned afresh). Without publishing the word needs a new meaning: existing = is in the weekly schedule.
- **A coach who is deleted or stops** (2026-12-21): the class keeps day, time and students and says "Coach needed". The weekly class must do the same; this is question 10 of section 7.3.
- **A student's own number and start date count at once**, from the running month on (2026-12-21). So a changed number is one more event that starts the maker, and a higher number makes the week incomplete (49 / 50). For the month of the change: 7.3, question 18.
- **Every class has a kind**, Regular or Tournament (2026-12-23, `docs/features/15_class_kind.md`), and regular classes on Sunday are only possible when the academy's switch is ON. The weekly class must store its kind.
- **"Most classes a week" of a coach** (`docs/features/07`, H9 upgrade 9) is counted by the real calendar week. With ticks by the weekday a real week can be fuller than one week of the plan looks: see section 5.4 and 5.5, point 2.
- `docs/OPEN_QUESTIONS.md` Q40 is about where the engine runs (hosting). Nothing to do with the week.

**9. Two more facts found while preparing K6 (cycle 11).**
- **A month with five Sundays takes a regular class away, often in the middle of the month.** All five tournaments stay, and one regular class more than usual is taken out of the week that has the most classes, the latest one first (`_fit_recurring_to_quota`, `engine/scheduler.py:320`; `trim_evenly`, `engine/tournaments.py:502`). So quota 12 becomes
  5 + 7 and one fixed weekday has a hole. This is one more reason why the weeks of a month do not look alike.
- **The word "batch" has two meanings, and one of them is followed by nobody.** People → Batches keeps a batch with name, ID, level, type, a fixed trainer, its days and times as free text (`weekly_slots`, e.g. "Mon 08:00 PM") and its students, one batch per student (`models/batch.py:13` to `:26`, `web/src/pages/BatchesPage.tsx:198`). The engine reads neither the
  trainer nor the days when it makes a month (`master_batches`: "accepted for compatibility only", `engine/dynamic_scheduler.py:776`). The classes are made from the students alone. Vacant batches calls something else a batch: weekday + start + coach (point 4).
  Text B wants the batch name and ID on each block, so the two must be brought together: section 7.3, question 16.
- The first day of the week is a setting of the academy (`week_starts_on`, the standard is Monday; `engine/weeks.py`). Text B wants Sunday to Saturday: the new page follows the setting, and Bathri can set it to Sunday.

### 9.2 What the advisor said (step K4, cycle 11), and what I do with it

| # | Advice | Followed? |
|---|---|---|
| a | The causes are right, but sort them by what one sees: **from month to month** = 1 and 2; **inside one month** = 3 and a new **4: Action Center's "Best fit", "Finish soonest" and single dates** (9.1, point 2). Text A complains first about different days across weeks, so about 3 and 4. The 5 % is probably too low (made-up students always had 3 free weekdays, tournaments off) | yes: 3.2. A fifth cause was found later (five Sundays) |
| b1 | The quota stop is more than a safety check. The month starts on a Wednesday, on the 10th Wednesday becomes Tuesday: Wed 1, 8 and Tue 14, 21, 28 = 5 for one weekly time. Say which date falls away | yes. Calendar checked. Rule: every weekly time gives at most 4 × its weight in a month; the last date falls away |
| b2 | The 5th Sunday: "every Sunday is a tournament" against "the 5th weekday stays free". January 2027 has five Sundays | yes: question 2 |
| b3 | The class on a 5th weekday may be for one student alone and costs a coach hour. First join another fitting class, then open one, else Action Center | yes: question 5 |
| b4 | Compensation classes on the last days of the month compete with lost classes for the same dates: lost classes first | yes: question 15 |
| b5 | One-time changes on a weekly class that changes or goes OFF later need a rule: keep them when they still fit, else Action Center, never drop them silently | yes: rule 12, question 17 |
| b6 | The maker must fill the engine's month too, not only `class_sessions`: Day Planner, Action Center and the rule checks read the engine's month | yes: 3.7, point 5 |
| b7 | With two months always there, one missed night does no harm. A timer in the database cannot run the maker by itself (it lives in the web server and the engine), it must call them. A failed run must be visible, because nobody checks months any more | yes: 3.7, point 5 |
| c | Second coach: keep the default, correct the reason. A 0.50 time is 2 classes (allowed for Squad), 0.75 is 3 (allowed for Group); only a full weekly time breaks the limit. Keep Bathri's numbers as the automatic limit, an Admin may allow a full one with a reason. The price: more students are shown as not covered | yes: question 1. After the measurement in 3.9 the app also prepares the proposal, so it is one click |
| d3 | The joiner: "also a 5th one" is against answer 3 (6 classes) and the rule of the 5th weekday. Joining on 15 January 2027 with Tuesday, Saturday, Sunday: 8 with the 5th dates, 6 without | yes. Calendar checked: rule 6, question 4 |
| d17 | One click for every new student overturns Q90 without need. When a complete week fits, place it by itself, with Undo; a card only when it does not fit | yes: question 3 |
| d18, d22 | The extra tournament is a change from today, say so. The number of compensation classes is no question any more | yes: question 6; the other one is out |
| e | The smaller way (the mark `permanent` on everything + months that publish themselves) repairs most of causes 1 and 2, but cannot hold weights, shared 0.50 seats or a true 49 / 50, because the week is still guessed. **Best is the middle way: store the week and only change where the engine gets it from** (`derive_recurring_patterns`, `routine_overrides`). Putting it on the dates, the one-time changes, `publishMonth` and the queue stay. A new input, not a new engine | yes: section 2 |

Also from it: as soon as one month is published, cause 1 is gone without building anything.

### 9.3 The second scope review (cycle 12) and the calendar checked again

The review that cycle 11 left out was done: no blocker, the recommendation holds. Worked in: halves before the switch when somebody needs them; step 1 only to look at; what hangs on Build moves to step 3; no "write it anyway"; check (d) instead of "the difference fits the reason", which question 2 contradicted;
merging, splitting and trimming are off for the maker [read in the code]; the 5th date for an added time stands in question 4. Not followed: taking questions out of the list. They are only marked, so the numbers stay the same. Question 5 keeps its first stage (a free seat in another class), because it saves a coach hour.
The dates of January 2027 and the numbers of 5.4 were worked out again with a new small program: the same within one percent point.

---

## 10. What others do (step K5, research outside, 2026-12-29)

The longer version with all sources: `docs/research/reports/Fixed weekly lessons per month.md`. It rests on school pages and program manuals found by a web search. That is a sample, not a survey: it shows that a way exists and works somewhere, not how common it is. The school pages 1 and 2 were opened a second time to check the words.

| Topic | What others do | What it means here |
|---|---|---|
| **Four classes a month on a fixed weekday** | A swim school in Japan plans exactly 4 lessons for every weekday in each "school month" and puts its closed days on the days left over ([plan](https://megalos.co.jp/katsushika/wp-content/uploads/sites/22/2024/03/1e66eb0872772357489076c096970f2a.pdf)). A music school in Singapore: "Make-up lessons can be conducted on the 5th week. If you do not have any outstanding make-up lessons, it will be considered a break" ([page 1](https://oarfish-haddock-h794.squarespace.com/faqs)). Another one there: the fee is for "4 times", a 5th week is for missed lessons or is paid extra ([page 2](https://www.easonmusicschool.com/?p=2097)) | Supports rules 2 and 4. Bathri's rule for the 5th weekday is the same as the second school's. **The other way is as common in the pages read:** music schools and a town pool teach in the 5th week too, for the same monthly fee. Both ways can end at 48 lessons a year |
| **A holiday in a month without a 5th date** | One way was found: the swim school plans half a year at once and borrows days from the month beside it. Others move the lesson, give money back, or let it go | No better way found. It stays: another date of the same time, else a person |
| **How families hear it** | By a calendar with dates for half a year or a year. The few complaints found are about paying the same for fewer lessons and about many make-ups in a few days, not about the 5th week. Two sources say: what counts is that families know the rule before | New in 5.5, point 5: show dates, not the rule |
| **Classes that do not run every week** | Timetable programs store **which** weeks, not only a share (aSc, Untis, UniTime). None of the school programs read offers "the 1st and 3rd Wednesday", they count calendar weeks; only the calendar standard of the internet knows it. And "every second week" drifts: 3 in a month twice a year | Supports the four ticks and answer 1. But there is nothing to copy, so this part needs the most tests |
| **Seats and clashes** | Two classes clash when they share at least **one** week ([rules of a timetable contest](https://www.itc2019.org/format)). Two classes that share one hour of a teacher in turn are known (Untis, FET). Two students who share one seat of a group in turn were found nowhere | 5.5, point 2 made sharper: count the students for each of the 4 weeks, never add up the weights |
| **One-time change or change for good** | Calendars keep the two apart. A moved date keeps its first date as its name, a new pattern ends the old series and starts a new one, past dates stay ([calendar standard](https://datatracker.ietf.org/doc/html/rfc5545#section-3.8.4.4), [Google](https://support.google.com/calendar/answer/37115?hl=en), [Microsoft](https://learn.microsoft.com/en-us/power-apps/developer/data-platform/update-recurring-appointment)) | Supports the fixed key (3.7, point 5), from-date and to-date (5.5, point 1), rules 5, 8 and 9 |
| **Mistakes others made** | A new pattern deletes the one-time changes ([Webex](https://help.webex.com/article/WBX57229)). Cancelled classes come back ([Mariana Tek](https://support.marianatek.com/en/articles/7156416-when-i-update-all-future-classes-in-a-recurring-series-how-will-it-impact-future-classes-i-already-canceled-or-deleted)). Past dates are deleted ([Atlassian](https://jira.atlassian.com/browse/CONFSERVER-49539)). A second run makes doubles ([Music Monitor](https://music-monitor.instantdocsbase.com/help/rotating-and-fortnightly-lesson-times)) | Each one is in the table 5.7 |
| **How far ahead dates are written** | A set number of months, by a job that runs again and again (Microsoft), or all at once, up to 200 lessons (TutorCruncher). Nobody names a best number | "This month and the next one" (question 8) is a normal choice |
| **Compensation classes** | All 16 school rules read set a limit: a number (6 schools), a time, a notice or a reason (7), no right at all (2). The one with "any number" lets them end after 30 days | "Any number" (text B) is unusual as a promise and normal as an Admin's decision. See the note at the end of 7.3 |
| **Missed and made up later** | The absence stays, the make-up is a second record that points to it: in England's official rules ([2026](https://assets.publishing.service.gov.uk/media/6a4f9ec6a6586e258d371bd0/Working_together_to_improve_school_attendance_2026.pdf)) and in most school programs read | Supports text B and rule 14 |
| **More than 100 %** | Three sources let made-up time count only up to 100 % or up to the number of absences (one state law, two beauty schools). For lesson schools nothing was found either way | Answer 10 stays: Bathri wants to see it. So the numbers stand beside the percent (rule 14) |
| **Joining in the middle of a month** | The first month gets smaller; the two schools that say how count the lessons that are left | Supports answer 3 and rule 6 |
| **A class the school itself cancels** | It has its own mark, never "absent", and is replaced or credited | Supports rule 14; it now names the leave of a coach too |

**Nothing found speaks against the idea, and no default of section 7.3 had to change.** Not found: a school that writes down how a fixed 12 for three classes a week is counted, and any number on how often these rules cause trouble.

---

## 11. How the final answer to Bathri must look (step K10)

In the chat, in simple words, short:
1. The verdict in one or two sentences.
2. Why the days look random today (the five causes of section 3.2).
3. What fits, and what must be corrected, with one small example each.
4. The price in numbers (section 3.9): who gets a complete fixed week and who does not at the start.
5. What could be removed later, and what stays.
6. The rules as Bathri decided them (section 7.1) with the example month (5.3), then the open list of section 7.3 for a single "yes": the six they should look at first, then the small ones.
7. Which of the named skills were used, and which do not exist or were left out, in one or two lines.
8. "Nothing was built." Then two separate answers, easy to type: **A** = the list 7.3 ("A ok", or the numbers to change); **B** = "keep on hold" or "build it" (then Task J is finished and released first, with a yes of its own). A bare "yes" counts for A only.

---

## 12. Bathri's own questions, answered one by one

### "What I Need From You Right Now" (text A)

**1. Architecture Fit: does it fit cleanly with the scheduler, batches, coaches and Action Center?**
Yes, with one new part (the maker, 3.7 point 5) and one new store (the week).
- **Scheduler:** the solver already looks for weekly times; it makes the proposal for the week. It no longer makes every month.
- **Batches:** the weekly class becomes the truth. Today's batch record has days and a trainer that nobody follows (question 16).
- **Coaches:** all checks (hours, clashes, limits, leave) exist for one date and can be asked for each of the 4 weeks (9.1, point 5). Only the rule for the second coach needs a decision (question 1).
- **Action Center:** stays the place for everything that does not fit. New are the card "no complete week" and the choice "every week" or "only this date".

**2. Edge Cases & Conflicts** (what comes from a question of 7.3 is my default, not decided yet)

| Edge case | Answer |
|---|---|
| Weeks for 0.50 / 0.75 / 0.25 across months | By the weekday: 1st + 3rd, 1st to 3rd, 1st; when full, other ones. Starts afresh each month, so nothing shifts from month to month. Two halves can fall into one real week (5.4) |
| Joining in the middle of a month | Rule 6 |
| Holidays | Rule 4. The 5th weekday helps in 1 of 3 cases |
| Seats when a time is 0.50 | A seat is taken only in its ticked weeks; two halves can share it (5.5, point 2) |
| Coach conflicts | Checked for each ticked week when somebody saves (rule 10). A coach who leaves: question 10 |
| Moving the existing schedules | Question 7. Old months stay as history |
| Found on the way | the month of a change can have one class too many or too few (rule 5); the 5th Sunday (question 2); a second coach (question 1); one-time changes on a class that moves (rule 12); a class for one student (question 5) |

**3. Refinements: cleaner ways, without overcomplicating it**
- Store the week and change only where the engine gets it from (section 2).
- Four ticks instead of a weight. The weight is then only shown.
- Two choices in words instead of a second ON / OFF.
- One rule for joining, breaks, leaving and a new monthly number: the ticked days that are left.
- No "Week 1 to 4" on the screen; say "1st and 3rd Wednesday".

### "What to Verify & Report Back" (text B)

**1. Logic Verification: do the 7-day week, "multiple of 4 + weight" and the attendance split hold up?**
- **7-day week × 4:** yes, counted by the weekday. Every month has each weekday at least 4 times.
- **Multiple of 4 + rest:** yes, for every number from 1 to 28, and up to 24 for a student without the Sunday tournament while regular Sunday classes are off (question 14; 5.3 shows 12 and 10). Above that it cannot work with one class a day.
- **Attendance split:** yes, as Bathri corrected it in answer 10. Two things of today change: tournaments count in Present and Absent, and compensation classes no longer raise the monthly number.
- **"Month-End Buffer":** half true. The free days are there in every month but a February of 28 days, but only sometimes on the weekday one needs (5.4).

**2. Comparison with the current scheduler, and what becomes redundant**
- The comparison is in 3.6, the measured difference in 3.9.
- What can go later is in section 6, with everybody who still uses it: the Build and its drafts, publishing by hand, the three places that guess the week, the cutting to the quota, the odd dates of the solver, the older engine's placer, "Months ahead", the silent merging, and the timetable styles.
- **Nothing is safe to remove now,** only after two good months on the new way.

**3. Edge cases to decide together**
Section 7.3: six that Bathri should look at, twelve small ones, each with a default.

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

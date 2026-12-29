# Absolute Weekly Schedule: checking the idea

> **THINKING ONLY. Status 2026-12-29: not finished.** Nothing is built. No code, setting, database or live record was changed, and no test was run.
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
   the classes that coaches see are made only when a month is published (step K1). (Fees: [not checked].)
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
2. **After publishing, most changes are forgotten.** The week is read from the month "as locked, without later changes"; only changes with the mark `permanent` are added (`routine_overrides`, `:102`). A student who
   joined after publishing is not in that month, so the next month places them as new again. [code] **One thing can weaken this: [not checked] whether a re-publish (`web/server/core/resync.ts`) writes the later
   changes into the locked month. Check this first (step K1).**
3. **Inside one month, "most classes" wins over "same weekly time".** The solver first finds a real weekly routine (weekday, start, coach: `engine_v2/solver/model.py`, `cpsat.py`). Then `engine_v2/solver/place.py` puts missing
   classes on other free dates (`_fill` `:678`, `_sweep` `:723`, `_rescue` `:800`), and a second answer made date by date (`_dated_answer`, `:557`) is taken when it places more classes. `_score` (`:472`) counts classes and
   fairness, not regular times. [code; how often it happens is not measured]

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

---

## 4. The two texts, point by point

| Point | Verdict | Why |
|---|---|---|
| A1 One fixed week, repeated | fits | The engine already works it out; it must be stored |
| A2 Stop at the quota | fits | Built in Task J, not live. Counted by weekday it is only a safety check |
| A3 Page "Absolute Schedule" | fits, new | No table for a weekly plan in `web/supabase/migrations`. `web/src/features/schedule/WeekView.tsx` and `PersonSchedule.tsx` exist; [not checked] what can be used again |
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
4. **Check seats, coach time and coach limits for each of the 4 weeks**, not once for "the week". Then two students with 0.50 (weeks 1 + 3 and 2 + 4) can share one seat or one coach hour.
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

| Part | Why it could go | Check first |
|---|---|---|
| Build, drafts, month plans, Publish & lock, "Out of date", the re-publish in the background (`web/server/core/resync.ts`; in `web/src/features/schedule/`: `BuildScheduleDialog.tsx`, `MonthPlans.tsx`, `rebuild.ts`, `ResyncNotice.tsx`) | every month follows the week by itself (answer 9) | everything that reads "published" or "locked" (step K1) |
| Guessing the week: `derive_recurring_patterns`, `MIN_RECURRING_OCCURRENCES`, `routine_overrides` | the week is stored | used in `engine/dynamic_scheduler.py`, `engine/scheduler.py`, `engine/validator.py`, `engine_v2/events.py`, `scheduler/bench/schedule_quality.py`, `scheduler/tests/test_absolute_v3_rules.py`, `test_excel_sunday.py` |
| A second guesser: `compute_recurring_patterns` (`engine/baseline_service.py:606`) | the same | its callers [not checked] |
| Cutting to the quota: `_fit_recurring_to_quota` | the week gives the exact number | holidays, breaks, joiners |
| Odd dates in `engine_v2/solver/place.py`: `_fill`, `_sweep`, `_rescue`, `_dated_answer` | fixed times only | the same solver places new students in a running month (`neighbourhood_solve`) and maybe make-ups |
| The older engine's placer `engine/dynamic_scheduler.py` | one engine | also used for the second answer of the new engine |
| `engine_v2/horizon.py` (classes owed to the next month) | 4 weeks always give the quota | not read yet |
| Quota by "usual weekdays"; timetable styles build / follow / mixed | one way only | settings, setup wizard, tests |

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

Also decided earlier, not to ask again: two classes on one day for a student must never happen (Bathri, 2026-12-20, `docs/DECISIONS.md`).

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
| 15 | There is a rule that can keep a coach out of tournaments (`TOURNAMENT_COACH`, `engine_v2/rules/families.py:539`). Bathri said "no restrictions" | Keep the setting, but off for every coach. [not checked] how it is set today |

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

**Left to read (step K2).** Write the answer to each question here, under this list:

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

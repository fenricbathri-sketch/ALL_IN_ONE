# 17 · Absolute Weekly Schedule: the design to build

Status 2027-01-02: **allowed by Bathri ("all 18 accepted , and Build B also"). Live: the tab, only to look at (L2), and the trial run (L3). On the branch: changing the saved week (L4a, section 17) and its buttons in the tab (L4b, section 18).** The building steps, Action Center and live updates are in `ABSOLUTE_WEEKLY_SCHEDULE.md` (main folder).
The rules, the reasons and Bathri's two design texts word for word are in `docs/PLAN_absolute_weekly_schedule_2026-12-29.md` ("the plan file"): rules 5.2, example month 5.3, points for the builder 5.8, ten answers 7.1, 18 accepted defaults 7.3, order 8.
Marks: **[Bathri]** asked for by them, **[mine]** my proposal, they see it in the sample page of step L1 before it is built.

## 1. What Bathri asked for on 2026-12-29 (word for word)

> i need a Absolute weekvschedule as a drawer and also when we click the any part it will show below we can change. […] the bsolute weekvschedule should look like Heatmap visualization with i already told you the structure rows must be the time(slots) - columns is a days of 7. this should be customizable too. even some academies set their per slot may 1.30hrs or 2 hours that time too, it should work properly.  everything is customizable and i told you we can see the heatmap as a only either I or S or G and also it shows the full week numbers, day numbers, covered all students with schedule based on the monthly quota for a one absolute perfect contribution.

## 2. Where it is: a tab of the Action Center page

**[Bathri, 2026-12-30]** "set this absolute schedule in already existing page, i suggest to put in Action center page." This replaces the drawer of 2026-12-29:
- **A section of its own on the Action Center page**, tab "Absolute Schedule", address `/schedule/attention?section=weekly`, beside Absences, On hold and the others (`SECTIONS` in `web/src/features/schedule/ActionCenter.tsx`). No new page, no menu entry, no drawer over a page. The problems and the week they come from are now in one place.
- The student's profile and timetable and Today only **link** to it: `?section=weekly&student=<student id>` marks this student's times. Back returns to where one came from.
- The week belongs to no month: the page's month picker is not shown in this tab. The page still opens on the tab it opens on today.
- **Where this file or the plan still says "drawer", read "the tab Absolute Schedule".** Small boxes (a question, a form) still use `components/ui/Overlay.tsx`. The sketch below stays right without its [x].

**[Bathri, 2026-12-30]** The look of the sample page is approved, and it must become "even more good and attractive": step L2g, part 1.

### As first asked on 2026-12-29 (the place is replaced by the points above, the content stays)

- **[Bathri]** A drawer over the page (use `components/ui/Overlay.tsx`: nothing behind it may be seen or scrolled). Opens from: Action Center, Schedule (menu entry "Absolute Schedule"), a student's profile and timetable (then this student's times are marked), Today when somebody is not covered. **[mine]** Wide on a computer, full screen on a phone. It has its own address, so Back closes it and a link opens it.

```
+--------------------------------------------------------------------------------------+
| Absolute Schedule                                                    [settings]  [x] |
| Covered 49 / 50  (1 not covered >)    Week: 74 classes    Month: 296 classes         |
| Batch type: [All] [Individual] [Squad] [Group] [own types]   Coach v  Level v  Find  |
| Colour shows: (o) classes  ( ) students  ( ) free seats                              |
+-----------+------+------+------+------+------+------+------+---------+
| Time      | Sun  | Mon  | Tue  | Wed  | Thu  | Fri  | Sat  | Row     |
+-----------+------+------+------+------+------+------+------+---------+
| 5:00 PM   |  -   |  2   | [4]  |  3   |  1   |  2   |  5   |   17    |
| 6:30 PM   |  -   |  3   |  6   |  4   |  4   |  3   |  6   |   26    |
| 8:00 PM   |  -   |  1   |  5   |  5   |  3   |  2   |  4   |   20    |
+-----------+------+------+------+------+------+------+------+---------+
| Day: week |  11  |  6   |  15  |  12  |  8   |  7   |  15  |   74    |
| Day: month|  44  |  24  |  60  |  48  |  32  |  28  |  60  |  296    |
+-----------+------+------+------+------+------+------+------+---------+
| Tuesday 5:00 PM · 4 classes · 14 students · 3 free seats        [Add class]          |
|  Squad · batch name, ID · coach · Level 3 · 3 of 4                                   |
|    Example Student   every week       12 of 12   [ON]  [Change] [Move] [Delete]      |
|    Second Student    1st and 3rd      10 of 10   [ON]  [Change] [Move] [Delete]      |
+--------------------------------------------------------------------------------------+
```
(Made-up numbers. In the sketch a class is 1 hour 30 minutes; Sunday has its tournaments at other times, left out of the sketch, counted below.)

## 3. The heatmap

1. **[Bathri]** Rows = time slots, columns = the seven days. The first day follows the academy's setting `week_starts_on`.
2. **[Bathri]** Colour by batch type, and a heatmap. **[mine]** Both together: one type chosen = the colour of this type, darker = more. Several types or All = the cell has one strip for each type in its own colour, darker = more. The number always stands in the cell, so nobody needs the colour to read it (contrast, colour-blind people, print). Colours only from `web/src/styles/tokens.css`, light and dark, all looks; scale and legend as in `web/src/components/charts`.
3. **[Bathri]** Filter: All, one type, or any mix (I, S, G, own types). All numbers follow the filter at once.
4. **[mine]** The colour can show classes (standard), students or free seats.
5. Closed times are hatched, open and empty ones are light. A class outside the opening hours still gets a row with a mark; nothing is hidden.

### Time slots of any length **[Bathri]**
- The rows come from the settings, never from a fixed hour: opening windows of each weekday, `slot_step_minutes` (academy or window), `class_minutes` (academy, batch type or window; 30 to 180 minutes). [code: `web/shared/academyConfig.ts`]
- A class is drawn over all rows it covers and **counted once**, in the row where it starts. Two lengths in one academy (Individual 60, Group 120 minutes) work together **in the tables, the numbers and the drawing. The engine cannot plan them yet:** it knows one length for the whole academy (`clevermate_config.py:102`; the length of a batch type is stored but not followed, `config.py:119`, and the database refuses one in Settings, `20261231230000_not_built_yet.sql`). So the search uses the academy's one length; lengths for each type are a step of their own. Different hours on different days: one common list of rows, closed cells hatched.
- Clashes are checked by minutes (from, to), not by the row.
- Row size on the screen can be chosen: as the academy's step (standard), 30 min, 1 h, 1 h 30, 2 h. It changes only the view. A class that starts between two rows is counted in the row that contains its start.
- Start times can be at most 120 minutes apart today, a class can be 180 minutes long. For an academy with 3-hour classes back to back the limit of the step must go to 180 too (small migration, step L2).
- **Corrected in L2c (2026-12-30):** five places in the engine took 60 minutes when only a start time is given: `coach_availability_service.py:37`, `:137`; `time_utils.py:66`; `outputs/attention_issues.py:546`; `outputs/coach_ics.py:24` (corrected completely in L2c2, 2026-12-30: a start alone lasts one class length, a tournament its own length), and two more found by the review: the check "coach already teaches" in `outputs/attention_issues.py` and the free times of a coach in `coach_availability_service.py`. Test: `scheduler/tests/test_class_length_from_start.py`.

## 4. The numbers **[Bathri]**

| Number | How it is counted |
|---|---|
| Cell | weekly classes that start there, with the filter |
| Day, week / month | classes of the day / the sum of the weeks in which each class runs (a class every week = 4, one on the 1st and 3rd = 2) |
| Row | all classes of this time slot in one week |
| Full week / month | all together. Not simply week × 4: with half times that would be wrong |
| Covered 49 / 50 | students whose times add up **exactly** to their monthly number (own number, then batch type, then academy). On a break: not counted. With a filter: students of these types |
| Student | "12 of 12", or "8 of 12, 4 missing" |

"One absolute perfect contribution" is read as: every student's week gives exactly the monthly quota, so the academy shows 50 / 50. A click on the number lists who is missing, with the card in Action Center.

## 5. Click anything, change it below **[Bathri]**

The details open **below the heatmap, in the same drawer**; the heatmap stays visible (on a phone the page scrolls to them).

| Click on | Shows below |
|---|---|
| a cell | every class of this day and time: batch name and ID, coach, level, seats, the students with their weeks |
| a day | all classes of the day in order of time |
| a time slot | this time on all seven days |
| "not covered" | these students, what is missing, the best proposal |
| a student | the whole week of this student, marked in the heatmap |

**What can be changed there:** ON / OFF of one student's time (OFF frees the seat at once, plan rule 7) · Delete · other day or time · other coach · move into another class · weeks (every week, or the 1st, 2nd, 3rd, 4th; when halves are open) · add a student · add a class with the switch **"Absolute schedule"** (ON = every week and month, OFF = one single class like a compensation class).
**Every change:** first the check and the list of real dates ("Tuesday stops. Wednesday 13, 20 and 27 January, then every week"), then Save, then Undo. What does not fit is not saved, and the reason is shown (plan rule 10). A full week asks which time is replaced (plan rule 3).
Admin and Super Admin only. A coach sees only their own classes and cannot change them.

## 6. What an academy can customise **[Bathri: "everything is customizable"]**

| For the whole academy (Settings, exists today) | For this person's view **[mine]** (kept in the browser) |
|---|---|
| batch types with name, size, quota, tournaments, class length; opening windows for each day; class length; start times every … minutes; first day of the week; levels; monthly quota | which types, coach and level; what the colour shows; row size; hide empty rows; 12 or 24 hours; which numbers are shown |

New in Settings: the colour of a batch type, chosen from the token colours (standard: by order). Nothing in the code may name I, S or G: the list always comes from the settings.

## 7. Checklist: nothing may be forgotten

From texts A and B, the answers and the words above. Tick a point only when it is tested in a real browser.
- [ ] One fixed week per student, repeats every week and month; coaches the same
- [ ] Never above the monthly quota; the 5th weekday only for a lost class (rules 2 to 5)
- [ ] Weeks 1, 0.75, 0.50, 0.25; seats counted for each week (5.5, point 2)
- [ ] List of all students: name, ID, batch type, day, time, coach, weight, ON / OFF, Delete
- [ ] Tab "Absolute Schedule" in the Action Center; links from the student pages and Today
- [ ] Heatmap: time slots × seven days, batch type colours, any filter mix, own types
- [ ] Slots of 30, 60, 90, 120 and 180 minutes, mixed lengths, different hours per day
- [ ] Week, day, row and month numbers, live with the filter
- [ ] Covered 49 / 50, the missing one in Action Center
- [ ] Click a part, change it below, preview with dates, Undo, audit row
- [ ] Switch "Absolute schedule" in every place of the table in section 14
- [ ] Order of suggestions: student's own times, seat in a batch that is there, new class, "ask the family" (section 14)
- [ ] Every current student is on the page, also a new one at once; a chosen student's own times are marked
- [ ] Months follow the week by themselves, no Build, no Publish; the past never changes
- [ ] Joiners, breaks, holidays, a coach who leaves, new number, 5th Sunday (7.3)
- [ ] Four attendance numbers: Present, Absent, Compensation, Overall
- [ ] A coach and a family cannot read or change what is not theirs (security test)
- [ ] Phone 390 wide, tablet 768, light and dark, keyboard, screen reader names for each cell
- [ ] Empty academy, loading, error; an academy with 200 students stays quick

## 8. The tables (step L1; corrected in L2a, 2026-12-30, after the advisor and three reviewers)

Code name `weekly_plan`, because "absolute" already means the saved month of the engine. All tables are in `public`, row security on, **no policy and no grant for signed-in users**: only the server and database functions reach them. Weekday numbers are those of `availability`: 0 = Monday … 6 = Sunday.

**How to read it:** a *weekly class* is the thing itself and never changes its number. Its *terms* say when and with whom it runs, from which day to which day. A *weekly time* is one student's place in it. So a change never overwrites the past; it ends one row and starts another.

| Table | One row is | Columns that matter |
|---|---|---|
| `weekly_classes` | a class that repeats | `id`, `kind` (`regular`, `tournament`), `batch_type` (the academy's code, for example `S`; **empty for a tournament**, one tournament holds students of several types, `engine/tournaments.py:470`), `batch_id` (text, People → Batches, may be empty; no foreign key, that table belongs to the engine), `source` (`proposal`, `excel`, `person`, `app`), `revision` |
| `weekly_class_terms` | how it runs in a period | `class_id`, `weekday`, `start_time`, `minutes` (30 to 180), `coach_id`, `level_from`, `level_to`, `valid_from`, `valid_to` (last day, empty = no end), `allowed` |
| `weekly_times` | one student's place | `class_id`, `student_id`, `weeks` (1 to 15: 1st = 1, 2nd = 2, 3rd = 4, 4th = 8, added up), `valid_from`, `valid_to`, `started_as` (`joined`, `added`, `replaced`, `returned`, `on_again`), `ended_as` (`off`, `paused`, `moved`, `weeks`, `left`, `deleted`), `previous_id`, `allowed` |
| `weekly_choices` | a decision that was taken once | `class_id`, `class_date` (the date it stands for; empty when a student gets an extra date that replaces none), `what` (`tournament_coach`, `other_date`, `student_date`), `student_id` (only for `student_date`), `coach_id`, `target_class_id`, `new_date`, `new_start`, `made_by` (`app`, `person`), `reason`, `withdrawn_at` |
| `weekly_months` | a month that was written | `month`, **last good write:** `written_at`, `written_revision`, `report`; **last try:** `tried_at`, `try_state` (`ok`, `failed`), `message`; `needs_run_since` |
| `weekly_proposals` | one search for the whole academy | `state` (`running`, `ok`, `failed`), `task_id`, `started_at`, `finished_at`, `input_hash`, `source` (`search`, `excel`), `kept` (times that must stay), `plan`, `questions`, `summary`, `message`, `accepted_at` |
| `weekly_plan_state` | one row only | `mode` (`proposal`, `on`), `on_from`, `revision` |

**What the columns mean where it is not clear**
- `coach_id` empty: "Coach needed" for a **regular** class. For a tournament it means "chosen for each Sunday"; filled, it is the coach the academy's own Excel named (rule 13). A tournament is never "Coach needed".
- `allowed`: what an Admin let pass with a reason (rule code, the value it was allowed for, the reason). The mark leaves out exactly that rule as long as the value is the same. Without it a card would come back for ever.
- `started_as`: only `added` and `replaced` may use a 5th date in their first month, `joined` may not (rule 6).
- `ended_as` counts only after `valid_to`. Until then the time still runs and the list says "until 31 January".
- `made_by`: the maker never replaces a person's choice; when it no longer fits, it makes a card. One active choice for each class, date, `what` and student (unique index, an empty value counts as equal).
- **A month is visible as soon as `written_at` is there.** A failed later try does not hide it: the old month stays (rule 11). `needs_run_since` is set by every change the month depends on (week, holiday, leave, break, student, setting) and is cleared only by a good run that started after it.
- Reports and messages hold only counts, never a student.

**Rules the database keeps itself** (they belong to the functions that change the week; those are built in **L4**, not in L2)
- **Nothing overlaps, checked for the days of the period,** not only for rows without an end: the terms of one class; the places of one student in one class; a student's classes on one weekday; a coach's classes by minutes, with today's rule for parallel classes. Two times clash only when their periods overlap **and** they share a week (`weeks & weeks <> 0`): Wednesday 5 PM in the 1st and 3rd and Wednesday 6:30 PM in the 2nd and 4th week is allowed.
- **Locks, always in this order:** students, then coaches, each sorted by id, then **one lock for the whole week** (L4a; planned was one for each class). A change takes milliseconds, so nobody notices the waiting, and no order of class locks can go wrong. The function of a later step that changes a student or a coach first (L4d3) holds those rows already when it comes to the week.
- **A change on the day a row starts** (or before it starts) empties that row: `valid_to = valid_from - 1`. An empty row is history only. **When today's class of the old time is already frozen** (started or with attendance), the old row ends today and the new one starts tomorrow.
- **A replacement always sets `previous_id`** (not only ON), and ends or empties the later rows of the same time too. Undo: section 17.
- **The monthly number** (`app_private.monthly_count`) refuses a change only when the change **raises** the student above it. When the number goes down later, the week stays and shows "12 of 8", and switching one time off or moving one is still possible. Seats are counted **for each of the 4 weeks**, never by adding weights.
- **Two people:** a change carries the `revision` of each **class** it touches. Older: "The week has changed, look again" (409), nothing is saved. The revision of the whole plan is never compared, so two Admins with different students and classes do not stop each other (plan 5.7).
- Every writing function writes the audit row in the same transaction and moves the counters: `weekly_plan` always (new: one row in `live_counters`, the key `weekly_plan_version` in `live_version()`; the same one system), the engine's `scheduler.data_version` only when the real week changes (not in L4a: no month follows the week yet; L4c1 decides it). **A proposal moves only `weekly_plan`:** the other one makes the engine drop all its caches.
- **Open for L4:** the monthly number of a month in which it changed (12 becomes 8 on 15 January: this month 10; or "from the 1st"). Then a small dated table (`student_id`, number, from) is needed, read by the maker and by the check at saving. It is an additional table and changes none of these.

**When something is deleted**
- *Force delete of a student:* their `weekly_times` and `weekly_choices` go, and every proposal that names them (it is worked out again). *Of a coach, also when only the coaching goes and the account stays:* the class stays, its `coach_id` becomes empty ("Coach needed"); proposals that name the coach go.
- *Clear all data:* all of these tables are emptied, and the one row of `weekly_plan_state` goes back to `proposal`.
- The bodies of these functions are taken from the database after **all** migrations (`pg_get_functiondef`), never copied from an older file.

**Why terms and not a new class for every change.** The key of a date is `wk:<class id>:<date>`. When only the coach or the start changes, the key stays, so leave notices, absences and one-time changes for that date stay attached. When the weekday changes, the dates are others, so the keys are others by themselves.

**ON / OFF.** OFF ends the student's row (`ended_as = off`); the seat is free from that day. The list still shows it, switched off. ON makes a **new** row when the place is free. Delete marks it `deleted`, and it leaves the list. A break ends it as `paused`. So there is no second state to keep right beside the dates.

**Marks are worked out, not stored.** "Needs a new time" and "Coach needed" come from today's data each time the plan is read (level, type, availability, coach's state and hours), minus what stands in `allowed`.

## 9. Section 5.8 of the plan file, points 1 to 3: settled

1. **One writer for each date.** "Every week from now on" writes only the weekly tables. "Only this date" writes only a one-time change, as today. Dates are written by the maker alone. The preview before saving is a trial run of the maker with the change put in, so what the Admin reads is what will be written. Undo writes the weekly tables back (new rows) and the maker runs again.
   A one-time change that empties a class for one date means "nobody comes on this date", not "delete this key": a student who joins the class later gets that date again. This has a test of its own.
   **The new date of a lost class is always a choice** (`weekly_choices`), also when an Admin gives it by hand, never a one-time change on a class that was not written.
2. **Visible and frozen.** Visible: see `weekly_months`; everything that asks "is it published?" keeps its answer, because the month's state stays `locked`. Frozen: one function, `app_private.class_date_frozen(session)`: the date is before today, or the class has started, or attendance was given or waits. The engine may not call it, so the server sends the list of frozen sessions with every run and trial run of the maker. `publish_class_sessions` leaves frozen rows alone when the maker calls it. An Admin's correction of a past class keeps its own way with a reason (Q135).
3. **Choices are stored** in `weekly_choices`. A class on another date has the key `wk:<class id>:<first date>:r`, so it names the date it stands for, and both count once. When the holiday is taken back: the choice is withdrawn if its new date is still ahead; if that class was already held, the first date does not come back.
   **One weekly class has one session on one date.** When a moved session already stands on the 5th date, a `student_date` joins it; otherwise its key is `wk:<class id>:<new date>`. To a moved session come the students whose place is valid on both the first and the new date.
   A month = weekly tables + choices + one-time changes + calendar (holidays, leave, breaks). It can be thrown away and made again with the same result; that is a test.

## 10. How the parts talk to each other

```
 Settings, students, coaches ──► search (engine) ──► weekly_proposals ──► drawer (L2, only to look at)
                                                          │ taken over (L4a)
                                                          ▼
 Admin's change ──► check + trial run ──► weekly_classes / terms / times ──► maker (engine) ──► saved month
                                                          │                      │                 │
                                                     audit, counter        weekly_choices     publishMonth ──► class_sessions
                                                                                 │                             (coaches, families)
                                                                       problems ──► Action Center
```

- **The engine reads** the week through one view, `scheduler.weekly_plan` (only to read; one row for each student's place with its term, in the engine's names). Its login may call no function in `app_private`, so the view uses none. Nothing in L2 reads it, so it is made in **L3**, together with the maker that needs it.
- **Names:** the engine knows a student by `student_code`, a coach by `engine_key`, "Level 3" and its own type code (Squad is `L` there). The server turns the answer into the app's ids before saving. A student without a code and a coach without an account cannot be searched for; the student counts as not covered, reason `no_data`.

### The search (L2d)

- **New file `scheduler/app/engine_v2/weekly_search.py`.** It calls `build_month_model` and `solve_month_model`, which give each student whole weekly times (weekday, start, coach), and never the date-by-date parts of `place.py`. Today's Build is not touched, golden stays identical.
- **Which days:** the next February with 28 days whose 1st is the academy's first day of the week, so it has exactly 4 weeks (2027 for Monday). On **copies** of the data without holidays, leave, coach breaks, breaks of students, start dates and temporary changes, with `today` = its first day. Whether there are tournaments is asked for the real next month. Students on a break, who left, or who start after the end of the next month are not in it.
- **Tournaments first:** `build_sunday_tournaments` for these 28 days, with the academy's Excel. One weekly class for each group, start and part. `weeks` = the Sundays the student really plays. A monthly number below 4 keeps only the first Sundays. The regular number = monthly number minus these.
- **Then the regular classes.** The solver may give one weekly time too many (`max_slots = k + 1`), so the search trims: the time that is cheapest to lose. For a number that is no multiple of 4 the last time of the week gets fewer weeks: 1 = 1st, 2 = 1st + 3rd, 3 = 1st to 3rd. It takes a whole seat in the search, so it can never overfill a class.
- **What these two functions alone do not do** and the search must do itself, in this order: (1) neighbouring levels where the type or Mixed allows them: only a **join** can mix, a new class never (`model.py:465`), so students who are still short are offered the seats of the classes found; (2) a second coach: again only for those who are short, at most one other coach; within the old limit (Squad 2, Group 3 classes a month) it goes into the week, a whole time is only stored as "possible with a second coach"; `_other_coaches` (`model.py:625`) drops all others while the first coach has any option, so this pass must not use it; (3) a last check of its own: seats, coach overlap, one class a day, smallest size when the type is `block`. What fails is taken out and the student is short.
- **Accepted when** the made-up academies of plan 3.9 (rebuilt from `bench/schedule_quality.py`) give at least 89 of 130 with one coach and 107 with a second (three times each), 123 and 124 (two times each), in under a minute.
- **How many need a half** is only counting: regular number not divisible by 4.

### A proposal

```
plan = { version: 1,
  classes: [{ key: "c1", kind, batch_type | null, weekday: 0-6, start: "17:00", minutes, coach_id | null,
              level_from, level_to, batch_id | null, students: [{ student_id, weeks }] }],
  short:   [{ student_id, reason: "no_time" | "no_coach" | "no_seat" | "no_data",
              second_coach: [{ class_key | null, weekday, start, minutes, coach_id, weeks }] }] }
summary = { students, covered, covered_with_second_coach, half_times, classes_week, classes_month, solver_status, seconds }
```
- **Only ids, never a name.** `batch_id` = the batch most of its students are in (a tie: the lowest id). `summary` is worked out with `weeklyPlan.ts`, like the page.
- One JSON value, not rows: nobody changes a part of it. Taking it over (L4a, section 17) turns it into rows. Kept: the newest ten, and the accepted one always. `kept` and `questions` are empty in L2; they are for the first real week (plan 7.3, question 7).
- **Life of a search:** `POST` saves a row `running` (a unique index allows one), starts the task in the engine's queue (the way of `web/server/routes/planning.ts`, task type `weekly_plan_search`, `emits_change=False`) and answers at once. `GET` looks a running task up and saves its answer. Not known any more (the engine was restarted) or older than 10 minutes = `failed`, with a message.
- While a search runs, the drawer asks again every 3 seconds. This is the only exception to "no own timer", as for a Build.
- **By itself:** the drawer sends `POST { auto: true }` when the newest good proposal does not fit today's `input_hash`; never as a side effect of `GET`. The server refuses it when the newest search or the newest good proposal has this hash, in whatever state it ended, so it can never go round in a circle (since cycle 22; an older row does not count, so a change that is taken back is searched again). The button "Search again" sends `auto: false`.
- **`input_hash`** (SHA-256, made in the database since L2f) holds what the search reads: students (code, type, level, monthly number, usual and preferred times and how strict, preferred coach, state, break, start date only as "in / not in"), coaches (state, hours, levels, priority, limits), batches, the settings and engine rules, the number of the search program. Never a version counter, never today's date.

| Database function (server's key only) | What |
|---|---|
| `weekly_plan_read()` | state, the saved week of today with the revision of every class (L4a), newest good proposal, last search |
| `weekly_plan_search_start(p_actor, p_auto, p_hash)` | Admin or Super Admin; one at a time; audit row `weekly_plan.search` |
| `weekly_plan_search_task(p_id, p_task)` | remembers the engine's task |
| `weekly_plan_search_finish(p_id, p_state, p_plan, p_summary, p_message)` | saves the answer, moves `weekly_plan`, keeps the newest ten |

| Route | Who | What |
|---|---|---|
| `GET /api/weekly-plan` | Admin, Super Admin | `{ mode, proposal or null, last_search, out_of_date, students (id, code, name, type, level, monthly number, on a break), coaches (id, name), batches (id, name), config }`. No contact data. No proposal yet = 200 with `null` |
| `POST /api/weekly-plan/search` | Admin, Super Admin | search; 409 when one runs, 502 when the engine does not take it |
| `POST /api/weekly-plan/preview`, `/apply`, `/take-over` (L4a) | Admin, Super Admin | section 17: the check; save; a proposal becomes the week. Undo: `POST /api/change-sets/:id/undo`, as every change. The list of real dates comes with L4c1 |
| coaches, families | | no route to the plan. They see their own classes as today |

### Built in L2f (2026-12-30), and what the page has to do with it

- **The fingerprint** is made in the database (`weekly_plan_input_hash`), from the same views the engine reads, so the data of all students does not travel at every look. Not in it: names, notes, version counters, holidays, leave, temporary changes, today's date. **Known limit:** the search also reads the last published month (Sundays written in the academy's Excel, hours of coaches without a table of their own); a new published month alone does not make a proposal out of date.
- **Who is counted:** a student who starts after the end of the next month is not in the week yet: not searched, not on the page, not in the numbers. When the month comes near, the fingerprint changes by itself.
- **`GET /api/weekly-plan`** answers `out_of_date: true` also when there is no proposal yet.
- **The page** sends `POST { auto: true }` when `out_of_date` is true and `last_search.state` is not `running`. It counts `{ started: false, reason }` (`already_searched`, `search_running`) as normal, never as an error. Since cycle 22 `already_searched` means: the newest search or the newest proposal has this data. An older one does not count, so a change that is taken back is searched again by itself. After `already_searched` it does not ask again until the data changes.
- **503 `scheduler_waking`** = the engine sleeps. Nothing was saved; the page says so and tries again after some seconds. 502 = the engine refused; `last_search.message` says it, and only a person searches again. 409 `search_running` comes only for the button.
- While `last_search.state` is `running`: ask again every 3 seconds, never before the last answer is there. In every other state no timer of its own, only the counters (since cycle 24 also a few repeats after a request that failed).
- `coaches` has everybody with coach hours, also stopped ones (`active: false`), so an older proposal keeps its names. The filter offers only active ones.

### The tab in L2 (only to look at)

- **Address:** `/schedule/attention?section=weekly`, with `&student=<student id>` to mark one student (section 2). Loaded only when the tab is opened, so the Action Center does not get slower. New folder `web/src/features/weeklyPlan/`.
- Follows the counters `weekly_plan`, `schedule`, `config`, `students`, `accounts`.
- A line at the top: "This is a proposal, only to look at. Classes are still made the old way." ON / OFF, Weeks, Move, Delete, Add and Change coach are **not there**, not greyed out.
- The student's profile and timetable and Today get **a link only**, the other tabs of the Action Center nothing: no card, no number on the tab and no red mark, because the proposal is not the real week yet.
- States: searching, no proposal yet, failed (message and "Search again"), out of date, no students, no rights.
- 200 students: `GET` under 1 second on the test database, a filter under 100 ms.

### Built in L2g part 2 (2026-12-30, cycles 21 to 24; looked at in the app; tested by Gemini)

| File | What |
|---|---|
| `web/src/features/weeklyPlan/logic.ts` | every decision without React: `nextStep` (poll, search, rest), `pageState` (what is shown), colour steps, colours of the types, words, arrow keys, `weeklyLink()` |
| `…/useWeeklyPlan.ts` | loading, the automatic search once for the same data, every 3 seconds only while a search runs, waiting for a sleeping engine (12 tries of 5 seconds), repeats after a request that failed |
| `…/WeeklySection.tsx` | the tab: states, numbers, filters, View menu |
| `…/WeekHeat.tsx`, `…/WeekDetails.tsx`, `…/parts.tsx`, `…/weeklyPlan.css` | heatmap and legend; class cards and "not covered"; small marks; styles, every class begins with `wk-` |

- **Colours** are tokens: `--cm-heat-1` to `-4`, `--cm-heat-ink`, `--cm-heat-none` in `tokens.css`, a set for light and one for dark; `scripts/check-contrast.ts` checks them. A type's colour = its place among **all** types, hidden ones too; the ninth and later are neutral.
- **Address:** `section=weekly`, `student`, and the filters `w_types`, `w_coach`, `w_level`, `w_show` (own names, because the Action Center uses `type`, `coach`, `level`, `view` for other things). Changing the section takes them out of the address, all in one step.
- **Connected in:** `ActionCenter.tsx` (section, loaded only when opened, no number), `SchedulePage.tsx` (no month bar there), links in `StudentProfilePage.tsx` (tab Schedule), `PersonSchedule.tsx`, `today/ScheduleCard.tsx`; counter `weekly_plan` in `useLiveVersion.ts`.
- **Different from the sample, on purpose:** the monthly quota shown is the one most students have, "n have another"; no "can come Mon, Tue" and no "best free time" (the route does not send them; L4v); why a student is not covered, and the possible second coach; "Search again" also in the View menu, because a newly published month alone does not make a proposal out of date.
- **A search is followed to its end (cycle 23):** only a `GET` saves the engine's answer, so the page goes on asking also when the load right after its question fails. When another window's search was running (`search_running`), one more automatic search is allowed after it, because that search may have older data.
- **A request that failed is repeated (cycle 24):** a change counter reports a change only once, so a load or an automatic search that got "too many requests" or no answer left the window old until a click. Now it is repeated after 5, 10, 20, 40 and 60 seconds (`repeatIn`), then only the next change, a click, a connection that is back, or somebody who comes back to the window asks again. Not built, not needed for a few windows: the server's own waiting time (`Retry-After`) and random delays; all waits together are longer than the minute of the limit. A real refusal (403) and an answer of the engine are never repeated, also not while a search runs. After a click on "Search again" the same search is repeated; "Try again" after the last repeat starts everything anew. The red line says "The app tries again by itself."
- **All of it in one picture:** `docs/samples/absolute_schedule/live_update.svg` (a change in window A, how window B follows, a lost request, a failed search).
- **Real time, advisor 2026-12-30:** the shared check asks every 10 seconds while a window is used (counted from the last check, also from one on focus or after an own save). It reads one small row directly from Supabase and wakes neither the web server nor the engine. No Supabase Realtime: that would be a second system.

### The look (L2g part 1, 2026-12-30): `docs/absolute_schedule_sample.html`

The page opens by double click and works without the app. Its top bar changes look, quota, tournament, class length, "the real week / a proposal, only to look at" and the state. **Part 2 builds the tab from "a proposal, only to look at".** Pictures before and after: `docs/samples/absolute_schedule/`. Its rules, all chosen by Claude, Bathri can correct them:

1. **Colour of a box.** Exactly one type chosen: the whole box in this type's colour, darker = more. Otherwise always strips at the bottom, also with only one type in the box; the strips grow with the number of classes (16 to 26 px). Before, a box with 1 class was louder than a box with 5. **Four fixed steps (Bathri, 2026-12-30: "make sure those seaburns, Heatmaps looks good when even we change the darkmode too"):** step = number × 4 / the largest number shown (at least 3), rounded up. Light: 18, 38, 58, 78 % of the colour, more = darker. Dark: 22, 42, 64, 100 %, more = **brighter**, and the last step has dark numbers. Closed = hatched on the page's background, open and empty = a box with a border. Only CSS variables, so a change of the look repaints at once.
2. **Letter tile** (I, S, G, C, own types): the same mark in filter, box, card and list. Colour = `--cm-chart-1` … in the order of the academy's types, mixed 25 to 60 % into the surface. The app had no colour for a batch type before. More than 8 types: the colour repeats nothing, the ninth and later are neutral.
3. **Tournament:** neutral strip, letter T, one class for all types (section 11, point 6).
4. **The roll call:** beside "47 / 50" one small square for each student in the type's colour, the missing ones at the end as red outlines. More than 120 students: smaller squares. For the eye only (`aria-hidden`), the number and the link "3 not covered" say the same.
5. **"Monthly quota 8" and "Absolute schedule 2 days a week"** stand beside each other in the numbers at the top, and again with each chosen student (section 15).
6. **Two views inside the one tab:** "Fixed week" and "Absolute vacant batches". No second tab in the Action Center, so everything can be finished in one place (section 14).
7. **Vacant batches:** first batch type, then level; before that no heatmap. The colour is the coach's answer, never the batch type: green = free seat or preferred time, amber = ask the coach, no colour = new coach; always with word and symbol. The number = how many choices. A blue line = a day the student can come. After one time is chosen, the other times of that day are taken out.
8. **Width:** the heatmap measures its own width (container query), because at 768 the menu of the app leaves it only 450 px. On a phone the whole week fits without moving it sideways: short day names, no column "Week", strips in two rows. The student rows below measure their own width too (under 720 px in two lines).
9. Text contrast measured in all seven looks, both views: at least 5.1 : 1; the four steps of the heatmap at least 4.8 : 1 for all eight colours (2026-12-30, worked out from the tokens). After a change of the percentages in points 1, 2 or 7 measure again.
10. **Mistakes made once in the sample, not to be repeated in L4v:** the text to copy has every free time, or, once times are chosen, exactly the chosen ones; a day that is not a day of the student says "ask the family" in the box, in the choice and before saving; the rows come from the start times of all days, never from "View → Rows" of the other view; a quota of 10, 11 or 15 needs one more day (the one with fewer weeks).
11. Closed rows of the morning stay. "View → Hide empty rows" takes them away.

## 11. The rows of the heatmap, exactly

1. Start times of every weekday in use = `opens + n × step` as long as a class of the academy's length still fits before `closes`; windows "only with permission" count as open; plus the tournament starts of Sunday. A Sunday without regular classes shows only its tournament rows. The rows are all of them together, sorted.
2. "Row size" chosen by the person: rows every 30, 60, 90, 120 or 180 minutes, counted from the opening time of each block (morning, evening).
3. **A row reaches** from its start to its start + step (or the chosen row size), but never past the next row. A class belongs to the row that reaches its start. When none does, it gets a row of its own.
   The mark "outside opening hours" depends on something else: it is there only when no opening window of this weekday holds the whole class, from start to end.
4. A class longer than its row shows a thin tail in the next rows. The tail is no number and is not counted.
5. A cell is *closed* (hatched) when no window of that weekday covers the row, *empty* when it is open without a class.
6. Month number of a class = how many of the four weeks at least one of its students comes. A tournament counts the same way.
   When the colour shows students: places, not different people; for the month the sum of their weeks. Free seats: the type's largest size minus the fullest of the four weeks; for the month, free places of each week in which the class runs; a tournament has none.
   **Tournaments and the type filter:** a tournament is one class for all types. It is counted once when at least one student of a chosen type plays, and its students are counted by their own type. Its strip has a neutral colour and the letter T, not the colour of a type.
7. **Covered:** the weeks of a student's places, without those marked "needs a new time" or "Coach needed", add up exactly to the monthly number. Students on a break are left out of both numbers. A student with more than the number is not covered either ("14 of 12"). A tournament without a fixed coach still counts. **Only the type filter changes "covered"**, coach and level change the class numbers only.
8. **Weekdays:** 0 = Monday in the tables, 0 = Sunday in JavaScript. The helpers in `web/shared/week.ts` are used, no new ones.
9. "Covered" and all numbers are worked out in one file, `web/shared/weeklyPlan.ts`, without React and without a request, also for the server (Today, Action Center): `rowsOf`, `cellsOf`, `totalsOf`, `coverageOf`, `monthOf`. The database only checks the upper limit when it writes; the engine does not work it out at all.

## 12. What is left open by this design, on purpose

- Halves are stored and shown from the first day. Whether an Admin can choose them in L4 or later depends on the count of L2 (plan 5.8, point 6).
- OFF for a whole batch: later (answer 6). The tables need no change for it.
- The old Build stays as it is until L6 and reads none of these tables.

## 13. Absolute vacant batches: "which times are free?" (Bathri, 2026-12-30; not built)

**What Bathri asked** (dictated; "backend batches" is read as "vacant batches", "code" as "coach"):
> Please stay as it is, and also add the absolute [vacant] batches individually so that we can easily find these are the places […] if the student asks what are the slots available, so admin just go and copy the [vacant] batches […] if we click with the squad batches, it should show only the squad batches […] if you open with the individual, so individual is the main part. […] it should ask the which level and which batch. […] it automatically have the priority table of the particular level […] there is a 2 different steps, the preference time of the coach and the availability […] If the coach is agree, we can just go with. […] we can add a new coach on that slot […] it should show preference with a very good green color, and maybe the light green color. I mean, like other color.

**[Bathri]**
- Today's tab "Vacant batches" (by month) stays exactly as it is. This is a **second one, for the fixed week**, also in the Action Center page, with the same heatmap (time slots x days).
- The Admin first chooses **batch type** and **level**. Only that type is shown.
- The coaches come from the **priority table of that level** (`coach_level_priority_effective`), in its order.
- Two steps for a coach: **green** = free and inside the preferred hours (`coach_scheduling.preferred_availability`); **a second, clearly different colour** = free, inside the general hours (`general_availability`) but not the preferred ones: "ask the coach first".
- No coach of the list is free: the time can still be planned with a new coach.
- The free times can be **copied** and sent to the student or family.
- Weekdays are what is searched; the Sunday is the tournament and is only mentioned.

**[mine], defaults, Bathri can correct them**
- Squad, Group and own types that share a class: first **free seats in batches that are there** ("2 of 4 free"), then times where a **new batch** could start. Individual: always a new time.
- A box says how many choices there are; a click shows below: batch, coach, colour, free seats, and "Add student" with the switch "Absolute schedule" ON.
- The Admin says how many weekdays are needed (monthly number / 4, minus the Sunday). Times are marked that go together: other days, same coach first, inside the coach's limits for a day, week and month. A time that is free alone but not together with the chosen one is taken out.
- The copied text has days and times only: no coach names, no other students. Only green times are copied, unless the Admin adds others.
- Colour is never the only sign: also a word or mark ("Preferred", "Ask coach", "New coach").
- When somebody else takes a time, it goes from every open window by itself. Before saving it is checked once more.
- Hours, levels, priority and the week are only read; nothing is stored twice.

**When it is true:** a free time may be told to a family only when the fixed week is the real one (L4, L6). While the week is only a proposal, this view says so and has no copy button.

## 14. One place for the whole work, the button everywhere, and the order of suggestions (Bathri, 2026-12-30; not built)

**What Bathri said** (dictated): "the absolute button for every single changes […] instead of going to action center, we just coming to the absolute weekly schedule" · "the student preference is the high importance for us. […] the coach availability on the student preference time, the second priority" · "If the squad batch student is come or the group batch student is come, try to fill the student already in existing batch. It's the first high priority […] if the student gets nothing […] then we can proceed with […] a new slot" · "If the no slot is free […] we will just ask the parent and we can change […] the student preference time" · "make sure the student will definitely come to absolute weekly schedule page, and the [vacant] batches is also show the availability of the student slot".

**The order of suggestions (one rule for the search, the tab and Absolute vacant batches):**
1. Only times the **student** can (own days and times). Never another time without asking.
2. Squad, Group and own types that share a class: a **free seat in a batch that is there**, same type and level. The own coach's batches first, then the fullest.
3. Else a **new class** at one of these times: a coach of the level's priority table, preferred hours before general hours. Individual starts here.
4. Nothing found: the tab says why, and shows the nearest free times outside the student's own ones, marked **"ask the family"**. When the Admin changes the student's times, the suggestions follow by themselves.
- Checked in the code, 2026-12-30: the solver already takes only the student's own times (`student_day_starts`) and prefers a free seat to a new class (`SEAT_FIRST`, `seats_first`), **also when the seat is at the student's 2nd or 3rd choice**. That fits these words; the search (L2d) keeps it.

**Every current student is on the page:** covered, partly covered ("1 of 2 days"), not covered, on a break. A new student is there at once, with the number of weekly days needed (section 15). Choosing a student marks their own times in the heatmap and in Absolute vacant batches. All of it can be finished here, without going to another tab of the Action Center.

**The switch "Absolute schedule", every place** (the plan named only Add class, Action Center, Change, Move student, Reschedule of students):

| Place | Switch |
|---|---|
| Add class (Day Planner, Week, this tab), Change of a class (time, day, coach), Move student, Reschedule of a class or a student | yes, nothing preset |
| Action Center: missing classes, coach needed, suggested coach | yes; on "no complete week" preset ON |
| Vacant batches of the month: Add, Manual; Waiting list: accept an offer | yes. Today a suggested fill repeats by itself and a manual one does not (Q95, Q87): the switch now says it openly |
| Taking a student out of a class | yes: "every week" or "only this date" |
| Absence, compensation, holiday, short leave of a coach | no switch: always only this date |
| Student form: new student, batch type, level, monthly number, own times, break, left | no switch: this is always "from now on"; what follows for the week is shown and goes to "not covered" |

L4 starts with searching the code for every other way to change a class; a change without the switch or one of the two fixed answers is a mistake.

## 15. Second coach, days a week from the monthly number, weights, compensation (Bathri, 2026-12-30; settled, not built)

**Second coach** ("the individual can attend one class maximum to a second [coach], but the squad can attend two classes […] Our ultimate work is to deliver a single [coach] […] only in the situation when the things comes impossible, we have to go with the second"):
- **One coach for each student is the aim.** A second one only when it is impossible otherwise, never a third.
- Most classes a month with the second coach: **Individual 1** (new, before: no limit), **Squad 2, Group 3** (as before). It is the setting that exists, `cover_max_classes`, one number for each batch type; the search reads it and has no number of its own.
- In the fixed week this means a time with weight 0.25, 0.50 or 0.75. **A whole weekly day is 4 classes, more than any of these numbers:** the app never takes a second coach for it by itself; it only shows it as a proposal, and an Admin confirms (plan 7.3, question 1, accepted).
- The tests of L2d use 1 / 2 / 3. The number of Individual in Settings, and in the standard for new academies, changes with the release of L2, not before: today's monthly Build reads it too, so Individuals may then get fewer classes from a Build. Tell Bathri at the release.
- **Who comes first when coach hours are scarce:** Individual, then Squad, then Group (as decided 2026-12-20).

**Days a week come from the academy and the student, never from a fixed text.** The page shows two things beside each other: **"Monthly quota 8"** and **"Absolute schedule 2 days a week"**. Worked out for each student: monthly number, minus the Sundays when the academy has tournaments **and** this student plays (level, batch type), divided by 4. The rest is the weight of one more day:

| Monthly quota | No tournament | With the Sunday tournament |
|---|---|---|
| **8 (Bathri: about 90 % of the academies)** | 2 days | Sunday + 1 day |
| 12 | 3 days | Sunday + 2 days |
| 10 | 2 days + 1 day with 0.50 | Sunday + 1 day + 1 day with 0.50 |
| 11 | 2 days + 1 day with 0.75 | Sunday + 1 day + 1 day with 0.75 |
| 15 | 3 days + 1 day with 0.75 | Sunday + 2 days + 1 day with 0.75 |

- **Weights are needed for certain** (10, 11, 15 …), not only when L2 shows somebody needs them: 0.25 = 1st week, 0.50 = 1st and 3rd, 0.75 = 1st to 3rd, other weeks when these are full. Tests for every number from 1 to 28, tournaments on and off.
- **Normal case for design, samples and tests:** quota 8, class length 1 hour, tournaments off; then 12 with and without tournaments, then the odd numbers.

**Absence and compensation:** the Admin opens the vacant batches, chooses type and level, and puts the student into a free seat of an existing batch **with "Absolute schedule" OFF**: this is a compensation class, one date only. The week does not change. An Individual gets a free time of a coach.

**The monthly scheduler stays** as it is, as a second way beside the week. Nothing of it is removed without a yes of its own.

## 16. The maker (L3a, begun 2026-12-30, repaired in cycles 29 and 30, L3b in cycle 33; tested by Gemini 2027-01-01: 170 of 170; the four checks of L3c: 82 of 82; the trial run of L3d, cycles 37 to 39: tested by Gemini 2027-01-01, run 13, all passed; tests: `scheduler/tests/test_weekly_maker.py` 198, `test_weekly_checks.py` 91, `test_weekly_trial.py` 78, `web/server/lib/weeklyPlanRoutes.test.ts` 35)

`scheduler/app/engine_v2/weekly_maker.py`, `make_month(month, week, records, rules, config, today, frozen, choices, numbers, coaches)`. It only calculates: no clock, no database, nothing saved. The same data gives the same month, and the choices that come out give it again when they are put in. **In one picture:** `docs/samples/absolute_schedule/maker.svg`; the checks after it: `checks.svg`; a proposal as one month, the trial run of L3d: `trial.svg`, both beside it.

**It does not call `run_existing_schedule`, although the plan file (5.8, point 9) says so.** That function guesses the week from last month's dates, knows one time a weekday for each student, joins two classes of one coach at one time, and gives a student who is short classes on any day, also with `place_new=False` (`engine/scheduler.py`, the loop over `topups`). Answer 7 forbids that. To change it would be a change of the live Build. The aim, one rule book, is kept in another way: the maker asks the same small functions (`closures.py`, `student_status.py`, `PlacementState`, `NewPlacementCoachRules`, `join_compatibility`). Golden snapshot: not touched, no Build imports the file.

**In:** rows like the tables of section 8 (`WeeklyClass` with `Term` and `Place`, `Choice`), the raw student records, and the classes that must stay (`frozen`). **Out:** the dated classes, the choices in force and the withdrawn ones, one line for each ticked date (`ticks`), problems, and for each student `given` of `of`.

**The order**
1. *What a time owes.* Normally its ticked dates. `replaced` in this month: what the old time still had to give; with another number of weeks, its own ticked dates since the start of the row. `added` in this month: its full number, also with a 5th date. `joined`, and `returned` from a break of last month: only the ticked dates that are left. Back from a break inside this month: what was left before it, minus the dates in between.
2. *The month's number* `of` = monthly number minus the ticked dates before somebody joined, in a break, or after they left. A holiday or a coach's leave does not make it smaller: 11 of 12. Always `given` ≤ `of` ≤ the monthly number, unless more was held before the number went down.
3. *Hard stop:* over the monthly number the last dates fall away.
4. *A lost class* (holiday, coach on leave, a day without regular classes) goes as a whole to the 5th date: key `wk:<class>:<lost date>:r`, choice `other_date`. In use already, or the coach is not free: no.
5. *One student* who could not come along or still misses a date: a date of the same weekly class without a tick, the 5th first; choice `student_date`. One class has one session on one date, so they join when it is there.
6. What is left is a problem: `lost`, `missing`, `over`, `choice` (a person's choice no longer fits; the app then chooses nothing else).

Choices that exist are tried before new ones, so nothing new takes their seat: a person's first, then the app's in the order in which they were made (`Choice.nr`). A **new** date is always after today; a date that was decided before also stays on its own day, before the class starts. A time whose successor starts in this month hands its lost dates over (`carried`). A coach's recorded break does not cancel their classes (they wait for the handover, as in a Build), but nothing new is put on such a day.

**Decided in cycle 29 (the advisor was asked; each has a test):**
- *A person's date for one student wins over the move of the whole class.* Who has a `student_date` of their own is not taken along to the 5th date.
- *One date moves once.* When the class of a date was held on another date and the holiday is then taken back, the first date does not come back; who was not there has lost it: `class_moved`.
- *A row that was emptied* (changed again on the day it started, section 8) gave nothing. What replaced it goes on from the row before it and began the way the emptied one did: joined on the 15th, corrected the same day, is still "joined", without a 5th date.
- *Two times that replace one:* what was held counts first for the time that has too few ticked dates left. The order of the class ids changes nothing.
- *Break written as `paused` + `returned`, or only in the student's record:* the same month. A class lost before the break is still looked after when the student is back.
- *A time added for somebody who joined in this month* owes nothing for the weeks before they joined.
- *`over` is a problem only when the week itself is above the number.* When only this month has one too many (a change in the middle), the last date falls away and nobody is asked. In a shortened month such a week says "6 of 6", never "6 of 2".
- *A monthly number of 0, or none:* no class, and `over` when there is a week. The same rule as every other number, and it is never silent.
- *An additional date of a person* (`student_date` without a lost date) counts as long as the student is below their number for this month. Above it, it is a `choice` problem: that would be a compensation class.
- *A person's date on another weekday without an hour of its own* takes the class's usual hour and coach. The coach's hours of that day are still checked; the student's are not, because a person decided it.
- *Who has left gets no problem.* The line of the date still says what happened.

**Decided in cycle 30** (after a helper traced every test by hand; each has a test):
- *The order of the choices is data* (`nr`). Two choices can want the same student, seat or coach; without the order the next run gives another month, and an Admin's decision could fall out. A person's choice wins over the app's, also over an older one; the class the app moved then goes without this student. **The live table `weekly_choices` has no such column, and choices saved together have the same `created_at`: the migration that first saves choices (L4) must add `nr`.**
- *A choice that no longer fits leaves no trace:* the month is made once more without it.
- *One held class counts for one date of a student.* Its own day is the normal case. Who was given this day for a lost date of their own: that date (asked first). Who came along when a class was moved: the date it stands for. So a class of the 9th that is held on the 16th does not use up the 16th, when the 16th itself was lost.
- *A break in the week and in the record is the same arithmetic,* also after a change in the same month: what comes back owes what was left, minus the dates in between (counted on the weekday before the break). Back on another weekday: 5 and 22 are "2 of 2".
- *A person's date for one student stays in force once that day was held,* also when nothing is open for it any more: it is what happened.
- *What was given goes on in full,* also when the next time owes less and is replaced once more.
- *Known and accepted:* an Admin gives one student a day on which the class itself was lost because its coach was away, it is held, and later the leave is taken back. Then that day counts as the normal class of this day, and the choice is shown as "no longer fits".

**Checked against others** (cycle 29, small research): the calendar standards also name a moved class by its **first** date (RFC 5545, 3.8.4.4, RECURRENCE-ID; RFC 8984, 4.3.5). They do not agree what happens to a moved date when the weekly time itself changes later; here such a choice is `withdrawn`, never lost without a word. The tests "cut at any day", "put the choices in again", "other order of the input" and "a checker of its own" come from the same research (Hughes, "How to Specify It!"; metamorphic testing).

**For L3b, who takes a Sunday** (cycle 30, small research; it changes no decision, rule 13 and answer 8 of the plan file stay):
- *Store the coach of each Sunday and fill only the empty ones, in the order of the dates* (as decided). In a small trial of the researcher (6 people, 5 Sundays) choosing the whole month again after one change moved about one of the four other Sundays; with stored choices none.
- *The stored coaches and what was held go in as data*, like `choices` and `frozen`. Stored Sundays count in "fewest classes" before an empty one is filled, and the order in which Sundays are filled may not depend on the order of the input.
- *A holiday on a Sunday:* keep its stored coach but do not count it; when the holiday is taken back the same coach has it again, if still free. A coach who could not come and is back does not get the date back: the replacement is now the stored choice.
- *Ties* go by the coach ranking (`TournamentCoaches`, `engine/tournaments.py`), a fixed order. That is repeatable. Because every class counts, also the Sundays given so far, a tie does not go to the same coach each time.
- *Nobody can come:* no coach, a problem with the reason for each coach (`why_not`), counted for nobody. No source has a special rule for a 5th Sunday.
- Sources: [Lindahl and others 2019](https://ideas.repec.org/a/eee/ejores/v276y2019i2p422-435.html) and [Wolbeck and others 2020](https://ideas.repec.org/a/eee/ejores/v284y2020i3p1121-1135.html) about fewest changes (summaries only), [PagerDuty: a change never touches past shifts](https://docs.pagerduty.com/incident-management/schedules/edit-schedules).

**Built in L3b (cycle 33, 2027-01-01; tested by Gemini in run 11: 170 of 170).** Everything of it works only when `coaches` is given; without it the maker is the one of L3a. **L3d must give `coaches`.**
- *The coach of a Sunday* is chosen last, when everything else is fixed, and depends on nothing that is filled later. Order: a person's choice; the coach a person named together with a date; the app's stored ones; the coach of the academy's Excel (also above their hours and limits, as in a Build); then Sunday after Sunday the coach with the fewest classes. Choice `tournament_coach`, `class_date` = `new_date` = the day it is **really held**: the 10th and the 31st it moved to have a coach each. On a holiday the stored coach waits and counts for nobody.
- *Nobody can come, or a person's coach cannot:* the tournament stays without a coach, problem `no_coach` with the reason for each coach. The app never replaces a person's choice.
- *Regular classes never look at the coach of a Sunday,* otherwise the month would be another one as soon as the coaches are known.
- *Too few players* (fewer than 2, or the academy's own number): the Sunday does not take place, reason `too_few`, like a holiday for its players. The month is made again without it, one Sunday at a time: first the normal Sundays, then the 5th; of two on one day the one whose players all find a seat in the other. So two who are alone on different Sundays meet on the 5th. A day that is over and was not held: when its players were too few, or something was chosen in its place.
- *A seat in another class* (`target`, in the table `target_class_id`): only for somebody who would be alone on the new date. Same kind, fitting level and type, free seat, the student's own hours, the main coach or a second coach inside the limit; the own coach first, then the class that is filled first (Settings). The seat counts for the class that was lost. Once given it stays, also when the limit is reached by classes given after it.
- *"Sunday the 31st for Tuesday the 26th":* an Admin's `student_date` with `target`. It opens a tournament only after everything else has its place, needs two players like every other one, and then others who are still open may join.
- *One-time changes* (`effective_schedule_service.py`): an id that starts with `wk:` is found by itself or not at all, never by day, time and coach.

**Built in L3c (cycle 34; tested by Gemini 2027-01-01, run 12: 82 of 82).** `scheduler/app/engine_v2/weekly_checks.py`. `make_checked_month(...)` = the maker and then the checks: **the only way to a month that may be saved** (L3d must use it). `check_month(...)` looks at a month that is there. It only calculates, and it counts the ticked dates itself, so that a mistake of the maker is not repeated by its checker.
- *(a) What can never take place is left out:* a class on a holiday or closed day, a regular class on a tournament Sunday, a class of a coach on leave, one coach in two classes at once (the rule book decides, with parallel classes and the class length); a student who is on a break, has not started or has left, or sits in two classes that overlap in time. Two classes of a student on one day at different times stay, because an Admin may allow it. A coach's recorded break does not count, as in the maker.
- *What only does not fit is not left out:* level, batch type, size, hours, limits. Such a date stays with a mark (plan file 7.3, point 10). The report about it is L3d's work; today's rule checks are not called here, because they read more than they are given.
- *(b) Never above the monthly number:* the last dates that were not held fall away. When more was held than the number, that is no fault.
- *Who stays when two cannot both be:* what was held, then a normal date before a moved one, then the weekly class that is there longer, then the id. So the order of the input changes nothing. Held classes are never judged by (a) and (b).
- *How much is left out:* for a day or a coach the class, one card with the number of students; for a student only their seat. A tournament with too few players afterwards does not take place (`too_few`, only with `coaches`).
- *What is left out is never moved by the checks.* Its date gets the state `left_out` with the rule, the problem kind is `rule`, the counts are corrected. The choices stay, so the month made again leaves out the same.
- *(c) The past is the same, (d) every ticked date has a class or a reason that is true:* a fault here means that the program is wrong, never the academy. Then **no month comes out** and the caller keeps the old one, with a red card. Looked at under (d): the reasons against the calendar and the student's record, one class for one date, `given` of `of`, dates that fall away only above the number.
- *What (d) compares* (after a helper's review, ten findings worked in): a class with its weekly class or the choice that changed it (kind, type, length, time, coach, key); a moved date has a reason **and** a choice; every choice in force is seen in the month or has its card, and no choice that was given is gone without a word; a Sunday without a coach and a week above the number have their card; "enough" only in a class that began inside the month, "carried" only in one that ended.
- *Classes are counted, not days.* Two weekly classes on one day, which an Admin may allow, are two of the monthly number, also when they were held. (Before, the maker counted held ones by day: 7 a month became 8, and the checks refused the month.)
- *For L3d, who reads the choices from the table:* fill `new_date` also for a `tournament_coach` (the table allows it to be empty; maker and checks can live with that since cycle 34), give no `target` to an `other_date` (the maker ignores it, the checks refuse the month), and every place that was replaced needs its end date.
- *Not seen by the checks, on purpose:* a changed time that still owes a date and has no card (`missing`). What a time owes after a change in the middle of the month only the maker knows; the number "11 of 12" shows it.
- *An empty week gives an empty month and passes.* L3d must know that the week was really read before it believes an empty month.
- *Numbers from 1 to 28:* without classes on Sunday 24 is the most in four weeks; 25 to 28 need Sunday tournaments or "Regular classes on Sunday". The test academy has one student for each number.

**For L3d and L4, when a month is refused or looks strange** (cycle 34, small research; proposals of Claude, no source gives numbers for timetables, nothing of it is built):
- *The split is the usual one:* one bad record is left out and reported, a result that cannot be trusted as a whole is refused and the old version stays ([Databricks](https://docs.databricks.com/aws/en/ldp/expectations): warn, drop, fail; [Google SRE book](https://sre.google/sre-book/service-best-practices/), "Fail Sanely"). Google's rules for bus timetables block the whole file for an overlap; we do not, because one wrong week of one coach would stop the whole academy.
- *Missing today, first as a warning only (no stop), from L3d on:* (1) "much was left out" = a percentage **and** a smallest number together, because in a small academy one class is already many percent; (2) "much emptier or much different than the last month that was written", only for dates both have, and not for changes with a known cause. The numbers come from what the trial runs of L3d and L3e show.
- *From the first day a stop:* an empty month while the week is not empty. The checks find it already under (d); an empty **week** they cannot see, L3d must.
- *When a month is refused* (L4): the old one stays, the red card says why and since when the month is old. It is never refused silently again and again.

**Read for L3d (cycle 36, 2027-01-01).** The decisions came in cycle 37 and count more than this part: "Decided for L3d" and "Read for L3d, points 3 and 4" below.
*What is there, checked in the code:*
- *The way in of the maker:* `make_checked_month(month, week, records, rules, config, today, frozen, choices, numbers, coaches)`, `weekly_checks.py`, last function. How an engine task gets its data: `_task` in `weekly_search.py` (`ensure_active_data`, `ACTIVE_DATA`, `CURRENT_CONFIG`, `clock.today()`, `load_absolute_source()`); how `rules` is made: `search` in the same file (`CachedRules(NewPlacementCoachRules(...))` and its `limits`). **Different from the search:** it empties `closures` and `coach_breaks`; the trial run needs the real ones. Task and address: `register_tasks` there, called in `engine_v2/api.py:204`; the address of the search at `:511`.
- *The proposal is saved in the app's ids.* `planFrom` (`web/server/core/weeklyPlan.ts`) turns codes into ids. The way back is in `identity()` (`web/server/core/changeSets.ts:69`): `code(id)`, `coachKey(id)`; the engine's type code: `allBatchTypes(config)`, `engine_code`. The `Identity` type of `weeklyPlan.ts` has only the one direction so far.
- *Life of a queued task in the web server* (row, task number, looking it up, messages without names): `startSearch` and `settleSearch`, same file. The search has a table for it, the trial run has none.
- *One-time changes* are put on a month inside `_build_effective_schedule` (`engine/effective_schedule_service.py:198`, the loop over `active_exceptions`). It reads the month's base itself (`get_active_baseline_db(month)`). A weekly class (`wk:`) is found by its id or not at all (L3b).
- *A substitute must be known in five places,* or the class counts as lost or the month is refused: the maker `weekly_maker.py:329` (the class is lost), the checks `weekly_checks.py:136` (left out, on leave), `:258` (is the reason true), `_not_its_own` (only the week or a choice may give another coach), and the clash check of (a), which must look at the substitute. `:687` and `:781` of the maker are about new dates, not about this.
- *Today's rule checks, three of them:* the rule book (`engine_v2/rules`, `check`; uses only what it is given; L3c has its names already; whole classes: `_verify` in `solver/place.py:848`), `schedule_rule_issues` (`outputs/attention_issues.py:589`, makes the cards of Action Center, also uses only what it is given) and `collect_schedule_findings` (`engine/validator.py:135`, reads the saved months, so it is wrong for a month that is not saved).

*Claude's proposals of cycle 36 (the advisor was asked in cycle 37; what counts is "Decided for L3d"):*
1. Rule checks: the rule book for each class of the month; only kinds, rule names and counts go into the report. What (a) of L3c left out is not counted twice.
2. One-time changes: an optional base month for `_build_effective_schedule` (empty = exactly as today, so the golden snapshot stays), not a second copy of that loop. The substitutes go into the maker and the checks as data of their own, beside `choices`.
3. The changes that exist today name classes of the old plan (`CLS_…`, `TRN_…`), and a trial run from a proposal has keys like `wk:c1:2027-01-05`. Added classes (compensation, extra tournaments) stand on their date and keep coach and student busy; all others are counted as "set aside", never matched by day, time and coach.
4. Month: this one or the next. For this month the trial run works as if the month were still ahead, nothing held, otherwise the past of the old plan would count as missing. Each place starts long before the month, so nobody counts as `added`; start date, break and leaving come from the student's record (the maker knows them).
5. "What changed since the last run": the trial run saves nothing, so the previous result has to come from somewhere. Cheapest: the engine keeps the last one of each month in memory (gone after a restart: then no warning). A table would be a migration, and the next number belongs to L3f.
6. An empty or unreadable proposal is an error, never an empty month that passes.
*The two places that were not read then* were read in cycle 37 ("Read for L3d, points 3 and 4").

**Decided for L3d (cycle 37, 2027-01-01; the advisor was asked; all six proposals above hold, with these changes):**
- *Rule checks:* the rule book, for every `wk:` class of the month. The added classes are in the context, but are not judged. Each class is asked about as a new one (`is_new_class`), otherwise hours, daily cap, classes in a row and weekly cap are silently not asked. Not asked: the monthly count of a student (the maker and check (b) do that), "published month", and the rules about a coach when a Sunday has none (it has its card already).
- *Base month:* one new optional argument `base` of `_build_effective_schedule`; what is set aside goes into `without`, which exists. Never through the cached way in.
- *Changes of today (the old plan):* only an added class with `compensation_for` or a `tournament` is put on top. Other added classes may be ordinary classes of the old plan, and the week has those students already. Everything else is set aside and counted by action: a `CLS_…` record would still find a `wk:` class by day, time and coach, and an edit that finds nothing makes up a class. Added classes come after the maker and are not given to it; a clash is seen in the rule counts.
- *Month:* this one or the next, with one `today` for maker, checks and rules: the real one, or the day before the 1st when that is earlier.
- *The last run* is kept in the engine's memory and compared by (student, date), never by the class keys: `c1` is another class after every search. It names the proposal it was made from. A refused run does not replace it. "No earlier run" is a normal answer.
- *Errors:* an empty or unreadable proposal, and an id without a code. A student the app knows and the engine does not is only counted (for the maker they have left).
- *The substitute* is data of its own, `Substitute(key, coach)`, by the key of the class (`wk:<class>:<date>`, or `…:r` for one that was moved), only for regular classes, the last argument of maker and checks. Maker: `cannot_run` asks about the leave of the substitute, `_row` writes them, and `_coach_fits` does not count them as the student's second coach (a sixth place, not in the list above). Checks: `_reasons` and `_not_its_own` (the substitute **must** be there), and `_first_come`: a coach's own class comes before one they only cover. `_coach_cannot` needs nothing, it reads the coach of the class. A substitute that did nothing (holiday, held elsewhere) is named, never dropped without a word.
- *The engine file:* a function that only calculates gives the month **and** the report (L3e needs the month); the task gives only the report. A refused month is an answer, not a failed task. A digest of the proposal is in the `scope` of the task.
- *Web:* `POST /api/weekly-plan/trial {month}` and `GET /api/weekly-plan/trial/:id`. The server reads the saved proposal itself. Fixed texts for errors, because the engine's own can name a student. No table, no page (L3e).

**How others treat a substitute for one day** (cycle 37, small research; "not read" = only seen in a search result):
- *The key is the original date* ([RFC 5545](https://icalendar.org/iCalendar-RFC-5545/3-8-4-4-recurrence-id.html), [RFC 8984](https://www.rfc-editor.org/rfc/rfc8984.html)): the same as `wk:<class>:<date>`. In RFC 8984 a key that matches no date any more becomes an additional class. Here it makes no class and is named (`unused`).
- *The leave is taken back:* a substitute that belongs to the absence goes with it ([Arbor](https://support.arbor-education.com/hc/en-us/articles/22152853554205-Staff-Absence-and-Cover-FAQ)); one that was entered by itself stays until somebody removes it ([PagerDuty](https://docs.pagerduty.com/incident-management/schedules/edit-schedules)). Here it stays. **For L4:** when a leave is taken back, ask the Admin whether its substitutes go too.
- *The substitute has a class of their own then:* Arbor warns and lets the person decide, so the own class becomes the gap. Here the own class stays and the covered one becomes a card, because a family of the other class should not lose a date they know nothing about. An Admin is refused such a save today already.
- *A holiday:* no source says what happens to the substitute. Here holidays and substitutes are separate data, so when the holiday is taken back the substitute is there again.

**Built for L3d, point 2, the substitute (cycle 37; tested by Gemini 2027-01-01, run 13: maker 198 of 198, checks 91 of 91).** As decided above. What came up while building: `Month.unused` names every substitute without a class of this month; a person's date that names the usual coach still fits when a substitute came later (`instead_of`); another time on the same day is no substitute but a person's `other_date` with the same day. *Corrected in cycle 39, after a helper traced it by hand:*
- A forgotten substitute was not seen by the checks when the usual coach is on leave: (a) left the class out as "on leave" and (d) never looked at it. Now it is looked at, and the month is refused.
- A class that was held by somebody else than the substitute is named in `unused` too.
- A person's date may name the substitute as well as the usual coach.
- A free seat in a covered class counts as one with its usual coach (a substitute is nobody's second coach).
- *Open, for L4 (`ABSOLUTE_WEEKLY_SCHEDULE.md`, section 7):* when the substitute of a class that was moved cannot come, the students get that date one by one with the usual coach, and the substitute is in `unused`; that does not fit "never back to the usual coach by itself". Whether a substitute is on a recorded break is not asked on a normal date.

**Built for L3d, point 3, the trial run in the engine (cycle 38; tested by Gemini 2027-01-01, run 13: 78 of 78).** `scheduler/app/engine_v2/weekly_trial.py`: `try_month` only calculates and gives the month, its classes with the one-time changes on top, and the report; `_task` ("weekly_plan_trial") gives only the report. Address `POST /api/v2/weekly-plan/trial {month, plan, plan_id}`. As decided above; what came up while building:
- *Who left in the middle of a month* is not in the engine's active data any more. The task asks for them (`include_inactive`), otherwise they would lose the classes before their last day.
- *A compensation class that was changed or cancelled later:* those records name the added class (`CLS_<record>`) and are put on top too. Otherwise a cancelled one would stand in the trial month. After its cancellation nothing more about it is put on top.
- *A substitute* is a `move`, `reschedule` or `edit` that changes the coach and nothing else, of a regular class that was not changed in another way before (the app saves another coach in these three ways; until cycle 39 only `move` was seen). Given back to the usual coach = no substitute any more. Everything else of a `wk:` class is put on top in the order in which it was made. **With today's data there is no `wk:` record, so these numbers stay 0 until L4.**
- *A move or edit of a `wk:` class that is not there makes no class up* any more (`effective_schedule_service.py`); it is named in `unmatched_change_ids`.
- *Students in the report:* `complete`, `short`, and `no_dates` (away the whole month, or no number). `unknown` = whom the engine does not know.
- *Two rules speak although nothing is wrong with the week:* `COACH_ON_LEAVE` for classes of a coach's recorded break (they wait for the handover), and `STUDENT_ON_BREAK` when a break was entered later than it began.
- *Warnings* (`empty_month`, `much_left_out`, `much_emptier`, `much_different`) stop nothing. Their limits (5 % and 10 dates; 20 % and 20 dates) were looked at again with the demo data and stay: "Measured for L3e g" below.
- *The last run* leaves out dates that are gone for a known reason (holiday, leave, break). It lives in the engine's memory only.

**Built for L3d, point 4, the web server (cycle 38; tested by Gemini 2027-01-01, run 13: 35 of 35).** `web/server/core/weeklyPlan.ts` (`planTo`, `startTrial`, `trialResult`), `web/server/routes/weeklyPlan.ts` (two routes, `auth: 'staff'`), the report's type `TrialReport` in `web/shared/weeklyPlan.ts`, ten tests in `server/lib/weeklyPlanRoutes.test.ts`. As decided above; what came up while building:
- *`POST /api/weekly-plan/trial {month}`* first settles a search that has just ended, so the newest proposal is used. 400: another month (nothing is read then). 409 `no_proposal`, 409 `proposal_old` (a student, coach or batch type without a code any more, a type that was hidden since, or an empty proposal). 503: the engine is waking up. 504: it is awake but too slow. 502 `engine_refused`: everything else, always with the app's own text.
- *`GET /api/weekly-plan/trial/:id`:* `status`, `result` (the report) and `error` (a fixed text). 404 `not_found`: the engine was restarted, or it is a task of another kind. 502: no answer. 503 and 504 as above.
- *No audit row and no table:* a trial run changes nothing.
- *An out-of-date proposal is tried all the same.* `GET /api/weekly-plan` says `out_of_date`: **the page of L3e must show it beside the report.**

**For L3e, the old month and the new one side by side** (cycle 39, small research; the second half of each line is Claude's proposal, nothing is decided or built):
- *First find the pair, then judge it* ([OneBusAway merge](https://github.com/OneBusAway/onebusaway-gtfs-modules/blob/main/onebusaway-gtfs-merge/src/main/java/org/onebusaway/gtfs_merge/strategies/TripMergeStrategy.java)): the class ids have nothing in common, so pair by student and date; another coach or time is then a difference, not "no pair".
- *Each student first, totals after* ([Sage](https://www.sage.com/en-gb/blog/parallel-payroll/)): +50 and -50 look like 0. Old, new and the monthly number for each student; the students who lose classes on top.
- *Known differences get a count of their own and stay visible* ([Scientist](https://github.com/github/scientist/blob/main/README.md)): for example "made as if nothing were held". What was not compared is said, with its reason ([GTFS Diff, draft](https://github.com/etalab/gtfs_diff/blob/HEAD/spec/v2/specification.md)).
- *The old plan is not the truth* ([GitHub](https://blog.github.com/engineering/engineering-principles/move-fast/)): most of their differences were faults of the old side. Ask the rule book about both months.
- *The same input on both sides* (Sage, same page): show when each month was made; warn when students, numbers or leaves changed since.
- *Try the comparison itself:* a month against itself must give no difference (Scientist, same page). A test for L3e.
- *No pass mark.* SAP asks for 99 % equal employees in a payroll ([course](https://learning.sap.com/courses/managing-human-capital-management-implementations-with-sap-activate/conducting-parallel-payroll-testing_f024400d-f0e5-4c71-87c8-ccad11133f87)) and gives no reason for it. Two plans can both be right, so the share is information; the rules and Bathri decide.
- *No source says* how to pair groups whose members differ.

**Decided for L3e (cycle 40, 2027-01-01; the advisor was asked; all of it is built):**
- *The old side* is the saved month as everybody sees it today (`get_effective_schedule_shared`, only read). A built month is found although it is not published (Build saves it as `Active`, `main.py`, `"status": "Active"`). The answer says when it was built (`uploaded_at`) and whether it is published (`list_locked_months_db`). **No saved month is an answer of its own,** never "everybody gains 12".
- *The new side* is `Trial.classes`, the trial month with the one-time changes on top.
- *Where:* a function that only calculates, in a new file `scheduler/app/engine_v2/weekly_compare.py`, called in the same task. No new address. The report with its counts stays free of persons; the comparison is **one separate key** beside it.
- *Who:* active students, students of the old month and students of the week together. The trial's `students` counts only who has a class in the proposal: a student the search could not place is missing there, and they lose the most. The number of **everybody** comes from their own record, adjusted for break and start (`adjusted_quota`), the same measure for both months (until cycle 41 the maker's `of` counted for who is in the week: see "Corrected in cycle 41").
- *What counts:* regular and Sunday seats. Left out on both sides and counted as "not compared": compensation, **for each seat, not each class** (a compensation student can sit in an ordinary class of the old month), and extra tournaments.
- *Pairs:* by student and date, never by class. Two seats on one date are possible: equal ones first. Results: the same, another time, another coach, only old, only new. Another coach on a Sunday is counted apart: the maker chooses one for each date.
- *A loss* is `max(0, min(old, number) - new)`: from 13 to 12 with a monthly quota of 12 is none.
- *Times:* for each student the weekly pattern of both sides (weekday, start, coach, on how many dates), no list of dates.
- *Rule book:* the same questions about both months, with the same day, the same rules left out and the same kinds of classes. What the checks left out of the new month stands beside it, otherwise it looks clean only because classes are gone.
- *Names:* the engine gives codes; the web server turns them into the app's ids (`identity()`), as `planFrom` does, and the page has the names already. Who has no id any more (left) is counted, never dropped without a word. Admins and Super Admins only.
- *The page:* a second view inside the tab, no other block below the heatmap. A hook of its own; its state lives above the views, so the report stays when somebody changes the view. Its name in the address is taken out with the others when the section changes. Order: totals of both sides, who loses (most first), who is still short, the rest closed. For the month of today: "made as if nothing were held".
- *A report grows old* when `out_of_date` is true, when there is a newer proposal than the one it was made from (`report.plan`), or when students, settings, accounts or the schedule have changed since. Then it says so and offers "Run again"; it never runs again by itself.
- *States:* waiting behind a search, running, refused, failed, forgotten by the engine (404), no proposal and old proposal (409), waking up (503, 504), a request that got lost (goes on asking), no saved month.
- *Tests that matter:* the same week once as rows of an old month (`CLS_` ids, another way to write time and coach) and once as the maker's rows: no difference; a student only in the old month; one without any new class; a compensation seat in an ordinary class; two seats on one day; another order of the input; no saved month. Web: no code of the engine and no coach's name in the answer; a coach is refused.
- *The stand-in* answers every task as a search today: it must keep the type of each task, and give **codes**, so the way back is really used.

**Built for L3e, points b to d (cycle 40; the stand-in runs since cycle 41; engine and server tests never run: Gemini's run 14).** As decided above; what came up while building:
- *Engine, `weekly_compare.py`:* `side_by_side(...)` gives `students` (number, old, new, `loses`, `in_week`, `why`, `pairs`, `times`), `pairs`, `totals`, `not_compared`, `old_rules`. The task puts it beside the report as `side_by_side`, with `saved` (`built_at`, `published`); `{"saved": null}` = never built; `null` = the month was refused. `why` = the maker's reason (`holiday`, `coach_away`, `closed_day`, `too_few`, `class_moved`) or the id of the rule that left a class out.
- *Not compared:* make-ups (`compensation_for`), extra tournaments (`extra_seat` in `month_count.py`: they never use a class of the month), who has left or is unknown. `holiday` = dates a holiday cancelled in the saved month; they are owed there.
- *The rule book* gets each saved class with an id of its own: two classes with one id would not see each other.
- *Web, `comparisonFrom` in `web/server/core/weeklyPlan.ts`:* takes only the fields it knows; anything that does not fit = 502 with a fixed text. A student without an id is counted (`no_id`), a coach without one is `coach_gone`. Types: end of `web/shared/weeklyPlan.ts` (`TrialResult`, `Comparison`, `StudentCompared`, `UsualTime`).
- *Stand-in:* `/__trial?is=ok | same | refused | unbuilt`, `/__engine?is=restart` (every task forgotten), and the old `ok | slow | fail | sleep` count for the trial run too.

**Built for L3e, point e, the page (cycle 41; looked at in the stand-in; its tests: Gemini's run 14).** In one picture: `docs/samples/absolute_schedule/side_by_side.svg`. Address: `/schedule/attention?section=weekly&w_view=month`.

| File in `web/src/features/weeklyPlan/` | What |
|---|---|
| `trialLogic.ts` | every decision and every word, without React: `groupsOf`, `failureOf`, `oldBecause`, `timesApart`, `whyText`, `rulePairs` … May import only `shared/` and `logic.ts` |
| `useTrial.ts` | starts the run, asks for it every 3 seconds, repeats what got lost. Called in `WeeklySection`, above the two views |
| `TrialView.tsx` | month, button, the state of the run, the report |

- *The run and the report are two things.* A run that fails, is forgotten or waits for a sleeping engine never takes the last report away. The heading of a report comes from the report, never from the month that is chosen above.
- *Old:* "something changed" counts from the **start** of its run, so a change while it runs is not missed. A newer proposal says more and wins.
- *Each answer of the server:* not arrived, 408, 429 = ask again (`repeatIn`); 503 and 504 = the engine wakes up, every 5 seconds, 12 times; 404 = forgotten; 409 = search again; 500 and a 502 without the code `engine_refused` = ask again, but only for the answer of a task; everything else ends the run with its text.
- *Groups,* each student once, the first that fits: loses, still short, something else changes, unchanged. "No difference" can stand above students who are still short, in both months.
- *Why:* first the dates that fell away, with words for each reason; when they do not explain all of it, the reason of the proposal, but only when the report was made from the proposal on the screen. The code of a rule is never shown: own words, else the engine's name of the rule, else "a rule of the academy".
- *Times:* the same time on 4 dates and on 3 is a difference. What is on both sides stands in a line of its own.
- *A student the page does not know* (left, or starts after the next month) keeps a neutral word; the name of every other one leads to the fixed week, Back leads to the report again.

**Corrected in cycle 41, after a helper traced engine and web server by hand** (every test would pass; these were faults no test caught; each has one now, except the last):
- *The monthly number:* the maker's `of` knows only the dates of the week. Somebody who starts next month was "8 missing", and somebody who starts on the 18th lost two classes without a word. Now `adjusted_quota` for everybody, the rule the saved month is built with.
- *Seats, not classes,* stand in "Not compared": an extra tournament with 12 players is 12 seats.
- *"No difference"* names the Sundays with another coach, or none yet.
- *An answer without its differences* (`pairs`, `why`) is a 502, never "no difference".
- *`STUDENT_ONE_A_DAY`* means here: two classes at the same time.
- *"Have changed since this result"* (`9c6196c`, found by trying "Run again" in the stand-in) also came when nothing had changed: after a read of another page that failed and was repeated, and after every press of Refresh. `useTrial` now uses `useChangedAt` and compares the time of the change with the start of the run; `reloadAllViews` tells such pages which counters really moved. No automatic test covers it: run 14, steps D2 and D3.

Known and left: (1) in the saved month a make-up seat counts for the rule "one class a day", in the trial month it does not (its class is added later and not asked about). (2) The trial **report** itself (`students.short` in `weekly_trial.py`, shown only for a month that was never built) still counts with the maker's `of`. (3) For L4: a single change that takes a student out of a `wk:` class has no reason in `why`, the page then says "The fixed week gives fewer classes".

**Measured for L3e g, the trial run with the demo data (cycle 43, 2027-01-01; Bathri's yes).** `scheduler/bench/weekly_trial_demo.py`: the data was read once (read-only), everything was worked out on a temporary copy, which is deleted; only numbers were printed. The web server and the page were not part of it. 52 students, 14 coaches, no holiday, leave or break in January and February, 43 one-time changes of the old plan in January (set aside, as decided).

| | January 2027 | February 2027 |
|---|---|---|
| Refused, faults, left out by the checks, warnings | none | none |
| Classes, saved month → trial month | 383 → 340 | 340 → 340 |
| Classes of all students (needed: 616) | 624 → 556 | 556 → 556 |
| Students complete | 40 → 39 | 39 → 39 |
| Students who lose classes | 5 (three lose 2, one 4, one 8) | 0 |
| Students with nothing different | 7 of 52 | 10 of 52 |
| Hard rules broken, saved month → trial month | 3 rules → 0 | 0 → 0 |

- *The 13 short students* all have too few days of their own (`no_time`), as in cycle 27.
- *January, the saved month:* it is from 21 December with 43 changes on top. 50 of its 624 are above a student's monthly number, and it breaks three hard rules: two classes on one day (10 classes), a coach with two classes at the same time (10), outside the student's times (5). So most of the difference is a fault of the old side. Why the 50 are there was not looked at.
- **For L6: turning it on changes nearly everybody's times.** In February 332 of 556 dates get another time, another coach or another day (only another coach on a Sunday is not counted in this). Nobody loses a class, but up to 42 of 52 families would notice (among the 42 may be some with only another coach on a Sunday). The column `kept` of `weekly_proposals` ("times that must stay") is there for this and is not used yet: ask Bathri before L6 whether today's times should be kept where they fit.
- *How much two runs of one month differ* (dates that are gone, January; February is the same):

| What changed | Demo data (556 dates) | Made-up, very busy (1532 dates) |
|---|---|---|
| Nothing, searched again | 0 | 0 |
| One student, one day less | 20 (3.6 %) | 72 (4.7 %) |
| One student gone | 24 (4.3 %) | 152 (9.9 %) |
| The coach with the most classes gone | 16 (2.9 %) | 260 (17.0 %) |

- *So the limits stay:* one ordinary change is always below 20 %, and nothing is left out in a normal month. Not known: how many classes the checks leave out with holidays and leave; look at `MUCH_LEFT_OUT` again when a month has some.

**Built for L3f, the view `scheduler.weekly_plan` (cycle 43; its tests: Gemini's run 15).** Migration `20261231260000_weekly_plan_view.sql`, tests `web/scripts/db/weeklyPlanView.test.ts`. **Nothing reads it before L4.**
- *One row = one place beside one term of its class.* Two terms and two places are four rows, so `class_id`, `term_id` and `place_id` must be used to put them together (`WeeklyClass`, `Term`, `Place` in `weekly_maker.py`). Times are text ("17:00"), dates too ("2027-01-31"), weekday 0 = Monday.
- *Nothing is filtered:* not by day, not ended rows, not rows that never ran (last day before the first one; the maker knows them). A class without students has empty place columns; "Coach needed" has an empty `coach` and `coach_id`.
- *Three cases the reader of L4 must name as a problem, never skip:* an empty `term_id` (a class without any term: no rule of the tables forbids it, so L4 should, in the function that saves), `place_id` without `student_id` (a student without a code, because the batch type is missing), and `coach_id` without `coach` (an account without a place in the engine).
- *No name and no `allowed`:* an Admin's reason stays with the server. If L4 needs the rules that were let pass, add a column **at the end** with the rule and its value only.
- *`scheduler_engine` may only read it,* and none of the tables. The view has the rights of its owner on purpose (no `security_invoker`): the tables have row security and no grants.
- *Not in it:* the choices (they need `nr` first, L4), the one row of `weekly_plan_state`.

**How others lay out such a page** (cycle 40, small research, 12 pages; do not repeat it; the wording is Claude's):
- *Wide:* name, now, proposed. *Narrow:* the name is the heading of a card, one line for each change below it ([GitLab](https://docs.gitlab.com/user/project/merge_requests/changes/), [VS Code](https://code.visualstudio.com/updates/v1_82) switches by width; [NN/g](https://www.nngroup.com/articles/comparison-tables/): no third column on a phone).
- *Totals first, zeros too* ("0 lose a class" proves that it was looked at; [Terraform](https://developer.hashicorp.com/terraform/tutorials/cli/plan)). Who loses and gains counts as losing ([Carbon](https://carbondesignsystem.com/patterns/status-indicator-pattern/)).
- *Unchanged:* closed, behind one button that carries the number: "Show 37 unchanged".
- *Word + sign + colour, the word carries it* ([WCAG 1.4.1](https://www.w3.org/WAI/WCAG22/Understanding/use-of-color.html)): "- Loses 2 classes", "Moved: was Tue 6 PM, now Thu 6 PM" (neutral, neither red nor green), "+ Gains 1 class". Nothing crossed out: some screen readers say nothing about it.
- *Out of date:* the old result stays, one line on top says why and when it was made, with "Run again" beside it ([Minitab](https://support.minitab.com/en-us/minitab/help-and-how-to/minitab-environment/interface/interface-components/update-results-in-the-output-pane/)).

**Read for L3d, points 3 and 4 (cycle 37; both are built).** Together with "Decided for L3d" this is all that is needed.
*The engine file, `scheduler/app/engine_v2/weekly_trial.py`, in this order:*
1. *Proposal to week* (`week_of`): in goes the plan as the search gives it, with the engine's codes (`_plan` in `weekly_search.py`: `classes` with `key`, `kind`, `batch_type`, `weekday`, `start` "HH:MM", `minutes`, `coach`, `students` of `student` + `weeks`). Out come `WeeklyClass`, `Term`, `Place` with `first` long before the month, worked out from the month. `ValueError` for: no version 1, no classes, unknown kind or type, a regular class without a coach.
2. *Maker and checks:* `make_checked_month`; `rules` and `rules.limits` as in `search`, but with the **real** config (the search empties `closures` and `coach_breaks`); `coaches` = all `CoachModel`; `numbers` can stay empty, maker and search read the same field `required_classes`. `today` = the earlier of the real day and the day before the 1st.
3. *One-time changes:* `get_exception_records_db(month, "active")`. It gives no `class_id` of its own, only `before.class_id`. A moved class is saved by `_build_move` (`routers/clevermate.py:472`): action `move`, `before` and `after` with `date`, `time_slot`, `coach_name`, `student_ids`. Same day, same start, another coach and a `wk:` id = `Substitute(before.class_id, after.coach_name)`. Its record then goes into `without`, because the maker has done it already. Today no `wk:` record exists, so with real data this stays empty: say so in the docs.
4. *On top:* new argument `base` of `_build_effective_schedule` (`engine/effective_schedule_service.py:198`; **the file has CRLF line ends**), used instead of `get_active_baseline_db(month)`. A base needs `classes_data`: `class_id`, `date`, `day`, `time_slot` (`format_minutes_to_slot_time`), `coach_name` (nobody = `UNASSIGNED`), `student_ids`, `student_level`, `batch_type`, `batch_name`, and for a Sunday `tournament` with `kind` and `duration_minutes`. `:469` there: an edit or move that finds no class makes one up; add `or weekly_class` to that `if` (only `engine_tournament` is asked now), with a test beside `test_a_change_of_a_fixed_week_class_finds_only_that_class` (`tests/test_tournament_coach.py`).
5. *Rule book:* `context_for_month` and `check`. Looked at in `rules/families.py`: every rule leaves out the class itself by `class_id`, **except `COACH_MONTHLY_NUMBER`**: it counts the class against itself and would already speak at exactly the number. So leave it out for the classes and ask it once for each coach with `ctx.coach_month` one lower; above the number = `count` + 1 - `max`. `today` is a `date` here, not a text.
6. *Report, counts only:* students in the week, complete, short · classes written, moved, Sundays · left out for each rule · problems for each kind and reason, but **for `no_coach` only the number: its `why` holds names of coaches** · rules: id, name, kind, how many classes and how many weekly times · one-time changes: put on, substitutes, without a class, set aside for each action · refused and how many faults · warnings · seconds.
7. *Last run:* a dictionary in the module, month -> set of (student, date) and the proposal's id. The limits of a warning are named constants and marked as provisional.
8. *Task and address:* `weekly_plan_trial`, as `v2_sandbox` does it (`sandbox.py`, last lines; `engine_v2/api.py`, "Simulation sandbox"): check at once (400), then the queue; `register_tasks` in `api.py` and the list at the top of that file. The test of the address needs a queue without a worker: copy `test_the_address_that_starts_it` (`tests/test_weekly_search.py`).
*The web server:* `web/server/core/weeklyPlan.ts` and `routes/weeklyPlan.ts`. The way back beside `planFrom` (name for example `planTo`): `identity()` has `code(id)` (empty text = no code) and `coachKey(id)` (null = none); the type `Identity` takes only `idByCode` and `coachId` and must get both, also in the stand-in `ids` of `server/lib/weeklyPlanRoutes.test.ts`. Engine's type code: `allBatchTypes(config)`, `engine_code`. Month: this one or the next by `academyToday`. Answer of a task: as `GET /api/planning/tasks/:id` (`routes/planning.ts`, end), but its own task type and never the engine's own error text. No proposal yet = 409. `scripts/security-offline.ts:240` covers every path below `/api/weekly-plan` already. `scripts/stand-in.ts` knows only the search; the trial run is added there in L3e, with the page.

**Left out on purpose:** one-time changes such as a substitute, for whom the class is not lost (L3d); a monthly number that changes inside a month (L4; `numbers` is its place). A date is never moved into another month.

## 17. Changing the saved week (L4a, 2027-01-02; on the branch, its tests: run 19)

The week can be saved and changed: a proposal is taken over; classes and students are added, moved, switched off and on, deleted; each change can be undone. Database, engine check and server only; the buttons: section 18. **No month follows the week yet (L4c1).** In one picture: `docs/samples/absolute_schedule/change.svg`. How it was built, with the table of all operations and their fields: `docs/PLAN_L4_2027-01-02.md`, L4a.

| Where | What |
|---|---|
| `web/supabase/migrations/20261231263000_weekly_plan_changes.sql` | the only place that writes the week; the rules the database keeps itself; Undo |
| `scheduler/app/engine_v2/weekly_fit.py`, `POST /api/v2/weekly-plan/check` | the rule book about the changed classes, before and after, on every day on which the week is another one; saves nothing |
| `web/server/core/weeklyChange.ts` | `readChange`, `previewChange`, `saveChange`, `takeOver` |
| `web/shared/weeklyChange.ts` | the types, `allows()`, and `problemText()`: every rule in words, for the page and the tests |
| Tests | `web/scripts/db/weeklyPlanChange.test.ts`, `web/server/lib/weeklyChangeRoutes.test.ts`, `scheduler/tests/test_weekly_fit.py` |

### How one change runs

1. **The browser sends** the operation, `seen` (the revision of each class it knows) and, where something has to pass, `allow` (the problem and a reason). Nothing else is taken from it; what it says it has checked is thrown away.
2. **Look.** The database does the whole change and takes it back. So the preview can never say something else than what is saved. Answer: the changed classes before and after, the problems, and what was planned for later and ends now (`dropped`).
3. **The engine** is asked about the week of that look, for every day on which it is another one (`weeks`), in its own codes, on a model month of four weeks without holidays, leave and breaks. OFF, Delete and Undo make no new problem, so they do not ask and work while it sleeps.
4. **Save.** Steps 2 and 3 run again on the server, then it is saved with the revision of that look (`checked`). Did somebody save in between ("moved_on"), all three steps run again, at most four times.
5. In one transaction: the rows, the change record (`change_sets`, kind `weekly_plan`), the audit row, the revisions, the counter `weekly_plan`.

| Answer of `apply` | Meaning for the page (L4b) |
|---|---|
| 200 | saved; `id` is for Undo; `before` and `after` with the new revisions |
| 409 `does_not_fit` | `details` = a whole preview: show the problems and, where `override` is `with_reason`, a field for the reason |
| 409 `stale` | "The week has changed. Look again": load again, keep what was typed |
| 409 `no_student_code`, `no_coach_key` | this student or coach is not set up yet; the text says it |
| 409, 502 `engine_refused` · 503 `scheduler_waking` · 504 `scheduler_slow` | nothing was saved; try again in a moment |
| 400 `invalid` | a request that cannot be a change, in words |

### What counts as a problem

- **Two places know the rules,** each rule stands in one of them only. The database: size, two classes at once, classes a day, the monthly number, a coach's classes side by side, a coach who stopped, a break, a student who left. The engine: all the others (`LEFT_OUT` in `weekly_fit.py` is the list of what it does not ask; a test fails when a new rule is in neither list).
- **Only what the change adds counts.** An old problem, or one that gets smaller, never blocks a change of something else. Looked at are the first day and every later day on which something starts or ends.
- **Counted for each of the four weeks of the month:** seats, classes a day, a coach's classes side by side. Five in week 1 that were agreed are no answer for week 2. Of the same problem in several weeks or on several days the biggest one is shown, with its first day (`day`).
- **Taking out is never refused:** OFF, Delete and a deleted class are asked about nothing. Who goes is in nobody's way.
- **The coach of a tournament is not judged here.** They are chosen for each Sunday (L4c1); the name in the academy's Excel is only a wish.
- **A proposal is accepted as a whole:** only a `never` stops it. What an Admin may let pass stands in `problems` of the database's answer.
- **`never`** = nobody may: two classes at once, above the monthly number, a coach's classes that cannot stand side by side, a coach who stopped, a student on a break or who left. For one date the rule book lets an Admin pass some of these with a reason; for every week it makes no sense. **`with_reason`** = an Admin may: the size of a class, a second class a day, and every rule the engine is asked about. **`note`** = only to know (times a coach prefers).
- **A reason is for exactly this problem:** the same rule, student, coach, `value` (for example day and start), and not for a bigger one. It is saved with the row it is about (`allowed`) and in the audit.
- `allowed` in the tables is **history and only grows**: it can name old times and deleted students. L4b and L4c may use it only through `allows()` against a problem of today.

### Decided here (the reasons: `docs/DECISIONS.md`, 2027-01-02)

- *While the week is only a plan* (`mode = proposal`), every change counts from the 1st of this month. A day from the browser is not used. In the real week (`on`): the chosen day, today at the earliest, and tomorrow when a class of today has begun or has attendance.
- *What is planned later:* OFF, Delete, a deleted class, Move and Weeks end everything that was planned after this time, also in another class, and the answer names it (`dropped`). An end that is planned already (an OFF, a break) stays when the weeks or the class change; `until` is its last day. A place ends with its class; who is moved out of a class that ends goes on.
- *A class without students* is not shown and blocks no coach, so a new class needs at least one student. A class in which everybody is only switched off is still in the list.
- *A student who was switched off in a class* and is added to it again goes on from there; the list never shows one person twice.
- *ON asks again* for a reason that was given before: the week around it may be another one.
- *Length:* a regular class is as long as Settings say, or stays as long as it was. Only a tournament may have its own length. A tournament is on a Sunday and has no fixed coach here. A person may put a regular class on a Sunday without a reason, only the engine never plans one (Bathri, 2026-11-22); the hours still count.
- *A class ends on the day it starts.* A change can begin within a year. A class of today has attendance also when an approver wrote it down directly.
- *Undo:* while nothing of the change has run (always so in a plan), its rows are put back exactly, so several changes can be undone, the newest first. Otherwise what it made ends, and what it had ended starts again, from today. Refused when one of its classes was changed since (a fingerprint of each class), or when the old place does not fit any more. What was let pass before the change may come back with it.
- *Taking over* again replaces the whole week. It is refused when the proposal is older than the data, and when a week is there and the page did not say which one it saw (`replace`).

### For the next steps

- **L4b (done, section 18):** a class that is new has another id in every preview: look names up in `after`. `STUDENT_WINDOW` and `SLOT_ALLOWED` can come for many students at once: one line with the names. `students` of `GET /api/weekly-plan` has only current students, so a class can hold somebody the page does not know: a neutral word. Ids only in every answer, never a name.
- **L4c1:** the week with `mode = on` was tried in the database, not yet over HTTP. An exact Undo removes the classes it made; dates written from them must go too. `scheduler.data_version` is not moved yet. A later change of the class length in Settings leaves the saved classes as they are.
- **L4d3:** until then a student who leaves or takes a break keeps the rows. Such a place is no problem for other changes of the class, because it was there before.

## 18. The buttons in the tab (L4b, 2027-01-02; on the branch)

The saved week is changed below the heatmap, where its classes stand. Nothing in the page decides what fits: each change of the form is checked by the server (section 17), and the page says the answer in words.

| File (`web/src/features/weeklyPlan/`) | What |
|---|---|
| `changeLogic.ts` | every decision without React: form -> change, what can be chosen, problems as lines, who may save, the numbers after it, a newer proposal |
| `useWeekChange.ts` | one open form at a time: check, save, ON / OFF, Undo, take over |
| `ChangeBox.tsx` | the form in the class card, with the check and the field for the reason |
| `LastChanges.tsx` | the third view: the newest 30 changes, each with Undo (`GET /api/weekly-plan/changes`) |
| Tests | `web/server/lib/weeklyChangePage.test.ts`, `weeklyChangeRoutes.test.ts`, `weeklyPlanPage.test.ts` |

**What a person sees**

- **Without a saved week** the tab shows the proposal as before, with "Use as the fixed week". After it: "Your fixed week", with buttons. A newer proposal beside it is one line that says what it would bring; "Look at it" shows it without buttons (`w_plan=new`), "Replace the fixed week" asks first.
- **Buttons of a class:** Add student, Change time or coach, Delete class. **Of a student in it:** Weeks, Move, Delete, and the switch ON / OFF. Above the list: Add a class (a box or a day), Add a time (a student). Under "Not covered": Add a time, and "Use this time" at a proposed second coach.
- **The form opens in the card it is about,** a new time above the cards. One form at a time; choosing another box, view or student closes it.
- **The check runs by itself** 0.3 seconds after the last choice: the classes afterwards, classes a month before and after, the covered number, what speaks against it. Red = nobody may, Save stays off. Yellow = an Admin may, with one reason for all of them. Grey = only to know, also a third coach and more classes with the second coach than Settings say (section 15).
- **OFF and ON are saved at once,** with Undo in the message. When something speaks against ON, its form opens.
- **A full week:** one more time only in the place of another one; the form asks which. Switching ON is refused then; the way is "Add a time".

**Rules for whoever changes this**

- `seen` is taken when the form opens, and renewed only by "Look again". The week on the screen loads again by itself; taking `seen` from there would hide that somebody else changed the class.
- **"Look again" puts the form on the newest week** (`rebind`): a changed time has another id, so it is found again by class and student. What the person chose stays; what they left alone becomes what it is now, so nobody's change is taken back unasked. Gone, or switched the other way: the form says so and cannot be saved.
- **ON is only looked at first** and saved when nothing speaks against it: a refused save is a line in the audit log and a message on every Admin's screen.
- **`reload()` of `useWeeklyPlan` waits for the newest load:** the change counters start one at the same moment, and only the newest one is shown.
- A list never moves under the finger: a class that is switched off completely stays in its place.
- Nothing that saves is ever repeated by itself. Is the connection lost while saving, the page says that it does not know, and loads the week.
- **An answer belongs to the form it was asked for** (`form`, another number for each form): is that form closed or another one open meanwhile, a message says what came of it, and the open form stays as it is. "Look again" works on what the form holds when the week has loaded, and never brings back a form that was closed.
- What was chosen is never thrown away by somebody else's change or by a filter, also not when the class, the row or the marked student is gone: the form then stands above the rows or the cards (`LooseBox`). Only exception: somebody takes the whole fixed week back; then there is nothing left to change.
- The keyboard goes into the form when it opens: the first field, or Cancel when there is nothing to fill in.
- A class in which everybody is switched off has no number in the heatmap, but keeps its row and stands in the details of its box, so it can be switched on again.
- **No `new_key`** (planned in section 10 for taking over single proposals): a proposed second coach only fills in the form, and the person chooses the class or a new one. So there is nothing to guess.
- **The tab keeps its own repeats** (`repeatIn`): the shared check (`lib/missedReloads.ts`) repeats only what a counter started, not the first load and not the search.

Not here: the marks "Coach needed" and "Needs a new time" from today's data for a coach who stopped or a time that no longer fits, and a mark for a break in the class rows (L4d3); own coach's batches first in the list of classes (section 14, L4d1); the switch for one date (L4d), the list of real dates (L4c1), the free times of a student (L4v).

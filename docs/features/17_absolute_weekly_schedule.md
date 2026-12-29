# 17 · Absolute Weekly Schedule: the design to build

Status 2026-12-29: **allowed by Bathri ("all 18 accepted , and Build B also"), nothing of it is built.** The building steps, Action Center and live updates are in `ABSOLUTE_WEEKLY_SCHEDULE.md` (main folder).
The rules, the reasons and Bathri's two design texts word for word are in `docs/PLAN_absolute_weekly_schedule_2026-12-29.md` ("the plan file"): rules 5.2, example month 5.3, points for the builder 5.8, ten answers 7.1, 18 accepted defaults 7.3, order 8.
Marks: **[Bathri]** asked for by them, **[mine]** my proposal, they see it in the sample page of step L1 before it is built.

## 1. What Bathri asked for on 2026-12-29 (word for word)

> i need a Absolute weekvschedule as a drawer and also when we click the any part it will show below we can change. […] the bsolute weekvschedule should look like Heatmap visualization with i already told you the structure rows must be the time(slots) - columns is a days of 7. this should be customizable too. even some academies set their per slot may 1.30hrs or 2 hours that time too, it should work properly.  everything is customizable and i told you we can see the heatmap as a only either I or S or G and also it shows the full week numbers, day numbers, covered all students with schedule based on the monthly quota for a one absolute perfect contribution.

## 2. The drawer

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
- A class is drawn over all rows it covers and **counted once**, in the row where it starts. Two lengths in one academy (Individual 60, Group 120 minutes) work together. Different hours on different days: one common list of rows, closed cells hatched.
- Clashes are checked by minutes (from, to), not by the row.
- Row size on the screen can be chosen: as the academy's step (standard), 30 min, 1 h, 1 h 30, 2 h. It changes only the view. A class that starts between two rows is counted in the row that contains its start.
- Start times can be at most 120 minutes apart today, a class can be 180 minutes long. For an academy with 3-hour classes back to back the limit of the step must go to 180 too (small migration, step L2).
- **Found by a search, not tried:** five places in the engine take 60 minutes when only a start time is given: `coach_availability_service.py:37`, `:137`; `time_utils.py:66`; `outputs/attention_issues.py:546`; `outputs/coach_ics.py:24` (the calendar file always says one hour). Check and correct them in L2, with a test for 90 and 120 minutes. The golden snapshot must stay identical.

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
- [ ] Drawer from Action Center and from the Absolute Schedule / student pages
- [ ] Heatmap: time slots × seven days, batch type colours, any filter mix, own types
- [ ] Slots of 30, 60, 90, 120 and 180 minutes, mixed lengths, different hours per day
- [ ] Week, day, row and month numbers, live with the filter
- [ ] Covered 49 / 50, the missing one in Action Center
- [ ] Click a part, change it below, preview with dates, Undo, audit row
- [ ] Switch "Absolute schedule" in Add class, Action Center, Change, Move student, Reschedule of students
- [ ] Months follow the week by themselves, no Build, no Publish; the past never changes
- [ ] Joiners, breaks, holidays, a coach who leaves, new number, 5th Sunday (7.3)
- [ ] Four attendance numbers: Present, Absent, Compensation, Overall
- [ ] A coach and a family cannot read or change what is not theirs (security test)
- [ ] Phone 390 wide, tablet 768, light and dark, keyboard, screen reader names for each cell
- [ ] Empty academy, loading, error; an academy with 200 students stays quick

## 8. The tables (step L1, 2026-12-29)

Code name `weekly_plan`, because "absolute" already means the saved month of the engine. All tables are in `public`, row security on, **no policy and no grant for signed-in users**: only the server and database functions reach them. Weekday numbers are those of `availability`: 0 = Monday … 6 = Sunday.

**How to read it:** a *weekly class* is the thing itself and never changes its number. Its *terms* say when and with whom it runs, from which day to which day. A *weekly time* is one student's place in it. So a change never overwrites the past; it ends one row and starts another.

| Table | One row is | Columns that matter |
|---|---|---|
| `weekly_classes` | a class that repeats | `id`, `kind` (`regular`, `tournament`), `batch_type` (always there for a regular class; **empty for a tournament**, because one tournament holds students of several types, `engine/tournaments.py:470`), `batch_id` (text, `scheduler.batches`, may be empty, no foreign key: that table belongs to the engine), `source` (`proposal`, `excel`, `person`, `app`), `revision` |
| `weekly_class_terms` | how it runs in a period | `class_id`, `weekday`, `start_time`, `minutes` (30 to 180), `coach_id` (empty = "Coach needed" **for a regular class only**; a tournament has none here and is never "Coach needed"), `level_from`, `level_to`, `valid_from`, `valid_to` (last day, empty = no end) |
| `weekly_times` | one student's place | `class_id`, `student_id`, `weeks` (1 to 15: 1st = 1, 2nd = 2, 3rd = 4, 4th = 8, added up), `valid_from`, `valid_to`, `ended_as` (`off`, `paused`, `moved`, `weeks`, `left`, `deleted`), `previous_id` |
| `weekly_choices` | a decision the maker took once | `class_id`, `class_date`, `what` (`tournament_coach`, `other_date`, `student_date`), `student_id` (only for `student_date`: one student, for example into another class on the 5th date or in a week without a tick), `coach_id`, `target_class_id`, `new_date`, `new_start`, `reason`, `withdrawn_at` |
| `weekly_months` | a month that was written | `month`, `plan_revision`, `written_at`, `state` (`ok`, `failed`), `message`, `report` (only counts, never a student: the problems themselves are cards in Action Center) |
| `weekly_proposals` | one search for the whole academy | `made_at`, `input_hash`, `state` (`ok`, `failed`), `message`, `plan` (classes and students, **only ids, never a name**), `summary` (the numbers), `accepted_at`. A proposal is one JSON value, not rows: nobody changes a part of it, and L6 turns the accepted one into rows. Only the newest ten are kept |
| `weekly_plan_state` | one row only | `mode` (`proposal`, `on`), `on_from`, `revision` |

**Rules the database keeps itself**
- **Nothing overlaps, checked for the days of the period,** not only for rows without an end (a row may end on 31 January while the next one starts on 1 February): the terms of one class; the places of one student in one class; a student's classes on one weekday (one class a day). Checked by the writing function under locks, always in this order: students (sorted by id), then classes (sorted by id). A unique index alone cannot do this.
- **A change on the day a row starts** (or before it starts) empties that row: `valid_to = valid_from - 1`. So `valid_to >= valid_from - 1` is the check of the table, an empty row is history only, and everything that reads by date leaves it out by itself.
- The weeks of one student are never more than the monthly number, `app_private.monthly_count` (rule 3), **checked only when the week is written.** When the number goes down later (12 becomes 8), the week stays as it is and shows "12 of 8". Seats are counted **for each of the 4 weeks**, never by adding weights.
- **Two people:** a change carries the `revision` of each **class** it touches, and the student's row is locked. Older revision: "The week has changed, look again" (409), nothing is saved. The revision of the whole plan is never compared, so two Admins with different students and classes do not stop each other (plan 5.7); it only tells the maker that something changed.
- Every writing function writes the audit row in the same transaction and moves the counters: `weekly_plan` always (new, one row in `live_counters`, one key in `live_version()`; the same one system), and the schedule's own `scheduler.data_version` only when the real week changes (L4). **A proposal moves only `weekly_plan`:** the schedule's version makes the engine drop all its caches.

**When something is deleted**
- *Force delete of a student:* their `weekly_times` and `weekly_choices` go, and every proposal that names them (it is worked out again). *Of a coach, also when only the coaching goes and the account stays:* the class stays, its `coach_id` becomes empty ("Coach needed"); proposals that name the coach go.
- *Clear all data:* all of these tables are emptied, and the one row of `weekly_plan_state` goes back to `proposal`.
- The bodies of these functions are taken from the database after **all** migrations (`pg_get_functiondef`), never copied from an older file: later files changed them.

**Why terms and not a new class for every change.** The key of a date is `wk:<class id>:<date>`. When only the coach or the start changes, the key stays, so leave notices, absences and one-time changes for that date stay attached. When the weekday changes, the dates are others, so the keys are others by themselves.

**ON / OFF.** OFF ends the student's row (`ended_as = off`); the seat is free from that day. The list still shows it, switched off. ON makes a **new** row when the place is free (`previous_id` points back). Delete marks it `deleted`, and it leaves the list. A break ends it as `paused`. So there is no second state to keep right beside the dates.

**Marks are worked out, not stored.** "Needs a new time" and "Coach needed" come from today's data each time the plan is read (level, type, availability, coach's state and hours). A stored mark could be wrong after a change nobody thought of.

## 9. Section 5.8 of the plan file, points 1 to 3: settled

1. **One writer for each date.** "Every week from now on" writes only the weekly tables. "Only this date" writes only a one-time change, as today. Dates are written by the maker alone. The preview before saving is a trial run of the maker with the change put in, so what the Admin reads is what will be written. Undo writes the weekly tables back (new rows, from today on) and the maker runs again.
   A one-time change that empties a class for one date means "nobody comes on this date", not "delete this key": a student who joins the class later gets that date again. This has a test of its own.
2. **Visible and frozen.** Visible: the month has a row in `weekly_months` with `ok`; everything that asks "is it published?" keeps its answer, because the month's state stays `locked`. Frozen: one function, `app_private.class_date_frozen(session)`: the date is before today, or the class has started, or attendance was given or waits. `publish_class_sessions` leaves frozen rows alone when the maker calls it. An Admin's correction of a past class keeps its own way with a reason (Q135).
3. **Choices are stored** in `weekly_choices`. A class on another date has the key `wk:<class id>:<first date>:r`, so it names the date it stands for, and both count once. When the holiday is taken back: the choice is withdrawn if its new date is still ahead; if that class was already held, the first date does not come back.
   A month = weekly tables + choices + one-time changes + calendar (holidays, leave, breaks). It can be thrown away and made again with the same result; that is a test.

## 10. How the parts talk to each other

```
 Settings, students, coaches ──► search (engine) ──► weekly_proposals ──► drawer (L2, only to look at)
                                                          │ accepted (L6)
                                                          ▼
 Admin's change ──► check + trial run ──► weekly_classes / terms / times ──► maker (engine) ──► saved month
                                                          │                      │                 │
                                                     audit, counter        weekly_choices     publishMonth ──► class_sessions
                                                                                 │                             (coaches, families)
                                                                       problems ──► Action Center
```

- **The engine reads** the week through one view, `scheduler.weekly_plan` (only to read), like its other settings. Its login may call no function in `app_private`, so the view uses none.
- **Which days the search plans:** a made-up period of 28 days, 4 of each weekday, starting on the academy's first day of the week, **without** holidays, leave, breaks, past days or a 5th weekday: they belong to a month, not to the week. Students on a break, not started before the end of the next month, or who left are not in it. Tournaments first (each eligible student one Sunday time = 4), then the regular classes for the rest of the number.
- **How it searches:** `build_month_model` and `solve_month_model` (`engine_v2/solver/`) already give each student whole weekly times (weekday, start, coach). The search reads that answer and never calls `place.py`, which puts classes on odd dates; so today's Build is not touched. In 28 neutral days one weekly time is exactly 4 classes.
- **A number that is no multiple of 4** (10 = 4 + 4 + 2): the last time takes a whole seat and is stored with fewer weeks (1st and 3rd; 1st; 1st to 3rd). It can never overfill a class. How many students need this is only counting: monthly number without the tournaments, not divisible by 4.
- **Second coach:** a second run, only for the students who are still short, tells which whole time with one other coach would complete them. It is stored as "possible with a second coach", never as part of the week.
- **The search** is a job of the engine (`/api/weekly-plan/search`, the same queue as a Build). It saves nothing in the engine; the server stores the answer as a proposal.
- **The numbers** (cell, day, row, week, month, 49 / 50) are worked out by one file, `web/shared/weeklyPlan.ts`, used by the page and by the tests. The engine returns only classes and students.
- **A proposal that is no longer up to date** is shown with that sentence, and is searched again by itself when an Admin opens the drawer. `input_hash` is made from the real inputs only (students: number, level, type, times, state; coaches: state, hours, levels; the settings the search reads), never from a version number. **One search at a time; for the same `input_hash` never a second automatic one, also not after a failure** (then the page shows the message and "Search again"). Otherwise the drawer, which follows the counter, would start the search again and again.

| Route | Who | What |
|---|---|---|
| `GET /api/weekly-plan` | Admin, Super Admin | the week (or the proposal), the settings it needs, who is not covered. No contact data |
| `POST /api/weekly-plan/search` | Admin, Super Admin | search again |
| `POST /api/weekly-plan/preview`, `/apply` (L4) | Admin, Super Admin | the check with the list of dates; save; Undo as every change set |
| coaches, families | | no route to the plan. They see their own classes as today |

## 11. The rows of the heatmap, exactly

1. Start times of every weekday in use = `opens + n × step` as long as a class of the academy's length still fits before `closes`; plus the tournament starts of Sunday. The rows are all of them together, sorted.
2. "Row size" chosen by the person: rows every 30, 60, 90 or 120 minutes, counted from the opening time of each block (morning, evening).
3. A class belongs to the last row that starts at or before its own start, when that row reaches so far. Otherwise it gets a row of its own with the mark "outside opening hours".
4. A class longer than its row shows a thin tail in the next rows. The tail is no number and is not counted.
5. A cell is *closed* (hatched) when no window of that weekday covers the row, *empty* when it is open without a class.
6. Month number of a class = how many of the four weeks at least one of its students comes. A tournament counts the same way.
   **Tournaments and the type filter:** a tournament is one class for all types. It is counted once when at least one student of a chosen type plays, and its students are counted by their own type. Its strip has a neutral colour and the letter T, not the colour of a type.
7. **Covered:** the weeks of a student's places, without those marked "needs a new time" or "Coach needed", add up exactly to the monthly number. Students on a break are left out of both numbers. A student with more than the number is not covered either ("14 of 12"). A tournament has no coach here and still counts.
8. **Weekdays:** 0 = Monday in the tables, 0 = Sunday in JavaScript. They are turned into each other in one place only, `web/shared/weeklyPlan.ts`.
9. "Covered" is worked out in that one file too, also for the server (Today, Action Center). The database only checks the upper limit when it writes; the engine does not work it out at all.

## 12. What is left open by this design, on purpose

- Halves are stored and shown from the first day. Whether an Admin can choose them in L4 or later depends on the count of L2 (plan 5.8, point 6).
- OFF for a whole batch: later (answer 6). The tables need no change for it.
- The old Build stays as it is until L6 and reads none of these tables.

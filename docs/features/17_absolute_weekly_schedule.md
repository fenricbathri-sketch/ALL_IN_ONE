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

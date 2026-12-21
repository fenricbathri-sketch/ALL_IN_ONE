# Start from Excel, own class count per student, vacant batches, badge: what I understood

Written 2026-12-21 for the owner's approval. All questions answered the same day (section 8). **All five steps are built (2026-12-21), step 1 with the tick box the owner added.** Where it is: Settings → Master data import → *Start from one Excel*; the questions are cards in the Action Center. Sample file: `docs/samples/Academy_Excel_Sample.xlsx`.

## 1. The whole idea in one picture

```
EMPTY ACADEMY
     |
     v
 Upload one Excel  --->  CHECK (nothing saved yet): "10 students, 3 coaches, 44 classes, 1 question"
 (students, coaches,         |
  schedule)                  | admin presses Save
                             v
      +----------------------+----------------------+
      v                      v                      v
 Students page          Coaches page           Schedule pages
 made by itself         made by itself         same as the Excel
      |                      |                      |
      +----------+-----------+                      v
                 v                         next months: same day, time, coach
   ACTION CENTER: what was not clear
   (name, level, free times missing)       new student later -> the engine finds the best place
```

## 2. Each idea: today and after

| # | Your idea | Today (checked in the code) | After |
|---|---|---|---|
| 1 | The red 99+ must go away | **Likely cause, to be confirmed on a read-only copy first:** the badge counts plain notes too, always for the *current* month (December), and from an older list than the Action Center page shows. So the page can look empty while the badge says 99+. | The badge counts exactly the open problems on the Action Center page, for the month you work on. Solve one: the number goes down. All solved: no badge. |
| 2 | Vacant batches must say who can go there | Suggestions exist, but only for a student who is short of classes **and** fits the batch's type, level and own times. Nobody fits: the card is empty and does not say why. | Every card shows which student who is short of classes can be added, best first. If nobody fits, it says why (for example: no Level 3 student is short of classes). |
| 3 | A student can have their own monthly count | Not possible. The student page only shows the academy's number (a batch type can have its own). | An optional box on the student page. |
| 4 | Excel makes the students and coaches | Two separate uploads. The schedule upload does not add new students, and it refuses the file when a coach is unknown. | One file does it all. |
| 5 | Unclear names go to the Action Center | An unknown coach stops the whole file. A new student is only a note. | Small / capital letters never matter. Anything unclear becomes a question card. |
| 6 | A sample file for new academies | A blank template only. | A filled sample with rules, and a Download button. |

**Found while testing the sample (a real fault):** when the file has the Students sheet first, today's schedule upload reads the wrong
sheet, finds 3 classes instead of 44, and gives **no error**. The new upload must find the right sheet, or stop and say so.

## 3. The class count: which number wins

```
Number on the student's page?   -- yes -->  use it
        | empty
        v
Number on the batch type?       -- yes -->  use it      (Settings, exists today)
        | empty
        v
The academy's number                                     (Settings, exists today)
```

Technical note: Attendance already has a count per student **per month** (`monthly_quotas`, `set_monthly_quota`), set by hand, but the
engine does not read it (`scheduler.students` uses batch type, then academy). Both must show the same number after this. This changes
the older decision "no per-student quota column" (`docs/ARCHITECTURE_PLAN.md`): add it to `docs/DECISIONS.md` when built.

## 4. A name in the Excel (owner 2026-12-21: people with the same name are different people)

```
1. Same ID, and the name fits                    -->  same person
   Same ID, but a very different name            -->  question card
2. No ID: same name + same date of birth         -->  same person
3. No ID: same name, different date of birth     -->  two different people
4. Same name, no ID and no date of birth         -->  question card. It shows level, batch, class time and coach
                                                      of both, so the admin can see who is who
5. Name only close ("ARUN K" / "ARUN KUMAR")     -->  question card, never guessed
6. Not known at all                              -->  new student / new coach is made
```

- Capitals and extra spaces never matter. The same rules work for coaches (date of birth + designation).
- Level, batch, time and coach only **help** the admin decide: they can change every month, a date of birth cannot.
- When a name is there twice in one file, both need an ID, because the Schedule sheet finds the student by name and ID.
- Designation (Coach, Admin + Coach) is information. An Excel never gives login rights: only the Super Admin does, in the app.
- Date of birth is private: it goes to the existing contact data (staff only). Coaches never see it.

## 5. The Excel file

Four sheets: **How to fill**, **1 Students**, **2 Coaches**, **3 Schedule**. The sample has 10 made-up students (2 in each of Levels 1–5),
3 coaches and 44 classes in February 2027. Every person has a date of birth, coaches have a designation, and two students have the
same name on purpose (ARUN DEMO, DEMO01 and DEMO07). Checked by script: names, IDs, levels and counts agree on all sheets. Two students show a different monthly count (12 and 4); the others are empty.

- *Download sample* gives the same file for the next month, with the academy's own levels and batch types.
- Level, batch type and monthly count are written **once**, on the Students sheet, so two sheets can never disagree.
- Schedule: one row per student; under each date the class time and the coach. The same date, time and coach = the same class.
- Free times (students and coaches) are used for make-up classes, not to change the schedule in the Excel.
- No phone numbers, parents or fees in the Excel. The admin adds them later on the student page.

## 6. Rules I will follow unless the owner says no

1. Nothing is saved until the admin has seen the check result and presses Save. The upload is written in the audit log, and only Admins
   can do it.
2. The Excel schedule is kept exactly. If it breaks an engine rule (a coach in two classes at one time), the class stays and a
   question card is shown.
3. An empty student ID gets a new one.
4. A student without free times gets a card "add free times", because make-ups need them.

5. A student who is short only because of their own days (January has 14) cannot be fixed by the admin alone. The admin can press
   "Family has no other day"; the card closes and leaves the badge.
6. Clevermate stays one academy per project; another academy gets its own empty copy.

## 7. Build order

1. Badge (small), vacant batches and the tick box (built). 2. Own count per student (needs a database change). 3. One Excel upload with the check.
4. Question cards. 5. Sample download button. Each step: tests, then the owner's OK before the push.

## 8. Questions to the owner (2026-12-21, all answered: ready to build)

1. ~~Are the five coach pairs one person each, or two?~~ **Answered 2026-12-21: all different people.** Tell people apart by designation, date of
   birth, level, batch, time and coach (section 4).
2. **Answered: the student's own number stays until the admin changes it.** 10 on the page = 10 classes every month. Changed to 8 = 8.
   Box emptied = the number in Settings again.
3. **Answered: no moves.** Vacant batches suggest only students who do not have their full monthly count yet: the same students as the
   missing-class cards in the Action Center. A student with all their classes is never suggested.
4. **Added by the owner: all data comes from the admin, and one coach may teach several levels.** The upload reads every level a coach
   teaches in the Schedule sheet and adds it to that coach's levels, also when the Coaches sheet does not list it. The check screen shows
   it ("COACH ANAND: Level 2 added from the schedule") before Save.

Default for a changed number (no question needed): a month that is not built yet uses it at once; a month that is already built changes
at its next Build. Classes that already took place are never removed.

## 9. What was decided while building (steps 3 to 5)

- **Publish after saving** is ticked by default. Why: coaches only see a published month, the next month follows the latest published one,
  and a draft would be replaced by the next Build. The admin can switch it off.
- A new coach gets an account with role Coach and a random password that nobody sees. They can sign in after an Admin resets the password.
- A coach who is only in the Schedule sheet is made too, with a note. A name close to one on the Coaches sheet stops the upload (a typing error).
- Free times outside the opening hours are cut to them (4 PM - 8 PM becomes 5 PM - 8 PM when the academy opens at 5), and the check says so.
- A student in the Schedule sheet must be on the Students sheet. A past student stops the upload: bring them back in the app first.
- An empty box never deletes what the app knows. A date of birth is only filled in where it is missing.
- A question can be answered on the check screen or later. The classes of that person wait and go into the month with the answer.
- If the engine is away during Save, the people are saved and a card "not in the schedule yet" offers *Try again*.
- Coaches follow the same rule as students: same name but no date of birth to compare is a question, never a guess.
- A newer Excel for the same month replaces the older one; the open questions of the older one are closed.
- A free-time box that cannot be read keeps what the app had for that day, and the check says so.

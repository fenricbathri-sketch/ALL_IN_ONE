# Use every coach — what I understood (for the owner's approval)

Written 2026-12-20. Nothing is built yet. After your OK I build, then hand the checks to Gemini in an md file.

## 1. What you see

- January 2027 was built: 27 of 40 students have all their classes. 13 students are missing classes (Level 1, 2, 3 and 6), 49 classes in all.
- 14 coaches, but only 12 have classes. **Aravind and Madan have none**, even after you gave Aravind Level 1, 2 and 6.
- Most coaches from Jothi down the line are below 20 % busy.
- The Action Center shows each of these students as a problem, **with no suggestions**.

## 2. Your rule, as I understand it

- The **priority line** only says who is asked **first**. It is never a limit.
- When the top coaches are busy or cannot help, the engine keeps going **down the line to the end**. Any coach listed for that level may take the student. The engine picks whoever suits best: the student's level, a time the student can come, and room in the coach's hours.
- Coaches at the bottom of the line are normal coaches. They must take students whenever they are needed.
- The Action Center must always offer choices for every problem: the student's own coach first, then other coaches, best first.
- A new student goes straight into the Action Center and gets classes from these suggestions.

## 3. What I found in January's data (measured today, read-only, counts only)

- **These 13 students already have a class on every day they can come. A student never gets 2 classes on one day. So no coach can add more** — not Aravind, not anyone.
  - Example: a Level 1 student gave Monday and Tuesday. January has 8 such days. The student has 8 classes and needs 12.
  - Level 6: two students gave Saturday and Sunday (10 days, 10 classes, need 12). One gave Sunday only (5 days, 5 classes, need 12).
- Each of the 13 has **one** coach, so the "never a third coach" rule did not stop anybody.
- Aravind is set up correctly: normal (not "Last resort"), Mon–Sat 5–9 pm, Level 1 (2nd in line), Level 2 (3rd), Level 6 (3rd). Madan is normal, all 10 levels, near the end of every line.
- **Why Aravind and Madan got nothing:** old students kept their December coach and times (your rule of 13 Dec: changing the line never moves existing classes). There were no new students. So the engine never needed the last coaches.
- Coaches have about 1,400 free class times a month. Students need about 480 classes. Even used well, coaches are only about one-third busy.

## 4. Your answers (2026-12-20)

| Question | Your answer |
|---|---|
| A. A student's own days are full: how to give the missing classes? | **Suggest, admin decides.** The engine does not break the student's days by itself. |
| B. May a rebuild move existing students to less busy coaches? | **No.** Only new students and missing classes go down the line. |
| C. Show options that bend a rule? | **Yes, with a warning**, after the normal options. Nothing happens without a click. |
| D. How many suggestions? | **Up to 15: up to 6 with the student's own coach first, then up to 9 with other coaches, best first.** |

## 5. What I will build

1. **Engine check:** a test that a new student, whose top coaches cannot take them, gets a coach from the end of the line (Aravind or Madan). If the test fails, I fix the engine until it passes.
2. **Action Center:** for every problem, up to 15 suggestions in the order of answer D. Each shows the date, time, coach and seats.
   - Options that keep every rule come first.
   - Then options that bend a rule, each with a warning naming the rule: "second class that day", "a day the student did not pick (ask the family)".
   - If no option exists at all, the problem says exactly why, for example "Mon and Tue are full: 8 of 12 classes possible".
3. **Coach work page:** no change. Its % rises when lower coaches get students.

**What this means for January:** after this, the 13 students see suggestions such as "Aravind, Wednesday 6 pm (a day the student did not pick)". Aravind and Madan get January classes only when you click such a suggestion, or when new students are placed.

## 6. How it will be tested

Tests in the engine, then a check on one copy of the real data (deleted afterwards, as last time). Then an md file for Gemini with the page checks and a short report table. Then one push with everything, including the delete fixes that are still waiting.

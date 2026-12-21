# Coach balance and Action Center suggestions: what was wrong, what changed, what comes next

Written 2026-12-21 for the owner. Built on the same day under your words "I give you the full power to fix this".

## 1. What you asked

1. January 2027 is built and good, but four coaches are under 20 % busy (Bathri, Pavithra, Madan, Jothi), although Bathri,
   Pavithra and Madan can teach any level. Why, and fix it.
2. Every Action Center problem must show up to 15 suggestions: up to 6 with the student's own coach, the rest with other coaches
   at their free times. You did not see them.
3. Explain it in simple words, then give a roadmap.

## 2. Why some coaches had so few classes

- The engine gives new classes in **waves**. Before this fix, the first wave was only "every coach gets 5 classes". The next wave
  starts at 80 % busy.
- Your students need about a quarter of all the coaches' free class times. So **no coach ever gets near 80 %**. After the first
  wave, everybody was in the same wave, and inside one wave the **priority line** decides. So the coaches at the top of the line
  took every later class.
- Result in January: the coaches at the end of the lines kept one student each (about 5–8 % busy), while two coaches had 46 %.
- This was not a mistake in placing students. The rule itself was too weak for a quiet month.

## 3. What changed

- **Every coach first gets their share: 20 % of their class times** (or their monthly minimum from Settings → coach, when that
  is more), before anybody gets more. After that the priority line decides, as before.
- **Students come first.** In a very busy academy, giving every coach their share early can cost students classes. So when a
  build leaves a student short of what they could get, the engine also works out a second answer without the share pushing
  coaches. It keeps whichever answer gives the students more classes. In a tie it keeps the balanced one.
- **Suggestions for every problem.** One student came only on Sundays at a time when no coach works. That student had no
  suggestions at all. Now every card ends with a last group: the coaches' free times on other days and times, each marked "did
  not pick this time: ask the family first". Nothing is applied without you.

## 4. What it did (measured; your live data was only read, never changed)

**Your January (a read-only copy, rebuilt with the new engine):**

| | before | after |
|---|---|---|
| Least busy coach | 7 % | 19 % |
| Busiest coach | 46 % | 35 % |
| Classes with only one student | 221 | 205 |
| Students short of classes | 14 | 14 (the same students) |

The share is a goal, not a guarantee: a coach takes whole students, not single classes, so 19 % is as close as January gets.
(In the draft you see now, the lowest is 5 %; rebuilding that same month with the old engine gave 7 %.)

The 14 short students are short because of **their own days**: they already have a class on every day they can come, and a
student never gets two classes on one day.

**Made-up test academies** (they are much busier than yours; "fully placed" = every class, "missing" = classes still owed):

| Test academy | fully placed before → after | classes missing before → after |
|---|---|---|
| Main (90 students) | 69 → 67 | 82 → 67 |
| Mornings | 45 → 44 | 28 → 26 |
| Mixed levels | 42 → 45 | 55 → 48 |
| Groups | 36 → 35 | 99 → 97 |
| Weekdays only | 24 → 24 | 138 → 138 |

**Fewer classes are missing** in four of the five test academies, and the fifth did not change. In three of them one or two
students fewer have every single class.
In the main quality check (100 made-up students), 1,019 classes are placed instead of 949, but one student more gets no class at all
(3 → 4). That is the price of spreading the work. Your own January loses nothing.

**Suggestions:** on the copy of January, 13 of the 14 problem cards had 15 suggestions (6 with the own coach, 9 with others),
and the Sunday-only student now gets 9.

## 5. What you do now

1. **Deploy.** Claude pushes the code when you say yes; Railway then updates the site by itself.
2. **Before rebuilding, look at Schedule → Changes.** 30 classes added with "Fix all safe ones" are still active (Roashan,
   Roashan_COACH, Bathri and Madan, Levels 9–10). You have two choices:
   - **Keep them** (the safe choice): do nothing. They stay, unless one clashes with the new plan.
   - **Spread them too**: undo them first. The rebuild then plans those students again. This choice was not measured, so check
     the Action Center afterwards for students who are missing classes.
3. **Rebuild January** (Schedule → Build). The January draft keeps the old spread until it is rebuilt.
4. If a problem card still shows no suggestions after that, send a screenshot and the student's code.

## 6. One question for you

Are these the same person, each with two coach rows? **Harish / HARISH_COACH, Jothi / JOTHI_COACH, Roashan / ROASHAN_COACH,
Kirthiga / KIRTHI_COACH, Mouli / MOULIKA_COACH.** If yes, each person's real load is the two rows added up, and the rows should
become one (a separate step, only with your OK). You can rebuild
January before answering; the percentages above count each row as its own coach. Question 121 in `docs/OPEN_QUESTIONS.md`.

## 7. Roadmap

- **Now (this fix):** every coach's first share of 20 %. Then the priority line, with students first in a busy month.
  Suggestions for every problem, with "time not picked" as the last group.
- **A lever you already have:** raise one coach's monthly minimum (Settings → coach) to give that coach more classes first.
- **Later, only if you want it:**
  - waves in steps (40 %, then 60 %) for when the academy gets busier;
  - a Settings box for the share (today 20 %);
  - asking families of short students for another day or time. This is the only way the 14 short students can get more classes.
    The suggestions on their cards are exactly these other days and times, so ask the family before you apply one.

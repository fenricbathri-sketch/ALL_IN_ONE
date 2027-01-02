# Run 20 | 2027-01-02
Startup passed at fc050b2 with 5.4 GB available. Both code checks matched, clean tree and no listeners on 3300–3303.

| Command | Exit | Passed | Failed | Skipped | Time | Result |
|---|---|---|---|---|---|---|
| new | 1 | 60 | 1 | 0 | 0m2.849s | failed |
| lint | 0 | - | - | - | 0m4.369s | passed |
| security | 0 | 77 | 0 | - | 0m2.491s | passed |
| unit | 1 | 608 | 1 | 0 | 0m11.677s | failed |
| db1 | 0 | 184 | 0 | 0 | 0m54.874s | passed |
| db2 | 0 | 244 | 0 | 0 | 0m55.709s | passed |
| db3 | 0 | 208 | 0 | 0 | 0m57.990s | passed |
| DB total 184 + 244 + 208 | - | 636 | - | - | - | passed |
| contrast | 0 | - | - | - | 0m1.028s | passed |
| build | 0 | - | - | - | 0m17.845s | passed |

Database passes 184 + 244 + 208 = 636.

## Test failures
### new
~~~
✖ failing tests:

test at server\lib\weeklyChangePage.test.ts:91:1
✖ the start times of a day: the academy’s, and every time at which a class starts already (2.1143ms)
  AssertionError [ERR_ASSERTION]: closed on Sunday, but tournaments are played
  + actual - expected
  
    [
      '09:00',
      '10:00',
      '11:00',
  +   '12:00',
  +   '13:00',
  +   '14:00'
    ]
  
      at TestContext.<anonymous> (C:\Users\Bathrinath\Downloads\Clevermate-test\web\server\lib\weeklyChangePage.test.ts:96:10)
      at Test.runInAsyncScope (node:async_hooks:227:14)
      at Test.run (node:internal/test_runner/test:1325:25)
      at Test.processPendingSubtests (node:internal/test_runner/test:911:18)
      at Test.postRun (node:internal/test_runner/test:1465:19)
      at Test.run (node:internal/test_runner/test:1390:12)
      at async Test.processPendingSubtests (node:internal/test_runner/test:911:7) {
    generatedMessage: false,
    code: 'ERR_ASSERTION',
    actual: [ '09:00', '10:00', '11:00', '12:00', '13:00', '14:00' ],
    expected: [ '09:00', '10:00', '11:00' ],
    operator: 'deepStrictEqual',
    diff: 'simple'
  }
new, exit code: 1
~~~
### unit
~~~
✖ failing tests:

test at server\lib\weeklyChangePage.test.ts:91:1
✖ the start times of a day: the academy’s, and every time at which a class starts already (3.3178ms)
  AssertionError [ERR_ASSERTION]: closed on Sunday, but tournaments are played
  + actual - expected
  
    [
      '09:00',
      '10:00',
      '11:00',
  +   '12:00',
  +   '13:00',
  +   '14:00'
    ]
  
      at TestContext.<anonymous> (C:\Users\Bathrinath\Downloads\Clevermate-test\web\server\lib\weeklyChangePage.test.ts:96:10)
      at Test.runInAsyncScope (node:async_hooks:227:14)
      at Test.run (node:internal/test_runner/test:1325:25)
      at Test.processPendingSubtests (node:internal/test_runner/test:911:18)
      at Test.postRun (node:internal/test_runner/test:1465:19)
      at Test.run (node:internal/test_runner/test:1390:12)
      at async Test.processPendingSubtests (node:internal/test_runner/test:911:7) {
    generatedMessage: false,
    code: 'ERR_ASSERTION',
    actual: [ '09:00', '10:00', '11:00', '12:00', '13:00', '14:00' ],
    expected: [ '09:00', '10:00', '11:00' ],
    operator: 'deepStrictEqual',
    diff: 'simple'
  }
unit, exit code: 1
~~~

## Browser checks


**Row 1 — passed.** Use it → Your fixed week in A and B. B followed in 3.26 s. Monday 06:00 showed Squad ROASHAN, G4, Add student, Change time or coach, Delete class, Weeks, Move, Delete and ON in both.

**Row 2 — passed**

Monday 06:00 G4CMS7002 / every week / 12 of 12 · Check Monday 6:00 AM Squad, ROASHAN, Level 7, 1 of 4 seats /  / G4: 12 → 11 of 12 classes a month · students covered 42 → 41 of 50 /  / It fits. · B 7.92 s · A/B G4CMS7002 / 1st, 2nd and 3rd week / 11 of 12 G4CMS7002 / 1st, 2nd and 3rd week / 11 of 12 · B 9.9 s · Undo G4CMS7002 / every week / 12 of 12 G4CMS7002 / every week / 12 of 12

**Row 3 — passed**

G4 Monday 06:00, Wednesday had no G4 · destination Wednesday 7:00 AM: open, no class ['Wednesday', '7:00 AM', 'A new class', 'Squad', 'ROASHAN'] · Check Wednesday 7:00 AM Squad, ROASHAN, Level 7, 1 of 4 seats /  / Monday 6:00 AM ends: no student is left in this class. /  / G4 is not free on Wednesday at 7:00 AM. / Wednesday at 7:00 AM is outside the times ROASHAN prefers. / Reason* /  / A rule of the academy speaks against it. Your reason is kept with the class and in the audit log. · B 7.89 s · Gone in both, target counts 0 1 1 · New S / Squad / Wednesday 7:00 AM to 8:00 AM / ROASHAN / Level 7 · 1 of 4 seats /  G4CMS7002 / every week / 12 of 12 · New S / Squad / Wednesday 7:00 AM to 8:00 AM / ROASHAN / Level 7 · 1 of 4 seats /  G4CMS7002 / every week / 12 of 12 · B 9.38 s · Undo restored G4 0 0

**Row 4 — passed**

G4 Monday 06:00 ROASHAN · destination Wednesday 7:00 AM: open, no class ['Wednesday', '7:00 AM', 'ROASHAN'] · Check Wednesday 7:00 AM Squad, ROASHAN, Level 7, 1 of 4 seats /  / G4 is not free on Wednesday at 7:00 AM. / Wednesday at 7:00 AM is outside the times ROASHAN prefers. / Reason* /  / A rule of the academy speaks against it. Your reason is kept with the class and in the audit log. · B 7.88 s · Gone in both, target counts 0 1 1 · New S / Squad / Wednesday 7:00 AM to 8:00 AM / ROASHAN / Level 7 · 1 of 4 seats · S Level 7 Batch 1 /  G4CMS7002 / every week / 12 of 12 · New S / Squad / Wednesday 7:00 AM to 8:00 AM / ROASHAN / Level 7 · 1 of 4 seats · S Level 7 Batch 1 /  G4CMS7002 / every week / 12 of 12 · B 9.27 s · Undo restored G4 0 0

**Row 5 — passed**

Initial ['Monday', '6:00 AM', 'ROASHAN'] · G4 ['Monday', '6:00 AM', 'ROASHAN_ASSIST'] · Check Monday 6:00 AM Squad, ROASHAN_ASSIST, Level 7, 1 of 4 seats /  / Monday at 6:00 AM is outside the times ROASHAN_ASSIST prefers. / G4 would have 4 classes a month with a second coach; usual are at most 2. · B 7.84 s · Both show ROASHAN_ASSIST · B 10.06 s · Both ROASHAN

**Row 6 — passed**

Saturday 17:00 G / Group / Saturday 5:00 PM to 6:00 PM / HARISH / Level 2 · 3 of 8 seats · G Level 2 Batch 1 /  B1CMG2001 / every week / 12 of 12 · Check B1: 12 → 8 of 12 classes a month · students covered 42 → 41 of 50 · B 7.85 s · B1 absent, remaining 2 2

**Row 7 — passed**

Corrected Add a class locator before any save. Saturday 17:00 B1 · ['Saturday', '5:00 PM', 'A new class', 'Group', 'ARAVIND_ASSIST', 'No, one more time'] · Check Saturday 5:00 PM Group, ARAVIND_ASSIST, Level 2, 1 of 8 seats /  / B1: 8 → 12 of 12 classes a month · students covered 41 → 42 of 50 /  / ARAVIND_ASSIST is not listed for Level 2. / Saturday at 5:00 PM is outside the times ARAVIND_ASSIST prefers. / B1 would have 4 classes a month with a second coach; usual are at most 3. / Reason* /  / A rule of the academy speaks against it. · B 5.33 s · B1 class sizes 1 1 · B 9.97 s · Next undo Undo: time deleted, Sat 5:00 PM · B 9.56 s · Restored G / Group / Saturday 5:00 PM to 6:00 PM / HARISH / Level 2 · 3 of 8 seats · G Level 2 Batch 1 / Add student / Change time or coach / Delete class / B1CMG2001 / every week / 12 of 12 / Weeks / Move / Delete / ON / Fixed time of B1, Saturday 5:00 PM to 6:00 PM / B3CMG2002 / every week / 12 of 12 / Weeks / Move / Delete / ON / Fixed time of B3, Saturday 5:00 PM to 6:00 PM / B4CMG2003 / every week / 12 of 12 / Weeks / Move / Delete / ON / Fixed time of B4, Saturday 5:00 PM to 6:00 PM 3

**Row 8 — passed**

Not covered ['E1CMI5001', 'E2CMI5002', 'F3CMI6002', 'F4CMI6003', 'G3CMI7002', 'I1CMI9001', 'A2CMS1001', 'B2CMS2001'] · Adding A2 to S Squad Monday 5:00 PM to 6:00 PM KIRTHI Level 1 · 1 of 4 seats · S Level 1 Batch 1  · Check Monday 5:00 PM Squad, KIRTHI, Level 1, 2 of 4 seats /  / A2: 8 → 12 of 12 classes a month · students covered 42 → 43 of 50 /  / A2 would have 2 classes on Monday; the most allowed is 1. / A2 is not free on Monday at 5:00 PM. / Reason* /  / A rule of the academy speaks against it. Your reason is kept with the class and in the audit log. · B 4.34 s · S / Squad / Monday 5:00 PM to 6:00 PM / KIRTHI / Level 1 · 2 of 4 seats · S Level 1 Batch 1 /  2 A2CMS1001 / every week / 12 of 12 · S / Squad / Monday 5:00 PM to 6:00 PM / KIRTHI / Level 1 · 2 of 4 seats · S Level 1 Batch 1 /  2 A2CMS1001 / every week / 12 of 12 · B 9.85 s · Removed in both

**Row 9 — passed**

Delete G / Group / Saturday 5:00 PM to 6:00 PM / HARISH / Level 2 · 3 of 8 seats · G Level 2 Batch 1 / Add student / Change time or coach / Delete class / B1CMG2001 / every week / 12 of 12 / Weeks / Move / Delete / ON / Fixed time of B1, Saturday 5:00 PM to 6:00 PM / B3CMG2002 / every week / 12 of 12 / Weeks / Move / Delete / ON / Fixed time of B3, Saturday 5:00 PM to 6:00 PM / B4CMG2003 / every week / 12 of 12 / Weeks / Move / Delete / ON / Fixed time of B4, Saturday 5:00 PM to 6:00 PM · Check B1: 12 → 8 of 12 classes a month · B3: 12 → 8 of 12 classes a month · B4: 12 → 8 of 12 classes a month · students covered 42 → 39 of 50 · B 7.93 s · Gone 4 3 3 · B 10.05 s · Restored identical coach, students and class A/B True True 4 4

**Row 10 — passed**

Same list True 9 Class deleted, Sat 5:00 PM /  / B1, B3, B4 /  / Jan 2, 7:23 PM, zz Admin / Taken back Jan 2, 7:23 PM, zz Admin /  / Taken back Student added, Mon 5:00 PM /  / A2 /  / Jan 2, 7:22 PM, zz Admin / Taken back Jan 2, 7:22 PM, zz Admin /  / Taken back Class added, Sat 5:00 PM /  / B1 /  / Jan 2, 7:22 PM, zz Admin / Taken back Jan 2, 7:22 PM, zz Admin /  / Taken back Time deleted, Sat 5:00 PM /  / B1 /  / Jan 2, 7:21 PM, zz Admin / Taken back Jan 2, 7:22 PM, zz Admin /  / Taken back Coach changed, Mon 6:00 AM /  / G4 /  / Jan 2, 7:20 PM, zz Admin / Taken back Jan 2, 7:20 PM, zz Admin /  / Taken back Class moved, Mon 6:00 AM → Wed 7:00 AM /  / G4 /  / Jan 2, 7:20 PM, zz Admin / Taken back Jan 2, 7:20 PM, zz Admin /  / Taken back Student moved, Mon 6:00 AM → Wed 7:00 AM /  / G4 /  / Jan 2, 7:19 PM, zz Admin / Taken back Jan 2, 7:19 PM, zz Admin /  / Taken back Weeks changed, Mon 6:00 AM /  / G4 /  / Jan 2, 7:18 PM, zz Admin / Taken back Jan 2, 7:18 PM, zz Admin /  / Taken back Proposal taken over, 91 classes, 50 students /  / Jan 2, 7:18 PM, zz Admin /  / Undo · Check Monday 6:00 AM Squad, ROASHAN, Level 7, 1 of 4 seats /  / G4: 12 → 11 of 12 classes a month · students covered 42 → 41 of 50 /  / It fits. · B 7.36 s · B new Weeks changed, Mon 6:00 AM /  / G4 /  / Jan 2, 7:23 PM, zz Admin /  / Undo · B 9.8 s · Top now Weeks changed, Mon 6:00 AM /  / G4 /  / Jan 2, 7:23 PM, zz Admin / Taken back Jan 2, 7:24 PM, zz Admin /  / Taken back

**Row 11 — passed**

T / Tournament / Sunday 10:00 AM to 11:00 AM / Coach is chosen for each Sunday / 3 players /  ['S\nSquad\nF5CMS6001\nevery week\n12 of 12\nWeeks\nMove\nDelete\nON\nFixed time of F5, Sunday 10:00 AM to 11:00 AM', 'G\nGroup\nF1CMG6001\nevery week\n12 of 12\nWeeks\nMove\nDelete\nON\nFixed time of F1, Sunday 10:00 AM to 11:00 AM'] · 100 ms samples 6 ['true', 'false'] · Off S / Squad / F5CMS6001 / every week / off / Delete / OFF / Fixed time of F5, Sunday 10:00 AM to 11:00 AM Next unchanged True · 100 ms samples 11 ['false', 'true'] · On ['S\nSquad\nF5CMS6001\nevery week\n12 of 12\nWeeks\nMove\nDelete\nON\nFixed time of F5, Sunday 10:00 AM to 11:00 AM', 'G\nGroup\nF1CMG6001\nevery week\n12 of 12\nWeeks\nMove\nDelete\nON\nFixed time of F1, Sunday 10:00 AM to 11:00 AM']

**Row 12 — passed**

Monday 06:00 before 2 [['S Squad Monday 6:00 AM to 7:00 AM ROASHAN Level 7 · 1 of 4 seats · S Level 7 Batch 1 ', 'G4CMS7002'], ['G Group Monday 6:00 AM to 7:00 AM PAVITHRA Level 8 · 1 of 8 seats · G Level 8 Batch 1 ', 'H1CMG8001']] · 100 ms samples 5 ['true', 'false'] · Off 1 [['S Squad Monday 6:00 AM to 7:00 AM ROASHAN Level 7 · 0 of 4 seats · S Level 7 Batch 1 ', 'G4CMS7002'], ['G Group Monday 6:00 AM to 7:00 AM PAVITHRA Level 8 · 1 of 8 seats · G Level 8 Batch 1 ', 'H1CMG8001']] G4CMS7002 / every week / off / Delete / OFF / Fixed time of G4, Monday 6:00 AM to 7:00 AM · 100 ms samples 10 ['false', 'true'] · On 2 [['S Squad Monday 6:00 AM to 7:00 AM ROASHAN Level 7 · 1 of 4 seats · S Level 7 Batch 1 ', 'G4CMS7002'], ['G Group Monday 6:00 AM to 7:00 AM PAVITHRA Level 8 · 1 of 8 seats · G Level 8 Batch 1 ', 'H1CMG8001']] G4CMS7002 / every week / 12 of 12

**Row 13 — passed**

G4 Monday 06:00 to ['Wednesday', '7:00 AM', 'A new class', 'Squad', 'ROASHAN'] [True, True, True, True] zz_test_ agreed · B weeks [True, True, True, False] · Check Monday 6:00 AM Squad, ROASHAN, Level 7, 1 of 4 seats /  / G4: 12 → 11 of 12 classes a month · students covered 42 → 41 of 50 /  / It fits. · A after 5.83 s The week has changed while this was open. What you have chosen is still here. / Look again disabled True reason visible 0 ['Wednesday', '7:00 AM', 'A new class', 'Squad', 'ROASHAN'] · Rechecked ['Wednesday', '7:00 AM', 'A new class', 'Squad', 'ROASHAN'] [True, True, True, False] zz_test_ agreed Wednesday 7:00 AM Squad, ROASHAN, Level 7, 1 of 4 seats /  / Monday 6:00 AM ends: no student is left in this class. /  / G4 is not free on Wednesday at 7:00 AM. / Wednesday at 7:00 AM is outside the times ROASHAN prefers. / Reason* /  / A rule of the academy speaks against it. Your reason is kept with the class and in the audit log. · Check Wednesday 7:00 AM Squad, ROASHAN, Level 7, 1 of 4 seats /  / Monday 6:00 AM ends: no student is left in this class. /  / G4 is not free on Wednesday at 7:00 AM. / Wednesday at 7:00 AM is outside the times ROASHAN prefers. / Reason* /  / A rule of the academy speaks against it. Your reason is kept with the class and in the audit log. · Saved G4CMS7002 / 1st, 2nd and 3rd week / 11 of 12

**Row 14 — passed**

Saturday 17:00 B1 unsaved [True, True, True, False] · Check B1: 12 → 8 of 12 classes a month · students covered 41 → 40 of 50 · A after 7.3 s The week has changed while this was open. What you have chosen is still here. / Look again disabled True reason visible 0 [] · Somebody else has deleted this or switched it on or off meanwhile, so there is nothing left to save here. Close the form and look at the week. True · Closed

**Row 15 — passed**

Saturday 17:00 B3CMG2002 / every week / 12 of 12 · Monday 7:00 AM: open, no class ·  / Individual / Squad / Group / Coach / Choose a coach / ARAVIND / ARAVIND_ASSIST / BATHRI / BATHRI_ASSIST / HARISH / HARISH_ASSIST / JOTHI PRAKASH / JOTHI PRAKASH_ASSIST / KEERTHIGA / KEERTHIGA_ASSIST / KIRTHI / KIRTHI_ASSIST / MATHAN / MATHAN_ASSIST / MOULIKA / MOULIKA_ASSIST / PAVITHRA / PAVITHRA_ASSIST / ROASHAN / ROASHAN_ASSIST / ZZ COACH / The week of this student is full. Which time does the new one replace?* / Choose a time / Monday 6:00 PM, every week / Wednesday 5:00 PM, every week / Saturday 5:00 PM, every week / Weeks of the month / 1st Monday / 2nd Monday / 3rd Monday / 4th Monday / Save / Cancel ['Monday', '7:00 AM', 'A new class', 'Group', 'HARISH', 'Choose a time'] Disabled True · Chosen ['Monday', '7:00 AM', 'A new class', 'Group', 'HARISH', 'Monday 6:00 PM, every week'] · Checked Monday 7:00 AM Group, HARISH, Level 2, 1 of 8 seats /  / Monday 6:00 PM Group, HARISH, Level 2, 3 of 8 seats /  / B3 is not free on Monday at 7:00 AM. / Monday at 7:00 AM is not a start time for B3. / Monday at 7:00 AM is outside the times HARISH prefers. / Reason* /  / A rule of the academy speaks against it. Your reason is kept with the class and in the audit log.

**Row 16 — passed**

{"done":"/__engine","engine":"sleep","trial":"ok","broken":false} · 100 ms samples 5 ['true', 'false'] · Saturday 17:00 B3CMG2002 / every week / off / Delete / OFF / Fixed time of B3, Saturday 5:00 PM to 6:00 PM · B4 ['Wednesday', '7:00 AM', 'A new class', 'Group', 'HARISH'] · The scheduling engine is waking up. The check starts by itself. · {"done":"/__engine","engine":"ok","trial":"ok","broken":false} · Automatic check after 4.99 s Wednesday 7:00 AM Group, HARISH, Level 2, 1 of 8 seats /  / B4 would have 2 classes on Wednesday; the most allowed is 1. / B4 is not free on Wednesday at 7:00 AM. / Wednesday at 7:00 AM is not a start time for B4. / Wednesday at 7:00 AM is outside the times HARISH prefers. / Reason* /  / A rule of the academy speaks against it. Your reason is kept with the class and in the audit log. · Console/HTTP ['503 http://localhost:3300/api/weekly-plan/preview', 'Failed to load resource: the server responded with a status of 503 (Service Unavailable)']

**Row 17 — passed**

Saturday 17:00 B4 B4CMG2003 / every week / 12 of 12 91 class cards · {"done":"/__settings","engine":"ok","trial":"ok","broken":false} · After 7.68 s There is a newer proposal: 50 of 50 students covered, your fixed week has 10. It changes the times of 42 students. B4CMG2003 / every week / 12 of 8 rgb(162, 42, 33) · Grid unchanged A/B True True all cards unchanged True · The newest proposal, only to look at · Proposal cards 2 action buttons 2 S / Squad / Monday 6:00 AM to 7:00 AM / ROASHAN / Level 7 · 1 of 4 seats · S Level 7 Batch 1 / G4CMS7002 / every week / 8 of 8

**Row 18 — passed**

100 ms samples 5 ['true', 'false'] · B4 Saturday 17:00 B4CMG2003 / every week / off / Delete / OFF / Fixed time of B4, Saturday 5:00 PM to 6:00 PM · The fixed week was not saved B4CMG2003 / every week / off / Delete / OFF / Fixed time of B4, Saturday 5:00 PM to 6:00 PM · This is the fixed week now. · Undo in B B4CMG2003 / every week / off / Delete / OFF / Fixed time of B4, Saturday 5:00 PM to 6:00 PM same grid True A B4CMG2003 / every week / off / Delete / OFF / Fixed time of B4, Saturday 5:00 PM to 6:00 PM · Console/HTTP ['409 http://localhost:3300/api/weekly-plan/take-over', 'Failed to load resource: the server responded with a status of 409 (Conflict)']
Row 17 read-only clarification. Buttons in the two proposal cards: [['G4', '', None], ['H1', '', None]]

**Row 19 — passed**

Coach C / L / Clevermate / Today / My workspace / My students / Curriculum / More / Shrink menu / zz Coach / Coach / Password / Sign out / Search / Ctrl K / Back / Page not found /  / This page does not exist or is not available for your account. /  / Go to Today heatmaps 0 Schedule links 0

**Row 20 — passed.** H1 Move from Monday 06:00 to Wednesday 07:00, new Group with PAVITHRA. The warning reported two classes on Wednesday against a limit of one. At 390 × 844 and 768 × 1000 in light and dark the document widths were 390 and 768 respectively, matching each viewport. No measured field or label overflow. Save and Cancel were reachable, and each control was visible after vertical scrolling. No save made. Four pictures in GEMINI_PICTURES_RUN20.

## Anything strange

The same Sunday assertion failed in the focused and full suites. Row 7 needed a script locator correction before saving. Row 8 added A2 alongside A4. Warning reasons used zz_test_ agreed. In row 17 the two buttons counted were student names, not edit controls. The 503 in row 16 and 409 in row 18 occurred during the expected wake and conflict checks. In row 20 the first tall form captures caught the sticky header over Day. I corrected the screenshot position and checked all controls individually by scrolling. The header overlays the top of the tall mobile capture at the new scroll position. The title was readable at the earlier position. The longest observed wait for an edit or Undo in the other window was about 10 seconds.
Stand-in stopped. No listeners on ports 3300–3303 after 30 seconds.

Final git status exited 0 with no output. Verified 20 browser rows, four pictures and a 186804-byte combined log. Temporary folder retained because of the assertion failure.

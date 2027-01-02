# Run 17 | 2027-01-02

Startup passed. Clevermate-forms on forms-no-overwrite at 47d9807, 7.3 GB available. Run 16 log present. Clean working tree, no web .env match, no listeners on the five checked ports.

| Command or check | Exit | Passed | Failed | Skipped | Real time | Result |
|---|---|---|---|---|---|---|
| Golden snapshot | 0 | 4 | 0 | 0 | 2m11.632s | passed |
| Security on stand-in | 1 | 308 | 11 | 9 | 6m17.802s | see the five checks |
| Coach A can change own class | - | - | - | - | - | passed |
| A class changed by somebody else meanwhile is not overwritten | - | - | - | - | - | passed |
| Coach B cannot change Coach A's class | - | - | - | - | - | passed |
| A visitor cannot change a class | - | - | - | - | - | passed |
| A Coach is refused saving a batch (403) | - | - | - | - | - | passed |

## Security log excerpts

~~~
  ✅ Coach A can change own class
  ✅ A class changed by somebody else meanwhile is not overwritten
  ✅ Coach B cannot change Coach A's class
  ✅ A visitor cannot change a class
  ✅ A Coach is refused saving a batch (403)
308 passed, 11 failed, 9 skipped (need the PIN: npm run test:security:pin)
  ❌ Password change with wrong current password rejected
  ✅ New password must differ from current one
--
  ❌ Password change signs out other devices/sessions
  ✅ must_change_password cleared after change
--
  ❌ Old password no longer works

--
  ❌ Coach A can upload a document to own folder  → No number after minus sign in JSON at position 1 (line 1 column 2)
  ✅ Coach A can link a class to own syllabus
--
  ❌ Admin can open a coach's document
  ✅ HTML uploads rejected (blocks stored-XSS documents)
--
  ❌ Wrong PIN is rejected  → {"ok":false,"error":"pin_not_configured","message":"The deletion PIN has not been configured yet. Ask the Super Admin."}
  ✅ Nothing deleted after wrong PIN
--
  ❌ Rate limiting: locked after 5 wrong PINs, even if the 6th is correct  → {"ok":false,"error":"pin_not_configured","message":"The deletion PIN has not been configured yet. Ask the Super Admin."}
  ❌ PIN lockout is recorded in the audit log

--
  ❌ Month deletion rejects wrong PIN
  ⏭  Admin deletes Coach A month → exactly 2 classes (skipped: needs the PIN; use npm run test:security:pin)
--
  ❌ Deactivated coach cannot sign in
  ✅ Deactivated coach's existing session sees no data
--
  ❌ The owner account (first Super Admin) is recorded
  ✅ A Super Admin opens "Choose approvers"
~~~

## Anything strange

Golden snapshot reported 3 warnings. The stand-in confirmed its local guard and localhost:3300 startup. Family push was off. All five requested checks had green marks. The full command exited 1. No 💥 lines appeared.

The stop endpoint returned done. The stand-in terminal exited 0.
No listeners on ports 3300 through 3303 after shutdown.
Combined log saved (128453 bytes). Final git status exited 0 with no output. Temporary logs retained.

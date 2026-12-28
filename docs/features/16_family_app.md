# 16: The family app (mobile app) and the family code

A student's family signs in to a mobile app with a **family code** and sees its own children's academic data. Built first in the
Multi-Branch product; Bathri asked for it in Clevermate on 2026-12-28. Here there is one academy and no branches.

- The app is one app for every academy (`CLEAVERMATE_APP` in the Multi-Branch repository). The letters of the code choose the
  server: `CLEV-XXXX-XXXX` comes to Clevermate. The app's contract is `CLEAVERMATE_APP/src/api/contract.ts`; every answer here must
  fit it.
- Database: `20261231254000_family_app.sql`, `20261231254100_academy_achievements.sql`, `20261231254200_family_clear_all.sql`.
- Server: `web/server/routes/family.ts`, `web/server/routes/academyAchievements.ts`, `web/server/family/`.
- Screens: `web/src/features/family/`, `web/src/features/achievements/`.

## 1. What a family sees, and only that

For each of its own linked children: name, student ID, date of birth and age group, level, batch, the coach's first name, joining
date, FIDE and online IDs, the guardians of the family's own record; classes, next class and today's status; the attendance calendar;
homework; syllabus progress; outside tournament results; highlights (§5); holidays; the academy's published achievements (§6). It also
sees the academy's name, logo, links and colours. The app shows the academy's name where another academy has a branch.

**Never:** fees, class notes or admin notes, achievement evidence, other staff names, other students or families (only exception:
the first name of a student in a published achievement, after the parents' permission), or a student's internal id. The date of birth
is in one answer only, the child's profile.

| Layer | Rule |
|---|---|
| `app_private.family_*` tables | RLS forced, no grant: no browser and no table access with the server key |
| `public.family_*(p_access, …)` | what the app's routes call. Service role only. The first argument is the HMAC of the access token. Each call checks: known session → family on → session not ended → app on → at least one current student; a call about a child also checks that it is this family's child and that the consent is given |
| `public.family_staff_*`, `family_post*`, `family_message_send` | the academy's side. Admin and Super Admin, never a coach. Every change writes an audit row in the same transaction |

The rights of these functions are set by name (`family_%`), so a function with changed arguments never stays open to a browser.

## 2. The academy's side

Menu → **Records**. Clevermate has no ticks per person: the role and the page lock decide.

| Page | Who | What |
|---|---|---|
| **Mobile app** `/family-app` | Admin, Super Admin; behind the **Contacts** lock (guardians' phones and e-mails) | *Student logins*: every current student and the state of their login; **Make family code** makes the family and the code in one step. *Families*: the list; one family's drawer: new code, devices, turn off / on, sign out every device, link / unlink students, name, sign-in e-mail, guardians |
| **App settings** `/family-app/settings` | Super Admin; behind the **Settings** lock | the app on / off (**off at first**), one-time code, code lifetime and uses, consent text, home screen, links, colours |
| **Family notices** `/family-notices` | Admin, Super Admin | leave notices (seen, accept, decline, with a reply) and **Message families** (goes to every family) |
| **Academy achievements** `/academy-achievements` | Admin, Super Admin | §6 |

- **A code is shown once.** Staff cannot look an old one up, only make a new one; the older code then stops. The list shows its last
  4 characters.
- A family keeps at least one student: the last one cannot be unlinked ("Turn the family off instead").
- **A family whose last student was deleted for good** stays and is seen by a Super Admin only (known gap, see *Not built yet*).
- A leave notice is a record: it changes no class, attendance or quota. 14 days at most, up to 90 days ahead, 20 a day.
- Audit: **Audit log → People**, page "Family app", "Family notices" or "Academy achievements". No name, phone or e-mail is written there.
- **Clear all data** (Settings) also clears families, sign-ins, notices, messages and posts. The app's settings stay. Codes, tokens
  and phones are never copied into the hidden snapshot.

## 3. Sign-in, tokens and the web app

- **Family code** `CLEV-XXXX-XXXX`: 40 random bits from an alphabet without 0, O, 1 and I. 30 days and 10 sign-ins by default. The
  letters are fixed in `public.family_code_prefix()`: the app finds this server by them, so they must never change, and no academy of
  the Multi-Branch product may use them.
- **One-time code**: when the family has a sign-in e-mail, a 6-digit code is e-mailed (10 minutes, 5 tries). Without one, the family
  code alone signs in. With an e-mail but no working e-mail service, that family cannot sign in (503).
- **Limits**: 30 sign-in steps a minute per address; 10 failures per address in 15 minutes and 500 for everyone; 5 e-mails per code in
  15 minutes. After sign-in: 120 calls a minute per phone and 1500 per address (a mobile network puts many phones behind one).
- **Tokens**: access `fa_…` 15 minutes; refresh `fr_…` 60 days, replaced at each use. The one before still works for 10 minutes (a lost
  answer on a mobile network); used later, it ends the session and writes `family.session_reuse`.
- **No sign-in secret reaches the database**: the server sends HMAC-SHA256 values made with `FAMILY_TOKEN_PEPPER`.
- A staff sign-in opens no family route, and a family token opens no staff route (both 401).
- **The web app** never gets the refresh token: it is a cookie `__Host-family_rt` (HttpOnly, Secure, SameSite=Strict). This works only
  when the web app is on the same site as the portal (`family.example.com` next to `portal.example.com`). The phone apps keep the token
  in the phone's secure storage.

The app's routes are under `/api/family/v1` (list: `docs/SECURITY_MATRIX.md`). Errors it knows: `validation` 400, `session_expired` /
`invalid_code` / `invalid_otp` 401, `family_disabled` / `consent_required` 403, `not_found` / `post_gone` 404, `upgrade_required` 426,
`rate_limited` 429 (with the wait), `maintenance` 503.

## 4. Deleting an account

Both stores require two ways:

- **In the app**: every phone is signed out and the code stops at once. The account is deleted after 7 days, or earlier with **Delete
  now** in the family's drawer. **Keep account** stops it (a reason is needed).
- **On the web**, without a sign-in: a form anyone can fill in, so a Super Admin checks with the family first and then chooses the
  family. The answer never tells whether a family exists. At most 20 requests a day from one address and 200 in all.

Deleted: the family, its links, guardians, codes, sign-ins, devices, consents, alerts and notices. Kept: the students and their
records, the audit rows, and a web request until 90 days after it is closed.

## 5. Alerts and highlights

The database writes an alert in the same transaction as the event: new homework, a holiday, the answer to a leave notice, a message, a
topic learned (one alert per child and day), a new level, a tournament the child is on the list of. Undoing the event removes the
alert. While the app is off, or for a family that is off, nothing is written.

**Highlights** are the child's own good news of the last 60 days, three at most: a place among the first ten or an award at an outside
tournament, and a new level. They are worked out when Home is read. The picture is a drawing in the academy's colours, inside the answer.

## 6. Academy achievements

Staff write a post (title, text, category, date, a picture), see it as families will, and publish it, now or on a date.

- **The whole academy's news is the Super Admins'.** An Admin posts for chosen students and sees other posts once they are live.
- **Parents' permission**: a post with a picture or a linked student can be published only after the box is ticked. Who and when is kept.
- Pictures: the browser makes them smaller (600 KB at most) and draws them again, so no place or camera data stays. They are in the
  private bucket `academy-achievements`; the app gets signed addresses, and the database is asked at each view. A replaced or deleted
  picture is removed from the bucket by the background work.
- Two people editing the same post: the second save is refused, nothing is overwritten.

## 7. Background work

`web/server/family/push.ts` runs inside the long-running server (`web/server.ts`). **Not on Netlify:** there no push goes out and no
account is deleted when its 7 days are over.

No timer runs while nobody uses the portal or the app. Pushes go out 1.5 seconds after a request that changed something, and a failed
one again after 2, 5, 10 and 20 minutes. Maintenance (due deletions, old alerts, old web requests, old pictures) runs after a
request, at most once an hour, and 30 seconds after the server starts. The lock screen shows a general line only, never a child's name.
Without `FAMILY_FCM_SERVICE_ACCOUNT` nothing is pushed; the alerts still show in the app.

## 8. Tests

- Database: `web/scripts/db/family*.test.ts`. Server: `web/server/lib/{familyRoutes,familyPush,familyForm,academyAchievements,postForm}.test.ts`.
  Security: 6 family checks in `scripts/security-offline.ts`.
- Against a running test server, from the app's folder:
  `npm run verify:live -- <server> <code> <another family's code> --otp 246810`. It checks every answer with the app's own schemas and that
  another family's child is refused. It sends a leave notice, so never use it with a real family.

## 9. Not built yet

- A delete button for a family whose last student was deleted for good (its guardians' contacts stay until then).
- A push for a new achievement (Message families can announce one). Real pushes are untested: they need the Firebase project.

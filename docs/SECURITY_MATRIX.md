# Security matrix (generated)

Generated from `web/server/routes` by `npm run docs:security-matrix` — do not edit by hand.
🔒 = also needs a valid unlock session for that page when its lock is ON (otherwise **423**, no data). Four locks:
contacts, records (Achievements), fees and settings (the whole Settings page and every settings API, incl. accounts).
"✓ approver" = only an Admin a Super Admin chose as an attendance approver (Super Admins always approve).
A coach-only account writes nothing but its own work (Finish class, withdraw, class-log students, own profile / password).
"✓ family token" = the family app's own token only: no staff sign-in opens those routes (docs/features/16_family_app.md).
Checked offline by `scripts/security-offline.ts` and live by `scripts/test-security.ts`.

| Method | Path | Signed out | Coach | Admin | Super Admin | What |
|---|---|---|---|---|---|---|
| `GET` | `/api/absences` | — | — | ✓ | ✓ | Absence / holiday cases (Action Center sections), with counts |
| `POST` | `/api/absences/:id/options` | — | — | ✓ | ✓ | Make-up options for one case (engine: same coach first, free seats, every rule) + tournaments |
| `POST` | `/api/absences/cancel` | — | — | ✓ | ✓ | Cancel absence cases (no compensation; reason required) |
| `POST` | `/api/absences/hold` | — | — | ✓ | ✓ | Put absence cases on hold (note, remind date) |
| `POST` | `/api/absences/reopen` | — | — | ✓ | ✓ | Undo a Hold / Cancel (case back to open) |
| `POST` | `/api/absences/reschedule/preview` | — | — | ✓ | ✓ | Preview make-up classes for one or many cases (checked by the engine, nothing saved) |
| `GET` | `/api/academy-achievements` | — | — | ✓ | ✓ | Academy achievements: the posts for the family app that you may see (30 a page) |
| `POST` | `/api/academy-achievements` | — | — | ✓ | ✓ | Academy achievements: a new draft (the same id again is the same draft) |
| `DELETE` | `/api/academy-achievements/:id` | — | — | ✓ | ✓ | Academy achievements: delete a post and its picture |
| `GET` | `/api/academy-achievements/:id` | — | — | ✓ | ✓ | Academy achievements: one post with its full text |
| `PATCH` | `/api/academy-achievements/:id` | — | — | ✓ | ✓ | Academy achievements: change a post (409 when somebody else changed it meanwhile) |
| `DELETE` | `/api/academy-achievements/:id/image` | — | — | ✓ | ✓ | Academy achievements: take the picture off a post |
| `PUT` | `/api/academy-achievements/:id/image` | — | — | ✓ | ✓ | Academy achievements: the picture of a post (JPEG, checked and cleaned on the server) |
| `POST` | `/api/academy-achievements/:id/status` | — | — | ✓ | ✓ | Academy achievements: publish a post, or take it down |
| `POST` | `/api/academy-achievements/order` | — | — | ✓ | ✓ | Academy achievements: the order of the posts, from top to bottom |
| `GET` | `/api/academy-config` | — | — | ✓ | ✓ | Academy Configuration (batch types, levels, hours, morning, tournaments, quota) — read by every form |
| `PUT` | `/api/academy-config` | — | — | 🔒 settings | 🔒 settings | Save the configuration (version check, impact confirmation, audited) |
| `POST` | `/api/academy-config/batch-types/:code/delete` | — | — | 🔒 settings | 🔒 settings | Delete a hidden batch type that nothing ever used, under any of its spellings (audited with the whole row) |
| `GET` | `/api/academy-config/engine-rules` | — | — | 🔒 settings | 🔒 settings | The engine rules with their names, meanings, limits and standard values (saved as a part of the configuration) |
| `GET` | `/api/academy-config/id-start` | — | — | 🔒 settings | 🔒 settings | Where new student IDs start (the letters before the batch type, e.g. CM in CMG3001) |
| `PUT` | `/api/academy-config/id-start` | — | — | 🔒 settings | 🔒 settings | Change where new student IDs start (IDs already given never change; audited) |
| `POST` | `/api/academy-config/levels/:level/delete` | — | — | 🔒 settings | 🔒 settings | Delete a removed level that nothing ever used (its topics, coach rows and tournament target go with it; audited) |
| `POST` | `/api/academy-config/preview` | — | — | 🔒 settings | 🔒 settings | Check a proposed configuration: errors and what it would affect (changes nothing) |
| `GET` | `/api/academy-config/versions` | — | — | 🔒 settings | 🔒 settings | Configuration history (who changed what, when, why) |
| `GET` | `/api/academy-config/versions/:version` | — | — | 🔒 settings | 🔒 settings | The configuration of one version, to go back to it (through the same check and save) |
| `GET` | `/api/academy-setup` | — | — | — | 🔒 settings | Setup wizard: was it finished, and may it still be used (only while the academy has no current students) |
| `POST` | `/api/academy-setup` | — | — | — | 🔒 settings | Setup wizard: save the whole configuration with the level names (refused when the academy has current students; audited) |
| `GET` | `/api/account/availability` | — | ✓ | ✓ | ✓ | Own teaching hours (what the scheduling engine uses), the Admin's preferred timing (read-only) and the academy hours for the editor |
| `PUT` | `/api/account/availability` | — | ✓ | ✓ | ✓ | Coach: save own teaching hours (the engine follows them from the next build); checked like the Admin form; audited before → after; 409 when an Admin changed them meanwhile |
| `PUT` | `/api/account/display` | — | ✓ | ✓ | ✓ | Own text size and font style (100–175 %, standard / easy to read, bold); follows the person to every device; audited |
| `POST` | `/api/account/login-id` | — | — | — | ✓ | The owner changes their own login ID (current password required; owner only, checked in the database; audited) |
| `POST` | `/api/account/password` | — | ✓ | ✓ | ✓ | Change own password |
| `PATCH` | `/api/account/profile` | — | ✓ | ✓ | ✓ | Update own profile; 409 when an Admin changed the same details meanwhile |
| `GET` | `/api/action-center/clashes` | — | — | ✓ | ✓ | Reschedule coach clashes waiting for a decision (both classes on each card) |
| `POST` | `/api/action-center/clashes/:id/dismiss` | — | — | ✓ | ✓ | Keep the class where it is (with a reason; audited) |
| `POST` | `/api/action-center/clashes/:id/options` | — | — | ✓ | ✓ | A clash card: the two ways out (the coach keeps the other class / takes the moved one), each with the free coach the engine found |
| `POST` | `/api/action-center/clashes/:id/preview` | — | — | ✓ | ✓ | Settle a clash the chosen way → a Reschedule change set (apply closes the card; Undo opens it again) |
| `POST` | `/api/action-center/fix-all/preview` | — | — | ✓ | ✓ | Fix all safe ones: every one-click fix that moves nobody and needs no OK, as ONE change set (one Undo); the engine checks every class |
| `POST` | `/api/action-center/fix/preview` | — | — | ✓ | ✓ | Action Center v2: a fix by reference → the engine checks every class → a change set preview (apply / undo through the change-set routes) |
| `POST` | `/api/action-center/tick` | — | — | ✓ | ✓ | The tick box of a card or a vacant batch: hidden until something about it changes (audited; no class changes, nothing re-published) |
| `POST` | `/api/action-center/untick` | — | — | ✓ | ✓ | Show a ticked card or vacant batch again (audited) |
| `POST` | `/api/admin/data/clear-all` | — | — | — | 🔒 settings | Super Admin + Force delete PIN + DELETE: clear all data (every student, the whole schedule, holidays, curriculum, audit history); accounts, coach rules and settings stay; hidden snapshot kept |
| `GET` | `/api/admin/export` | — | — | — | 🔒 settings | Super Admin: download a JSON export (locked data only if unlocked now) |
| `POST` | `/api/admin/users` | — | — | 🔒 settings | 🔒 settings | Create account (one of the five role combinations; an Admin never creates a Super Admin one) |
| `PATCH` | `/api/admin/users/:id` | — | — | 🔒 settings | 🔒 settings | Update account / change role combination (Super Admin) / activate · deactivate; never the owner account; 409 when somebody else changed the same details meanwhile |
| `PUT` | `/api/admin/users/:id/coach` | — | — | 🔒 settings | 🔒 settings | Add / update coach role; 409 when somebody else changed the same details meanwhile |
| `POST` | `/api/admin/users/:id/delete` | — | — | — | 🔒 settings | Super Admin: delete an inactive / left account (Coach, Admin, Super Admin) completely; never the owner; refused while counted attendance exists; typed login ID |
| `POST` | `/api/admin/users/:id/reset-password` | — | — | 🔒 settings | 🔒 settings | Reset password (never the owner account; Admins never a Super Admin) |
| `GET` | `/api/attendance/approvers` | — | — | ✓ approver | ✓ | "Choose approvers": Admin and Super Admin accounts with their approver switch (Super Admins always approve) |
| `PUT` | `/api/attendance/approvers` | — | — | — | ✓ | Super Admin: choose the Admin approvers (Admin / Admin + Coach accounts, at most 3; audited) |
| `POST` | `/api/attendance/direct` | — | — | ✓ approver | ✓ | Approver: record attendance directly |
| `GET` | `/api/attendance/eligibility` | — | ✓ | ✓ | ✓ | Coach: who in this class may be marked on its date (same rule as Finish class; reads only) |
| `POST` | `/api/attendance/finish` | — | ✓ | ✓ | ✓ | Coach: Finish class (class log + attendance request, one transaction) |
| `GET` | `/api/attendance/history` | — | — | ✓ | ✓ | Staff: a student's official attendance records (and reversals) |
| `GET` | `/api/attendance/quota` | — | ✓ | ✓ | ✓ | Quota dashboard for a month (coach: own students only; mine=1: own students for staff who teach) |
| `PUT` | `/api/attendance/quota` | — | — | ✓ | ✓ | Staff: set a student's monthly quota (manual override) |
| `POST` | `/api/attendance/records/:id/correct` | — | — | ✓ approver | ✓ | Approver: correct an attendance record (reverse + record the right class/student) |
| `POST` | `/api/attendance/records/:id/reverse` | — | — | ✓ approver | ✓ | Approver: reverse an official attendance record |
| `GET` | `/api/attendance/requests` | — | ✓ | ✓ | ✓ | Requests (approvers: all; everyone else: their own) with roster differences |
| `POST` | `/api/attendance/requests/:id/review` | — | — | ✓ approver | ✓ | Approver: approve / reject (per student) one request (own requests too, Q59) |
| `POST` | `/api/attendance/requests/:id/withdraw` | — | ✓ | ✓ | ✓ | Coach: withdraw own pending request |
| `POST` | `/api/attendance/requests/approve-matching` | — | — | ✓ approver | ✓ | Approver: approve all requests that match the schedule exactly |
| `GET` | `/api/attendance/status-summary` | — | — | ✓ | ✓ | Official attendance per day and per coach for a date range (So far this month, Coach workload) |
| `GET` | `/api/audit/events` | — | — | ✓ | ✓ | Audit page: every history by module (who, what, where, when, result, before → after); locked modules only after unlock |
| `GET` | `/api/branding` | ✓ | ✓ | ✓ | ✓ | The academy name, accent colour and logo address for the sign-in page (nothing else; not secret) |
| `GET` | `/api/branding/logo` | ✓ | ✓ | ✓ | ✓ | The academy logo picture (PNG / JPEG / WebP, checked on upload) for every page and the sign-in page; 404 when none |
| `GET` | `/api/change-sets` | — | — | ✓ | ✓ | Change sets (holiday / make-up / tournament history with Undo) |
| `POST` | `/api/change-sets/:id/apply` | — | — | ✓ | ✓ | Apply a previewed change set (engine all-or-nothing, records, re-publish) |
| `POST` | `/api/change-sets/:id/discard` | — | — | ✓ | ✓ | Discard a preview |
| `POST` | `/api/change-sets/:id/undo` | — | — | ✓ | ✓ | Undo an applied change set (refused once a class it created was attended) |
| `GET` | `/api/class-logs/:id/students` | — | ✓ | ✓ | ✓ | The students linked to a class log (IDs) — owner of the class log or staff |
| `PUT` | `/api/class-logs/:id/students` | — | ✓ | ✓ | ✓ | Class log ↔ students by ID (picker, requirement 3); the typed class name stays in the log as history |
| `GET` | `/api/class-reports/markers` | — | ✓ | ✓ | ✓ | Weekly Class Reports: tournament, C and "Absent" per class log (a coach: their own class logs only) |
| `GET` | `/api/class-statuses` | — | ✓ | ✓ | ✓ | "Absent" everywhere: attended / absent / waiting / not submitted / holiday per student per class (coach: own only) |
| `GET` | `/api/coach-attendance` | — | — | ✓ | ✓ | Coach attendance: every coach's numbers for one month |
| `GET` | `/api/coach-attendance/coaches/:id` | — | — | ✓ | ✓ | Coach attendance: one coach's classes, numbers, weeks and class split for a month or a week |
| `GET` | `/api/coach-attendance/coaches/:id/months` | — | — | ✓ | ✓ | Coach attendance: the months with records or published classes for one coach (month picker) |
| `POST` | `/api/coach-attendance/records/:id/verify` | — | — | ✓ | ✓ | Coach attendance: an admin verifies or overrides one class (Present / Absent / Pending / Cancelled + note), audited |
| `GET` | `/api/coach-priority` | — | — | 🔒 settings | 🔒 settings | Every active level with its coaches in priority order (rank, tier, effective order) |
| `PUT` | `/api/coach-priority/:level` | — | — | 🔒 settings | 🔒 settings | Who may teach a level, in priority order (first = first choice) |
| `POST` | `/api/coach-priority/:level/op` | — | — | 🔒 settings | 🔒 settings | One change to a level’s list: move (up / down / to a place), add, remove (classes untouched, flagged), tier |
| `GET` | `/api/coaches/:id/classes` | — | — | ✓ | ✓ | A coach’s classes of the month by weekly slot, with batch, type, level, dates and students (names and IDs only) |
| `POST` | `/api/coaches/:id/depart` | — | — | 🔒 settings | 🔒 settings | A coach left the academy: off every level list, coaching inactive, future classes kept and returned for review |
| `PUT` | `/api/coaches/:id/max-in-a-row` | — | — | ✓ | ✓ | A coach's most classes in a row (empty = no limit; audited) |
| `PUT` | `/api/coaches/:id/max-per-week` | — | — | ✓ | ✓ | H9 upgrade 9: a coach's most classes a week, Monday–Sunday (empty = no limit; audited) |
| `PATCH` | `/api/coaches/:id/scheduling` | — | — | ✓ | ✓ | Edit a coach’s scheduling rules (general / preferred / morning availability, limits, tournament role); optional limits {max_in_a_row, max_per_week} are saved in the same transaction. The changed ones, and in `seen` what they were; 409 "stale" when somebody else changed one of them since |
| `PATCH` | `/api/coaches/:id/tier` | — | — | 🔒 settings | 🔒 settings | A coach’s default tier (PRIMARY, NORMAL, LAST_RESORT) for every level without an override |
| `GET` | `/api/coaches/scheduling` | — | — | ✓ | ✓ | Coach scheduling rules (availability, limits, levels and priority) for every coach account |
| `GET` | `/api/compensation-requests` | — | — | ✓ | ✓ | Compensation requests (Action Center · Compensation): month / status / student filters, what is left to give |
| `POST` | `/api/compensation-requests` | — | — | ✓ | ✓ | Create a compensation request (1–10 classes, day-wise times, Sunday override) — nothing is booked |
| `GET` | `/api/compensation-requests/:id` | — | — | ✓ | ✓ | One compensation request + its classes as the schedule has them now |
| `PUT` | `/api/compensation-requests/:id` | — | — | ✓ | ✓ | Edit a compensation request (count, times, Sunday override, note): the changed ones, and in `seen` what they were; 409 "stale" when somebody else changed one of them since |
| `POST` | `/api/compensation-requests/:id/approve` | — | — | ✓ | ✓ | Book the ticked compensation classes (one change set, all-or-nothing, re-sync, Undo) and record them on the request |
| `POST` | `/api/compensation-requests/:id/cancel` | — | — | ✓ | ✓ | Cancel a compensation request (reason; the row and the classes already given are kept) |
| `POST` | `/api/compensation-requests/:id/classes/remove` | — | — | ✓ | ✓ | Take one given compensation class out of the schedule (change set, Undo) and record it on the request |
| `POST` | `/api/compensation-requests/:id/classes/replace` | — | — | ✓ | ✓ | Move one given compensation class to another date / time / coach (change set, Undo) and record it on the request |
| `POST` | `/api/compensation-requests/scan` | — | — | ✓ | ✓ | Compensation dry run: ranked classes inside the times (saved request or form values) — nothing is saved |
| `GET` | `/api/compensation-requests/student/:studentId` | — | — | ✓ | ✓ | Compensation form: a student's level, batch type, quota, classes, coach and own times for a month |
| `GET` | `/api/config-status` | ✓ | ✓ | ✓ | ✓ | Which server settings are present (booleans only) |
| `GET` | `/api/contacts/age-segregation` | — | — | 🔒 contacts | 🔒 contacts | Tournament Age Segregation: current students by Under 7 … Under 30 (overlapping), live age from the date of birth |
| `GET` | `/api/contacts/birthdays` | — | — | 🔒 contacts | 🔒 contacts | Birthdays on a day (Today page) |
| `POST` | `/api/contacts/photo-upload` | — | — | 🔒 contacts | 🔒 contacts | Signed one-time upload URL for a person photo |
| `GET` | `/api/contacts/settings` | — | — | 🔒 contacts | 🔒 contacts | "Enable Required Details" toggle state |
| `PUT` | `/api/contacts/settings` | — | — | 🔒 contacts | 🔒 contacts | Turn "Enable Required Details" on / off (changes no records) |
| `GET` | `/api/contacts/staff` | — | — | 🔒 contacts | 🔒 contacts | Coach / staff contact list |
| `PUT` | `/api/contacts/staff/:id` | — | — | 🔒 contacts | 🔒 contacts | Save a coach's contact details |
| `GET` | `/api/contacts/students` | — | — | 🔒 contacts | 🔒 contacts | Student contact list (completeness, missing required) |
| `GET` | `/api/contacts/students/:id` | — | — | 🔒 contacts | 🔒 contacts | One student's contact details (Student Profile tab) |
| `PUT` | `/api/contacts/students/:id` | — | — | 🔒 contacts | 🔒 contacts | Save a student's contact details |
| `GET` | `/api/dashboard-links` | — | ✓ | ✓ | ✓ | Dashboard links: the link icons every role sees on the home dashboard (only those that are set) |
| `DELETE` | `/api/dashboard-links/:slot` | — | — | ✓ | ✓ | Dashboard links: remove one — Admins and Super Admins, audited |
| `PUT` | `/api/dashboard-links/:slot` | — | — | ✓ | ✓ | Dashboard links: set one (label, https:// link, icon) — Admins and Super Admins, audited |
| `GET` | `/api/engine-events` | — | — | ✓ | ✓ | Schedule → Changes: the event log (every change that can touch the schedule), newest first, with each repair |
| `POST` | `/api/engine-events/:id/dismiss` | — | — | ✓ | ✓ | No repair needed (with a reason; audited); a waiting proposal is discarded |
| `POST` | `/api/engine-events/:id/repair` | — | — | ✓ | ✓ | Suggest a repair: the engine re-plans the change's neighbourhood (< 1.5 s); ops → a change set preview (audited) |
| `POST` | `/api/engine-events/auto` | — | — | ✓ | ✓ | Owner Q90: repairs that only add classes (a new or returning student) apply by themselves — run now (also the background worker) |
| `POST` | `/api/engine-events/coach-away` | — | — | ✓ | ✓ | "Coach away": the coach and the days (logged, audited); its repair offers substitutes |
| `GET` | `/api/engine/learning` | — | — | 🔒 settings | 🔒 settings | Learning from history (H9 upgrade 5): suggested scoring weights and students' strictness from accepted / rejected proposals and refused offers, with the evidence (read-only; an Admin applies a suggestion through the existing saves) |
| `POST` | `/api/engine/preferences/infer` | — | — | ✓ | ✓ | Guess preferred times from current routines: dry run first (apply: false), then apply; never over a confirmed answer |
| `GET` | `/api/engine/rule-book` | — | — | ✓ | ✓ | The rule book in plain words: every hard rule once, with who may override it |
| `GET` | `/api/engine/shadow` | — | — | 🔒 settings | 🔒 settings | Engine v2 shadow mode: the newest v1 vs v2 comparisons of a month (numbers only; nothing applied). ?task= polls a running comparison |
| `POST` | `/api/engine/shadow/apply` | — | — | 🔒 settings | 🔒 settings | Apply the Engine v2 plan to an unpublished month: saved only if a fresh v2 build is exactly the comparison shown (audited); off until H8 |
| `GET` | `/api/engine/shadow/apply/:taskId` | — | — | 🔒 settings | 🔒 settings | Progress / result of applying an Engine v2 plan (records and audits the build once) |
| `POST` | `/api/engine/shadow/run` | — | — | 🔒 settings | 🔒 settings | Compare v1 and v2 for a month now (a queued, read-only engine task; poll GET /api/engine/shadow?task=...) |
| `GET` | `/api/engine/shadow/runs/:runId` | — | — | 🔒 settings | 🔒 settings | One comparison with the Engine v2 proposal: KPIs before / after, who gets a different schedule and why, alternatives, WhatsApp texts |
| `GET` | `/api/engine/switchover` | — | — | 🔒 settings | 🔒 settings | Engine v2 switch-over check (H8): per compared month v1 vs v2 with every difference explained, the integrity check, the verdict (Q67: two months) |
| `POST` | `/api/excel-start/:id/close` | — | — | ✓ | ✓ | Give up what is still open of an uploaded Excel (audited); saved people and classes stay |
| `POST` | `/api/excel-start/:id/retry` | — | — | ✓ | ✓ | Put the waiting classes of an uploaded Excel into the schedule again |
| `POST` | `/api/excel-start/check` | — | — | 🔒 settings | 🔒 settings | One Excel (students, coaches, schedule): what Save would do, tried and rolled back; nothing is saved |
| `GET` | `/api/excel-start/questions` | — | — | ✓ | ✓ | Question cards of an uploaded Excel ("is this the same person?") and classes still waiting for the schedule; no dates of birth |
| `POST` | `/api/excel-start/questions/:id` | — | — | ✓ (🔒 settings: an answer that makes a new coach account) | ✓ (🔒 settings: an answer that makes a new coach account) | Answer a question card: same person / new person / leave out; their classes go into the month (audited) |
| `POST` | `/api/excel-start/save` | — | — | 🔒 settings | 🔒 settings | Save the checked Excel: people and questions in one transaction, new coach accounts (role Coach, no login given), then the schedule; audited |
| `GET` | `/api/family-app` | — | — | 🔒 contacts | 🔒 contacts | Family app: the families, their children and codes (no code itself) |
| `POST` | `/api/family-app/families` | — | — | 🔒 contacts | 🔒 contacts | Family app: a new family for one or more students |
| `PATCH` | `/api/family-app/families/:id` | — | — | 🔒 contacts | 🔒 contacts | Family app: change a family's name, sign-in e-mail or guardians |
| `POST` | `/api/family-app/families/:id/children` | — | — | 🔒 contacts | 🔒 contacts | Family app: link a student to a family, or unlink one |
| `POST` | `/api/family-app/families/:id/code` | — | — | 🔒 contacts | 🔒 contacts | Family app: a new family code (shown once; older codes stop) |
| `POST` | `/api/family-app/families/:id/deletion` | — | — | 🔒 contacts | 🔒 contacts | Family app: complete a family's deletion request now (the account and the app's data about it), or cancel it with the reason |
| `POST` | `/api/family-app/families/:id/sign-out` | — | — | 🔒 contacts | 🔒 contacts | Family app: sign every device of a family out (a lost phone) |
| `POST` | `/api/family-app/families/:id/status` | — | — | 🔒 contacts | 🔒 contacts | Family app: turn a family off (every device is signed out) or on again |
| `POST` | `/api/family-app/logins` | — | — | 🔒 contacts | 🔒 contacts | Mobile app: a student's first login and its code in one step (409 when the student has one) |
| `GET` | `/api/family-app/settings` | — | — | — | 🔒 settings | Family app: the academy's app settings, as the settings form edits them |
| `PUT` | `/api/family-app/settings` | — | — | — | 🔒 settings | Family app: turn the app on for the academy, sign-in OTP, consent text, links, colours |
| `GET` | `/api/family-app/web-deletions` | — | — | — | 🔒 contacts | Family app: deletion requests sent from the web form (open, and closed in the last 30 days) |
| `POST` | `/api/family-app/web-deletions/:id` | — | — | — | 🔒 contacts | Family app: close a web deletion request: delete the family it names, or close it with a note (nothing to delete, or rejected) |
| `POST` | `/api/family-messages` | — | — | ✓ | ✓ | Family notices: a message to every family that uses the app (an alert each; a push where it can go) |
| `GET` | `/api/family-notices` | — | — | ✓ | ✓ | Family notices: leave notices from families (open, or the last 90 days) |
| `POST` | `/api/family-notices/:id` | — | — | ✓ | ✓ | Family notices: mark a leave notice seen, or accept / decline it with a reply (the family gets an alert) |
| `GET` | `/api/family/v1/academy` | ✓ family token | — | — | — | Family app: the academy (name, logo, links, what the app offers) |
| `POST` | `/api/family/v1/account/deletion-request` | ✓ family token | — | — | — | Family app: delete the family account (signed out at once, deleted within 7 days) |
| `POST` | `/api/family/v1/account/web-deletion-request` | ✓ | ✓ | ✓ | ✓ | Family app: ask, without the app, for a family account to be deleted (the academy checks it) |
| `GET` | `/api/family/v1/alerts` | ✓ family token | — | — | — | Family app: alerts (newest first, 30 a page) |
| `POST` | `/api/family/v1/alerts/read` | ✓ family token | — | — | — | Family app: mark alerts read |
| `POST` | `/api/family/v1/auth/logout` | ✓ | ✓ | ✓ | ✓ | Family app: sign this device out (never fails) |
| `POST` | `/api/family/v1/auth/logout-all` | ✓ family token | — | — | — | Family app: sign every device of the family out |
| `POST` | `/api/family/v1/auth/refresh` | ✓ | ✓ | ✓ | ✓ | Family app: a new access token (the refresh token is replaced too) |
| `POST` | `/api/family/v1/auth/start` | ✓ | ✓ | ✓ | ✓ | Family app sign-in, step 1: the family code (then an OTP, or signed in) |
| `POST` | `/api/family/v1/auth/verify` | ✓ | ✓ | ✓ | ✓ | Family app sign-in, step 2: the OTP |
| `GET` | `/api/family/v1/children/:child_id/academy-achievements` | ✓ family token | — | — | — | Family app: the academy's achievements meant for a child (20 a page) |
| `GET` | `/api/family/v1/children/:child_id/academy-achievements/:post_id` | ✓ family token | — | — | — | Family app: one achievement of the academy (404 when it was taken down) |
| `GET` | `/api/family/v1/children/:child_id/achievements` | ✓ family token | — | — | — | Family app: a child's outside tournament results (no evidence) |
| `GET` | `/api/family/v1/children/:child_id/attendance` | ✓ family token | — | — | — | Family app: a child's month (attendance calendar) |
| `GET` | `/api/family/v1/children/:child_id/home` | ✓ family token | — | — | — | Family app: a child's home screen (next class, today, attendance, syllabus, homework, highlights) |
| `GET` | `/api/family/v1/children/:child_id/homework` | ✓ family token | — | — | — | Family app: a child's homework (newest first) |
| `GET` | `/api/family/v1/children/:child_id/notices` | ✓ family token | — | — | — | Family app: a child's leave notices (newest first) |
| `POST` | `/api/family/v1/children/:child_id/notices` | ✓ family token | — | — | — | Family app: send a leave notice (Idempotency-Key: sent twice is one notice) |
| `GET` | `/api/family/v1/children/:child_id/profile` | ✓ family token | — | — | — | Family app: a child's profile (no fees, no staff notes) |
| `GET` | `/api/family/v1/children/:child_id/syllabus` | ✓ family token | — | — | — | Family app: a child's syllabus of the current level |
| `POST` | `/api/family/v1/consent` | ✓ family token | — | — | — | Family app: the parent agrees to the consent text |
| `PUT` | `/api/family/v1/devices` | ✓ family token | — | — | — | Family app: this device's push token (on / off) |
| `GET` | `/api/family/v1/events` | ✓ family token | — | — | — | Family app: the children's upcoming holidays and tournaments |
| `GET` | `/api/family/v1/me` | ✓ family token | — | — | — | Family app: the family, the consent to give, its children |
| `GET` | `/api/family/v1/meta` | ✓ | ✓ | ✓ | ✓ | Family app: the oldest app version served, maintenance, the server time |
| `GET` | `/api/family/v1/pictures/:token` | ✓ | ✓ | ✓ | ✓ | Family app: the picture of an academy achievement (a signed address; 404 once the family may not see it any more) |
| `GET` | `/api/family/v1/public-academies` | ✓ | ✓ | ✓ | ✓ | Family app: the academies whose families use the app (the web deletion form) |
| `GET` | `/api/fees/grid` | — | — | 🔒 fees | 🔒 fees | Fee table January–December for a year |
| `GET` | `/api/fees/history` | — | — | 🔒 fees | 🔒 fees | A student's fee plans and payments |
| `POST` | `/api/fees/payments` | — | — | 🔒 fees | 🔒 fees | Mark a month paid (or add an instalment) |
| `PATCH` | `/api/fees/payments/:id` | — | — | 🔒 fees | 🔒 fees | Correct a payment (amount, date, remarks) |
| `POST` | `/api/fees/payments/:id/void` | — | — | 🔒 fees | 🔒 fees | Undo a payment (void with a reason; never deleted) |
| `POST` | `/api/fees/plans` | — | — | 🔒 fees | 🔒 fees | Set a student's monthly fee from a month on (history kept) |
| `GET` | `/api/fees/summary` | — | — | 🔒 fees | 🔒 fees | Dashboard numbers (year, or one month) |
| `GET` | `/api/force-delete/accounts/:id` | — | — | — | ✓ | Super Admin: what deleting this account removes (classes, class reports, attendance; students who lose this coach) |
| `POST` | `/api/force-delete/accounts/:id` | — | — | — | ✓ | Super Admin + Force delete PIN + DELETE: delete an account and everything it made; its students stay with no coach; never the owner or yourself; only the owner deletes a Super Admin |
| `GET` | `/api/force-delete/pages/:page` | — | — | — | ✓ | Super Admin: what one page's Force delete removes (counts, or the accounts it deletes and keeps) |
| `POST` | `/api/force-delete/pages/:page` | — | — | — | ✓ | Super Admin + Force delete PIN + DELETE: empty one page (Coaches tabs, Class reports, Curriculum, Attendance, Month-end, Fees, Achievements, Contacts, Audit); hidden snapshot first |
| `GET` | `/api/force-delete/pin` | — | — | — | ✓ | Super Admin: is the Force delete PIN set, and am I the owner (never the PIN) |
| `PUT` | `/api/force-delete/pin` | — | — | — | 🔒 settings | Owner only: set or change the Force delete PIN (4–8 digits, not the deletion PIN); audited without the PIN |
| `POST` | `/api/force-delete/students` | — | — | — | ✓ | Super Admin + Force delete PIN + DELETE: delete one or many students and everything linked, from every page and month |
| `POST` | `/api/handover/:id/undo` | — | — | ✓ | ✓ | Break handover: Undo one handover (the classes go back to the coach; refused once one took place or has attendance) |
| `POST` | `/api/handover/assign` | — | — | ✓ | ✓ | Break handover: hand classes to cover coaches — checked again by the engine, one audited change set; never moves the routine |
| `GET` | `/api/handover/breaks` | — | — | ✓ | ✓ | Break handover: every coach break (active first) with how many of its classes are handed over |
| `POST` | `/api/handover/breaks` | — | — | ✓ | ✓ | Break handover (Mode A): record a coach's break, first to last day (audited; also a "Coach away" event) |
| `POST` | `/api/handover/breaks/:id/cancel` | — | — | ✓ | ✓ | Break handover: end a break record (reason required; classes already handed over keep their own Undo) |
| `POST` | `/api/handover/evaluate` | — | — | ✓ | ✓ | Break handover: test one coach against the classes — takeable, clashing (with which class), not eligible, warnings |
| `GET` | `/api/handover/history` | — | — | ✓ | ✓ | Break handover: the handovers of one coach (or one break), grouped by change set, with Undo state |
| `POST` | `/api/handover/pool` | — | — | ✓ | ✓ | Break handover: the coach's classes in the window (Unassigned) and the ones already handed over (Assigned) |
| `POST` | `/api/handover/suggest` | — | — | ✓ | ✓ | Break handover: for each remaining class, the coaches who are level-eligible and clash-free (soft warnings shown), or none |
| `GET` | `/api/health` | ✓ | ✓ | ✓ | ✓ | Health check |
| `GET` | `/api/holidays` | — | — | ✓ | ✓ | Declared holidays and coach leave, with their make-up progress |
| `POST` | `/api/holidays/:id/compensate/preview` | — | — | ✓ | ✓ | Preview the suggested make-up of every open case of a holiday (one change set, one Undo) |
| `POST` | `/api/holidays/preview` | — | — | ✓ | ✓ | Preview a holiday: classes it cancels and a suggested make-up per student (nothing changes) |
| `GET` | `/api/live-version` | — | ✓ | ✓ | ✓ | Change counters for live refresh (schedule data, configuration) |
| `GET` | `/api/locks` | — | — | ✓ | ✓ | Lock status per page for me |
| `POST` | `/api/locks/:page/forgot` | — | — | ✓ | ✓ | Forgot PIN: e-mail a reset link to the recovery-owner Super Admin only |
| `POST` | `/api/locks/:page/lock` | — | — | ✓ | ✓ | Lock a page again now |
| `POST` | `/api/locks/:page/presence` | — | — | ✓ | ✓ | Group I, I1: the page is shown until now (the moment of leaving; heartbeats go straight to Supabase with a proof); 423 once it was left longer than its timer |
| `POST` | `/api/locks/:page/unlock` | — | — | ✓ | ✓ | Unlock a page with its PIN (sets an httpOnly per-page cookie) |
| `POST` | `/api/locks/revoke-all` | — | ✓ | ✓ | ✓ | Sign-out: end all my unlock sessions |
| `GET` | `/api/month-end` | — | — | ✓ | ✓ | Month-end close: live counts per step + saved progress |
| `PUT` | `/api/month-end` | — | — | ✓ | ✓ | Tick / untick a month-end step |
| `GET` | `/api/my/absences` | — | ✓ | ✓ | ✓ | Coach: absences of my own classes and students (read only) |
| `GET` | `/api/my/sessions` | — | ✓ | ✓ | ✓ | Coach: my published sessions (with roster names) |
| `GET` | `/api/my/sessions.ics` | — | ✓ | ✓ | ✓ | Coach: my sessions as a calendar file |
| `GET` | `/api/nav-counts` | — | — | ✓ | ✓ | Sidebar badges: pending approvals (approvers only), open problems of the Action Center for one month |
| `GET` | `/api/notes/me` | — | ✓ | ✓ | ✓ | My notes: the signed-in person's own private note (read as them; nobody else's, whatever the role) |
| `PUT` | `/api/notes/me` | — | ✓ | ✓ | ✓ | My notes: autosave or clear the signed-in person's own note (optimistic version; 60 saves a minute) |
| `GET` | `/api/people/lookup` | — | ✓ | ✓ | ✓ | Person picker: names for already-chosen IDs (same non-sensitive fields as search) |
| `GET` | `/api/people/search` | — | ✓ | ✓ | ✓ | Person picker: students or coaches by name / Student ID (no contacts, fees or records) |
| `GET` | `/api/planning/capacity` | — | — | ✓ | ✓ | Capacity: demand vs supply per level / weekday / start, "No coach available", the gap kinds, coach flags (read-only) |
| `POST` | `/api/planning/forecast` | — | — | ✓ | ✓ | Demand forecast + proactive hiring: the next 1–3 months with the expected new students → a queued engine task (Admins / Super Admins; nothing saved) |
| `POST` | `/api/planning/hiring` | — | — | ✓ | ✓ | Hiring advice: virtual coaches until another one adds nothing → a queued engine task (Admins / Super Admins) |
| `POST` | `/api/planning/horizon` | — | — | ✓ | ✓ | The next 2–3 months planned together (fair across months) → a queued engine task (Admins / Super Admins; nothing saved) |
| `POST` | `/api/planning/sandbox` | — | — | ✓ | ✓ | H9 upgrade 10: the month built twice in memory — as now and with 1–5 changes — and compared → a queued engine task (Admins / Super Admins; nothing saved) |
| `POST` | `/api/planning/smallest-change` | — | — | ✓ | ✓ | H9 upgrade 8: the one changes that would place a student who is short of classes, smallest first, each tried by the engine (read-only) |
| `GET` | `/api/planning/tasks/:id` | — | — | ✓ | ✓ | A what-if / hiring / months-ahead / forecast task: queued, running, completed (with the answer) or failed |
| `POST` | `/api/planning/whatif` | — | — | ✓ | ✓ | What-if: one lever → a queued engine task with the KPI change (Admins / Super Admins; nothing applied) |
| `GET` | `/api/recent-changes` | — | — | ✓ | ✓ | Recent changes (feed + pop-ups): schedule, people, Action Center and configuration changes, saved or refused |
| `GET` | `/api/records` | — | — | 🔒 records | 🔒 records | Tournament & achievement records (optionally one student) |
| `POST` | `/api/records` | — | — | 🔒 records | 🔒 records | Create a record |
| `DELETE` | `/api/records/:id` | — | — | 🔒 records | 🔒 records | Delete a record (soft) |
| `PATCH` | `/api/records/:id` | — | — | 🔒 records | 🔒 records | Update a record: the changed fields, and in `seen` what they were; 409 "stale" when somebody else changed one of them since |
| `GET` | `/api/records/fide-default` | — | — | 🔒 records | 🔒 records | A student's current FIDE ID + rating of each format (the profile's values; latest FIDE ID kept for old screens) |
| `GET` | `/api/records/settings` | — | — | 🔒 records | 🔒 records | "Enable Required Details" state |
| `PUT` | `/api/records/settings` | — | — | 🔒 records | 🔒 records | Turn "Enable Required Details" on / off |
| `POST` | `/api/schedule/build` | — | — | ✓ | ✓ | Build a month with the engine (Straight / Mixed); refused for a published month |
| `GET` | `/api/schedule/build/:taskId` | — | — | ✓ | ✓ | Progress / result of a queued build |
| `GET` | `/api/schedule/coach-links` | — | — | ✓ | ✓ | Scheduler coaches and their linked accounts |
| `PUT` | `/api/schedule/coach-links` | — | — | ✓ | ✓ | Link a scheduler coach to an account |
| `DELETE` | `/api/schedule/engine/*` | — | — | ✓ (🔒 settings: Engine rules, Import summary, Clear all) | ✓ (🔒 settings: Engine rules, Import summary, Clear all) | Scheduling engine proxy (DELETE) |
| `GET` | `/api/schedule/engine/*` | — | — | ✓ (🔒 settings: Engine rules, Import summary, Clear all) | ✓ (🔒 settings: Engine rules, Import summary, Clear all) | Scheduling engine proxy (GET) |
| `PATCH` | `/api/schedule/engine/*` | — | — | ✓ (🔒 settings: Engine rules, Import summary, Clear all) | ✓ (🔒 settings: Engine rules, Import summary, Clear all) | Scheduling engine proxy (PATCH) |
| `POST` | `/api/schedule/engine/*` | — | — | ✓ (🔒 settings: Engine rules, Import summary, Clear all) | ✓ (🔒 settings: Engine rules, Import summary, Clear all) | Scheduling engine proxy (POST) |
| `PUT` | `/api/schedule/engine/*` | — | — | ✓ (🔒 settings: Engine rules, Import summary, Clear all) | ✓ (🔒 settings: Engine rules, Import summary, Clear all) | Scheduling engine proxy (PUT) |
| `GET` | `/api/schedule/months` | — | — | ✓ | ✓ | Month lifecycle: built / published (locked) per month |
| `POST` | `/api/schedule/months/:month/clash-check` | — | — | ✓ | ✓ | SCH-09: check again, after a build whose check for clashing earlier changes could not run (draft months only; audited) |
| `POST` | `/api/schedule/publish` | — | — | ✓ | ✓ | Publish a month: lock it (no rebuild; changes through exceptions) + class sessions + quotas |
| `POST` | `/api/schedule/reschedule/join-options` | — | — | ✓ | ✓ | Reschedule into an existing class: the classes on a date the students (all, or the ones picked) can join, with the rule book's reasons (read-only) |
| `POST` | `/api/schedule/reschedule/join-preview` | — | — | ✓ | ✓ | Reschedule into an existing class → a change set preview: the students join that class (kept exactly as it is); a class left empty is cancelled |
| `POST` | `/api/schedule/reschedule/options` | — | — | ✓ | ✓ | Whole-class Reschedule: every coach's time on a date with the rule book's reasons, qualified coaches first (read-only) |
| `POST` | `/api/schedule/reschedule/preview` | — | — | ✓ | ✓ | Whole-class Reschedule: the slot is checked again → a change set preview; a coach clash saves nothing and shows both classes |
| `GET` | `/api/schedule/resync` | — | — | ✓ | ✓ | Re-sync state of every published month (Updating classes… / failed + why) |
| `POST` | `/api/schedule/resync/retry` | — | — | ✓ | ✓ | Retry re-sync: mark published months again (audited) and wake the worker |
| `POST` | `/api/schedule/resync/run` | — | — | ✓ | ✓ | Work the re-sync queue for one month inside this request (the page drives it when no background worker runs) |
| `POST` | `/api/schedule/single/options` | — | — | ✓ | ✓ | One-class options for a student missing classes (engine; nothing saved) |
| `POST` | `/api/schedule/single/preview` | — | — | ✓ | ✓ | Preview booking one class for a student (checked by the engine, nothing saved) |
| `GET` | `/api/schedule/status` | — | — | ✓ | ✓ | Is the engine configured / awake |
| `POST` | `/api/schedule/unlock` | — | — | ✓ | ✓ | Unlock a published month (published sessions stay until the next publish) |
| `POST` | `/api/schedule/upload` | — | — | ✓ (🔒 settings: the master-data Excel) | ✓ (🔒 settings: the master-data Excel) | Excel upload to the engine |
| `PUT` | `/api/security/locks/:page` | — | — | — | 🔒 settings | Turn a page lock on / off |
| `POST` | `/api/security/locks/:page/pin` | — | — | — | 🔒 settings | Set / change a page PIN (current PIN or login password) |
| `PUT` | `/api/security/locks/:page/timer` | — | — | — | 🔒 settings | Group I, I1: lock a page this long after leaving it (15 s / 30 s / 1 min / Off); audited before → after |
| `GET` | `/api/security/mail` | — | — | — | 🔒 settings | E-mail sending: service, sender, whether a key is saved (last 4 characters only), where it comes from |
| `PUT` | `/api/security/mail` | — | — | — | 🔒 settings | Save e-mail sending: service, sender, API key (stored encrypted; empty key = keep the saved one); audited without the key |
| `POST` | `/api/security/mail/test` | — | — | — | 🔒 settings | Send a test e-mail with the saved settings; answers with the service’s own reason when it refuses |
| `GET` | `/api/security/overview` | — | — | — | 🔒 settings | Locks, PIN status, recent access, recovery set-up |
| `POST` | `/api/security/owner-pin/:kind/forgot` | — | — | — | ✓ | Owner: e-mail a single-use, 30-minute link to reset the Force delete PIN or the deletion PIN (confirmed recovery e-mail only; audited) |
| `POST` | `/api/security/owner-pin/:kind/reset` | — | — | — | ✓ | Owner: set a new Force delete PIN or deletion PIN with the e-mailed link (owner signed in; PIN rules checked in the database; audited, never the PIN) |
| `POST` | `/api/security/recover` | — | — | — | ✓ | Reset a page PIN with the e-mailed token (owner signed in) |
| `POST` | `/api/security/recovery-email` | — | — | — | 🔒 settings | Set the recovery e-mail (owner only) and send a verification link |
| `POST` | `/api/security/recovery-email/verify` | — | — | — | ✓ | Confirm the recovery e-mail with the link token |
| `GET` | `/api/sessions` | — | — | ✓ | ✓ | Staff: sessions by date range (optionally one coach) |
| `PUT` | `/api/settings/academy` | — | — | 🔒 settings | 🔒 settings | Settings → Academy: the academy name (used in messages and exports; audited) |
| `PUT` | `/api/settings/accent` | — | — | 🔒 settings | 🔒 settings | Settings → Academy: the accent colour (one of the listed palettes; audited from → to) |
| `POST` | `/api/settings/delete-pin` | — | — | — | 🔒 settings | Settings → Deletion & archive: change the 4-digit deletion PIN (current PIN required; rate-limited; audited) |
| `PUT` | `/api/settings/deletion` | — | — | — | 🔒 settings | Settings → Deletion & archive: coach deletion switches and archive retention (audited) |
| `GET` | `/api/settings/engine-policy` | — | — | 🔒 settings | 🔒 settings | Settings → Engine policy: the saved policy and the engine's defaults (golden hour, held seats, churn budget, weights) |
| `PUT` | `/api/settings/engine-policy` | — | — | 🔒 settings | 🔒 settings | Settings → Engine policy: save (checked by the engine's policy model first; audited before → after) |
| `PUT` | `/api/settings/fees-module` | — | — | — | 🔒 settings | Settings → Academy: Fees module on / off (hidden when off; no fee data is deleted) |
| `DELETE` | `/api/settings/logo` | — | — | 🔒 settings | 🔒 settings | Settings → Academy: remove the academy logo (the board mark with the initials shows again; audited) |
| `PUT` | `/api/settings/logo` | — | — | 🔒 settings | 🔒 settings | Settings → Academy: the academy logo (PNG / JPEG / WebP up to 256 KB, type read from the file itself; audited by fingerprint) |
| `GET` | `/api/settings/tournament-targets` | — | — | 🔒 settings | 🔒 settings | Group I, I3a: outside-tournament targets per level (T3); 0 / empty = no target |
| `PUT` | `/api/settings/tournament-targets` | — | — | — | 🔒 settings | Group I, I3a: save the tournament targets per level (Super Admin only; audited before -> after) |
| `PUT` | `/api/settings/validation` | — | — | 🔒 settings | 🔒 settings | Settings → Validation: the two "Enable Required Details" switches (changes no records; audited) |
| `GET` | `/api/student-tickets` | — | — | ✓ | ✓ | Action Center → Student changes (date tickets synced first; never duplicated) |
| `POST` | `/api/student-tickets/:id/decide` | — | — | ✓ | ✓ | Decide a ticket (applies its previewed change set first, if any); preference: apply now / next month / reject |
| `POST` | `/api/student-tickets/:id/plans` | — | — | ✓ | ✓ | The engine plans of a ticket (Same routine / Best fit / Finish soonest) |
| `POST` | `/api/student-tickets/:id/preview` | — | — | ✓ | ✓ | Preview a chosen plan of a ticket as one change set (nothing changes until it is applied) |
| `POST` | `/api/student-tickets/:id/undo` | — | — | ✓ | ✓ | Undo a ticket decision (its classes come back; the ticket is open again) |
| `GET` | `/api/student-trash` | — | — | — | ✓ | Students → Deleted: students deleted with Delete (restorable), newest first |
| `POST` | `/api/student-trash` | — | — | — | ✓ | Delete students so they can be restored: hidden everywhere, classes, seat and quotas kept; audited |
| `POST` | `/api/student-trash/restore` | — | — | — | ✓ | Restore deleted students as they were (same status, seat, classes); a second Restore changes nothing |
| `POST` | `/api/students` | — | — | ✓ | ✓ | Create a student (name, level, batch type, weekly availability required; Student ID given) |
| `PATCH` | `/api/students/:id` | — | — | ✓ | ✓ | Edit a student: the changed fields, and in `seen` what they were when the form opened (409 when somebody else changed one of them meanwhile) |
| `GET` | `/api/students/:id/academic` | — | ✓ | ✓ | ✓ | Group I, I3a: the academic Student Profile for coaches and Admins (one database function, fixed columns: no contact, fee, note or evidence data); ?month=YYYY-MM&parts=header,syllabus,month,months,tournaments |
| `POST` | `/api/students/:id/break` | — | — | ✓ | ✓ | Break: start, expected end, reason → On break, seat freed, schedule kept as the paused schedule |
| `POST` | `/api/students/:id/break/:breakId/cancel` | — | — | ✓ | ✓ | Cancel a break that should not have been applied (kept in the history as cancelled; the seat comes back if free) |
| `POST` | `/api/students/:id/break/:breakId/extend` | — | — | ✓ | ✓ | Break: a new expected end (audited) |
| `POST` | `/api/students/:id/break/:breakId/resume` | — | — | ✓ | ✓ | Resume (early or on time): Active at once + a Resume — reassign ticket (paused schedule first) |
| `POST` | `/api/students/:id/convert/apply` | — | — | ✓ | ✓ | Convert: the old seat is released at once, the new batch assigned, the chosen plan booked (change set); no plan → Conversion pending |
| `POST` | `/api/students/:id/convert/preview` | — | — | ✓ | ✓ | Convert preview: classes released from the effective date, batches of the new type with a free seat, the engine plans |
| `GET` | `/api/students/:id/fide-history` | — | — | ✓ | ✓ | FIDE history per format (rating and ID changes); tournament names hidden (Records lock) |
| `GET` | `/api/students/:id/fide-history/records` | — | — | 🔒 records | 🔒 records | FIDE history with the tournament names (only after the Achievements / Records unlock) |
| `POST` | `/api/students/:id/leave` | — | — | ✓ | ✓ | Student left: date + reason → Left, out of every future class, batch and build; nothing is deleted |
| `GET` | `/api/students/:id/lifecycle` | — | — | ✓ | ✓ | One student: lifecycle, engine breaks + paused schedules, pending preference change, credit, open tickets |
| `POST` | `/api/students/:id/preference` | — | — | ✓ | ✓ | Change preference time: a pending request + one Action Center ticket (the live schedule is not touched) |
| `GET` | `/api/students/:id/profile` | — | — | ✓ | ✓ | Student Profile header (no contact / fee / record data) |
| `GET` | `/api/students/:id/progress` | — | — | ✓ | ✓ | Class history and curriculum progress (level-up readiness) |
| `POST` | `/api/students/:id/reactivate` | — | — | ✓ | ✓ | Reactivate a past student (same record, same ID) + a Resume — reassign ticket |
| `GET` | `/api/students/:id/sessions` | — | — | ✓ | ✓ | Staff: one student's sessions |
| `GET` | `/api/students/:id/sessions.ics` | — | — | ✓ | ✓ | Staff: one student's schedule as a calendar file |
| `GET` | `/api/students/:id/syllabus` | — | — | ✓ | ✓ | Group I, I2: the current level syllabus — done / waiting / continuing / missed / remaining (any order), extra, Other, removed, marks |
| `POST` | `/api/students/:id/syllabus/marks` | — | — | ✓ | ✓ | Group I, I2: Admin "Mark as learned" — an official topic of any level, or a free concept (goes to Other); audited |
| `POST` | `/api/students/:id/syllabus/marks/:markId/undo` | — | — | ✓ | ✓ | Group I, I2: undo an Admin "Mark as learned" (kept as a reversal, never deleted); audited |
| `GET` | `/api/students/:id/time-preferences` | — | — | ✓ | ✓ | A student's preferred times (ranked starts, strictness, day wishes, temporary changes, source) |
| `PUT` | `/api/students/:id/time-preferences` | — | — | ✓ | ✓ | Save a student's preferred times (validated and audited by the database; the engine follows on its next read) |
| `GET` | `/api/students/:id/timeline` | — | ✓ | ✓ | ✓ | Group I, I4: the performance timeline, month by month (one database function, fixed columns: no contact, fee, note or evidence data); ?months=12 |
| `GET` | `/api/students/past` | — | — | ✓ | ✓ | Past Students: leaving date, reason, level at leaving, last class, Student ID |
| `GET` | `/api/students/status` | — | ✓ | ✓ | ✓ | Lifecycle of every student (Active / On break / Left); staff also get break dates and what is pending |
| `GET` | `/api/supabase/status` | ✓ | ✓ | ✓ | ✓ | Database connection status |
| `GET` | `/api/today/staff` | — | — | ✓ | ✓ | Command Center: classes now & next, approvals, not submitted, quota alerts |
| `GET` | `/api/tournaments` | — | — | ✓ | ✓ | Tournaments of a month: the engine's Sunday tournaments and the academy's own (with Undo) |
| `POST` | `/api/tournaments/plan` | — | — | ✓ | ✓ | Who a tournament on a date converts and who could be added (engine, nothing saved) |
| `POST` | `/api/tournaments/preview` | — | — | ✓ | ✓ | Preview a tournament (conversion + chosen additions), checked by the engine — nothing saved |
| `GET` | `/api/vacant-batches` | — | — | ✓ | ✓ | Vacant batches (shared types with an open seat), the students who still need classes and fit, and the month's fills |
| `POST` | `/api/vacant-batches/assign` | — | — | ✓ | ✓ | Put one student into a vacant batch — suggested (still needs classes) or manual override (reason) — one change set, Undo |
| `GET` | `/api/waiting-lists` | — | — | ✓ | ✓ | Waiting lists: who waits for which weekday and time, in request order (open entries; ?all=1 adds the last 90 days) |
| `POST` | `/api/waiting-lists` | — | — | ✓ | ✓ | Put a student on the waiting list for a weekday and start time (audited) |
| `POST` | `/api/waiting-lists/:id/status` | — | — | ✓ | ✓ | Waiting-list entry: cancel, the parent said no (declined) or withdraw the offer (back to waiting); its preview is discarded |
| `GET` | `/api/waiting-lists/board` | — | — | ✓ | ✓ | The month's auto-offers (first in line, a seat is free) and golden-hour swaps within the churn budget (read-only) |
| `POST` | `/api/waiting-lists/prepare` | — | — | ✓ | ✓ | Send an offer / prepare a swap: the engine checks every change (a change set preview); the entry becomes "offered" (audited) |
| `GET` | `/api/waiting-lists/reoptimise` | — | — | ✓ | ✓ | Better places for students already placed (merge a one-student class, the 1st-choice time), within the churn budget (read-only) |
| `POST` | `/api/waiting-lists/reoptimise/prepare` | — | — | ✓ | ✓ | Prepare a better place: the engine checks every change (a change set preview of kind reoptimise; apply / undo through the change-set routes) |
| `GET` | `/api/weekly-plan` | — | — | ✓ | ✓ | Absolute Schedule: the saved week, the newest proposal for it, the last search, names for the page (no contact data) |
| `POST` | `/api/weekly-plan/apply` | — | — | ✓ | ✓ | Absolute Schedule: one change of the saved week, checked again and saved (audited; Undo: the change set) |
| `GET` | `/api/weekly-plan/changes` | — | — | ✓ | ✓ | Absolute Schedule: the newest changes of the saved week, each with its id for Undo (no contact data) |
| `POST` | `/api/weekly-plan/preview` | — | — | ✓ | ✓ | Absolute Schedule: what one change of the saved week would do, and the rules against it (saves nothing) |
| `POST` | `/api/weekly-plan/search` | — | — | ✓ | ✓ | Absolute Schedule: search one fixed week for the whole academy (a queued engine task; changes no class) |
| `POST` | `/api/weekly-plan/take-over` | — | — | ✓ | ✓ | Absolute Schedule: a proposal becomes the saved week (audited; Undo: the change set) |
| `POST` | `/api/weekly-plan/trial` | — | — | ✓ | ✓ | Absolute Schedule: the newest proposal as this month or the next one, as a trial run (a queued engine task; saves nothing) |
| `GET` | `/api/weekly-plan/trial/:id` | — | — | ✓ | ✓ | Absolute Schedule: a trial run: queued, running, failed, or completed with its report and, for each student by id, the saved month beside it (no contact data) |

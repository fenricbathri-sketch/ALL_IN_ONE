# Clevermate Complete Audit Surface Map

Baseline inventory reference for `full-stack-audit`. During Phase 1, re-scan the codebase dynamically to catch any additions since this map was written.

---

## 1. Web API (`web/server/` & `web/netlify/functions/`)

- **Core & Entrypoints:**
  - `web/server.ts` (Express 5 server, Vite dev / static prod, CSP & security headers, 1 MB JSON default / 12 MB Excel upload limit)
  - `web/server/apiCore.ts` (shared request pipeline, error handling, egress tracking)
  - `web/server/security.ts`, `web/server/mailer.ts`
  - `web/server/core/` (`actor.ts`, `audit.ts`, `autoRepair.ts`, `branding.ts`, `changeSets.ts`, `compress.ts`, `config.ts`, `contactSync.ts`, `dates.ts`, `egress.ts`, `forget.ts`, `http.ts`, `locks.ts`, `photos.ts`, `publish.ts`, `resync.ts`, `router.ts`, `scheduler.ts`, `supabase.ts`)
  - `web/netlify/functions/api.mts`
  - `web/netlify/functions/resync-background.mts`

- **All 29 Route Modules in `web/server/routes/` (`index.ts` → `buildRoutes()`, 234 registered route definitions):**
  1. `absences.ts` (14): `/api/absences`, `/api/my/absences`, `/api/absences/hold`, `/api/absences/cancel`, `/api/absences/reopen`, `/api/absences/:id/options`, `/api/absences/reschedule/preview`, `/api/change-sets`, `/api/change-sets/:id/apply`, `/api/change-sets/:id/undo`, `/api/change-sets/:id/discard`, `/api/schedule/single/options`, `/api/schedule/single/preview`, `/api/class-statuses`
  2. `academyConfig.ts` (4): `GET/PUT /api/academy-config`, `/api/academy-config/preview`, `/api/academy-config/versions`
  3. `accounts.ts` (12): `/api/admin/users`, `/api/admin/users/:id`, `/api/admin/users/:id/reset-password`, `/api/admin/users/:id/delete`, `/api/admin/data/clear-all`, `/api/admin/users/:id/coach`, `/api/account/profile`, `GET/PUT /api/account/availability`, `/api/account/password`, `/api/account/login-id`, `/api/account/display`
  4. `actionCenter.ts` (6): `/api/action-center/fix/preview`, `/api/action-center/fix-all/preview`, `/api/action-center/clashes`, `/api/action-center/clashes/:id/options`, `/api/action-center/clashes/:id/preview`, `/api/action-center/clashes/:id/dismiss`
  5. `attendance.ts` (14): `GET/PUT /api/attendance/approvers`, `/api/attendance/status-summary`, `/api/attendance/finish`, `/api/attendance/requests/:id/withdraw`, `/api/attendance/requests`, `/api/attendance/requests/:id/review`, `/api/attendance/requests/approve-matching`, `/api/attendance/direct`, `/api/attendance/records/:id/reverse`, `/api/attendance/records/:id/correct`, `GET/PUT /api/attendance/quota`, `/api/attendance/history`
  6. `audit.ts` (2): `/api/recent-changes`, `/api/audit/events`
  7. `compensationRequests.ts` (10): `GET/POST /api/compensation-requests`, `/api/compensation-requests/student/:studentId`, `GET/PUT /api/compensation-requests/:id`, `/api/compensation-requests/scan`, `/api/compensation-requests/:id/approve`, `/api/compensation-requests/:id/classes/remove`, `/api/compensation-requests/:id/classes/replace`, `/api/compensation-requests/:id/cancel`
  8. `contacts.ts` (9): `/api/contacts/students`, `/api/contacts/staff`, `GET/PUT /api/contacts/students/:id`, `/api/contacts/staff/:id`, `/api/contacts/photo-upload`, `GET/PUT /api/contacts/settings`, `/api/contacts/birthdays`
  9. `engineEvents.ts` (7): `/api/engine-events`, `/api/engine-events/coach-away`, `/api/engine-events/:id/repair`, `/api/engine-events/auto`, `/api/engine-events/:id/dismiss`, `/api/schedule/reschedule/options`, `/api/schedule/reschedule/preview`
  10. `enginePrefs.ts` (15): `GET/PUT /api/students/:id/time-preferences`, `/api/engine/preferences/infer`, `/api/coaches/:id/max-in-a-row`, `/api/coaches/:id/max-per-week`, `GET/PUT /api/settings/engine-policy`, `/api/engine/learning`, `/api/engine/rule-book`, `/api/engine/switchover`, `/api/engine/shadow`, `/api/engine/shadow/runs/:runId`, `/api/engine/shadow/run`, `/api/engine/shadow/apply`, `/api/engine/shadow/apply/:taskId`
  11. `export.ts` (1): `/api/admin/export`
  12. `fees.ts` (7): `/api/fees/grid`, `/api/fees/summary`, `POST /api/fees/payments`, `PATCH /api/fees/payments/:id`, `/api/fees/payments/:id/void`, `/api/fees/plans`, `/api/fees/history`
  13. `forceDelete.ts` (7): `GET/PUT /api/force-delete/pin`, `GET/POST /api/force-delete/accounts/:id`, `/api/force-delete/students`, `GET/POST /api/force-delete/pages/:page`
  14. `holidays.ts` (3): `/api/holidays`, `/api/holidays/preview`, `/api/holidays/:id/compensate/preview`
  15. `locks.ts` (6): `/api/locks`, `/api/locks/:page/unlock`, `/api/locks/:page/presence`, `/api/locks/:page/lock`, `/api/locks/revoke-all`, `/api/locks/:page/forgot`
  16. `nav.ts` (1): `/api/nav-counts`
  17. `overview.ts` (10): `/api/today/staff`, `/api/students/:id/profile`, `/api/students/:id/progress`, `/api/students/:id/academic`, `/api/students/:id/timeline`, `/api/students/:id/syllabus`, `/api/students/:id/syllabus/marks`, `/api/students/:id/syllabus/marks/:markId/undo`, `GET/PUT /api/month-end`
  18. `people.ts` (8): `/api/people/search`, `/api/people/lookup`, `POST /api/students`, `PATCH /api/students/:id`, `/api/coaches/scheduling`, `/api/coaches/:id/scheduling`, `/api/coach-priority/:level`, `/api/live-version`
  19. `planning.ts` (8): `/api/planning/capacity`, `/api/planning/whatif`, `/api/planning/hiring`, `/api/planning/horizon`, `/api/planning/forecast`, `/api/planning/sandbox`, `/api/planning/smallest-change`, `/api/planning/tasks/:id`
  20. `records.ts` (7): `GET/POST /api/records`, `PATCH/DELETE /api/records/:id`, `/api/records/fide-default`, `GET/PUT /api/records/settings`
  21. `schedule.ts` (17 entries incl. 5 methods on engine proxy): `/api/schedule/months`, `/api/schedule/build`, `/api/schedule/build/:taskId`, `/api/schedule/unlock`, `GET/POST/PUT/PATCH/DELETE /api/schedule/engine/*`, `/api/schedule/upload`, `/api/schedule/publish`, `/api/schedule/resync`, `/api/schedule/resync/run`, `/api/schedule/resync/retry`, `/api/schedule/status`, `GET/PUT /api/schedule/coach-links`
  22. `security.ts` (12): `/api/security/overview`, `/api/security/locks/:page`, `/api/security/locks/:page/pin`, `/api/security/locks/:page/timer`, `/api/security/recovery-email`, `/api/security/recovery-email/verify`, `/api/security/recover`, `/api/security/owner-pin/:kind/forgot`, `/api/security/owner-pin/:kind/reset`, `GET/PUT /api/security/mail`, `/api/security/mail/test`
  23. `sessions.ts` (8): `/api/my/sessions`, `/api/my/sessions.ics`, `/api/sessions`, `/api/students/:id/sessions`, `/api/students/:id/sessions.ics`, `/api/class-reports/markers`, `GET/PUT /api/class-logs/:id/students`
  24. `settings.ts` (10): `GET/PUT /api/settings/tournament-targets`, `/api/settings/academy`, `/api/settings/accent`, `PUT/DELETE /api/settings/logo`, `/api/settings/fees-module`, `/api/settings/validation`, `/api/settings/deletion`, `/api/settings/delete-pin`
  25. `studentLifecycle.ts` (16): `/api/students/status`, `/api/students/past`, `/api/students/:id/lifecycle`, `/api/students/:id/fide-history`, `/api/students/:id/fide-history/records`, `/api/students/:id/convert/preview`, `/api/students/:id/convert/apply`, `/api/students/:id/preference`, `/api/students/:id/break`, `/api/students/:id/leave`, `/api/students/:id/reactivate`, `/api/student-tickets`, `/api/student-tickets/:id/plans`, `/api/student-tickets/:id/preview`, `/api/student-tickets/:id/decide`, `/api/student-tickets/:id/undo`
  26. `system.ts` (5): `/api/health`, `/api/config-status`, `/api/supabase/status`, `/api/branding`, `/api/branding/logo`
  27. `tournaments.ts` (3): `/api/tournaments`, `/api/tournaments/plan`, `/api/tournaments/preview`
  28. `vacantBatches.ts` (2): `/api/vacant-batches`, `/api/vacant-batches/assign`
  29. `waitingLists.ts` (7): `GET/POST /api/waiting-lists`, `/api/waiting-lists/:id/status`, `/api/waiting-lists/board`, `/api/waiting-lists/prepare`, `/api/waiting-lists/reoptimise`, `/api/waiting-lists/reoptimise/prepare`

*(Also verify every target path forwarded through `/api/schedule/engine/*` and `blockedPaths` / `settingsEngine` checks in `web/server/routes/schedule.ts` and `web/server/core/scheduler.ts`.)*

---

## 2. Python Scheduling Engine (`scheduler/app/`, 10 Router Modules, 148 Endpoints)

1. `scheduler/app/routers/attention.py` (4):
   - `GET /api/schedule/{schedule_id}/output3`
   - `GET /api/attention-report/{month}`
   - `GET /api/attention/issues`
   - `POST /api/attention/issues/{issue_id}/resolve`
2. `scheduler/app/routers/clevermate.py` (9):
   - `POST /api/plans/compensation`, `/api/plans/holiday`, `/api/plans/tournament`, `/api/plans/compensation-request`, `/api/plans/compensation-request/context`, `/api/plans/compensation-request/classes`, `/api/plans/student-replan`, `/api/exceptions/apply-many`, `/api/exceptions/revert-many`
3. `scheduler/app/routers/engine.py` (7):
   - `GET /api/engine/suggestions`, `POST /api/engine/suggestions/accept`, `GET /api/engine/smart-batches`, `GET /api/engine/consolidation-advisor`, `POST /api/engine/tasks/enqueue`, `GET /api/engine/tasks/status`, `GET /api/engine/tasks/{task_id}`
4. `scheduler/app/routers/master.py` (41):
   - Upload/template/summary: `POST /api/upload`, `GET /api/download-template`, `GET /api/data/summary`, `GET /api/master/data`, `GET /api/master/stats`
   - Batches: `GET/POST /api/master/batches`, `DELETE /api/master/batches/{batch_id:path}`, `POST /api/master/batches/import-dataset`, `POST /api/master/batches/{batch_id}/members`
   - Students & breaks/lifecycle: `GET/POST /api/master/students`, `DELETE /api/master/students/{student_id}`, `/break`, `/break/{break_id}/resume|cancel|extend`, `/leave`, `/reactivate`, `/review`, `/review/resolve`, `GET /api/master/students-left`, `POST /api/master/student/convert-batch`, `POST /api/master/student/change-level`
   - Coaches & priority matrix: `GET/POST /api/master/coaches`, `GET /api/master/coaches/priority-matrix`, `POST /api/master/coaches/priority/move`, `POST/DELETE /api/master/coaches/priority`, `POST /api/master/coaches/priority/add`, `DELETE /api/master/coaches/{coach_name}`, `GET /api/coach-availability`
   - Deleted records & purge: `GET/POST /api/deleted-records`, `/scope`, `/restore`, `DELETE .../permanent`, `POST /api/master/forget`, `POST /api/master/clear-all`, `DELETE /api/master/all`
5. `scheduler/app/routers/messages.py` (4):
   - `GET /api/schedule/{schedule_id}/output1`, `/coach/{coach_name}/export-excel`, `/coach/{coach_name}/whatsapp`, `/coach/{coach_name}/export-ics`
6. `scheduler/app/routers/month_plans.py` (9):
   - `GET /api/baseline/status`, `/template`, `POST /upload`, `/activate`, `/discard`, `GET /export-active`, `GET /actual-completed`, `POST /generate-next-month`, `/promote-effective`
7. `scheduler/app/routers/schedule.py` (24):
   - `POST /api/schedule/run`, `/generate`, `GET /latest/active`, `GET /exceptions`, `GET /{schedule_id}`, `/output2`, `/export-monthly-excel`, `/validate`, `/output5`, `/student/{student_id}/export-ics`, `POST /month-status`, `POST /{schedule_id}/status`, `/validate-override`, `/manual-edit`, `/assign-student`, `/create-class-for-student`, `POST /{schedule_id}/classes`, `DELETE /{schedule_id}/class/{class_id}`, `GET /api/effective-schedule`, `GET /api/effective-schedule/{month}`, `POST /api/schedule/exception/validate`, `/apply`, `/{exception_id}/revert`, `POST /api/schedule/reassign-batch-coach`
8. `scheduler/app/routers/settings.py` (11):
   - `POST /api/activity/refused`, `GET /api/activity`, `GET /api/health`, `GET /health`, `GET /api/system/egress`, `GET/POST /api/config`, `GET/POST /api/engine/settings`, `GET /api/events/stream`, `GET /api/audit-logs`
9. `scheduler/app/action_center.py` (10):
   - `GET /api/action-center`, `POST /accept`, `/accept-bulk`, `/preview`, `/undo`, `/resolve`, `/snooze`, `/batch-idea/accept`, `GET /student/{student_id}/week`, `GET /coach/{coach}/week`
10. `scheduler/app/engine_v2/api.py` (27):
   - `GET /api/v2/rules`, `POST /api/v2/rules/check`, `POST /api/v2/prefs/infer`, `GET /api/v2/policy/defaults`, `POST /api/v2/policy/validate`, `GET /api/v2/shadow/{month}`, `GET /api/v2/shadow/{month}/runs/{run_id}`, `POST /api/v2/waiting/board`, `POST /api/v2/events/repair`, `POST /api/v2/reschedule/options`, `POST /api/v2/reschedule/check`, `GET /api/v2/action-center`, `POST /api/v2/action-center/fix`, `POST /api/v2/action-center/fix-all`, `POST /api/v2/reschedule/clash`, `GET /api/v2/capacity`, `POST /api/v2/planning/whatif`, `POST /api/v2/planning/hiring`, `POST /api/v2/planning/horizon`, `POST /api/v2/planning/sandbox`, `POST /api/v2/explain/smallest`, `GET /api/v2/learning`, `POST /api/v2/planning/forecast`, `GET /api/v2/switchover`, `POST /api/v2/reoptimise/board`, `POST /api/v2/vacant-batches/board`, `POST /api/v2/vacant-batches/plan`
11. `scheduler/app/main.py` (2 routes + 4 HTTP middlewares + startup event + `engine_queue`):
   - `GET /`, `GET /{full_path:path}`, `startup_event`, auth middleware (`SCHEDULER_TOKEN`), egress/logging middlewares.

---

## 3. Frontend Portals, Pages, and Tabs (`web/src/`)

- **Auth & Account:** Login (Turnstile + forced password change), `/account/password`, `/security/reset-pin`, `/security/verify-email`, `/security/reset-owner-pin`
- **Staff / Admin / Super-Admin Pages (`web/src/pages/`):**
  - `/today` (`TodayPage.tsx`)
  - `/schedule` & `/schedule/:tab` (`SchedulePage.tsx` — all 13 tabs in `SCHEDULE_TAB_LIST`: `day`, `week`, `full`, `students`, `coaches`, `months`, `attention`, `waiting`, `changes`, `capacity`, `workload`, `tournaments`, `holidays`)
  - `/messages` (`MessagesPage.tsx`)
  - `/approvals` (`ApprovalsPage.tsx` — `RequireApprover`)
  - `/students` (`StudentsRoute`), `/students/:id` & `/students/:id/:tab` (`StudentProfilePage.tsx`)
  - `/coaches` (`CoachesRoute`), `/batches` (`BatchesPage.tsx`), `/attendance` (`AttendancePage.tsx`)
  - `/fees` (`FeesPage.tsx`), `/achievements` (`AchievementsPage.tsx`), `/contacts` (`ContactsPage.tsx`), `/audit` (`AuditPage.tsx`), `/month-end` (`MonthEndPage.tsx`)
  - `/settings` & `/settings/:tab` (`SettingsPage.tsx` — all 9 tabs in `SETTINGS_TAB_LIST`: `academy`, `academy-config`, `users`, `holidays`, `validation`, `security`, `deletion`, `import`, `engine`)
- **Coach Portal Pages:**
  - `/workspace` (`RequireCoachRole`)
  - `/curriculum` (`CurriculumRoute`)
  - `/class-reports` (`ClassReportsRoute`)
  - `/my-students` (`MyStudentsPage.tsx`, `CoachStudentPage.tsx`)
  - `/more`, `/more/requests` (`MyRequestsPage.tsx`), `/more/schedule` (`MySchedulePage.tsx`), `/more/profile` (`ProfilePage.tsx`)
- **Feature Modules (`web/src/features/`):** `absences`, `academy`, `account`, `attendance`, `audit`, `coaches`, `compensation`, `contacts`, `fees`, `forceDelete`, `locks`, `people`, `records`, `schedule`, `search`, `sessions`, `settings`, `students`, `today`, `vacantBatches`

---

## 4. Database, Migrations & Documentation Specs

- **Migrations:** 77 SQL files (`web/supabase/migrations/20261103000000` onward) covering `public` and `scheduler` schemas, RLS, `SECURITY DEFINER` RPCs, triggers, and Storage buckets (`people-photos`, `academy-logos`).
- **Feature Specs to verify 100% against:**
  - `docs/FEATURE_MAP.md` (343 rows across Sections A–H)
  - `docs/features/01_contacts.md` through `09_compensation_and_vacant_batches.md` (incl. `07_engine_v2.md`, `07_H0_audit.md`, `07_H2_parity.md`, `08_student_profile_and_syllabus.md`)
  - `docs/PLAN_2026-12-04.md` (Academy branding/accent/logo, Force delete, Clear all, Owner PIN reset, Coach own availability, Engine v2, Security sweep)
  - `docs/SECURITY_MATRIX.md` & `docs/SECURITY_REVIEW_2026-12-05.md`
- **Existing Test Suites & CI:**
  - `.github/workflows/ci.yml`
  - `web/`: `npm run lint`, `npm run build`, `npm run check:contrast`, `npm run test:offline` (`security-offline.ts`, `server/lib/*.test.ts`, `scripts/db/*.test.ts`), `npm run test:unit`, `npm run test:db`, `npm run test:security`, `npm run test:race`, `npm run check:integrity`
  - `scheduler/`: `python -m pytest -q -p no:cacheprovider` (SQLite & `SCHEDULER_TEST_PG_URL` Postgres mode)

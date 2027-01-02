/**
 * Action Center → Absolute Schedule (docs/features/17_absolute_weekly_schedule.md, sections 10, 16 and 17).
 *   GET  /api/weekly-plan          the saved week, the newest good proposal, the last search, students, coaches, batches and the settings the numbers need.
 *                                  Looks a running search up and saves its answer; never starts one
 *   POST /api/weekly-plan/search   { auto } → a search for the whole academy. auto = the page asks by itself: never twice for the same data
 * Steps L3d and L3e, a trial run (section 16): the newest proposal as this month or the next one, beside the saved month. Nothing is saved.
 *   POST /api/weekly-plan/trial      { month } → the engine's task
 *   GET  /api/weekly-plan/trial/:id  its state; its report (numbers only) and side_by_side: both months for each student, by the app's ids
 * Step L4a, the saved week (section 17). No month follows it yet.
 *   POST /api/weekly-plan/preview    one change → the changed classes before and after, and the rules against it. Nothing is saved
 *   POST /api/weekly-plan/apply      the same change, checked again and saved. Undo: POST /api/change-sets/:id/undo
 *   POST /api/weekly-plan/take-over  { proposal, replace } → the proposal becomes the week; `problems`: what was accepted with it
 *   GET  /api/weekly-plan/changes    the newest changes: what, when, who, whose times (ids)
 * Admins and Super Admins only. No contact or fee data. Coaches and families have no route to the plan.
 */
import { ok } from '../core/http';
import type { RouteDef } from '../core/router';
import { lastChanges, previewChange, readChange, saveChange, takeOver } from '../core/weeklyChange';
import { inputHash, readPlan, settleSearch, startSearch, startTrial, trialResult, weeklyPlanDeps as deps, weekStudents } from '../core/weeklyPlan';

interface Names { coaches: { id: string; name: string; active: boolean }[]; batches: { id: string; name: string }[] }

export const weeklyPlanRoutes: RouteDef[] = [
  {
    method: 'GET',
    path: '/api/weekly-plan',
    auth: 'staff',
    summary: 'Absolute Schedule: the saved week, the newest proposal for it, the last search, names for the page (no contact data)',
    handler: async (ctx) => {
      let read = await readPlan(ctx.actor);
      if (await settleSearch(read)) read = await readPlan(ctx.actor);
      const [hash, names, config] = await Promise.all([inputHash(), deps.rpc<Names>('weekly_plan_names', { p_actor: ctx.actor.id }), deps.config()]);
      const p = read.proposal, last = read.last_search;
      return ok({
        success: true, mode: read.mode, on_from: read.on_from, revision: read.revision, week: read.week, revisions: read.revisions,
        proposal: p && { id: p.id, made_at: p.made_at, plan: p.plan, summary: p.summary, accepted_at: p.accepted_at },
        last_search: last && { id: last.id, state: last.state, message: last.message, started_at: last.started_at, finished_at: last.finished_at },
        out_of_date: p?.input_hash !== hash,                 // also without a proposal: the page then asks for a search
        students: weekStudents(read.students, deps.today()).map((s) => ({
          id: s.id, code: s.code, name: s.name, batch_type: s.batch_type, level: s.level, monthly: s.monthly, on_break: s.on_break,
        })),
        coaches: names.coaches.map((c) => ({ id: c.id, name: c.name, active: c.active })),
        batches: names.batches.map((b) => ({ id: b.id, name: b.name })), config,
      });
    },
  },
  {
    method: 'POST',
    path: '/api/weekly-plan/search',
    auth: 'staff',
    summary: 'Absolute Schedule: search one fixed week for the whole academy (a queued engine task; changes no class)',
    handler: async (ctx) => ok({ success: true, ...(await startSearch(ctx.actor, ctx.body?.auto === true)) }),
  },
  {
    method: 'POST',
    path: '/api/weekly-plan/trial',
    auth: 'staff',
    summary: 'Absolute Schedule: the newest proposal as this month or the next one, as a trial run (a queued engine task; saves nothing)',
    handler: async (ctx) => ok({ success: true, ...(await startTrial(ctx.actor, ctx.body?.month)) }),
  },
  {
    method: 'GET',
    path: '/api/weekly-plan/trial/:id',
    auth: 'staff',
    summary: 'Absolute Schedule: a trial run: queued, running, failed, or completed with its report and, for each student by id, the saved month beside it (no contact data)',
    handler: async (ctx) => ok({ success: true, ...(await trialResult(ctx.actor, String(ctx.params.id || ''))) }),
  },
  {
    method: 'POST',
    path: '/api/weekly-plan/preview',
    auth: 'staff',
    summary: 'Absolute Schedule: what one change of the saved week would do, and the rules against it (saves nothing)',
    handler: async (ctx) => ok({ success: true, ...(await previewChange(ctx.actor, readChange(ctx.body))) }),
  },
  {
    method: 'POST',
    path: '/api/weekly-plan/apply',
    auth: 'staff',
    summary: 'Absolute Schedule: one change of the saved week, checked again and saved (audited; Undo: the change set)',
    handler: async (ctx) => ok({ success: true, ...(await saveChange(ctx.actor, readChange(ctx.body))) }),
  },
  {
    method: 'POST',
    path: '/api/weekly-plan/take-over',
    auth: 'staff',
    summary: 'Absolute Schedule: a proposal becomes the saved week (audited; Undo: the change set)',
    handler: async (ctx) => ok({ success: true, ...(await takeOver(ctx.actor, ctx.body)) }),
  },
  {
    method: 'GET',
    path: '/api/weekly-plan/changes',
    auth: 'staff',
    summary: 'Absolute Schedule: the newest changes of the saved week, each with its id for Undo (no contact data)',
    handler: async () => ok({ success: true, changes: await lastChanges() }),
  },
];

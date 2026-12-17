/**
 * Students → Delete that can be undone (MASTER_ENGINEERING_PROMPT Part A5; owner decision 1, 2026-12-13;
 * migration 20261231090000_student_soft_delete).
 *
 *   GET  /api/student-trash            the Deleted tab: who was deleted, when, by whom (Super Admin)
 *   POST /api/student-trash            delete one or many students (hidden, nothing removed)   { ids, reason? }
 *   POST /api/student-trash/restore    put them back exactly as they were (safe to repeat)      { ids }
 *
 * Super Admin only, as the Students-page delete was before; the database checks the role again. Force delete
 * (/api/force-delete/students, Force delete PIN) stays the only permanent delete. The engine reads a deleted student as
 * Left on the delete day and a restored one as active again (scheduler.students), so the only follow-up is the queued
 * re-sync of published months (CLAUDE.md: never re-publish inside a request).
 */
import { HttpError, ok } from '../core/http';
import type { RouteDef } from '../core/router';
import { rpc } from '../core/supabase';
import { queueResync } from '../core/resync';
import { academyToday, monthsFrom } from './studentLifecycle';

export const trashDeps = { rpc, queueResync, today: () => academyToday() };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function ids(body: any): string[] {
  const list = Array.isArray(body?.ids) ? [...new Set(body.ids.map((x: unknown) => String(x || '').trim()))] as string[] : [];
  if (!list.length || list.length > 500) throw new HttpError(400, 'Choose between 1 and 500 students.');
  if (list.some((x) => !UUID.test(x))) throw new HttpError(400, 'Unknown student.');
  return list;
}

/** Before the migration is applied the functions do not exist: say so plainly instead of "something went wrong". */
function notReady(e: any): boolean {
  return /students_(soft_delete|restore|deleted_list)/.test(String(e?.message || '')) || e?.details?.db_code === 'PGRST202' || e?.details?.db_code === '42883';
}
const NOT_READY = 'Deleting students so they can be restored needs the database update 20261231090000_student_soft_delete. Ask the owner to apply it.';

export const studentTrashRoutes: RouteDef[] = [
  {
    method: 'GET',
    path: '/api/student-trash',
    auth: 'super_admin',
    summary: 'Students → Deleted: students deleted with Delete (restorable), newest first',
    handler: async (ctx) => {
      try {
        return ok({ success: true, ready: true, rows: await trashDeps.rpc<any[]>('students_deleted_list', { p_actor: ctx.actor.id }) });
      } catch (e: any) {
        if (notReady(e)) return ok({ success: true, ready: false, rows: [] });
        throw e;
      }
    },
  },
  {
    method: 'POST',
    path: '/api/student-trash',
    auth: 'super_admin',
    summary: 'Delete students so they can be restored: hidden everywhere, classes, seat and quotas kept; audited',
    handler: async (ctx) => {
      const list = ids(ctx.body);
      const reason = String(ctx.body?.reason || '').trim().slice(0, 300) || null;
      let r: any;
      try {
        r = await trashDeps.rpc<any>('students_soft_delete', { p_actor: ctx.actor.id, p_students: list, p_reason: reason });
      } catch (e: any) {
        if (notReady(e)) throw new HttpError(503, NOT_READY, 'not_ready');
        throw e;
      }
      if (!r?.count) throw new HttpError(409, list.length === 1 ? 'This student was already deleted.' : 'These students were already deleted.', 'already_deleted');
      const resync = await trashDeps.queueResync(monthsFrom(String(r.from || trashDeps.today())), `Students deleted: ${(r.codes || []).join(', ')}`.slice(0, 200));
      return ok({ success: true, count: r.count, ids: r.ids, resync });
    },
  },
  {
    method: 'POST',
    path: '/api/student-trash/restore',
    auth: 'super_admin',
    summary: 'Restore deleted students as they were (same status, seat, classes); a second Restore changes nothing',
    handler: async (ctx) => {
      const list = ids(ctx.body);
      let r: any;
      try {
        r = await trashDeps.rpc<any>('students_restore', { p_actor: ctx.actor.id, p_students: list });
      } catch (e: any) {
        if (notReady(e)) throw new HttpError(503, NOT_READY, 'not_ready');
        throw e;
      }
      if (!r?.count) throw new HttpError(409, list.length === 1 ? 'This student was already restored.' : 'These students were already restored.', 'already_restored');
      const resync = await trashDeps.queueResync(monthsFrom(String(r.from || trashDeps.today())), `Students restored: ${(r.codes || []).join(', ')}`.slice(0, 200));
      return ok({ success: true, count: r.count, ids: r.ids, resync });
    },
  },
];

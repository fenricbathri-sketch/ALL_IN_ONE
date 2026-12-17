/**
 * Coach break handover (BREAK_HANDOVER_BUILD_PROMPT Parts 3–5; owner answers 2026-12-14). Coaches → Break handover.
 *
 *   GET  /api/handover/breaks                      the breaks (active first) with their handed-over counts
 *   POST /api/handover/breaks                      Mode A: a coach's break (first – last day; audited; "Coach away" event)
 *   POST /api/handover/breaks/:id/cancel           end the break record (reason; handovers keep their own Undo)
 *   POST /api/handover/pool                        the coach's classes in the window + the ones already handed over
 *   POST /api/handover/evaluate                    one coach tested: takeable / clashing / not eligible / warnings
 *   POST /api/handover/suggest                     per remaining class: level-eligible, clash-free coaches (or none)
 *   POST /api/handover/assign                      hand classes over (Mode A break or Mode B short leave): checked again by
 *                                                  the engine HERE, then one change set applied (audited); published
 *                                                  months re-sync in the background (queueResync)
 *   GET  /api/handover/history?coach_id=           the handovers of a coach (change sets) with Undo
 *   POST /api/handover/:id/undo                    Undo one handover (refused once a class took place / has attendance)
 *
 * Staff only (Admin / Super Admin): coaches get 403 from the router AND from every database function. Student names are
 * returned to staff only (the Remaining classes list, Part 5.3); the copyable request text is built from a whitelist
 * (shared/handover.ts) and never carries them. No route returns fee or contact data.
 * A coach's saved Availability / Preferred timing is never written: an override only lets one class through, with the
 * reason kept on the handover row and in the audit row.
 */
import { HttpError, ok } from '../core/http';
import type { RouteDef } from '../core/router';
import type { Actor } from '../core/actor';
import { getAdmin, rpc } from '../core/supabase';
import { applyChangeSet, discardChangeSet, enginePost, identity, previewChangeSet, undoChangeSet } from '../core/changeSets';
import type { EngineOp } from '../core/changeSets';
import { queueResync } from '../core/resync';
import { academyToday } from '../lib/compensation';
import { batchTypeNames, distinctDays, LeaveType, SHORT_LEAVE_MAX_DAYS } from '../../shared/handover';
import { levelNumber } from '../../shared/levels';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const CLASS_ID = /^[A-Za-z0-9_ :.\-]{1,120}$/;
const MAX_CLASSES = 200;

const uuid = (v: unknown, what = 'id') => {
  const s = String(v || '');
  if (!UUID.test(s)) throw new HttpError(400, `Not a valid ${what}.`);
  return s;
};
const day = (v: unknown, what: string) => {
  const s = String(v || '');
  if (!DATE.test(s)) throw new HttpError(400, `${what} must be a date (YYYY-MM-DD).`);
  return s;
};
const text = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max);

/** [{class_id, date}] from the browser — only ids and dates; everything else comes from the engine. */
function classRefs(v: unknown): { class_id: string; date: string }[] {
  if (!Array.isArray(v) || !v.length) throw new HttpError(400, 'Choose at least one class.');
  if (v.length > MAX_CLASSES) throw new HttpError(413, `At most ${MAX_CLASSES} classes at a time.`);
  const seen = new Set<string>();
  const out: { class_id: string; date: string }[] = [];
  for (const x of v as any[]) {
    const id = String(x?.class_id || '');
    const d = String(x?.date || '');
    if (!CLASS_ID.test(id) || !DATE.test(d)) throw new HttpError(400, 'A class reference is not valid.');
    const k = `${id}|${d}`;
    if (!seen.has(k)) {
      seen.add(k);
      out.push({ class_id: id, date: d });
    }
  }
  return out;
}

/** Everything the handlers reach outside themselves — replaced by fakes in server/lib/handoverRoutes.test.ts. */
export const handoverDeps = {
  today: () => academyToday(),
  identity, enginePost, previewChangeSet, applyChangeSet, discardChangeSet, undoChangeSet, queueResync, rpc,
  async profiles(ids: string[]): Promise<Map<string, { name: string; active: boolean }>> {
    const list = [...new Set(ids.filter(Boolean))];
    if (!list.length) return new Map();
    const { data, error } = await getAdmin().from('profiles').select('id, full_name, account_status').in('id', list);
    if (error) throw new HttpError(500, 'Could not load coaches.');
    return new Map((data || []).map((p: any) => [p.id, { name: String(p.full_name || ''), active: p.account_status === 'active' }]));
  },
  async batchTypeNames(): Promise<Record<string, string>> {
    const { data } = await getAdmin().from('academy_batch_types').select('code, engine_code, name, one_on_one');
    return batchTypeNames((data || []) as Parameters<typeof batchTypeNames>[0]);
  },
  async breaks(): Promise<any[]> {
    const { data, error } = await getAdmin().from('coach_breaks').select('id, coach_id, date_from, date_to, note, status, created_at, cancelled_at, cancel_reason')
      .order('status').order('date_from', { ascending: false }).limit(200);
    if (error) throw new HttpError(500, 'Could not load the breaks (is the database update 20261231120000 applied?).');
    return data || [];
  },
  async breakById(id: string): Promise<any | null> {
    const { data, error } = await getAdmin().from('coach_breaks').select('id, coach_id, date_from, date_to, status').eq('id', id).maybeSingle();
    if (error) throw new HttpError(500, 'Could not load the break.');
    return data;
  },
  async handovers(filter: { original?: string; from?: string; to?: string; breakId?: string; status?: 'active' }): Promise<any[]> {
    let q = getAdmin().from('class_handovers').select('id, change_set_id, break_id, leave_type, session_key, class_date, start_time, time_slot, '
      + 'original_coach_id, cover_coach_id, original_coach_key, cover_coach_key, preference_override_reason, warnings, batch_type, level_number, status, created_at');
    if (filter.original) q = q.eq('original_coach_id', filter.original);
    if (filter.from) q = q.gte('class_date', filter.from);
    if (filter.to) q = q.lte('class_date', filter.to);
    if (filter.breakId) q = q.eq('break_id', filter.breakId);
    if (filter.status) q = q.eq('status', filter.status);
    const { data, error } = await q.order('class_date').order('start_time').limit(1000);
    if (error) throw new HttpError(500, 'Could not load the handovers.');
    return data || [];
  },
  async changeSets(ids: string[]): Promise<Map<string, any>> {
    const list = [...new Set(ids.filter(Boolean))];
    if (!list.length) return new Map();
    const { data } = await getAdmin().from('change_sets').select('id, kind, status, title, created_at, applied_at, undone_at').in('id', list);
    return new Map((data || []).map((c: any) => [c.id, c]));
  },
};
const deps = handoverDeps;

/** Engine key of a Clevermate coach (refused when the coach has no scheduling rules / is unknown to the engine). */
async function coachKeyOf(who: Awaited<ReturnType<typeof identity>>, id: string, what: string): Promise<string> {
  const key = who.coachKey(id);
  if (!key) throw new HttpError(422, `${what} has no scheduling rules yet (Coaches → Scheduling rules), so the engine does not know them.`);
  return key;
}

/** The engine's verdicts for one cover coach, with Clevermate ids. */
async function evaluate(actor: Actor, coverKey: string, refs: { class_id: string; date: string }[]) {
  return deps.enginePost<any>('/api/v2/handover/evaluate', { coach: coverKey, classes: refs }, actor, 'check the coach', 30_000);
}

/** The class as the engine has it now, for the plan and the screen. */
function startOf(slot: string): string | null {
  const m = /^(\d{1,2}):(\d{2})\s*(AM|PM)?/i.exec(String(slot || '').trim());
  if (!m) return null;
  let h = Number(m[1]) % 12;
  if (m[3] && m[3].toUpperCase() === 'PM') h += 12;
  if (!m[3]) h = Number(m[1]);
  return `${String(h).padStart(2, '0')}:${m[2]}`;
}

export const handoverRoutes: RouteDef[] = [
  {
    method: 'GET',
    path: '/api/handover/breaks',
    auth: 'staff',
    summary: 'Break handover: every coach break (active first) with how many of its classes are handed over',
    handler: async () => {
      const list = await deps.breaks();
      const names = await deps.profiles(list.map((b) => b.coach_id));
      const ho = list.length ? await deps.handovers({ status: 'active' }) : [];
      const today = deps.today();
      return ok({
        success: true, today,
        breaks: list.map((b) => ({
          ...b, coach_name: names.get(b.coach_id)?.name || 'Deleted coach',
          handed_over: ho.filter((h) => h.break_id === b.id).length,
          state: b.status !== 'active' ? 'cancelled' : b.date_to < today ? 'ended' : b.date_from > today ? 'upcoming' : 'on_break',
        })),
      });
    },
  },
  {
    method: 'POST',
    path: '/api/handover/breaks',
    auth: 'staff',
    summary: 'Break handover (Mode A): record a coach\'s break, first to last day (audited; also a "Coach away" event)',
    handler: async (ctx) => {
      const coach = uuid(ctx.body?.coach_id, 'coach');
      const from = day(ctx.body?.from_date, 'The first day');
      const to = day(ctx.body?.to_date, 'The last day');
      const r = await deps.rpc<any>('coach_break_create', { p_actor: ctx.actor.id, p_coach: coach, p_from: from, p_to: to, p_note: text(ctx.body?.note, 300) || null });
      return ok({ success: true, id: r.id });
    },
  },
  {
    method: 'POST',
    path: '/api/handover/breaks/:id/cancel',
    auth: 'staff',
    summary: 'Break handover: end a break record (reason required; classes already handed over keep their own Undo)',
    handler: async (ctx) => {
      await deps.rpc('coach_break_cancel', { p_actor: ctx.actor.id, p_id: uuid(ctx.params.id, 'break'), p_reason: text(ctx.body?.reason, 500) });
      return ok({ success: true });
    },
  },
  {
    method: 'POST',
    path: '/api/handover/pool',
    auth: 'staff',
    summary: 'Break handover: the coach\'s classes in the window (Unassigned) and the ones already handed over (Assigned)',
    handler: async (ctx) => {
      const coachId = uuid(ctx.body?.coach_id, 'coach');
      let from = ctx.body?.from_date ? day(ctx.body.from_date, 'The first day') : '';
      let to = ctx.body?.to_date ? day(ctx.body.to_date, 'The last day') : '';
      let breakRow: any = null;
      if (ctx.body?.break_id) {
        breakRow = await deps.breakById(uuid(ctx.body.break_id, 'break'));
        if (!breakRow || breakRow.coach_id !== coachId) throw new HttpError(404, 'Break not found.', 'not_found');
        from = breakRow.date_from;
        to = breakRow.date_to;
      }
      if (!from || !to) throw new HttpError(400, 'Give the first and last day.');
      const who = await deps.identity();
      const key = await coachKeyOf(who, coachId, 'That coach');
      const [p, done, bt] = await Promise.all([
        deps.enginePost<any>('/api/v2/handover/pool', { coach: key, from_date: from, to_date: to }, ctx.actor, 'list the coach\'s classes', 30_000),
        deps.handovers({ original: coachId, from, to, status: 'active' }),
        deps.batchTypeNames(),
      ]);
      const names = await deps.profiles(done.map((h) => h.cover_coach_id));
      const studentName = (code: string, fallback: string) => {
        const id = who.idByCode(code);
        return (id && who.student(id)?.full_name) || fallback || code;
      };
      const classes = (p.classes || []).map((c: any) => ({
        class_id: c.class_id, date: c.date, weekday: c.weekday, time_slot: c.time_slot, end_slot: c.end_slot, start: c.start,
        batch_type: c.batch_type, batch_name: c.batch_name, level: c.level, level_number: levelNumber(c.level),
        is_tournament: Boolean(c.is_tournament), students: c.students,
        // Admin context only (Part 5.3) — never part of the copyable request
        student_names: (c.student_ids || []).map((s: string, i: number) => studentName(s, c.student_names?.[i])),
      }));
      const assigned = done.map((h) => ({
        handover_id: h.id, change_set_id: h.change_set_id, class_id: h.session_key, date: h.class_date, time_slot: h.time_slot,
        start: String(h.start_time || '').slice(0, 5), batch_type: h.batch_type, level_number: h.level_number, leave_type: h.leave_type,
        cover_coach_id: h.cover_coach_id, cover_coach: names.get(h.cover_coach_id)?.name || h.cover_coach_key,
        preference_override_reason: h.preference_override_reason,
      }));
      return ok({ success: true, coach_id: coachId, coach_key: key, from, to, first_open_day: p.first_open_day, today: deps.today(),
                  break: breakRow, classes, assigned, truncated: Boolean(p.truncated), batch_type_names: bt });
    },
  },
  {
    method: 'POST',
    path: '/api/handover/evaluate',
    auth: 'staff',
    summary: 'Break handover: test one coach against the classes — takeable, clashing (with which class), not eligible, warnings',
    handler: async (ctx) => {
      const cover = uuid(ctx.body?.cover_coach_id, 'coach');
      const original = ctx.body?.original_coach_id ? uuid(ctx.body.original_coach_id, 'coach') : null;
      if (original && original === cover) throw new HttpError(400, 'Pick another coach than the one on leave.');
      const refs = classRefs(ctx.body?.classes);
      const who = await deps.identity();
      const key = await coachKeyOf(who, cover, 'That coach');
      const v = await evaluate(ctx.actor, key, refs);
      return ok({
        success: true, cover_coach_id: cover, coach_key: key, total: v.total, takeable: v.takeable, clashing: v.clashing,
        not_eligible: v.not_eligible, blocked: v.blocked, with_warnings: v.with_warnings, match_pct: v.match_pct,
        is_new_coach: (v.own_classes_in_months || 0) === 0, missing: v.missing || [],
        verdicts: (v.verdicts || []).map((x: any) => ({
          class_id: x.class_id, date: x.date, time_slot: x.time_slot, status: x.status, takeable: x.takeable,
          warnings: (x.warnings || []).map((w: any) => ({ kind: w.kind, text: w.text })),
          blockers: (x.blockers || []).map((b: any) => ({ kind: b.kind, text: b.text })),
          clash: x.clash ? { date: x.clash.date, time_slot: x.clash.time_slot, batch_name: x.clash.batch_name || null, students: x.clash.students ?? null, note: x.clash.note || null } : null,
          knows_students: x.knows_students || 0,
        })),
      });
    },
  },
  {
    method: 'POST',
    path: '/api/handover/suggest',
    auth: 'staff',
    summary: 'Break handover: for each remaining class, the coaches who are level-eligible and clash-free (soft warnings shown), or none',
    handler: async (ctx) => {
      const original = uuid(ctx.body?.original_coach_id, 'coach');
      const refs = classRefs(ctx.body?.classes);
      const who = await deps.identity();
      const key = await coachKeyOf(who, original, 'That coach');
      const s = await deps.enginePost<any>('/api/v2/handover/suggest', { classes: refs, exclude: [key] }, ctx.actor, 'look for coaches', 45_000);
      const ids = (s.classes || []).flatMap((c: any) => (c.candidates || []).map((x: any) => who.coachId(x.coach))).filter(Boolean) as string[];
      const names = await deps.profiles(ids);
      return ok({
        success: true,
        classes: (s.classes || []).map((c: any) => ({
          class_id: c.class_id, date: c.date, time_slot: c.time_slot, none: Boolean(c.none), more: c.more || 0,
          candidates: (c.candidates || []).map((x: any) => {
            const id = who.coachId(x.coach);
            return id && names.get(id)?.active !== false ? {
              coach_id: id, name: names.get(id)?.name || x.coach, knows_students: x.knows_students || 0, priority: x.priority,
              warnings: (x.warnings || []).map((w: any) => ({ kind: w.kind, text: w.text })),
            } : null;
          }).filter(Boolean),
        })).map((c: any) => ({ ...c, none: c.candidates.length === 0 })),
      });
    },
  },
  {
    method: 'POST',
    path: '/api/handover/assign',
    auth: 'staff',
    summary: 'Break handover: hand classes to cover coaches — checked again by the engine, one audited change set; never moves the routine',
    handler: async (ctx) => {
      const leave = String(ctx.body?.leave_type || '') as LeaveType;
      if (leave !== 'break' && leave !== 'short_leave') throw new HttpError(400, 'Choose break or short leave.');
      const original = uuid(ctx.body?.original_coach_id, 'coach');
      const raw = Array.isArray(ctx.body?.assignments) ? ctx.body.assignments : [];
      if (!raw.length) throw new HttpError(400, 'Tick at least one class.');
      if (raw.length > MAX_CLASSES) throw new HttpError(413, `At most ${MAX_CLASSES} classes at a time.`);
      const items = raw.map((a: any) => ({
        class_id: String(a?.class_id || ''), date: String(a?.date || ''), cover: uuid(a?.cover_coach_id, 'coach'),
        reason: text(a?.override_reason, 500),
      }));
      if (items.some((a: any) => !CLASS_ID.test(a.class_id) || !DATE.test(a.date))) throw new HttpError(400, 'A class reference is not valid.');
      if (items.some((a: any) => a.cover === original)) throw new HttpError(400, 'A class cannot be handed to the coach who is away.');
      let breakRow: any = null;
      if (leave === 'break') {
        breakRow = await deps.breakById(uuid(ctx.body?.break_id, 'break'));
        if (!breakRow || breakRow.status !== 'active' || breakRow.coach_id !== original) throw new HttpError(409, 'The break was cancelled or belongs to another coach. Open it again.', 'conflict');
        const out = items.find((a: any) => a.date < breakRow.date_from || a.date > breakRow.date_to);
        if (out) throw new HttpError(400, `The class on ${out.date} is outside the break (${breakRow.date_from} – ${breakRow.date_to}).`);
      } else if (distinctDays(items) > SHORT_LEAVE_MAX_DAYS) {
        throw new HttpError(400, `A short leave covers at most ${SHORT_LEAVE_MAX_DAYS} days. For longer, record a break.`);
      }
      const who = await deps.identity();
      const origKey = await coachKeyOf(who, original, 'The coach who is away');
      // the classes as the engine has them NOW (must still be the original coach's)
      const pool = await deps.enginePost<any>('/api/v2/handover/pool', {
        coach: origKey, from_date: items.reduce((m: string, a: any) => (a.date < m ? a.date : m), items[0].date),
        to_date: items.reduce((m: string, a: any) => (a.date > m ? a.date : m), items[0].date),
      }, ctx.actor, 'list the coach\'s classes', 30_000);
      const byRef = new Map<string, any>((pool.classes || []).map((c: any) => [`${c.class_id}|${c.date}`, c]));
      const gone = items.filter((a: any) => !byRef.has(`${a.class_id}|${a.date}`));
      if (gone.length) {
        throw new HttpError(409, `${gone.length} class${gone.length === 1 ? ' is' : 'es are'} no longer with this coach (already handed over, moved or past): ${gone.slice(0, 3).map((g: any) => g.date).join(', ')}. Refresh.`, 'stale');
      }
      // every cover coach checked again by the engine — never trust the browser's verdict
      const byCover = new Map<string, any[]>();
      for (const a of items) byCover.set(a.cover, [...(byCover.get(a.cover) || []), a]);
      const ops: EngineOp[] = [];
      const handovers: any[] = [];
      const coverNames = await deps.profiles([...byCover.keys()]);
      for (const [cover, list] of byCover) {
        if (coverNames.get(cover)?.active === false) throw new HttpError(409, `${coverNames.get(cover)?.name || 'That coach'} is inactive.`, 'conflict');
        const coverKey = await coachKeyOf(who, cover, coverNames.get(cover)?.name || 'That coach');
        const v = await evaluate(ctx.actor, coverKey, list.map((a: any) => ({ class_id: a.class_id, date: a.date })));
        const verdict = new Map<string, any>((v.verdicts || []).map((x: any) => [`${x.class_id}|${x.date}`, x]));
        for (const a of list) {
          const x = verdict.get(`${a.class_id}|${a.date}`);
          const c = byRef.get(`${a.class_id}|${a.date}`);
          if (!x || !x.takeable) {
            const why = x?.status === 'clash' ? 'a clash with their own class' : x?.status === 'not_eligible' ? 'not listed for the level'
              : (x?.blockers || []).map((b: any) => b.text).join(' ') || 'not possible';
            throw new HttpError(409, `${coverNames.get(cover)?.name || coverKey} cannot take ${a.date} ${c?.time_slot || ''}: ${why}. Nothing was handed over.`, 'busy');
          }
          const warnings = (x.warnings || []).map((w: any) => ({ kind: w.kind, rule: w.rule, text: w.text }));
          if (warnings.length && a.reason.length < 3) {
            throw new HttpError(400, `${a.date} ${c.time_slot}: Violates Coach Preference Time — give the override reason (the coach's saved times are not changed).`, 'reason_required',
              { class_id: a.class_id, date: a.date, warnings });
          }
          const reason = warnings.length
            ? `${leave === 'break' ? 'Coach on break' : 'Coach on short leave'} — cover by ${coverKey}; outside their time: ${a.reason}`
            : `${leave === 'break' ? 'Coach on break' : 'Coach on short leave'} — cover by ${coverKey}`;
          const op: EngineOp = { op: 'move_class', class_id: a.class_id, month: a.date.slice(0, 7), date: a.date, to_date: a.date,
            to_start: c.time_slot, to_coach: coverKey, subtype: warnings.length ? 'rule_exception' : 'reschedule', reason: reason.slice(0, 500),
            label: `${a.date} ${c.time_slot} (${origKey}) → ${coverKey}` };
          if (warnings.length) op.violated_rules = (x.warnings || []).map((w: any) => ({ rule_name: w.save_rule || w.rule, reason: a.reason }));
          ops.push(op);
          handovers.push({ session_key: a.class_id, class_date: a.date, start_time: c.start || startOf(c.time_slot), time_slot: c.time_slot,
            original_coach_id: original, original_coach_key: origKey, cover_coach_id: cover, cover_coach_key: coverKey,
            batch_type: c.batch_type || null, level_number: levelNumber(c.level), warnings, preference_override_reason: warnings.length ? a.reason : null });
        }
      }
      const months = [...new Set(items.map((a: any) => a.date.slice(0, 7)))].sort() as string[];
      const n = handovers.length;
      const title = `${leave === 'break' ? 'Break' : 'Short leave'} handover: ${n} class${n === 1 ? '' : 'es'} of ${origKey} → ${[...new Set(handovers.map((h) => h.cover_coach_key))].join(', ')}`.slice(0, 300);
      // the engine checks every op (dry run) before the change set exists; apply checks them again, all-or-nothing
      const id = await deps.previewChangeSet(ctx.actor, 'coach_handover', title, months,
        { leave_type: leave, break_id: breakRow?.id || null, original_coach_id: original, classes: items.map((a: any) => ({ class_id: a.class_id, date: a.date, cover: a.cover })) },
        { leave_type: leave, break_id: breakRow?.id || null, original_coach_id: original, original_coach_key: origKey, handovers, ops });
      try {
        const res: any = await deps.applyChangeSet(ctx.actor, id, async (ms: string[]) => {
          await deps.queueResync(ms, 'Change set (coach handover)', ctx.actor.id);
        });
        return ok({ success: true, change_set_id: id, title, handed_over: n, with_override: handovers.filter((h) => h.warnings.length).length, months: res.months });
      } catch (e) {
        await deps.discardChangeSet(ctx.actor, id).catch(() => undefined);
        throw e;
      }
    },
  },
  {
    method: 'GET',
    path: '/api/handover/history',
    auth: 'staff',
    summary: 'Break handover: the handovers of one coach (or one break), grouped by change set, with Undo state',
    handler: async (ctx) => {
      const coach = ctx.query.get('coach_id') ? uuid(ctx.query.get('coach_id'), 'coach') : undefined;
      const brk = ctx.query.get('break_id') ? uuid(ctx.query.get('break_id'), 'break') : undefined;
      if (!coach && !brk) throw new HttpError(400, 'Choose a coach or a break.');
      const rows = await deps.handovers({ original: coach, breakId: brk });
      const sets = await deps.changeSets(rows.map((r) => r.change_set_id));
      const names = await deps.profiles(rows.flatMap((r) => [r.cover_coach_id, r.original_coach_id]));
      const groups = new Map<string, any>();
      for (const r of rows) {
        const g = groups.get(r.change_set_id) || { change_set_id: r.change_set_id, title: sets.get(r.change_set_id)?.title || 'Handover',
          status: sets.get(r.change_set_id)?.status || 'applied', applied_at: sets.get(r.change_set_id)?.applied_at || r.created_at,
          leave_type: r.leave_type, classes: [] as any[] };
        g.classes.push({ date: r.class_date, time_slot: r.time_slot, batch_type: r.batch_type, level_number: r.level_number, status: r.status,
          cover_coach: names.get(r.cover_coach_id)?.name || r.cover_coach_key, preference_override_reason: r.preference_override_reason });
        groups.set(r.change_set_id, g);
      }
      const today = deps.today();
      return ok({ success: true, groups: [...groups.values()].map((g) => ({ ...g,
        can_undo: g.status === 'applied' && g.classes.every((c: any) => c.status === 'active' && c.date >= today) }))
        .sort((a, b) => String(b.applied_at).localeCompare(String(a.applied_at))) });
    },
  },
  {
    method: 'POST',
    path: '/api/handover/:id/undo',
    auth: 'staff',
    summary: 'Break handover: Undo one handover (the classes go back to the coach; refused once one took place or has attendance)',
    handler: async (ctx) => {
      const id = uuid(ctx.params.id, 'handover');
      const reason = text(ctx.body?.reason, 500);
      if (reason.length < 3) throw new HttpError(400, 'Give a reason (at least 3 characters).');
      // only a coach handover is undone here (every other change set has its own page)
      const cs = (await deps.changeSets([id])).get(id);
      if (!cs || cs.kind !== 'coach_handover') throw new HttpError(404, 'Handover not found.', 'not_found');
      const res = await deps.undoChangeSet(ctx.actor, id, reason, async (ms: string[]) => {
        await deps.queueResync(ms, 'Change set undone (coach handover)', ctx.actor.id);
      });
      return ok({ success: true, ...(res as object) });
    },
  },
];

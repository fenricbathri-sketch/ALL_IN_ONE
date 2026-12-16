/**
 * Coach break handover routes (BREAK_HANDOVER_BUILD_PROMPT Parts 3–5), run through their REAL handlers with fakes for the
 * engine and the database. npm run test:unit / test:offline
 *   • every route is staff-only (a Coach is refused by the router: scripts/security-offline.ts covers the dispatch)
 *   • assign: the engine checks every cover coach AGAIN on the server; a clash / not-eligible class is refused (nothing
 *     handed over); a class outside the coach's time needs the override reason, which goes to the engine as a rule
 *     exception and onto the handover row; the ops keep the date and time and are never "permanent"
 *   • any arbitrary split: 15 of 17 ticked → exactly those 15 become ops; the rest stay with the coach on leave
 *   • a short leave covers at most 2 days; a break only its own days; Undo only for a coach handover
 *   • the "Copy Schedule Request" text carries Date, Day, Time and Batch Type only — never a student's name
 */
import { test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { HttpError } from '../core/http';
import type { RouteContext } from '../core/router';
import { handoverRoutes, handoverDeps } from '../routes/handover';
import { batchTypeNames, requestLine, scheduleRequestText } from '../../shared/handover';
import { STANDARD_BATCH_TYPES } from '../../shared/academyConfig';

const ORIG = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const COVER = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const OTHER = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const BREAK = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const ACTOR = { id: '22222222-2222-4222-8222-222222222222', role: 'admin', username: 'admin1', fullName: 'Admin One', email: 'a@x.invalid', isCoach: false, canApprove: false } as any;
const original = { ...handoverDeps };

const day = (n: number) => `2030-03-${String(n).padStart(2, '0')}`;
const POOL = Array.from({ length: 17 }, (_, i) => ({
  class_id: `CLS_${day(i + 4)}_ALPHA_0600PM`, date: day(i + 4), weekday: 'Monday', time_slot: '06:00 PM', end_slot: '07:00 PM', start: '18:00',
  batch_type: i % 2 ? 'I' : 'G', level: 'Level 3', student_ids: ['CMP001'], student_names: ['Made Up Student'], students: 1,
}));

let calls: { engine: { path: string; body: any }[]; previews: any[]; applied: string[]; discarded: string[]; queued: string[][]; undone: string[] };
let verdict: (cls: string, coach: string) => any;

beforeEach(() => {
  calls = { engine: [], previews: [], applied: [], discarded: [], queued: [], undone: [] };
  verdict = (cls) => ({ status: 'ok', takeable: true, warnings: [], blockers: [] });
  Object.assign(handoverDeps, {
    today: () => '2030-03-01',
    identity: async () => ({
      coachKey: (id: string) => ({ [ORIG]: 'COACH ALPHA', [COVER]: 'COACH BETA', [OTHER]: 'COACH GAMMA' } as any)[id] || null,
      coachId: (k: string) => ({ 'COACH ALPHA': ORIG, 'COACH BETA': COVER, 'COACH GAMMA': OTHER } as any)[k] || null,
      idByCode: () => null, student: () => undefined, code: () => '',
    }) as any,
    enginePost: async (p: string, body: any) => {
      calls.engine.push({ path: p, body });
      if (p.endsWith('/pool')) return { classes: POOL.filter((c) => c.date >= body.from_date && c.date <= body.to_date), first_open_day: body.from_date };
      if (p.endsWith('/evaluate')) {
        const vs = body.classes.map((c: any) => ({ class_id: c.class_id, date: c.date, time_slot: '06:00 PM', ...verdict(c.class_id, body.coach) }));
        return { total: vs.length, takeable: vs.filter((v: any) => v.takeable).length, verdicts: vs, own_classes_in_months: 3 };
      }
      if (p.endsWith('/suggest')) return { classes: body.classes.map((c: any) => ({ ...c, candidates: [{ coach: 'COACH GAMMA', warnings: [], knows_students: 1, priority: 1 }] })) };
      throw new Error(`unexpected engine path ${p}`);
    },
    previewChangeSet: async (_a: any, kind: string, title: string, months: string[], input: any, plan: any) => {
      calls.previews.push({ kind, title, months, input, plan });
      return 'cs-1';
    },
    applyChangeSet: async (_a: any, id: string, resync: (m: string[]) => Promise<void>) => {
      calls.applied.push(id);
      await resync(['2030-03']);
      return { months: ['2030-03'] };
    },
    discardChangeSet: async (_a: any, id: string) => void calls.discarded.push(id),
    undoChangeSet: async (_a: any, id: string) => {
      calls.undone.push(id);
      return { ok: true };
    },
    queueResync: async (m: string[]) => {
      calls.queued.push(m);
      return m;
    },
    rpc: async () => ({ ok: true, id: BREAK }),
    profiles: async (ids: string[]) => new Map(ids.map((id) => [id, { name: id === COVER ? 'Coach Beta' : id === OTHER ? 'Coach Gamma' : 'Coach Alpha', active: true }])),
    batchTypeNames: async () => batchTypeNames(STANDARD_BATCH_TYPES),
    breaks: async () => [],
    breakById: async (id: string) => (id === BREAK ? { id: BREAK, coach_id: ORIG, date_from: day(4), date_to: day(20), status: 'active' } : null),
    handovers: async () => [],
    changeSets: async (ids: string[]) => new Map(ids.map((id) => [id, { id, kind: id === 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee' ? 'holiday' : 'coach_handover', status: 'applied' }])),
  } as any);
});
after(() => Object.assign(handoverDeps, original));

const route = (method: string, p: string) => handoverRoutes.find((x) => x.method === method && x.path === p)!;
const ctx = (body: any = {}, params: Record<string, string> = {}, query = ''): RouteContext => ({
  req: { method: 'POST', path: '/', body } as any, actor: ACTOR, params, query: new URLSearchParams(query), body, cookies: {}, setCookies: [],
});
const refused = async (p: Promise<unknown>, status: number, re?: RegExp) =>
  assert.rejects(p, (e: any) => e instanceof HttpError && e.status === status && (!re || re.test(e.message)));
const assign = (assignments: any[], extra: any = {}) =>
  route('POST', '/api/handover/assign').handler(ctx({ leave_type: 'break', break_id: BREAK, original_coach_id: ORIG, assignments, ...extra }));
const pick = (n: number, cover = COVER, reason = '') => POOL.slice(0, n).map((c) => ({ class_id: c.class_id, date: c.date, cover_coach_id: cover, override_reason: reason }));

test('every handover route is staff-only', () => {
  assert.ok(handoverRoutes.length >= 9);
  for (const r of handoverRoutes) assert.equal(r.auth, 'staff', `${r.method} ${r.path}`);
});

test('any split: 15 of 17 ticked → exactly 15 move_class ops, same date and time, never permanent; one change set, re-synced', async () => {
  const res: any = await assign(pick(15));
  assert.equal(res.body.handed_over, 15);
  assert.equal(calls.previews.length, 1);
  const pv = calls.previews[0];
  assert.equal(pv.kind, 'coach_handover');
  assert.equal(pv.plan.ops.length, 15);
  for (const op of pv.plan.ops) {
    assert.equal(op.op, 'move_class');
    assert.equal(op.to_date, op.date, 'same date');
    assert.equal(op.to_start, '06:00 PM', 'same time');
    assert.equal(op.to_coach, 'COACH BETA');
    assert.equal(op.permanent, undefined, 'the routine after the break never changes');
    assert.equal(op.violated_rules, undefined);
  }
  assert.deepEqual(pv.plan.handovers.map((h: any) => h.session_key), POOL.slice(0, 15).map((c) => c.class_id));
  assert.equal(pv.plan.handovers[0].original_coach_id, ORIG);
  assert.equal(pv.plan.handovers[0].cover_coach_id, COVER);
  assert.equal(pv.plan.handovers[0].start_time, '18:00');
  assert.deepEqual(calls.applied, ['cs-1']);
  assert.deepEqual(calls.queued, [['2030-03']], 'published months re-sync in the background');
});

test('a clash or a not-listed level is refused on the server — nothing handed over', async () => {
  verdict = (cls) => (cls === POOL[2].class_id ? { status: 'clash', takeable: false, warnings: [], blockers: [{ kind: 'clash', text: 'busy' }] } : { status: 'ok', takeable: true, warnings: [] });
  await refused(assign(pick(5)), 409, /clash with their own class/);
  verdict = () => ({ status: 'not_eligible', takeable: false, warnings: [], blockers: [{ kind: 'level', text: 'not listed' }] });
  await refused(assign(pick(1)), 409, /not listed for the level/);
  assert.equal(calls.previews.length, 0);
});

test('outside the coach\'s time: the override reason is required, sent as a rule exception and kept; saved times untouched', async () => {
  verdict = () => ({ status: 'warn', takeable: true, warnings: [{ kind: 'time', rule: 'COACH_WORKING_HOURS', save_rule: 'Coach Working Window', text: 'outside hours' }], blockers: [] });
  await refused(assign(pick(1)), 400, /Violates Coach Preference Time/);
  assert.equal(calls.previews.length, 0);
  await assign(pick(1, COVER, 'Coach agreed by phone'));
  const op = calls.previews[0].plan.ops[0];
  assert.equal(op.subtype, 'rule_exception');
  assert.deepEqual(op.violated_rules, [{ rule_name: 'Coach Working Window', reason: 'Coach agreed by phone' }]);
  assert.equal(calls.previews[0].plan.handovers[0].preference_override_reason, 'Coach agreed by phone');
  assert.ok(!calls.engine.some((c) => /availability|coach-rules|scheduling/.test(c.path)), 'never writes the coach\'s saved times');
});

test('short leave at most 2 days; a break only its own days; the coach away is never the cover; stale classes refused', async () => {
  await refused(route('POST', '/api/handover/assign').handler(ctx({ leave_type: 'short_leave', original_coach_id: ORIG, assignments: pick(3) })), 400, /at most 2 days/);
  const two: any = await route('POST', '/api/handover/assign').handler(ctx({ leave_type: 'short_leave', original_coach_id: ORIG, assignments: pick(2) }));
  assert.equal(two.body.handed_over, 2);
  await refused(assign([{ class_id: 'CLS_X', date: day(25), cover_coach_id: COVER }]), 400, /outside the break/);
  await refused(assign(pick(1, ORIG)), 400, /coach who is away/);
  await refused(assign([{ class_id: 'CLS_GONE', date: day(5), cover_coach_id: COVER }]), 409, /no longer with this coach/);
  await refused(assign([{ class_id: '<script>', date: day(5), cover_coach_id: COVER }]), 400);
});

test('a refused apply leaves no preview behind', async () => {
  handoverDeps.applyChangeSet = async () => {
    throw new HttpError(409, 'The schedule changed since the preview.');
  };
  await refused(assign(pick(2)), 409);
  assert.deepEqual(calls.discarded, ['cs-1']);
});

test('suggestions come back with Clevermate ids; Undo only for a coach handover and with a reason', async () => {
  const s: any = await route('POST', '/api/handover/suggest').handler(ctx({ original_coach_id: ORIG, classes: [{ class_id: POOL[0].class_id, date: POOL[0].date }] }));
  assert.equal(s.body.classes[0].candidates[0].coach_id, OTHER);
  assert.deepEqual(calls.engine.at(-1)!.body.exclude, ['COACH ALPHA'], 'the coach away is never suggested');
  await refused(route('POST', '/api/handover/:id/undo').handler(ctx({ reason: 'x' }, { id: 'ffffffff-ffff-4fff-8fff-ffffffffffff' })), 400, /reason/);
  await refused(route('POST', '/api/handover/:id/undo').handler(ctx({ reason: 'back early' }, { id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee' })), 404);
  await route('POST', '/api/handover/:id/undo').handler(ctx({ reason: 'back early' }, { id: 'ffffffff-ffff-4fff-8fff-ffffffffffff' }));
  assert.deepEqual(calls.undone, ['ffffffff-ffff-4fff-8fff-ffffffffffff']);
});

test('Copy Schedule Request: Date, Day, Time and Batch Type only — never a student', () => {
  const full = POOL.slice(0, 3).map((c) => ({ ...c, student_names: ['Secret Child Name'], student_ids: ['ZZSECRET1'], batch_name: 'Secret Batch', level: 'Level 9' }));
  const txt = scheduleRequestText(full.map((c) => requestLine(c, batchTypeNames(STANDARD_BATCH_TYPES))), { coachName: 'Coach Beta' });
  assert.ok(!/Secret|ZZSECRET|Level 9|Made Up/.test(txt), txt);
  assert.match(txt, /1\. 4 Mar 2030 · Monday · 06:00 PM – 07:00 PM · Group/);
  assert.match(txt, /2\. 5 Mar 2030 · Tuesday · 06:00 PM – 07:00 PM · Individual \(1-to-1\)/);
  // the line type itself has no room for anything else
  assert.deepEqual(Object.keys(requestLine(full[0])).sort(), ['batchType', 'date', 'time']);
});

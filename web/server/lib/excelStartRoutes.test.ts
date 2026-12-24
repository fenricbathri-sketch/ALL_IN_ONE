/**
 * Excel start, steps 3 and 4, through the REAL handlers with fakes for the engine, the database and the accounts. npm run test:unit
 *   • the check saves nothing and sends no date of birth · Save only what was seen · a failed save leaves no account behind
 *   • the engine being away loses no class · a new coach from a card needs the Settings PIN
 */
import { test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { HttpError } from '../core/http';
import type { RouteContext } from '../core/router';
import { excelStartRoutes, startDeps } from '../routes/excelStart';

const original = { ...startDeps };
const ACTOR = { id: '22222222-2222-4222-8222-222222222222', role: 'admin', username: 'admin1' } as any;
const IMP = '33333333-3333-4333-8333-333333333333', Q = '44444444-4444-4444-8444-444444444444', KID = '55555555-5555-4555-8555-555555555555';
const person = (row: number, name: string, dob: string) => ({ row, name, id: '', dob, level: 2, batch_type: 'G', monthly_classes: null, free: {} });
let file: any, known: any, calls: any[], clean: boolean, engineUp: boolean, started: boolean, locked: boolean, taken: Set<string>;

beforeEach(() => {
  calls = []; clean = true; engineUp = true; started = false; locked = false; taken = new Set(['coach.anand']);
  known = { students: [{ id: KID, name: 'Bhavya Demo', code: 'DEMO02', old_codes: [], level: 2, level_unresolved: false, batch_type: 'G', monthly_classes: null, left: false, dob: null }], coaches: [] };
  file = { month: '2026-03', month_now: { locked: false, classes: 0 }, problems: [], coaches: [{ row: 2, name: 'COACH ANAND', dob: '1990-04-12', designation: '', levels: [2], free: {} }],
    students: [person(2, 'Zoya Demo', '2014-03-14'), person(3, 'Bhavya Demo', '2013-02-01')], schedule: [{ row: 3, name: 'Zoya Demo', id: '', classes: [{ date: '2026-03-02', start: '17:00', coach: 'COACH ANAND' }] }] };
  Object.assign(startDeps, {
    rpc: async (fn: string, a: any) => {
      calls.push([fn, a]);
      if (fn === 'excel_people') return known;
      if (fn === 'excel_people_details') return a.p_ids.map((id: string) => ({ id, name: 'Bhavya Demo', levels: [2], has_dob: false, classes: [] }));
      if (fn === 'excel_start_save') return a.p_dry || clean ? { clean: true, import_id: IMP, errors: [], notes: [], seats: 1, questions: 1 } : { clean: false, errors: [{ name: 'Zoya Demo', text: 'Not allowed.' }] };
      if (fn === 'excel_seats_ready') return { ok: true, month: '2026-03', file_name: 'a.xlsx', started, publish: true, total: 3, seats: [{ n: 1, date: '2026-03-02', start: '17:00', coach: 'COACH ANAND', student_id: 'S1' }] };
      if (fn === 'excel_seats_placed') return { ok: true, left: 2 };
      if (fn === 'excel_questions_list') return { questions: [{ id: Q, kind: 'coach', name: 'Coach Anand' }], waiting: [] };
      if (fn === 'excel_question_answer') return { ok: true, import_id: IMP, month: '2026-03', notes: [] };
      return { ok: true };
    },
    schedulerFetch: async (path: string, o: any) => {
      if (path.endsWith('/read')) return { status: 200, json: file, contentType: '' };
      calls.push(['engine', o.body]);
      if (!engineUp) throw new HttpError(503, 'Scheduler is waking up…', 'scheduler_waking');
      return { status: 200, json: { locked }, contentType: '' };
    },
    audit: async (_a: string, action: string) => void calls.push(['audit', action]),
    queueResync: async (m: string[]) => { calls.push(['resync', m]); return m; },
    publishNow: async (_a: any, m: string) => void calls.push(['publish', m]),
    newCoach: async (_a: any, username: string) => {
      if (taken.has(username)) throw new HttpError(409, 'taken');
      calls.push(['account', username]);
      return KID;
    },
    removeAccount: async (id: string) => void calls.push(['removed', id]),
  });
});
after(() => Object.assign(startDeps, original));

const route = (method: string, path: string) => excelStartRoutes.find((r) => r.method === method && r.path === path)!;
const run = async (path: string, body: any = {}, params = {}) =>
  (await route('POST', path).handler({ req: { method: 'POST', path, body } as any, actor: ACTOR, params, query: new URLSearchParams(), body, cookies: {}, setCookies: [] } as RouteContext)).body as any;
const upload = { filename: 'a.xlsx', base64: 'AAAA', publish: true };
const names = () => calls.map((c) => c[0]);
const refused = (p: Promise<unknown>, status: number, re?: RegExp) => assert.rejects(p, (e: any) => e instanceof HttpError && e.status === status && (!re || re.test(e.message)));

test('the check: tried and rolled back, one question, no date of birth in the answer', async () => {
  const { check } = await run('/api/excel-start/check', upload);
  assert.deepEqual([check.stops, check.questions.length, check.questions[0].candidates[0].name, check.classes], [[], 1, 'Bhavya Demo', 1]);
  assert.doesNotMatch(JSON.stringify(check), /2014-03|2013-02|1990-04/);
  assert.equal(calls.find((c) => c[0] === 'excel_start_save')[1].p_dry, true);
  assert.ok(!names().includes('account') && !names().includes('engine'));
});

test('Save: what was seen, a coach account with a free name, the classes, then published', async () => {
  const { check } = await run('/api/excel-start/check', upload);
  calls = [];
  const r = await run('/api/excel-start/save', { ...upload, fingerprint: check.fingerprint });
  assert.deepEqual(names().slice(2), ['account', 'excel_start_save', 'excel_seats_ready', 'engine', 'excel_seats_placed', 'publish'], names().join());
  assert.deepEqual([r.students_new, r.coaches_new, r.questions, r.place.placed, r.place.left, r.place.published], [1, 1, 1, 1, 2, true]);
  assert.equal(calls.find((c) => c[0] === 'account')[1], 'coach.anand2');
  const e = calls.find((c) => c[0] === 'engine')[1];
  assert.deepEqual([e.mode, e.seats], ['new', [{ date: '2026-03-02', start: '17:00', coach: 'COACH ANAND', student_id: 'S1' }]]);
});

test('Save after something changed: look again, nothing made', async () => {
  const { check } = await run('/api/excel-start/check', upload);
  known.students[0].name = 'Bhavya Other';
  await refused(run('/api/excel-start/save', { ...upload, fingerprint: check.fingerprint }), 409, /changed since the check/);
  assert.ok(!names().includes('account'));
});

test('a refused save takes the new accounts away again', async () => {
  const { check } = await run('/api/excel-start/check', upload);
  clean = false;
  await refused(run('/api/excel-start/save', { ...upload, fingerprint: check.fingerprint }), 422, /Zoya Demo: Not allowed/);
  assert.ok(names().includes('removed') && !names().includes('engine'));
});

test('the engine is away: the people are saved and the classes wait', async () => {
  const { check } = await run('/api/excel-start/check', upload);
  engineUp = false;
  const r = await run('/api/excel-start/save', { ...upload, fingerprint: check.fingerprint });
  assert.match(r.place.message, /Try again/);
  assert.ok(!names().includes('excel_seats_placed') && !names().includes('removed'));
  engineUp = true; started = true; locked = true; calls = [];
  const again = await run('/api/excel-start/:id/retry', {}, { id: IMP });
  assert.deepEqual([again.place.placed, names().includes('resync'), names().includes('publish')], [1, true, false], 'a published month is re-synced, never published inside the request');
});

test('a card: a new coach only when the PIN was asked for; the account goes when the answer is refused', async () => {
  const card = route('POST', '/api/excel-start/questions/:id');
  assert.equal(card.pageIf!.page, 'settings');
  assert.equal(card.pageIf!.when({ body: { new_coach: true } } as any), true);
  await refused(run('/api/excel-start/questions/:id', { answer: 'new' }, { id: Q }), 400);
  await refused(run('/api/excel-start/questions/:id', { answer: 'maybe' }, { id: Q }), 400);
  await refused(run('/api/excel-start/questions/:id', { answer: 'new' }, { id: IMP }), 409, /already answered/);
  await run('/api/excel-start/questions/:id', { answer: 'new', new_coach: true }, { id: Q });
  assert.equal(calls.find((c) => c[0] === 'excel_question_answer')[1].p_person, KID);
  const rpcOk = startDeps.rpc;
  startDeps.rpc = (async (fn: string, a: any) => { if (fn === 'excel_question_answer') throw new HttpError(409, 'no'); return rpcOk(fn, a); }) as any;
  await refused(run('/api/excel-start/questions/:id', { answer: 'new', new_coach: true }, { id: Q }), 409);
  assert.ok(names().includes('removed'));
  // the database answered nothing, and the card is gone: it was saved, so the account stays
  calls = [];
  startDeps.rpc = (async (fn: string, a: any) => {
    if (fn === 'excel_question_answer') throw new HttpError(504, 'timeout');
    return fn === 'excel_questions_list' && calls.some((c) => c[0] === 'account') ? { questions: [] } : rpcOk(fn, a);
  }) as any;
  await refused(run('/api/excel-start/questions/:id', { answer: 'new', new_coach: true }, { id: Q }), 502, /may be saved already/);
  assert.ok(!names().includes('removed'));
});

test('files: only .xlsx, not empty, not too big', async () => {
  await refused(run('/api/excel-start/check', { filename: 'a.xls', base64: 'AAAA' }), 400);
  await refused(run('/api/excel-start/check', { filename: 'a.xlsx', base64: '' }), 413);
});

test('APP-09: more answers than people a file can hold is refused, never cut at 5,000; nothing is read or saved', async () => {
  const many: Record<string, unknown> = {};
  for (let i = 0; i < 10_001; i++) many[`k${i}`] = { answer: 'new' };
  calls.length = 0;
  await refused(run('/api/excel-start/check', { ...upload, answers: many }), 400, /answers/);
  await refused(run('/api/excel-start/save', { ...upload, answers: many, fingerprint: 'x' }), 400, /answers/);
  assert.deepEqual(names().filter((n) => n.startsWith('excel_start_save')), []);
  const fine: Record<string, unknown> = {};
  for (let i = 0; i < 10_000; i++) fine[`k${i}`] = { answer: 'new' };
  await run('/api/excel-start/check', { ...upload, answers: fine });   // the limit itself is read in full
});

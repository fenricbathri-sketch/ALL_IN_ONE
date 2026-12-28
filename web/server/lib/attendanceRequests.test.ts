/**
 * DB-02 (full fix 2026-12-23): the "over quota" hint on a pending request uses the same seat data as the approved allowance.
 * A seat given by a compensation request is an explicit extra (owner Q94, public.attendance_quota_rows counts one class of
 * allowance for it), so at zero remaining it is not flagged; a regular seat is. Runs listRequests with stand-in clients.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { listRequests, onlyMine, rejections, requestIds, uuidList } from '../routes/attendance';

const KID = '00000000-0000-4000-8000-000000000001';
const S_REG = '00000000-0000-4000-8000-0000000000a1';
const S_EXTRA = '00000000-0000-4000-8000-0000000000a2';

function fakeAdmin(tables: Record<string, any[]>) {
  const b = (table: string): any => {
    const order: [string, boolean][] = [];
    let limit = Infinity;
    const q: any = {
      select: () => q, eq: () => q, gte: () => q, lte: () => q, in: () => q,
      order: (col: string, o?: { ascending?: boolean }) => { order.push([col, o?.ascending !== false]); return q; },
      limit: (n: number) => { limit = n; return q; },
      then: (resolve: (v: any) => void) => {
        const rows = [...(tables[table] || [])].sort((a, z) => {
          for (const [c, up] of order) if (a[c] !== z[c]) return (a[c] < z[c] ? -1 : 1) * (up ? 1 : -1);
          return 0;
        });
        resolve({ data: rows.slice(0, limit), error: null });
      },
    };
    return q;
  };
  return { from: (t: string) => b(t) };
}

const request = (id: string, session_id: string | null, decision = 'pending', status = 'pending') => ({
  id, session_id, session_key: session_id ? `K-${session_id}` : 'manual', coach_id: 'c1', class_date: '2030-03-12', start_time: '17:00:00',
  batch_label: null, status, submitted_at: '2030-03-12T13:00:00Z', reviewed_by: null, reviewed_at: null, review_note: null, class_log_id: null,
  coach: { full_name: 'Coach' }, attendance_request_students: [{ student_id: KID, decision, reject_reason: null, students: { full_name: 'Made Up', level: 3, student_code: null } }],
});
const sessionRow = (id: string, compensation: object | null) => ({
  id, coach_id: 'c1', class_date: '2030-03-12', class_session_students: [{ student_id: KID, compensation, students: { full_name: 'Made Up' } }],
});
const ctx = { query: new URLSearchParams(), actor: { id: 'a1', role: 'admin', canApprove: true } } as any;

async function flags(remaining: number | null, opts: { failQuota?: boolean } = {}) {
  const admin = fakeAdmin({
    attendance_requests: [request('r-reg', S_REG), request('r-extra', S_EXTRA), request('r-manual', null), request('r-done', S_REG, 'approved', 'approved')],
    class_sessions: [sessionRow(S_REG, null), sessionRow(S_EXTRA, { kind: 'request', request_id: 'x' })],
    batches: [],
  });
  const rpc = (async (fn: string) => {
    assert.equal(fn, 'attendance_quota_rows');
    if (opts.failQuota) throw new Error('down');
    return [{ student_id: KID, remaining }];
  }) as any;
  const { requests: rows } = await listRequests(ctx, { admin, rpc });
  return Object.fromEntries(rows.map((r: any) => [r.id, r.students[0].over_quota]));
}

test('at zero remaining: a regular seat is flagged, a compensation-request seat (an extra) is not', async () => {
  assert.deepEqual(await flags(0), { 'r-reg': true, 'r-extra': false, 'r-manual': true, 'r-done': false });
});

test('inverse: with classes left nothing is flagged; with the quota unknown or unreadable nothing is flagged', async () => {
  assert.deepEqual(await flags(2), { 'r-reg': false, 'r-extra': false, 'r-manual': false, 'r-done': false });
  assert.deepEqual(await flags(null), { 'r-reg': false, 'r-extra': false, 'r-manual': false, 'r-done': false });
  assert.deepEqual(await flags(0, { failQuota: true }), { 'r-reg': false, 'r-extra': false, 'r-manual': false, 'r-done': false });
});

// APP-07: the pending inbox is read oldest first and says when more are waiting; "approve all that match" takes at most 200, said so
const many = (n: number) => Array.from({ length: n }, (_, i) => ({ ...request(`r${String(i).padStart(3, '0')}`, null),
  class_date: `2030-0${1 + Math.floor(i / 100)}-${String(1 + (i % 28)).padStart(2, '0')}`, start_time: '17:00:00' }));
const inbox = async (n: number, limit?: string) => listRequests(
  { query: new URLSearchParams(limit ? { limit } : {}), actor: { id: 'a1', role: 'admin', canApprove: true } } as any,
  { admin: fakeAdmin({ attendance_requests: many(n), class_sessions: [], batches: [] }), rpc: (async () => []) as any });

test('APP-07: 199 / 200 / 201 pending: the oldest 200 are shown and `more` says the rest are waiting', async () => {
  for (const [n, shown, more] of [[199, 199, false], [200, 200, false], [201, 200, true]] as const) {
    const r = await inbox(n);
    assert.deepEqual([r.requests.length, r.more], [shown, more], `${n} pending`);
  }
  const r = await inbox(201);
  const newest = many(201).map((x) => x.class_date).sort().at(-1);
  assert.ok(r.requests.every((x: any) => x.class_date <= newest!) && !r.requests.some((x: any) => x.id === 'r200' && x.class_date === newest),
    'the newest waits, never the oldest');
  assert.equal((await inbox(600, 'abc')).requests.length, 200, 'a bad limit falls back to 200');
  assert.equal((await inbox(600, '500')).requests.length, 500);
});

test('APP-07: approve-matching refuses more than 200 with a message instead of cutting the list', () => {
  const id = (i: number) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`;
  assert.equal(requestIds(Array.from({ length: 200 }, (_, i) => id(i))).length, 200);
  assert.equal(requestIds([id(1), id(1), id(2)]).length, 2, 'the same request twice counts once');
  assert.throws(() => requestIds(Array.from({ length: 201 }, (_, i) => id(i))), /At most 200 requests at a time \(201 were sent\)\. Nothing was approved\./);
  assert.throws(() => requestIds([]), /Choose the requests/);
  assert.throws(() => requestIds([id(1), 'x']), /Invalid request/);
});

test('a tournament of 100 players: everyone is sent, approved or rejected; nobody is cut off (class kind, rule 3)', () => {
  const ids = Array.from({ length: 100 }, (_, n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`);
  assert.equal(uuidList(ids).length, 100);
  assert.equal(rejections(ids.map((student_id) => ({ student_id, reason: 'Not there' }))).length, 100);
  assert.throws(() => uuidList(Array(501).fill(KID)), /max 500/);
  assert.throws(() => rejections(Array(501).fill({ student_id: KID, reason: 'x' })), /max 500/);
  assert.throws(() => rejections([{ student_id: KID, reason: '' }]), /needs a reason/);
});

test('My students of an Admin / Super Admin who teaches: assigned to me or in my classes that month, nobody else', async () => {
  const asked: [string, unknown][] = [];
  const client = (res: any) => ({ from: () => { const q: any = { select: () => q, eq: (c: string, v: unknown) => { asked.push([c, v]); return q; }, then: (ok: any) => ok(res) }; return q; } });
  const rows = [
    { student_id: 'assigned', coach_id: 'me' }, { student_id: 'taught', coach_id: 'other' },
    { student_id: 'foreign', coach_id: 'other' }, { student_id: 'nobody', coach_id: null },
  ];
  const mine = await onlyMine(client({ data: [{ id: 'x', class_session_students: [{ student_id: 'taught' }] }], error: null }), 'me', '2030-03', rows);
  assert.deepEqual(mine.map((r) => r.student_id), ['assigned', 'taught']);
  assert.deepEqual(asked, [['coach_id', 'me'], ['month', '2030-03']]);
  // a failed read is an error, never the whole academy
  await assert.rejects(onlyMine(client({ data: null, error: { message: 'down' } }), 'me', '2030-03', rows), /Could not load your students/);
});

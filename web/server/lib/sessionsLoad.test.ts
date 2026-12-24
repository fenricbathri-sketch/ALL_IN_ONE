/**
 * APP-02 (2026-12-23): a student's schedule and calendar keep every booking in the asked dates, however long their history,
 * and no list is cut at the API's row limit. Runs loadSessions against an in-memory stand-in for the PostgREST client that
 * returns at most 1,000 rows per request (Supabase's default), like the real API. What the stand-in cannot prove (the real
 * PostgREST filter on an embedded table) is listed in docs/fixes/FULL_FIX_LEDGER_2026-12-23.md.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadSessions } from '../routes/sessions';

const MAX_ROWS = 1000;
type Row = Record<string, any>;

function fakeAdmin(tables: { class_sessions: Row[]; class_session_students: Row[]; students: Row[] }) {
  const requests: string[] = [];
  const student = (id: string) => tables.students.find((s) => s.id === id);
  const sessionOf = (id: string) => tables.class_sessions.find((s) => s.id === id);
  function builder(table: string) {
    const f: { col: string; op: string; val: any }[] = [];
    const order: string[] = [];
    let from: number | null = null;
    let to: number | null = null;
    let cols = '';
    const b: any = {
      select(c: string) { cols = c; return b; },
      eq(col: string, val: any) { f.push({ col, op: 'eq', val }); return b; },
      gte(col: string, val: any) { f.push({ col, op: 'gte', val }); return b; },
      lte(col: string, val: any) { f.push({ col, op: 'lte', val }); return b; },
      in(col: string, val: any[]) { f.push({ col, op: 'in', val }); return b; },
      order(col: string) { order.push(col); return b; },
      range(a: number, z: number) { from = a; to = z; return b; },
      then(resolve: (v: any) => void) {
        requests.push(table);
        let rows: Row[] = table === 'class_sessions'
          ? tables.class_sessions.map((s) => ({ ...s, class_session_students: tables.class_session_students
            .filter((x) => x.session_id === s.id).map((x) => ({ compensation: x.compensation ?? null, students: student(x.student_id) || null })) }))
          : tables.class_session_students.map((x) => ({ ...x, class_sessions: sessionOf(x.session_id) }));
        const get = (r: Row, col: string) => col.split('.').reduce((v, k) => (v == null ? v : v[k]), r as any);
        for (const { col, op, val } of f) {
          rows = rows.filter((r) => {
            const v = get(r, col);
            return op === 'eq' ? v === val : op === 'gte' ? v >= val : op === 'lte' ? v <= val : (val as any[]).includes(v);
          });
        }
        if (cols.includes('class_sessions!inner')) rows = rows.filter((r) => r.class_sessions);
        rows.sort((a, z) => { for (const c of order) { const x = get(a, c); const y = get(z, c); if (x !== y) return x < y ? -1 : 1; } return 0; });
        const start = from ?? 0;
        const end = Math.min(to ?? Infinity, start + MAX_ROWS - 1);
        resolve({ data: rows.slice(start, end + 1), error: null });
      },
    };
    return b;
  }
  return { admin: { from: (t: string) => builder(t) }, requests };
}

const day = (n: number) => new Date(Date.UTC(2023, 0, 1) + n * 86_400_000).toISOString().slice(0, 10);
const S = '00000000-0000-4000-8000-0000000000aa';

function school() {
  const tables = { class_sessions: [] as Row[], class_session_students: [] as Row[], students: [] as Row[] };
  tables.students.push({ id: S, full_name: 'Test Student', level: 3, student_code: 'CM00001' });
  tables.students.push({ id: 'other', full_name: 'Other Student', level: 3, student_code: 'CM00002' });
  // 1,100 days of history (2023 to early 2026), one class a day: more mappings than any single request returns
  for (let n = 0; n < 1100; n++) {
    const id = `old-${String(n).padStart(4, '0')}`;
    tables.class_sessions.push({ id, session_key: id, class_date: day(n), start_time: '17:00', status: 'scheduled', coach_id: 'c1' });
    tables.class_session_students.push({ session_id: id, student_id: S });
  }
  return tables;
}

test('a student with 1,100 older bookings still sees the selected month, with the full roster', async () => {
  const t = school();
  t.class_sessions.push({ id: 'jan-a', session_key: 'jan-a', class_date: '2027-01-11', start_time: '17:00', status: 'scheduled', coach_id: 'c1' });
  t.class_session_students.push({ session_id: 'jan-a', student_id: S }, { session_id: 'jan-a', student_id: 'other' });
  const { admin } = fakeAdmin(t);
  const rows = await loadSessions({ from: '2027-01-01', to: '2027-01-31', studentId: S }, admin);
  assert.deepEqual(rows.map((r) => r.id), ['jan-a']);
  assert.deepEqual(rows[0].students.map((s) => s.id).sort(), [S, 'other'].sort(), 'the whole roster, not only this student');
});

test('a student absent from the selected month gets an empty list (and no other student\'s classes)', async () => {
  const t = school();
  t.class_sessions.push({ id: 'jan-b', session_key: 'jan-b', class_date: '2027-01-12', start_time: '17:00', status: 'scheduled', coach_id: 'c1' });
  t.class_session_students.push({ session_id: 'jan-b', student_id: 'other' });
  const { admin } = fakeAdmin(t);
  assert.deepEqual(await loadSessions({ from: '2027-01-01', to: '2027-01-31', studentId: S }, admin), []);
});

test('more than 1,000 sessions in the range: every one, once, in date and time order (ties by id)', async () => {
  const t = { class_sessions: [] as Row[], class_session_students: [] as Row[], students: [] as Row[] };
  for (let n = 0; n < 2101; n++) {   // 3 classes at the same start time on each day of two months
    const d = `2027-01-${String((n % 31) + 1).padStart(2, '0')}`;
    t.class_sessions.push({ id: `s-${String(n).padStart(5, '0')}`, session_key: `k${n}`, class_date: d, start_time: '17:00', status: n % 50 ? 'scheduled' : 'cancelled', coach_id: n % 2 ? 'c1' : 'c2' });
  }
  const { admin, requests } = fakeAdmin(t);
  const rows = await loadSessions({ from: '2027-01-01', to: '2027-01-31' }, admin);
  const want = t.class_sessions.filter((s) => s.status === 'scheduled');
  assert.equal(rows.length, want.length, 'nothing cut at the row limit');
  assert.equal(new Set(rows.map((r) => r.id)).size, rows.length, 'no session twice');
  for (let i = 1; i < rows.length; i++) {
    const a = rows[i - 1]; const z = rows[i];
    assert.ok(a.class_date < z.class_date || (a.class_date === z.class_date && (a.start_time < z.start_time || (a.start_time === z.start_time && a.id < z.id))));
  }
  assert.ok(requests.length >= 3, 'read in pages');
  const coach = await loadSessions({ from: '2027-01-01', to: '2027-01-31', coachId: 'c1', includeCancelled: true }, admin);
  assert.equal(coach.length, t.class_sessions.filter((s) => s.coach_id === 'c1').length, 'coach scope and cancelled kept');
});

test('date boundaries: the first and last day are in, the days around them are out', async () => {
  const t = school();
  for (const [id, d] of [['b0', '2026-12-31'], ['b1', '2027-01-01'], ['b2', '2027-01-31'], ['b3', '2027-02-01']]) {
    t.class_sessions.push({ id, session_key: id, class_date: d, start_time: '17:00', status: 'scheduled', coach_id: 'c1' });
    t.class_session_students.push({ session_id: id, student_id: S });
  }
  const { admin } = fakeAdmin(t);
  assert.deepEqual((await loadSessions({ from: '2027-01-01', to: '2027-01-31', studentId: S }, admin)).map((r) => r.id), ['b1', 'b2']);
});

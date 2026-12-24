/**
 * Class kind (owner master rule 2026-12-23, docs/features/15_class_kind.md; Q128) — migration 20261231250000 on PGlite.
 *   • the configuration: Levels 3–10 play the Sunday tournaments in pairs (3&4, 5&6, 7&8, 9&10), Levels 1–2 do not; no cap
 *     on players and no most-a-month limit; one new version with its snapshot and one audit row (a change with history)
 *   • attendance_quota_rows: a seat in an EXTRA tournament is counted as attended but never uses a class of the month; a
 *     tournament published before the rule (no `extra`) still uses one; a make-up seat in an extra tournament stays a make-up
 * npm run test:db (PGlite; no Supabase). All names are made up.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestDb, TestDb } from './harness';

let t: TestDb;
let admin: string;
let coach: string;
let TODAY: string;
let MONTH: string;
const fn = async <T = any>(sql: string, params: unknown[] = []) => (await t.service<any>(`select ${sql} as r`, params))[0].r as T;

before(async () => {
  t = await createTestDb();
  admin = await t.createAccount({ role: 'admin' });
  await t.service(`update public.profiles set can_approve_attendance = true where id = $1`, [admin]);
  coach = await t.createAccount({ role: 'coach' });
  const d = (await t.service(`select public.ist_today()::text today, to_char(public.ist_today(), 'YYYY-MM') m`))[0];
  TODAY = d.today;
  MONTH = d.m;
});
after(async () => t.close());

test('the Sunday pairs, Levels 1–2 not eligible, tournaments without limits — saved as a change with history', async () => {
  const levels = await t.service<any>(`select level_number n, tournament_day d, tournament_group g from public.curriculum_levels order by 1`);
  for (const l of levels) {
    const n = Number(l.n);
    if (n >= 3 && n <= 10) assert.deepEqual([l.d, Number(l.g)], ['sunday', n % 2 ? n : n - 1], `Level ${n}`);
    else assert.deepEqual([l.d, l.g], ['none', null], `Level ${n}`);
  }
  assert.ok(levels.some((l: any) => Number(l.n) === 10), 'the made-up academy has Levels 1–10');
  const cfg = await fn<any>(`public.academy_config_json()`);
  assert.deepEqual([cfg.tournaments.max_size, cfg.tournaments.per_student_per_month], [null, null]);
  const v = await t.service<any>(`select version from public.academy_config_versions where reason like 'Owner decision 2026-12-23 (class kind)%'`);
  assert.equal(v.length, 1, 'one new version with its snapshot');
  const audits = await t.service<any>(`select count(*)::int n from public.audit_logs where action = 'academy_config.updated' and target_id = $1`, [String(v[0].version)]);
  assert.equal(audits[0].n, 1);
});

test('an extra tournament is counted as attended but never uses a class of the month (Q128)', async () => {
  const kid = (await t.service(`insert into public.students (full_name, level, joining_date, student_code, batch_type, assigned_coach_id)
    values ('Made Up Player', 3, '2026-01-01', 'CMKIND1', 'G', $1) returning id`, [coach]))[0].id;
  await fn(`public.set_monthly_quota($1, $2, $3, 1)`, [admin, kid, MONTH]);
  const t3 = (extra: boolean) => ({ kind: 'by_hand', label: 'Level 3 + Level 4 Tournament', levels: ['Level 3', 'Level 4'], duration_minutes: 60, ...(extra ? { extra: true } : {}) });
  await t.service(`select public.publish_class_sessions($1, $2::jsonb)`, [MONTH, JSON.stringify([
    { session_key: 'KIND_REG', date: TODAY, start_time: '17:00', coach_id: coach, coach_name: 'COACH ONE', batch_label: 'G Level 3', student_ids: [kid] },
    { session_key: 'KIND_EXTRA', date: TODAY, start_time: '19:00', coach_id: coach, coach_name: 'COACH ONE', batch_label: 'Tournament', student_ids: [kid],
      kind: 'tournament', tournament: t3(true) },
    { session_key: 'KIND_OLD', date: TODAY, start_time: '20:00', coach_id: coach, coach_name: 'COACH ONE', batch_label: 'Tournament', student_ids: [kid],
      kind: 'tournament', tournament: t3(false) }])]);
  const sid = async (k: string) => (await t.service(`select id from public.class_sessions where session_key = $1`, [k]))[0].id;
  const q = async () => (await t.service(`select * from public.attendance_quota_rows($1, $2, $3)`, [admin, MONTH, kid]))[0];
  await fn(`public.attendance_direct($1, $2::uuid[], $3, null, null)`, [admin, `{${kid}}`, await sid('KIND_REG')]);
  await fn(`public.attendance_direct($1, $2::uuid[], $3, null, null)`, [admin, `{${kid}}`, await sid('KIND_EXTRA')]);
  const r = await q();
  assert.deepEqual([r.completed, r.remaining, r.over_quota], [2, 0, false], 'the extra tournament brings its own allowance');
  await fn(`public.attendance_direct($1, $2::uuid[], $3, null, null)`, [admin, `{${kid}}`, await sid('KIND_OLD')]);
  assert.deepEqual([(await q()).completed, (await q()).over_quota], [3, true], 'a tournament without `extra` still uses a class');
});

test('attendance of a tournament with 45 players: the coach presses Finish class, an admin approves 44 and rejects one; and an admin records one directly (rule 3: no limit)', async () => {
  const kids: string[] = [];
  for (let n = 0; n < 45; n++) kids.push((await t.service<any>(`insert into public.students (full_name, level, joining_date, student_code, batch_type, assigned_coach_id)
    values ($1, 3, '2026-01-01', $2, 'G', $3) returning id`, [`Made Up Player ${n}`, `CMBIG${n}`, coach]))[0].id);
  const big = (session_key: string, start_time: string) => ({ session_key, date: TODAY, start_time, coach_id: coach, coach_name: 'COACH ONE', batch_label: 'Tournament',
    student_ids: kids, kind: 'tournament', tournament: { kind: 'by_hand', label: 'Level 3 Tournament', levels: ['Level 3'], duration_minutes: 60, extra: true } });
  await t.service(`select public.publish_class_sessions($1, $2::jsonb)`, [MONTH, JSON.stringify([big('KIND_BIG', '00:00'), big('KIND_BIG2', '00:00:30')])]);
  const sid = async (k: string) => (await t.service(`select id from public.class_sessions where session_key = $1`, [k]))[0].id;
  const all = `{${kids.join(',')}}`;
  const sent = await fn<any>(`public.finish_class($1, $2, null, $3::uuid[], $4::jsonb)`,
    [coach, await sid('KIND_BIG'), all, JSON.stringify({ topic: 'Tournament', homework: '', notes: '', class_type: 'general' })]);
  assert.equal(sent.ok, true, sent.message);
  const done = await fn<any>(`public.attendance_review($1, $2, $3::uuid[], $4::jsonb, null)`,
    [admin, sent.request_id, `{${kids.slice(1).join(',')}}`, JSON.stringify([{ student_id: kids[0], reason: 'Not there' }])]);
  assert.equal(done.ok, true, done.message);
  const decided = await t.service<any>(`select decision, count(*)::int n from public.attendance_request_students where request_id = $1 group by 1 order by 1`, [sent.request_id]);
  assert.deepEqual(decided.map((d: any) => [d.decision, d.n]), [['approved', 44], ['rejected', 1]]);
  const direct = await fn<any>(`public.attendance_direct($1, $2::uuid[], $3, null, null)`, [admin, all, await sid('KIND_BIG2')]);
  assert.deepEqual([direct.ok, direct.added], [true, 45], direct.message);
});

test('a missed EXTRA tournament opens no case; a make-up seat in it, a tournament that is not extra and a regular class do (Q133)', async () => {
  const kid = async (code: string) => (await t.service<any>(`insert into public.students (full_name, level, joining_date, student_code, batch_type, assigned_coach_id)
    values ($1, 3, '2026-01-01', $2, 'G', $3) returning id`, [`Made Up ${code}`, code, coach]))[0].id as string;
  const [here, away, makeup] = [await kid('CMQ133A'), await kid('CMQ133B'), await kid('CMQ133C')];
  const t3 = (extra: boolean) => ({ kind: 'by_hand', label: 'Level 3 Tournament', levels: ['Level 3'], duration_minutes: 60, ...(extra ? { extra: true } : {}) });
  const cls = (session_key: string, start_time: string, more: object) => ({ session_key, date: TODAY, start_time, coach_id: coach, coach_name: 'COACH ONE',
    batch_label: 'G Level 3', student_ids: [here, away, makeup], ...more });
  await t.service(`select public.publish_class_sessions($1, $2::jsonb)`, [MONTH, JSON.stringify([
    cls('Q133_REG', '01:00', {}),
    cls('Q133_EXTRA', '02:00', { kind: 'tournament', tournament: t3(true) }),
    cls('Q133_SUNDAY', '03:00', { kind: 'tournament', tournament: t3(false) })])]);
  await t.service(`update public.class_session_students set compensation = '{"kind":"absence"}'::jsonb
    where student_id = $1 and session_id = (select id from public.class_sessions where session_key = 'Q133_EXTRA')`, [makeup]);
  const cases: Record<string, string[]> = {};
  for (const k of ['Q133_REG', 'Q133_EXTRA', 'Q133_SUNDAY']) {
    const sid = (await t.service(`select id from public.class_sessions where session_key = $1`, [k]))[0].id;
    await fn(`public.attendance_direct($1, $2::uuid[], $3, null, null)`, [admin, `{${here}}`, sid]);
    await fn(`public.absence_detect($1)`, [k]);
    cases[k] = (await t.service<any>(`select student_id from public.absence_cases where session_key = $1 and status = 'open'`, [k])).map((r: any) => r.student_id).sort();
  }
  assert.deepEqual(cases, { Q133_REG: [away, makeup].sort(), Q133_EXTRA: [makeup], Q133_SUNDAY: [away, makeup].sort() });
  const shown = await t.service<any>(`select session_key, status from public.student_class_statuses($1, $2::date, $2::date, $3, null) where session_key like 'Q133_%' order by 1`, [admin, TODAY, away]);
  assert.deepEqual(shown.map((r: any) => [r.session_key, r.status]), [['Q133_EXTRA', 'absent'], ['Q133_REG', 'absent'], ['Q133_SUNDAY', 'absent']], 'no case, but still absent');
  const page = await fn<any>(`public.student_month_json($1, $2)`, [away, MONTH]);
  const rows = JSON.stringify(page).match(/"status":\s*"[a-z_]+"/g) || [];
  assert.deepEqual(rows.map((x) => x.replace(/\s/g, '')), Array(3).fill('"status":"absent"'), JSON.stringify(page));
});

test('a make-up given against a rule: the audit row names the rule and the reason, an ordinary one has neither, a coach is refused (Q133)', async () => {
  const applied = async (ops: object[]) => {
    const id = await fn<string>(`public.change_set_create($1, 'absence_reschedule', 'Make-up for a made-up student', $2::text[], '{}', $3::jsonb, null)`, [admin, `{${MONTH}}`, JSON.stringify({ ops })]);
    await assert.rejects(fn(`public.change_set_applied($1, $2, '{EXC_1}', '{}', '[]', null)`, [coach, id]));
    assert.equal((await fn<any>(`public.change_set_applied($1, $2, '{EXC_1}', '{}', '[]', null)`, [admin, id])).ok, true);
    return (await t.service<any>(`select metadata from public.audit_logs where action = 'change_set.applied' and target_id = $1`, [id])).map((r: any) => r.metadata);
  };
  const [m] = await applied([{ op: 'add_student', violated_rules: [{ rule_name: 'Level Compatibility', reason: 'Family trip, agreed' }, { rule_name: 'Batch Type Incompatibility', reason: 'Family trip, agreed' }] }]);
  assert.deepEqual([m.rule_exception, m.reason, m.kind], ['Batch Type Incompatibility, Level Compatibility', 'Family trip, agreed', 'absence_reschedule']);
  const [plain] = await applied([{ op: 'add_class' }]);
  assert.deepEqual([plain.rule_exception, plain.reason, plain.exceptions], [undefined, undefined, 1]);
});

test('a make-up on a day with a regular class: both are attended and counted, one through Finish class and one recorded directly (Q133)', async () => {
  const kid = (await t.service<any>(`insert into public.students (full_name, level, joining_date, student_code, batch_type, assigned_coach_id)
    values ('Made Up Twice', 3, '2026-01-01', 'CMQ133D', 'G', $1) returning id`, [coach]))[0].id as string;
  await fn(`public.set_monthly_quota($1, $2, $3, 2)`, [admin, kid, MONTH]);
  const cls = (session_key: string, start_time: string, more: object = {}) => ({ session_key, date: TODAY, start_time, coach_id: coach, coach_name: 'COACH ONE', batch_label: 'G Level 3', student_ids: [kid], ...more });
  await t.service(`select public.publish_class_sessions($1, $2::jsonb)`, [MONTH, JSON.stringify([
    cls('Q133_DAY1', '00:00'), cls('Q133_DAY2', '00:00:30', { compensation_for: { [kid]: { kind: 'absence', missed_date: TODAY } } })])]);
  const sid = async (k: string) => (await t.service(`select id from public.class_sessions where session_key = $1`, [k]))[0].id;
  const sent = await fn<any>(`public.finish_class($1, $2, null, $3::uuid[], $4::jsonb)`,
    [coach, await sid('Q133_DAY2'), `{${kid}}`, JSON.stringify({ topic: 'Endgames', homework: '', notes: '', class_type: 'general' })]);
  assert.equal(sent.ok, true, sent.message);
  assert.equal((await fn<any>(`public.attendance_review($1, $2, $3::uuid[], '[]'::jsonb, null)`, [admin, sent.request_id, `{${kid}}`])).ok, true);
  const direct = await fn<any>(`public.attendance_direct($1, $2::uuid[], $3, null, null)`, [admin, `{${kid}}`, await sid('Q133_DAY1')]);
  assert.deepEqual([direct.ok, direct.added], [true, 1], direct.message);
  const q = (await t.service<any>(`select * from public.attendance_quota_rows($1, $2, $3)`, [admin, MONTH, kid]))[0];
  assert.deepEqual([q.completed, q.remaining, q.over_quota], [2, 0, false]);
});

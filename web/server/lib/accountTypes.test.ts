/**
 * Owner 2026-12-29: who has the coach's workspace. Coach, Admin + Coach and Super Admin + Coach have it; a plain Admin / Super
 * Admin does not. Adding "+ Coach" gives it, taking it off removes it, and nothing of the past is deleted. The real route runs
 * against a small stand-in for the database (this file only; no Supabase).
 */
import test, { before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { accountDeps, accountRoutes } from '../routes/accounts';
import { STAFF_NAV } from '../../src/app/nav';
import type { RoleCombo } from '../../shared/roles';

const ID = '11111111-1111-4111-8111-111111111111';
const BOSS: any = { id: '22222222-2222-4222-8222-222222222222', role: 'super_admin', username: 'zz_boss', fullName: 'Boss' };
let profile: any, coach: any, failCoachSave = false;
let writes: string[] = [], audits: any[] = [], resyncs: string[] = [], saves: any[] = [], stale: any = null;
let signIns: string[] = [];
let server: http.Server;
const kept = { url: process.env.SUPABASE_URL, key: process.env.SUPABASE_SERVICE_ROLE_KEY, queue: accountDeps.queueResync };

before(async () => {
  server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => (raw += c)).on('end', () => {
      const body = raw ? JSON.parse(raw) : null;
      const path = req.url!.split('?')[0];
      const send = (status: number, data: unknown) => {
        const n = Array.isArray(data) ? data.length : 0;
        res.writeHead(status, { 'content-type': 'application/json', 'content-range': `0-${Math.max(0, n - 1)}/${n}` });
        res.end(req.method === 'HEAD' ? undefined : JSON.stringify(data));
      };
      const row = (r: any) => send(200, /vnd\.pgrst\.object/.test(String(req.headers.accept)) ? r : r ? [r] : []);
      if (req.method !== 'GET' && req.method !== 'HEAD' && !path.includes('/rpc/')) writes.push(`${req.method} ${path.split('/').pop()}`);
      if (path === '/rest/v1/rpc/write_audit') { audits.push(body); return send(200, null); }
      if (path === '/rest/v1/rpc/account_save_checked') {   // the real one: scripts/db/noSilentOverwriteForms.test.ts
        saves.push(body);
        if (stale) return send(200, { ok: false, error: 'stale', status: 409, message: 'Someone else', details: { current: stale } });
        for (const [k, v] of Object.entries(body.p_fields)) (['specialization', 'experience', 'coach_status'].includes(k) ? coach : profile)[k] = v;
        return send(200, { ok: true });
      }
      if (path.startsWith('/rest/v1/rpc/')) return send(200, null);
      if (path.startsWith('/auth/v1/admin/users')) { signIns.push(req.method!); return send(200, { id: ID }); }
      if (path === '/rest/v1/profiles') {
        if (req.method === 'PATCH') Object.assign(profile, body);
        if (req.method === 'POST') profile = body;
        return row(profile);
      }
      if (path === '/rest/v1/coach_profiles') {
        if (req.method === 'PATCH') {
          if (failCoachSave) return send(500, { message: 'no answer', code: 'XX000' });
          Object.assign(coach, body);
        }
        if (req.method === 'POST') coach = { specialization: '', experience: '', ...body };
        return row(coach);
      }
      return send(200, []);
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  process.env.SUPABASE_URL = `http://127.0.0.1:${(server.address() as any).port}`;
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'made-up';
  accountDeps.queueResync = (async (_m: string[], why: string) => { resyncs.push(why); }) as any;
});
after(async () => {
  server.closeAllConnections();
  await new Promise((r) => server.close(r));
  accountDeps.queueResync = kept.queue;
  for (const [k, v] of [['SUPABASE_URL', kept.url], ['SUPABASE_SERVICE_ROLE_KEY', kept.key]] as const) if (v === undefined) delete process.env[k]; else process.env[k] = v;
});
beforeEach(() => { failCoachSave = false; writes = []; audits = []; resyncs = []; saves = []; signIns = []; stale = null; });

const start = (role: string, coaching: 'active' | 'inactive' | null) => {
  profile = { id: ID, username: 'zz_test_x', full_name: 'zz_test_X', role, account_status: 'active' };
  coach = coaching ? { user_id: ID, coach_status: coaching, specialization: 'Endgames', experience: '5 years' } : null;
};
const change = (combo: RoleCombo) => accountRoutes.find((r) => r.method === 'PATCH' && r.path === '/api/admin/users/:id')!
  .handler({ actor: BOSS, params: { id: ID }, body: { combo }, query: new URLSearchParams() } as any);
/** The pages of the "My coaching" menu this account gets (AppShell shows them, RequireCoachRole guards them, by the same flag). */
const workspace = () => STAFF_NAV.filter((i) => i.coachOnly && coach?.coach_status === 'active').map((i) => i.path);
const ALL = ['/my-classes', '/workspace', '/my-students', '/more/schedule', '/more/requests'];

test('a new account: + Coach has the workspace from the start, a plain Admin / Super Admin has none', async () => {
  const create = accountRoutes.find((r) => r.method === 'POST' && r.path === '/api/admin/users')!;
  for (const [combo, role, pages] of [['coach', 'coach', ALL], ['admin', 'admin', []], ['admin_coach', 'admin', ALL], ['super_admin', 'super_admin', []], ['super_admin_coach', 'super_admin', ALL]] as const) {
    profile = null; coach = null;
    const r = await create.handler({ actor: BOSS, params: {}, body: { combo, username: 'zz_test_x', full_name: 'zz_test_X' }, query: new URLSearchParams() } as any);
    assert.ok(r.status < 300, combo);
    assert.deepEqual([profile.role, workspace()], [role, pages], combo);
  }
});

for (const role of ['admin', 'super_admin'] as const) {
  const plus = `${role}_coach` as RoleCombo;
  test(`${role} → ${plus}: gets the whole workspace, the first time and again after a pause`, async () => {
    for (const had of [null, 'inactive'] as const) {
      start(role, had);
      assert.deepEqual(workspace(), []);
      await change(plus);
      assert.deepEqual([profile.role, coach.coach_status, workspace()], [role, 'active', ALL]);
      if (had) assert.equal(coach.experience, '5 years', 'their coach profile comes back as it was');
    }
    assert.deepEqual(resyncs, ['A coach teaches again', 'A coach teaches again']);
  });
  test(`${plus} → ${role}: the workspace goes, the name and the past stay, coming classes ask for a new coach`, async () => {
    start(role, 'active');
    await change(role);
    assert.deepEqual([profile.role, profile.full_name, workspace()], [role, 'zz_test_X', []]);
    assert.deepEqual([coach.coach_status, coach.experience], ['inactive', '5 years']);
    assert.ok(!writes.some((w) => w.startsWith('DELETE')), 'nothing is deleted');
    assert.deepEqual(writes, ['PATCH coach_profiles'], 'only the coaching switch is written');
    assert.deepEqual(resyncs, ['A coach stopped teaching']);
    assert.equal(audits[0].p_action, 'account.role_changed');
  });
}

test('from one side to the other: Admin + Coach ↔ Super Admin + Coach keep it; Coach → Admin loses it', async () => {
  start('admin', 'active');
  await change('super_admin_coach');
  assert.deepEqual([profile.role, workspace()], ['super_admin', ALL]);
  await change('admin_coach');
  assert.deepEqual([profile.role, workspace()], ['admin', ALL]);
  await change('super_admin');
  assert.deepEqual([profile.role, workspace()], ['super_admin', []]);
  start('coach', 'active');
  await change('admin');
  assert.deepEqual([profile.role, workspace()], ['admin', []]);
});

test('a switch the database did not save is said, never reported as done', async () => {
  for (const [from, to] of [['active', 'admin'], ['inactive', 'admin_coach']] as const) {
    start('admin', from);
    failCoachSave = true;
    audits = [];
    await assert.rejects(change(to), /could not be switched/);
    assert.equal(audits.length, 0, 'no audit row says it changed');
  }
});

// ───────────────────────────── two people, one account (2027-01-01) ─────────────────────────────

const call = (method: string, path: string, body: object, actor = BOSS) => accountRoutes.find((r) => r.method === method && r.path === path)!
  .handler({ actor, params: { id: ID }, body, query: new URLSearchParams() } as any);

test('the details go to the database with what they were; nothing else of "seen" is passed on', async () => {
  start('coach', 'active');
  await call('PATCH', '/api/admin/users/:id', { phone: ' 1234567 ', seen: { phone: '7654321', role: 'super_admin' } });
  assert.deepEqual([saves[0].p_id, saves[0].p_fields, saves[0].p_seen], [ID, { phone: '1234567' }, { phone: '7654321' }]);
  await call('PUT', '/api/admin/users/:id/coach', { experience: '6 years', availability: 'A note', seen: { experience: '5 years', availability: '' } });
  assert.deepEqual([saves[1].p_fields, saves[1].p_seen], [{ experience: '6 years', availability: 'A note' }, { experience: '5 years', availability: '' }]);
  await call('PATCH', '/api/account/profile', { experience: '7 years', seen: { experience: '6 years' } }, { ...BOSS, id: ID, role: 'coach' });
  assert.deepEqual([saves[2].p_actor, saves[2].p_fields, saves[2].p_seen], [ID, { experience: '7 years' }, { experience: '6 years' }]);
  assert.deepEqual(writes.filter((w) => !w.includes('staff_contacts')), [], 'no second way writes the same details');
});

test('a conflict is answered with the values of now, and nothing follows it: no sign-in, no contact, no audit row, no re-sync', async () => {
  for (const [method, path, body, actor] of [
    ['PATCH', '/api/admin/users/:id', { phone: '1234567', account_status: 'inactive', seen: { phone: '1' } }, BOSS],
    ['PUT', '/api/admin/users/:id/coach', { experience: '6 years', coach_status: 'inactive', seen: { experience: '1' } }, BOSS],
    ['PATCH', '/api/account/profile', { phone: '1234567', seen: { phone: '1' } }, { ...BOSS, id: ID, role: 'coach' }],
  ] as const) {
    start('coach', 'active');
    stale = { phone: '7654321' };
    await assert.rejects(call(method, path, body, actor), (e: any) => e.status === 409 && e.code === 'stale' && e.details.current.phone === '7654321', path);
    assert.deepEqual([writes, audits, signIns, resyncs], [[], [], [], []], path);
  }
});

test('adding the Coach role: a conflict about the note adds nothing; the same coach details once more are no error', async () => {
  start('admin', null);
  stale = { availability: 'Theirs' };
  await assert.rejects(call('PUT', '/api/admin/users/:id/coach', { specialization: '', experience: '', availability: 'Mine', seen: { availability: '' } }), (e: any) => e.code === 'stale');
  assert.equal(coach, null);
  stale = null;
  start('admin', 'active');
  const r = await call('PUT', '/api/admin/users/:id/coach', { experience: '5 years', seen: { experience: '4 years' } });
  assert.deepEqual([r.status, saves.length, audits.length], [200, 1, 0]);
});

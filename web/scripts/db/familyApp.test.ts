/**
 * The family app (migration 20261231254000_family_app) — npm run test:db. Proves at the database:
 *   • sign-in with a family code (+ an e-mailed code when the family has an address); every answer is the signed-in family's own:
 *     another family's child answers 404 exactly like an id that does not exist; nothing before the consent;
 *   • refresh tokens rotate; the one before works for 10 minutes (a reply lost on a mobile network), the pair it replaced stops
 *     working, and after that a reuse ends the session and writes an audit row;
 *   • browsers (signed in or not) reach no family function and no family table; a coach, a deactivated Admin and nobody at all are
 *     refused by EVERY staff function; the app's settings are the Super Admin's, known keys only;
 *   • every staff change answers with that one family's card; a family keeps at least one child, and one with no child left (its
 *     student deleted for good) is the Super Admins' only;
 *   • a family turned off loses its sessions and codes;
 *   • the functions the app reaches never read internal notes, evidence or fees;
 *   • every public.family_* function is called by a test, and the files may run twice.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { MIGRATIONS_DIR } from './harness';
import { familyDb, FamilyDb, H, PREFIX } from './familyKit';

let f: FamilyDb;
let kid1: string, kid2: string, kid3: string, famA: string, famB: string;
const NOBODY = '00000000-0000-4000-8000-00000000dead';
const refresh = async (old: string) => {
  const access = `access-${randomUUID()}`;
  const next = `refresh-${randomUUID()}`;
  return { r: await f.call('family_session_refresh', H(old), H(access), H(next), 900, 60, '1.0.1'), access, refresh: next };
};

before(async () => {
  f = await familyDb();
  kid1 = await f.student('Anna One (made up)');
  kid2 = await f.student('Ben Two (made up)');
  kid3 = await f.student('Cleo Three (made up)');
  famA = await f.family('Made-up Family A', [kid1, kid2], 'code-a',
    [{ relation: 'Mother', name: 'Made-up Parent', phone: '+91 00000 00001', email: 'parent.a@example.invalid' }]);
  famB = await f.family('Made-up Family B', [kid3], 'code-b');
});
after(async () => f?.t.close());

test('a code signs the family in (audited); a wrong code or other letters are refused', async () => {
  assert.equal(await f.call('family_code_prefix'), PREFIX);
  const s = await f.signIn('code-a');
  assert.deepEqual([s.r.ok, s.r.next], [true, 'done'], JSON.stringify(s.r));
  const audit = await f.q(`select actor_user_id from public.audit_logs where action = 'family.signed_in' and target_id = $1`, [famA]);
  assert.deepEqual(audit.map((a) => a.actor_user_id), [null]);
  assert.equal((await f.signIn('no-such-code')).r.error, 'invalid_code');
  assert.equal((await f.signIn('code-a', 'ip-1', 'ABCD')).r.error, 'invalid_code', 'only with this portal\'s letters');
});

test('a family with an e-mail: the code alone opens nothing, the e-mailed code does, a wrong or used one does not', async () => {
  const kid = await f.student('Mail Kid (made up)');
  const fam = await f.family('Made-up Mail Family', [kid], 'code-mail');
  assert.equal((await f.call('family_staff_update', f.owner, fam, null, 'parent.mail@example.invalid', null)).ok, true);
  const challenge = randomUUID();
  const start = await f.call('family_sign_in_start', PREFIX, H('code-mail'), challenge, H('123456'), H('m-access'), H('m-refresh'), 900, 60, 'ios', '1.0.0', H('ip-m'), true);
  assert.deepEqual([start.ok, start.next], [true, 'otp'], JSON.stringify(start));
  assert.equal((await f.app('family_me', 'm-access')).error, 'session_expired', 'no session from the code alone');
  const verify = (otp: string, ch = challenge) => f.call('family_sign_in_verify', ch, H(otp), H('m-access'), H('m-refresh'), 900, 60, 'ios', '1.0.0', H('ip-m'));
  assert.equal((await verify('000000')).ok, false);
  assert.equal((await verify('123456', randomUUID())).ok, false, 'another sign-in\'s number');
  assert.equal((await verify('123456')).ok, true);
  assert.equal((await f.app('family_me', 'm-access')).ok, true);
  assert.equal((await verify('123456')).ok, false, 'used once');
});

test('every answer is the family\'s own: another family\'s child is "not found", like no child at all', async () => {
  const a = await f.signIn('code-a');
  const me = await f.app('family_me', a.access);
  assert.equal(me.ok, true, JSON.stringify(me));
  const kids: string[] = me.children.map((c: any) => c.child_id);
  assert.equal(kids.length, 2);
  assert.ok(me.children.every((c: any) => c.branch_name), 'the app needs a name here: the academy\'s own');
  // nothing before the consent: the database holds the details back, whatever the app does
  assert.equal((await f.app('family_child_profile', a.access, kids[0])).error, 'consent_required');
  assert.equal((await f.app('family_consent_accept', a.access, me.consent.version)).ok, true);
  const month = (await f.day()).slice(0, 7);
  const reads: [string, ...unknown[]][] = [['family_child_home'], ['family_child_profile'], ['family_child_attendance', month], ['family_child_homework', null],
    ['family_child_syllabus'], ['family_child_achievements', null], ['family_child_notices'], ['family_child_posts', null], ['family_child_post', randomUUID()]];
  for (const [fn, ...more] of reads) {
    const own = await f.app(fn, a.access, kids[0], ...more);
    assert.ok(own.ok || own.error === 'post_gone', `${fn}: ${JSON.stringify(own)}`);
  }
  const academy = await f.app('family_academy', a.access);
  assert.equal(academy.ok, true, JSON.stringify(academy));
  assert.equal(academy.academy.branches.length, 1);
  const b = await f.ready('code-b');
  const theirs = b.kids[0].child_id;
  const missing = await f.app('family_child_profile', a.access, randomUUID());
  assert.equal(missing.error, 'not_found');
  for (const probe of [theirs, 'abc', kid3, kid1]) {   // another family's child, nonsense, and even real student ids
    for (const [fn, ...more] of reads) assert.deepEqual(await f.app(fn, a.access, probe, ...more), missing, `${fn}(${probe})`);
    assert.equal((await f.app('family_child_notice_create', a.access, probe, 'single_day', await f.day(1), await f.day(1), 'x', 'key-probe-0001')).error, 'not_found');
  }
  assert.equal((await f.app('family_child_profile', b.access, theirs)).ok, true, 'family B still reaches its own child');
});

test('refresh: a new pair each time; the token before works for 10 minutes, then its reuse ends the session (audited)', async () => {
  const s = await f.signIn('code-a');
  const r1 = await refresh(s.refresh);
  assert.equal(r1.r.ok, true, JSON.stringify(r1.r));
  assert.equal((await f.app('family_me', s.access)).error, 'session_expired', 'the old access token is replaced');
  assert.equal((await f.app('family_me', r1.access)).ok, true);
  // the phone never got r1's answer and asks again with the token before: a new pair, the lost one stops working
  const r2 = await refresh(s.refresh);
  assert.equal(r2.r.ok, true, 'within 10 minutes the token before still works');
  assert.equal((await f.app('family_me', r1.access)).error, 'session_expired');
  assert.equal((await refresh(r1.refresh)).r.error, 'session_expired', 'the lost pair stops working');
  assert.equal((await f.app('family_me', r2.access)).ok, true, '…without ending the session');
  // the 10 minutes do not start again with a reuse; after them, the token before ends the session
  await f.q(`update app_private.family_sessions set rotated_at = now() - interval '11 minutes' where refresh_prev_hash = $1`, [H(s.refresh)]);
  assert.equal((await refresh(s.refresh)).r.error, 'session_expired');
  const row = (await f.q(`select revoked_at, revoked_reason from app_private.family_sessions where refresh_prev_hash = $1`, [H(s.refresh)]))[0];
  assert.ok(row.revoked_at);
  assert.equal(row.revoked_reason, 'refresh_reused');
  assert.equal((await f.app('family_me', r2.access)).error, 'session_expired');
  assert.equal((await refresh(r2.refresh)).r.error, 'session_expired');
  assert.equal((await f.q(`select count(*)::int n from public.audit_logs where action = 'family.session_reuse' and target_id = $1`, [famA]))[0].n, 1);
});

test('sign-out ends the session; signing out everywhere ends them all (audited)', async () => {
  const one = await f.signIn('code-a');
  const two = await f.signIn('code-a');
  assert.equal((await f.call('family_sign_out', H(one.refresh))).ok, true);
  assert.equal((await f.app('family_me', one.access)).error, 'session_expired');
  assert.equal((await f.app('family_me', two.access)).ok, true);
  assert.equal((await f.call('family_sign_out', H('never-issued'))).ok, true, 'says nothing about a token');
  const three = await f.signIn('code-a');
  assert.equal((await f.app('family_sign_out_all', three.access)).ok, true);
  for (const s of [two, three]) assert.equal((await f.app('family_me', s.access)).error, 'session_expired');
  assert.ok((await f.q(`select 1 from public.audit_logs where action = 'family.signed_out_everywhere' and target_id = $1`, [famA])).length >= 1);
});

test('no browser reaches any family function or table; the server\'s key reaches the functions only', async () => {
  const open = await f.q(`select p.oid::regprocedure::text fn, r.role from pg_proc p join pg_namespace n on n.oid = p.pronamespace, unnest(array['anon', 'authenticated']) r(role)
    where p.proname like 'family\\_%' and has_function_privilege(r.role, p.oid, 'execute')`);
  assert.deepEqual(open, []);
  const closed = await f.q(`select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname like 'family\\_%' and not has_function_privilege('service_role', p.oid, 'execute')`);
  assert.deepEqual(closed, []);
  const tables = await f.q(`select c.relname, c.relrowsecurity and c.relforcerowsecurity as forced,
      has_table_privilege('anon', c.oid, 'select') or has_table_privilege('authenticated', c.oid, 'select') as open
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'app_private' and c.relkind = 'r' and (c.relname like 'family\\_%' or c.relname = 'families')`);
  assert.equal(tables.length, 18, tables.map((x) => x.relname).join(', '));
  assert.deepEqual(tables.filter((x) => !x.forced || x.open), []);
  const a = await f.signIn('code-a');
  for (const who of [f.owner, f.coach]) {
    await assert.rejects(f.t.as(who, `select public.family_me($1)`, [H(a.access)]), /permission denied/);
    await assert.rejects(f.t.as(who, `select * from app_private.families`), /permission denied/);
  }
});

test('every staff function refuses a coach, a deactivated Admin, an unknown account and nobody; nothing is changed', async () => {
  const off = await f.t.createAccount({ role: 'admin', username: 'fam_off' });
  await f.q(`update public.profiles set account_status = 'inactive' where id = $1`, [off]);
  // found by their first argument, so a new staff function is in this test by itself
  const fns = await f.q<{ name: string; args: string[] }>(`select p.proname as name, array(select format_type(x, null) from unnest(p.proargtypes::oid[]) with ordinality u(x, o) order by o) as args
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname like 'family\\_%' and p.proargnames[1] = 'p_actor'`);
  assert.ok(fns.length >= 25, `staff functions: ${fns.length}`);
  const made: Record<string, unknown> = { uuid: famA, text: 'made up', boolean: true, integer: 1, jsonb: '{"enabled": false}', 'uuid[]': `{${kid1}}` };
  const count = async () => (await f.q(`select (select count(*)::int from public.audit_logs) a, (select count(*)::int from app_private.families) b,
    (select count(*)::int from app_private.family_codes where status = 'active') c`))[0];
  const before = await count();
  for (const { name, args } of fns) {
    for (const who of [f.coach, off, NOBODY, null]) {
      const said = await f.refusal(name, who, ...args.slice(1).map((ty) => made[ty]));
      assert.match(said, /Admins only|not allowed|not authorized|not active/i, `${name} as ${who === f.coach ? 'a coach' : who === off ? 'a deactivated Admin' : who}: ${said}`);
    }
  }
  assert.deepEqual(await count(), before);
});

test('the app\'s settings: the Super Admin only, known keys only, the defaults until something is saved', async () => {
  for (const fn of ['family_staff_settings_get', 'family_web_deletions_staff']) assert.match(await f.refusal(fn, f.admin), /Super Admins only/);
  assert.match(await f.refusal('family_staff_settings_set', f.admin, JSON.stringify({ city: 'Nowhere' })), /Super Admins only/);
  const set = (v: unknown) => f.refusal('family_staff_settings_set', f.owner, JSON.stringify(v));
  assert.match(await set({ evil: true }), /Unknown setting/);
  assert.match(await set({}), /Nothing to save/);
  for (const bad of [{ theme: { primary: 'red; background: url(https://example.invalid/x)' } }, { theme: { primary: '#12345' } }, { theme: { sidebar: '#123456' } },
    { links: { website: 'http://example.invalid' } }, { links: { website: 'javascript:alert(1)' } }, { links: { shop: 'https://example.invalid' } }]) {
    assert.match(await set(bad), /Colours are|Links are/, JSON.stringify(bad));
  }
  assert.equal(await set({ city: 'Made-up City', links: { website: 'https://example.invalid/academy' } }), 'no error');
  const audit = await f.q(`select metadata from public.audit_logs where action = 'family.settings_changed' order by id desc limit 1`);
  assert.deepEqual(audit[0].metadata.fields.sort(), ['city', 'links']);
  const s = (await f.call('family_staff_settings_get', f.owner)).settings;
  assert.deepEqual([s.enabled, s.city, s.links.website, s.theme.primary, s.code_days, s.code_max_uses, s.otp_mode],
    [true, 'Made-up City', 'https://example.invalid/academy', '#112233', 30, 10, 'when_email']);
});

test('staff changes answer with the family\'s card; the last child stays; no child left: Super Admins only', async () => {
  const made = await f.call('family_staff_create', f.admin, 'Made-up Family C', null, [kid1, kid2], null);
  assert.equal(made.family.id, made.id, 'the new family\'s card comes with the answer');
  assert.deepEqual(made.family.children.map((c: any) => c.student_id).sort(), [kid1, kid2].sort());
  const one = await f.call('family_staff_link', f.admin2, made.id, kid2, false);
  assert.deepEqual(one.family.children.map((c: any) => c.student_id), [kid1]);
  assert.match(await f.refusal('family_staff_link', f.admin, made.id, kid1, false), /at least one student/);
  const code = await f.call('family_staff_code', f.admin, made.id, H('code-c'), 'CCCC');
  assert.deepEqual([code.family.code.hint, code.family.code.uses], ['CCCC', 0]);
  const renamed = await f.call('family_staff_update', f.admin, made.id, 'Made-up Family C2', null, JSON.stringify([{ relation: 'Father', name: 'Made-up Parent', phone: '+91 00000 00003' }]));
  assert.deepEqual([renamed.family.display_name, renamed.family.guardians[0].phone], ['Made-up Family C2', '+91 00000 00003']);
  assert.match(await f.refusal('family_staff_status', f.admin, made.id, false, ''), /Give the reason/);
  const off = await f.call('family_staff_status', f.admin, made.id, false, 'made-up reason');
  assert.deepEqual([off.family.status, off.family.code, off.family.disabled_reason], ['disabled', null, 'made-up reason']);
  // its student deleted for good (the cascade): no Admin sees the family any more, the Super Admin does
  await f.q(`delete from app_private.family_children where family_id = $1`, [made.id]);
  const sees = async (who: string) => (await f.call('family_staff_list', who)).families.some((x: any) => x.id === made.id);
  assert.deepEqual([await sees(f.admin), await sees(f.owner)], [false, true]);
  assert.match(await f.refusal('family_staff_sign_out', f.admin, made.id), /Family not found/);
  assert.equal((await f.call('family_staff_link', f.owner, made.id, kid1, true)).family.children.length, 1);
  const s = await f.signIn('code-b');
  assert.ok((await f.call('family_staff_sign_out', f.admin, famB)).sessions_ended >= 1, 'a lost phone');
  assert.equal((await f.app('family_me', s.access)).error, 'session_expired');
});

test('a family turned off: its sessions end and its codes stop; turned on again it needs a new code', async () => {
  const fam = await f.family('Made-up Family D', [kid3], 'code-d');
  const s = await f.signIn('code-d');
  assert.equal((await f.app('family_me', s.access)).ok, true);
  assert.equal((await f.call('family_staff_status', f.owner, fam, false, 'made-up reason')).ok, true);
  // the app says why, wherever the family meets it: an open screen, the next start, the old code
  for (const r of [await f.app('family_me', s.access), (await refresh(s.refresh)).r, (await f.signIn('code-d')).r]) {
    assert.equal(r.error, 'family_disabled');
    assert.match(r.message, /turned off by the academy/);
  }
  assert.match(await f.refusal('family_staff_code', f.owner, fam, H('code-d2'), 'DDDD'), /Turn the family on first/);
  assert.equal((await f.call('family_staff_status', f.owner, fam, true, null)).ok, true);
  assert.equal((await f.signIn('code-d')).r.error, 'invalid_code', 'the old code stays revoked');
  assert.equal((await f.app('family_me', s.access)).error, 'session_expired', 'the old sessions stay ended');
});

test('the functions the app reaches never read internal notes, evidence links or fees', async () => {
  const rows = await f.q<{ name: string; def: string }>(`select p.proname as name, pg_get_functiondef(p.oid) as def
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where (n.nspname = 'public' and p.proname like 'family\\_%' and p.proname not like 'family\\_staff\\_%')
       or (n.nspname = 'app_private' and p.proname like 'family\\_%' and p.proname not in ('family_for_staff', 'family_staff_log', 'family_guardians_set'))`);
  assert.ok(rows.length > 60, `the app's functions (${rows.length})`);
  const bad: string[] = [];
  for (const r of rows) {
    const code = r.def.replace(/--[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '')
      // the portal's list of which topic was learned on which day: not an achievement's evidence (its columns: below)
      .replace(/\bpublic\.syllabus_evidence\(/g, 'public.syllabus_days(');
    for (const re of [/\.notes\b/i, /\bnotes\s*[,)]/i, /evidence/i, /\bfees?\b|fee_/i, /admin_note/i, /parent_phone|student_phone/i]) {
      if (re.test(code)) bad.push(`${r.name}: ${re}`);
    }
  }
  assert.deepEqual(bad, []);
  // from that list only days, topics and the level: never who taught it, the class or the note
  const readers = rows.filter((r) => /syllabus_evidence\(/.test(r.def));
  assert.deepEqual(readers.map((r) => r.name), ['family_syllabus_alerts']);
  assert.deepEqual([...new Set([...readers[0].def.matchAll(/\be\.(\w+)/g)].map((m) => m[1]))].sort(), ['is_other', 'level_then', 'on_date', 'removed', 'state', 'topic_id']);
});

test('the Audit page shows the family app\'s lines under People, and they carry no contact data', async () => {
  const rows = await f.t.service<any>(`select module, page, action, details::text d, changes::text c from public.audit_events($1, null, '{}')`, [f.admin]);
  const mine = rows.filter((r) => String(r.action).startsWith('family.'));
  assert.ok(mine.length >= 5, `family lines: ${mine.length}`);
  assert.deepEqual([...new Set(mine.map((r) => `${r.module} / ${r.page}`))], ['people / Family app']);
  assert.ok(mine.every((r) => !/@|\+91/.test(`${r.d}${r.c}`)), 'no e-mail, no phone');
  assert.equal((await f.q(`select public.audit_module('request.refused', '{"module":"schedule"}') m`))[0].m, 'schedule', 'the other modules as before');
});

test('every public.family_* function is called by one of these tests (a mistake inside one shows only when it runs)', async () => {
  const dir = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
  const src = fs.readdirSync(dir).filter((x) => /^family\w+(\.test)?\.ts$/.test(x)).map((x) => fs.readFileSync(path.join(dir, x), 'utf8')).join('\n');
  const names = (await f.q(`select distinct p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname like 'family\\_%'`)).map((r) => r.proname as string);
  assert.ok(names.length >= 55, `functions: ${names.length}`);
  // named as a call: call('family_x' …) / app('family_x' …) / a list of [name, …arguments]; 'family_x(' in a list of rights does not count
  assert.deepEqual(names.filter((n) => !src.includes(`'${n}'`)), []);
});

test('the family files may run a second time: nothing breaks, nothing is lost', async () => {
  const count = async () => (await f.q(`select (select count(*)::int from app_private.families) a, (select count(*)::int from app_private.family_sessions) b`))[0];
  const before = await count();
  for (const x of fs.readdirSync(MIGRATIONS_DIR).filter((n) => /^2026123125(40|41|42)00_/.test(n)).sort()) await f.t.db.exec(fs.readFileSync(path.join(MIGRATIONS_DIR, x), 'utf8'));
  assert.deepEqual(await count(), before);
  assert.equal((await f.signIn('code-a')).r.ok, true);
});

/**
 * My notes (migration 20261231050000_private_notes) against real Postgres (PGlite). npm run test:db / test:offline
 *   • a Super Admin (the owner and another), an Admin and a Coach each read and change ONLY their own note: zero rows of
 *     anyone else's through the table, the functions, the server's secret key, any view or function that could search or
 *     export it, and a browser that is not signed in
 *   • autosave and the stale-version path; 20,000 characters; control characters stripped (also on a direct write); clear
 *   • deleted with the account (Delete account and Force delete), never copied into the purge snapshot; never in an audit row
 * Made-up names and text only.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestDb, TestDb } from './harness';

let t: TestDb;
let owner: string, superB: string, admin: string, coach: string;
const PIN = '4826';

const save = (who: string, body: string, version: number) => t.as(who, `select public.note_save($1, $2) r`, [body, version]).then((r) => r[0].r);
const clear = (who: string) => t.as(who, `select public.note_clear() r`).then((r) => r[0].r);
const mine = (who: string) => t.as(who, `select user_id, body, version from public.private_notes`);
const SECRET = (who: string) => `Private test text of ${who}: zebra-${who.slice(0, 8)}`;

before(async () => {
  t = await createTestDb();
  // The harness grants the service role every table (Supabase's default grants at creation); the migration then takes
  // the notes table away from it. Re-apply that, as on the real project.
  await t.db.exec(`revoke all on public.private_notes from service_role; revoke execute on function public.note_save(text, int), public.note_clear() from service_role;`);
  owner = await t.createAccount({ role: 'super_admin', fullName: 'Owner Test' });
  await t.db.query(`update public.app_settings set recovery_owner_id = $1 where id = 1`, [owner]);
  superB = await t.createAccount({ role: 'super_admin', fullName: 'Super B Test' });
  admin = await t.createAccount({ role: 'admin', fullName: 'Admin Test' });
  coach = await t.createAccount({ role: 'coach', fullName: 'Coach Test' });
  for (const who of [owner, superB, admin, coach]) {
    const r = await save(who, SECRET(who), 0);
    assert.deepEqual([r.ok, r.conflict, r.version], [true, false, 1]);
  }
});
after(async () => t.close());

test('each role reads and changes only its own note: zero rows of anyone else\'s, whatever the role', async () => {
  for (const who of [owner, superB, admin, coach]) {
    const rows = await mine(who);
    assert.deepEqual(rows.map((r: any) => [r.user_id, r.body]), [[who, SECRET(who)]], 'exactly one row: their own');
    for (const other of [owner, superB, admin, coach].filter((x) => x !== who)) {
      assert.deepEqual(await t.as(who, `select * from public.private_notes where user_id = $1`, [other]), [], 'asking for another person by id: nothing');
      // changing or clearing another person's note through the table: no row is touched
      assert.deepEqual(await t.as(who, `update public.private_notes set body = 'x' where user_id = $1 returning user_id`, [other]), []);
      assert.deepEqual(await t.as(who, `delete from public.private_notes where user_id = $1 returning user_id`, [other]), []);
      await assert.rejects(t.as(who, `insert into public.private_notes (user_id, body) values ($1, 'x')`, [other]), /row-level security/);
    }
  }
  for (const who of [owner, superB, admin, coach]) assert.equal((await mine(who))[0].body, SECRET(who), 'nobody\'s note changed');
});

test('the server\'s secret key, an anonymous browser and every function or view get nothing', async () => {
  await assert.rejects(t.service(`select * from public.private_notes`), /permission denied/, 'the service role cannot even read the table');
  await assert.rejects(t.service(`select public.note_save('x', 0)`), /permission denied/);
  await assert.rejects(t.anon(`select * from public.private_notes`), /permission denied/);
  await assert.rejects(t.anon(`select public.note_save('x', 0)`), /permission denied/);
  // the functions take no user id: there is no way to name another person
  const args = await t.db.query<any>(`select proname, pg_get_function_arguments(oid) a from pg_proc where proname in ('note_save', 'note_clear') order by 1`);
  assert.deepEqual(args.rows.map((r: any) => [r.proname, r.a]), [['note_clear', ''], ['note_save', 'p_body text, p_expected_version integer']]);
  // search, export, reports: no other function and no view reads the notes table
  const readers = await t.db.query<any>(`select n.nspname || '.' || p.proname f from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where p.prosrc ilike '%private_notes%' and n.nspname in ('public', 'app_private', 'scheduler') order by 1`);
  assert.deepEqual(readers.rows.map((r: any) => r.f), ['public.note_clear', 'public.note_save'], 'only save and clear touch the table');
  const views = await t.db.query<any>(`select table_schema || '.' || table_name v from information_schema.view_table_usage where table_name = 'private_notes'`);
  assert.deepEqual(views.rows, []);
  // a signed-in person calling the save without a sign-in identity is refused (auth.uid() null)
  await assert.rejects(t.db.query(`select public.note_save('x', 0)`), /Not signed in/);
});

test('autosave and the stale-version path: a stale save changes nothing and returns the stored text', async () => {
  const a = await save(coach, 'Typed on the phone', 1);
  assert.deepEqual([a.conflict, a.version, a.unchanged], [false, 2, false]);
  const same = await save(coach, 'Typed on the phone', 2);
  assert.deepEqual([same.conflict, same.version, same.unchanged], [false, 2, true], 'the same text again writes nothing');
  // the laptop still thinks version 1
  const stale = await save(coach, 'Typed on the laptop', 1);
  assert.deepEqual([stale.ok, stale.conflict, stale.body, stale.version], [true, true, 'Typed on the phone', 2]);
  assert.equal((await mine(coach))[0].body, 'Typed on the phone', 'the stale save was not written');
  // the laptop keeps its text and saves it on top of the newer version (the phone's text was shown to copy)
  const b = await save(coach, 'Typed on the laptop', 2);
  assert.deepEqual([b.conflict, b.version], [false, 3]);
});

test('20,000 characters (an emoji counts once); over that nothing is saved', async () => {
  const full = 'a'.repeat(19_999) + '♞';
  const r = await save(admin, full, 1);
  assert.equal(r.ok, true, JSON.stringify(r).slice(0, 200));
  assert.equal((await mine(admin))[0].body.length, 20_000);
  const over = await save(admin, full + 'b', r.version);
  assert.deepEqual([over.ok, over.error], [false, 'too_long']);
  assert.equal((await mine(admin))[0].body, full);
  await assert.rejects(t.as(admin, `update public.private_notes set body = repeat('a', 20001)`), /check constraint/, 'the table refuses it too');
});

test('control characters are stripped (new lines and tabs kept), also on a direct table write', async () => {
  const v = (await mine(superB))[0].version;
  await save(superB, 'Line one\r\nLine\ttwo\u0007\u001b[31m\u0085\rend', v);
  assert.equal((await mine(superB))[0].body, 'Line one\nLine\ttwo[31m\nend');
  await t.as(superB, `update public.private_notes set body = $1 where user_id = $2`, ['bell\u0007 and\u000b vt', superB]);
  assert.equal((await mine(superB))[0].body, 'bell and vt');
});

test('clear empties the note (a new version); saves and clears write no audit row and no note text anywhere', async () => {
  const before = Number((await t.db.query<any>(`select count(*) n from public.audit_logs`)).rows[0].n);
  const v = (await mine(owner))[0].version;
  await save(owner, 'Owner draft: test only', v);
  const c = await clear(owner);
  assert.equal(c.ok, true);
  assert.deepEqual((await mine(owner)).map((r: any) => [r.body, r.version]), [['', v + 2]]);
  assert.equal(Number((await t.db.query<any>(`select count(*) n from public.audit_logs`)).rows[0].n), before, 'not audited');
  const audit = JSON.stringify((await t.db.query(`select * from public.audit_logs`)).rows);
  for (const text of ['zebra-', 'Typed on the', 'Owner draft']) assert.ok(!audit.includes(text), `"${text}" is in no audit row`);
});

test('deleted with the account (Force delete): the note goes, and the purge snapshot never holds its text', async () => {
  assert.equal((await t.service(`select public.force_pin_set($1, null, $2) r`, [owner, PIN]))[0].r.ok, true);
  const text = (await mine(coach))[0].body;
  const r = (await t.service(`select public.account_force_delete($1, $2, $3) r`, [owner, PIN, coach]))[0].r;
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(Number((await t.db.query<any>(`select count(*) n from public.private_notes where user_id = $1`, [coach])).rows[0].n), 0);
  const snaps = JSON.stringify((await t.db.query(`select data from app_private.purge_snapshots`)).rows);
  assert.ok(!snaps.includes(text) && !snaps.includes('zebra-'), 'no note text in any snapshot');
  assert.equal(Number((await t.db.query<any>(`select count(*) n from public.private_notes`)).rows[0].n), 3, 'everyone else keeps theirs');
});

test('deleted with the account (ordinary Delete account): the note goes too', async () => {
  const extra = await t.createAccount({ role: 'admin', fullName: 'Leaving Admin Test' });
  assert.equal((await save(extra, 'Leaving admin note', 0)).version, 1);
  await t.db.query(`update public.profiles set account_status = 'inactive' where id = $1`, [extra]); // the app's "power icon" step
  const r = (await t.service(`select public.account_delete($1, $2) r`, [owner, extra]))[0].r;
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(Number((await t.db.query<any>(`select count(*) n from public.private_notes where user_id = $1`, [extra])).rows[0].n), 0);
});

/**
 * The mobile app's student logins (migration 20261231254000_family_app) — npm run test:db
 * A login and its code in one step, never two for one student; a new code replaces only the code the person saw; coaches and
 * past students are refused.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { familyDb, FamilyDb, H } from './familyKit';

let f: FamilyDb;
let kid1: string, kid2: string, past: string;
const families = async (student: string) => (await f.q(`select family_id from app_private.family_children where student_id = $1`, [student])).length;

before(async () => {
  f = await familyDb();
  [kid1, kid2, past] = [await f.student('Kid One (made up)'), await f.student('Kid Two (made up)'), await f.student('Past Kid (made up)')];
  await f.q(`update public.students set status = 'past' where id = $1`, [past]);
});
after(async () => f?.t.close());

test('one step makes the login and its code; a second one is refused and stops nothing', async () => {
  const r = await f.call('family_staff_login', f.admin, kid1, 'Kid One', H('one'), 'AAAA');
  assert.deepEqual([r.ok, r.id === r.family.id, r.family.display_name, r.family.code.hint, r.family.children.length], [true, true, 'Kid One', 'AAAA', 1], JSON.stringify(r));
  const again = await f.call('family_staff_login', f.admin2, kid1, 'Kid One', H('two'), 'BBBB');
  assert.deepEqual([again.ok, again.status, again.error], [false, 409, 'login_exists']);
  assert.equal(await families(kid1), 1);
  assert.deepEqual(await f.q(`select hint, status from app_private.family_codes where family_id = $1`, [r.id]), [{ hint: 'AAAA', status: 'active' }], 'the first code still works');
  assert.deepEqual((await f.q(`select action from public.audit_logs where target_id = $1 order by action`, [r.id])).map((a) => a.action), ['family.code_issued', 'family.created']);
  // two families for parents who live apart stay possible, on purpose
  assert.equal((await f.call('family_staff_create', f.admin, 'Second home', null, [kid1], null)).ok, true);
  assert.equal(await families(kid1), 2);
});

test('a new code replaces only the code on the screen', async () => {
  const fam = (await f.call('family_staff_login', f.admin, kid2, 'Kid Two', H('k2-a'), 'K2AA')).id;
  const replace = (seen: string | null, hint: string) => f.call('family_staff_code_replace', f.admin, fam, H(`k2-${hint}`), hint, seen);
  assert.equal((await replace(null, 'K2BB')).error, 'code_changed', 'the screen showed no code: another person made one');
  assert.equal((await replace('OLD2', 'K2BB')).error, 'code_changed');
  assert.equal((await f.q(`select hint from app_private.family_codes where family_id = $1 and status = 'active'`, [fam]))[0].hint, 'K2AA');
  assert.equal((await replace('K2AA', 'K2BB')).family.code.hint, 'K2BB');
  await f.q(`update app_private.family_codes set uses = max_uses where family_id = $1 and status = 'active'`, [fam]);
  assert.equal((await replace('K2BB', 'K2CC')).ok, true, 'a used-up code is no code: a screen that still shows it may replace it');
});

test('a coach and a past student are refused', async () => {
  assert.match(await f.refusal('family_staff_login', f.coach, past, 'Made-up', H('no-1'), 'NNNN'), /Admins only|not allowed|not authorized/i);
  assert.match(await f.refusal('family_staff_login', f.admin, past, 'Made-up', H('no-2'), 'NNNN'), /Student not found/);
  assert.equal(await families(past), 0);
});

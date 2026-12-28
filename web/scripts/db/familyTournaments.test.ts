/**
 * The family app's tournaments come from the portal's schedule (migration 20261231254000_family_app) — npm run test:db.
 * A family sees the tournaments its own children are on, today or later: the academy's own by their title, the engine's Sunday
 * ones by their label, two groups of one tournament as one entry. A change in the portal shows at once. Never: another
 * family's, a coach, who else plays, anything before the consent.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { familyDb, FamilyDb } from './familyKit';

let f: FamilyDb;
const x: Record<string, string> = {};
const events = async (access = x.access) => (await f.app('family_events', access)).tournaments as any[];
/** A published tournament class with its players. */
async function session(days: number, label: string, players: string[]) {
  const key = `TRN_${randomUUID()}`;
  const id = (await f.q(`insert into public.class_sessions (session_key, class_date, start_time, end_time, coach_name, batch_label, batch_type, kind, tournament)
    values ($1, public.att_today() + $2::int, '10:00', '11:00', 'Secret Coach', $3, 'G', 'tournament',
            jsonb_build_object('kind', 'sunday', 'label', $3::text, 'levels', jsonb_build_array('Level 1'))) returning id`, [key, days, label]))[0].id as string;
  for (const p of players) await f.q(`insert into public.class_session_students (session_id, student_id) values ($1, $2)`, [id, p]);
  return { id, key };
}

before(async () => {
  f = await familyDb();
  for (const n of ['kid1', 'kid2', 'other']) x[n] = await f.student(`${n} Made-up`);
  x.fam = await f.family('Family T', [x.kid1, x.kid2], 'code-t');
  await f.family('Family O', [x.other], 'code-o');
  for (const n of ['kid1', 'kid2']) x[`${n}Link`] = await f.link(x.fam, x[n]);
});
after(async () => f?.t.close());

test('nothing before the consent; then the children\'s own Sunday tournaments, today or later', async () => {
  await session(3, 'Level 1 Sunday Tournament', [x.kid1, x.other]);
  await session(0, 'Today Cup', [x.kid2]);
  await session(-1, 'Yesterday Cup', [x.kid1]);
  await session(4, 'Others Only Cup', [x.other]);
  x.access = (await f.signIn('code-t')).access;
  assert.deepEqual(await events(), [], 'the consent comes first');
  x.access = (await f.ready('code-t')).access;
  assert.deepEqual((await events()).map((e) => [e.name, e.eligible_child_ids, e.categories]),
    [['Today Cup', [x.kid2Link], ['Level 1']], ['Level 1 Sunday Tournament', [x.kid1Link], ['Level 1']]]);
  assert.deepEqual((await events((await f.ready('code-o')).access)).map((e) => e.name), ['Level 1 Sunday Tournament', 'Others Only Cup']);
  const text = JSON.stringify(await f.app('family_events', x.access));
  for (const never of ['Secret Coach', x.other, x.kid1, 'Others Only', 'coach']) assert.equal(text.includes(never), false, never);
});

test('the academy\'s own tournament shows its title, once for two groups; a cancelled group and an undone one change it at once', async () => {
  const g1 = await session(9, 'Group 1', [x.kid1]);
  const g2 = await session(9, 'Group 2', [x.kid2]);
  const id = (await f.q(`insert into public.tournaments (kind, title, tournament_date, start_time, end_time, groups)
    values ('grand', 'Made-up Grand Open', public.att_today() + 9, '10:00', '13:00', $1::jsonb) returning id`,
    [JSON.stringify([{ label: 'Group 1', session_key: g1.key, coach_name: 'Secret Coach' }, { label: 'Group 2', session_key: g2.key }])]))[0].id;
  const own = async () => (await events()).filter((e) => e.tournament_id === id);
  assert.deepEqual((await own()).map((e) => [e.name, e.eligible_child_ids]), [['Made-up Grand Open', [x.kid1Link, x.kid2Link].sort()]]);
  assert.equal(JSON.stringify(await own()).includes('Secret Coach'), false);
  await f.q(`update public.class_sessions set status = 'cancelled' where id = $1`, [g2.id]);
  assert.deepEqual((await own())[0].eligible_child_ids, [x.kid1Link], 'only the group that still plays');
  await f.q(`update public.class_sessions set status = 'cancelled' where id = $1`, [g1.id]);
  assert.deepEqual(await own(), []);
});

test('a child who left shows nothing; back again, it shows', async () => {
  const n = async () => (await events()).filter((e) => e.eligible_child_ids.includes(x.kid1Link)).length;
  const status = (s: string) => f.t.service(`update public.students set status = $2 where id = $1`, [x.kid1, s]);
  assert.equal(await n(), 1);
  await status('past');
  assert.equal(await n(), 0);
  await status('current');
  assert.equal(await n(), 1);
});

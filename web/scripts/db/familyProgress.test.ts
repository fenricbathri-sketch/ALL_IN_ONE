/**
 * The family app: what a child learned, new levels, tournaments and highlights (migration 20261231254000_family_app) — npm run
 * test:db. Along the real paths (the coach finishes a class, a Super Admin approves it, a month is published), it proves:
 *   • what a child learned in an approved class is one alert a day: only the children who were there, only finished
 *     topics learned for the first time; it grows with the day and goes when the attendance is reversed or a mark undone;
 *     the same class sends one push (its homework), a class without homework sends the syllabus one;
 *   • a new level is an alert, a corrected level is not, and a step back takes it away;
 *   • the academy's own tournaments alert the children on the published list, once; not the engine's Sunday ones, not
 *     before the class is published, and never after it is undone or the child is taken off the list;
 *   • highlights on Home are the child's own results (first ten places and awards, 60 days) and new level, three at most:
 *     never another child's, the notes or the evidence;
 *   • with the app off (the default) or the family turned off the same real paths work and write nothing at all.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { familyDb, FamilyDb, H } from './familyKit';

let f: FamilyDb;
const x: Record<string, string> = {};
const alerts = async (type: string, child?: string) =>
  ((await f.app('family_alerts', x.access, null)).items as any[]).filter((a) => a.type === type && (!child || a.child_id === child));
const queued = async () => (await f.q(`select a.type from app_private.family_push_outbox o join app_private.family_alerts a on a.id = o.alert_id
  where a.family_id = $1 and o.sent_at is null order by a.type`, [x.fam])).map((r) => r.type as string);
const levelName = async (n: number) => (await f.q(`select app_private.family_level_name($1::smallint) n`, [n]))[0].n as string;   // the academy's own names
const pushesDone = () => f.q(`update app_private.family_push_outbox set sent_at = now() where sent_at is null`);

/** A class the coach finished and a Super Admin approved: who was on the list, who was there, what was taught. */
async function taught(dayOffset: number, there: string[], topics: { id: string; finished?: boolean }[], homework = '', roster = there) {
  const id = (await f.q(`insert into public.class_sessions (session_key, class_date, start_time, end_time, coach_id, coach_name, batch_label, batch_type, kind)
    values ($1, public.att_today() + $2::int, '17:00', '18:00', $3, 'Coach', 'Class', 'G', 'regular') returning id`, [`CLS_${randomUUID()}`, dayOffset, f.coach]))[0].id;
  for (const s of roster) await f.q(`insert into public.class_session_students (session_id, student_id) values ($1, $2)`, [id, s]);
  const c = await f.call('finish_class', f.coach, id, null, there, JSON.stringify({
    homework, class_type: 'general', topics: topics.map((y) => ({ topic_id: y.id, finished: y.finished !== false })) }));
  assert.equal(c.ok, true, JSON.stringify(c));
  const r = await f.call('attendance_review', f.owner, c.request_id, there, '[]', null);
  assert.equal(r.ok, true, JSON.stringify(r));
  return { session: id as string, request: c.request_id as string };
}
const reverse = async (request: string, student: string) => {
  const rec = (await f.q(`select id from public.attendance_records where request_id = $1 and student_id = $2 and status = 'active'`, [request, student]))[0].id;
  const r = await f.call('attendance_reverse', f.owner, rec, 'Wrong child (made up)');
  assert.equal(r.ok, true, JSON.stringify(r));
};
const setLevel = (student: string, level: number) => f.t.service(`update public.students set level = $2 where id = $1`, [student, level]);
const publish = async (month: string, list: unknown[]) => (await f.t.service<any>(`select public.publish_class_sessions($1, $2::jsonb) r`, [month, JSON.stringify(list)]))[0].r;

before(async () => {
  f = await familyDb();
  for (const n of ['kid1', 'kid2', 'other']) x[n] = await f.student(`${n} Made-up`);
  x.fam = await f.family('Family P', [x.kid1, x.kid2], 'code-p');
  for (const n of ['kid1', 'kid2']) x[`${n}Link`] = await f.link(x.fam, x[n]);
  x.access = (await f.ready('code-p', `fcm-made-up-token-${randomUUID()}`)).access;
  for (const [level, name] of [[1, 'Forks'], [1, 'Pins'], [1, 'Skewers'], [2, 'Endings']] as const) {
    const v = (await f.t.as<any>(f.owner, `select version from public.curriculum_state`))[0]?.version ?? 0;
    await f.t.as(f.owner, `select public.curriculum_add_topic($1::smallint, $2, $3)`, [level, name, v]);
    x[name] = (await f.t.as<any>(f.owner, `select id from public.curriculum_topics where level_number = $1 and name = $2 and deleted_at is null`, [level, name]))[0].id;
  }
});
after(async () => f?.t.close());

test('an approved class: what the child learned is one alert; one push for the class (its homework)', async () => {
  const first = await taught(0, [x.kid1], [{ id: x.Forks }, { id: x.Pins, finished: false }], 'Solve puzzles 1-5', [x.kid1, x.kid2]);
  x.first = first.request;
  const got = await alerts('syllabus');
  assert.deepEqual(got.map((a) => [a.title, a.body, a.child_id, a.target, a.read]), [['New topic learned', 'kid1: Forks', x.kid1Link, { screen: 'homework' }, false]],
    'only the child who was there, only the finished topic');
  assert.equal((await alerts('homework')).length, 2, 'the homework goes to the absent child too');
  assert.deepEqual(await queued(), ['homework', 'homework'], 'no second push for the same class');
  await pushesDone();
});

test('another topic the same day: the same alert grows and is unread again; a repeated topic tells nothing', async () => {
  await f.app('family_alerts_read', x.access, null, true);
  const second = await taught(0, [x.kid1], [{ id: x.Pins }, { id: x.Forks }]);
  x.second = second.request;
  assert.deepEqual((await alerts('syllabus')).map((a) => [a.title, a.body, a.read]), [['2 new topics learned', 'kid1: Forks, Pins', false]]);
  assert.deepEqual(await queued(), [], 'the day\'s alert is pushed once at most');
  await f.app('family_alerts_read', x.access, null, true);
  await taught(0, [x.kid1], [{ id: x.Forks }]);
  assert.deepEqual((await alerts('syllabus')).map((a) => [a.body, a.read]), [['kid1: Forks, Pins', true]], 'nothing new: still read');
});

test('a reversed attendance takes the topic back; a class without homework sends the syllabus push; an old class tells nothing', async () => {
  await reverse(x.second, x.kid1);
  assert.deepEqual((await alerts('syllabus')).map((a) => [a.title, a.body, a.read]), [['New topic learned', 'kid1: Forks', true]]);
  await taught(-1, [x.kid2], [{ id: x.Pins }]);
  assert.deepEqual((await alerts('syllabus', x.kid2Link)).map((a) => a.body), ['kid2: Pins']);
  assert.deepEqual(await queued(), ['syllabus']);
  await pushesDone();
  await taught(-9, [x.kid2], [{ id: x.Skewers }]);
  assert.deepEqual((await alerts('syllabus', x.kid2Link)).map((a) => a.body), ['kid2: Pins'], 'nine days ago: old news');
});

test('"Mark as learned" and its undo; not for an old date or a free concept', async () => {
  const mark = (topic: string | null, concept: string | null, date: string) => f.call('syllabus_mark_learned', f.owner, x.kid1, topic, concept, date, null);
  const old = await mark(x.Pins, null, await f.day(-20));
  assert.equal(old.ok, true, JSON.stringify(old));
  assert.equal((await mark(null, 'Played a simultaneous game', await f.day())).ok, true);
  assert.deepEqual((await alerts('syllabus', x.kid1Link)).map((a) => a.body), ['kid1: Forks']);
  const m = await mark(x.Skewers, null, await f.day());
  assert.deepEqual((await alerts('syllabus', x.kid1Link)).map((a) => a.body), ['kid1: Forks, Skewers']);
  const undone = await f.call('syllabus_mark_undo', f.owner, m.id, 'Marked by mistake');
  assert.equal(undone.ok, true, JSON.stringify(undone));
  assert.deepEqual((await alerts('syllabus', x.kid1Link)).map((a) => a.body), ['kid1: Forks']);
});

test('a new level: an alert once; a corrected level tells nothing; a step back takes it away', async () => {
  const level = async () => (await alerts('syllabus', x.kid2Link)).filter((a) => /level/i.test(a.title)).map((a) => a.body);
  await setLevel(x.kid2, 2);
  assert.deepEqual(await level(), [], 'changed on the day the student was added: a correction');
  await f.q(`update public.student_level_history set created_at = created_at - interval '40 days' where student_id = $1`, [x.kid2]);
  await setLevel(x.kid2, 3);
  assert.deepEqual(await level(), [`kid2 is now in ${await levelName(3)}.`]);
  assert.equal((await alerts('syllabus', x.kid2Link)).some((a) => a.body === 'kid2: Pins'), true, 'what was learned at the old level stays');
  await setLevel(x.kid2, 2);
  assert.deepEqual(await level(), []);
  await pushesDone();
});

test('the academy\'s own tournament: the children on the published list, once; not the Sunday ones; gone when undone or taken off the list', async () => {
  const date = await f.day(8);
  const month = date.slice(0, 7);
  const key = `TRN_${randomUUID()}`;
  const cls = (session_key: string, ids: string[], label: string) => ({ session_key, date, start_time: '10:00', end_time: '12:00', coach_name: 'Secret Coach', batch_label: label,
    batch_type: 'G', kind: 'tournament', tournament: { kind: 'manual', label }, student_ids: ids });
  const row = async (title: string, session_key: string) => (await f.q(`insert into public.tournaments (kind, title, tournament_date, start_time, end_time, groups)
    values ('manual', $1, $2, '10:00', '12:00', $3::jsonb) returning id`, [title, date, JSON.stringify([{ label: title, session_key }])]))[0].id as string;
  const mine = async () => (await alerts('tournament')).map((a) => [a.title, a.body, a.child_id]).sort((a, b) => String(a[1]).localeCompare(String(b[1])));

  const id = await row('Made-up Winter Cup', key);
  assert.deepEqual(await mine(), [], 'not before the class is on the published schedule');
  const sunday = cls(`SUN_${randomUUID()}`, [x.kid1, x.kid2], 'Level 1 Sunday Tournament');
  await publish(month, [cls(key, [x.kid1, x.other], 'Winter Cup'), sunday]);
  const when = (await f.q(`select to_char($1::date, 'FMDay, FMDD Mon YYYY') w`, [date]))[0].w;
  assert.deepEqual(await mine(), [['Tournament: Made-up Winter Cup', `kid1 plays on ${when} at 10:00 AM.`, x.kid1Link]], 'the engine\'s Sunday tournament sends nothing');
  assert.deepEqual((await alerts('tournament'))[0].target, { screen: 'events', id });
  assert.equal((await f.app('family_events', x.access)).tournaments.some((e: any) => e.tournament_id === id), true, 'and Events shows it');
  assert.equal(JSON.stringify(await alerts('tournament')).includes('Secret Coach'), false);
  assert.deepEqual(await queued(), ['tournament']);
  // published again with one more child: only that one is new
  await publish(month, [cls(key, [x.kid1, x.kid2], 'Winter Cup'), sunday]);
  assert.deepEqual((await mine()).map((a) => a[2]), [x.kid1Link, x.kid2Link]);
  assert.deepEqual(await queued(), ['tournament', 'tournament']);
  await publish(month, [cls(key, [x.kid2, x.other], 'Winter Cup'), sunday]);
  assert.deepEqual((await mine()).map((a) => a[2]), [x.kid2Link], 'taken off the list');
  // another time with the same children: the alert says so and is unread again; a holiday cancels the class, then it is back
  await f.app('family_alerts_read', x.access, null, true);
  const list = [x.kid2, x.other];
  await publish(month, [{ ...cls(key, list, 'Winter Cup'), start_time: '15:00', end_time: '17:00' }, sunday]);
  assert.deepEqual((await alerts('tournament')).map((a) => [a.body, a.read]), [[`kid2 plays on ${when} at 3:00 PM.`, false]]);
  await publish(month, [sunday]);
  assert.deepEqual(await mine(), [], 'the class is cancelled');
  await publish(month, [cls(key, list, 'Winter Cup'), sunday]);
  assert.deepEqual((await mine()).map((a) => a[1]), [`kid2 plays on ${when} at 10:00 AM.`]);
  await f.q(`update public.tournaments set title = 'Made-up Summer Cup' where id = $1`, [id]);
  assert.deepEqual((await mine()).map((a) => a[0]), ['Tournament: Made-up Summer Cup']);
  await f.q(`update public.tournaments set status = 'undone', undone_at = now() where id = $1`, [id]);
  assert.deepEqual(await mine(), []);
  // the row written after its class was published
  const late = `TRN_${randomUUID()}`;
  await publish(month, [cls(late, [x.kid1], 'Late'), sunday]);
  await row('Made-up Spring Tournament', late);
  assert.deepEqual((await mine()).map((a) => a[0]), ['Made-up Spring Tournament']);
  // a tournament that is over keeps its alert when its list is written again
  await f.q(`update public.tournaments set tournament_date = public.att_today() - 1 where title = 'Made-up Spring Tournament'`);
  const kept = await mine();
  assert.equal(kept.length, 1);
  const sid = (await f.q(`update public.class_sessions set class_date = public.att_today() - 1 where session_key = $1 returning id`, [late]))[0].id;
  await f.q(`delete from public.class_session_students where session_id = $1`, [sid]);
  await f.q(`insert into public.class_session_students (session_id, student_id) values ($1, $2)`, [sid, x.kid1]);
  assert.deepEqual(await mine(), kept);
});

test('review fixes: the day of the event only; an old undo; corrections of a level; the day of a new level; sisters', async () => {
  const [ann, bea] = [await f.student('Ann Made-up'), await f.student('Bea Made-up')];
  await f.q(`update public.student_level_history set created_at = created_at - interval '90 days' where student_id = any($1)`, [[ann, bea]]);
  const of = async (student: string) => (await f.q(`select a.title, a.body from app_private.family_alerts a join app_private.family_children fc on fc.id = a.child_id
    where fc.student_id = $1 and a.type = 'syllabus' order by a.dedupe_key`, [student])).map((a) => a.body as string);
  // learned two days ago, before the family had the app: the class of today tells about today only
  await taught(-2, [ann], [{ id: x.Forks }]);
  const fam = (await f.call('family_staff_create', f.owner, 'Family R', null, [ann, bea], null)).id as string;
  const today = await taught(0, [ann], [{ id: x.Pins }]);
  assert.deepEqual(await of(ann), ['Ann: Pins']);
  // the undo of a class of long ago still takes its alert away
  await f.q(`update app_private.family_alerts set dedupe_key = replace(dedupe_key, $1, $2) where child_id in (select id from app_private.family_children where student_id = $3)`,
    [await f.day(), await f.day(-30), ann]);
  await f.q(`update public.attendance_records set class_date = class_date - 30 where request_id = $1`, [today.request]);
  await f.q(`update public.attendance_requests set class_date = class_date - 30 where id = $1`, [today.request]);
  await reverse(today.request, ann);
  assert.deepEqual(await of(ann), []);
  // the day of a new level: what was learned at the old level that morning is told too
  await setLevel(ann, 2);
  await taught(0, [ann], [{ id: x.Skewers }, { id: x.Endings }]);
  const [two, three, four] = [await levelName(2), await levelName(3), await levelName(4)];
  assert.deepEqual((await of(ann)).sort(), [`Ann is now in ${two}.`, 'Ann: Skewers, Endings']);
  // 2 → 4 by mistake → 3: only the right level stays, and it counts as the step
  const up = async (student: string) => (await f.q(`select app_private.family_level_up($1)::text d`, [student]))[0].d;
  await f.q(`update public.student_level_history set created_at = created_at - interval '40 days', from_date = from_date - 40 where student_id = $1`, [ann]);
  await f.q(`update app_private.family_alerts set created_at = created_at - interval '40 days' where child_id in (select id from app_private.family_children where student_id = $1)`, [ann]);
  const was = await up(ann);
  assert.equal(was, await f.day(-40));
  await setLevel(ann, 4);
  await setLevel(ann, 3);
  assert.deepEqual((await of(ann)).filter((b) => b.includes(three) || b.includes(four)), [`Ann is now in ${three}.`]);
  assert.equal(await up(ann), await f.day());
  await setLevel(ann, 2);
  assert.equal(await up(ann), was, 'a wrong click put back: the old step is still the news of its day');
  assert.deepEqual((await of(ann)).filter((b) => b.includes(three) || b.includes(four)), []);
  // two sisters, approved in one step: the homework of one does not keep the other's topic quiet
  await f.q(`insert into app_private.family_sessions (family_id, access_hash, refresh_hash, access_expires_at, refresh_expires_at)
    values ($1, $2, $3, now() + interval '1 day', now() + interval '1 day')`, [fam, H('r-acc'), H('r-ref')]);
  await f.q(`insert into app_private.family_devices (family_id, session_id, platform, push_token, enabled)
    select family_id, id, 'android', 'fcm-made-up-token-of-the-sisters', true from app_private.family_sessions where access_hash = $1`, [H('r-acc')]);
  await f.q(`with x as (select fc.family_id, fc.id, s.full_name from app_private.family_children fc join public.students s on s.id = fc.student_id where fc.student_id = any($1))
    insert into app_private.family_alerts (family_id, child_id, type, title, body, screen, dedupe_key)
    select family_id, id, case when full_name like 'Ann%' then 'homework' else 'syllabus' end, 'T', 'B', 'homework', 'sis:' || id from x`, [[ann, bea]]);
  assert.equal((await f.q(`select count(*)::int n from app_private.family_push_outbox o join app_private.family_alerts a on a.id = o.alert_id where a.dedupe_key like 'sis:%'`))[0].n, 2);
});

test('highlights on Home: the child\'s own results and level, three at most, with the academy\'s colours', async () => {
  const home = async (child = x.kid1Link) => {
    const h = await f.app('family_child_home', x.access, child);
    assert.equal(h.ok, true, JSON.stringify(h));
    return h;
  };
  assert.deepEqual([(await home()).highlights, (await home()).highlight_colors], [[], null]);
  assert.equal((await f.app('family_academy', x.access)).academy.features.highlights, true);
  const save = async (student: string, fields: Record<string, unknown>) => {
    const r = await f.call('records_save', f.owner, null, JSON.stringify({ student_id: student, category: 'district', awards: [], notes: 'secret note',
      evidence_url: 'https://drive.google.com/secret', ...fields }));
    assert.equal(r.ok, true, JSON.stringify(r));
    return (await f.q(`select id from public.tournament_records where student_id = $1 and tournament_name = $2 order by created_at desc limit 1`, [student, fields.tournament_name]))[0].id as string;
  };
  const second = await save(x.kid1, { tournament_name: 'Made-up District Open', tournament_date: await f.day(-5), position: 2, awards: ['medal'] });
  await save(x.kid1, { tournament_name: 'Made-up Low Place', tournament_date: await f.day(-4), position: 34 });
  await save(x.kid1, { tournament_name: 'Made-up Old Cup', tournament_date: await f.day(-61), position: 1, awards: ['trophy'] });
  await save(x.kid2, { tournament_name: 'Made-up Other Child', tournament_date: await f.day(-2), position: 1 });
  const on = async (d: number) => (await f.q(`select to_char(public.att_today() + $1::int, 'FMDD Mon YYYY') w`, [d]))[0].w;
  const h = await home();
  assert.deepEqual(h.highlights, [{ highlight_id: `res_${second}`, title: '2nd place', subtitle: `Made-up District Open, ${await on(-5)}`, date: await f.day(-5), picture: 'medal' }]);
  assert.deepEqual(h.highlight_colors, { primary: '#112233', accent: '#445566' });
  assert.equal(/secret|Other Child/.test(JSON.stringify(h)), false);
  // the newest three; a deleted result goes
  await save(x.kid1, { tournament_name: 'Made-up Cup 1', tournament_date: await f.day(-3), awards: ['certificate'] });
  await save(x.kid1, { tournament_name: 'Made-up Cup 2', tournament_date: await f.day(-2), position: 1 });
  await f.q(`update public.student_level_history set created_at = created_at - interval '40 days' where student_id = $1`, [x.kid1]);
  await setLevel(x.kid1, 2);
  const three = (await home()).highlights;
  assert.deepEqual(three.map((x: any) => [x.title, x.picture]), [[`${await levelName(2)} reached`, 'level'], ['1st place', 'trophy'], ['Certificate', 'certificate']]);
  assert.equal(three[0].subtitle, `Since ${await on(0)}`);
  await f.q(`update public.tournament_records set deleted_at = now() where tournament_name in ('Made-up Cup 1', 'Made-up Cup 2')`);
  assert.deepEqual((await home()).highlights.map((x: any) => x.title), [`${await levelName(2)} reached`, '2nd place']);
  assert.deepEqual((await home(x.kid2Link)).highlights.map((x: any) => x.title), ['1st place']);
});

test('nothing while the app is off or the family is turned off: the same real paths work and write no family row', async () => {
  const rows = async () => (await f.q(`select (select count(*)::int from app_private.family_alerts) a, (select count(*)::int from app_private.family_push_outbox) p`))[0];
  await f.q(`delete from app_private.family_alerts where true`);   // (an event may still take an old alert away)
  const before = await rows();
  assert.deepEqual(before, { a: 0, p: 0 });
  const everything = async () => {
    const c = await taught(0, [x.kid2], [{ id: x.Endings }], 'Homework nobody hears of');
    await reverse(c.request, x.kid2);
    await setLevel(x.kid2, 4);
    await setLevel(x.kid2, 2);
    const hol = (await f.t.service<any>(`insert into public.holidays (name, dates, scope) values ('Quiet day', $1::date[], 'academy') returning id`, [`{${await f.day(12)}}`]))[0].id;
    await f.t.service(`update public.holidays set status = 'undone' where id = $1`, [hol]);
    const date = await f.day(15);
    const key = `TRN_${randomUUID()}`;
    await f.q(`insert into public.tournaments (kind, title, tournament_date, start_time, end_time, groups) values ('manual', 'Quiet Cup', $1, '10:00', '12:00', $2::jsonb)`,
      [date, JSON.stringify([{ label: 'Quiet', session_key: key }])]);
    const r = await publish(date.slice(0, 7), [{ session_key: key, date, start_time: '10:00', end_time: '12:00', coach_name: 'Coach', batch_label: 'Quiet', batch_type: 'G', kind: 'tournament',
      tournament: { kind: 'manual', label: 'Quiet' }, student_ids: [x.kid1, x.kid2] }]);
    assert.ok(r, 'the month is published');
    await f.q(`update public.tournaments set status = 'undone', undone_at = now() where title = 'Quiet Cup' and status = 'applied'`);
  };
  await f.q(`update app_private.family_app_settings set enabled = false where true`);
  await everything();
  assert.deepEqual(await rows(), before, 'the app off');
  await f.q(`delete from app_private.family_app_settings where true`);
  await everything();
  assert.deepEqual(await rows(), before, 'never set up: a new portal');
  await f.call('family_staff_settings_set', f.owner, JSON.stringify({ enabled: true }));
  await f.q(`update app_private.families set status = 'disabled' where true`);
  await everything();
  assert.deepEqual(await rows(), before, 'the family off');
});

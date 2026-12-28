/**
 * The family app: alerts, pushes, leave notices, deletion (migration 20261231254000_family_app) — npm run test:db. Proves:
 *   • alerts are written by the events themselves, once per family and event: a holiday (taken back when undone), an approved
 *     class with homework (an old class or a re-approval tells nothing), a reply to a leave notice, a message; nothing before the
 *     consent; a child who left takes their alerts away (they come back with the student); unread counts in the list and on Home;
 *   • pushes: an outbox row only for a family with a phone that takes pushes; a claim is taken once; an unregistered token goes;
 *   • leave notices: today or later, ≤ 14 days, a note, an Idempotency-Key that gives back the same notice; an answer is final and
 *     audited without the note;
 *   • deletion: the family is signed out at once and its codes stop; staff cancel with a reason or complete it; the schedule
 *     completes it when due; the students stay; the audit row holds no names; the web form never tells whether a family exists,
 *     caps itself, and only a Super Admin sees it.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { hashIp } from '../../server/core/locks';
import { familyDb, FamilyDb, H, PREFIX } from './familyKit';

let f: FamilyDb;
const x: Record<string, string> = {};
const alerts = async (access: string) => f.app('family_alerts', access, null);
const phone = () => `fcm-made-up-token-${randomUUID()}`;

before(async () => {
  f = await familyDb();
  for (const n of ['1', '2', '3']) x[`student${n}`] = await f.student(`Kid${n} Made-up`);
  x.fam = await f.family('Made-up Family PA', [x.student1, x.student3], 'code-pa');
  x.fam2 = await f.family('Made-up Family PA2', [x.student2], 'code-pa2');
  x.famDel = await f.family('Made-up Family PA3', [x.student2], 'code-pa3', [{ relation: 'Father', name: 'Made-up Guardian', phone: '+91 00000 00009' }]);
});
after(async () => f?.t.close());

test('a holiday alerts every family with a current child (once), never before the consent, and goes away when undone', async () => {
  const before = await f.signIn('code-pa');   // no consent yet
  assert.deepEqual([(await alerts(before.access)).items, (await alerts(before.access)).unread], [[], 0]);
  const a = await f.ready('code-pa');
  const hol = (await f.t.service<any>(`insert into public.holidays (name, dates, scope) values ('Made-up Festival', $1::date[], 'academy') returning id`, [`{${await f.day(10)}}`]))[0].id;
  const list = await alerts(a.access);
  const mine = list.items.filter((i: any) => i.type === 'holiday');
  assert.equal(mine.length, 1, JSON.stringify(list));
  assert.deepEqual([mine[0].title, mine[0].child_id, mine[0].target], ['Holiday: Made-up Festival', null, { screen: 'events', id: hol }]);
  assert.ok(list.unread >= 1);
  assert.ok((await f.app('family_events', a.access)).holidays.some((h: any) => h.name === 'Made-up Festival'), 'and Events shows it');
  const n = async () => (await f.q(`select count(*)::int n from app_private.family_alerts where dedupe_key = $1`, ['hol:' + hol]))[0].n;
  await f.t.service(`update public.holidays set name = name where id = $1`, [hol]);
  assert.equal(await n(), 3, 'PA, PA2 and PA3, once each');
  await f.t.service(`update public.holidays set status = 'undone' where id = $1`, [hol]);
  assert.equal(await n(), 0);
});

test('an approved class with homework alerts the families of its children; pending, old or re-approved classes do not', async () => {
  const a2 = await f.ready('code-pa2');
  const kid = a2.kids[0].child_id;
  const mk = async (date: string, homework: string) => {
    const log = (await f.t.service<any>(`insert into public.batches (user_id, work_date, start_time, end_time, class_name, topic, homework, class_type, class_status)
      values ($1, $2, '05:00 PM', '06:00 PM', 'Class', 'Knight forks', $3, 'general', 'completed') returning id`, [f.coach, date, homework]))[0].id;
    const req = (await f.t.service<any>(`insert into public.attendance_requests (session_key, coach_id, class_date, start_time, class_log_id, status)
      values ($1, $2, $3, '17:00', $4, 'pending') returning id`, [`made-up-${randomUUID()}`, f.coach, date, log]))[0].id;
    await f.t.service(`insert into public.attendance_request_students (request_id, student_id) values ($1, $2)`, [req, x.student2]);
    return { log, req };
  };
  const approve = (req: string) => f.t.service(`update public.attendance_requests set status = 'approved', reviewed_by = $2, reviewed_at = now() where id = $1`, [req, f.admin]);
  const homework = async () => (await alerts(a2.access)).items.filter((i: any) => i.type === 'homework');
  const hw = await mk(await f.day(), 'Solve puzzles 1-5');
  assert.equal((await homework()).length, 0, 'pending: nothing yet');
  await approve(hw.req);
  const got = await homework();
  assert.equal(got.length, 1, JSON.stringify(got));
  assert.deepEqual([got[0].title, got[0].body, got[0].child_id, got[0].target], ['New homework', 'Kid2: Knight forks', kid, { screen: 'homework', id: hw.log }]);
  assert.equal((await f.app('family_child_homework', a2.access, kid, null)).items[0].instructions, 'Solve puzzles 1-5');
  // two families share student2 (PA2 and PA3): one alert each
  assert.equal((await f.q(`select count(*)::int n from app_private.family_alerts where dedupe_key like $1`, [`hw:${hw.log}:%`]))[0].n, 2);
  // a re-approval repeats nothing; an old class and a class without homework tell nothing
  await f.t.service(`update public.attendance_requests set status = 'pending', reviewed_by = null, reviewed_at = null where id = $1`, [hw.req]);
  await approve(hw.req);
  await approve((await mk(await f.day(-10), 'Old homework')).req);
  await approve((await mk(await f.day(), '')).req);
  assert.equal((await homework()).length, 1);
  // Home counts the unread ones; read one, then all
  const list = await alerts(a2.access);
  assert.equal((await f.app('family_child_home', a2.access, kid)).unread_alerts, list.unread);
  assert.equal((await f.app('family_alerts_read', a2.access, [got[0].alert_id, randomUUID()], false)).unread, list.unread - 1);
  assert.equal((await f.app('family_alerts_read', a2.access, null, true)).unread, 0);
});

test('a child who left takes their alerts away; reactivated, they come back', async () => {
  const a = await f.ready('code-pa');
  const kid3 = a.kids.find((c) => c.display_name.startsWith('Kid3'))!.child_id;
  await f.q(`insert into app_private.family_alerts (family_id, child_id, type, title, body, screen, dedupe_key) values ($1, $2, 'general', 'For kid 3', 'x', 'home', $3)`, [x.fam, kid3, `test:${randomUUID()}`]);
  const n = (await alerts(a.access)).items.length;
  await f.t.service(`update public.students set status = 'past' where id = $1`, [x.student3]);
  assert.equal((await alerts(a.access)).items.length, n - 1);
  await f.t.service(`update public.students set status = 'current' where id = $1`, [x.student3]);
  assert.equal((await alerts(a.access)).items.length, n);
});

test('pushes: queued only for a family with a phone; claimed once; an unregistered token is removed', async () => {
  const token = phone();
  await f.ready('code-pa', token);
  await f.q(`update app_private.family_push_outbox set sent_at = now() where sent_at is null`);   // earlier tests' rows
  const claim = async () => (await f.call('family_push_claim', 10)).items as any[];
  const done = (r: unknown) => f.call('family_push_done', JSON.stringify([r]));
  const key = randomUUID();
  for (const why of ['sent', 'sent again: the same answer']) assert.equal((await f.call('family_message_send', f.admin, 'Made-up notice', 'Class photos are ready.', key)).families, 3, why);
  assert.equal((await f.q(`select count(*)::int n from app_private.family_alerts where title = 'Made-up notice'`))[0].n, 3, 'nobody gets it twice');
  assert.equal((await f.q(`select count(*)::int n from public.audit_logs where action = 'family.message_sent'`))[0].n, 1);
  const queued = await f.q(`select a.family_id from app_private.family_push_outbox o join app_private.family_alerts a on a.id = o.alert_id where o.sent_at is null`);
  assert.deepEqual(queued.map((r) => r.family_id), [x.fam], 'only PA has a phone that takes pushes');
  const [c1, ...more] = await claim();
  assert.equal(more.length, 0);
  assert.deepEqual([c1.type, c1.tokens, typeof c1.academy], ['general', [{ token, platform: 'android' }], 'string']);
  assert.equal((await claim()).length, 0, 'a claimed row waits (back-off): never sent twice');
  // one phone has it, another was not reached: only that one is tried again
  await done({ outbox_id: c1.outbox_id, sent: false, error: 'busy', retry_tokens: ['another-phone'] });
  await f.q(`update app_private.family_push_outbox set next_at = now() where id = $1`, [c1.outbox_id]);
  assert.deepEqual((await claim())[0].tokens, []);
  await done({ outbox_id: c1.outbox_id, sent: true, dead_tokens: [token] });
  assert.notEqual((await f.q(`select sent_at from app_private.family_push_outbox where id = $1`, [c1.outbox_id]))[0].sent_at, null);
  assert.ok((await f.q(`select push_token, enabled from app_private.family_devices where family_id = $1`, [x.fam])).every((d) => d.push_token === null && !d.enabled), 'the dead token is gone');
  // the same phone signed in again (the old sign-out never arrived): the push goes to the last sign-in only
  const same = phone();
  await f.ready('code-pa2', same);
  await f.ready('code-pa', same);
  assert.deepEqual((await f.q(`select family_id from app_private.family_devices where push_token = $1`, [same])).map((r) => r.family_id), [x.fam]);
  // old news is never pushed: a claim gives nobody to send to, and the maintenance run closes what never went out
  await f.call('family_message_send', f.admin, 'Made-up old notice', 'x', randomUUID());
  await f.q(`update app_private.family_alerts set created_at = now() - interval '2 days' where title = 'Made-up old notice'`);
  assert.deepEqual((await claim()).map((i) => i.tokens), [[]]);
  await f.q(`update app_private.family_push_outbox set created_at = now() - interval '2 days' where sent_at is null`);
  await f.call('family_maintenance');
  assert.equal((await f.q(`select count(*)::int n from app_private.family_push_outbox where sent_at is null`))[0].n, 0);
  assert.match(await f.refusal('family_message_send', f.admin, 'Hi', '', randomUUID()), /title .* message/);
});

test('leave notices: the app\'s rules, the same notice for the same key, a final answer', async () => {
  const a = await f.ready('code-pa');
  const k1 = a.kids.find((c) => c.display_name.startsWith('Kid1'))!.child_id;
  const d = await f.day();
  const send = (kind: string, from: string, to: string, note: string, key: string) => f.app('family_child_notice_create', a.access, k1, kind, from, to, note, key);
  assert.equal((await send('single_day', await f.day(-1), await f.day(-1), 'Ill', 'key-past-0001')).details.fields.from_date, 'Date must be today or later');
  assert.equal((await send('short_break', d, await f.day(14), 'Trip', 'key-long-0001')).details.fields.to_date, 'Exceeds max break days');
  assert.equal((await send('single_day', d, d, '   ', 'key-note-0001')).details.fields.note, 'Invalid note length');
  assert.equal((await send('single_day', d, d, 'Ill', 'bad')).details.fields.idempotency_key, 'Missing or invalid');
  const good = async () => send('short_break', await f.day(1), await f.day(3), 'Family function (made up)', 'key-good-0001');
  const n1 = await good();
  assert.deepEqual([n1.ok, n1.notice.status, n1.notice.kind, n1.notice.child_id], [true, 'sent', 'short_break', k1], JSON.stringify(n1));
  const id = n1.notice.notice_id;
  assert.equal((await good()).notice.notice_id, id, 'the same key: the same notice');
  assert.equal((await f.app('family_child_notices', a.access, k1)).items.length, 1);
  const open = await f.call('family_notices_staff', f.admin, 'open');
  assert.ok(open.notices.some((n: any) => n.id === id && n.student_name === 'Kid1 Made-up' && n.family === 'Made-up Family PA'));
  // seen, then accepted with a reply: the family gets an alert; a second answer is refused
  const answer = (how: string, reply: string | null = null) => f.call('family_notice_answer', f.admin, id, how, reply);
  assert.equal((await answer('seen')).status, 'seen');
  assert.equal((await answer('accept', 'Noted, see you after.')).status, 'accepted');
  // P0001: the server passes this text on (a 23505 becomes "That record already exists.")
  await assert.rejects(answer('decline'), (e: any) => e.code === 'P0001' && /already answered/.test(e.message));
  const seen = (await f.app('family_child_notices', a.access, k1)).items[0];
  assert.deepEqual([seen.status, seen.staff_reply], ['accepted', 'Noted, see you after.']);
  const al = (await alerts(a.access)).items.find((i: any) => i.type === 'notice_update');
  assert.equal(al.title, 'Leave notice accepted');
  assert.match(al.body, /^Kid1, .+: Noted, see you after\.$/);
  const audit = await f.q(`select action, metadata from public.audit_logs where action like 'family.notice_%' and metadata->>'notice_id' = $1 order by id`, [id]);
  assert.deepEqual(audit.map((r) => r.action), ['family.notice_sent', 'family.notice_seen', 'family.notice_accepted']);
  assert.equal(JSON.stringify(audit).includes('Family function'), false, 'the note never goes into the audit log');
});

test('deletion: signed out at once, codes stopped; staff cancel with a reason or complete it; the students stay; no names in the audit', async () => {
  const s = await f.ready('code-pa3', phone());
  const r = await f.app('family_deletion_request', s.access, 'We moved (made up)');
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(Math.round((Date.parse(r.due_at) - Date.now()) / 86400000), 7);
  assert.equal((await f.app('family_me', s.access)).error, 'session_expired', 'signed out at once');
  assert.equal((await f.q(`select count(*)::int n from app_private.family_devices where family_id = $1`, [x.famDel]))[0].n, 0);
  assert.equal((await f.signIn('code-pa3', 'ip-9')).r.error, 'invalid_code', 'its codes stopped');
  const card = (await f.call('family_staff_list', f.admin)).families.find((c: any) => c.id === x.famDel);
  assert.deepEqual([card.deletion_requested, card.deletion.reason], [true, 'We moved (made up)']);
  assert.match(await f.refusal('family_staff_code', f.admin, x.famDel, H('code-pa3-x'), 'CCCC'), /asked to delete its account/, 'no new code while it is open');
  assert.match(await f.refusal('family_staff_deletion', f.admin, x.famDel, false, ''), /Give the reason/);
  const kept = await f.call('family_staff_deletion', f.admin, x.famDel, false, 'The family called to keep it');
  assert.deepEqual([kept.deleted, kept.family.deletion_requested], [false, false]);
  // asked again, completed by staff: the family and its app data are gone, the student stays
  assert.equal((await f.call('family_staff_code', f.admin, x.famDel, H('code-pa3-new'), 'BBBB')).ok, true);
  await f.app('family_deletion_request', (await f.signIn('code-pa3-new')).access, null);
  // a sign-in that passed its checks just before the deletion was saved opens no session
  await assert.rejects(f.q(`select app_private.family_session_new($1, $2, $3, 900, 60, 'android', '1.0.0')`, [x.famDel, H('late-a'), H('late-b')]), /not valid any more/);
  const done = await f.call('family_staff_deletion', f.admin, x.famDel, true, null);
  assert.deepEqual([done.deleted, done.family], [true, null]);
  for (const tbl of ['families', 'family_children', 'family_guardians', 'family_codes', 'family_sessions', 'family_consents', 'family_alerts', 'family_deletion_requests']) {
    assert.equal((await f.q(`select count(*)::int n from app_private.${tbl} where ${tbl === 'families' ? 'id' : 'family_id'} = $1`, [x.famDel]))[0].n, 0, tbl);
  }
  assert.equal((await f.q(`select count(*)::int n from public.students where id = $1`, [x.student2]))[0].n, 1, 'the student record stays');
  const audit = (await f.q(`select metadata from public.audit_logs where action = 'family.deleted' and target_id = $1`, [x.famDel]))[0];
  assert.equal(audit.metadata.by, 'staff');
  assert.equal(/Made-up|Guardian|moved/.test(JSON.stringify(audit)), false, 'no names in the audit row');
});

test('deletion when due: the maintenance run completes it', async () => {
  const fam = await f.family('Made-up Family PB', [x.student3], 'code-pb');
  await f.app('family_deletion_request', (await f.signIn('code-pb')).access, null);
  assert.equal((await f.call('family_maintenance')).families_deleted, 0, 'not due yet');
  await f.q(`update app_private.family_deletion_requests set due_at = now() - interval '1 minute' where family_id = $1`, [fam]);
  assert.equal((await f.call('family_maintenance')).families_deleted, 1);
  assert.equal((await f.q(`select count(*)::int n from app_private.families where id = $1`, [fam]))[0].n, 0);
  assert.equal((await f.q(`select metadata->>'by' b from public.audit_logs where action = 'family.deleted' and target_id = $1`, [fam]))[0].b, 'schedule');
});

test('the web form: capped with a clear answer, open while accounts exist, other letters stored nowhere, Super Admins only', async () => {
  assert.deepEqual((await f.call('family_public_academies')).academies.map((a: any) => a.code), [PREFIX]);
  const ask = (academy: string, ip: string) => f.call('family_web_deletion_request', academy, 'Made-up Parent', 'Made-up Kid', '+91 00000 00007', null, hashIp(ip));   // the server's own hash
  assert.equal((await ask('NOPE', 'w1')).message, 'Please choose your academy.');
  const n = async () => (await f.q(`select count(*)::int n from app_private.family_web_deletion_requests`))[0].n;
  assert.equal(await n(), 0, 'stored nowhere');
  // the app turned off: the families' accounts are still there, so the form still works
  await f.q(`update app_private.family_app_settings set enabled = false where true`);
  for (let i = 0; i < 5; i++) assert.deepEqual(await ask(PREFIX.toLowerCase(), 'w2'), { ok: true });
  await f.q(`update app_private.family_app_settings set enabled = true where true`);
  for (let i = 0; i < 20; i++) await ask(PREFIX, 'w3');
  assert.equal((await ask(PREFIX, 'w3')).error, 'rate_limited', 'too many: said so, never dropped behind a thank-you');
  await f.q(`delete from app_private.family_web_deletion_requests where ip_hash = $1`, [hashIp('w3')]);
  const mine = (await f.call('family_web_deletions_staff', f.owner)).requests;
  assert.equal(mine.length, 5);
  const handle = (i: number, status: string, note: string | null, fam: string | null) => f.refusal('family_web_deletion_handle', f.owner, mine[i].id, status, note, fam);
  assert.match(await f.refusal('family_web_deletion_handle', f.admin, mine[0].id, 'rejected', 'No', null), /Super Admins only/);
  assert.match(await handle(0, 'rejected', '', null), /Give the reason/);
  assert.match(await handle(0, 'done', null, null), /Give the reason/);
  assert.match(await handle(0, 'done', null, randomUUID()), /Family not found/);
  assert.equal((await f.call('family_web_deletions_staff', f.owner)).requests.filter((r: any) => r.status === 'open').length, 5, 'a refused family closes nothing');
  assert.deepEqual(await f.call('family_web_deletion_handle', f.owner, mine[0].id, 'done', null, x.fam2), { ok: true, family_deleted: true });
  assert.equal((await f.q(`select count(*)::int n from app_private.families where id = $1`, [x.fam2]))[0].n, 0, 'the family is gone');
  assert.equal((await f.q(`select count(*)::int n from public.students where id = $1`, [x.student2]))[0].n, 1, 'the student stays');
  assert.match(await handle(0, 'done', 'again', null), /already handled/);
  assert.equal(await handle(1, 'done', 'No such family', null), 'no error');
});

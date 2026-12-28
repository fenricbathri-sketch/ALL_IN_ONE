/**
 * Academy achievements: posts staff write for the family app (migrations 20261231254100 + 254200) — npm run test:db. Proves:
 *   • who writes: a Super Admin everything; an Admin only posts for chosen students, never "whole academy"; a coach nothing;
 *   • what a family sees: published, started and not ended, meant for the child, no linked student in the bin; never a draft or a
 *     deleted post: the same rule for Home, the list, one post and its picture;
 *   • a picture or a linked student needs the parents' permission; a new picture or another child asks again;
 *   • an old version is refused, the same new post sent twice is one post, each change has its audit row without the text;
 *   • no picture file is forgotten: uploads that were never used, replaced and deleted ones are all listed for removal;
 *   • a linked student deleted for good takes the post down with its picture;
 *   • Clear all data takes the families and the posts too, and leaves the pictures on the list to remove.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { familyDb, FamilyDb, H } from './familyKit';

let f: FamilyDb;
const x: Record<string, string> = {};
const KEY = () => randomBytes(16).toString('base64url');
const FIELDS = { title: 'City open: first place (made up)', summary: 'Short text', details: 'Long text', category: 'tournament_winner', achieved_on: '2026-01-05' };
const save = (actor: string, fields: Record<string, unknown>, id = randomUUID() as string, version: number | null = null) =>
  f.call('family_post_save', actor, id, version, JSON.stringify(version === null ? { ...FIELDS, ...fields } : fields));
async function live(actor: string, fields: Record<string, unknown>, permission = false) {
  const p = (await save(actor, fields)).post;
  const r = await f.call('family_post_status', actor, p.id, p.version, true, permission);
  assert.equal(r.ok, true, JSON.stringify(r));
  return r.post;
}
const listFor = async (child: string, cursor: string | null = null) => f.app('family_child_posts', x.access, x[child], cursor);
/** What one child's family sees, the same in both lists (Home shows the first eight). */
async function sees(child: string): Promise<string[]> {
  const list = await listFor(child);
  assert.equal(list.ok, true, JSON.stringify(list));
  const ids = list.items.map((i: any) => i.post_id) as string[];
  const home = await f.app('family_child_home', x.access, x[child]);
  assert.deepEqual(home.academy_achievements.map((i: any) => i.post_id), ids.slice(0, 8));
  return ids;
}
const one = (child: string, id: string) => f.app('family_child_post', x.access, x[child], id);
const wipe = () => f.q(`delete from app_private.family_posts where true`);
const trash = async () => (await f.q(`select path from app_private.family_post_trash where due_at <= now() order by path`)).map((r) => r.path as string);

before(async () => {
  f = await familyDb();
  for (const n of ['kid', 'sister', 'star']) x[n] = await f.student(`${n} Madeup`);
  x.fam = await f.family('Family F', [x.kid, x.sister], 'code-f');
  await f.family('Family G', [x.star], 'code-g');
  const s = await f.signIn('code-f');
  const me = await f.app('family_me', s.access);
  assert.equal((await f.app('family_child_posts', s.access, me.children[0].child_id, null)).error, 'consent_required', 'nothing before the consent');
  assert.equal((await f.app('family_consent_accept', s.access, me.consent.version)).ok, true);
  x.access = s.access;
  for (const n of ['kid', 'sister']) x[`${n}Link`] = await f.link(x.fam, x[n]);
  x.session = (await f.q(`select id from app_private.family_sessions where family_id = $1`, [x.fam]))[0].id;
  x.academy = (await f.q(`select public.default_academy() id`))[0].id;
});
after(async () => f?.t.close());

test('audience and state: a family sees exactly the live posts meant for the child', async () => {
  const all = await live(f.owner, { audience: 'academy' });
  const kid = await live(f.owner, { audience: 'students', student_ids: [x.kid], show_students: true }, true);
  const draft = (await save(f.owner, { audience: 'academy' })).post;
  const future = await live(f.owner, { audience: 'academy', publish_at: new Date(Date.now() + 3600_000).toISOString() });
  const over = await live(f.owner, { audience: 'academy', publish_at: '2026-01-06T00:00:00Z' });
  await f.q(`update app_private.family_posts set expire_at = now() - interval '1 minute' where id = $1`, [over.id]);
  assert.deepEqual(await sees('kidLink'), [kid.id, all.id], 'newest first');
  assert.deepEqual(await sees('sisterLink'), [all.id], 'the sister has not the post for the other child');
  for (const [id, why] of [[draft.id, 'draft'], [future.id, 'not started'], [over.id, 'over']]) assert.equal((await one('kidLink', id)).error, 'post_gone', why);
  assert.equal((await one('sisterLink', kid.id)).error, 'post_gone', 'another child\'s');
  const full = (await one('kidLink', kid.id)).post;
  assert.equal(full.details, 'Long text');
  assert.deepEqual([full.students, full.branches], [['kid'], []], 'first name only');
  assert.doesNotMatch(JSON.stringify(full), new RegExp(`Madeup|${x.kid}|created_by|permission`), 'no full name, student id or staff');
  const states = Object.fromEntries((await f.call('family_posts_staff', f.owner, null, null)).items.map((i: any) => [i.id, i.state]));
  assert.deepEqual([states[all.id], states[draft.id], states[future.id], states[over.id]], ['live', 'draft', 'scheduled', 'expired']);
  assert.deepEqual((await f.call('family_posts_staff', f.owner, 'draft', null)).items.map((i: any) => i.id), [draft.id]);
  // edited, taken down, published again, deleted: the next request shows it
  const e = await f.call('family_post_save', f.owner, all.id, all.version, JSON.stringify({ title: 'Corrected title' }));
  assert.equal((await one('kidLink', all.id)).post.title, 'Corrected title');
  const down = await f.call('family_post_status', f.owner, all.id, e.post.version, false, false);
  assert.equal(down.post.state, 'unpublished');
  assert.deepEqual(await sees('kidLink'), [kid.id]);
  const up = await f.call('family_post_status', f.owner, all.id, down.post.version, true, false);
  assert.equal((await sees('kidLink')).length, 2);
  assert.equal((await f.call('family_post_delete', f.owner, all.id, up.post.version)).ok, true);
  assert.equal((await one('kidLink', all.id)).error, 'post_gone');
  await wipe();
});

test('a family turned off, an app switched off and a student in the bin show nothing', async () => {
  const p = await live(f.owner, { audience: 'academy' });
  await f.q(`update app_private.family_app_settings set enabled = false where true`);
  assert.equal((await one('kidLink', p.id)).error, 'family_disabled');
  await f.q(`update app_private.family_app_settings set enabled = true where true`);
  await f.q(`update app_private.families set status = 'disabled' where id = $1`, [x.fam]);
  assert.equal((await one('kidLink', p.id)).error, 'family_disabled');
  await f.q(`update app_private.families set status = 'active' where id = $1`, [x.fam]);
  // a student in the bin hides the posts that name them, and comes back with them
  const star = await live(f.owner, { audience: 'academy', student_ids: [x.star] }, true);
  assert.equal((await one('kidLink', star.id)).ok, true);
  await f.q(`update public.students set deleted_at = now() where id = $1`, [x.star]);
  assert.equal((await one('kidLink', star.id)).error, 'post_gone');
  await f.q(`update public.students set deleted_at = null where id = $1`, [x.star]);
  assert.equal((await one('kidLink', star.id)).ok, true);
  await wipe();
});

test('who writes: a Super Admin all; an Admin only posts for chosen students (a coach: familyApp.test.ts)', async () => {
  const mine = await live(f.admin, { audience: 'students', student_ids: [x.kid] }, true);
  const mine2 = await live(f.admin, { audience: 'students', student_ids: [x.star] }, true);
  const forAll = await live(f.owner, { audience: 'academy' });
  const draft = (await save(f.owner, { audience: 'academy' })).post;
  const no = (fn: string, ...args: unknown[]) => f.refusal(fn, f.admin, ...args);
  assert.match(await no('family_post_save', randomUUID(), null, JSON.stringify({ ...FIELDS, audience: 'academy' })), /Only a Super Admin/);
  assert.match(await no('family_post_save', mine.id, mine.version, JSON.stringify({ audience: 'academy' })), /Only a Super Admin/, 'nor by changing an own post');
  assert.match(await no('family_post_save', randomUUID(), null, JSON.stringify({ ...FIELDS, audience: 'students', student_ids: [randomUUID()] })), /Choose the students again/);
  const card = (await f.call('family_posts_staff', f.admin, null, null)).items.find((i: any) => i.id === forAll.id);
  assert.equal(card.can_edit, false, 'seen, not changed');
  assert.match(await no('family_post_save', forAll.id, forAll.version, JSON.stringify({ title: 'Mine now' })), /Only a Super Admin/);
  assert.match(await no('family_post_status', forAll.id, forAll.version, false, false), /Only a Super Admin/);
  assert.match(await no('family_post_delete', forAll.id, forAll.version), /Only a Super Admin/);
  assert.match(await no('family_post_image_start', forAll.id, forAll.version, KEY()), /Only a Super Admin/);
  assert.match(await no('family_posts_order', [mine.id, forAll.id]), /only order/);
  assert.match(await no('family_post_get', draft.id), /not found/, 'the academy\'s draft');
  assert.equal((await f.call('family_posts_order', f.admin2, [mine.id, mine2.id])).ok, true);
  await wipe();
});

test('the picture bucket is private and takes JPEG only', async () => {
  const bucket = (await f.q(`select public, allowed_mime_types from storage.buckets where id = 'academy-achievements'`))[0];
  assert.deepEqual([bucket.public, bucket.allowed_mime_types], [false, ['image/jpeg']]);
});

test('the parents\' permission: needed for a picture or a linked student, and asked again for a new one', async () => {
  const p = (await save(f.owner, { audience: 'academy', student_ids: [x.star] })).post;
  assert.match(await f.refusal('family_post_status', f.owner, p.id, p.version, true, false), /parents of every child/);
  const up = (await f.call('family_post_status', f.owner, p.id, p.version, true, true)).post;
  assert.ok(up.permission_at);
  assert.equal((await f.q(`select permission_by from app_private.family_posts where id = $1`, [p.id]))[0].permission_by, f.owner, 'who confirmed');
  const change = (v: unknown) => f.refusal('family_post_save', f.owner, p.id, up.version, JSON.stringify(v));
  assert.match(await change({ student_ids: [x.star, x.kid] }), /parents of every child/, 'one more child');
  assert.match(await change({ show_students: true }), /parents of every child/, 'first names switched on');
  const titled = (await f.call('family_post_save', f.owner, p.id, up.version, JSON.stringify({ title: 'Only the title' }))).post;
  assert.ok(titled.permission_at, 'a text change keeps it');
  const key = KEY();
  await f.call('family_post_image_start', f.owner, p.id, titled.version, key);
  assert.match(await f.refusal('family_post_image_set', f.owner, p.id, titled.version, key, false), /parents of every child/, 'a new picture');
  assert.equal((await f.call('family_post_image_set', f.owner, p.id, titled.version, key, true)).post.image_path, `${x.academy}/${p.id}/${key}.jpg`);
  await wipe();
});

test('pictures: every check again for the signed address; no file is ever forgotten', async () => {
  await f.q(`delete from app_private.family_post_trash where true`);
  let p = await live(f.owner, { audience: 'students', student_ids: [x.kid] }, true);
  const k1 = KEY(), k2 = KEY(), never = KEY();
  const path = (k: string) => `${x.academy}/${p.id}/${k}.jpg`;
  await f.call('family_post_image_start', f.owner, p.id, p.version, never);
  await f.call('family_post_image_start', f.owner, p.id, p.version, k1);
  assert.deepEqual(await trash(), [], 'not due while it may still be used');
  assert.match(await f.refusal('family_post_image_set', f.owner, p.id, p.version, k2, true), /did not arrive/, 'a file nobody announced');
  p = (await f.call('family_post_image_set', f.owner, p.id, p.version, k1, true)).post;
  const pic = (o: Partial<Record<'session' | 'child' | 'key', string>> = {}) => f.call('family_post_picture', o.session ?? x.session, o.child ?? x.kidLink, p.id, o.key ?? k1);
  assert.equal((await pic()).path, path(k1));
  assert.equal((await pic({ child: x.sisterLink })).error, 'not_found', 'the post is for the other child');
  const g = await f.ready('code-g');
  const theirs = (await f.q(`select s.id, c.id as child from app_private.family_sessions s join app_private.family_children c on c.family_id = s.family_id where c.student_id = $1`, [x.star]))[0];
  assert.ok(g.r.ok && theirs.id);
  assert.equal((await pic({ session: theirs.id })).error, 'not_found', 'another family\'s sign-in');
  assert.equal((await pic({ session: theirs.id, child: theirs.child })).error, 'not_found', 'another family');
  assert.equal((await pic({ key: k2 })).error, 'not_found');
  await f.call('family_post_image_start', f.owner, p.id, p.version, k2);
  p = (await f.call('family_post_image_set', f.owner, p.id, p.version, k2, true)).post;
  assert.equal((await pic()).error, 'not_found', 'the picture before');
  assert.deepEqual(await trash(), [path(k1)], 'replaced: due now');
  p = (await f.call('family_post_status', f.owner, p.id, p.version, false, false)).post;
  assert.equal((await pic({ key: k2 })).error, 'not_found', 'taken down');
  p = (await f.call('family_post_status', f.owner, p.id, p.version, true, false)).post;
  assert.equal((await pic({ key: k2 })).ok, true);
  await f.q(`update app_private.family_sessions set revoked_at = now() where id = $1`, [x.session]);
  assert.equal((await pic({ key: k2 })).error, 'not_found', 'a phone that was signed out');
  await f.q(`update app_private.family_sessions set revoked_at = null where id = $1`, [x.session]);
  await f.call('family_post_delete', f.owner, p.id, p.version);
  assert.deepEqual(await trash(), [path(k1), path(k2)].sort());
  await f.q(`update app_private.family_post_trash set due_at = now() - interval '1 minute' where path = $1`, [path(never)]);
  const due = (await f.call('family_post_trash_due', 100)).paths as string[];
  assert.deepEqual([...due].sort(), [path(k1), path(k2), path(never)].sort());
  assert.equal((await f.call('family_post_trash_done', due)).removed, 3);
});

test('a linked student deleted for good: the post is down, its picture gone, staff see why', async () => {
  const gone = await f.student('Leaver Madeup', 10);
  let p = await live(f.owner, { audience: 'academy', student_ids: [gone, x.star] }, true);
  const key = KEY();
  await f.call('family_post_image_start', f.owner, p.id, p.version, key);
  p = (await f.call('family_post_image_set', f.owner, p.id, p.version, key, true)).post;
  // staff unlink a student: nothing else changes
  const other = await live(f.owner, { audience: 'academy', student_ids: [gone] }, true);
  assert.equal((await f.call('family_post_save', f.owner, other.id, other.version, JSON.stringify({ student_ids: [] }))).post.state, 'live');
  await f.q(`delete from public.students where id = $1`, [gone]);
  const now = (await f.call('family_post_get', f.owner, p.id)).post;
  assert.deepEqual([now.state, now.image_path, now.permission_at], ['unpublished', null, null]);
  assert.match(now.system_note, /student linked to this post was deleted/);
  assert.ok((await trash()).includes(`${x.academy}/${p.id}/${key}.jpg`));
  assert.equal((await f.call('family_post_get', f.owner, other.id)).post.state, 'live', 'not linked any more: untouched');
  await wipe();
});

test('two people at once, a repeated click, the order and the pages', async () => {
  const id = randomUUID();
  const a = await save(f.owner, { audience: 'academy' }, id);
  const b = await save(f.owner, { audience: 'academy' }, id);
  assert.equal(a.post.version, b.post.version);
  assert.equal((await f.q(`select count(*)::int n from app_private.family_posts where id = $1`, [id]))[0].n, 1);
  await f.call('family_post_save', f.owner, id, a.post.version, JSON.stringify({ title: 'First writer' }));
  for (const r of [await f.call('family_post_save', f.owner, id, a.post.version, JSON.stringify({ title: 'Second writer' })),
    await f.call('family_post_status', f.owner, id, a.post.version, true, false), await f.call('family_post_delete', f.owner, id, a.post.version),
    await f.call('family_post_image_start', f.owner, id, a.post.version, KEY())]) {
    assert.deepEqual([r.ok, r.status, r.error], [false, 409, 'changed']);
  }
  assert.equal((await f.call('family_post_get', f.owner, id)).post.title, 'First writer');
  await wipe();
  const ids: string[] = [];
  for (let i = 0; i < 23; i++) ids.unshift((await live(f.owner, { audience: 'academy', title: `Post ${i}` })).id);   // newest first
  const page1 = await listFor('kidLink');
  assert.equal(page1.items.length, 20);
  const page2 = await listFor('kidLink', page1.next_cursor);
  assert.deepEqual([...page1.items, ...page2.items].map((i: any) => i.post_id), ids, 'each once, in order');
  assert.equal(page2.next_cursor, null);
  assert.equal((await listFor('kidLink', "1.1.x' or 1=1")).items.length, 20, 'a made-up cursor is the first page');
  assert.equal((await f.app('family_child_home', x.access, x.kidLink)).academy_achievements.length, 8);
  // move the third to the top of the first three: the others stay where they are
  assert.equal((await f.call('family_posts_order', f.owner, [ids[2], ids[0], ids[1]])).ok, true);
  assert.deepEqual((await listFor('kidLink')).items.slice(0, 4).map((i: any) => i.post_id), [ids[2], ids[0], ids[1], ids[3]]);
  // pinned goes first
  const last = (await f.call('family_post_get', f.owner, ids[22])).post;
  await f.call('family_post_save', f.owner, last.id, last.version, JSON.stringify({ pinned: true }));
  assert.equal((await listFor('kidLink')).items[0].post_id, ids[22]);
  await wipe();
});

test('bad values are refused with words, and each change is audited without the text', async () => {
  const bad: [Record<string, unknown>, RegExp][] = [
    [{ audience: 'academy', title: ' a ' }, /title/], [{ audience: 'academy', category: 'nonsense' }, /category/], [{ audience: 'academy', achieved_on: '2026-02-31' }, /date/],
    [{ audience: 'academy', achieved_on: '2999-01-01' }, /today or earlier/], [{ audience: 'everyone' }, /who sees it/], [{ audience: 'branches' }, /who sees it/],
    [{ audience: 'students', student_ids: [] }, /at least one student/], [{ audience: 'academy', summary: 'x'.repeat(201) }, /200/], [{ audience: 'academy', details: 'x'.repeat(4001) }, /4000/],
    [{ audience: 'academy', publish_at: '2026-02-02T00:00:00Z', expire_at: '2026-02-01T00:00:00Z' }, /end must be after/], [{ audience: 'academy', image_focus: 'left' }, /part of the picture/]];
  for (const [v, re] of bad) assert.match(await f.refusal('family_post_save', f.owner, randomUUID(), null, JSON.stringify({ ...FIELDS, ...v })), re, JSON.stringify(v).slice(0, 80));
  const p = await live(f.admin, { audience: 'students', student_ids: [x.kid], title: 'SecretTitleText' }, true);
  await f.call('family_post_delete', f.admin, p.id, p.version);
  const rows = await f.q(`select action, actor_user_id, metadata::text m from public.audit_logs where target_id = $1`, [p.id]);
  assert.deepEqual(rows.map((r) => r.action).sort(), ['family.post_created', 'family.post_deleted', 'family.post_published']);
  assert.ok(rows.every((r) => r.actor_user_id === f.admin && !r.m.includes('SecretTitleText')));
});

test('Home and Profile use the academy\'s own day', async () => {
  for (const tz of ['Pacific/Kiritimati', 'Pacific/Pago_Pago', 'Asia/Kolkata']) {   // the first two never have the same date
    await f.q(`update public.academy_settings set timezone = $1 where id = 1`, [tz]);
    const today = (await f.q(`select to_char(now() at time zone $1, 'YYYY-MM-DD') d`, [tz]))[0].d;
    assert.equal((await f.app('family_child_profile', x.access, x.kidLink)).profile._today, today, `${tz}: Profile`);
    assert.equal((await f.app('family_child_home', x.access, x.kidLink)).today.date, today, `${tz}: Home`);
  }
});

test('Clear all data: families, sign-ins and posts go; the app\'s settings stay; the pictures stay on the list to remove', async () => {
  await f.q(`update public.app_settings set recovery_owner_id = $1 where id = 1`, [f.owner]);
  assert.equal((await f.call('force_pin_set', f.owner, null, '4826')).ok, true);
  let p = await live(f.owner, { audience: 'academy', student_ids: [x.star] }, true);
  const key = KEY();
  await f.call('family_post_image_start', f.owner, p.id, p.version, key);
  p = (await f.call('family_post_image_set', f.owner, p.id, p.version, key, true)).post;
  const plain = await live(f.owner, { audience: 'academy' });
  const kept = await live(f.owner, { audience: 'academy' });
  assert.ok(plain.id && kept.id);
  await f.call('family_child_notice_create', H(x.access), x.kidLink, 'single_day', await f.day(1), await f.day(1), 'Ill (made up)', 'key-clear-0001');
  await f.call('family_web_deletion_request', 'CLEV', 'Made-up Parent', null, '+91 00000 00007', null, null);
  await f.call('family_message_send', f.owner, 'Before the clear', 'x', randomUUID());
  const r = await f.call('data_clear_all', f.owner, '4826');
  assert.equal(r.ok, true, JSON.stringify(r));
  const tables = (await f.q(`select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'app_private' and c.relkind = 'r' and (c.relname like 'family\\_%' or c.relname = 'families')`)).map((t) => t.relname as string);
  const left: string[] = [];
  // kept on purpose: the settings, the list of files to remove, and the sign-in throttle (no names, one day)
  for (const t of tables.filter((n) => !['family_app_settings', 'family_post_trash', 'family_signin_failures'].includes(n))) {
    if ((await f.q(`select count(*)::int n from app_private.${t}`))[0].n > 0) left.push(t);
  }
  assert.deepEqual(left, []);
  assert.equal((await f.call('family_staff_settings_get', f.owner)).settings.enabled, true);
  assert.ok((await trash()).includes(`${x.academy}/${p.id}/${key}.jpg`));
  const snap = JSON.stringify((await f.q(`select data from app_private.purge_snapshots where kind = 'clear_all'`))[0].data);
  for (const secret of ['access_hash', 'refresh_hash', 'code_hash', 'push_token']) assert.equal(snap.includes(secret), false, `${secret} is not copied`);
});

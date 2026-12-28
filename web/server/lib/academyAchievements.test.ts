/**
 * Academy achievements through the REAL router and handlers, with fakes for the database and the storage
 * (the database side: scripts/db/familyPosts.test.ts). npm run test:unit
 *   • pictures: only a real JPEG of a sensible size passes, and the place, camera and hidden data are cut out;
 *   • upload order: the database allows and notes the file first, then storage, then the post; a failed upload changes
 *     nothing; files nobody uses are removed, and one that cannot be removed stays on the list;
 *   • the family's answers carry a signed address, never the file's key, the storage path or the sign-in's id; a changed,
 *     swapped or old address is 404 before the database is asked;
 *   • the limits: many phones behind one address are fine, one phone alone is not.
 */
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { Router } from '../core/router';
import { HttpError } from '../core/http';
import { familyRoutes, familyDeps } from '../routes/family';
import { academyAchievementRoutes, achievementDeps, removeUnusedPictures } from '../routes/academyAchievements';
import { checkJpeg, pictureUrl, readPictureToken } from '../family/pictures';

const STAFF = { id: '22222222-2222-4222-8222-222222222222', role: 'admin', username: 'admin1', canApprove: false, isCoach: false } as any;
const POST = '44444444-4444-4444-8444-444444444444', CHILD = '55555555-5555-4555-8555-555555555555', SESSION = '66666666-6666-4666-8666-666666666666';
const KEY = 'abcdefghijklmnopqrstuv';
const PATH = `aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/${POST}/${KEY}.jpg`;
const saved = { a: { ...achievementDeps }, f: { ...familyDeps }, env: { ...process.env } };
let log: string[], answers: Record<string, any>, files: Map<string, Buffer>;

const router = new Router({ resolveActor: async () => STAFF, requirePageAccess: async () => undefined });
router.add(...familyRoutes, ...academyAchievementRoutes);
const access = `fa_${'A'.repeat(43)}`;
const send = (method: string, path: string, body: any = {}, extra: Record<string, unknown> = {}) => {
  const [p, query = ''] = path.split('?');
  return router.handle({ method, path: p, query, body, authorization: 'Bearer staff', appVersion: '1.0.0', platform: 'android', ...extra } as any) as Promise<any>;
};
const family = (path: string) => send('GET', path, {}, { authorization: `Bearer ${access}` });

const seg = (marker: number, data: Buffer) => { const h = Buffer.from([0xff, marker, 0, 0]); h.writeUInt16BE(data.length + 2, 2); return Buffer.concat([h, data]); };
const sof = (w: number, h: number) => { const d = Buffer.alloc(9); d[0] = 8; d.writeUInt16BE(h, 1); d.writeUInt16BE(w, 3); d[5] = 1; return seg(0xc0, d); };
const jpeg = (w = 1200, h = 675, extra: Buffer[] = []) => Buffer.concat([Buffer.from([0xff, 0xd8]), seg(0xe0, Buffer.from('JFIF\0')), ...extra, sof(w, h),
  seg(0xda, Buffer.from([1, 1, 0, 0, 63, 0])), Buffer.from([1, 2, 3, 0xff, 0, 4]), Buffer.from([0xff, 0xd9])]);
const b64 = (b: Buffer) => b.toString('base64');

beforeEach(() => {
  log = []; files = new Map();
  answers = {
    family_post_image_start: { ok: true, path: PATH }, family_post_image_set: { ok: true, post: { id: POST, version: 3, image_path: PATH } },
    family_post_trash_due: { ok: true, paths: [] }, family_post_picture: { ok: true, path: PATH },
    family_child_post: { ok: true, child_id: CHILD, session: SESSION, post: { post_id: POST, title: 'T', image_key: KEY } },
    family_child_posts: { ok: true, child_id: CHILD, session: SESSION, items: [{ post_id: POST, title: 'T', image_key: KEY }, { post_id: POST, title: 'No picture', image_key: null }], next_cursor: null },
    family_child_home: { ok: true, child_id: CHILD, session: SESSION, highlights: [], highlight_colors: null, academy_achievements: [{ post_id: POST, title: 'T', image_key: KEY }] },
  };
  const rpc = async (fn: string) => {
    log.push(fn);
    const a = answers[fn];
    if (a instanceof Error) throw a;
    return a ?? { ok: true };
  };
  Object.assign(achievementDeps, { rpc, store: {
    put: async (p: string, d: Buffer) => { log.push('put'); files.set(p, d); },
    get: async (p: string) => files.get(p) ?? null,
    remove: async (p: string[]) => { log.push('remove'); for (const x of p) files.delete(x); },
    sign: async (p: string[]) => new Map(p.map((x) => [x, 'https://storage.example.invalid/signed'])),
  } });
  Object.assign(familyDeps, { rpc, picture: async (p: string) => files.get(p) ?? null });
  process.env.FAMILY_TOKEN_PEPPER = 'test-pepper-only-for-these-tests-0123456789';
  process.env.FAMILY_PUBLIC_URL = 'https://portal.example.invalid';
  for (const k of ['FAMILY_MAINTENANCE', 'FAMILY_MIN_APP_VERSION', 'ACHIEVEMENT_IMAGE_MAX_KB']) delete process.env[k];
});
afterEach(() => { Object.assign(achievementDeps, saved.a); Object.assign(familyDeps, saved.f); });
process.on('exit', () => { process.env = saved.env; });

test('only a real JPEG passes, and what is not the picture is cut out', () => {
  const place = seg(0xe1, Buffer.from('Exif\0\0GPS-12.9716N-77.5946E')), note = seg(0xfe, Buffer.from('taken by a parent'));
  const dirty = Buffer.concat([jpeg(1200, 675, [place, note]), Buffer.from('<script>hidden after the end</script>')]);
  const r = checkJpeg(`data:image/jpeg;base64,${b64(dirty)}`);
  assert.deepEqual([r.width, r.height], [1200, 675]);
  assert.deepEqual(r.data, jpeg(), 'exactly the clean picture');
  const refused: [unknown, RegExp][] = [[undefined, /Choose a picture/], ['', /Choose a picture/], ['not base64 !', /could not be read/],
    [b64(Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4])), /JPEG/], [b64(Buffer.from('<svg onload=alert(1)>')), /JPEG/], [b64(Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.from('<html>')])), /damaged/],
    [b64(jpeg().subarray(0, 40)), /damaged/], [b64(jpeg(9000, 600)), /2400 pixels/], [b64(jpeg(50, 50)), /too small/], [b64(Buffer.concat([jpeg(), Buffer.alloc(700 * 1024)])), /larger than 600 KB/]];
  for (const [v, re] of refused) assert.throws(() => checkJpeg(v), (e: any) => e instanceof HttpError && e.status === 400 && re.test(e.message), String(re));
  // any cut-off file is refused with words, never a crash or an endless loop
  const whole = jpeg(1200, 675, [place]);
  for (let n = 0; n < whole.length; n++) assert.throws(() => checkJpeg(b64(whole.subarray(0, n)) || ''), HttpError);
});

test('upload: allowed and noted first, then stored, then used; a refusal or a failure changes nothing', async () => {
  const put = () => send('PUT', `/api/academy-achievements/${POST}/image`, { version: 2, image: b64(jpeg()), permission: true });
  const r = await put();
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual(log.slice(0, 3), ['family_post_image_start', 'put', 'family_post_image_set']);
  assert.equal(r.body.post.image_url, 'https://storage.example.invalid/signed');
  assert.ok(!JSON.stringify(r.body).includes(KEY), 'no storage path in the answer');
  log = []; answers.family_post_image_start = new HttpError(403, 'Only a Super Admin can change this achievement.', 'forbidden');
  assert.equal((await put()).status, 403);
  assert.deepEqual(log, ['family_post_image_start'], 'nothing uploaded');
  log = []; answers.family_post_image_start = { ok: true, path: PATH };
  achievementDeps.store = { ...achievementDeps.store, put: async () => { throw new HttpError(503, 'The picture could not be saved just now.', 'storage'); } };
  assert.equal((await put()).status, 503);
  assert.ok(!log.includes('family_post_image_set'), 'the post keeps its picture');
  for (const body of [{ version: 2 }, { version: 'x', image: b64(jpeg()) }, { image: b64(jpeg()) }]) assert.equal((await send('PUT', `/api/academy-achievements/${POST}/image`, body)).status, 400);
});

test('files nobody uses go; one that cannot be removed stays on the list', async () => {
  files.set(PATH, jpeg());
  answers.family_post_trash_due = { ok: true, paths: [PATH] };
  assert.equal(await removeUnusedPictures(), 1);
  assert.equal(files.size, 0);
  assert.deepEqual(log, ['family_post_trash_due', 'remove', 'family_post_trash_done']);
  log = [];
  achievementDeps.store = { ...achievementDeps.store, remove: async () => { throw new Error('storage down'); } };
  const err = console.error; console.error = () => undefined;
  try { assert.equal(await removeUnusedPictures(), 0); } finally { console.error = err; }
  assert.ok(!log.includes('family_post_trash_done'));
});

test('a family gets signed addresses only; a changed, swapped or old one is 404 without asking the database', async () => {
  files.set(PATH, jpeg());
  for (const path of [`children/${CHILD}/academy-achievements`, `children/${CHILD}/academy-achievements/${POST}`, `children/${CHILD}/home`]) {
    const r = await family(`/api/family/v1/${path}`);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const text = JSON.stringify(r.body);
    assert.ok(!/"image_key"|"session"/.test(text) && !text.includes(PATH), path);
    const p = r.body.post ?? (r.body.items ?? r.body.academy_achievements)[0];
    const pic = await send('GET', new URL(p.image_url).pathname, {}, { authorization: undefined });
    assert.equal(pic.status, 200);
    assert.equal(pic.raw.contentType, 'image/jpeg');
    assert.match(pic.headers['Cache-Control'], /^private, max-age=/);
    assert.equal(pic.headers['Cross-Origin-Resource-Policy'], 'cross-origin');
  }
  assert.equal((await family(`/api/family/v1/children/${CHILD}/academy-achievements`)).body.items[1].image_url, null);
  const url = pictureUrl({ session: SESSION, child: CHILD, post: POST, key: KEY });
  const token = url.split('/').pop()!;
  assert.deepEqual(readPictureToken(token), { session: SESSION, child: CHILD, post: POST, key: KEY });
  assert.equal(pictureUrl({ session: SESSION, child: CHILD, post: POST, key: KEY }, 1000), pictureUrl({ session: SESSION, child: CHILD, post: POST, key: KEY }, 2000), 'the same address within half a day');
  assert.equal(readPictureToken(token, Date.now() + 25 * 3600_000), null, 'too old');
  assert.ok(readPictureToken(token, Date.now() + 11 * 3600_000), 'still good after 11 hours');
  log = [];
  const parts = token.split('.');
  const swapped = [...parts]; swapped[2] = SESSION;
  const longer = [...parts]; longer[0] = 'zzzzzzz';
  for (const bad of [swapped.join('.'), longer.join('.'), `${token.slice(0, -1)}${token.endsWith('0') ? '1' : '0'}`, 'x', token.toUpperCase(), `${token}.jpg`]) {
    assert.equal((await send('GET', `/api/family/v1/pictures/${bad}`, {}, { authorization: undefined })).status, 404, bad.slice(0, 20));
  }
  assert.deepEqual(log, [], 'the database was never asked');
  answers.family_post_picture = new HttpError(404, 'Not found.', 'not_found');   // taken down meanwhile
  assert.equal((await send('GET', `/api/family/v1/pictures/${token}`, {}, { authorization: undefined })).status, 404);
  answers.family_post_picture = { ok: true, path: 'gone' };
  assert.equal((await send('GET', `/api/family/v1/pictures/${token}`, {}, { authorization: undefined })).status, 404);
  assert.equal((await send('GET', `/api/family/v1/children/${CHILD}/academy-achievements`)).status, 401, 'a staff sign-in opens no family route');
});

test('fields: unknown ones are dropped, wrong kinds refused', async () => {
  const seen: any[] = [];
  const old = achievementDeps.rpc;
  achievementDeps.rpc = (async (fn: string, args: any) => { seen.push(args); return old(fn, args); }) as any;
  answers.family_post_save = { ok: true, post: { id: POST, version: 1 } };
  assert.equal((await send('POST', '/api/academy-achievements', { id: POST, title: 'A title', status: 'published', academy_id: 'x', permission_by: 'y' })).status, 201);
  assert.deepEqual(seen[0], { p_actor: STAFF.id, p_id: POST, p_version: null, p_fields: { title: 'A title' } });
  for (const bad of [{ title: 5 }, { pinned: 'yes' }, { publish_at: 'tomorrow' }, { student_ids: 'x' }, { student_ids: ['1 or 1=1'] }, { details: 'x\u0000' }]) {
    assert.equal((await send('PATCH', `/api/academy-achievements/${POST}`, { version: 1, ...bad })).status, 400, JSON.stringify(bad));
  }
  assert.equal((await send('PATCH', `/api/academy-achievements/${POST}`, { version: 1 })).status, 400, 'nothing to save');
  answers.family_post_save = new HttpError(409, 'Somebody else changed this achievement meanwhile.', 'changed');
  const r = await send('PATCH', `/api/academy-achievements/${POST}`, { version: 1, title: 'B title' });
  assert.deepEqual([r.status, r.body.code], [409, 'changed']);
});

test('many phones behind one address are served; one phone that floods is stopped', async () => {
  const ask = (n: number, ip = '203.0.113.7') => send('GET', `/api/family/v1/children/${CHILD}/academy-achievements`, {}, { clientIp: ip, authorization: `Bearer fa_${String(n).padStart(43, '0')}` });
  for (let phone = 1; phone <= 40; phone++) for (let i = 0; i < 10; i++) assert.equal((await ask(phone)).status, 200, `phone ${phone}`);
  let last: any;
  for (let i = 0; i < 125; i++) last = await ask(99, '203.0.113.8');
  assert.equal(last.status, 429);
  assert.equal((await ask(98, '203.0.113.8')).status, 200, 'the next phone is still served');
});

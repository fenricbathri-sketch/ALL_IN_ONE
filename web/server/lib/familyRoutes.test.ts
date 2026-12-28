/**
 * The family app's API through the REAL router and handlers, with fakes for the database and the mailer
 * (the database side: scripts/db/familyApp.test.ts). npm run test:unit
 *   • the database gets only hashes: never a family code, an OTP or a token as typed or as given to the app
 *   • a staff sign-in opens no family route; the portal's error words become the app's (forbidden → not found)
 *   • maintenance and the oldest app version; a server without its pepper answers "maintenance", not a crash
 *   • the answers drop the date of birth and the database's helper fields; the age category comes from the portal's rule
 *   • Home's highlights carry their picture in the answer: a drawing in the academy's colours, nothing else let through
 */
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { Router } from '../core/router';
import { HttpError } from '../core/http';
import { familyRoutes, familyDeps } from '../routes/family';
import { ACCESS_TOKEN, REFRESH_TOKEN, WEB_COOKIE, familyCors, familyHash } from '../family/core';
import { highlightPicture } from '../family/highlights';

const original = { ...familyDeps };
const ENV = ['FAMILY_TOKEN_PEPPER', 'FAMILY_MAINTENANCE', 'FAMILY_MIN_APP_VERSION', 'FAMILY_TEST_MODE', 'FAMILY_TEST_OTP', 'FAMILY_PUBLIC_URL', 'FAMILY_APP_ORIGINS'];
const savedEnv = Object.fromEntries(ENV.map((k) => [k, process.env[k]]));
const STAFF = { id: '22222222-2222-4222-8222-222222222222', role: 'admin', username: 'admin1', canApprove: false, isCoach: false } as any;
const FAMILY = '33333333-3333-4333-8333-333333333333';
let calls: [string, any][], answers: Record<string, any>, mails: { to: string; otp: string }[], mailFails: boolean;

const router = new Router({ resolveActor: async () => STAFF, requirePageAccess: async () => undefined });
router.add(...familyRoutes);
const access = `fa_${'A'.repeat(43)}`;
const refresh = `fr_${'B'.repeat(43)}`;
const send = (method: string, path: string, body: any = {}, extra: Record<string, unknown> = {}) => {
  const [p, query = ''] = path.split('?');
  return router.handle({ method, path: p, query, body, authorization: `Bearer ${access}`, appVersion: '1.0.0', platform: 'android', ...extra } as any) as Promise<any>;
};

beforeEach(() => {
  calls = []; mails = []; mailFails = false;
  answers = {
    family_sign_in_start: { ok: true, next: 'done' },
    family_me: { ok: true, today: '2026-12-24', family: { family_id: FAMILY }, consent: { required: false },
      children: [{ child_id: 'c1', name: 'Child One (made up)', dob: '2017-06-01' }, { child_id: 'c2', name: 'Child Two (made up)', dob: null }] },
    family_child_profile: { ok: true, child_id: 'c1', profile: { name: 'Child One (made up)', date_of_birth: '1990-01-01', _today: '2026-12-24' } },
    family_academy: { ok: true, academy: { name: 'Made-up Academy' }, logo_version: '0123456789abcdef' },
  };
  Object.assign(familyDeps, {
    rpc: async (fn: string, args: any) => {
      calls.push([fn, args]);
      const a = answers[fn];
      if (a instanceof Error) throw a;
      return a ?? { ok: true };
    },
    sendOtpMail: async (to: string, otp: string) => {
      if (mailFails) throw new Error('smtp down');
      mails.push({ to, otp });
    },
    academyName: async () => 'Made-up Academy',
    codePrefix: async () => 'GLXY',
  });
  process.env.FAMILY_TOKEN_PEPPER = 'test-pepper-only-for-these-tests-0123456789';
  for (const k of ENV.slice(1)) delete process.env[k];
  process.env.FAMILY_PUBLIC_URL = 'https://portal.example.invalid';
});
afterEach(() => {
  Object.assign(familyDeps, original);
  for (const k of ENV) {
    if (savedEnv[k] === undefined) delete process.env[k];
    else process.env[k] = savedEnv[k];
  }
});

test('sign-in: the database gets hashes only, never the code, the OTP or the tokens', async () => {
  const res = await send('POST', '/api/family/v1/auth/start', { family_code: ' glxy abcd efgh ' }, { authorization: null, clientIp: '10.0.0.1' });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const s = res.body.session;
  assert.match(s.access_token, ACCESS_TOKEN);
  assert.match(s.refresh_token, REFRESH_TOKEN);
  const [fn, args] = calls[0];
  assert.equal(fn, 'family_sign_in_start');
  assert.equal(args.p_prefix, 'GLXY');
  assert.equal(args.p_code_hash, familyHash('code', 'GLXY-ABCD-EFGH'), 'the typed code is made canonical first');
  assert.equal(args.p_access, familyHash('access', s.access_token));
  assert.equal(args.p_refresh, familyHash('refresh', s.refresh_token));
  const sent = JSON.stringify(args);
  for (const secret of ['ABCD', 'EFGH', s.access_token, s.refresh_token, '10.0.0.1']) assert.ok(!sent.includes(secret), `${secret} reached the database`);
});

test('sign-in by e-mail: the OTP goes to the mailer only; a failed e-mail is "try again", not a crash', async () => {
  answers.family_sign_in_start = { ok: true, next: 'otp', challenge_id: '44444444-4444-4444-8444-444444444444', send_to: 'parent@example.invalid', resend_after_seconds: 30 };
  const res = await send('POST', '/api/family/v1/auth/start', { family_code: 'GLXY-ABCD-EFGH' }, { authorization: null });
  assert.equal(res.status, 200);
  assert.deepEqual([res.body.next, res.body.otp_destination_masked], ['otp', 'p••••t@example.invalid']);
  assert.equal(res.body.session, undefined, 'no tokens before the OTP');
  assert.equal(mails.length, 1);
  assert.match(mails[0].otp, /^\d{6}$/);
  const args = calls[0][1];
  assert.ok(!JSON.stringify(args).includes(mails[0].otp), 'the OTP itself never reaches the database');
  assert.equal(args.p_otp_hash, familyHash('otp', `${args.p_challenge}:${mails[0].otp}`));
  assert.ok(!JSON.stringify(res.body).includes('parent@example.invalid'), 'the address is shown masked only');

  mailFails = true;
  const failed = await send('POST', '/api/family/v1/auth/start', { family_code: 'GLXY-ABCD-EFGH' }, { authorization: null });
  assert.deepEqual([failed.status, failed.body.code], [503, 'maintenance']);
});

test('nonsense never reaches the database: a bad code, OTP or refresh token', async () => {
  const bad = await send('POST', '/api/family/v1/auth/start', { family_code: 'not a code' }, { authorization: null });
  assert.deepEqual([bad.status, bad.body.code], [400, 'validation']);
  assert.ok(bad.body.details.fields.family_code);
  const otp = await send('POST', '/api/family/v1/auth/verify', { challenge_id: '44444444-4444-4444-8444-444444444444', otp: '12ab56' }, { authorization: null });
  assert.deepEqual([otp.status, otp.body.code], [400, 'validation']);
  const r = await send('POST', '/api/family/v1/auth/refresh', { refresh_token: 'fr_short' }, { authorization: null });
  assert.deepEqual([r.status, r.body.code], [401, 'session_expired']);
  const out = await send('POST', '/api/family/v1/auth/logout', { refresh_token: 'nonsense' }, { authorization: null });
  assert.equal(out.status, 200, 'signing out never fails');
  assert.deepEqual(calls, []);
  const real = await send('POST', '/api/family/v1/auth/logout', { refresh_token: refresh }, { authorization: null });
  assert.equal(real.status, 200);
  assert.deepEqual(calls, [['family_sign_out', { p_refresh: familyHash('refresh', refresh) }]]);
});

test('a staff sign-in opens no family route; the portal\'s refusals are "not found" to the app', async () => {
  const staff = await send('GET', '/api/family/v1/me', {}, { authorization: 'Bearer eyJhbGciOiJIUzI1NiJ9.e30.x' });
  assert.deepEqual([staff.status, staff.body.code], [401, 'session_expired']);
  const none = await send('GET', '/api/family/v1/me', {}, { authorization: null });
  assert.deepEqual([none.status, none.body.code], [401, 'session_expired']);
  assert.deepEqual(calls, []);

  for (const code of ['forbidden']) {
    answers.family_child_home = new HttpError(403, 'Made-up refusal.', code);
    const res = await send('GET', '/api/family/v1/children/c9/home');
    assert.deepEqual([res.status, res.body.code, res.body.error], [404, 'not_found', 'Not found.'], code);
  }
  const month = await send('GET', '/api/family/v1/children/c1/attendance?month=2026-13');
  assert.deepEqual([month.status, month.body.code], [400, 'validation']);
});

test('Home: each highlight carries its own drawing in the academy\'s colours; the helper fields are gone', async () => {
  const row = (id: string, picture: string, subtitle: string | null = 'Made-up Open, 20 Dec 2026') => ({ highlight_id: id, title: '1st place', subtitle, date: '2026-12-20', picture });
  answers.family_child_home = { ok: true, child_id: 'c1', unread_alerts: 2, highlight_colors: { primary: '#0F766E', accent: '#F59E0B' },
    highlights: [row('res_1', 'trophy'), row('res_2', 'medal'), row('res_3', 'certificate', null), row('lvl_4', 'level')] };
  const res = await send('GET', '/api/family/v1/children/c1/home');
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.deepEqual([res.body.child_id, res.body.unread_alerts, 'highlight_colors' in res.body], ['c1', 2, false]);
  // exactly the fields of the app's HighlightSchema (CLEAVERMATE_APP/src/api/contract.ts)
  for (const h of res.body.highlights) assert.deepEqual(Object.keys(h).sort(), ['date', 'highlight_id', 'image_url', 'subtitle', 'title']);
  assert.equal(res.body.highlights[2].subtitle, null);
  const svgs = res.body.highlights.map((h: any) => {
    assert.match(h.image_url, /^data:image\/svg\+xml;base64,[A-Za-z0-9+/]+=*$/);
    return Buffer.from(h.image_url.split(',')[1], 'base64').toString('utf8');
  });
  assert.equal(new Set(svgs).size, 4, 'four different drawings');
  for (const svg of svgs) {
    assert.ok(svg.includes('#0F766E') && svg.includes('#F59E0B') && svg.length < 1_500, svg);
    assert.doesNotMatch(svg, /<script|<image|href|style=|url\(/i, 'a drawing only: it loads nothing');
  }

  delete answers.family_child_home.highlights;
  const none = await send('GET', '/api/family/v1/children/c1/home');
  assert.deepEqual(none.body.highlights, [], 'no good news: an empty list, as the app expects');
});

test('the drawings: a colour that is not a colour and a name nobody drew never reach the picture', () => {
  const svg = (...a: Parameters<typeof highlightPicture>) => Buffer.from(highlightPicture(...a).split(',')[1], 'base64').toString('utf8');
  assert.equal(highlightPicture('trophy', '"/><script>', 'red'), highlightPicture('trophy'));
  assert.equal(highlightPicture('trophy', null, undefined), highlightPicture('trophy'));
  assert.ok(svg('trophy').includes('#1E1B4B') && svg('trophy').includes('#D97706'), 'the app\'s own colours');
  for (const unknown of ['', 'cup', 'toString', '__proto__']) assert.equal(highlightPicture(unknown), highlightPicture('certificate'), unknown);
});

test('maintenance and the oldest app version: /meta always answers, everything else waits', async () => {
  process.env.FAMILY_MAINTENANCE = '1';
  const meta = await send('GET', '/api/family/v1/meta', {}, { authorization: null });
  assert.deepEqual([meta.status, meta.body.maintenance], [200, true]);
  const me = await send('GET', '/api/family/v1/me');
  assert.deepEqual([me.status, me.body.code], [503, 'maintenance']);
  delete process.env.FAMILY_MAINTENANCE;

  process.env.FAMILY_MIN_APP_VERSION = '1.10.0';
  const old = await send('GET', '/api/family/v1/me', {}, { appVersion: '1.9.9' });
  assert.deepEqual([old.status, old.body.code, old.body.details.min_app_version], [426, 'upgrade_required', '1.10.0']);
  assert.equal((await send('GET', '/api/family/v1/me', {}, { appVersion: '1.10.0' })).status, 200);
  assert.equal(calls.length, 1, 'only the current app reached the database');
  delete process.env.FAMILY_MIN_APP_VERSION;

  delete process.env.FAMILY_TOKEN_PEPPER;
  const unset = await send('GET', '/api/family/v1/me');
  assert.deepEqual([unset.status, unset.body.code], [503, 'maintenance'], 'a server without its pepper is "not set up yet"');
});

test('the answers: no date of birth, no helper fields; the age category by the portal\'s rule', async () => {
  const me = await send('GET', '/api/family/v1/me');
  assert.equal(me.status, 200);
  assert.equal(me.body.today, undefined);
  assert.deepEqual(me.body.children.map((c: any) => [c.dob, c.age_category]), [[undefined, 'U-10'], [undefined, '—']]);
  const profile = await send('GET', '/api/family/v1/children/c1/profile');
  assert.equal(profile.body.profile._today, undefined);
  assert.equal(profile.body.profile.age_category, 'Open');
  const academy = await send('GET', '/api/family/v1/academy');
  assert.equal(academy.body.academy.logo_url, 'https://portal.example.invalid/api/branding/logo?v=0123456789abcdef');
  answers.family_academy = { ok: true, academy: { name: 'Made-up Academy' }, logo_version: '../../etc' };
  assert.equal((await send('GET', '/api/family/v1/academy')).body.academy.logo_url, null);
});

test('a new family code: shown to the staff once, the database keeps its hash and the last four characters', async () => {
  answers.family_staff_code_replace = { ok: true, expires_at: '2027-01-07T00:00:00Z', max_uses: 10 };
  const res = await send('POST', `/api/family-app/families/${FAMILY}/code`, {}, { authorization: 'Bearer staff-jwt' });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.match(res.body.code, /^GLXY-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
  const args = calls.find(([fn]) => fn === 'family_staff_code_replace')![1];
  assert.equal(args.p_code_hash, familyHash('code', res.body.code));
  assert.equal(args.p_hint, res.body.code.slice(-4));
  assert.ok(!JSON.stringify(args).includes(res.body.code));
  const notId = await send('POST', '/api/family-app/families/abc/code', {}, { authorization: 'Bearer staff-jwt' });
  assert.equal(notId.status, 400);
});

test('the staff screen: every change answers with that family\'s card (null when the caller no longer sees it); the settings read', async () => {
  const card = { id: FAMILY, display_name: 'Made-up Family', status: 'active', children: [], guardians: [], code: null, devices: 0 };
  for (const fn of ['family_staff_create', 'family_staff_update', 'family_staff_status', 'family_staff_code_replace', 'family_staff_login']) answers[fn] = { ok: true, id: FAMILY, family: card };
  answers.family_staff_link = { ok: true, family: null };
  const staffJwt = { authorization: 'Bearer staff-jwt' };
  const made = await send('POST', '/api/family-app/families', { student_ids: [FAMILY], display_name: 'Made-up Family' }, staffJwt);
  assert.deepEqual([made.status, made.body.id, made.body.family.id], [201, FAMILY, FAMILY]);
  assert.deepEqual((await send('PATCH', `/api/family-app/families/${FAMILY}`, { display_name: 'Made-up Family' }, staffJwt)).body.family, card);
  assert.deepEqual((await send('POST', `/api/family-app/families/${FAMILY}/status`, { active: false, reason: 'made up' }, staffJwt)).body.family, card);
  assert.equal((await send('POST', `/api/family-app/families/${FAMILY}/code`, {}, staffJwt)).body.family.id, FAMILY);
  await send('POST', `/api/family-app/families/${FAMILY}/code`, { seen_hint: 'AB12' }, staffJwt);
  assert.equal(calls.filter(([fn]) => fn === 'family_staff_code_replace').at(-1)![1].p_seen, 'AB12', 'the code on the screen goes along');
  const login = await send('POST', '/api/family-app/logins', { student_id: FAMILY, display_name: 'Made-up Child' }, staffJwt);
  assert.deepEqual([login.status, login.body.id, login.body.family.id], [201, FAMILY, FAMILY]);
  const sent = calls.find(([fn]) => fn === 'family_staff_login')![1];
  assert.deepEqual([sent.p_student, sent.p_code_hash, sent.p_hint], [FAMILY, familyHash('code', login.body.code), login.body.code.slice(-4)]);
  assert.ok(!JSON.stringify(sent).includes(login.body.code), 'the database never gets the code');
  assert.equal((await send('POST', '/api/family-app/logins', { student_id: 'abc' }, staffJwt)).status, 400);
  const unlinked = await send('POST', `/api/family-app/families/${FAMILY}/children`, { student_id: FAMILY, link: false }, staffJwt);
  assert.deepEqual([unlinked.status, unlinked.body.family], [200, null]);

  answers.family_staff_settings_get = { ok: true, settings: { enabled: true, city: 'Made-up City', links: {}, theme: {} } };
  assert.equal((await send('GET', '/api/family-app/settings', {}, staffJwt)).status, 403, 'an Admin: the settings are the Super Admin\'s');
  assert.ok(!calls.some(([fn]) => fn === 'family_staff_settings_get'), '…refused before the database');
  STAFF.role = 'super_admin';
  try {
    const s = await send('GET', '/api/family-app/settings', {}, staffJwt);
    assert.deepEqual([s.status, s.body.settings?.city, 'ok' in s.body], [200, 'Made-up City', false], JSON.stringify(s.body));
    assert.deepEqual(calls.find(([fn]) => fn === 'family_staff_settings_get')![1], { p_actor: STAFF.id }, 'the actor only, never a body or a query');
  } finally {
    STAFF.role = 'admin';
  }
});

// ── part 2 (2026-12-24): the web app's cookie, alerts, leave notices, deletion, staff notices ──
test('the web app: the refresh token only in an HttpOnly cookie, taken from its own origin and site only', async () => {
  process.env.FAMILY_APP_ORIGINS = 'https://family.example.invalid';
  const web = { authorization: null, platform: 'web', origin: 'https://family.example.invalid', fetchSite: 'same-site' };
  const cookieOf = (r: any): string[] => [r.headers?.['Set-Cookie'] ?? []].flat();
  const start = await send('POST', '/api/family/v1/auth/start', { family_code: 'GLXY-ABCD-EFGH' }, web);
  assert.equal(start.body.session.refresh_token, null, 'no script ever sees it');
  const [set] = cookieOf(start);
  assert.match(set, /^__Host-family_rt=fr_[A-Za-z0-9_-]{43}; Path=\/; Max-Age=5184000; Secure; HttpOnly; SameSite=Strict$/);
  const cookie = `other=1; ${set.split(';')[0]}`;
  const token = set.split(';')[0].slice(WEB_COOKIE.length + 1);

  const again = await send('POST', '/api/family/v1/auth/refresh', {}, { ...web, cookie });
  assert.deepEqual([again.status, again.body.session.refresh_token], [200, null], JSON.stringify(again.body));
  assert.notEqual(cookieOf(again)[0].split(';')[0], set.split(';')[0], 'replaced at every use');
  assert.equal(calls.at(-1)![1].p_refresh, familyHash('refresh', token));

  // another site, another origin, no browser marks, a phone's origin: the cookie counts for nothing
  const before = calls.length;
  for (const bad of [{ fetchSite: 'cross-site' }, { fetchSite: null }, { origin: 'https://evil.example.invalid' }, { origin: null }, { platform: 'android' },
    { origin: 'https://localhost' }]) {
    const r = await send('POST', '/api/family/v1/auth/refresh', {}, { ...web, cookie, ...bad });
    assert.deepEqual([r.status, cookieOf(r).length], [401, 0], JSON.stringify(bad));
  }
  assert.equal(calls.length, before, 'refused before the database');

  const out = await send('POST', '/api/family/v1/auth/logout', {}, { ...web, cookie });
  assert.match(cookieOf(out)[0], /^__Host-family_rt=; Path=\/; Max-Age=0; /);
  assert.deepEqual(calls.at(-1), ['family_sign_out', { p_refresh: familyHash('refresh', token) }]);
  // a phone, and a web app on another site: the token in the answer, no cookie
  for (const other of [{ authorization: null }, { ...web, fetchSite: 'cross-site' }]) {
    const r = await send('POST', '/api/family/v1/auth/start', { family_code: 'GLXY-ABCD-EFGH' }, other);
    assert.match(r.body.session.refresh_token, REFRESH_TOKEN);
    assert.equal(cookieOf(r).length, 0);
  }
  // cookies cross origins for the listed web app only
  assert.equal(familyCors('/api/family/v1/me', 'GET', 'https://family.example.invalid')!.headers['Access-Control-Allow-Credentials'], 'true');
  for (const o of ['https://localhost', 'capacitor://localhost', 'https://evil.example.invalid']) {
    assert.equal(familyCors('/api/family/v1/me', 'GET', o)!.headers['Access-Control-Allow-Credentials'], undefined, o);
  }
});

test('alerts read, a leave notice (with its key), the two public deletion helpers', async () => {
  answers.family_alerts_read = { ok: true, unread: 2 };
  assert.equal((await send('POST', '/api/family/v1/alerts/read', { alert_ids: ['a1'] })).body.unread, 2);
  assert.deepEqual([calls[0][0], calls[0][1].p_ids, calls[0][1].p_all], ['family_alerts_read', ['a1'], false]);
  await send('POST', '/api/family/v1/alerts/read', { alert_ids: 'all' });
  assert.deepEqual([calls[1][1].p_ids, calls[1][1].p_all], [null, true]);
  assert.equal((await send('POST', '/api/family/v1/alerts/read', { alert_ids: 5 })).status, 400);

  answers.family_child_notice_create = { ok: true, created: true, notice: { notice_id: 'n1' } };
  const n = { kind: 'single_day', from_date: '2026-12-25', to_date: '2026-12-25', note: 'Made up' };
  const noKey = await send('POST', '/api/family/v1/children/c1/notices', n);
  assert.deepEqual([noKey.status, noKey.body.code], [400, 'validation']);
  const good = await send('POST', '/api/family/v1/children/c1/notices', n, { idempotencyKey: 'key-made-up-1' });
  assert.deepEqual([good.status, good.body], [201, { success: true, notice: { notice_id: 'n1' } }]);
  assert.equal(calls.at(-1)![1].p_key, 'key-made-up-1');

  const anon = { authorization: null, clientIp: '10.0.0.9' };
  answers.family_public_academies = { ok: true, academies: [{ code: 'GLXY', name: 'Made-up Academy' }] };
  assert.deepEqual((await send('GET', '/api/family/v1/public-academies', {}, anon)).body.academies.length, 1);
  answers.family_web_deletion_request = { ok: true, anything: 'extra' };
  const web = await send('POST', '/api/family/v1/account/web-deletion-request', { academy: 'GLXY', name: 'Made-up Parent', contact: '+91 00000 00001' }, anon);
  assert.deepEqual([web.status, web.body], [200, { success: true }], 'always the same answer');
  assert.ok(!JSON.stringify(calls.at(-1)).includes('10.0.0.9'), 'the address only as a hash');
});

test('staff: deletion, web requests (Super Admin), leave notices and messages; a Coach is refused before the database', async () => {
  const jwt = { authorization: 'Bearer staff-jwt' };
  answers.family_staff_deletion = { ok: true, deleted: true, family: null };
  assert.equal((await send('POST', `/api/family-app/families/${FAMILY}/deletion`, { complete: false }, jwt)).status, 400, 'keeping it needs a reason');
  assert.deepEqual((await send('POST', `/api/family-app/families/${FAMILY}/deletion`, { complete: true }, jwt)).body, { success: true, deleted: true, family: null });
  assert.equal((await send('GET', '/api/family-app/web-deletions', {}, jwt)).status, 403);
  assert.equal((await send('POST', `/api/family-app/web-deletions/${FAMILY}`, { status: 'done' }, jwt)).status, 403);

  answers.family_notice_answer = { ok: true, notice_id: FAMILY, status: 'accepted', staff_reply: null };
  assert.equal((await send('POST', `/api/family-notices/${FAMILY}`, { action: 'nonsense' }, jwt)).status, 400);
  assert.equal((await send('POST', `/api/family-notices/${FAMILY}`, { action: 'accept' }, jwt)).body.status, 'accepted');
  answers.family_message_send = { ok: true, families: 4 };
  assert.equal((await send('POST', '/api/family-messages', { title: 'x', body: '' }, jwt)).status, 400);
  assert.equal((await send('POST', '/api/family-messages', { title: 'Made up', body: 'Hello' }, jwt)).status, 400, 'no key');
  assert.equal((await send('POST', '/api/family-messages', { key: FAMILY, title: 'Made up', body: 'Hello' }, jwt)).body.families, 4);

  const n = calls.length;
  STAFF.role = 'coach';
  try {
    for (const [m, p] of [['GET', '/api/family-notices'], ['POST', `/api/family-notices/${FAMILY}`], ['POST', '/api/family-messages'],
      ['POST', `/api/family-app/families/${FAMILY}/deletion`], ['GET', '/api/family-app/web-deletions'], ['POST', `/api/family-app/web-deletions/${FAMILY}`]]) {
      assert.equal((await send(m, p, { action: 'accept', complete: true, status: 'done' }, jwt)).status, 403, p);
    }
    assert.equal(calls.length, n);
    STAFF.role = 'super_admin';
    answers.family_web_deletion_handle = { ok: true, family_deleted: true };
    const done = await send('POST', `/api/family-app/web-deletions/${FAMILY}`, { status: 'done', family_id: FAMILY }, jwt);
    assert.deepEqual(done.body, { success: true, family_deleted: true });
    assert.equal(calls.at(-1)![1].p_family, FAMILY);
  } finally {
    STAFF.role = 'admin';
  }
});

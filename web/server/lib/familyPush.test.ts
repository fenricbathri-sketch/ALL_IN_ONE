/**
 * The family app's pushes (server/family/push.ts), with a fake database and a fake Google.
 *   • the lock-screen text and the data name no child, homework or reply
 *   • Firebase's answers: UNREGISTERED → the token is removed; a busy server, a timeout → later; never a crash
 *   • only the phones that failed are tried again; nobody to send to is done; each group is reported by itself
 *   • a web push opens a full https address or none at all
 *   • a month re-published in the background sends the pushes it brings; a run that published nothing sends none
 */
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { familyWorker, fcmTransport, pushDeps, pushText, runFamilyPushOnce, serviceAccountFromEnv, webPushLink, type PushMessage, type PushResult } from '../family/push';

const original = { ...pushDeps };
let claimed: any[], reports: any[][];
beforeEach(() => {
  claimed = []; reports = [];
  Object.assign(pushDeps, {
    rpc: async (fn: string, args: any) => {
      if (fn === 'family_push_claim') return { ok: true, items: claimed };
      reports.push(args.p_results);
      return { ok: true };
    },
  });
});
afterEach(() => { Object.assign(pushDeps, original); });

const item = (n: number, tokens: string[]) => ({
  outbox_id: n, attempt: 1, type: 'homework', screen: 'homework', target_id: 't1', child_id: 'c1', alert_id: `al${n}`, academy: 'Made-up Academy',
  unread: 3, tokens: tokens.map((token) => ({ token, platform: 'android' })),
});
const transport = (by: Record<string, PushResult>, seen: PushMessage[] = []) => ({
  send: async (m: PushMessage) => { seen.push(m); return { result: by[m.token] ?? ('sent' as const), error: by[m.token] ? 'made up' : undefined }; },
});
const key = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs8', format: 'pem' }) as string;
const account = { project_id: 'made-up', client_email: 'push@example.invalid', private_key: key };
const message: PushMessage = { id: 'al1', token: 'tok', platform: 'web', title: 'T', body: 'B', badge: 1, data: { screen: 'homework', child_id: 'c1' } };
const google = (status: number, body: unknown, seen: any[] = []) => (async (url: any, init: any) => {
  if (String(url).includes('oauth2')) return new Response(JSON.stringify({ access_token: 'made-up', expires_in: 3600 }));
  seen.push(JSON.parse(init.body).message);
  return new Response(JSON.stringify(body), { status });
}) as typeof fetch;

test('a run: a phone that failed is tried again without the ones that have it, a dead token is removed; generic text', async () => {
  const seen: PushMessage[] = [];
  claimed = [item(1, ['ok', 'busy']), item(2, ['gone']), item(3, ['busy']), item(4, [])];
  const r = await runFamilyPushOnce(transport({ busy: 'retry', gone: 'dead' }, seen));
  assert.deepEqual(r, { claimed: 4, sent: 1, dead: 1, retry: 2 });
  assert.deepEqual(reports[0].map((x) => [x.outbox_id, x.sent, x.dead_tokens]), [[1, false, []], [2, true, ['gone']], [3, false, []], [4, true, []]]);
  assert.deepEqual([reports[0][0].retry_tokens, reports[0][1].retry_tokens], [['busy'], undefined]);
  assert.deepEqual([seen[0].title, seen[0].body, seen[0].id], ['Made-up Academy', 'New homework has been posted.', 'al1']);
  for (const t of ['homework', 'holiday', 'notice_update', 'general', 'unknown']) assert.ok(pushText(t, null).body.length > 5);
});

test('many families: reported ten at a time', async () => {
  claimed = Array.from({ length: 25 }, (_, i) => item(i + 1, ['ok']));
  assert.equal((await runFamilyPushOnce(transport({}))).sent, 25);
  assert.deepEqual(reports.map((r) => r.length), [10, 10, 5]);
});

test('Firebase\'s answers', async () => {
  const unregistered = { error: { status: 'NOT_FOUND', details: [{ errorCode: 'UNREGISTERED' }] } };
  assert.equal((await fcmTransport(account, google(404, unregistered)).send(message)).result, 'dead');
  assert.equal((await fcmTransport(account, google(400, { error: { status: 'INVALID_ARGUMENT', message: 'The registration token is not valid' } })).send(message)).result, 'dead');
  // our own mistake (another project's key, a bad field) must never throw the families' tokens away
  assert.equal((await fcmTransport(account, google(403, { error: { details: [{ errorCode: 'SENDER_ID_MISMATCH' }] } })).send(message)).result, 'retry');
  assert.equal((await fcmTransport(account, google(400, { error: { status: 'INVALID_ARGUMENT', message: 'Invalid link' } })).send(message)).result, 'retry');
  assert.equal((await fcmTransport(account, google(503, {})).send(message)).result, 'retry');
  const down = (async () => { throw new Error('timeout'); }) as unknown as typeof fetch;
  assert.equal((await fcmTransport(account, down).send(message)).result, 'retry');
  const seen: any[] = [];
  assert.equal((await fcmTransport(account, google(200, {}, seen)).send({ ...message, platform: 'android' })).result, 'sent');
  assert.deepEqual([seen[0].android.notification.channel_id, seen[0].android.notification.tag, seen[0].webpush], ['family_updates', 'al1', undefined]);
});

test('a web push\'s address: full https or none; the service account: read, or off', () => {
  assert.equal(webPushLink({ screen: 'homework', child_id: 'c1' }, 'https://family.example.invalid/'), 'https://family.example.invalid/open#homework/c1');
  assert.equal(webPushLink({ screen: 'home' }, 'https://family.example.invalid'), 'https://family.example.invalid/open#home');
  for (const bad of ['', 'http://family.example.invalid', '/open']) assert.equal(webPushLink({ screen: 'home' }, bad), null);
  assert.equal(serviceAccountFromEnv(''), null);
  assert.equal(serviceAccountFromEnv(Buffer.from(JSON.stringify(account)).toString('base64'))?.project_id, 'made-up');
});

test('the worker: no database call while nobody uses the app; a change sends pushes once; maintenance at most hourly', async () => {
  const seen: string[] = [];
  let cleanups = 0;   // picture files no achievement uses any more: with the hourly maintenance
  Object.assign(pushDeps, { rpc: async (fn: string) => { seen.push(fn); return fn === 'family_push_claim' ? { items: [] } : { families_deleted: 0 }; }, removeUnusedPictures: async () => { cleanups += 1; return 0; } });
  let now = 0;
  const quiet = { log: () => {}, error: () => {} };
  const w = familyWorker(transport({}), quiet, () => now);
  const wait = () => new Promise((r) => setTimeout(r, 1_700));
  await wait();
  assert.deepEqual(seen, [], 'idle: nothing');
  w.afterRequest('GET', 200);
  w.afterRequest('POST', 200);
  w.afterRequest('POST', 200);
  w.afterRequest('POST', 403);
  await wait();
  assert.deepEqual(seen, ['family_maintenance', 'family_push_claim'], 'a burst of changes: one run');
  now += 59 * 60_000;
  w.afterRequest('GET', 200);
  assert.equal(seen.length, 2);
  now += 60_000;
  w.afterRequest('GET', 200);
  assert.equal(seen.length, 3);
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(cleanups, 2);
  w.stop();
});

test('a month re-published in the background sends its pushes, though no request asked for it; an empty queue sends none', async () => {
  const { inProcessKicker } = await import('../core/resync');
  const NAMES = ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'SCHEDULER_URL', 'SCHEDULER_TOKEN'];
  const saved = Object.fromEntries(NAMES.map((k) => [k, process.env[k]]));
  Object.assign(process.env, { SUPABASE_URL: 'https://db.example.invalid', SUPABASE_SERVICE_ROLE_KEY: 'made-up', SCHEDULER_URL: 'https://engine.example.invalid', SCHEDULER_TOKEN: 'x'.repeat(32) });
  const realFetch = globalThis.fetch;
  const months = ['2031-01'];
  const order: string[] = [];
  // the real worker and the real publish, on a made-up database and a made-up engine
  globalThis.fetch = (async (url: any, init: any) => {
    const u = new URL(String(url instanceof Request ? url.url : url));
    const fn = u.pathname.split('/rpc/')[1];
    let out: unknown = [];
    if (u.hostname === 'engine.example.invalid') out = { scheduled_classes: [], cancelled_classes: [], student_schedules: [] };
    else if (fn === 'schedule_resync_claim') { const month = months.shift(); out = month ? [{ month, token: 't' }] : []; }
    else if (fn === 'publish_class_sessions') { order.push('published'); out = { sessions: 0, cancelled: 0 }; }
    else if (fn === 'schedule_resync_finish') { order.push(`recorded ${JSON.parse(init.body).p_outcome}`); out = null; }
    else if (fn === 'seed_monthly_quotas') out = { seeded: 0 };
    return new Response(JSON.stringify(out), { headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
  try {
    const logs: string[] = [];
    const quiet = { log: (l: string) => logs.push(l), error: (...a: unknown[]) => logs.push(a.join(' ')) } as unknown as Console;
    const kick = inProcessKicker(quiet, () => { order.push('pushes'); });
    const idle = async () => { for (let i = 0; i < 100; i++) await new Promise((r) => setTimeout(r, 5)); };
    await kick();
    await idle();
    assert.deepEqual(order, ['published', 'recorded ok', 'pushes'], logs.join('\n'));
    await kick();
    await idle();
    assert.equal(order.length, 3, 'nothing was re-published: no push run');
  } finally {
    globalThis.fetch = realFetch;
    for (const k of NAMES) if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k];
  }
});

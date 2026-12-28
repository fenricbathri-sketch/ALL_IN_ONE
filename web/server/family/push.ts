/**
 * The family app's background work (docs/features/16_family_app.md §7):
 *   - pushes: claims due rows of the database's push outbox (FOR UPDATE SKIP LOCKED, so two servers never send one
 *     twice), sends them through Firebase Cloud Messaging (HTTP v1: Android, iOS through APNs, and the web) and reports
 *     back; a token Firebase calls unregistered is removed. Without FAMILY_FCM_SERVICE_ACCOUNT nothing is sent.
 *   - maintenance (always, push or not): the account deletions that are due, old alerts and pushes removed, and the
 *     picture files no academy achievement uses any more.
 * Lock-screen text is generic: no child's name, homework, dates or replies (Apple 4.5.4 / privacy); the app shows the
 * details after it opens.
 */
import { createSign } from 'node:crypto';
import { rpc, isConfigured } from '../core/supabase';
import { removeUnusedPictures } from '../routes/academyAchievements';

export type PushResult = 'sent' | 'dead' | 'retry';
export interface PushMessage {
  /** the alert: a push sent twice (a report that got lost) replaces the first on the phone */
  id: string;
  token: string;
  platform: 'android' | 'ios' | 'web';
  title: string;
  body: string;
  badge: number;
  data: Record<string, string>;
}
export interface PushTransport {
  send(m: PushMessage): Promise<{ result: PushResult; error?: string }>;
}

interface ClaimedPush {
  outbox_id: number;
  attempt: number;
  type: string;
  screen: string;
  target_id: string | null;
  child_id: string | null;
  alert_id: string;
  academy: string | null;
  unread: number;
  tokens: { token: string; platform: 'android' | 'ios' | 'web' }[];
}

/** The generic lock-screen line for each alert type (details only inside the app). */
export function pushText(type: string, academy: string | null): { title: string; body: string } {
  const title = (academy || 'Your academy').slice(0, 60);
  const body: Record<string, string> = {
    homework: 'New homework has been posted.',
    holiday: 'A holiday has been announced.',
    notice_update: 'The academy replied to your leave notice.',
    general: 'You have a new message from the academy.',
    class_approved: 'A class update is ready.',
    syllabus: 'There is new syllabus progress.',
    tournament: 'A new tournament has been announced.',
    highlight: 'There is a new highlight.',
  };
  return { title, body: body[type] || 'You have a new update.' };
}

// ── Firebase Cloud Messaging, HTTP v1 (a service account; no SDK) ──────────────────────────────────────────────────
interface ServiceAccount { project_id: string; client_email: string; private_key: string; token_uri?: string }

export function serviceAccountFromEnv(raw = process.env.FAMILY_FCM_SERVICE_ACCOUNT || ''): ServiceAccount | null {
  const text = raw.trim();
  if (!text) return null;
  try {
    const json = JSON.parse(text.startsWith('{') ? text : Buffer.from(text, 'base64').toString('utf8'));
    if (typeof json.project_id === 'string' && typeof json.client_email === 'string' && typeof json.private_key === 'string') return json;
  } catch { /* falls through */ }
  console.error('[family push] FAMILY_FCM_SERVICE_ACCOUNT is not a service account JSON (or its base64): pushes are off');
  return null;
}

const b64url = (v: string | Buffer) => Buffer.from(v).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');

/** A phone company's slow answer never holds the queue: each call to Google gets 8 seconds. */
const CALL_MS = 8_000;

/** Where a tap on a web push goes: the family web app's /open page (the part after # stays in the browser). Firebase
 *  takes full https addresses only; without FAMILY_WEB_APP_URL a tap only closes the notification. */
export function webPushLink(data: Record<string, string>, base = (process.env.FAMILY_WEB_APP_URL || '').trim()): string | null {
  if (!/^https:\/\/[^\s/]+/.test(base)) return null;
  return `${base.replace(/\/+$/, '')}/open#${data.screen}${data.child_id ? `/${data.child_id}` : ''}`;
}

export function fcmTransport(sa: ServiceAccount, fetchFn: typeof fetch = fetch): PushTransport {
  let cached: { token: string; until: number } | null = null;
  const tokenUri = sa.token_uri || 'https://oauth2.googleapis.com/token';
  async function accessToken(): Promise<string> {
    if (cached && cached.until > Date.now() + 60_000) return cached.token;
    const now = Math.floor(Date.now() / 1000);
    const head = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
    const claims = b64url(JSON.stringify({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging', aud: tokenUri, iat: now, exp: now + 3600 }));
    const signature = b64url(createSign('RSA-SHA256').update(`${head}.${claims}`).sign(sa.private_key));
    const r = await fetchFn(tokenUri, {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, signal: AbortSignal.timeout(CALL_MS),
      body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${head}.${claims}.${signature}` }),
    });
    if (!r.ok) throw new Error(`Firebase sign-in failed (${r.status})`);
    const j = (await r.json()) as { access_token: string; expires_in: number };
    cached = { token: j.access_token, until: Date.now() + (Number(j.expires_in) || 3600) * 1000 };
    return cached.token;
  }
  return {
    async send(m) {
      let bearer: string;
      try { bearer = await accessToken(); } catch (e) { return { result: 'retry', error: (e as Error).message }; }
      const message: Record<string, unknown> = {
        token: m.token,
        notification: { title: m.title, body: m.body },
        data: m.data,
        android: { priority: 'high', notification: { channel_id: 'family_updates', notification_count: m.badge, tag: m.id } },
        apns: { headers: { 'apns-priority': '10', 'apns-collapse-id': m.id }, payload: { aps: { badge: m.badge, sound: 'default' } } },
      };
      if (m.platform === 'web') {
        const link = webPushLink(m.data);
        message.webpush = { notification: { tag: m.id }, ...(link ? { fcm_options: { link } } : {}) };
      }
      let r: Response;
      try {
        r = await fetchFn(`https://fcm.googleapis.com/v1/projects/${encodeURIComponent(sa.project_id)}/messages:send`, {
          method: 'POST', signal: AbortSignal.timeout(CALL_MS), headers: { Authorization: `Bearer ${bearer}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ message }),
        });
      } catch (e) {
        return { result: 'retry', error: (e as Error).message.slice(0, 200) };
      }
      if (r.ok) return { result: 'sent' };
      const j = (await r.json().catch(() => ({}))) as { error?: { status?: string; message?: string; details?: { errorCode?: string }[] } };
      const code = j.error?.details?.find((d) => d.errorCode)?.errorCode || j.error?.status || String(r.status);
      // the token is gone for good (app removed, token replaced): forget it
      if (code === 'UNREGISTERED' || (r.status === 400 && code === 'INVALID_ARGUMENT' && /token/i.test(j.error?.message || ''))) return { result: 'dead', error: code };
      if (r.status === 401) cached = null;
      return { result: 'retry', error: `${code}`.slice(0, 200) };
    },
  };
}

// ── the runs ──────────────────────────────────────────────────────────────────────────────────────────────────────
export const pushDeps = {
  rpc: <T = any>(fn: string, args: Record<string, unknown>) => rpc<T>(fn, args),
  removeUnusedPictures: () => removeUnusedPictures(),
};

/** One push: every phone of the family at once. */
async function sendOne(transport: PushTransport, item: ClaimedPush) {
  const data: Record<string, string> = { type: item.type, alert_id: item.alert_id, screen: item.screen };
  if (item.target_id) data.target_id = item.target_id;
  if (item.child_id) data.child_id = item.child_id;
  const text = pushText(item.type, item.academy);
  const out = await Promise.all(item.tokens.map((t) =>
    transport.send({ id: item.alert_id, token: t.token, platform: t.platform, ...text, badge: item.unread, data })));
  const dead = item.tokens.filter((_, k) => out[k].result === 'dead').map((t) => t.token);
  const anySent = out.some((o) => o.result === 'sent');
  const failed = out.find((o) => o.result === 'retry');
  // every phone has it, or is gone (or nobody is left to send to): done; else only the phones that failed are tried again
  const again = item.tokens.filter((_, k) => out[k].result === 'retry').map((t) => t.token);
  return { anySent, dead, report: { outbox_id: item.outbox_id, sent: !failed, ...(failed ? { error: failed.error || 'Not sent.', retry_tokens: again } : {}), dead_tokens: dead } };
}

/** One push run: claim up to `limit`, send ten families at a time, and report each ten at once — all well inside the
 *  minute after which another worker may claim the row again. */
export async function runFamilyPushOnce(transport: PushTransport, limit = 30): Promise<{ claimed: number; sent: number; dead: number; retry: number }> {
  const items = (await pushDeps.rpc<{ items: ClaimedPush[] }>('family_push_claim', { p_limit: limit })).items || [];
  const totals = { claimed: items.length, sent: 0, dead: 0, retry: 0 };
  for (let i = 0; i < items.length; i += 10) {
    const done = await Promise.all(items.slice(i, i + 10).map((item) => sendOne(transport, item)));
    for (const d of done) {
      totals.dead += d.dead.length;
      if (d.anySent) totals.sent += 1;
      if (!d.report.sent) totals.retry += 1;
    }
    await pushDeps.rpc('family_push_done', { p_results: done.map((d) => d.report) });
  }
  return totals;
}

export async function runFamilyMaintenanceOnce() {
  return pushDeps.rpc<{ families_deleted: number; alerts_removed: number; pushes_removed: number; web_requests_removed: number }>('family_maintenance', {});
}

/** Minutes to wait after a run in which Firebase was busy (the outbox's own back-off decides what is due). */
const RETRY_MINUTES = [2, 5, 10, 20, 40];
const MAINTENANCE_EVERY_MS = 60 * 60_000;

/**
 * The background work of the long-running server (server.ts calls `afterRequest` for each answered API request).
 * No timer runs while nobody uses the app: a repeating database call would keep a sleeping (Serverless) host awake and
 * cost money (docs/DEPLOYMENT.md §6). Every alert is made by a request, so pushes go out right after that request.
 * Maintenance runs shortly after the server starts or wakes, then at most once an hour, after a request.
 */
export function familyWorker(transport: PushTransport | null, log: Pick<Console, 'log' | 'error'> = console, now: () => number = Date.now) {
  let running = false;
  let again = false;
  let failures = 0;
  let soon: ReturnType<typeof setTimeout> | null = null;
  let retry: ReturnType<typeof setTimeout> | null = null;
  let maintainedAt = Number.NEGATIVE_INFINITY;

  const pushes = async (): Promise<void> => {
    if (!transport) return;
    if (running) { again = true; return; }
    running = true;
    let toRetry = false;
    try {
      // a message to many families: go on until the queue is empty (at most 20 rounds, then after the next request)
      const r = { claimed: 0, sent: 0, dead: 0, retry: 0 };
      for (let round = 0, more = true; more && round < 20; round++) {
        again = false;
        const one = await runFamilyPushOnce(transport, 30);
        for (const k of Object.keys(r) as (keyof typeof r)[]) r[k] += one[k];
        more = one.claimed === 30 || again;
      }
      toRetry = r.retry > 0;
      if (r.claimed) log.log(`[family push] ${r.claimed} claimed, ${r.sent} sent, ${r.retry} to retry, ${r.dead} dead tokens removed`);
    } catch (e) {
      toRetry = true;
      log.error('[family push] run failed:', (e as Error).message);
    } finally {
      running = false;
    }
    if (!toRetry) { failures = 0; return; }
    if (failures < RETRY_MINUTES.length && !retry) {
      retry = setTimeout(() => { retry = null; void pushes(); }, RETRY_MINUTES[failures] * 60_000);
      retry.unref?.();
      failures += 1;
    }
  };
  const maintain = async (): Promise<void> => {
    if (now() - maintainedAt < MAINTENANCE_EVERY_MS) return;
    maintainedAt = now();
    try {
      const r = await runFamilyMaintenanceOnce();
      if (r.families_deleted) log.log(`[family] ${r.families_deleted} family account(s) deleted as requested`);
    } catch (e) {
      log.error('[family] maintenance failed:', (e as Error).message);
    }
    await pushDeps.removeUnusedPictures();   // academy achievements: uploads never used, replaced or deleted (never throws)
  };
  return {
    pushes,
    maintain,
    /** After an answered API request: one short timer for a burst of changes; a read only looks at the hourly clock. */
    afterRequest(method: string, status: number): void {
      if (now() - maintainedAt >= MAINTENANCE_EVERY_MS) void maintain();
      if (!transport || method === 'GET' || method === 'HEAD' || status >= 300 || soon) return;
      failures = 0;
      soon = setTimeout(() => { soon = null; void pushes(); }, 1_500);
      soon.unref?.();
    },
    stop(): void {
      if (soon) clearTimeout(soon);
      if (retry) clearTimeout(retry);
      soon = retry = null;
    },
  };
}

/** For server.ts: the worker with the real Firebase, or null without a database (offline tests, a bare checkout). */
export function startFamilyWorker(log: Pick<Console, 'log' | 'error'> = console) {
  if (!isConfigured()) return null;
  const sa = serviceAccountFromEnv();
  const w = familyWorker(sa ? fcmTransport(sa) : null, log);
  if (!sa) log.log('[family push] FAMILY_FCM_SERVICE_ACCOUNT not set: pushes are off (alerts still show in the app)');
  // what waited while the server slept or restarted
  setTimeout(() => { void w.maintain(); void w.pushes(); }, 30_000).unref?.();
  return w;
}

/**
 * The family app's API (docs/features/16_family_app.md), contract v1 of the mobile app
 * (CLEAVERMATE_APP/docs/API_CONTRACT.md, CLEAVERMATE_APP/src/api/contract.ts).
 *
 *   /api/family/v1/*         the app. Login level 'family' (a family access token, never a staff sign-in); the five
 *                            sign-in routes are public (rate-limited; the database throttles failed codes and OTPs too).
 *                            Every answer is built by one database function from allowed fields only.
 *   /api/family-app/*        the academy's side: families, their children, family codes. Admin + Super Admin, behind
 *                            the Contacts PIN (guardian phones and e-mails are contact data); the settings behind the
 *                            Settings PIN, Super Admin only.
 */
import { HttpError, ok } from '../core/http';
import type { RouteContext, RouteDef } from '../core/router';
import { rpc } from '../core/supabase';
import { getBranding } from '../core/branding';
import { sendMail, mailFailureText } from '../mailer';
import { hashIp } from '../core/locks';
import {
  accessHash, ageCategory, familyConfig, familyError, familyHash, newAccessToken, newChallengeId, newFamilyCode, newOtp,
  isFamilyWebApp, newRefreshToken, normalizeFamilyCode, REFRESH_TOKEN, versionBelow, webCookie, webCookieToken,
} from '../family/core';
import { withPictures } from '../family/highlights';
import { pictureStore, readPictureToken, withPostPictures } from '../family/pictures';

const V1 = '/api/family/v1';

/** I/O behind the routes (replaced by fakes in server/lib/familyRoutes.test.ts). */
export const familyDeps = {
  rpc: <T = any>(fn: string, args: Record<string, unknown>) => rpc<T>(fn, args),
  sendOtpMail: (to: string, otp: string, academyName: string) => sendMail({
    to,
    subject: `${academyName}: your sign-in code`,
    text: `Your sign-in code for the ${academyName} family app is ${otp}.\n\nIt works for 10 minutes. If you did not ask for it, you can ignore this e-mail.`,
  }),
  /** a picture of an academy achievement from the private bucket */
  picture: (path: string) => pictureStore.get(path),
  /** The letters in front of every family code (fixed in the database: the app finds this server by them). */
  codePrefix: () => rpc<string>('family_code_prefix', {}),
  academyName: async () => (await getBranding()).academyName,
};

// ── the app's request checks ──────────────────────────────────────────────────────────────────────────────────────
const platformOf = (ctx: RouteContext): 'android' | 'ios' | 'web' => {
  const p = String(ctx.req.platform || '').toLowerCase();
  return p === 'android' || p === 'ios' ? p : 'web';
};
const appVersionOf = (ctx: RouteContext) => (String(ctx.req.appVersion || '').trim().slice(0, 20) || null);
const ipHashOf = (ctx: RouteContext) => (ctx.req.clientIp ? hashIp(ctx.req.clientIp) : null);

/** Maintenance and the oldest app version still served (GET /meta tells the app both, and always answers). */
function gate(ctx: RouteContext) {
  const cfg = familyConfig();
  if (cfg.maintenance) throw new HttpError(503, 'The academy app is being updated. Please try again in a little while.', 'maintenance');
  if (versionBelow(appVersionOf(ctx), cfg.minAppVersion)) {
    throw new HttpError(426, 'Please update the app to keep using it.', 'upgrade_required', { min_app_version: cfg.minAppVersion });
  }
}

const field = (name: string, text: string) => new HttpError(400, text, 'validation', { fields: { [name]: text } });

/** One family route: the gate, then the work; the database's error words → the app's. */
function familyRoute(method: RouteDef['method'], path: string, summary: string, auth: 'family' | 'public',
                     work: (ctx: RouteContext) => Promise<Record<string, unknown>>, status = 200): RouteDef {
  return {
    method, path: `${V1}${path}`, auth, summary,
    handler: async (ctx) => {
      try {
        if (path !== '/meta') gate(ctx);
        return ok({ success: true, ...(await work(ctx)) }, status);
      } catch (e) {
        throw familyError(e);
      }
    },
  };
}

/** A database answer without its "ok" flag. */
const body = (r: Record<string, unknown>) => {
  const { ok: _ok, ...rest } = r;
  return rest;
};
const childArg = (ctx: RouteContext) => String(ctx.params.child_id || '').slice(0, 64);
const call = (fn: string, args: Record<string, unknown>) => familyDeps.rpc<Record<string, unknown>>(fn, args);

/** New tokens for a session: the app gets the tokens, the database only their hashes. */
function newSession() {
  const cfg = familyConfig();
  const access = newAccessToken();
  const refresh = newRefreshToken();
  return {
    access, refresh, cfg,
    hashes: { p_access: familyHash('access', access), p_access_ttl: cfg.accessTtlSeconds, p_refresh_ttl: cfg.refreshDays },
    refreshHash: familyHash('refresh', refresh),
    session: { access_token: access, access_expires_in: cfg.accessTtlSeconds, refresh_token: refresh },
  };
}

/** The family web app gets its refresh token in an HttpOnly cookie (refresh_token: null in the answer); a phone, or a web
 *  app on another site, in the answer as before. */
function giveSession(ctx: RouteContext, s: ReturnType<typeof newSession>, cookie = isFamilyWebApp(ctx.req)) {
  if (!cookie) return s.session;
  ctx.setCookies.push(webCookie(s.refresh, s.cfg.refreshDays));
  return { ...s.session, refresh_token: null };
}
const dropWebCookie = (ctx: RouteContext) => { if (isFamilyWebApp(ctx.req)) ctx.setCookies.push(webCookie('', 0)); };

const maskEmail = (e: string) => {
  const [user, domain = ''] = e.split('@');
  const u = user.length <= 2 ? `${user[0] ?? ''}•` : `${user[0]}${'•'.repeat(Math.min(6, user.length - 2))}${user[user.length - 1]}`;
  return `${u}@${domain}`;
};

export const familyAppRoutes: RouteDef[] = [
  // ── public: before sign-in ──
  familyRoute('GET', '/meta', 'Family app: the oldest app version served, maintenance, the server time', 'public', async () => {
    const cfg = familyConfig();
    return { min_app_version: cfg.minAppVersion, latest_app_version: cfg.latestAppVersion, maintenance: cfg.maintenance, server_time: new Date().toISOString() };
  }),
  familyRoute('POST', '/auth/start', 'Family app sign-in, step 1: the family code (then an OTP, or signed in)', 'public', async (ctx) => {
    const code = normalizeFamilyCode(ctx.body?.family_code);
    if (!code) throw field('family_code', 'Enter the family code the academy gave you, like ABCD-XXXX-XXXX.');
    const cfg = familyConfig();
    const s = newSession();
    const challenge = newChallengeId();
    const otp = cfg.testOtp ?? newOtp();
    const r = await call('family_sign_in_start', {
      p_prefix: code.prefix, p_code_hash: familyHash('code', code.code), p_challenge: challenge,
      p_otp_hash: familyHash('otp', `${challenge}:${otp}`), ...s.hashes, p_refresh: s.refreshHash,
      p_platform: platformOf(ctx), p_app_version: appVersionOf(ctx), p_ip_hash: ipHashOf(ctx), p_test_otp: !!cfg.testOtp,
    });
    if (r.next === 'done') return { next: 'done', session: giveSession(ctx, s) };
    let masked = 'your e-mail';
    if (typeof r.send_to === 'string') {
      try {
        await familyDeps.sendOtpMail(r.send_to, otp, await familyDeps.academyName());
      } catch (e) {
        console.error('[family] the sign-in code e-mail failed:', mailFailureText(e));
        throw new HttpError(503, 'We could not send your sign-in code just now. Please try again in a few minutes.', 'maintenance');
      }
      masked = maskEmail(r.send_to);
    } else if (cfg.testOtp) {
      masked = 'test mode (no e-mail sent)';
    }
    return { next: 'otp', challenge_id: String(r.challenge_id), otp_destination_masked: masked, resend_after_seconds: Number(r.resend_after_seconds) || 30 };
  }),
  familyRoute('POST', '/auth/verify', 'Family app sign-in, step 2: the OTP', 'public', async (ctx) => {
    const challenge = typeof ctx.body?.challenge_id === 'string' ? ctx.body.challenge_id.trim() : '';
    const otp = typeof ctx.body?.otp === 'string' ? ctx.body.otp.trim() : '';
    if (!/^[0-9a-f-]{36}$/i.test(challenge)) throw field('challenge_id', 'Please start again.');
    if (!/^\d{6}$/.test(otp)) throw field('otp', 'Enter the 6-digit code.');
    const s = newSession();
    await call('family_sign_in_verify', {
      p_challenge: challenge, p_otp_hash: familyHash('otp', `${challenge.toLowerCase()}:${otp}`), ...s.hashes, p_refresh: s.refreshHash,
      p_platform: platformOf(ctx), p_app_version: appVersionOf(ctx), p_ip_hash: ipHashOf(ctx),
    });
    return { session: giveSession(ctx, s) };
  }),
  familyRoute('POST', '/auth/refresh', 'Family app: a new access token (the refresh token is replaced too)', 'public', async (ctx) => {
    const sent = typeof ctx.body?.refresh_token === 'string' ? ctx.body.refresh_token.trim() : '';
    const fromCookie = sent ? null : webCookieToken(ctx.req);
    const token = fromCookie ?? sent;
    if (!REFRESH_TOKEN.test(token)) throw new HttpError(401, 'Please sign in again.', 'session_expired');
    const s = newSession();
    await call('family_session_refresh', {
      p_refresh: familyHash('refresh', token), p_access: s.hashes.p_access, p_new_refresh: s.refreshHash,
      p_access_ttl: s.hashes.p_access_ttl, p_refresh_ttl: s.hashes.p_refresh_ttl, p_app_version: appVersionOf(ctx),
    });
    return { session: giveSession(ctx, s, !!fromCookie) };
  }),
  familyRoute('POST', '/auth/logout', 'Family app: sign this device out (never fails)', 'public', async (ctx) => {
    const token = typeof ctx.body?.refresh_token === 'string' ? ctx.body.refresh_token.trim() : '';
    const held = REFRESH_TOKEN.test(token) ? token : webCookieToken(ctx.req);
    if (held) await call('family_sign_out', { p_refresh: familyHash('refresh', held) });
    dropWebCookie(ctx);   // after it: when the database did not answer, the app's next try still has the cookie
    return {};
  }),

  // ── signed in (a family access token) ──
  familyRoute('POST', '/auth/logout-all', 'Family app: sign every device of the family out', 'family', async (ctx) => {
    await call('family_sign_out_all', { p_access: accessHash(ctx.req.authorization) });
    dropWebCookie(ctx);
    return {};
  }),
  familyRoute('GET', '/me', 'Family app: the family, the consent to give, its children', 'family', async (ctx) => {
    const r = await call('family_me', { p_access: accessHash(ctx.req.authorization) });
    const today = new Date().toISOString().slice(0, 10);
    const children = ((r.children as any[]) || []).map(({ dob, ...c }) => ({ ...c, age_category: ageCategory(dob, String(r.today || today)) }));
    const { today: _t, ...rest } = body(r);
    return { ...rest, children };
  }),
  familyRoute('POST', '/consent', 'Family app: the parent agrees to the consent text', 'family', async (ctx) => {
    const version = typeof ctx.body?.version === 'string' ? ctx.body.version.trim() : '';
    if (!version) throw field('version', 'Missing consent version.');
    await call('family_consent_accept', { p_access: accessHash(ctx.req.authorization), p_version: version.slice(0, 20) });
    return {};
  }),
  familyRoute('GET', '/academy', 'Family app: the academy (name, logo, links, what the app offers)', 'family', async (ctx) => {
    const r = await call('family_academy', { p_access: accessHash(ctx.req.authorization) });
    const academy = { ...(r.academy as Record<string, unknown>) };
    const v = typeof r.logo_version === 'string' && /^[0-9a-f]{16}$/.test(r.logo_version) ? r.logo_version : null;
    academy.logo_url = v ? `${familyConfig().publicUrl}/api/branding/logo?v=${v}` : null;
    return { academy };
  }),
  familyRoute('GET', '/events', 'Family app: the children\'s upcoming holidays and tournaments', 'family', async (ctx) =>
    body(await call('family_events', { p_access: accessHash(ctx.req.authorization) }))),
  familyRoute('GET', '/alerts', 'Family app: alerts (newest first, 30 a page)', 'family', async (ctx) =>
    body(await call('family_alerts', { p_access: accessHash(ctx.req.authorization), p_cursor: ctx.query.get('cursor') }))),
  familyRoute('POST', '/alerts/read', 'Family app: mark alerts read', 'family', async (ctx) => {
    const ids = ctx.body?.alert_ids;
    if (ids !== 'all' && !(Array.isArray(ids) && ids.length <= 200 && ids.every((x) => typeof x === 'string'))) {
      throw field('alert_ids', 'Give the alert ids, or "all".');
    }
    const r = await call('family_alerts_read', { p_access: accessHash(ctx.req.authorization), p_ids: ids === 'all' ? null : ids, p_all: ids === 'all' });
    return { unread: Number(r.unread) || 0 };
  }),
  familyRoute('PUT', '/devices', 'Family app: this device\'s push token (on / off)', 'family', async (ctx) => {
    const b = ctx.body || {};
    if (!['android', 'ios', 'web'].includes(b.platform)) throw field('platform', 'android, ios or web');
    if (typeof b.push_token !== 'string' || b.push_token.length > 4096) throw field('push_token', 'Missing push token.');
    await call('family_device_set', { p_access: accessHash(ctx.req.authorization), p_platform: b.platform, p_token: b.push_token, p_enabled: b.enabled === true });
    return {};
  }),
  familyRoute('POST', '/account/deletion-request', 'Family app: delete the family account (signed out at once, deleted within 7 days)', 'family', async (ctx) => {
    const reason = ctx.body?.reason;
    if (reason !== undefined && (typeof reason !== 'string' || reason.length > 500)) throw field('reason', 'Please keep the reason under 500 characters.');
    await call('family_deletion_request', { p_access: accessHash(ctx.req.authorization), p_reason: reason ?? null });
    dropWebCookie(ctx);
    return {};
  }),
  familyRoute('GET', '/children/:child_id/home', 'Family app: a child\'s home screen (next class, today, attendance, syllabus, homework, highlights)', 'family', async (ctx) => {
    const { highlight_colors, session, ...home } = body(await call('family_child_home', { p_access: accessHash(ctx.req.authorization), p_child: childArg(ctx) })) as Record<string, unknown>;
    return { ...home, highlights: withPictures(home.highlights, highlight_colors),
      academy_achievements: withPostPictures(home.academy_achievements, session, childArg(ctx)) };
  }),
  familyRoute('GET', '/children/:child_id/academy-achievements', 'Family app: the academy\'s achievements meant for a child (20 a page)', 'family', async (ctx) => {
    const { session, ...r } = body(await call('family_child_posts', { p_access: accessHash(ctx.req.authorization), p_child: childArg(ctx), p_cursor: ctx.query.get('cursor') }));
    return { ...r, items: withPostPictures(r.items, session, childArg(ctx)) };
  }),
  familyRoute('GET', '/children/:child_id/academy-achievements/:post_id', 'Family app: one achievement of the academy (404 when it was taken down)', 'family', async (ctx) => {
    const { session, post, ...r } = body(await call('family_child_post', { p_access: accessHash(ctx.req.authorization), p_child: childArg(ctx), p_post: String(ctx.params.post_id || '').slice(0, 64) }));
    return { ...r, post: withPostPictures([post], session, childArg(ctx))[0] };
  }),
  // an <img> cannot send the family's token: the address is signed instead, and the database checks everything again
  {
    method: 'GET', path: `${V1}/pictures/:token`, auth: 'public',
    summary: 'Family app: the picture of an academy achievement (a signed address; 404 once the family may not see it any more)',
    handler: async (ctx) => {
      const gone = () => new HttpError(404, 'Not found.', 'not_found');
      const c = readPictureToken(String(ctx.params.token || ''));
      if (!c) throw gone();
      try {
        const { path } = await familyDeps.rpc<{ path: string }>('family_post_picture', { p_session: c.session, p_child: c.child, p_post: c.post, p_key: c.key });
        const data = await familyDeps.picture(path);
        if (!data) throw gone();
        return {
          status: 200, body: {},
          headers: {
            'Cache-Control': 'private, max-age=43200', 'X-Content-Type-Options': 'nosniff',
            'Content-Security-Policy': "default-src 'none'; sandbox", 'Cross-Origin-Resource-Policy': 'cross-origin',
          },
          raw: { contentType: 'image/jpeg', data },
        };
      } catch (e) {
        throw familyError(e);
      }
    },
  },
  familyRoute('GET', '/children/:child_id/profile', 'Family app: a child\'s profile (no fees, no staff notes)', 'family', async (ctx) => {
    const r = await call('family_child_profile', { p_access: accessHash(ctx.req.authorization), p_child: childArg(ctx) });
    const { _today, ...profile } = (r.profile as Record<string, any>) || {};
    const today = typeof _today === 'string' ? _today : new Date().toISOString().slice(0, 10);
    return { child_id: r.child_id, profile: { ...profile, age_category: ageCategory(profile.date_of_birth || null, today) } };
  }),
  familyRoute('GET', '/children/:child_id/attendance', 'Family app: a child\'s month (attendance calendar)', 'family', async (ctx) => {
    const month = ctx.query.get('month');
    if (month !== null && month !== '' && !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw field('month', 'Use YYYY-MM.');
    return body(await call('family_child_attendance', { p_access: accessHash(ctx.req.authorization), p_child: childArg(ctx), p_month: month || null }));
  }),
  familyRoute('GET', '/children/:child_id/homework', 'Family app: a child\'s homework (newest first)', 'family', async (ctx) =>
    body(await call('family_child_homework', { p_access: accessHash(ctx.req.authorization), p_child: childArg(ctx), p_cursor: ctx.query.get('cursor') }))),
  familyRoute('GET', '/children/:child_id/syllabus', 'Family app: a child\'s syllabus of the current level', 'family', async (ctx) =>
    body(await call('family_child_syllabus', { p_access: accessHash(ctx.req.authorization), p_child: childArg(ctx) }))),
  familyRoute('GET', '/children/:child_id/achievements', 'Family app: a child\'s outside tournament results (no evidence)', 'family', async (ctx) =>
    body(await call('family_child_achievements', { p_access: accessHash(ctx.req.authorization), p_child: childArg(ctx), p_cursor: ctx.query.get('cursor') }))),
  familyRoute('GET', '/children/:child_id/notices', 'Family app: a child\'s leave notices (newest first)', 'family', async (ctx) =>
    body(await call('family_child_notices', { p_access: accessHash(ctx.req.authorization), p_child: childArg(ctx) }))),
  familyRoute('POST', '/children/:child_id/notices', 'Family app: send a leave notice (Idempotency-Key: sent twice is one notice)', 'family', async (ctx) => {
    const key = String(ctx.req.idempotencyKey || '').trim();
    if (!/^[A-Za-z0-9._:-]{8,100}$/.test(key)) throw field('idempotency_key', 'Missing Idempotency-Key header.');
    const b = ctx.body || {};
    const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : null);
    const r = await call('family_child_notice_create', {
      p_access: accessHash(ctx.req.authorization), p_child: childArg(ctx), p_kind: str(b.kind, 20), p_from: str(b.from_date, 10),
      p_to: str(b.to_date, 10), p_note: str(b.note, 1000), p_key: key,
    });
    return { notice: r.notice };
  }, 201),
  // The two public helpers of the web deletion page (the family web app's /delete-account): never tell whether a family exists
  familyRoute('GET', '/public-academies', 'Family app: the academies whose families use the app (the web deletion form)', 'public', async () =>
    body(await call('family_public_academies', {}))),
  familyRoute('POST', '/account/web-deletion-request', 'Family app: ask, without the app, for a family account to be deleted (the academy checks it)', 'public', async (ctx) => {
    const b = ctx.body || {};
    const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : null);
    await call('family_web_deletion_request', {
      p_academy: str(b.academy, 12), p_name: str(b.name, 200), p_student: str(b.student_name, 200), p_contact: str(b.contact, 200),
      p_message: str(b.message, 1000), p_ip_hash: ipHashOf(ctx),
    });
    return {};
  }),
];

// ── the academy's side ────────────────────────────────────────────────────────────────────────────────────────────
const uuidOr400 = (v: unknown, name: string): string => {
  if (typeof v !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)) throw new HttpError(400, `${name} is missing.`, 'invalid');
  return v;
};
const textOr = (v: unknown, max: number): string | null => (typeof v === 'string' ? v.trim().slice(0, max) : null);
function guardians(v: unknown): unknown[] | null {
  if (v === undefined || v === null) return null;
  if (!Array.isArray(v) || v.length > 4) throw new HttpError(400, 'Give at most four guardians.', 'invalid');
  return v.map((g: any) => ({ relation: textOr(g?.relation, 40) || 'Parent', name: textOr(g?.name, 80) || '', phone: textOr(g?.phone, 20), email: textOr(g?.email, 254) }));
}

export const familyAdminRoutes: RouteDef[] = [
  {
    method: 'GET', path: '/api/family-app', auth: 'staff', page: 'contacts',
    summary: 'Family app: the families, their children and codes (no code itself)',
    handler: async (ctx) => ok({ success: true, ...body(await familyDeps.rpc('family_staff_list', { p_actor: ctx.actor.id })) }),
  },
  {
    method: 'POST', path: '/api/family-app/families', auth: 'staff', page: 'contacts',
    summary: 'Family app: a new family for one or more students',
    handler: async (ctx) => {
      const ids = ctx.body?.student_ids;
      if (!Array.isArray(ids) || !ids.length || ids.length > 8) throw new HttpError(400, 'Choose one to eight students.', 'invalid');
      const r = await familyDeps.rpc('family_staff_create', {
        p_actor: ctx.actor.id, p_display_name: textOr(ctx.body?.display_name, 80), p_email: textOr(ctx.body?.signin_email, 254),
        p_students: ids.map((x: unknown) => uuidOr400(x, 'A student')), p_guardians: guardians(ctx.body?.guardians),
      });
      return ok({ success: true, id: r.id, family: r.family ?? null }, 201);
    },
  },
  {
    method: 'PATCH', path: '/api/family-app/families/:id', auth: 'staff', page: 'contacts',
    summary: 'Family app: change a family\'s name, sign-in e-mail or guardians',
    handler: async (ctx) => {
      const r = await familyDeps.rpc('family_staff_update', {
        p_actor: ctx.actor.id, p_family: uuidOr400(ctx.params.id, 'The family'), p_display_name: textOr(ctx.body?.display_name, 80),
        p_email: ctx.body?.signin_email === undefined ? null : textOr(ctx.body?.signin_email, 254) ?? '', p_guardians: guardians(ctx.body?.guardians),
      });
      return ok({ success: true, family: r.family ?? null });
    },
  },
  {
    method: 'POST', path: '/api/family-app/families/:id/children', auth: 'staff', page: 'contacts',
    summary: 'Family app: link a student to a family, or unlink one',
    handler: async (ctx) => {
      const r = await familyDeps.rpc('family_staff_link', {
        p_actor: ctx.actor.id, p_family: uuidOr400(ctx.params.id, 'The family'), p_student: uuidOr400(ctx.body?.student_id, 'The student'),
        p_link: ctx.body?.link !== false,
      });
      return ok({ success: true, family: r.family ?? null });
    },
  },
  {
    method: 'POST', path: '/api/family-app/families/:id/code', auth: 'staff', page: 'contacts',
    summary: 'Family app: a new family code (shown once; older codes stop)',
    handler: async (ctx) => {
      const { code, hint } = newFamilyCode(await familyDeps.codePrefix());
      const r = await familyDeps.rpc('family_staff_code_replace', {
        p_actor: ctx.actor.id, p_family: uuidOr400(ctx.params.id, 'The family'), p_code_hash: familyHash('code', code), p_hint: hint,
        p_seen: textOr(ctx.body?.seen_hint, 8),   // the code on the caller's screen: another one made meanwhile is never stopped
      });
      return ok({ success: true, code, expires_at: r.expires_at, max_uses: r.max_uses, family: r.family ?? null });
    },
  },
  {
    method: 'POST', path: '/api/family-app/logins', auth: 'staff', page: 'contacts',
    summary: 'Mobile app: a student\'s first login and its code in one step (409 when the student has one)',
    handler: async (ctx) => {
      const student = uuidOr400(ctx.body?.student_id, 'The student');
      const { code, hint } = newFamilyCode(await familyDeps.codePrefix());
      const r = await familyDeps.rpc('family_staff_login', {
        p_actor: ctx.actor.id, p_student: student, p_display_name: textOr(ctx.body?.display_name, 80), p_code_hash: familyHash('code', code), p_hint: hint,
      });
      return ok({ success: true, id: r.id, code, expires_at: r.expires_at, max_uses: r.max_uses, family: r.family ?? null }, 201);
    },
  },
  {
    method: 'POST', path: '/api/family-app/families/:id/status', auth: 'staff', page: 'contacts',
    summary: 'Family app: turn a family off (every device is signed out) or on again',
    handler: async (ctx) => {
      const r = await familyDeps.rpc('family_staff_status', {
        p_actor: ctx.actor.id, p_family: uuidOr400(ctx.params.id, 'The family'), p_active: ctx.body?.active === true, p_reason: textOr(ctx.body?.reason, 300),
      });
      return ok({ success: true, sessions_ended: r.sessions_ended ?? 0, family: r.family ?? null });
    },
  },
  {
    method: 'POST', path: '/api/family-app/families/:id/sign-out', auth: 'staff', page: 'contacts',
    summary: 'Family app: sign every device of a family out (a lost phone)',
    handler: async (ctx) => ok({ success: true, ...body(await familyDeps.rpc('family_staff_sign_out', { p_actor: ctx.actor.id, p_family: uuidOr400(ctx.params.id, 'The family') })) }),
  },
  {
    method: 'GET', path: '/api/family-app/settings', auth: 'super_admin', page: 'settings',
    summary: 'Family app: the academy\'s app settings, as the settings form edits them',
    handler: async (ctx) => ok({ success: true, ...body(await familyDeps.rpc('family_staff_settings_get', { p_actor: ctx.actor.id })) }),
  },
  {
    method: 'PUT', path: '/api/family-app/settings', auth: 'super_admin', page: 'settings',
    summary: 'Family app: turn the app on for the academy, sign-in OTP, consent text, links, colours',
    handler: async (ctx) => {
      const allowed = ['enabled', 'otp_mode', 'consent_version', 'consent_text', 'city', 'quote_text', 'quote_author', 'links', 'theme', 'code_days', 'code_max_uses'];
      const fields = Object.fromEntries(Object.entries(ctx.body || {}).filter(([k]) => allowed.includes(k)));
      if (!Object.keys(fields).length) throw new HttpError(400, 'Nothing to save.', 'invalid');
      const r = await familyDeps.rpc('family_staff_settings_set', { p_actor: ctx.actor.id, p_fields: fields });
      return ok({ success: true, settings: r.settings ?? null });
    },
  },
  // a family's own deletion request (the family card shows it): complete it now, or cancel it on the family's word
  {
    method: 'POST', path: '/api/family-app/families/:id/deletion', auth: 'staff', page: 'contacts',
    summary: 'Family app: complete a family\'s deletion request now (the account and the app\'s data about it), or cancel it with the reason',
    handler: async (ctx) => {
      const complete = ctx.body?.complete === true;
      const reason = textOr(ctx.body?.reason, 300);
      if (!complete && (!reason || reason.length < 3)) throw new HttpError(400, 'Give the reason for keeping the account.', 'invalid');
      const r = await familyDeps.rpc('family_staff_deletion', { p_actor: ctx.actor.id, p_family: uuidOr400(ctx.params.id, 'The family'), p_complete: complete, p_reason: reason });
      return ok({ success: true, deleted: r.deleted === true, family: r.family ?? null });
    },
  },
  // the web form's requests (no app, maybe no code): the academy's Super Admin checks who asked, then deletes the family
  {
    method: 'GET', path: '/api/family-app/web-deletions', auth: 'super_admin', page: 'contacts',
    summary: 'Family app: deletion requests sent from the web form (open, and closed in the last 30 days)',
    handler: async (ctx) => ok({ success: true, ...body(await familyDeps.rpc('family_web_deletions_staff', { p_actor: ctx.actor.id })) }),
  },
  {
    method: 'POST', path: '/api/family-app/web-deletions/:id', auth: 'super_admin', page: 'contacts',
    summary: 'Family app: close a web deletion request: delete the family it names, or close it with a note (nothing to delete, or rejected)',
    handler: async (ctx) => {
      const status = ctx.body?.status;
      if (status !== 'done' && status !== 'rejected') throw new HttpError(400, 'Mark it done or rejected.', 'invalid');
      const family = ctx.body?.family_id ? uuidOr400(ctx.body.family_id, 'The family') : null;
      const r = await familyDeps.rpc('family_web_deletion_handle', {
        p_actor: ctx.actor.id, p_request: uuidOr400(ctx.params.id, 'The request'), p_status: status, p_note: textOr(ctx.body?.note, 300), p_family: family,
      });
      return ok({ success: true, family_deleted: r.family_deleted === true });
    },
  },
];

/** Leave notices and messages to families: Admins and Super Admins (no contact data here). */
export const familyNoticeRoutes: RouteDef[] = [
  {
    method: 'GET', path: '/api/family-notices', auth: 'staff',
    summary: 'Family notices: leave notices from families (open, or the last 90 days)',
    handler: async (ctx) => {
      const scope = ctx.query.get('scope') === 'recent' ? 'recent' : 'open';
      return ok({ success: true, ...body(await familyDeps.rpc('family_notices_staff', { p_actor: ctx.actor.id, p_scope: scope })) });
    },
  },
  {
    method: 'POST', path: '/api/family-notices/:id', auth: 'staff',
    summary: 'Family notices: mark a leave notice seen, or accept / decline it with a reply (the family gets an alert)',
    handler: async (ctx) => {
      const action = ctx.body?.action;
      if (action !== 'seen' && action !== 'accept' && action !== 'decline') throw new HttpError(400, 'Mark it seen, accept or decline.', 'invalid');
      const r = await familyDeps.rpc('family_notice_answer', { p_actor: ctx.actor.id, p_notice: uuidOr400(ctx.params.id, 'The notice'), p_action: action, p_reply: textOr(ctx.body?.reply, 300) });
      return ok({ success: true, ...body(r) });
    },
  },
  {
    method: 'POST', path: '/api/family-messages', auth: 'staff',
    summary: 'Family notices: a message to every family that uses the app (an alert each; a push where it can go)',
    handler: async (ctx) => {
      const title = textOr(ctx.body?.title, 120) || '';
      const text = textOr(ctx.body?.body, 500) || '';
      if (title.length < 3 || !text) throw new HttpError(400, 'A title and a message are needed.', 'invalid');
      const r = await familyDeps.rpc('family_message_send', { p_actor: ctx.actor.id, p_title: title, p_body: text,
        p_key: uuidOr400(ctx.body?.key, 'The message key') });
      return ok({ success: true, families: Number(r.families) || 0 });
    },
  },
];

export const familyRoutes: RouteDef[] = [...familyAppRoutes, ...familyAdminRoutes, ...familyNoticeRoutes];

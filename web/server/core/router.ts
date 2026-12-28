/**
 * Route registry. Every route DECLARES its guard; the dispatcher enforces it before the handler runs:
 *
 *   auth: 'public'      no sign-in (health/config only)
 *         'user'        any active account (coach, admin, super admin)
 *         'staff'       Admin or Super Admin
 *         'approver'    an attendance approver: every Super Admin, and the Admins a Super Admin chose (Group G)
 *         'super_admin' Super Admin only
 *         'family'      the family app: a family access token, never a staff sign-in — no account is looked up; each
 *                       family database function checks the token's session
 *   page: 'contacts' | 'records' | 'fees' | 'settings'
 *         → requirePageAccess(page): role check, then (if that page's lock is ON) a valid unlock
 *           session for THIS user + THIS page, else 423 with no data.
 *   pageIf: the same check, only for the requests it matches (a route that is a settings API for some paths only,
 *           e.g. the engine proxy's rule settings). Enforced here, before the handler, like `page`.
 *
 * scripts/test-security.ts and server/router.test.ts check the registry itself (e.g. every route that
 * touches a sensitive module declares its page), so a forgotten guard fails the tests.
 */
import { createHash, randomUUID } from 'node:crypto';
import { ApiRequest, ApiResponse, HttpError, parseCookies, parseQuery } from './http';
import type { Actor } from './actor';
import { forgetActors, isStaff } from './actor';
import type { LockKey } from './locks';
import { rateLimit, limitFor, FAMILY_SIGN_IN, FAMILY_APP_PATH, FAMILY_PER_ADDRESS, FAMILY_PER_DEVICE } from '../security';
import { isFamilyAuthorization } from '../family/tokens';
import { familyError } from '../family/errors';

/** Requests that change an account, its role or coaching, or the approver choice: cached identities are dropped. */
// …and the Super Admin purges (a deleted coach's cached login must stop working at once, not after 30 s)
const ACCOUNT_CHANGE = /^\/api\/(admin\/users|force-delete\/(accounts|pages)\/|admin\/data\/clear-all$|account\/|attendance\/approvers)/;

export type AuthLevel = 'public' | 'user' | 'staff' | 'approver' | 'super_admin' | 'family';

export interface RouteContext {
  req: ApiRequest;
  actor: Actor;
  params: Record<string, string>;
  query: URLSearchParams;
  body: any;
  cookies: Record<string, string>;
  /** Set-Cookie headers a handler or the lock guard wants to send. */
  setCookies: string[];
}

export interface RouteDef {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  path: string;
  auth: AuthLevel;
  page?: LockKey;
  /** A page lock that applies only to the requests `when` matches (`note` says which, for the permission matrix). */
  pageIf?: { page: LockKey; when: (ctx: RouteContext) => boolean; note: string };
  /** Short description used in the generated permission matrix (docs/SECURITY_MATRIX.md). */
  summary: string;
  handler: (ctx: RouteContext) => Promise<ApiResponse>;
}

export interface Guards {
  resolveActor: (authorization?: string | null) => Promise<Actor>;
  requirePageAccess: (ctx: RouteContext, page: LockKey) => Promise<void>;
  /** Audit page (R12b): a refused change (403 / 409 / 422 / 423 on a non-GET route) is logged with its reason. */
  onRefused?: (route: RouteDef, ctx: RouteContext, err: HttpError) => Promise<void>;
}

interface Compiled extends RouteDef {
  re: RegExp;
  keys: string[];
}

export class Router {
  private routes: Compiled[] = [];
  constructor(private guards: Guards) {}

  add(...defs: RouteDef[]) {
    for (const d of defs) {
      const keys: string[] = [];
      const re = new RegExp(
        '^' +
          d.path
            .replace(/\/+$/, '')
            .replace(/:([A-Za-z_]+)/g, (_m, k) => {
              keys.push(k);
              return '([^/]+)';
            })
            .replace(/\/\*$/, () => {
              keys.push('splat');
              return '/(.+)';
            }) +
          '$'
      );
      this.routes.push({ ...d, re, keys });
    }
    return this;
  }

  list(): RouteDef[] {
    return this.routes.map(({ re: _re, keys: _keys, ...d }) => d);
  }

  async handle(req: ApiRequest): Promise<ApiResponse> {
    const method = req.method.toUpperCase();
    const path = req.path.replace(/\/+$/, '') || '/';

    if (req.clientIp) {
      // The family app's two sign-in steps (code, OTP) have their own, smaller bucket (security.ts limitFor); everything
      // else of the app (refresh / sign-out carry a 256-bit secret, nothing to guess) counts per device and per address
      const family = FAMILY_APP_PATH.test(path) && !FAMILY_SIGN_IN.test(path);
      const group = /^\/api\/(admin|account|locks|security)\//.test(path) ? 'sensitive' : family ? 'family' : FAMILY_SIGN_IN.test(path) ? 'family_auth' : 'general';
      const device = family && isFamilyAuthorization(req.authorization) ? createHash('sha256').update(String(req.authorization)).digest('base64url') : null;
      const wait = Math.max(rateLimit(`${req.clientIp}:${group}`, family ? FAMILY_PER_ADDRESS : limitFor(path), 60_000),
        device ? rateLimit(`family-device:${device}`, FAMILY_PER_DEVICE, 60_000) : 0);
      // A machine code and Retry-After, so an app can wait before trying again
      if (wait > 0) return { status: 429, headers: { 'Retry-After': String(wait) }, body: { success: false, error: `Too many requests. Try again in ${wait} seconds.`, code: 'rate_limited' } };
    }

    let matchedPath = false;
    for (const r of this.routes) {
      const m = path.match(r.re);
      if (!m) continue;
      matchedPath = true;
      if (r.method !== method) continue;
      const params: Record<string, string> = {};
      r.keys.forEach((k, i) => {
        try {
          params[k] = decodeURIComponent(m[i + 1]);
        } catch {
          params[k] = m[i + 1];
        }
      });
      return this.run(r, req, params);
    }
    return {
      status: matchedPath ? 405 : 404,
      body: { success: false, error: matchedPath ? 'Method not allowed.' : 'Not found.' },
    };
  }

  private async run(r: Compiled, req: ApiRequest, params: Record<string, string>): Promise<ApiResponse> {
    const ctx: RouteContext = {
      req,
      actor: null as unknown as Actor,
      params,
      query: parseQuery(req.query),
      body: req.body ?? {},
      cookies: parseCookies(req.cookie),
      setCookies: [],
    };
    try {
      // The family app: a family access token (its session is checked by the family database function); a staff sign-in is
      // refused here, and a family token never reaches resolveActor from this level
      if (r.auth === 'family') {
        if (!isFamilyAuthorization(req.authorization)) throw new HttpError(401, 'Please sign in again.', 'session_expired');
      } else if (r.auth !== 'public') {
        ctx.actor = await this.guards.resolveActor(req.authorization);
        if (r.auth === 'staff' && !isStaff(ctx.actor)) throw new HttpError(403, 'Admins only.', 'forbidden');
        if (r.auth === 'approver' && !(isStaff(ctx.actor) && ctx.actor.canApprove)) {
          throw new HttpError(403, 'Only the chosen attendance approvers can do this. Ask a Super Admin.', 'not_approver');
        }
        if (r.auth === 'super_admin' && ctx.actor.role !== 'super_admin') throw new HttpError(403, 'Super Admin only.', 'forbidden');
        if (r.page) await this.guards.requirePageAccess(ctx, r.page);
        else if (r.pageIf && r.pageIf.when(ctx)) await this.guards.requirePageAccess(ctx, r.pageIf.page);
      }
      const res = await r.handler(ctx);
      if (r.method !== 'GET' && ACCOUNT_CHANGE.test(r.path)) forgetActors();
      return withCookies(res, ctx.setCookies);
    } catch (err: any) {
      if (r.path.startsWith('/api/family/v1/')) err = familyError(err);   // the family app's error words
      if (err instanceof HttpError) {
        if (this.guards.onRefused && ctx.actor && r.method !== 'GET' && [403, 409, 422, 423].includes(err.status)) {
          await this.guards.onRefused(r, ctx, err).catch(() => undefined);
        }
        return withCookies(
          { status: err.status, body: { success: false, error: err.message, ...(err.code ? { code: err.code } : {}), ...(err.details ? { details: err.details } : {}) } },
          ctx.setCookies
        );
      }
      const ref = randomUUID().slice(0, 8);
      console.error(`[api] unexpected error ref=${ref} ${r.method} ${r.path}:`, err);
      return { status: 500, body: { success: false, error: `Something went wrong. Reference: ${ref}`, ref } };
    }
  }
}

function withCookies(res: ApiResponse, cookies: string[]): ApiResponse {
  if (!cookies.length) return res;
  const existing = res.headers?.['Set-Cookie'];
  const all = [...(Array.isArray(existing) ? existing : existing ? [existing] : []), ...cookies];
  return { ...res, headers: { ...(res.headers || {}), 'Set-Cookie': all } };
}

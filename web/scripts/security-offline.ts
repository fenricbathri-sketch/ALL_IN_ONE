/**
 * Offline security tests — run without any database or keys.
 *
 * They exercise the REAL route registry (server/routes) through the REAL dispatcher and guards, with a
 * stubbed sign-in (actor per test token) and an in-memory lock store. Handlers are replaced by spies, so
 * a test fails if a refused request would ever reach a handler (i.e. read data).
 *
 * The live tests in scripts/test-security.ts additionally prove the same rules against Supabase (RLS,
 * SECURITY DEFINER functions, transactions) once the project keys exist.
 */
import { Router, RouteDef } from '../server/core/router';
import { HttpError } from '../server/core/http';
import type { Actor } from '../server/core/actor';
import { LockKey, LOCK_KEYS, makeRequirePageAccess, cookieName, hashToken } from '../server/core/locks';
import { buildRoutes } from '../server/routes';

let failures = 0;
let passes = 0;
export function check(name: string, condition: boolean, detail = '') {
  if (condition) {
    passes++;
    console.log(`  ✓ ${name}`);
  } else {
    failures++;
    console.log(`  ✗ ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

const ACTORS: Record<string, Actor> = {
  coach: { id: '00000000-0000-4000-8000-000000000001', role: 'coach', username: 'coach1', fullName: 'Coach One', email: 'c@x.invalid', isCoach: true, canApprove: false },
  admin: { id: '00000000-0000-4000-8000-000000000002', role: 'admin', username: 'admin1', fullName: 'Admin One', email: 'a@x.invalid', isCoach: false, canApprove: false },
  super: { id: '00000000-0000-4000-8000-000000000003', role: 'super_admin', username: 'super1', fullName: 'Super One', email: 's@x.invalid', isCoach: false, canApprove: true },
  // Group G: an Admin + Coach a Super Admin chose as an attendance approver
  approver: { id: '00000000-0000-4000-8000-000000000004', role: 'admin', username: 'admin2', fullName: 'Admin Two', email: 'b@x.invalid', isCoach: true, canApprove: true },
};

/**
 * The only writes a coach-only account may make (Q56): its own attendance requests (Finish class, withdraw), its own
 * class log ↔ students, its own profile and password, and ending its own unlock sessions at sign-out.
 */
const COACH_OWN_WORK = new Set([
  'POST /api/attendance/finish',
  'POST /api/attendance/requests/:id/withdraw',
  'PUT /api/class-logs/:id/students',
  'PATCH /api/account/profile',
  'POST /api/account/password',
  'PUT /api/account/display',           // own text size and font (2026-12-03): only the caller's own row, audited
  'PUT /api/account/availability',      // own teaching hours (2026-12-04): only the caller's own coach_scheduling row, checked, audited
  'POST /api/locks/revoke-all',
  'PUT /api/notes/me',                  // own private note (2026-12-12): saved AS the caller (auth.uid()), no user id from the browser
]);

/** The family app's sign-in before a family token exists (rate-limited; the database throttles failed codes and OTPs and
 *  keeps only HMACs), the web deletion form's two, and the signed picture address (an <img> sends no token;
 *  server/family/pictures.ts). Every other family route is login level 'family'. */
const FAMILY_PUBLIC = ['GET /api/family/v1/meta', 'POST /api/family/v1/auth/start', 'POST /api/family/v1/auth/verify',
  'POST /api/family/v1/auth/refresh', 'POST /api/family/v1/auth/logout',
  'GET /api/family/v1/public-academies', 'POST /api/family/v1/account/web-deletion-request',
  'GET /api/family/v1/pictures/:token'];

/** In-memory lock store: lock ON for every page; one valid session token per (user, page). */
function memoryLocks() {
  const enabled: Record<LockKey, boolean> = { contacts: true, records: true, fees: true, settings: true };
  const sessions = new Map<string, string>(); // `${user}:${page}` -> tokenHash
  return {
    enabled,
    grant(user: string, page: LockKey, token: string) {
      sessions.set(`${user}:${page}`, hashToken(token));
    },
    store: {
      async check(userId: string, page: LockKey, tokenHash: string | null) {
        if (!enabled[page]) return 'open' as const;
        return tokenHash && sessions.get(`${userId}:${page}`) === tokenHash ? ('ok' as const) : ('locked' as const);
      },
    },
  };
}

function buildSpyRouter(locks: ReturnType<typeof memoryLocks>) {
  const calls: string[] = [];
  const routes = buildRoutes().map<RouteDef>((r) => ({
    ...r,
    handler: async () => {
      calls.push(`${r.method} ${r.path}`);
      return { status: 200, body: { success: true, secret: 'DATA' } };
    },
  }));
  const router = new Router({
    resolveActor: async (auth) => {
      const t = (auth || '').replace(/^Bearer\s+/i, '');
      const a = ACTORS[t];
      if (!a) throw new HttpError(401, 'Not signed in.');
      return a;
    },
    requirePageAccess: makeRequirePageAccess(locks.store),
  });
  router.add(...routes);
  return { router, calls, routes };
}

/** Concrete URL for a route pattern (":id" → a UUID, ":page" → a real lock key, …). */
function sampleUrl(path: string, page?: LockKey) {
  return path
    .replace(':page', page || 'contacts')
    .replace(/:([A-Za-z_]+)/g, (_m, k) => (/(month)$/i.test(k) ? '2026-11' : /(date)$/i.test(k) ? '2026-11-15' : /(tab|kind|format)$/i.test(k) ? 'x' : '00000000-0000-4000-8000-0000000000aa'));
}

export async function runOfflineSecurityTests(): Promise<{ failures: number; passes: number }> {
  console.log('\n── Offline: route registry ──');
  const all = buildRoutes();
  const publicRoutes = all.filter((r) => r.auth === 'public').map((r) => r.path);
  // /api/branding (+ /logo): the sign-in page shows the academy name, accent and logo before anyone signs in (fix plan step 4)
  const allowedPublic = new Set(['/api/health', '/api/config-status', '/api/supabase/status', '/api/branding', '/api/branding/logo',
    ...FAMILY_PUBLIC.map((k) => k.split(' ')[1])]);
  check('Only health/config/branding and family-app sign-in routes are public', publicRoutes.every((p) => allowedPublic.has(p)), publicRoutes.filter((p) => !allowedPublic.has(p)).join(', '));
  {
    // The family app: /api/family/v1 is family-token only (or the public list above); the academy's side is staff behind
    // the Contacts PIN (guardian phones / e-mails), its settings Super Admin behind the Settings PIN
    const names = (rs: RouteDef[]) => rs.map((r) => `${r.method} ${r.path} ${r.auth} page=${r.page}`).join(', ');
    const fam = all.filter((r) => r.path.startsWith('/api/family/v1/'));
    const famPublic = fam.filter((r) => r.auth === 'public').map((r) => `${r.method} ${r.path}`).sort();
    check('Family app: every /api/family/v1 route takes a family token, except exactly its sign-in, web deletion and signed picture routes',
      fam.length === 27 && fam.every((r) => (r.auth === 'family' || r.auth === 'public') && !r.page && !r.pageIf)
        && famPublic.join('|') === [...FAMILY_PUBLIC].sort().join('|'), famPublic.join(', '));
    check('Family app: no route outside /api/family/v1 takes a family token', all.every((r) => r.auth !== 'family' || r.path.startsWith('/api/family/v1/')));
    const famAdmin = all.filter((r) => r.path.startsWith('/api/family-app'));
    check('Family app, the academy\'s side: staff behind the Contacts PIN; web deletion requests Super Admin; the settings Super Admin behind the Settings PIN',
      famAdmin.length === 13 && famAdmin.every((r) => (r.path === '/api/family-app/settings' ? r.auth === 'super_admin' && r.page === 'settings'
        : r.auth === (r.path.startsWith('/api/family-app/web-deletions') ? 'super_admin' : 'staff') && r.page === 'contacts')), names(famAdmin));
    const open = all.filter((r) => /^\/api\/(academy-achievements|family-notices|family-messages)(\/|$)/.test(r.path));
    check('Academy achievements, family notices and messages: Admins and Super Admins, no lock (no contact data, no evidence in them)',
      open.length === 12 && open.every((r) => r.auth === 'staff' && !r.page && !r.pageIf), names(open));
  }
  {
    const br = all.find((r) => r.path === '/api/branding');
    const res: any = br ? await br.handler({ body: undefined, query: {}, params: {} } as any) : null;
    const keys = Object.keys(res?.body ?? res ?? {}).filter((k) => k !== 'success').sort();
    check('GET /api/branding answers the academy name, accent and logo address only', br?.method === 'GET' && keys.join(',') === 'academy_name,accent,logo', keys.join(','));
    const lg = all.find((r) => r.path === '/api/branding/logo');
    check('GET /api/branding/logo is read-only (GET) and the logo is written only by staff behind the Settings lock',
      lg?.method === 'GET' && all.filter((r) => r.path === '/api/settings/logo').every((r) => r.auth === 'staff' && r.page === 'settings')
        && all.filter((r) => r.path === '/api/settings/logo').length === 2, '');
  }

  const sensitivePrefixes: Record<LockKey, RegExp> = {
    contacts: /^\/api\/contacts(\/|$)/,
    records: /^\/api\/records(\/|$)/,
    fees: /^\/api\/fees(\/|$)/,
    settings: /^\/api\/settings(\/|$)/,
  };
  for (const page of LOCK_KEYS) {
    const rs = all.filter((r) => sensitivePrefixes[page].test(r.path));
    check(`Every /api/${page === 'records' ? 'records' : page} route declares page lock "${page}"`, rs.length > 0 && rs.every((r) => r.page === page && r.auth !== 'public' && r.auth !== 'user'), rs.filter((r) => r.page !== page).map((r) => `${r.method} ${r.path}`).join(', '));
  }

  // Group K, K3 (10 CQ1): Tournament Age Segregation shows dates of birth — staff only, behind the Contacts lock, read-only
  const ages = all.filter((r) => r.path === '/api/contacts/age-segregation');
  check('Tournament Age Segregation is staff only, behind the Contacts PIN, read-only', ages.length === 1 && ages[0].method === 'GET' && ages[0].auth === 'staff' && ages[0].page === 'contacts');
  // My notes (2026-12-12): exactly one read and one write, both for the caller's own note only — no route takes a person
  const notes = all.filter((r) => r.path.startsWith('/api/notes'));
  check('My notes: only GET / PUT /api/notes/me, any signed-in role, no other note route (nobody reads another person\'s note)',
    notes.length === 2 && notes.every((r) => r.path === '/api/notes/me' && r.auth === 'user' && !r.page) && notes.some((r) => r.method === 'GET') && notes.some((r) => r.method === 'PUT'));
  // Dashboard links (2026-12-12): everyone reads; only Admins / Super Admins write
  const links = all.filter((r) => r.path.startsWith('/api/dashboard-links'));
  check('Dashboard links: read by any signed-in role, set / removed by Admins and Super Admins only',
    links.length === 3 && links.every((r) => (r.method === 'GET' ? r.auth === 'user' : r.auth === 'staff')));

  // Group G (requirement 16): every Settings API needs the Settings PIN when that lock is ON — Users (accounts), Security
  // (except the two e-mailed links), Academy Configuration changes and history, Engine rules (trainer priority), export.
  const SETTINGS_APIS: [string, RegExp][] = [
    ['*', /^\/api\/admin\//],
    ['*', /^\/api\/security\/(overview|locks\/|recovery-email$)/],
    ['POST', /^\/api\/academy-config\/preview$/],
    ['PUT', /^\/api\/academy-config$/],
    ['GET', /^\/api\/academy-config\/(versions(\/[^/]+)?|engine-rules)$/],
    ['POST', /^\/api\/academy-config\/(levels|batch-types)\/[^/]+\/delete$/],
    ['*', /^\/api\/academy-config\/id-start$/],
    ['*', /^\/api\/academy-setup$/],
    ['PUT', /^\/api\/coach-priority\//],
  ];
  const settingsApis = all.filter((r) => SETTINGS_APIS.some(([m, re]) => (m === '*' || m === r.method) && re.test(r.path)));
  check(`Every Settings API declares page lock "settings" (${settingsApis.length} routes)`, settingsApis.length >= 12 && settingsApis.every((r) => r.page === 'settings'), settingsApis.filter((r) => r.page !== 'settings').map((r) => `${r.method} ${r.path}`).join(', '));
  // Dynamic academy (Part 9): a Coach is refused on every configuration route
  const configRoutes = all.filter((r) => /^\/api\/academy-(config|setup)/.test(r.path));
  check(`No configuration route is open to a Coach (${configRoutes.length} routes)`, configRoutes.length >= 8 && configRoutes.every((r) => r.auth === 'staff' || r.auth === 'super_admin'),
    configRoutes.filter((r) => r.auth !== 'staff' && r.auth !== 'super_admin').map((r) => `${r.method} ${r.path}`).join(', '));
  // Force delete (owner 2026-12-04): Super Admin only on every route; the Force delete PIN itself is changed behind the Settings lock
  const force = all.filter((r) => r.path.startsWith('/api/force-delete/'));
  check(`Every Force delete route is Super Admin only (${force.length} routes)`, force.length >= 7 && force.every((r) => r.auth === 'super_admin'), force.filter((r) => r.auth !== 'super_admin').map((r) => `${r.method} ${r.path}`).join(', '));
  // Setup wizard (dynamic academy, step 8): it replaces the whole configuration — Super Admin only, behind the Settings PIN
  const setup = all.filter((r) => r.path.startsWith('/api/academy-setup'));
  check('The setup wizard is Super Admin only and Settings-locked', setup.length === 2 && setup.every((r) => r.auth === 'super_admin' && r.page === 'settings'));
  // Student delete that can be undone (Part A5, owner 2026-12-13): Super Admin only, like the delete it replaced
  const trash = all.filter((r) => r.path.startsWith('/api/student-trash'));
  check(`Student delete / restore routes are Super Admin only (${trash.length} routes)`, trash.length === 3 && trash.every((r) => r.auth === 'super_admin'), trash.filter((r) => r.auth !== 'super_admin').map((r) => `${r.method} ${r.path}`).join(', '));
  // Coach Priority Table (Part B2 §5, owner decision 6): staff only (a Coach is refused) and behind the Settings PIN (an
  // Admin without the PIN is refused), like the editor it replaced
  const prio = all.filter((r) => r.path.startsWith('/api/coach-priority') || r.path === '/api/coaches/:id/tier' || r.path === '/api/coaches/:id/depart');
  check(`Coach priority routes are staff only and Settings-locked (${prio.length} routes)`, prio.length === 5 && prio.every((r) => r.auth === 'staff' && r.page === 'settings'), prio.filter((r) => r.auth !== 'staff' || r.page !== 'settings').map((r) => `${r.method} ${r.path}`).join(', '));
  check('Changing the Force delete PIN needs the Settings PIN when that lock is ON', force.some((r) => r.method === 'PUT' && r.path === '/api/force-delete/pin' && r.page === 'settings'));
  const emailed = all.filter((r) => /^\/api\/security\/(recover|recovery-email\/verify)$/.test(r.path));
  check('The e-mailed recovery links work while Settings is locked (a forgotten Settings PIN can be reset)', emailed.length === 2 && emailed.every((r) => !r.page && r.auth === 'super_admin'));
  // Handover (owner 2026-12-04): the owner's Forgot-PIN links and login-ID change are Super Admin routes (the database accepts
  // only the owner), and the links work while Settings is locked — like the page-PIN links
  const ownerPin = all.filter((r) => /^\/api\/security\/owner-pin\/:kind\/(forgot|reset)$/.test(r.path));
  check('The owner’s Forgot-PIN links are Super Admin only and work while Settings is locked', ownerPin.length === 2 && ownerPin.every((r) => r.auth === 'super_admin' && !r.page));
  const loginId = all.find((r) => r.method === 'POST' && r.path === '/api/account/login-id');
  check('Changing the owner’s login ID is a Super Admin route (owner checked in the database)', loginId?.auth === 'super_admin');
  const proxy = all.filter((r) => r.path === '/api/schedule/engine/*');
  check('The engine proxy guards its Settings paths with the Settings lock', proxy.length === 5 && proxy.every((r) => r.pageIf?.page === 'settings'));

  // Q56: a coach-only account writes nothing except its own work — a new write route open to coaches fails here.
  const coachWrites = all.filter((r) => r.method !== 'GET' && (r.auth === 'user' || r.auth === 'public')
    && !FAMILY_PUBLIC.includes(`${r.method} ${r.path}`));   // the family app's sign-in (no account at all)
  check(`Coaches can reach only their own-work writes (${COACH_OWN_WORK.size})`, coachWrites.every((r) => COACH_OWN_WORK.has(`${r.method} ${r.path}`)) && coachWrites.length === COACH_OWN_WORK.size,
    coachWrites.filter((r) => !COACH_OWN_WORK.has(`${r.method} ${r.path}`)).map((r) => `${r.method} ${r.path}`).join(', '));

  // Q58–Q59: approving, rejecting, approve-matching, direct entry, reversal and correction are for approvers only
  const APPROVER_ONLY = [/^\/api\/attendance\/requests\/:id\/review$/, /^\/api\/attendance\/requests\/approve-matching$/, /^\/api\/attendance\/direct$/,
    /^\/api\/attendance\/records\/:id\/(reverse|correct)$/];
  const approverRoutes = all.filter((r) => APPROVER_ONLY.some((re) => re.test(r.path)));
  check('Attendance review routes are declared approver-only', approverRoutes.length === 5 && approverRoutes.every((r) => r.auth === 'approver'), approverRoutes.filter((r) => r.auth !== 'approver').map((r) => r.path).join(', '));
  const chooser = all.find((r) => r.method === 'PUT' && r.path === '/api/attendance/approvers');
  check('Only a Super Admin chooses the approvers', chooser?.auth === 'super_admin');
  const lockAdmin = all.filter((r) => /^\/api\/security\//.test(r.path));
  check('Every /api/security route is Super Admin only', lockAdmin.every((r) => r.auth === 'super_admin'), lockAdmin.filter((r) => r.auth !== 'super_admin').map((r) => r.path).join(', '));
  // Group I, I1: the lock-after-leaving timer changes only by a Super Admin behind the Settings PIN; the heartbeat that
  // keeps a shown page open is staff only (a coach or a signed-out browser can never keep a session alive)
  const timer = all.filter((r) => r.path === '/api/security/locks/:page/timer');
  check('The page-lock timer is Super Admin only, behind the Settings PIN', timer.length === 1 && timer[0].method === 'PUT' && timer[0].auth === 'super_admin' && timer[0].page === 'settings');
  const presence = all.filter((r) => r.path === '/api/locks/:page/presence');
  check('The page-lock heartbeat is staff only', presence.length === 1 && presence[0].auth === 'staff' && !presence[0].page);
  // [method or '*', path pattern] that must never be reachable by a coach.
  const STAFF_ONLY: [string, RegExp][] = [
    ['*', /^\/api\/admin\//],
    ['*', /^\/api\/schedule\//],
    ['*', /^\/api\/planning\//],          // Capacity, what-if, hiring, months ahead (H7, H9 upgrade 3): Admins only (Q71)
    ['*', /^\/api\/compensation-requests(\/|$)/],   // Compensation Management (Group J): Admins only (09 CQ5)
    ['*', /^\/api\/action-center(\/|$)/],           // Action Center, its fixes and its tick box: Admins only
    ['*', /^\/api\/weekly-plan(\/|$)/],             // Absolute Weekly Schedule: Admins only (17, section 10)
    ['*', /^\/api\/vacant-batches(\/|$)/],          // Vacant Batch Management (Group J): Admins only (09 CQ5)
    ['*', /^\/api\/coach-attendance(\/|$)/],        // Coach Attendance & Performance (Group K): Admins only (10 CQ2)
    ['*', /^\/api\/handover(\/|$)/],                // Coach break handover (BREAK_HANDOVER Parts 3–5): Admins only — class lists carry student names
    ['*', /^\/api\/(family-app|family-notices|family-messages|academy-achievements)(\/|$)/],   // The family app's staff side: Admins only
    ['*', /^\/api\/sessions$/],
    ['*', /^\/api\/students\/[^/]+\//],
    ['*', /^\/api\/attendance\/requests\/[^/]+\/review$/],
    ['*', /^\/api\/attendance\/requests\/approve-matching$/],
    ['*', /^\/api\/attendance\/(direct|records\/|history|approvers)/],
    ['PUT', /^\/api\/attendance\/quota$/],
    ['*', /^\/api\/(audit|nav-counts|month-end|today\/staff)/],
    ['PUT', /^\/api\/settings\//],
    ['POST', /^\/api\/settings\//],
  ];
  // Group I, I3a (owner 2026-11-23, CLAUDE.md rule 5): the ONE coach-reachable student route is the academic profile,
  // read-only, built by a database function with a fixed column list (no contact, fee, note or evidence data).
  const COACH_SAFE = new Set(['GET /api/students/:id/academic', 'GET /api/students/:id/timeline']);
  const staffRoutes = all.filter((r) => !COACH_SAFE.has(`${r.method} ${r.path}`) && STAFF_ONLY.some(([m, re]) => (m === '*' || m === r.method) && re.test(r.path)));
  const academic = all.filter((r) => r.path === '/api/students/:id/academic' || r.path === '/api/students/:id/timeline');
  check('The coach-safe academic profile and its timeline are the only coach routes under /api/students, read-only, no page lock', academic.length === 2 && academic.every((r) => r.method === 'GET' && r.auth === 'user' && !r.page && !r.pageIf));
  check('Admin-only modules are declared staff (or stricter)', staffRoutes.every((r) => r.auth === 'staff' || r.auth === 'approver' || r.auth === 'super_admin'), staffRoutes.filter((r) => r.auth === 'user' || r.auth === 'public').map((r) => `${r.method} ${r.path}`).join(', '));

  console.log('\n── Offline: guards (handlers replaced by spies) ──');
  const locks = memoryLocks();
  const { router, calls } = buildSpyRouter(locks);
  const call = (method: string, path: string, who?: string, cookie?: string) =>
    router.handle({ method, path, authorization: who ? `Bearer ${who}` : null, cookie: cookie || null, body: {} });

  // 1. No token → 401 everywhere except public.
  let anonLeaks = 0;
  for (const r of all.filter((x) => x.auth !== 'public')) {
    const res = await call(r.method, sampleUrl(r.path), undefined);
    if (res.status !== 401 || JSON.stringify(res.body).includes('DATA')) anonLeaks++;
  }
  check('Signed-out requests are refused (401) on every protected route', anonLeaks === 0, `${anonLeaks} routes answered without sign-in`);

  // 1b. The family app and the staff side never open each other: a staff sign-in on a family route, a family token on a staff route.
  {
    const familyToken = `fa_${'A'.repeat(43)}`;
    const leaks: string[] = [];
    let tried = 0;
    for (const r of all) {
      for (const who of r.auth === 'family' ? ['coach', 'admin', 'super', 'approver', `fr_${'A'.repeat(43)}`] : r.auth === 'public' ? [] : [familyToken]) {
        tried++;
        const res = await call(r.method, sampleUrl(r.path, r.page), who);
        if (res.status !== 401 || JSON.stringify(res.body).includes('DATA')) leaks.push(`${who} ${r.method} ${r.path} → ${res.status}`);
      }
    }
    check(`A staff sign-in opens no family route, a family token no staff route (${tried} tries)`, tried > 0 && leaks.length === 0, leaks.slice(0, 10).join('; '));
    const opened = await call('GET', '/api/family/v1/me', familyToken);
    check('…and a family token does open its own routes (the handler asks the database about its session)', opened.status === 200);
  }

  // 2. Coach → 403 on staff / approver / super_admin / page routes.
  const coachBlocked = all.filter((r) => r.auth === 'staff' || r.auth === 'approver' || r.auth === 'super_admin' || r.page);
  let coachLeaks: string[] = [];
  for (const r of coachBlocked) {
    const res = await call(r.method, sampleUrl(r.path, r.page), 'coach');
    if (res.status !== 403 || JSON.stringify(res.body).includes('DATA')) coachLeaks.push(`${r.method} ${r.path} → ${res.status}`);
  }
  check(`Coach is refused (403, no data) on all ${coachBlocked.length} admin / locked routes`, coachLeaks.length === 0, coachLeaks.slice(0, 5).join('; '));
  // Class kind (owner 2026-12-23, docs/features/15): coaches never make a class by hand, a tournament, or the override across levels
  for (const [m, p] of [['POST', '/api/schedule/engine/schedule/exception/validate'], ['POST', '/api/schedule/engine/schedule/exception/apply'],
                        ['POST', '/api/schedule/engine/exceptions/apply-many'], ['POST', '/api/tournaments/plan'], ['POST', '/api/tournaments/preview'],
                        // §7 (2026-12-24): who has the fewest classes, and the rule check whose "information" carries an admin's reason (also its Excel)
                        ['GET', '/api/schedule/engine/tournaments/coaches?date=2030-03-05&start_time=18:00'], ['GET', '/api/schedule/engine/schedule/SCH_1/validate?month=2030-03'],
                        ['GET', '/api/schedule/engine/schedule/SCH_1/export-monthly-excel?month=2030-03']] as const) {
    const res = await call(m, p, 'coach');
    check(`${m} ${p}: a Coach is refused (403, no data): no class kind choice, no tournament, no override`, res.status === 403 && !JSON.stringify(res.body).includes('DATA'));
  }

  // 3. Admin → 403 on super-admin routes.
  const superOnly = all.filter((r) => r.auth === 'super_admin');
  const adminLeaks = [];
  for (const r of superOnly) {
    const res = await call(r.method, sampleUrl(r.path), 'admin');
    if (res.status !== 403 || JSON.stringify(res.body).includes('DATA')) adminLeaks.push(`${r.method} ${r.path} → ${res.status}`);
  }
  check(`Admin is refused (403) on all ${superOnly.length} Super-Admin routes (locks, PINs, recovery)`, adminLeaks.length === 0, adminLeaks.join('; '));

  // 4. Locked pages: no unlock → 423 with no data, for admin AND super admin (a Super-Admin-only route stays 403 for an Admin).
  for (const page of LOCK_KEYS) {
    const rs = all.filter((r) => r.page === page);
    let leaks = 0;
    for (const who of ['admin', 'super']) {
      for (const r of rs) {
        const res = await call(r.method, sampleUrl(r.path, page), who);
        const expected = who === 'admin' && r.auth === 'super_admin' ? 403 : 423;
        if (res.status !== expected || JSON.stringify(res.body).includes('DATA')) leaks++;
      }
    }
    check(`${page}: lock ON + no unlock → 423 with no data on all ${rs.length} routes (Admin and Super Admin)`, leaks === 0 && rs.length > 0, `${leaks} leaks, ${rs.length} routes`);
  }

  // 4b. Group G: Settings paths of the engine proxy and the master-data upload are locked; the schedule itself is not.
  for (const [method, path, body, expected, label] of [
    ['POST', '/api/schedule/engine/engine/settings', {}, 423, 'Engine rules save'],
    ['GET', '/api/schedule/engine/engine/settings', {}, 423, 'Engine rules read'],
    ['POST', '/api/schedule/engine/master/clear-all', {}, 423, 'Clear all (Super Admin, Settings PIN too)'],
    ['POST', '/api/schedule/upload', { target: 'master' }, 423, 'Master data Excel upload'],
    ['POST', '/api/excel-start/questions/11111111-1111-4111-8111-111111111111', { answer: 'new', new_coach: true }, 423, 'An Excel question answered with a new coach account'],
  ] as const) {
    const res = await router.handle({ method, path, authorization: `Bearer ${label.startsWith('Clear') ? 'super' : 'admin'}`, cookie: null, body });
    check(`Settings lock ON → ${label} answers ${expected} with no data`, res.status === expected && !JSON.stringify(res.body).includes('DATA'), `got ${res.status}`);
  }
  const sched = await call('GET', '/api/schedule/engine/schedule/latest/active', 'admin');
  check('Settings lock ON → the schedule itself (engine proxy) still works without the PIN', sched.status === 200);
  const plan = await router.handle({ method: 'POST', path: '/api/schedule/upload', authorization: 'Bearer admin', cookie: null, body: { target: 'baseline' } });
  check('Settings lock ON → a month plan upload still works without the PIN', plan.status === 200);

  // 4c. Approvers (Q58–Q62): a plain Admin is refused, a chosen Admin and every Super Admin pass, a coach never.
  const review = all.find((r) => r.path === '/api/attendance/requests/:id/review')!;
  const r1 = await call('POST', sampleUrl(review.path), 'admin');
  check('An Admin who is not a chosen approver cannot review attendance (403, no data)', r1.status === 403 && !JSON.stringify(r1.body).includes('DATA'));
  const r2 = await call('POST', sampleUrl(review.path), 'approver');
  check('A chosen approver (Admin + Coach) reviews attendance', r2.status === 200);
  const r3 = await call('POST', sampleUrl(review.path), 'super');
  check('A Super Admin always reviews attendance', r3.status === 200);
  const r4 = await call('PUT', '/api/attendance/approvers', 'approver');
  check('An approver Admin cannot change the approver list (Super Admins only, Q62)', r4.status === 403);

  // 4d. Settings unlock opens Settings only, and only for its own user.
  locks.grant(ACTORS.admin.id, 'settings', 'tok-settings-admin');
  for (const who of ['coach', 'admin'] as const) {
    const r = await call('POST', '/api/academy-setup', who, `${cookieName('settings')}=tok-settings-admin`);
    check(`The setup wizard refuses ${who === 'coach' ? 'a Coach' : 'an Admin, also with the Settings PIN'}`, r.status === 403 && !JSON.stringify(r.body).includes('DATA'));
  }
  const okSettings = await call('PUT', '/api/academy-config', 'admin', `${cookieName('settings')}=tok-settings-admin`);
  check('Valid Settings unlock session (an Admin given the PIN, Q63) → Settings API answers', okSettings.status === 200);
  const crossFees = await call('GET', '/api/fees/grid', 'admin', `${cookieName('fees')}=tok-settings-admin; ${cookieName('settings')}=tok-settings-admin`);
  check('The Settings unlock does NOT open Fees', crossFees.status === 423);
  const superNoPin = await call('PUT', '/api/academy-config', 'super', `${cookieName('settings')}=tok-settings-admin`);
  check("Super Admins need the Settings PIN too (another user's session does not count)", superNoPin.status === 423);
  // Customizable levels (2026-12-22): Delete a removed level or a hidden batch type and the ID start of new student IDs — a Coach is refused (also with a
  // Settings session that is not theirs), and so is an Admin without the Settings PIN
  for (const [m, p] of [['POST', '/api/academy-config/levels/4/delete'], ['POST', '/api/academy-config/batch-types/G/delete'], ['GET', '/api/academy-config/id-start'], ['PUT', '/api/academy-config/id-start']] as const) {
    const coach = await call(m, p, 'coach', `${cookieName('settings')}=tok-settings-admin`);
    const noPin = await call(m, p, 'admin');
    check(`${m} ${p}: a Coach is refused (403) and an Admin without the Settings PIN (423)`, coach.status === 403 && noPin.status === 423 && !JSON.stringify(coach.body).includes('DATA'));
  }

  // 5. Correct session opens only its own page and only for its own user.
  locks.grant(ACTORS.admin.id, 'fees', 'tok-fees-admin');
  const feeRoute = all.find((r) => r.page === 'fees' && r.method === 'GET');
  const contactRoute = all.find((r) => r.page === 'contacts' && r.method === 'GET');
  if (feeRoute && contactRoute) {
    const okFees = await call('GET', sampleUrl(feeRoute.path, 'fees'), 'admin', `${cookieName('fees')}=tok-fees-admin`);
    check('Valid Fees unlock session → Fees data returned', okFees.status === 200);
    const crossPage = await call('GET', sampleUrl(contactRoute.path, 'contacts'), 'admin', `${cookieName('contacts')}=tok-fees-admin; ${cookieName('fees')}=tok-fees-admin`);
    check('Fees unlock does NOT open Contacts', crossPage.status === 423);
    const otherUser = await call('GET', sampleUrl(feeRoute.path, 'fees'), 'super', `${cookieName('fees')}=tok-fees-admin`);
    check("Another user's Fees cookie does not open Fees", otherUser.status === 423);
    const forged = await call('GET', sampleUrl(feeRoute.path, 'fees'), 'admin', `${cookieName('fees')}=guessed-token`);
    check('A guessed/forged unlock cookie is refused and cleared', forged.status === 423 && JSON.stringify(forged.headers || {}).includes('Max-Age=0'));
  } else {
    check('Fees and Contacts GET routes exist', false, 'missing routes');
  }

  // 6. Lock OFF → normal role permissions.
  locks.enabled.records = false;
  const recRoute = all.find((r) => r.page === 'records' && r.method === 'GET');
  if (recRoute) {
    const open = await call('GET', sampleUrl(recRoute.path, 'records'), 'admin');
    check('Lock OFF → Admin reaches Achievements without a PIN', open.status === 200);
    const coach = await call('GET', sampleUrl(recRoute.path, 'records'), 'coach');
    check('Lock OFF → Coach is still refused (403)', coach.status === 403);
  }

  // Exactly the requests above that were meant to succeed reached a handler (2 page-lock, 2 schedule, 2 approver,
  // 1 Settings, 1 family app); nothing refused did.
  check('No refused request ever reached a handler', calls.length === 8, `${calls.length} handler calls`);
  return { failures, passes };
}

// Run directly: `tsx scripts/security-offline.ts`
if (process.argv[1] && /security-offline\.ts$/.test(process.argv[1])) {
  runOfflineSecurityTests().then((r) => {
    console.log(`\nOffline security: ${r.passes} passed, ${r.failures} failed.`);
    process.exit(r.failures ? 1 : 0);
  });
}

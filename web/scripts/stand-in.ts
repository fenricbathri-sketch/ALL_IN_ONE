/**
 * Runs since 2026-12-30 (cycle 22): tried with the owner's sign-in, the student list and the Absolute Schedule.
 *
 * The whole app on this computer with a made-up academy, for looking at pages and for tests with two windows:
 *   npx tsx scripts/stand-in.ts [--students=50] [--port=3300] [--engine] [--watch: a changed page file shows at once]        stop: Ctrl+C, or open /__stop
 * It starts the real server (server.ts) and page against
 *   - an in-memory database with every migration (scripts/db/harness.ts), empty again after a stop
 *   - a small stand-in for Supabase (sign-in, tables, functions) and for the scheduling engine (only the search of the fixed week and its trial run)
 *   - with --engine also the real engine (../scheduler, Python) on the same made-up database, for everything else: batches, Break, building a month
 * Nothing real can be reached: every setting the server knows is overwritten here, and scripts/stand-in-guard.cjs keeps the app from
 * reading the .env file and refuses every connection that leaves this computer.
 *
 * Sign-in: zz_owner (Super Admin), zz_admin (Admin), zz_coach (Coach), any password of 8 characters or more.
 * After a new start the page says "No access" (the accounts are new too): press Sign out, then sign in again.
 * Switches (open the address in a browser; the port is the one after the app's):
 *   /__engine?is=ok | slow | fail | sleep       the next searches and trial runs: 4 s | 25 s, the first 10 waiting | end with an error | the engine does not answer
 *   /__engine?is=restart                        the engine has forgotten every task, and works normally again
 *   /__trial?is=ok | same | refused | unbuilt   the next trial runs: differences | none | the checks refuse the month | it was never built the old way
 *   /__settings?class_minutes=90&slot_step_minutes=90&monthly_quota=10&week_starts_on=6&tournaments=on     any of them
 *   /__types?add=6                              more batch types (for more than eight)
 *   /__class?start=09:00                        a class of today for zz_coach with three students, for Finish class (again with another time: one more)
 *   /__database?fail=on | off                   the next reads of the page end with an error
 *   /__stop                                     stops everything this program started
 * The app allows 120 requests a minute for each address: a browser script gives each window its own (header X-Forwarded-For, for example 10.0.0.2).
 */
import http from 'node:http';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { createTestDb } from './db/harness';
import { buildDemoData, DEMO_ASSIST_COACHES, DEMO_COACHES, demoCoachAvailability } from './demo/data';

const option = (name: string, usual: number) => Number(process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1] ?? usual);
const PORT = option('port', 3300), BACK = PORT + 1, COUNT = option('students', 50);
const REAL = process.argv.includes('--engine'), DB_PORT = PORT + 2, ENGINE_PORT = PORT + 3, ENGINE_TOKEN = 'stand-in-engine-token-0123456789';
const SERVICE = 'stand-in-service-key', ANON = 'stand-in-anon-key';
const q = (v: unknown) => `'${String(v).replaceAll("'", "''")}'`;
const id = (n: string) => `"${n.replaceAll('"', '""')}"`;

/** Only the reason: an error of the database carries its whole query, pages of made-up data. */
const give = (e: any) => { console.error(`[stand-in] ${e?.message ?? e}${e?.where ? ` (${e.where})` : ''}`); process.exit(1); };
process.on('uncaughtException', give);
process.on('unhandledRejection', give);

console.log('Making the database (about 15 seconds) …');
const t = await createTestDb();
// A date is sent as "2030-01-31", as Supabase does. As a time of day it made the Break form end in an empty page
t.db.parsers[1082] = (v) => v;
const rows = async <T = any>(sql: string): Promise<T[]> => (await t.db.query<T>(sql)).rows;

// ── The academy ──────────────────────────────────────────────────────────────

const owner = await t.createAccount({ role: 'super_admin', username: 'zz_owner', fullName: 'zz Owner' });
await t.createAccount({ role: 'admin', username: 'zz_admin', fullName: 'zz Admin' });
await t.createAccount({ role: 'coach', username: 'zz_coach', fullName: 'zz Coach' });
{
  const { students, batches } = buildDemoData();
  const each = Math.max(1, Math.round(COUNT / 10));
  const seen = new Map<number, number>();
  const some = students.filter((s) => { const n = (seen.get(s.level) ?? 0) + 1; seen.set(s.level, n); return n <= each; });
  const names = new Set(some.map((s) => s.name));
  const kept = batches.map((b) => ({ ...b, student_names: b.student_names.filter((n) => names.has(n)) })).filter((b) => b.student_names.length);
  const hours = demoCoachAvailability();
  const coaches = [];
  for (const [list, assist] of [[DEMO_COACHES, false], [DEMO_ASSIST_COACHES, true]] as const) {
    for (const c of list) coaches.push({ profile_id: await t.createAccount({ role: 'coach', username: c.username, fullName: c.name }), level: c.level, engine_key: c.name.toUpperCase(), ...hours, ...(assist ? { assist: true } : {}) });
  }
  // demo_seed takes only accounts marked as demo
  await rows(`update public.profiles set is_demo = true where id in (${coaches.map((c) => q(c.profile_id)).join(', ')})`);
  await t.service(`select public.demo_seed(${q(owner)}, ${q(JSON.stringify({ coaches, students: some, batches: kept, morning: { enabled: true, days: [0, 1, 2, 3, 4, 5] } }))}::jsonb)`);
}

// ── Supabase: tables and functions, as much of PostgREST as the app uses ─────

interface Link { name: string; child: string; childCols: string[]; parent: string; parentCols: string[]; one: boolean }
const links: Link[] = (await rows<any>(`
  select c.conname name, ch.relname child, pa.relname parent,
         (select json_agg(a.attname order by k.i) from unnest(c.conkey) with ordinality k(n, i) join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.n) child_cols,
         (select json_agg(a.attname order by k.i) from unnest(c.confkey) with ordinality k(n, i) join pg_attribute a on a.attrelid = c.confrelid and a.attnum = k.n) parent_cols,
         exists (select 1 from pg_index i where i.indrelid = c.conrelid and i.indisunique and i.indpred is null and i.indnkeyatts = cardinality(c.conkey)
                 and (select array_agg(x order by x) from unnest(i.indkey::int2[]) x) = (select array_agg(x order by x) from unnest(c.conkey) x)) one
  from pg_constraint c join pg_class ch on ch.oid = c.conrelid join pg_class pa on pa.oid = c.confrelid
  where c.contype = 'f' and ch.relnamespace = 'public'::regnamespace and pa.relnamespace = 'public'::regnamespace`))
  .map((r) => ({ name: r.name, child: r.child, parent: r.parent, childCols: r.child_cols, parentCols: r.parent_cols, one: r.one }));
const functions = (await rows<any>(`
  select p.proname name, p.proretset many, t.typname type, t.typtype kind, cl.relname returns_table,
         coalesce(p.proargnames, '{}') names, coalesce(p.proargmodes::text[], '{}') modes, p.pronargs count, p.pronargdefaults defaults,
         (select coalesce(json_agg(format_type(x, null) order by i), '[]') from unnest(p.proargtypes) with ordinality u(x, i)) types
  from pg_proc p join pg_type t on t.oid = p.prorettype left join pg_class cl on cl.oid = t.typrelid and cl.relkind in ('r', 'v')
  where p.pronamespace = 'public'::regnamespace and p.prokind = 'f'`))
  .map((f) => ({ ...f, args: (f.modes.length ? f.names.filter((_: string, i: number) => 'ib'.includes(f.modes[i])) : f.names).map((n: string, i: number) => ({ name: n, type: f.types[i] })) }));

/** Splits at commas that are not inside brackets or quotes. */
function parts(text: string): string[] {
  const out: string[] = [];
  let depth = 0, quoted = false, from = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"' && text[i - 1] !== '\\') quoted = !quoted;
    else if (!quoted && '({'.includes(c)) depth++;
    else if (!quoted && ')}'.includes(c)) depth--;
    else if (!quoted && c === ',' && depth === 0) { out.push(text.slice(from, i)); from = i + 1; }
  }
  return [...out, text.slice(from)].map((x) => x.trim()).filter(Boolean);
}
const bare = (v: string) => (/^".*"$/s.test(v) ? v.slice(1, -1).replace(/\\(.)/g, '$1') : v);
/** `a.b` or `settings->x->>y` */
const column = (alias: string, name: string): string => {
  const [first, ...steps] = name.split(/(->>?)/);
  let sql = `${alias}.${id(first)}`;
  for (let i = 0; i < steps.length; i += 2) sql += `${steps[i]}${q(steps[i + 1])}`;
  return sql;
};
function condition(alias: string, name: string, text: string): string {
  if (text.startsWith('not.')) return `not (${condition(alias, name, text.slice(4))})`;
  const dot = text.indexOf('.'), op = text.slice(0, dot), value = text.slice(dot + 1), col = column(alias, name);
  switch (op) {
    case 'eq': return `${col} = ${q(value)}`;
    case 'neq': return `${col} <> ${q(value)}`;
    case 'gt': return `${col} > ${q(value)}`;
    case 'gte': return `${col} >= ${q(value)}`;
    case 'lt': return `${col} < ${q(value)}`;
    case 'lte': return `${col} <= ${q(value)}`;
    case 'like': case 'ilike': return `${col}::text ${op} ${q(value.replaceAll('*', '%'))}`;
    case 'is': return `${col} is ${/^(null|true|false|unknown)$/.test(value) ? value : 'null'}`;
    case 'in': { const list = parts(value.slice(1, -1)); return list.length ? `${col} in (${list.map((x) => q(bare(x))).join(', ')})` : 'false'; }
    case 'cs': return `${col} @> ${q(value)}`;
    case 'cd': return `${col} <@ ${q(value)}`;
    case 'ov': return `${col} && ${q(value)}`;
    default: throw Object.assign(new Error(`stand-in: the filter "${op}" is not built`), { code: 'PGRST100' });
  }
}
function logic(alias: string, text: string, word: 'and' | 'or'): string {
  return `(${parts(text.replace(/^\(|\)$/g, '')).map((p) => {
    const m = /^(not\.)?(and|or)(\(.*\))$/s.exec(p);
    if (m) return `${m[1] ? 'not ' : ''}${logic(alias, m[3], m[2] as 'and' | 'or')}`;
    const dot = p.indexOf('.');
    return condition(alias, p.slice(0, dot), p.slice(dot + 1));
  }).join(` ${word} `)})`;
}
const RESERVED = new Set(['select', 'order', 'limit', 'offset', 'on_conflict', 'columns', 'and', 'or', 'not.and', 'not.or']);
let aliases = 0;
/** One reading of a table (or of the rows a function gives), with the tables inside it. */
function reading(table: string | null, source: string, select: string, params: [string, string][], more = ''): { sql: string; where: string } {
  const a = `t${++aliases}`;
  const cols: string[] = [], where: string[] = more ? [more.replaceAll('%', a)] : [];
  const inside = (name: string) => params.filter(([k]) => k.startsWith(`${name}.`)).map(([k, v]) => [k.slice(name.length + 1), v] as [string, string]);
  const embeds = new Set<string>();
  for (const item of parts(select || '*')) {
    const m = /^(?:([\w ]+):(?!:))?([\w]+)((?:![\w]+)*)\((.*)\)$/s.exec(item);
    if (!m) {
      if (item === '*') { cols.push(`${a}.*`); continue; }
      const c = /^(?:([\w ]+):(?!:))?(.+?)(?:::(\w+))?$/.exec(item)!;
      cols.push(`${column(a, c[2])}${c[3] ? `::${c[3]}` : ''} as ${id(c[1] ?? c[2].split(/->>?/).pop()!)}`);
      continue;
    }
    const name = m[1] ?? m[2], hints = m[3].split('!').filter(Boolean), inner = hints.includes('inner'), hint = hints.find((h) => h !== 'inner' && h !== 'left');
    embeds.add(name).add(m[2]);
    const up = links.find((l) => l.child === table && l.parent === m[2] && (!hint || l.name === hint || l.childCols.includes(hint)));
    const down = links.find((l) => l.parent === table && l.child === m[2] && (!hint || l.name === hint || l.childCols.includes(hint)));
    const l = up ?? down;
    if (!l) throw Object.assign(new Error(`stand-in: no link between ${table} and ${m[2]}`), { code: 'PGRST200' });
    const on = (up ? l.parentCols.map((p, i) => `%.${id(p)} = ${a}.${id(l.childCols[i])}`) : l.childCols.map((c, i) => `%.${id(c)} = ${a}.${id(l.parentCols[i])}`)).join(' and ');
    const sub = reading(m[2], `public.${id(m[2])}`, m[4], [...inside(m[2]), ...(name === m[2] ? [] : inside(name))], on);
    cols.push(up || l.one ? `(select to_jsonb(s) from (${sub.sql} limit 1) s) as ${id(name)}` : `coalesce((select jsonb_agg(to_jsonb(s)) from (${sub.sql}) s), '[]'::jsonb) as ${id(name)}`);
    if (inner) where.push(`exists (${sub.sql})`);
  }
  let tail = '';
  for (const [k, v] of params) {
    if (k === 'and' || k === 'or') where.push(logic(a, v, k));
    else if (k === 'not.and' || k === 'not.or') where.push(`not ${logic(a, v, k.slice(4) as 'and' | 'or')}`);
    else if (!RESERVED.has(k) && !(k.includes('.') && embeds.has(k.split('.')[0]))) where.push(condition(a, k, v));
  }
  const get = (k: string) => params.find(([x]) => x === k)?.[1];
  const order = get('order');
  if (order) tail += ` order by ${parts(order).map((o) => { const [c, ...f] = o.split('.'); return `${column(a, c)}${f.includes('desc') ? ' desc' : ''}${f.includes('nullsfirst') ? ' nulls first' : f.includes('nullslast') ? ' nulls last' : ''}`; }).join(', ')}`;
  if (get('limit')) tail += ` limit ${Number(get('limit'))}`;
  if (get('offset')) tail += ` offset ${Number(get('offset'))}`;
  const cond = where.length ? ` where ${where.join(' and ')}` : '';
  return { sql: `select ${cols.join(', ')} from ${source} ${a}${cond}${tail}`, where: `from ${source} ${a}${cond}` };
}

type Who = { kind: 'service' } | { kind: 'anon' } | { kind: 'user'; id: string };
/** The database takes one request after the other: the role of one must never be the role of the next. */
let line: Promise<unknown> = Promise.resolve();
const query = (who: Who, sql: string): Promise<any[]> => {
  const next = line.then(() => (who.kind === 'service' ? t.service(sql) : who.kind === 'anon' ? t.anon(sql) : t.as(who.id, sql)));
  line = next.catch(() => undefined);
  return next;
};
const whoIs = (req: http.IncomingMessage): Who => {
  const token = String(req.headers.authorization ?? '').replace(/^Bearer /, '') || String(req.headers.apikey ?? '');
  if (token === SERVICE) return { kind: 'service' };
  try {
    const { sub } = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString());
    if (/^[0-9a-f-]{36}$/.test(sub)) return { kind: 'user', id: sub };
  } catch { /* no sign-in */ }
  return { kind: 'anon' };
};

interface Reply { status: number; body?: unknown; headers?: Record<string, string> }
async function table(req: http.IncomingMessage, who: Who, name: string, params: [string, string][], body: any): Promise<Reply> {
  const source = `public.${id(name)}`, select = params.find(([k]) => k === 'select')?.[1] ?? '*', prefer = String(req.headers.prefer ?? '');
  const one = String(req.headers.accept ?? '').includes('vnd.pgrst.object');
  const answer = (list: any[], status: number, headers: Record<string, string> = {}): Reply =>
    (!one ? { status, body: list, headers } : list.length === 1 ? { status, body: list[0], headers }
      : { status: 406, body: { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned', details: `The result contains ${list.length} rows`, hint: null } });
  const range = /^(\d+)-(\d+)$/.exec(String(req.headers.range ?? ''));
  if (range && !params.some(([k]) => k === 'limit')) params.push(['offset', range[1]], ['limit', String(Number(range[2]) - Number(range[1]) + 1)]);
  if (req.method === 'GET' || req.method === 'HEAD') {
    const r = reading(name, source, select, params);
    const list = req.method === 'HEAD' ? [] : await query(who, r.sql);
    const total = prefer.includes('count=') ? (await query(who, `select count(*)::int n ${r.where}`))[0].n : '*';
    return answer(list, 200, { 'content-range': `${list.length ? `0-${list.length - 1}` : '*'}/${total}` });
  }
  const back = prefer.includes('return=representation');
  const filters = params.filter(([k]) => !RESERVED.has(k) || ['and', 'or', 'not.and', 'not.or'].includes(k));
  const shown = back ? reading(name, 'w', select, []).sql : 'select 1 from w';
  const target = (() => { const r = reading(name, `(select ctid, * from ${source})`, '*', filters); return `ctid in (select ${/ (t\d+)(?: where|$)/.exec(r.where)![1]}.ctid ${r.where})`; })();
  if (req.method === 'POST') {
    const list = Array.isArray(body) ? body : [body], cols = [...new Set(list.flatMap((x) => Object.keys(x)))].map(id).join(', ');
    const conflict = params.find(([k]) => k === 'on_conflict')?.[1], merge = prefer.includes('merge-duplicates'), ignore = prefer.includes('ignore-duplicates');
    const keys = conflict ?? (await rows<any>(`select string_agg(a.attname, ',') k from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any(i.indkey) where i.indrelid = ${q(source)}::regclass and i.indisprimary`))[0].k;
    const clash = merge ? ` on conflict (${keys}) do update set ${cols.split(', ').map((c) => `${c} = excluded.${c}`).join(', ')}` : ignore ? ` on conflict (${keys}) do nothing` : '';
    const list2 = await query(who, `with w as (insert into ${source} (${cols}) select ${cols} from jsonb_populate_recordset(null::${source}, ${q(JSON.stringify(list))}::jsonb)${clash} returning *) ${shown}`);
    return back ? answer(list2, 201) : { status: 201 };
  }
  if (req.method === 'PATCH') {
    const cols = Object.keys(body).map(id).join(', ');
    const list = await query(who, `with w as (update ${source} set (${cols}) = (select ${cols} from jsonb_populate_record(null::${source}, ${q(JSON.stringify(body))}::jsonb)) where ${target} returning *) ${shown}`);
    return back ? answer(list, 200) : { status: 204 };
  }
  if (req.method === 'DELETE') {
    const list = await query(who, `with w as (delete from ${source} where ${target} returning *) ${shown}`);
    return back ? answer(list, 200) : { status: 204 };
  }
  return { status: 405 };
}
async function call(req: http.IncomingMessage, who: Who, name: string, params: [string, string][], body: any): Promise<Reply> {
  const given = req.method === 'GET' ? Object.fromEntries(params) : body ?? {}, keys = Object.keys(given);
  const f = functions.find((x) => x.name === name && keys.every((k) => x.args.some((a: any) => a.name === k)) && x.args.length - x.defaults <= keys.length);
  if (!f) return { status: 404, body: { code: 'PGRST202', message: `Could not find the function public.${name}`, details: null, hint: null } };
  const args = f.args.filter((a: any) => a.name in given).map((a: any) => {
    const v = given[a.name];
    const text = v === null || v === undefined ? 'null' : /^jsonb?$/.test(a.type) ? q(JSON.stringify(v)) : Array.isArray(v) ? `array[${v.map((x) => (x === null ? 'null' : q(typeof x === 'object' ? JSON.stringify(x) : x))).join(', ')}]` : q(v);
    return `${id(a.name)} => ${text}::${a.type}`;
  }).join(', ');
  const fn = `public.${id(name)}(${args})`;
  if (f.many) {
    const list = f.type === 'record' || f.kind === 'c'
      ? (await query(who, reading(f.returns_table, fn, params.find(([k]) => k === 'select')?.[1] ?? '*', req.method === 'GET' ? [] : params).sql))
      : (await query(who, `select to_jsonb(r) v from ${fn} r`)).map((x) => x.v);
    // A list that is read page by page asks for the number of rows first (rpcAll in server/core/supabase.ts)
    const from = Number(params.find(([k]) => k === 'offset')?.[1] ?? 0);
    const total = String(req.headers.prefer ?? '').includes('count=') ? (await query(who, `select count(*)::int n from ${fn} r`))[0].n : '*';
    return { status: 200, body: list, headers: { 'content-range': `${list.length ? `${from}-${from + list.length - 1}` : '*'}/${total}` } };
  }
  const v = (await query(who, f.kind === 'c' || f.type === 'record' ? `select to_jsonb(r) v from ${fn} r` : f.type === 'void' ? `select null v from (select ${fn}) r` : `select to_jsonb(${fn}) v`))[0]?.v ?? null;
  return f.type === 'void' ? { status: 204 } : { status: 200, body: v };
}

// ── Sign-in ──────────────────────────────────────────────────────────────────

const part = (v: unknown) => Buffer.from(JSON.stringify(v)).toString('base64url');
const person = async (where: string) => (await rows<any>(`select id, email, raw_user_meta_data m from auth.users where ${where}`))[0];
const user = (u: any) => ({ id: u.id, aud: 'authenticated', role: 'authenticated', email: u.email, app_metadata: { provider: 'email' }, user_metadata: u.m ?? {}, created_at: '2026-01-01T00:00:00Z' });
const session = (u: any) => {
  const exp = Math.floor(Date.now() / 1000) + 12 * 3600;
  return { access_token: `${part({ alg: 'HS256', typ: 'JWT' })}.${part({ sub: u.id, role: 'authenticated', aud: 'authenticated', email: u.email, exp })}.c3RhbmQtaW4`, token_type: 'bearer', expires_in: 12 * 3600, expires_at: exp, refresh_token: u.id, user: user(u) };
};
async function auth(req: http.IncomingMessage, route: string, params: [string, string][], body: any): Promise<Reply> {
  const who = whoIs(req);
  if (route === 'token') {
    const u = params.some(([, v]) => v === 'refresh_token') ? await person(`id::text = ${q(body.refresh_token)}`) : String(body.password ?? '').length >= 8 ? await person(`email = ${q(String(body.email).toLowerCase())}`) : null;
    return u ? { status: 200, body: session(u) } : { status: 400, body: { code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' } };
  }
  if (route === 'user' && who.kind === 'user') { const u = await person(`id = ${q(who.id)}`); return u ? { status: 200, body: user(u) } : { status: 403, body: { msg: 'User not found' } }; }
  if (route === 'logout') return { status: 204 };
  if (route === 'admin/users' && who.kind === 'service' && req.method === 'POST') {
    const n = randomUUID();
    await rows(`insert into auth.users (id, email, raw_user_meta_data) values (${q(n)}, ${q(body.email)}, ${q(JSON.stringify(body.user_metadata ?? {}))}::jsonb)`);
    return { status: 200, body: user({ id: n, email: body.email, m: body.user_metadata }) };
  }
  const one = /^admin\/users\/([0-9a-f-]{36})$/.exec(route);
  if (one && who.kind === 'service') {
    if (req.method === 'DELETE') { await rows(`delete from auth.users where id = ${q(one[1])}`); return { status: 200, body: {} }; }
    const u = await person(`id = ${q(one[1])}`);
    return u ? { status: 200, body: user(u) } : { status: 404, body: { msg: 'User not found' } };
  }
  return { status: 401, body: { msg: 'Not signed in' } };
}

// ── The engine: only the search of the fixed week. A simple one, not the real one: first free time of a coach of the level ──

let engine = 'ok', month = 'ok', broken = false;
const tasks = new Map<string, { type: string; ready: number; fail: boolean; result?: any }>();
async function search() {
  const s = (await rows<any>(`select class_minutes minutes, tournaments_enabled and sunday_tournaments_enabled tournaments from public.academy_settings where id = 1`))[0];
  const students = await rows<any>(`select student_code code, level, batch_type, batch_id, availability, start_date, app_private.monthly_count(monthly_classes, batch_type) monthly from public.students
    where status = 'current' and student_code is not null and not public.student_on_break(id, public.ist_today()) order by batch_id nulls last, student_code`);
  const types = new Map((await rows<any>(`select code, engine_code, max_size, one_on_one from public.academy_batch_types`)).map((b) => [b.code, b]));
  const coaches = await rows<any>(`select c.engine_key key, l.level, l.rank from public.coach_scheduling c join public.coach_level_priority l on l.profile_id = c.profile_id
    join public.profiles p on p.id = c.profile_id where p.account_status = 'active' order by l.level, l.rank`);
  const classes: any[] = [], short: any[] = [], busy: { coach: string; day: number; from: number }[] = [];
  const clock = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  const minutes = (x: string) => Number(x.slice(0, 2)) * 60 + Number(x.slice(3, 5));
  for (const x of students) {
    const type = types.get(x.batch_type), days = new Set<number>();
    if (!type || !x.monthly || !x.availability) { short.push({ student: x.code, reason: 'no_data', second_coach: [] }); continue; }
    let left = x.monthly;
    if (s.tournaments && x.level >= 3 && !type.one_on_one) {
      const group = x.level - ((x.level + 1) % 2);
      const c = classes.find((k) => k.kind === 'tournament' && k.level_from === group) ?? classes[classes.push({ kind: 'tournament', batch_type: null, weekday: 6, start: group < 7 ? '10:00' : '11:00', minutes: 60, coach: null, level_from: group, level_to: group + 1, batch_id: null, students: [] }) - 1];
      c.students.push({ student: x.code, weeks: left >= 4 ? 15 : [0, 1, 5, 7][left] });
      left -= Math.min(4, left);
      days.add(6);
    }
    const mine = coaches.filter((c) => c.level === x.level);
    const times = Object.entries(x.availability as Record<string, [string, string][]>).flatMap(([d, w]) => w.flatMap(([a, b]) => { const out = []; for (let m = minutes(a); m + s.minutes <= minutes(b); m += s.minutes) out.push({ day: Number(d), from: m }); return out; }))
      .filter((k) => k.day < 6);
    while (left > 0) {
      const weeks = left >= 4 ? 15 : [0, 1, 5, 7][left];
      const free = times.filter((k) => !days.has(k.day));
      const join = type.one_on_one ? undefined : classes.find((c) => c.kind === 'regular' && c.batch_type === type.engine_code && c.level_from === x.level && c.students.length < type.max_size && free.some((k) => k.day === c.weekday && clock(k.from) === c.start));
      let at = join && { day: join.weekday };
      if (join) join.students.push({ student: x.code, weeks });
      else for (const k of free) {
        const coach = mine.find((c) => !busy.some((b) => b.coach === c.key && b.day === k.day && Math.abs(b.from - k.from) < s.minutes));
        if (!coach) continue;
        busy.push({ coach: coach.key, ...k });
        classes.push({ kind: 'regular', batch_type: type.engine_code, weekday: k.day, start: clock(k.from), minutes: s.minutes, coach: coach.key, level_from: x.level, level_to: x.level, batch_id: x.batch_id, students: [{ student: x.code, weeks }] });
        at = k;
        break;
      }
      if (!at) break;
      days.add(at.day);
      left -= Math.min(4, left);
    }
    if (left > 0) short.push({ student: x.code, reason: !mine.length ? 'no_coach' : times.some((k) => !days.has(k.day)) ? 'no_seat' : 'no_time', second_coach: [] });
  }
  return { plan: { version: 1, classes: classes.map((c, i) => ({ key: `c${i + 1}`, ...c })), short }, info: { solver_status: 'stand-in', seconds: 1 } };
}

/** A trial run, only its form is the real one: every weekly time has four dates, no holiday, no rule book. The saved month is made up from the
 *  new one, so that every kind of difference is there: who is not covered had all their classes, others another time or another coach. */
async function trial(body: any) {
  const { classes } = body.plan;
  const report = { month: body.month, plan: body.plan_id, refused: month === 'refused', faults: month === 'refused' ? 2 : 0, seconds: 1.2 };
  if (month === 'refused') return { ...report, side_by_side: null };
  const people = await rows<any>(`select student_code code, app_private.monthly_count(monthly_classes, batch_type) monthly from public.students where status = 'current' and student_code is not null
    and not public.student_on_break(id, public.ist_today()) and (start_date is null or start_date <= public.ist_today()) order by student_code`);
  const bits = (mask: number) => [1, 2, 4, 8].filter((b) => mask & b).length;
  const later = (start: string) => `${String((Number(start.slice(0, 2)) + 1) % 24).padStart(2, '0')}${start.slice(2)}`;
  const order = (a: any, b: any) => a.weekday - b.weekday || a.start.localeCompare(b.start);
  const names = [...new Set<string>(classes.map((c: any) => c.coach).filter(Boolean))], total = (times: any[]) => times.reduce((n, t) => n + t.dates, 0);
  const students = people.map(({ code, monthly }, i) => {
    const now = classes.flatMap((c: any) => c.students.filter((s: any) => s.student === code).map((s: any) => ({ weekday: c.weekday, start: c.start, coach: c.coach, sunday: c.kind === 'tournament', dates: bits(s.weeks) }))).sort(order);
    const old = structuredClone(now), pairs: Record<string, number> = {}, missing = monthly - total(now);
    const first = old.find((t: any) => !t.sunday);
    let same = total(now);
    if (month !== 'same') {
      if (missing > 0) { old.push({ weekday: [0, 1, 2, 3, 4, 5].find((d) => !old.some((t: any) => t.weekday === d)) ?? 0, start: '18:00', coach: names[i % names.length] ?? null, sunday: false, dates: missing }); pairs.only_old = missing; }
      else if (first && i % 4 === 1) { first.start = later(first.start); pairs.time = first.dates; same -= first.dates; }
      else if (first && i % 7 === 2) { first.coach = i % 14 === 2 ? 'SOMEBODY WHO LEFT' : names.find((n) => n !== first.coach) ?? null; pairs.coach = first.dates; same -= first.dates; }
      else if (first && i % 9 === 4) { first.weekday = (first.weekday + 1) % 6; pairs.only_old = pairs.only_new = first.dates; same -= first.dates; }
    }
    if (same) pairs.same = same;
    const had = total(old), has = total(now);
    return { student: code, number: monthly, old: had, new: has, loses: Math.max(0, Math.min(had, monthly) - has), in_week: now.length > 0, why: missing > 0 && i % 2 && now.length ? { holiday: 1 } : {}, pairs, times: { old: old.sort(order), new: now } };
  }).filter((s) => s.number || s.old || s.new).sort((a, b) => b.loses - a.loses || (a.new - a.number) - (b.new - b.number) || a.student.localeCompare(b.student));
  const sum = (f: (s: any) => number) => students.reduce((n, s) => n + f(s), 0);
  const side = (k: 'old' | 'new', more: number) => ({ classes: classes.length * 4 + more, seats: sum((s) => s[k]), complete: sum((s) => Number(s.number > 0 && s[k] >= s.number)), short: sum((s) => Number(s[k] < s.number)) });
  const KINDS = ['same', 'time', 'coach', 'both', 'sunday_coach', 'only_old', 'only_new'];
  const rule = (id: string, name: string, kind: string, n: number) => ({ rule: id, name, kind, classes: n, times: Math.ceil(n / 4) });
  const seats = students.filter((s) => s.in_week), given = sum((s) => s.new);
  return {
    ...report, students: { in_week: seats.length, complete: side('new', 0).complete, short: seats.filter((s) => s.new < s.number).length, no_dates: 0, unknown: 0 },
    dates: { given, of: seats.reduce((n, s) => n + s.number, 0) }, classes: { written: classes.length * 4, moved: 2, sundays: classes.filter((c: any) => c.kind === 'tournament').length * 4, students_moved: 1 },
    left_out: month === 'same' ? {} : { COACH_NO_OVERLAP: { classes: 1, seats: 0 } }, problems: [{ kind: 'lost', why: 'holiday', count: 3 }, { kind: 'no_coach', why: null, count: 1 }],
    rules: [rule('COACH_MAX_PER_DAY', 'Most classes a coach has in one day', 'soft', 4)], changes: { on_top: 1, substitutes: 0, without_class: 0, aside: { delete: 2 } }, last: null, warnings: [],
    side_by_side: month === 'unbuilt' ? { saved: null } : {
      saved: { built_at: '2026-12-29 10:15 AM', published: false }, students, pairs: Object.fromEntries(KINDS.map((k) => [k, sum((s) => s.pairs[k] ?? 0)])),
      totals: { number: sum((s) => s.number), old: side('old', month === 'same' ? 0 : 6), new: side('new', 0) },
      not_compared: { compensation: { old: 2, new: 2 }, extra: { old: 1, new: 1 }, left: { old: 0, new: 0 }, left_students: 0, holiday: 3 },
      old_rules: month === 'same' ? [] : [rule('COACH_NO_OVERLAP', 'A coach has one class at a time', 'hard', 2), rule('COACH_MAX_PER_DAY', 'Most classes a coach has in one day', 'soft', 9)],
    },
  };
}
/**
 * The real engine's answer. It works on the same database, which has one session only: no other query runs until it has answered, and the
 * role and the search path are put back afterwards.
 */
const realEngine = (method: string, route: string, body: any): Promise<Reply> => {
  const next = line.then(async () => {
    await t.db.exec('reset role; set search_path = scheduler, public');
    try {
      const headers = { authorization: `Bearer ${ENGINE_TOKEN}`, 'content-type': 'application/json' };
      const r = await fetch(`http://127.0.0.1:${ENGINE_PORT}${route}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
      const answer: any = await r.json().catch(() => ({}));
      // A month is built after the answer: wait for it here, or it loses the search path in the middle of its work
      const task = answer?.task_id ?? answer?.task?.task_id;
      for (const end = Date.now() + 120_000; task && method === 'POST' && Date.now() < end;) {
        const now: any = await fetch(`http://127.0.0.1:${ENGINE_PORT}/api/engine/tasks/${encodeURIComponent(task)}`, { headers }).then((x) => x.json(), () => null);
        if (!['queued', 'running', 'pending'].includes(now?.task?.status)) break;
        await new Promise((x) => setTimeout(x, 250));
      }
      return { status: r.status, body: answer };
    } finally {
      await t.db.exec('reset role; reset search_path');
    }
  });
  line = next.catch(() => undefined);
  return next;
};
async function engineAnswer(method: string, route: string, query: string, body: any): Promise<Reply> {
  if (engine === 'sleep') return { status: 503, body: { detail: 'sleeping' } };
  if (route === '/api/health') return { status: 200, body: { status: 'ok' } };
  const work = ({ '/api/v2/weekly-plan/search': ['weekly_plan_search', search], '/api/v2/weekly-plan/trial': ['weekly_plan_trial', trial] } as Record<string, [string, (body: any) => Promise<any>]>)[route];
  if (work) {
    const task = `TASK_${randomUUID().slice(0, 8).toUpperCase()}`, [type, run] = work;
    tasks.set(task, { type, ready: Date.now() + (engine === 'slow' ? 25_000 : 4_000), fail: engine === 'fail', result: await run(body) });
    return { status: 200, body: { task: { task_id: task, status: 'queued', task_type: type } } };
  }
  const k = tasks.get(route.split('/').pop()!);
  if (route.startsWith('/api/engine/tasks/') && k) {
    const left = k.ready - Date.now(), status = left > 15_000 ? 'queued' : left > 0 ? 'running' : k.fail ? 'failed' : 'completed';
    return { status: 200, body: { task: { task_type: k.type, status, ...(status === 'completed' ? { result: k.result } : {}) } } };
  }
  if (REAL) return realEngine(method, route + query, body);
  return { status: route.startsWith('/api/engine/tasks/') ? 404 : 503, body: { detail: 'not in the stand-in' } };
}

// ── Switches ─────────────────────────────────────────────────────────────────

const NUMBERS = ['class_minutes', 'slot_step_minutes', 'monthly_quota', 'week_starts_on'];
async function control(route: string, params: [string, string][]): Promise<Reply> {
  const p = Object.fromEntries(params);
  if (route === '/__engine' && p.is === 'restart') { tasks.clear(); engine = 'ok'; }
  else if (route === '/__engine') engine = p.is || 'ok';
  else if (route === '/__trial') month = p.is || 'ok';
  else if (route === '/__database') broken = p.fail === 'on';
  else if (route === '/__settings') {
    const set = Object.entries(p).flatMap(([k, v]) => (NUMBERS.includes(k) && /^\d+$/.test(v) ? [`${k} = ${v}`] : k === 'tournaments' ? [`tournaments_enabled = ${v === 'on'}`, `sunday_tournaments_enabled = ${v === 'on'}`] : []));
    if (set.length) await query({ kind: 'service' }, `update public.academy_settings set ${set.join(', ')}, version = version + 1 where id = 1`);
  } else if (route === '/__types') {
    for (const [i, code] of [...'BCDEFHJKLMNOPQ'].slice(0, Number(p.add || 0)).entries()) await query({ kind: 'service' }, `insert into public.academy_batch_types (code, name, engine_code, min_size, max_size, one_on_one, sort_order) values ('${code}', 'Extra ${code}', '${code}', 1, 4, false, ${100 + i}) on conflict do nothing`);
    await query({ kind: 'service' }, 'update public.academy_settings set version = version + 1 where id = 1');
  } else if (route === '/__class') {
    const start = /^([01]\d|2[0-3]):[0-5]\d$/.test(p.start ?? '') ? p.start : '09:00';
    await query({ kind: 'service' }, `with c as (
      insert into public.class_sessions (session_key, class_date, start_time, end_time, coach_id, coach_name, batch_label, kind, source, status)
      select 'stand-in-' || public.att_today() || '-${start}', public.att_today(), '${start}', time '${start}' + interval '1 hour', id, full_name, 'zz Class ${start}', 'regular', 'scheduler', 'scheduled'
      from public.profiles where username = 'zz_coach' on conflict do nothing returning id)
      insert into public.class_session_students (session_id, student_id) select c.id, s.id from c, (select id from public.students where status = 'current' order by full_name limit 3) s`);
  } else if (route === '/__stop') setTimeout(stop, 200);
  else return { status: 404 };
  return { status: 200, body: { done: route, engine, trial: month, broken } };
}

http.createServer(async (req, res) => {
  const url = new URL(req.url!, `http://127.0.0.1:${BACK}`), params = [...url.searchParams] as [string, string][];
  let text = '';
  for await (const chunk of req) text += chunk;
  let r: Reply;
  try {
    const body = text ? JSON.parse(text) : undefined, route = url.pathname;
    if (req.method === 'OPTIONS') r = { status: 204 };
    else if (route.startsWith('/__')) r = await control(route, params);
    else if (route.startsWith('/auth/v1/')) r = await auth(req, route.slice(9), params, body);
    else if (route.startsWith('/rest/v1/') && broken && whoIs(req).kind === 'service') r = { status: 500, body: { code: 'XX000', message: 'switched off by the test' } };
    else if (route.startsWith('/rest/v1/rpc/')) r = await call(req, whoIs(req), route.slice(13), params, body);
    else if (route.startsWith('/rest/v1/')) r = await table(req, whoIs(req), route.slice(9), params, body);
    else if (route.startsWith('/engine/')) r = await engineAnswer(req.method!, route.slice(7), url.search, body);
    else r = { status: 404, body: { message: 'not in the stand-in' } };
  } catch (e: any) {
    const own = /^PT(\d{3})$/.exec(e?.code ?? '')?.[1];
    r = { status: own ? Number(own) : e?.code === '42501' ? 403 : e?.code === '23505' ? 409 : 400, body: { code: e?.code ?? 'XX000', message: e?.message ?? String(e), details: e?.detail ?? null, hint: e?.hint ?? null } };
    if (!e?.code || /^(42(?!501)|PGRST|XX)/.test(e.code)) console.error(`[stand-in] ${req.method} ${url.pathname}${url.search.slice(0, 200)}: ${e?.message}`);
  }
  res.writeHead(r.status, { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'access-control-allow-headers': '*, authorization, apikey, content-type, prefer, x-client-info, range, accept-profile, content-profile', 'access-control-allow-methods': '*', 'access-control-expose-headers': 'content-range', ...r.headers });
  res.end(r.body === undefined || req.method === 'HEAD' ? '' : JSON.stringify(r.body));
}).listen(BACK, '127.0.0.1');

// ── The app itself. Every setting its code reads is emptied first, and stand-in-guard.cjs keeps the .env file and the internet out ──

const web = path.resolve(import.meta.dirname, '..');
const env: NodeJS.ProcessEnv = { ...process.env };
const sources = (fs.readdirSync(path.join(web, 'server'), { recursive: true }) as string[]).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts')).map((f) => path.join(web, 'server', f));
for (const f of [path.join(web, 'server.ts'), ...sources]) {
  for (const m of fs.readFileSync(f, 'utf8').matchAll(/process\.env\.([A-Z][A-Z0-9_]+)|\benv\('([A-Z][A-Z0-9_]+)'\)/g)) env[m[1] ?? m[2]] = '';
}
for (const k of Object.keys(env)) if (/SUPABASE|DATABASE|POSTGRES|^PG/i.test(k)) env[k] = '';
const back = `http://127.0.0.1:${BACK}`;
Object.assign(env, {
  NODE_ENV: 'development', PORT: String(PORT), SUPABASE_URL: back, VITE_SUPABASE_URL: back, SUPABASE_ANON_KEY: ANON, VITE_SUPABASE_ANON_KEY: ANON,
  SUPABASE_SERVICE_ROLE_KEY: SERVICE, SUPABASE_DB_URL: '', SCHEDULER_URL: `${back}/engine`, SCHEDULER_TOKEN: 'stand-in', FAMILY_TOKEN_PEPPER: '', VITE_TURNSTILE_SITE_KEY: '', TRUST_PROXY: '1', DISABLE_HMR: process.argv.includes('--watch') ? '' : 'true',
});
let real: ReturnType<typeof spawn> | null = null;
if (REAL) {
  const db = new PGLiteSocketServer({ db: t.db, port: DB_PORT, host: '127.0.0.1', maxConnections: 20 });
  await db.start();
  // Its settings are made here, one by one: nothing of this computer's own engine settings reaches it
  const own = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/SUPABASE|DATABASE|POSTGRES|^PG|^SCHEDULER|^CHESS|TOKEN|SECRET|KEY|PASSWORD/i.test(k)));
  real = spawn('python', ['-m', 'uvicorn', 'app.main:app', '--host', '127.0.0.1', '--port', String(ENGINE_PORT), '--log-level', 'warning'], { cwd: path.resolve(web, '../scheduler'), stdio: 'inherit',
    env: { ...own, SCHEDULER_DB_URL: `postgresql://postgres@127.0.0.1:${DB_PORT}/postgres`, SCHEDULER_TOKEN: ENGINE_TOKEN, MK_BACKGROUND_PLANS: '0', PYTHONDONTWRITEBYTECODE: '1' } });
  let up = false;
  real.on('exit', (code) => { console.error(`[stand-in] the engine has stopped (${code})`); if (!up) process.exit(1); });
  for (let i = 0; i < 120 && !up; i++) {
    await new Promise((r) => setTimeout(r, 500));
    up = await fetch(`http://127.0.0.1:${ENGINE_PORT}/api/health`, { headers: { authorization: `Bearer ${ENGINE_TOKEN}` } }).then((r) => r.ok, () => false);
  }
  if (!up) { real.kill(); throw new Error('the engine did not start within a minute'); }
  await t.db.exec('reset role; reset search_path');
  console.log('[stand-in] The real engine is running on the made-up database.');
}
const app = spawn(process.execPath, ['--require', './scripts/stand-in-guard.cjs', '--import', 'tsx', 'server.ts'], { cwd: web, env, stdio: 'inherit' });
const stop = async () => { app.kill(); real?.kill(); await t.close(); process.exit(0); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
app.on('exit', (code) => { console.error(`The app has stopped (${code}).`); real?.kill(); process.exit(code ?? 1); });
console.log(`The app: http://localhost:${PORT}   The switches: ${back}/__engine?is=ok   Sign-in: zz_owner, zz_admin or zz_coach, any 8 characters`);

/**
 * What the migrations that are not applied yet would change, without keeping anything (npm run db:migrate:dry):
 * they run in ONE transaction; rows, columns, values and the configuration the engine gets are compared before and after;
 * then everything is rolled back. The report names tables and settings, never a person.
 */
import fs from 'node:fs';
import path from 'node:path';

/** A database connection. exec runs a whole file (several statements); pg.Client and PGlite differ in how. */
export interface Connection {
  query<T>(sql: string): Promise<{ rows: T[] }>;
  exec(sql: string): Promise<unknown>;
}

export interface DryRunReport {
  tables: number;
  /** Tables this login may not read, or not every row of: the report says nothing about them. */
  notCompared: string[];
  rowsBefore: number;
  rowsAfter: number;
  newTables: string[];
  removedTables: string[];
  /** Tables that were there before and have another number of rows now. */
  rowChanges: { table: string; before: number; after: number }[];
  newColumns: Record<string, string[]>;
  removedColumns: Record<string, string[]>;
  /** Columns that were there before and hold other values now (tables in rowChanges can't be compared). */
  valueChanges: Record<string, string[]>;
  /** The configuration the engine gets (public.engine_config_json). */
  config: { path: string; before?: string; after?: string }[];
  /** What the Settings page would refuse about the configuration as it is after the migrations. */
  problems: Record<string, string>;
}

interface Table { rows: number; columns: string[]; sums: (string | null)[] }
interface State { tables: Map<string, Table>; hidden: string[]; config: Map<string, string>; problems: Record<string, string> }

/** Every setting by its path. An entry of a list is named by its code, number or weekday (and name): levels.3.name, windows.0 Evening.opens */
function settings(value: any, at = ''): [string, string][] {
  const join = (key: unknown) => (at ? `${at}.${key}` : String(key));
  const isObject = (v: unknown) => typeof v === 'object' && v !== null && !Array.isArray(v);
  if (Array.isArray(value) && value.some(isObject)) {
    return value.flatMap((v, i) => settings(v, join(v?.code ?? v?.number ?? (v?.weekday === undefined ? i : [v.weekday, v.name].filter((x) => x !== undefined).join(' ')))));
  }
  if (isObject(value)) return Object.entries(value).flatMap(([k, v]) => settings(v, join(k)));
  return [[at, JSON.stringify(value)]];
}

async function readState(db: Connection): Promise<State> {
  const { rows: all } = await db.query<{ name: string; readable: boolean; columns: string[] }>(`
    select format('%I.%I', n.nspname, c.relname) as name, array_agg(quote_ident(a.attname) order by a.attnum) as columns,
      has_schema_privilege(n.oid, 'usage') and has_table_privilege(c.oid, 'select') and not row_security_active(c.oid) as readable
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
    where c.relkind in ('r', 'p') and not c.relispartition and n.nspname in ('public', 'scheduler', 'app_private')
    group by 1, n.oid, c.oid order by 1`);
  const found = all.filter((t) => t.readable);
  const tables = new Map<string, Table>();
  if (found.length) {
    // One question for all tables. A column's sum changes when any of its values changes; only the sums leave the database.
    const { rows } = await db.query<{ name: string; rows: number; sums: (string | null)[] }>(found.map((t) =>
      `select '${t.name}' as name, count(*)::int as rows, array[${t.columns.map((c) => `sum(hashtextextended(${c}::text, 0))::text`).join(', ')}] as sums from ${t.name}`
    ).join('\nunion all '));
    const columns = new Map(found.map((t) => [t.name, t.columns]));
    for (const r of rows) tables.set(r.name, { rows: r.rows, sums: r.sums, columns: columns.get(r.name)! });
  }
  const has = async (fn: string) => (await db.query<{ yes: boolean }>(`select to_regprocedure('${fn}') is not null as yes`)).rows[0].yes;
  const config = (await has('public.engine_config_json()'))
    ? (await db.query<{ c: unknown }>('select public.engine_config_json() as c')).rows[0].c : {};
  const problems = (await has('public.academy_config_errors(jsonb)'))
    ? (await db.query<{ e: Record<string, string> }>('select public.academy_config_errors(public.academy_config_json()) as e')).rows[0].e : {};
  return { tables, hidden: all.filter((t) => !t.readable).map((t) => t.name), config: new Map(settings(config)), problems };
}

function compare(before: State, after: State): DryRunReport {
  const total = (s: State) => [...s.tables.values()].reduce((n, t) => n + t.rows, 0);
  const hidden = new Set([...before.hidden, ...after.hidden]);
  const report: DryRunReport = {
    tables: after.tables.size, notCompared: [...hidden], rowsBefore: total(before), rowsAfter: total(after),
    newTables: [...after.tables.keys()].filter((t) => !before.tables.has(t) && !hidden.has(t)),
    removedTables: [...before.tables.keys()].filter((t) => !after.tables.has(t) && !hidden.has(t)),
    rowChanges: [], newColumns: {}, removedColumns: {}, valueChanges: {}, config: [], problems: after.problems,
  };
  for (const [name, was] of before.tables) {
    const now = after.tables.get(name);
    if (!now) continue;
    const added = now.columns.filter((c) => !was.columns.includes(c));
    const removed = was.columns.filter((c) => !now.columns.includes(c));
    if (added.length) report.newColumns[name] = added;
    if (removed.length) report.removedColumns[name] = removed;
    if (now.rows !== was.rows) {
      report.rowChanges.push({ table: name, before: was.rows, after: now.rows });
      continue;
    }
    const changed = was.columns.filter((c, i) => now.columns.includes(c) && was.sums[i] !== now.sums[now.columns.indexOf(c)]);
    if (changed.length) report.valueChanges[name] = changed;
  }
  for (const at of new Set([...before.config.keys(), ...after.config.keys()])) {
    if (at === 'updated_at') continue;
    const [was, now] = [before.config.get(at), after.config.get(at)];
    if (was !== now) report.config.push({ path: at, before: was, after: now });
  }
  return report;
}

/** Runs the files, reports what they change and takes everything back. Throws (also with nothing kept) when one fails. */
export async function dryRun(db: Connection, dir: string, files: string[]): Promise<DryRunReport> {
  const sql = files.map((f) => ({ file: f, text: fs.readFileSync(path.join(dir, f), 'utf8') }));
  const own = sql.find((s) => /^\s*(commit|rollback)\b/im.test(s.text));
  if (own) throw new Error(`${own.file} saves by itself (commit / rollback), so it can't be tried without keeping it. Nothing was run.`);
  // One view of the data from start to end: what other people save meanwhile is not shown as a change
  await db.exec('begin isolation level repeatable read');
  try {
    await db.exec(`set local lock_timeout = '5s'`);       // never hold up the live app behind a long query
    const before = await readState(db);
    for (const s of sql) {
      try {
        await db.exec(s.text);
      } catch (err: any) {
        // Another save at the same moment (or a long query in the way): the file itself may be fine
        if (['40001', '40P01', '55P03'].includes(err.code)) throw new Error(`The database was busy (${err.message}). Nothing was kept; run it again.`);
        throw new Error(`${s.file} would fail: ${err.message}`);
      }
    }
    const after = await readState(db).catch((err: any) => {
      throw new Error(`The migrations run, but the data can't be read afterwards: ${err.message}`);
    });
    return compare(before, after);
  } finally {
    await db.exec('rollback');
  }
}

/** Never shown with a value: who the coordinator is, whose leave a closed day is, … */
const PEOPLE = /^(closures|coach_breaks)\b|^(coordinator|tournament_\w+)_keys?$|_ids?$/;

/** The report in plain words. The same setting of every level, batch type or weekday is one line. */
export function describe(r: DryRunReport): string[] {
  const out = [`${r.tables} tables with ${r.rowsBefore} rows before and ${r.rowsAfter} rows after.`];
  const block = (title: string, lines: string[]) => out.push(`${title}:${lines.length ? '' : ' none'}`, ...lines.map((l) => `  ${l}`));
  const byTable = (x: Record<string, string[]>) => Object.entries(x).map(([t, c]) => `${t}: ${c.join(', ')}`);
  if (r.notCompared.length) block('NOT compared, this login can not read all of it', r.notCompared);
  if (r.newTables.length) block('New tables', r.newTables);
  if (r.removedTables.length) block('REMOVED tables', r.removedTables);
  block('Tables with more or fewer rows', r.rowChanges.map((c) => `${c.table}: ${c.before} → ${c.after}`));
  block('Values changed in rows that were already there', byTable(r.valueChanges));
  if (Object.keys(r.newColumns).length) block('New columns', byTable(r.newColumns));
  if (Object.keys(r.removedColumns).length) block('REMOVED columns', byTable(r.removedColumns));

  const groups = new Map<string, string[]>();
  for (const c of r.config) {
    const kind = c.before === undefined ? 'new' : c.after === undefined ? 'removed' : 'changed';
    const at = c.path.replace(/^(batch_types|levels|hours|windows|closures|coach_breaks)\.[^.]+/, '$1.*');
    const value = PEOPLE.test(c.path) ? '(not shown)' : kind === 'changed' ? `${c.before} → ${c.after}` : c.after ?? c.before!;
    const key = `${kind.padEnd(8)} ${at}`;
    groups.set(key, [...(groups.get(key) ?? []), value]);
  }
  block('The configuration the engine gets', [...groups].map(([key, values]) => {
    const different = [...new Set(values)];
    return `${key} = ${different.slice(0, 4).join(' | ')}${different.length > 4 ? ` | … (${different.length} different)` : ''}`;
  }));
  block('What the Settings page would refuse about it', Object.entries(r.problems).map(([at, why]) => `${at}: ${why}`));
  return out;
}

/**
 * Which engine version is live (read-only): the engine names its database connections with the commit it was built from.
 *   npm run engine:live                  what is connected now
 *   npm run engine:live -- <commit>      wait until that commit is connected (10 minutes at most; exit code 1 when it never is)
 * For the release order "engine first, then the migrations" (docs/DEPLOYMENT.md). An engine that sleeps has no connection: it opens one when
 * it starts, and when somebody opens a schedule page.
 */
import dotenv from 'dotenv';
import pg from 'pg';

dotenv.config();

async function main() {
  const url = (process.env.SUPABASE_DB_URL || '').trim();
  const ref = (process.env.VITE_SUPABASE_URL || '').match(/https:\/\/([a-z0-9]+)\.supabase\.co/)?.[1];
  if (!url || (ref && !url.includes(ref))) throw new Error('SUPABASE_DB_URL is missing in .env, or points at another project.');
  const want = (process.argv[2] || '').trim().slice(0, 7).toLowerCase();
  const client = new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
  await client.connect();
  try {
    const end = Date.now() + (want ? 600_000 : 0);
    let said = '';
    for (;;) {
      const { rows } = await client.query(`select application_name as name, count(*)::int as n, to_char(max(backend_start) at time zone 'UTC', 'HH24:MI:SS') as newest
        from pg_stat_activity where application_name like 'clevermate-scheduler%' group by 1 order by 1`);
      const now = rows.map((r) => `${r.name} (${r.n} connections, newest ${r.newest} UTC)`).join('; ') || 'no engine connected (asleep, or starting)';
      if (now !== said) console.log(now);
      said = now;
      if (want && rows.some((r) => r.name === `clevermate-scheduler ${want}`)) return console.log(`The engine of commit ${want} is live.`);
      if (Date.now() >= end) break;
      await new Promise((r) => setTimeout(r, 5_000));
    }
    if (want) { console.log(`The engine of commit ${want} was not seen.`); process.exitCode = 1; }
  } finally {
    await client.end();
  }
}

main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });

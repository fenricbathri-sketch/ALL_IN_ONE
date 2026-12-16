/**
 * The academy configuration exactly as the migrations leave it for the scheduling engine (public.engine_config_json()),
 * read from a throw-away in-memory database: no Supabase project, no real data.
 *
 *   npm run db:engine-config              writes scheduler/bench/golden/config_current.json
 *
 * The engine's golden snapshot (scheduler/bench/golden_snapshot.py) runs on this file, and
 * scripts/db/engineConfig.test.ts fails when the file is out of date, so the engine is always checked against the
 * configuration a migrated database really gives it.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createTestDb, MIGRATIONS_DIR } from './harness';

export const ENGINE_CONFIG_FILE = path.resolve(MIGRATIONS_DIR, '../../../scheduler/bench/golden/config_current.json');

/** Keys in a fixed order, so the file only changes when the configuration does. */
function sorted(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sorted);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => [k, sorted(v)]));
  }
  return value;
}

export async function migratedEngineConfig(): Promise<string> {
  const t = await createTestDb();
  try {
    const rows = await t.service<{ config: Record<string, unknown> }>('select public.engine_config_json() as config');
    const config = rows[0]?.config;
    if (!config) throw new Error('engine_config_json() returned nothing.');
    delete config.updated_at; // when the migrations ran, not a setting
    return JSON.stringify(sorted(config), null, 1) + '\n';
  } finally {
    await t.close();
  }
}

if (process.argv[1] && path.basename(process.argv[1]).startsWith('engineConfig.ts')) {
  const text = await migratedEngineConfig();
  fs.mkdirSync(path.dirname(ENGINE_CONFIG_FILE), { recursive: true });
  fs.writeFileSync(ENGINE_CONFIG_FILE, text);
  console.log(`Wrote ${ENGINE_CONFIG_FILE}`);
}

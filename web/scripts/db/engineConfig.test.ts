/**
 * The engine's golden snapshot runs on the configuration the migrations really give — npm run test:db
 * Fails when a migration changed that configuration and scheduler/bench/golden/config_current.json was not written again.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ENGINE_CONFIG_FILE, migratedEngineConfig } from './engineConfig';

test('scheduler/bench/golden/config_current.json is the configuration a migrated database gives the engine', async () => {
  const saved = fs.readFileSync(ENGINE_CONFIG_FILE, 'utf8').replace(/\r\n/g, '\n');
  assert.equal(await migratedEngineConfig(), saved,
    'run "npm run db:engine-config", then in scheduler/ "python -m bench.golden_snapshot": nothing may differ');
});

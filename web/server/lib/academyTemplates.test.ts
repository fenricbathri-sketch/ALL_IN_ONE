/** A template put over the academy's configuration (shared/academyTemplates/index.ts) — npm run test:unit */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { configFromTemplate, TEMPLATES } from '../../shared/academyTemplates';
import type { AcademyConfig } from '../../shared/academyConfig';

const template = (key: string) => TEMPLATES.find((t) => t.key === key)!.config;
const standard: AcademyConfig = { ...template('clevermate_standard'), version: 7 };

test('the standard over the standard changes nothing', () => {
  const { version, ...rest } = configFromTemplate(template('clevermate_standard'), standard);
  assert.equal(version, 7);
  assert.deepEqual(rest, template('clevermate_standard'));
});

test('every template has its own key, and nothing of the academy is lost', () => {
  assert.equal(new Set(TEMPLATES.map((t) => t.key)).size, TEMPLATES.length);
  for (const t of TEMPLATES) {
    assert.equal(t.config.basics!.template_key, t.key);
    const c = configFromTemplate(t.config, standard);
    for (const b of standard.batch_types) assert.equal(c.batch_types.find((x) => x.code === b.code)?.engine_code, b.engine_code, `${t.key} ${b.code}`);
    assert.deepEqual(c.levels.map((l) => l.number).sort((a, b) => a - b), standard.levels.map((l) => l.number));
    assert.equal(new Set(c.levels.map((l) => l.sort_order)).size, c.levels.length);
    assert.equal(new Set(c.batch_types.map((b) => b.sort_order)).size, c.batch_types.length);
  }
});

test('people, the time zone and the first month of tournaments stay', () => {
  const now = structuredClone(standard);
  now.basics!.timezone = 'Asia/Dubai';
  now.basics!.setup_done = false;
  Object.assign(now.tournaments, { coordinator_profile_id: 'id-1', excluded_profile_ids: ['id-2'], auto_from: '2027-05' });
  const c = configFromTemplate(template('practice_hall'), now);
  assert.deepEqual([c.basics!.timezone, c.basics!.setup_done, c.basics!.template_key], ['Asia/Dubai', true, 'practice_hall']);
  assert.deepEqual([c.tournaments.coordinator_profile_id, c.tournaments.excluded_profile_ids, c.tournaments.auto_from], ['id-1', ['id-2'], '2027-05']);
});

test('a code that belongs to a type of the other kind is not taken over', () => {
  const now = structuredClone(standard);
  now.batch_types.push({ ...now.batch_types[0], code: 'P', engine_code: 'P', name: 'Solo', one_on_one: true, min_size: 1, max_size: 1, sort_order: 4 });
  const c = configFromTemplate(template('private_coaching'), now);
  const pair = c.batch_types.find((b) => b.name === 'Pair')!;
  assert.notEqual(pair.code, 'P');
  assert.equal(pair.engine_code, pair.code);
  assert.equal(c.batch_types.find((b) => b.code === 'P')!.active, false);
  assert.ok(c.tournaments.batch_types.includes(pair.code));
});

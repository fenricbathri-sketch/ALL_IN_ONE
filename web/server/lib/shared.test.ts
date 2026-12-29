/**
 * Unit tests for the shared helpers used by server and browser: the name formatter (requirement 4) and the
 * Academy Configuration helpers (presets and start times follow the hours). npm run test:unit
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { displayCoachName, displayStudentName, studentLabel, titleCase } from '../../shared/names';
import {
  AcademyConfig, availabilityPresets, availabilityProblems, availabilitySummary, batchTypeName, classDays, clock12, configFromVersion, defaultMonthlyQuota, endAfterStart, firstStart, normalizeAvailability, setQuotaScope,
  startTimes, teachesOnSunday, windowBounds,
} from '../../shared/academyConfig';

const config: AcademyConfig = {
  version: 1,
  batch_types: [
    { code: 'I', name: 'Individual', min_size: 1, max_size: 1, one_on_one: true, under_size_policy: 'flag', aliases: [], engine_code: 'I', sort_order: 1 },
    { code: 'S', name: 'Squad', min_size: 4, max_size: 4, one_on_one: false, under_size_policy: 'flag', aliases: ['L'], engine_code: 'L', sort_order: 2 },
    { code: 'G', name: 'Group', min_size: 7, max_size: 8, one_on_one: false, under_size_policy: 'flag', aliases: [], engine_code: 'G', sort_order: 3 },
  ],
  levels: [],
  hours: [0, 1, 2, 3, 4, 5].map((d) => ({ weekday: d, is_open: true, opens: '17:00', closes: '21:00' })).concat([{ weekday: 6, is_open: true, opens: '09:00', closes: '15:00' }]),
  class_minutes: 60,
  slot_step_minutes: 60,
  morning: { enabled: false, days: [0, 1, 2, 3, 4, 5], opens: '06:00', closes: '08:00' },
  tournaments: {} as any,
  scheduling: { monthly_quota: 12, quota_mode: 'fixed', level_mixing: 'straight', pattern_source: 'latest_published', tournaments_count_in_quota: true },
};

test('names: students Title Case, coaches UPPERCASE, keep-exact shown as stored', () => {
  assert.equal(displayStudentName('rajagopalan,   sharwin'), 'Rajagopalan, Sharwin');
  assert.equal(displayStudentName('R. K. ARJUN'), 'R. K. Arjun');
  assert.equal(titleCase("o'neil-ray"), "O'Neil-Ray");
  assert.equal(displayStudentName('McDonald', true), 'McDonald');
  assert.equal(displayStudentName('mcdonald'), 'Mcdonald');
  assert.equal(displayCoachName('Paxton'), 'PAXTON');
  assert.equal(displayCoachName('jothi  paxton'), 'JOTHI PAXTON');
  assert.equal(displayCoachName('deVries', true), 'deVries');
  assert.equal(studentLabel('a1', 'CM00001'), 'A1 · CM00001');
  assert.equal(displayStudentName(null), '');
});

test('hours → start times (last start one class before closing); morning only when on and asked', () => {
  assert.deepEqual(startTimes(config, 0), ['17:00', '18:00', '19:00', '20:00']);
  assert.deepEqual(startTimes(config, 6), ['09:00', '10:00', '11:00', '12:00', '13:00', '14:00']);
  assert.deepEqual(startTimes(config, 0, true), ['17:00', '18:00', '19:00', '20:00']);
  const morning = { ...config, morning: { ...config.morning, enabled: true } };
  assert.deepEqual(startTimes(morning, 0, true), ['06:00', '07:00', '17:00', '18:00', '19:00', '20:00']);
  assert.deepEqual(startTimes(morning, 6, true), ['09:00', '10:00', '11:00', '12:00', '13:00', '14:00']);
  assert.equal(clock12('17:00'), '5:00 PM');
  assert.equal(clock12('09:30'), '9:30 AM');
});

test('presets follow the hours; Evening then Sunday combines; Morning only when on', () => {
  const ids = availabilityPresets(config).map((p) => p.id);
  assert.deepEqual(ids, ['evening', 'sunday', 'full', 'none']);
  const p = Object.fromEntries(availabilityPresets(config).map((x) => [x.id, x]));
  const both = p.sunday.apply(p.evening.apply(normalizeAvailability({})));
  assert.deepEqual(both['0'], [['17:00', '21:00']]);
  assert.deepEqual(both['6'], [['09:00', '15:00']]);
  assert.equal(availabilitySummary(both), 'Mon, Tue, Wed, Thu, Fri, Sat, Sun');
  const morning = { ...config, morning: { ...config.morning, enabled: true } };
  const m = Object.fromEntries(availabilityPresets(morning).map((x) => [x.id, x]));
  const withMorning = m.morning.apply(m.evening.apply(normalizeAvailability({})));
  assert.deepEqual(withMorning['2'], [['06:00', '08:00'], ['17:00', '21:00']]);
  // a changed closing time changes the presets
  const late = { ...config, hours: config.hours.map((h) => (h.weekday < 6 ? { ...h, closes: '22:00' } : h)) };
  assert.deepEqual(availabilityPresets(late)[0].apply(normalizeAvailability({}))['1'], [['17:00', '22:00']]);
});

test('availability problems mirror the database rules', () => {
  assert.deepEqual(availabilityProblems(config, normalizeAvailability({ '0': [['17:00', '21:00']] }), false), {});
  assert.ok(availabilityProblems(config, normalizeAvailability({ '0': [['16:00', '18:00']] }), false)['0']);
  assert.ok(availabilityProblems(config, normalizeAvailability({ '0': [['17:00', '17:30']] }), false)['0']);
  assert.ok(availabilityProblems(config, normalizeAvailability({ '0': [['17:00', '19:00'], ['18:00', '20:00']] }), false)['0']);
  const morning = { ...config, morning: { ...config.morning, enabled: true } };
  assert.ok(availabilityProblems(morning, normalizeAvailability({ '1': [['06:00', '08:00']] }), false)['1']);
  assert.deepEqual(availabilityProblems(morning, normalizeAvailability({ '1': [['06:00', '08:00']] }), true), {});
  assert.equal(batchTypeName(config, 'L'), 'Squad');
  assert.equal(batchTypeName(null, 'G'), 'Group');
});

test('Part C1: choosing a From time sets To one hour later, clamped to closing time', () => {
  const monday = windowBounds(config, 0);            // 17:00 … 21:00, hourly
  assert.equal(endAfterStart(monday, '17:00'), '18:00');
  assert.equal(endAfterStart(monday, '19:00'), '20:00');
  assert.equal(endAfterStart(monday, '20:00'), '21:00');
  assert.equal(endAfterStart(monday, '21:00'), '21:00', 'nothing later: stays (the editor shows the problem)');
  assert.equal(endAfterStart(['17:00', '17:30', '18:00', '18:30'], '17:30'), '18:30');
  assert.equal(endAfterStart(['17:00', '17:30', '18:00'], '17:30'), '18:00', 'clamped to the last option');
  assert.equal(endAfterStart(monday, '17:00', 120), '19:00');
});

test('an older version over the configuration of now: what it does not know stays, what was added since is hidden', () => {
  const level = (number: number, more = {}) => ({ number, name: `Level ${number}`, sort_order: number, isolated: false, tournament_day: 'none' as const, tournament_group: null, active: true, ...more });
  const grand = { enabled: false, groups: [], starts: '09:00', ends: '15:00' };
  const old = { ...config, levels: [level(1, { name: 'Old name', tournament_day: 'friday' }), level(2, { tournament_day: 'sunday' })], tournaments: { mode: 'manual', grand } } as any as AcademyConfig;
  const now = {
    ...config, version: 7, engine_rules: { cost_join: -5 }, levels: [level(1), level(2), level(3)],
    batch_types: [...config.batch_types, { ...config.batch_types[2], code: 'D', engine_code: 'D', name: 'Duo' }],
    windows: [{ weekday: 0, name: 'Late', opens: '10:00', closes: '12:00', kind: 'standard', class_minutes: null, slot_step_minutes: null, batch_types: [], levels: [], active: true }],
    coach_rules: { one_class_at_a_time: false, max_parallel_classes: 3, max_students_at_once: null, parallel_same_level_only: false },
    scheduling: { ...config.scheduling, monthly_quota: 8, move_classes_of_closed_days: false },
    tournaments: { mode: 'automatic', auto_from: '2027-02', grand: { ...grand, enabled: true, date_rule: 'last_saturday' } },
  } as any as AcademyConfig;
  const back = configFromVersion(old, now);
  assert.deepEqual(back.levels.map((l) => [l.number, l.name, l.tournament_day, l.active]), [[1, 'Level 1', 'none', true], [2, 'Level 2', 'sunday', true], [3, 'Level 3', 'none', false]]);
  assert.deepEqual(back.batch_types.map((b) => [b.code, b.active]), [['I', true], ['S', true], ['G', true], ['D', false]]);
  assert.deepEqual([back.version, back.scheduling.monthly_quota, back.scheduling.move_classes_of_closed_days, back.coach_rules?.max_parallel_classes], [7, 12, false, 3]);
  assert.deepEqual([back.tournaments.mode, back.tournaments.auto_from, back.tournaments.grand.enabled, back.tournaments.grand.date_rule], ['manual', '2027-02', false, 'last_saturday']);
  assert.deepEqual(back.engine_rules, { cost_join: -5 });
  assert.deepEqual(startTimes(back, 0), startTimes(config, 0), 'a version without windows gives its hours as windows');
  assert.equal(back.windows?.filter((w) => w.kind === 'permission_only' && w.active).length, 0, 'the morning was off');
  assert.deepEqual(configFromVersion(now, now).windows, now.windows);
});

test('class days and the start time a form begins with follow the academy', () => {
  assert.deepEqual([classDays(null), firstStart(null, '18:00')], [[0, 1, 2, 3, 4, 5], '18:00']);
  const open = (days: number[], opens: string, closes: string, sunday: boolean | null): AcademyConfig => ({
    ...config, scheduling: { ...config.scheduling, regular_classes_on_sunday: sunday },
    windows: days.map((d) => ({ weekday: d, name: 'Day', opens, closes, kind: 'standard', class_minutes: null, slot_step_minutes: null, batch_types: [], levels: [], active: true })),
  });
  const usual = open([0, 1, 2, 3, 4, 5, 6], '17:00', '21:00', null);
  assert.deepEqual([classDays(usual), firstStart(usual, '18:00'), teachesOnSunday(usual)], [[0, 1, 2, 3, 4, 5], '18:00', false]);
  const weekend = open([5, 6], '09:00', '12:00', true);
  assert.deepEqual([classDays(weekend), firstStart(weekend, '18:00'), teachesOnSunday(weekend)], [[5, 6], '09:00', true]);
  assert.match(availabilityPresets(open([0, 5], '09:00', '12:00', null))[0].label, /^Day /);
});

test('the monthly quota a student follows: the academy’s, or the batch type’s when each type has its own', () => {
  const c = structuredClone(config);
  c.batch_types[0].monthly_quota = 5;
  c.scheduling.quota_scope = 'academy';
  assert.deepEqual(defaultMonthlyQuota(c, c.batch_types[0].code), { count: c.scheduling.monthly_quota, from: 'the academy' });
  setQuotaScope(c, 'batch_type');
  assert.deepEqual(defaultMonthlyQuota(c, c.batch_types[0].code), { count: 5, from: c.batch_types[0].name });
  assert.ok(c.batch_types.every((b) => b.active === false || b.monthly_quota), 'a type without a number starts with the academy’s');
  assert.equal(defaultMonthlyQuota(c, '').from, 'the academy');
  setQuotaScope(c, 'academy');
  assert.equal(c.batch_types[0].monthly_quota, 5, 'switching back loses nothing');
  // a version from before the choice: a type's number counted as soon as it was there
  const old = structuredClone(c);
  delete old.scheduling.quota_scope;
  assert.equal(configFromVersion(old, c).scheduling.quota_scope, 'batch_type');
  for (const b of old.batch_types) b.monthly_quota = null;
  assert.equal(configFromVersion(old, c).scheduling.quota_scope, 'academy');
});

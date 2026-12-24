/**
 * Class kind (owner 2026-12-23, docs/features/15_class_kind.md): the Tournaments page preview, run through its REAL handler
 * with fakes for the database and the engine (no Supabase, no engine). npm run test:unit / test:offline
 *   • the tournament is EXTRA: the change set only adds the tournament, it never removes a student from their regular class
 *     or cancels one, and it never takes a "last class of the month"
 *   • the tournament carries `extra: true` (it never uses a class of the month) and every player is "added"
 *   • max_size empty = no cap: 60 players are accepted; a set maximum still refuses more
 */
import { test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import type { RouteContext } from '../core/router';
import { tournamentDeps, tournamentRoutes } from '../routes/tournaments';

const COACH = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const ACTOR = { id: '22222222-2222-4222-8222-222222222222', role: 'admin', username: 'admin1', fullName: 'Admin One', isCoach: false } as any;
const original = { ...tournamentDeps };

let maxSize: number | null;
let players: number;
let previews: any[];

const row = (n: number, keeps: boolean) => ({
  student_id: `MKS${String(n).padStart(5, '0')}`, student_name: `Made Up ${n}`, student_level: 'Level 3', batch_type: 'G',
  ...(keeps ? { keeps: { class_id: `CLS_${n}`, date: '2030-03-10', time_slot: '05:00 PM', coach: 'COACH ALPHA' } } : { default: false }),
});

beforeEach(() => {
  maxSize = null;
  players = 3;
  previews = [];
  Object.assign(tournamentDeps, {
    today: () => '2030-03-01',
    admin: () => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { state: 'draft', built_at: '2030-02-20' } }) }) }) }) }),
    config: async () => ({
      tournaments: { enabled: true, max_size: maxSize, grand: {} },
      levels: [{ number: 3, active: true }, { number: 4, active: true }],
      batch_types: [{ code: 'G', engine_code: 'G', name: 'Group', min_size: 1, max_size: 8, one_on_one: false, sort_order: 1, aliases: [], active: true }],
    }),
    identity: async () => ({ idByCode: (code: string) => `id-${code}`, coachKey: () => 'COACH ALPHA' }),
    enginePost: async () => ({
      problems: [], max_size: maxSize, min_size: 2,
      groups: [{ label: 'Level 3 + Level 4 Tournament', levels: ['Level 3', 'Level 4'], coach: 'COACH ALPHA', coach_conflict: null,
                 convert: Array.from({ length: players }, (_, n) => row(n + 1, true)), optional: [row(900, false)], skipped: [] }],
    }),
    previewChangeSet: async (_a: any, kind: string, title: string, months: string[], _input: any, plan: any) => {
      previews.push({ kind, title, months, plan });
      return 'cs-1';
    },
  });
});
after(() => Object.assign(tournamentDeps, original));

const preview = tournamentRoutes.find((r) => r.path === '/api/tournaments/preview')!;
const call = (body: object) => preview.handler({ actor: ACTOR, body, params: {}, req: { method: 'POST', query: {} } } as unknown as RouteContext);
const body = { date: '2030-03-10', start_time: '19:00', end_time: '20:00', levels: [3, 4], coach_ids: [COACH], title: 'Club cup' };

test('the tournament is extra: only the tournament is added, nobody leaves a class or gives one up', async () => {
  const res: any = await call(body);
  assert.equal(res.body?.success ?? res.success ?? true, true);
  const { plan, months } = previews[0];
  assert.deepEqual(plan.ops.map((o: any) => o.op), ['add_class'], 'no remove_student / delete_class');
  assert.equal(plan.ops[0].tournament.extra, true);
  assert.equal(plan.ops[0].compensation_for, undefined, 'a make-up stays on the regular class');
  assert.deepEqual(months, ['2030-03']);
  assert.ok(plan.tournament.groups[0].students.every((s: any) => s.source === 'added' && s.replaced === null));
});

test('no cap when the most-players setting is empty; a set maximum still refuses more', async () => {
  players = 60;
  await call(body);
  assert.equal(previews[0].plan.ops[0].student_ids.length, 60);
  maxSize = 20;
  await assert.rejects(() => call(body), (e: any) => e.status === 422 && /more than the maximum of 20/.test(e.message));
});

test('the audit line of a class made by hand names its kind, and an override its rule and the admin\'s reason', async () => {
  const { editedClass } = await import('../routes/schedule');
  const add = { date: '2030-03-10', time_slot: '07:00 PM', coach_name: 'coach alpha', action_type: 'add', after: { tournament: { kind: 'by_hand' } } };
  assert.equal(editedClass('schedule/exception/apply', add)?.class_kind, 'tournament');
  assert.equal(editedClass('schedule/exception/apply', { ...add, after: {} })?.class_kind, 'regular');
  const over = editedClass('schedule/exception/apply', { ...add, violated_rules: [{ rule_name: 'Tournament Across Levels' }], reason: 'Strong player, owner asked' });
  assert.deepEqual([over?.rule_exception, over?.reason], ['Tournament Across Levels', 'Strong player, owner asked']);
  assert.equal(editedClass('schedule/exception/validate', add), null, 'a check saves nothing and writes no audit line');
});

test('a tournament moved to another month says there that it is one; a move inside the month keeps the class as it is', async () => {
  process.env.VITE_SUPABASE_URL ||= 'http://localhost:9';
  process.env.VITE_SUPABASE_ANON_KEY ||= 'made-up';
  const { giveToCoach, moveProposal } = await import('../../src/features/schedule/changes');
  const cup = { class_id: 'T1', date: '2030-03-31', time_slot: '07:00 PM', coach_name: 'COACH ALPHA', student_level: 'Level 3', batch_type: 'G',
                student_ids: ['S1', 'S2'], tournament: { kind: 'by_hand', label: 'Club cup', levels: ['Level 3'], duration_minutes: 60 } } as any;
  const to = (date: string) => ({ date, time_slot: '07:00 PM', coach_name: 'COACH ALPHA' });
  assert.deepEqual(moveProposal(cup, to('2030-04-02')).after.tournament, cup.tournament);
  assert.equal(moveProposal(cup, to('2030-03-30')).after.tournament, undefined);
  assert.equal(moveProposal({ ...cup, tournament: null }, to('2030-04-02')).after.tournament, undefined, 'a regular class stays one');
  // "Give the class to X": a tournament goes alone, a regular batch for the whole month
  assert.deepEqual(giveToCoach({ coach: 'BETA', batch_name: 'Cup', old_coach: 'ALPHA', class_ids: ['T1'] }, '2030-03'),
    { class_ids: ['T1'], new_coach_name: 'BETA', month: '2030-03' });
  assert.deepEqual(giveToCoach({ coach: 'BETA', batch_name: 'Level 3', old_coach: 'ALPHA' }, '2030-03'),
    { batch_name: 'Level 3', old_coach_name: 'ALPHA', new_coach_name: 'BETA', month: '2030-03' });
});

/**
 * Review 2026-12-24: the class editor checks exactly the steps it saves (features/schedule/changes.ts). Before, a move was checked with
 * the old student list, so a joining student's second class on the new day was saved without anybody seeing it. All data is made up.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.VITE_SUPABASE_URL ||= 'http://localhost:9';
process.env.VITE_SUPABASE_ANON_KEY ||= 'made-up';

const cls = { class_id: 'C1', date: '2030-03-05', time_slot: '05:00 PM', coach_name: 'COACH ALPHA', student_level: 'Level 3', batch_type: 'P',
              student_ids: ['S1', 'S2'], student_names: ['Pupil 1', 'Pupil 2'] } as any;
const people = (...ids: string[]) => ids.map((id) => ({ id, name: `Pupil ${id.slice(1)}` }));
const at = (over: object = {}) => ({ date: cls.date, time_slot: cls.time_slot, coach_name: cls.coach_name, ...over });

test('an edit: who leaves, who joins, then the move with the NEW list', async () => {
  const { editSteps } = await import('../../src/features/schedule/changes');
  const steps = editSteps(cls, people('S2', 'S3'), at({ date: '2030-03-06', time_slot: '06:00 PM' }));
  assert.deepEqual(steps.map((s) => s.action_type), ['remove_student', 'add_student', 'reschedule']);
  const [gone, join, move] = steps;
  assert.deepEqual([gone.affected_student_ids, join.affected_student_ids], [['S1'], ['S3']]);
  assert.deepEqual(join.student_ids, ['S2', 'S3'], 'the seat S1 gives up is free: no false "class is full"');
  assert.deepEqual([move.student_ids, move.after.student_ids, move.affected_student_ids], [['S2', 'S3'], ['S2', 'S3'], ['S2', 'S3']]);
  assert.deepEqual([move.date, move.before.date, move.class_id], ['2030-03-06', '2030-03-05', 'C1']);
});

test('an edit has only the steps it needs', async () => {
  const { editSteps } = await import('../../src/features/schedule/changes');
  assert.deepEqual(editSteps(cls, people('S1', 'S2'), at()), [], 'nothing changed');
  assert.deepEqual(editSteps(cls, people('S1', 'S2'), at({ coach_name: 'COACH BETA' })).map((s) => s.action_type), ['reschedule']);
  assert.deepEqual(editSteps(cls, people('S1'), at()).map((s) => s.action_type), ['remove_student']);
});

test('the same problem found by two steps is one line, and a new one is never hidden by "already like this"', async () => {
  const { mergeChecks } = await import('../../src/features/schedule/changes');
  const v = (reason: string, over: object = {}) => ({ rule_name: 'Past Date', reason, severity: 'hard', overridable: true, ...over }) as any;
  const one = (violations: any[], needsReason = false) => ({ violations, needsReason, blocked: false, overCount: [] });
  const all = mergeChecks([one([v('a', { pre_existing: true })]), one([v('a'), v('b')], true), one([v('b')])]);
  assert.deepEqual(all.violations.map((x: any) => [x.reason, !!x.pre_existing]), [['a', false], ['b', false]]);
  assert.equal(all.needsReason, true);
});

test('"Give the class to X" says which classes stay and why', async () => {
  const { awayNote } = await import('../../src/features/schedule/engineApi');
  assert.equal(awayNote({}), '');
  assert.equal(awayNote({ away_classes_count: 1 }), ' 1 class stays on the list: this coach is away then.');
  assert.equal(awayNote({ away_classes_count: 2, busy_classes_count: 1 }),
    ' 2 classes stay on the list: this coach is away then. 1 class stays on the list: this coach already has a class then.');
});

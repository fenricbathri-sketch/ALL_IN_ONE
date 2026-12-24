/** Excel start: who is who (docs/PLAN_excel_start_2026-12-21.md section 4). Made-up names only. npm run test:unit */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { closeNames, FileStudent, Known, matchFile, normName, StartFile } from './excelMatch';

const student = (row: number, name: string, x: Partial<FileStudent> = {}): FileStudent => ({ row, name, id: '', dob: null, level: 2, batch_type: 'G', monthly_classes: null, free: {}, ...x });
const coach = (row: number, name: string, x = {}) => ({ row, name, dob: null as string | null, designation: '', levels: [2], free: {}, ...x });
const file = (x: Partial<StartFile>): StartFile => ({ month: '2026-03', month_now: { locked: false, classes: 0 }, students: [], coaches: [], schedule: [], problems: [], ...x });
const cls = (date: string, c = 'Coach Anand', start = '17:00') => ({ date, start, coach: c });
const known: Known = {
  students: [
    { id: 'u1', name: 'Arun Demo', code: 'DEMO01', old_codes: ['OLD01'], level: 1, level_unresolved: false, batch_type: 'G', monthly_classes: null, left: false, dob: '2014-03-14' },
    { id: 'u2', name: 'Bhavya Demo', code: 'DEMO02', old_codes: [], level: 2, level_unresolved: false, batch_type: 'G', monthly_classes: null, left: false, dob: null },
    { id: 'u3', name: 'Charan Demo', code: 'DEMO03', old_codes: [], level: 2, level_unresolved: false, batch_type: 'G', monthly_classes: null, left: true, dob: '2013-01-01' },
  ],
  coaches: [{ id: 'k1', name: 'Anand Made Up', keys: ['COACH ANAND', 'ANAND'], left: false, levels: [1, 2], dob: '1990-04-12' }],
};
const verdict = (s: FileStudent) => { const r = matchFile(file({ students: [s] }), known); const p = r.people[0]; return [p.action, p.id ?? null, r.stops.length]; };

test('names: capitals, spaces and dots never matter; close is not the same', () => {
  assert.equal(normName('  arun   k. Demo '), 'ARUN K DEMO');
  for (const [a, b] of [['ARUN K', 'ARUN KUMAR'], ['KUMAR ARUN', 'ARUN KUMAR'], ['ARUNN KUMAR', 'ARUN KUMAR'], ['ARUN', 'ARUN KUMAR']]) assert.ok(closeNames(a, b), `${a} / ${b}`);
  for (const [a, b] of [['ARUN DEMO', 'BHAVYA DEMO'], ['A K', 'ARUN KUMAR'], ['KAVYA', 'KAVIN'], ['', 'ARUN']]) assert.ok(!closeNames(a, b), `${a} / ${b}`);
});

test('the six rules', () => {
  assert.deepEqual(verdict(student(2, 'ARUN demo', { id: 'demo01' })), ['same', 'u1', 0], '1 same ID, name fits');
  assert.deepEqual(verdict(student(2, 'Arun Demo', { id: 'OLD01' })), ['same', 'u1', 0], '1 an old ID');
  assert.deepEqual(verdict(student(2, 'Farah Demo', { id: 'DEMO01' })), ['ask', null, 0], '1 same ID, another name');
  assert.deepEqual(verdict(student(2, 'Arun Demo', { id: 'DEMO01', dob: '2010-01-01' })), ['ask', null, 0], '1 same ID, another birthday');
  assert.deepEqual(verdict(student(2, 'Arun Demo', { dob: '2014-03-14' })), ['same', 'u1', 0], '2 name and birthday');
  assert.deepEqual(verdict(student(2, 'Arun Demo', { dob: '2015-03-14' })), ['new', null, 0], '3 another birthday');
  assert.deepEqual(verdict(student(2, 'Arun Demo')), ['ask', null, 0], '4 no birthday in the file');
  assert.deepEqual(verdict(student(2, 'Bhavya Demo', { dob: '2014-01-01' })), ['ask', null, 0], '4 no birthday in the app');
  assert.deepEqual(verdict(student(2, 'Bhavya D')), ['ask', null, 0], '5 close');
  assert.deepEqual(verdict(student(2, 'Zoya Demo', { id: 'DEMO09' })), ['new', null, 0], '6 unknown');
  assert.deepEqual(verdict(student(2, 'Charan Demo', { id: 'DEMO03' })), ['same', null, 1], 'a past student stops the upload');
});

test('nothing private in what the browser gets', () => {
  const r = matchFile(file({ students: [student(2, 'Arun Demo', { dob: '2014-09-09', id: 'DEMO01' }), student(3, 'Bhavya Demo', { dob: '2012-09-09' })], coaches: [coach(2, 'Coach Anand', { dob: '1980-01-01' })] }), known);
  assert.equal(r.questions.length, 2);
  assert.equal(r.people.find((p) => p.kind === 'coach')!.action, 'new', 'rule 3: the same name with another birthday is another coach');
  assert.doesNotMatch(JSON.stringify([r.shown, r.questions, r.stops, r.notes]), /2014|2012|1980|1990/);
  assert.equal(r.people[0].person.id, null, 'an ID of somebody else is never given to a new student');
});

test('a person the file names by ID is not offered for another row', () => {
  const r = matchFile(file({ students: [student(2, 'Arun Demo', { id: 'DEMO07' }), student(3, 'Arun Demo', { id: 'DEMO01' })] }), known);
  assert.deepEqual(r.people.map((p) => p.action), ['new', 'same']);
});

test('the same name or ID twice in the file', () => {
  assert.match(matchFile(file({ students: [student(2, 'Zoya', { id: 'A1' }), student(3, 'ZOYA')] }), known).stops[0].text, /Give each of them an ID/);
  assert.match(matchFile(file({ students: [student(2, 'Zoya', { id: 'A1' }), student(3, 'Yash', { id: 'a1' })] }), known).stops[0].text, /twice/);
});

test('schedule: seats, levels from the schedule, coaches by their short name', () => {
  const r = matchFile(file({
    students: [student(2, 'Arun Demo', { id: 'DEMO01', level: 4 }), student(3, 'Zoya Demo')], coaches: [coach(2, 'COACH BEENA')],
    schedule: [{ row: 3, name: 'arun demo', id: 'DEMO01', classes: [cls('2026-03-02'), cls('2026-03-04', 'coach beena')] }, { row: 4, name: 'Zoya Demo', id: '', classes: [cls('2026-03-02'), cls('2026-03-05', 'Coach Beena')] }],
  }), known);
  assert.deepEqual(r.stops, []);
  assert.deepEqual([r.classes, r.seats.length], [3, 4]);
  const anand = r.people.find((p) => p.id === 'k1')!;
  assert.deepEqual([anand.action, anand.person.levels], ['same', [4]]);
  assert.ok(r.notes.some((n) => /Coach Anand: Level 4 added from the schedule/i.test(n.text)));
  assert.ok(r.notes.some((n) => /COACH BEENA: Level 4 added/.test(n.text)));
  assert.deepEqual(r.shown.find((p) => p.name === 'Arun Demo')!.changes, ['Level 1 → 4']);
});

test('running a Sunday tournament does not make a coach a coach of its levels', () => {
  const sunday = '2026-03-01', monday = '2026-03-02';
  const levels = (people: [number, Partial<FileStudent>][], date: string, sunday_tournaments?: StartFile['sunday_tournaments']) => matchFile(file({
    sunday_tournaments, students: people.map(([level, x], i) => student(i + 2, `Zoya ${'ABCDEF'[i].repeat(4)}`, { level, ...x })), coaches: [coach(2, 'COACH BEENA')],
    schedule: people.map((_, i) => ({ row: i + 3, name: `Zoya ${'ABCDEF'[i].repeat(4)}`, id: '', classes: [cls(date, 'Coach Beena', '10:00')] })),
  }), known).people.find((p) => p.kind === 'coach')!.person.levels;
  const rule = { levels: [3, 4, 5, 6], batch_types: ['G'] };
  assert.deepEqual(levels([[3, {}], [4, {}]], sunday, rule), [2], 'a tournament: no level is added');
  assert.deepEqual(levels([[3, {}], [1, {}]], sunday, rule), [2], 'one of them may play: the engine makes the whole class a tournament');
  assert.deepEqual(levels([[3, {}]], sunday, rule), [2, 3], 'nobody plays alone: a regular class');
  assert.deepEqual(levels([[1, {}], [1, {}]], sunday, rule), [1, 2], 'nobody of them may play');
  assert.deepEqual(levels([[3, { batch_type: 'I' }], [3, { batch_type: 'I' }]], sunday, rule), [2, 3], 'nor this batch type');
  assert.deepEqual(levels([[3, {}], [4, {}]], monday, rule), [2, 3, 4], 'a Monday is teaching');
  for (const none of [null, undefined]) assert.deepEqual(levels([[3, {}], [4, {}]], sunday, none), [2, 3, 4], 'regular Sundays, or an engine from before');
});

test('a coach written two ways is one coach; the same name without a birthday is asked, a typing error too', () => {
  const run = (coaches: any[], names: string[]) => {
    const r = matchFile(file({ students: [student(2, 'Zoya')], coaches, schedule: [{ row: 3, name: 'Zoya', id: '', classes: names.map((n, i) => cls(`2026-03-0${i + 2}`, n)) }] }), known);
    return [r.people.filter((p) => p.kind === 'coach').map((p) => p.action), new Set(r.seats.map((s) => s.coach)).size, r.stops.length];
  };
  assert.deepEqual(run([coach(2, 'Anand Made Up', { dob: '1990-04-12' })], ['Anand', 'COACH ANAND']), [['same'], 1, 0]);
  assert.deepEqual(run([coach(2, 'Anand Made Up')], ['Anand']), [['ask'], 1, 0]);
  assert.deepEqual(run([], ['Anand', 'Coach Anand']), [['same'], 1, 0], 'both names are the app\'s own for one coach');
  assert.deepEqual(run([], ['Anamd']), [['ask'], 1, 0], 'one letter from a short name');
  assert.deepEqual(run([coach(2, 'Coach Anand')], ['Coach Anand']), [['ask'], 1, 0], 'no birthday in the file');
});

test('a class outside the opening hours is said', () => {
  const at = (start: string) => matchFile(file({ students: [student(2, 'Zoya')], schedule: [{ row: 3, name: 'Zoya', id: '', classes: [cls('2026-03-02', 'Coach Anand', start)] }] }),
    { ...known, hours: [{ weekday: 0, opens: '17:00', closes: '21:00' }] }).notes.filter((n) => /AM or PM/.test(n.text)).length;
  assert.deepEqual([at('05:00'), at('17:00')], [1, 0]);
});

test('schedule: what cannot be placed stops the upload', () => {
  const stops = (schedule: StartFile['schedule'], extra: Partial<StartFile> = {}) => matchFile(file({ students: [student(2, 'Zoya', { id: 'A1' }), student(3, 'Zoya', { id: 'A2' })], coaches: [coach(2, 'Coach Beena')], schedule, ...extra }), known).stops.map((s) => s.text).join(' | ');
  assert.match(stops([{ row: 3, name: 'Zoya', id: '', classes: [cls('2026-03-02')] }]), /Write the ID/);
  assert.match(stops([{ row: 3, name: 'Nobody', id: '', classes: [] }]), /not on the Students sheet/);
  assert.match(stops([{ row: 3, name: 'Yash', id: 'A1', classes: [] }]), /is Zoya on the Students sheet/);
  assert.match(stops([{ row: 3, name: 'Zoya', id: 'A1', classes: [cls('2026-03-02', 'Coach Beeena')] }]), /write the name the same way/);
  assert.match(stops([{ row: 3, name: 'Zoya', id: 'A1', classes: [cls('2026-03-02')] }, { row: 4, name: 'Zoya', id: 'A1', classes: [cls('2026-03-02', 'Coach Beena')] }]), /two coaches/);
  assert.match(stops([{ row: 3, name: 'Zoya', id: 'A1', classes: [cls('2026-03-02')] }], { month_now: { locked: true, classes: 9 } }), /published and locked/);
});

test('answers on the check screen; a wrong one stays a question; two rows cannot be one person', () => {
  const f = file({ students: [student(2, 'Bhavya Demo'), student(3, 'Bhavya D')] });
  const act = (a: any) => { const r = matchFile(f, known, a); return [r.people.map((p) => p.action), r.stops.length]; };
  assert.deepEqual(act({}), [['ask', 'ask'], 0]);
  assert.deepEqual(act({ s2: { answer: 'same', id: 'u2' }, s3: { answer: 'new' } }), [['same', 'new'], 0]);
  assert.deepEqual(act({ s2: { answer: 'same', id: 'u1' }, s3: { answer: 'left_out' } }), [['ask', 'left_out'], 0]);
  assert.deepEqual(act({ s2: { answer: 'same', id: 'u2' }, s3: { answer: 'same', id: 'u2' } }), [['same', 'same'], 1]);
});

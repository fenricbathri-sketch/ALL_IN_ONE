/**
 * CUST-01 (full fix 2026-12-23): the student ID counter after 999. An ID is the batch type's start + level + a three-digit
 * number (CMG3001 … CMG3999). Before the fix, lpad() cut the number 1000 to "100", so a full level was given an ID that an
 * earlier student already had, or the search for a free one never ended. Now a level with every number used is refused with a
 * clear message, nothing is saved, and no ID ever changes. Run: npx tsx --test scripts/db/studentIdCounter.test.ts
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestDb, TestDb } from './harness';

const EVENINGS = { 0: [['17:00', '21:00']], 2: [['17:00', '21:00']], 4: [['17:00', '21:00']] };
let t: TestDb;
let admin: string;
const one = async (sql: string, params: unknown[] = []) => Object.values((await t.service(sql, params))[0])[0] as any;
const save = (name: string, level: number) =>
  t.service<any>(`select public.student_save($1, null, $2::jsonb) as r`,
    [admin, JSON.stringify({ full_name: name, level, batch_type: 'G', availability: EVENINGS, region_timezone: 'Asia/Kolkata' })]);
const addStudent = async (name: string, level: number) => (await save(name, level))[0].r.id as string;
const code = (id: string) => one(`select student_code from public.students where id = $1`, [id]);
const counter = (level: number) => one(`select last_number from public.student_id_counters where batch_type = 'G' and level = $1`, [level]);
const setCounter = (level: number, n: number) =>
  t.service(`insert into public.student_id_counters (batch_type, level, last_number) values ('G', $1, $2)
             on conflict (batch_type, level) do update set last_number = excluded.last_number`, [level, n]);
const students = () => one(`select count(*)::int from public.students`);
/** Old IDs kept on a student (the ID re-issue keeps them for good); written past the trigger, as only that migration can. */
const keepOldCodes = async (id: string, codes: string[]) => {
  await t.db.exec(`set session_replication_role = replica`);
  try {
    await t.db.query(`update public.students set previous_codes = $2 where id = $1`, [id, codes]);
  } finally {
    await t.db.exec(`set session_replication_role = default`);
  }
};

before(async () => {
  t = await createTestDb();
  admin = await t.createAccount({ role: 'admin' });
});
after(async () => t.close());

test('998 and 999 are given as before; 1000 is refused with a clear message, nothing saved, the counter unchanged', async () => {
  await setCounter(3, 997);
  assert.equal(await code(await addStudent('Ada Demo', 3)), 'CMG3998');
  assert.equal(await code(await addStudent('Ben Demo', 3)), 'CMG3999');
  const before = await students();
  await assert.rejects(save('Cara Demo', 3), (e: any) => {
    assert.match(String(e.message), /no student ID is left/i);
    assert.match(String(e.message), /CMG3001.*CMG3999/);
    return true;
  });
  assert.equal(await students(), before);           // no student without an ID, no half-saved row
  assert.equal(await counter(3), 999);              // the refused try did not move the counter
  // the other levels are untouched (a two-digit level keeps three digits after it: CMG10001)
  assert.equal(await code(await addStudent('Dev Demo', 4)), 'CMG4001');
  assert.equal(await code(await addStudent('Eli Demo', 1)), 'CMG1001');
  assert.equal(await code(await addStudent('Fay Demo', 10)), 'CMG10001');
});

test('numbers held as old IDs or by another student are skipped; the last free one is found; then a bounded refusal', async () => {
  const keeper = await addStudent('Gil Demo', 6);                         // CMG6001
  assert.equal(await code(keeper), 'CMG6001');
  await keepOldCodes(keeper, ['CMG6992', 'CMG6993', 'CMG6994', 'CMG6995', 'CMG6996', 'CMG6997', 'CMG6999']);
  await setCounter(6, 991);
  assert.equal(await code(await addStudent('Hal Demo', 6)), 'CMG6998');  // 992..997 are old IDs: skipped
  // 999 is an old ID too and nothing is left: before the fix this gave CMG6100 (a cut 1000)
  await assert.rejects(save('Ivy Demo', 6), /no student ID is left/i);
  assert.equal(await counter(6), 998);
  // the IDs already given never change
  assert.equal(await code(keeper), 'CMG6001');
});

test('a batch type with its own ID start: the same limit, the message names that start', async () => {
  await t.service(`update public.academy_batch_types set student_id_prefix = 'ZQ' where code = 'G'`);
  await setCounter(8, 999);
  await assert.rejects(save('Jo Demo', 8), (e: any) => /ZQ8001.*ZQ8999/.test(String(e.message)));
  await setCounter(9, 0);
  assert.equal(await code(await addStudent('Kai Demo', 9)), 'ZQ9001');
  await t.service(`update public.academy_batch_types set student_id_prefix = null where code = 'G'`);
});

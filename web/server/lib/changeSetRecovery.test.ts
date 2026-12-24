/**
 * DB-05 (2026-12-23): failure boundaries of a change set (server/core/changeSets.ts) with stand-ins for the database and
 * the engine. Once both sides saved a change, a re-sync that cannot be queued never reverts it; a holiday is never undone
 * while its make-up classes could not be looked up; a failed bookkeeping step still reverts the engine side; Undo with
 * several make-ups undoes each one first, and a second Undo is refused. An Undo that would put somebody in two classes at
 * one time is refused by the engine before the first step (review 2026-12-24).
 */
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { applyChangeSet, changeSetDeps, undoChangeSet } from '../core/changeSets';
import { HttpError } from '../core/http';

const real = { ...changeSetDeps };
afterEach(() => Object.assign(changeSetDeps, real));

const ACTOR = { id: '00000000-0000-4000-8000-000000000009', role: 'super_admin', username: 'admin1', fullName: 'Admin One', email: 'a@x.invalid', isCoach: false, canApprove: true } as any;
const HOLIDAY_SET = '10000000-0000-4000-8000-000000000001';
const MAKEUP_A = '10000000-0000-4000-8000-00000000000a';
const MAKEUP_B = '10000000-0000-4000-8000-00000000000b';

function stage(opts: { sets: Record<string, any>; tables?: Record<string, { data?: any; error?: any }>; rpcFail?: Record<string, Error>; undoClash?: string }) {
  const calls: { kind: string; name: string; args?: any }[] = [];
  const sets = opts.sets;
  changeSetDeps.rpc = (async (name: string, args: any) => {
    calls.push({ kind: 'rpc', name, args });
    if (opts.rpcFail?.[name]) throw opts.rpcFail[name];
    if (name.endsWith('_undo_blockers')) return [];
    if (name === 'change_set_undone') { sets[args.p_id].status = 'undone'; return { ok: true }; }
    if (name === 'change_set_applied') { sets[args.p_id].status = 'applied'; return { ok: true }; }
    return { ok: true };
  }) as any;
  changeSetDeps.admin = () => ({
    from(table: string) {
      const filters: Record<string, unknown> = {};
      const b: any = {
        select: () => b,
        eq: (c: string, v: unknown) => { filters[c] = v; return b; },
        maybeSingle: () => b,
        then: (resolve: (v: any) => void) => {
          calls.push({ kind: 'read', name: table, args: { ...filters } });
          if (table === 'change_sets') return resolve({ data: sets[String(filters.id)] || null, error: null });
          return resolve(opts.tables?.[table] || { data: null, error: null });
        },
      };
      return b;
    },
  });
  changeSetDeps.schedulerFetch = (async (path: string, o: any) => {
    calls.push({ kind: 'engine', name: path, args: o?.body });
    if (path.endsWith('/apply-many')) return { status: 200, json: { exception_ids: ['EXC_1'], results: [{ index: 0, exception_id: 'EXC_1', month: '2027-01', class_id: 'CLS_EXC_1' }] } };
    if (path.endsWith('/revert-many') && o?.body?.check && opts.undoClash) return { status: 409, json: { detail: opts.undoClash } };
    if (path.endsWith('/revert-many')) return { status: 200, json: { reverted: o?.body?.dry_run ? [] : o?.body?.exception_ids || [] } };
    return { status: 404, json: {} };
  }) as any;
  return calls;
}

const set = (id: string, kind: string, status: string, extra: object = {}) =>
  ({ id, kind, status, title: 't', months: ['2027-01'], plan: { ops: [{ op: 'add_class' }] }, exception_ids: [`EXC_${id.slice(-1)}`], ...extra });

test('apply: both sides saved, the re-sync cannot be queued: the change stays and the answer says so', async () => {
  const calls = stage({ sets: { [HOLIDAY_SET]: set(HOLIDAY_SET, 'bulk', 'preview') } });
  const res: any = await applyChangeSet(ACTOR, HOLIDAY_SET, async () => { throw new HttpError(500, 'queue down'); });
  assert.equal(res.resync_failed, true);
  assert.ok(!calls.some((c) => c.name.endsWith('/revert-many')), 'the engine side is never reverted after the bookkeeping');
  assert.ok(!calls.some((c) => c.name === 'change_set_mark'), 'never marked failed');
});

test('apply: the bookkeeping fails: the engine side is reverted and the change is marked failed (unchanged)', async () => {
  const calls = stage({ sets: { [HOLIDAY_SET]: set(HOLIDAY_SET, 'bulk', 'preview') }, rpcFail: { change_set_applied: new HttpError(500, 'db down') } });
  await assert.rejects(applyChangeSet(ACTOR, HOLIDAY_SET, async () => undefined), /db down/);
  assert.ok(calls.some((c) => c.name.endsWith('/revert-many') && c.args.exception_ids.includes('EXC_1')));
  assert.ok(calls.some((c) => c.name === 'change_set_mark' && c.args.p_status === 'failed'));
});

for (const failing of ['holidays', 'absence_cases']) {
  test(`undo a holiday: the ${failing} look-up fails: nothing is undone (never read as "no make-ups")`, async () => {
    const calls = stage({
      sets: { [HOLIDAY_SET]: set(HOLIDAY_SET, 'holiday', 'applied') },
      tables: failing === 'holidays'
        ? { holidays: { error: { message: 'timeout' } } }
        : { holidays: { data: { id: 'h1' } }, absence_cases: { error: { message: 'timeout' } } },
    });
    await assert.rejects(undoChangeSet(ACTOR, HOLIDAY_SET, 'test', async () => undefined), (e: any) => e instanceof HttpError && e.status === 503);
    assert.ok(!calls.some((c) => c.kind === 'engine'), 'the engine reverted nothing');
    assert.ok(!calls.some((c) => c.name === 'change_set_undone'));
  });
}

test('undo a holiday with two make-ups: each make-up first, then the holiday; a second Undo is refused', async () => {
  const sets = {
    [HOLIDAY_SET]: set(HOLIDAY_SET, 'holiday', 'applied'),
    [MAKEUP_A]: set(MAKEUP_A, 'holiday_compensation', 'applied'),
    [MAKEUP_B]: set(MAKEUP_B, 'holiday_compensation', 'applied', { months: ['2027-02'] }),
  };
  const calls = stage({ sets, tables: { holidays: { data: { id: 'h1' } }, absence_cases: { data: [{ change_set_id: MAKEUP_A }, { change_set_id: MAKEUP_B }, { change_set_id: MAKEUP_A }] } } });
  const res: any = await undoChangeSet(ACTOR, HOLIDAY_SET, 'test', async () => undefined);
  const undone = calls.filter((c) => c.name === 'change_set_undone').map((c) => c.args.p_id);
  assert.deepEqual(undone, [MAKEUP_A, MAKEUP_B, HOLIDAY_SET], 'each make-up once, before the holiday');
  assert.deepEqual(res.months.sort(), ['2027-01', '2027-02']);
  await assert.rejects(undoChangeSet(ACTOR, HOLIDAY_SET, 'again', async () => undefined), (e: any) => e instanceof HttpError && e.status === 409);
});

test('undo a holiday: everything is checked in one question first; a clash undoes nothing, not even a make-up', async () => {
  const sets = () => ({
    [HOLIDAY_SET]: set(HOLIDAY_SET, 'holiday', 'applied'),
    [MAKEUP_A]: set(MAKEUP_A, 'holiday_compensation', 'applied', { months: ['2027-02'] }),
  });
  const tables = { holidays: { data: { id: 'h1' } }, absence_cases: { data: [{ change_set_id: MAKEUP_A }] } };
  const text = "Can't undo: Pupil 1 is in another class at the same time on 2027-01-05 (06:00 PM). Nothing was changed.";
  const clash = stage({ sets: sets(), tables, undoClash: text });
  await assert.rejects(undoChangeSet(ACTOR, HOLIDAY_SET, 'test', async () => undefined), (e: any) => e instanceof HttpError && e.status === 409 && e.message === text);
  assert.ok(!clash.some((c) => c.name === 'change_set_undone'), 'no change set is marked undone');
  assert.ok(clash.filter((c) => c.name.endsWith('/revert-many')).every((c) => c.args.dry_run === true), 'the engine reverted nothing');

  const fine = stage({ sets: sets(), tables });
  await undoChangeSet(ACTOR, HOLIDAY_SET, 'test', async () => undefined);
  const asked = fine.filter((c) => c.name.endsWith('/revert-many')).map((c) => c.args);
  assert.deepEqual([asked[0].dry_run, asked[0].check, [...asked[0].exception_ids].sort(), [...asked[0].months].sort()], [true, true, ['EXC_1', 'EXC_a'], ['2027-01', '2027-02']]);
  assert.deepEqual(asked.slice(1).map((a) => [a.exception_ids, a.check]), [[['EXC_a'], undefined], [['EXC_1'], undefined]], 'then each one, without asking again');
});

test('undo: saved, but the re-sync cannot be queued: reported, not an error', async () => {
  stage({ sets: { [HOLIDAY_SET]: set(HOLIDAY_SET, 'bulk', 'applied') } });
  const res: any = await undoChangeSet(ACTOR, HOLIDAY_SET, 'test', async () => { throw new Error('queue down'); });
  assert.equal(res.resync_failed, true);
});

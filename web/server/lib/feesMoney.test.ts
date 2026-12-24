/**
 * APP-05 (full fix 2026-12-23): the server reads a fee amount strictly. Only a number or a decimal string with at most two
 * decimals is an amount; blank means "no amount" only where the database fills it in (a payment takes the month's fee).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { feeRoutes, money } from '../routes/fees';

const refused = (v: unknown, allowNull = true) => assert.throws(() => money(v, allowNull), (e: any) => e.status === 400, `refuses ${JSON.stringify(v)}`);

test('explicit zero and ordinary amounts are kept exactly', () => {
  assert.deepEqual([money(0), money('0'), money('0.00'), money(1500), money('1500.5'), money(' 1500.50 '), money(10_000_000), money('0.01')],
    [0, 0, 0, 1500, 1500.5, 1500.5, 10_000_000, 0.01]);
  assert.equal(money(19.99, false), 19.99);
});

test('blank is "no amount" only where allowed; null is never a zero fee', () => {
  for (const v of [undefined, null, '', '   ']) assert.equal(money(v), null);
  for (const v of [undefined, null, '', '   ']) refused(v, false);
});

test('nothing else turns into a number', () => {
  for (const v of [false, true, [], [5], {}, 'abc', '12,5', '0x10', '1e3', '-0', '+5', '.5', '5.', 'NaN', 'Infinity']) refused(v);
  for (const v of [NaN, Infinity, -Infinity, -1, -0.01, 10_000_000.01, '100000000']) refused(v);
});

test('more than two decimals is refused, not rounded', () => {
  for (const v of [12.345, '12.345', 0.001, '1500.505']) refused(v);
  assert.equal(money(0.1 + 0.2), 0.3, 'a float sum of two decimals still reads as 0.30');
});

test('LOG-001: a payment key that is not a real one is refused before anything is saved', async () => {
  const record = feeRoutes.find((r) => r.method === 'POST' && r.path === '/api/fees/payments')!;
  const id = '00000000-0000-4000-8000-000000000001';
  for (const request_key of ['again', '', 7, {}])
    await assert.rejects(record.handler({ actor: { id }, body: { student_id: id, year: 2026, month: 1, amount: 20, request_key } } as any), (e: any) => e.status === 400, JSON.stringify(request_key));
});

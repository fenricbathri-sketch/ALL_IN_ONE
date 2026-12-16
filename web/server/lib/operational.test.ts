/** The numbers of the operational donuts (shared/operational.ts) and the one Refresh (src/lib/reads.ts). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { fulfillBand, fulfillment, fulfillmentOf, pctText, recoveryOf, seatFigures, seatTotals, sharePct } from '../../shared/operational';
import { didNotArrive, readsOf, trackRead } from '../../src/lib/reads';

test('no figure ever becomes NaN% or Infinity%', () => {
  for (const bad of [0, -3, null, undefined, NaN, Infinity, 'x']) {
    assert.equal(sharePct(3, bad), null, `whole = ${String(bad)}`);
    assert.equal(pctText(sharePct(3, bad)), '—');
    assert.equal(sharePct(bad, 8), 0, `part = ${String(bad)}`);
  }
  assert.equal(sharePct(9, 8), 100);
});

test('schedule fulfillment: the bands of the spec, at their edges', () => {
  const at: [number, string][] = [[100, 'full'], [90, 'full'], [89, 'good'], [70, 'good'], [69, 'mid'], [45, 'mid'], [44, 'low'], [20, 'low'], [19, 'critical'], [0, 'critical']];
  for (const [p, band] of at) assert.equal(fulfillBand(p), band, `${p}%`);
  assert.deepEqual(fulfillment(3, 5), { scheduled: 3, missing: 2, target: 5, pct: 60, band: 'mid' });
  assert.equal(fulfillment(7, 5).missing, 0, 'more than the target is not a negative gap');
  assert.equal(fulfillment(2, 0).pct, null);
});

test('fulfillment of any number of cards adds up the counts, not the percentages', () => {
  assert.equal(fulfillmentOf([]).pct, null);
  const r = fulfillmentOf([{ scheduled: 1, required: 2 }, { scheduled: 9, required: 10 }, { scheduled: 4 }, { required: 0 }]);
  assert.deepEqual([r.scheduled, r.target, r.pct, r.cards], [10, 12, 83, 2]);
  const many = fulfillmentOf(Array.from({ length: 57 }, () => ({ scheduled: 3, required: 4 })));
  assert.deepEqual([many.scheduled, many.target, many.pct], [171, 228, 75]);
});

test('seats: open and filled always add up to the capacity, for any capacity', () => {
  assert.deepEqual(seatFigures({ capacity: 8, open_seats: 7 }), { open: 7, filled: 1, capacity: 8, openPct: 88, someDates: false });
  assert.deepEqual(seatFigures({ capacity: 4, open_seats: 0, open_seats_some_dates: 2 }), { open: 2, filled: 2, capacity: 4, openPct: 50, someDates: true });
  assert.deepEqual(seatFigures({ capacity: 4, open_seats: 9 }), { open: 4, filled: 0, capacity: 4, openPct: 100, someDates: false });
  assert.equal(seatFigures({ capacity: 0, open_seats: 0 }).openPct, null);
  const all = seatTotals([{ capacity: 8, open_seats: 7 }, { capacity: 4, open_seats: 0, open_seats_some_dates: 2 }]);
  assert.deepEqual([all.open, all.filled, all.capacity, all.someDatesSeats], [9, 3, 12, 2]);
});

test('recovery: cancelled, closed and undone cases count on neither side', () => {
  const r = recoveryOf(['rescheduled', 'rescheduled', 'rescheduled', 'open', 'on_hold', 'cancelled', 'auto_closed', 'undone'].map((status) => ({ status })));
  assert.deepEqual(r, { recovered: 3, open: 1, onHold: 1, pending: 2, total: 5, pct: 60 });
  assert.equal(recoveryOf([]).pct, null);
});

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const fails = (status: number, message: string) => Object.assign(new Error(message), { status });

test('Refresh waits for every read, also the ones a screen starts after the first answer', async () => {
  let second = false;
  const failed = await readsOf(() => {
    void trackRead(wait(30)).then(() => trackRead(wait(60).then(() => void (second = true))));
  }, { quietMs: 40 });
  assert.equal(second, true);
  assert.deepEqual(failed, []);
});

test('Refresh reports a failed read even when the screen handled the error quietly, and never a refusal', async () => {
  const quiet = (p: Promise<unknown>) => void trackRead(p).catch(() => undefined);
  const failed = await readsOf(() => {
    quiet(Promise.reject(fails(500, 'The database did not answer.')));
    quiet(Promise.reject(fails(500, 'The database did not answer.')));
    quiet(Promise.reject(fails(0, 'The connection was lost.')));
    quiet(Promise.reject(fails(423, 'locked')));
    quiet(Promise.reject(fails(403, 'not yours')));
    quiet(Promise.reject(fails(404, 'none')));
  }, { quietMs: 40 });
  assert.deepEqual(failed, ['The database did not answer.', 'The connection was lost.']);
  // and a failure outside a refresh is nobody's business here
  await trackRead(Promise.reject(fails(500, 'later'))).catch(() => undefined);
  assert.deepEqual(await readsOf(() => undefined, { quietMs: 20 }), []);
});

test('a page keeps its data only when the new data did not arrive, and clears it when the server refused', () => {
  for (const status of [0, 408, 429, 500, 503]) assert.equal(didNotArrive({ status, message: 'x' }), true, String(status));
  assert.equal(didNotArrive(new TypeError('Failed to fetch')), true); // no connection: no status at all
  for (const status of [401, 403, 404, 423]) assert.equal(didNotArrive({ status, message: 'x' }), false, String(status));
});

test('Refresh gives up waiting on a server that never answers, and says so', async () => {
  const failed = await readsOf(() => void trackRead(wait(400)), { quietMs: 40, limitMs: 120 });
  assert.match(failed[0], /longer than usual/);
});

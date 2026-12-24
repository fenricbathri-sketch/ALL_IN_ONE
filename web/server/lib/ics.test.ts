import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildIcs } from './ics';

test('buildIcs escapes text and defaults to 60 minutes', () => {
  const ics = buildIcs('My, schedule', [{ uid: 'K1', date: '2026-11-03', start: '19:00:00', summary: 'Beginner 1; Group' }], new Date('2026-11-01T00:00:00Z'));
  assert.ok(ics.includes('X-WR-CALNAME:My\\, schedule'));
  assert.ok(ics.includes('DTSTART:20261103T190000'));
  assert.ok(ics.includes('DTEND:20261103T200000'));
  assert.ok(ics.includes('SUMMARY:Beginner 1\\; Group'));
  assert.ok(ics.endsWith('END:VCALENDAR\r\n'));
});

/** What a calendar app does with folded lines: a line that starts with a space belongs to the one before. */
const unfold = (ics: string) => ics.replace(/\r\n /g, '').split('\r\n');
const longest = (ics: string) => Math.max(...ics.split('\r\n').map((l) => Buffer.byteLength(l, 'utf8')));

test('long lines are folded at 75 bytes without cutting a character in two', () => {
  for (const text of ['a'.repeat(65) + '\u{1F600}', 'A'.repeat(61) + '\u{1F600} end', '\u68CB'.repeat(55), '\u00E9'.repeat(200), 'x'.repeat(300)]) {
    const ics = buildIcs('Schedule', [{ uid: 'K1', date: '2026-11-03', start: '19:00:00', summary: text, description: text }]);
    assert.ok(longest(ics) <= 75, `${longest(ics)} bytes in one line`);
    assert.equal(Buffer.from(ics, 'utf8').toString('utf8'), ics, 'no half characters');
    const lines = unfold(ics);
    assert.ok(lines.includes(`SUMMARY:${text}`), 'the text comes back exactly');
    assert.ok(lines.includes(`DESCRIPTION:${text}`));
  }
});

test('a long academy name is folded too', () => {
  const name = 'Schach f\u00FCr Kinder '.repeat(9).trim();
  const ics = buildIcs(name, []);
  assert.ok(longest(ics) <= 75, `${longest(ics)} bytes in one line`);
  assert.ok(unfold(ics).includes(`X-WR-CALNAME:${name}`));
});

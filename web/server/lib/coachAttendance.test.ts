/**
 * Group K, K1: the Coach Attendance formulas (docs/features/10 §4 item 1.4) — npm run test:unit / test:offline
 *   • 20 regular classes all held = 100%; 2 absent = 90% / 10%; N/A (null), never 0%, when there is no regular class
 *   • extra classes never lift the percentage above 100% and never hide a regular absence; cancelled classes don't count
 *   • leave days = distinct dates with a regular absence; Week 1–n run Sunday–Saturday, clipped to the month (4–6 weeks)
 *   • calendar dates only: no UTC-midnight drift, Feb 29 exists only in leap years
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  academyToday, addDaysYmd, classDistribution, CoachAttendanceRow, drawerFilter, formatPct, isMonth, isYmd, monthRange,
  monthsBetween, summarize, weekBreakdown, weekdayOf, weekRange, dayLabelOf, heldCount, monthLabelOf, monthOfWeek, rangeLabelOf,
} from '../../shared/coachAttendance';

type R = Pick<CoachAttendanceRow, 'class_date' | 'class_origin' | 'status'>;
const reg = (day: number, status: R['status'], month = '2026-03'): R => ({ class_date: `${month}-${String(day).padStart(2, '0')}`, class_origin: 'REGULAR', status });
const extra = (day: number, status: R['status'], month = '2026-03'): R => ({ ...reg(day, status, month), class_origin: 'EXTRA' });
const days = (n: number, status: R['status']) => Array.from({ length: n }, (_, i) => reg(i + 1, status));

test('20 regular classes, all held → 100%; with 2 absences → 90% attendance, 10% absence', () => {
  const full = summarize(days(20, 'PRESENT'));
  assert.deepEqual([full.S_reg, full.P_reg, full.A_reg, full.attendance_pct, full.absence_pct], [20, 20, 0, 100, 0]);
  const two = summarize([...days(18, 'PRESENT'), reg(19, 'ABSENT'), reg(20, 'ABSENT')]);
  assert.deepEqual([two.S_reg, two.A_reg, two.attendance_pct, two.absence_pct, two.leave_days], [20, 2, 90, 10, 2]);
  assert.equal(formatPct(two.attendance_pct), '90%');
});

test('no regular class in the period → N/A (null), never 0% — also when there are only extras or cancellations', () => {
  for (const rows of [[], [extra(3, 'PRESENT'), extra(4, 'PRESENT')], [reg(5, 'CANCELLED')]]) {
    const s = summarize(rows);
    assert.equal(s.S_reg, 0);
    assert.equal(s.attendance_pct, null);
    assert.equal(s.absence_pct, null);
    assert.equal(formatPct(s.attendance_pct), 'N/A');
  }
});

test('extra classes never push above 100% and never mask a regular absence', () => {
  const s = summarize([...days(20, 'PRESENT'), extra(21, 'PRESENT'), extra(22, 'PRESENT'), extra(23, 'PRESENT')]);
  assert.deepEqual([s.S_reg, s.E_total, s.E_conducted, s.attendance_pct, s.total_conducted], [20, 3, 3, 100, 23]);
  const masked = summarize([...days(18, 'PRESENT'), reg(19, 'ABSENT'), reg(20, 'ABSENT'), extra(25, 'PRESENT'), extra(26, 'PRESENT')]);
  assert.equal(masked.attendance_pct, 90, 'two make-up classes do not cancel out two regular absences');
  assert.equal(masked.absence_pct, 10);
  assert.equal(masked.total_conducted, 20, 'P_reg 18 + E_conducted 2');
  // an extra class the coach missed is not a regular absence either
  const missedExtra = summarize([...days(10, 'PRESENT'), extra(12, 'ABSENT'), extra(13, 'PENDING')]);
  assert.deepEqual([missedExtra.A_reg, missedExtra.attendance_pct, missedExtra.E_total, missedExtra.E_conducted, missedExtra.leave_days], [0, 100, 2, 0, 0]);
});

test('cancelled classes are left out of S_reg; pending classes count as held until an admin says otherwise', () => {
  const s = summarize([...days(8, 'PRESENT'), reg(9, 'CANCELLED'), reg(10, 'CANCELLED'), reg(11, 'PENDING'), reg(12, 'ABSENT'), extra(13, 'CANCELLED')]);
  assert.deepEqual([s.S_reg, s.P_reg, s.A_reg, s.U_reg, s.C_reg, s.E_total, s.E_cancelled, s.classes], [10, 8, 1, 1, 2, 0, 1, 13]);
  assert.equal(s.attendance_pct, 90);
  assert.equal(s.absence_pct, 10);
});

test('percentages: one decimal, exact at the .x5 boundary, always inside [0, 100]', () => {
  // 1 absent of 8 = 87.5 / 12.5 exactly (no 87.49999…)
  const s = summarize([...days(7, 'PRESENT'), reg(8, 'ABSENT')]);
  assert.deepEqual([s.attendance_pct, s.absence_pct], [87.5, 12.5]);
  assert.equal(formatPct(s.attendance_pct), '87.5%');
  // 1 of 3 = 66.7 / 33.3
  const t = summarize([reg(1, 'PRESENT'), reg(2, 'PRESENT'), reg(3, 'ABSENT')]);
  assert.deepEqual([t.attendance_pct, t.absence_pct], [66.7, 33.3]);
  // every class absent = 0% (a real 0%, S_reg > 0), never negative
  const all = summarize([reg(1, 'ABSENT'), reg(2, 'ABSENT')]);
  assert.deepEqual([all.attendance_pct, all.absence_pct], [0, 100]);
  // 1 of 6 = 16.666… → 16.7 / 83.3
  const six = summarize([...Array.from({ length: 5 }, (_, i) => reg(i + 1, 'PRESENT')), reg(6, 'ABSENT')]);
  assert.deepEqual([six.attendance_pct, six.absence_pct], [83.3, 16.7]);
});

test('leave days count distinct dates: two absences on the same day are one leave day', () => {
  const s = summarize([reg(3, 'ABSENT'), { ...reg(3, 'ABSENT') }, reg(4, 'ABSENT'), reg(5, 'PRESENT'), extra(6, 'ABSENT')]);
  assert.equal(s.A_reg, 3);
  assert.equal(s.leave_days, 2);
});

test('weeks run Sunday–Saturday, clipped to the month: Week 1 = the 1st to the first Saturday', () => {
  // March 2026 starts on a Sunday: 1–7, 8–14, 15–21, 22–28, 29–31
  const mar = weekBreakdown([reg(2, 'PRESENT'), reg(9, 'ABSENT'), reg(30, 'PRESENT')], '2026-03');
  assert.deepEqual(mar.map((w) => [w.week, w.from, w.to]), [
    [1, '2026-03-01', '2026-03-07'], [2, '2026-03-08', '2026-03-14'], [3, '2026-03-15', '2026-03-21'],
    [4, '2026-03-22', '2026-03-28'], [5, '2026-03-29', '2026-03-31'],
  ]);
  assert.equal(mar[1].summary.attendance_pct, 0);
  assert.equal(mar[2].summary.attendance_pct, null, 'an empty week is listed, N/A');
  assert.equal(mar[4].summary.P_reg, 1);
  // February 2026: 28 days starting on Sunday → exactly 4 weeks
  assert.equal(weekBreakdown([], '2026-02').length, 4);
  // August 2026 starts on a Saturday with 31 days → 6 weeks, the first one a single day
  const aug = weekBreakdown([], '2026-08');
  assert.equal(aug.length, 6);
  assert.deepEqual([aug[0].from, aug[0].to, aug[5].from, aug[5].to], ['2026-08-01', '2026-08-01', '2026-08-30', '2026-08-31']);
  // Every day of a month lands in exactly one week
  for (const m of ['2026-01', '2026-02', '2026-08', '2028-02', '2027-12']) {
    const ws = weekBreakdown([], m);
    const { from, to } = monthRange(m);
    assert.equal(ws[0].from, from);
    assert.equal(ws[ws.length - 1].to, to);
    for (let i = 1; i < ws.length; i++) assert.equal(ws[i].from, addDaysYmd(ws[i - 1].to, 1));
    for (const w of ws.slice(0, -1)) assert.equal(weekdayOf(w.to), 6, `${m}: a week ends on Saturday`);
  }
});

test('leap years: February 2028 has 29 days and 5 weeks; Feb 29 exists only in a leap year', () => {
  assert.deepEqual(monthRange('2028-02'), { from: '2028-02-01', to: '2028-02-29' });
  assert.deepEqual(monthRange('2026-02'), { from: '2026-02-01', to: '2026-02-28' });
  assert.deepEqual(monthRange('2100-02'), { from: '2100-02-01', to: '2100-02-28' }, '2100 is not a leap year');
  assert.deepEqual(monthRange('2000-02'), { from: '2000-02-01', to: '2000-02-29' });
  assert.equal(isYmd('2028-02-29'), true);
  assert.equal(isYmd('2026-02-29'), false);
  const feb = weekBreakdown([{ class_date: '2028-02-29', class_origin: 'REGULAR', status: 'ABSENT' }], '2028-02');
  assert.deepEqual(feb.map((w) => [w.from, w.to]), [
    ['2028-02-01', '2028-02-05'], ['2028-02-06', '2028-02-12'], ['2028-02-13', '2028-02-19'], ['2028-02-20', '2028-02-26'], ['2028-02-27', '2028-02-29'],
  ]);
  assert.equal(feb[4].summary.A_reg, 1);
  assert.equal(addDaysYmd('2028-02-28', 1), '2028-02-29');
  assert.equal(addDaysYmd('2026-02-28', 1), '2026-03-01');
});

test('dates are calendar strings: strict parsing, week ranges across months and years, no UTC drift', () => {
  for (const bad of ['2026-13-01', '2026-00-10', '2026-04-31', '26-03-01', '2026-3-1', '2026-03-01T00:00', '', null, 20260301]) assert.equal(isYmd(bad), false, String(bad));
  assert.equal(isMonth('2026-12'), true);
  assert.equal(isMonth('2026-13'), false);
  assert.deepEqual(weekRange('2026-03-15'), { from: '2026-03-15', to: '2026-03-21' }, 'a Sunday starts its own week');
  assert.deepEqual(weekRange('2026-03-14'), { from: '2026-03-08', to: '2026-03-14' }, 'a Saturday ends its week');
  assert.deepEqual(weekRange('2027-01-01'), { from: '2026-12-27', to: '2027-01-02' }, 'a week across the new year');
  assert.deepEqual(monthsBetween('2026-12-27', '2027-01-02'), ['2026-12', '2027-01']);
  assert.deepEqual(monthsBetween('2026-03-01', '2026-03-31'), ['2026-03']);
  // 18:45 UTC on 31 March is already 1 April in India: the academy's date is India's, whatever the server's zone
  assert.equal(academyToday(new Date(Date.UTC(2026, 2, 31, 18, 45))), '2026-04-01');
  assert.equal(academyToday(new Date(Date.UTC(2026, 2, 31, 18, 15))), '2026-03-31');
});

test('class distribution uses the class-type names captured with each class; cancelled classes are left out', () => {
  const row = (o: Partial<CoachAttendanceRow>): CoachAttendanceRow => ({
    id: 'x', coach_id: 'c', schedule_session_id: null, session_key: null, class_date: '2026-03-02', month: '2026-03', start_time: '18:00:00',
    end_time: null, coach_name_snapshot: 'Coach', class_type_snapshot: 'Group', class_type_code: 'G', level_snapshot: 'Level 3', level_number: 3,
    batch_or_student_snapshot: {}, is_tournament: false, class_origin: 'REGULAR', status: 'PRESENT', status_source: 'STUDENT_INFERRED',
    student_attendance_summary: null, notes: null, verified_by: null, verified_at: null, ...o,
  });
  const rows = [
    row({}), row({ status: 'PENDING' }), row({ class_origin: 'EXTRA' }),
    row({ class_type_code: 'I', class_type_snapshot: 'One-to-one', level_number: 5, level_snapshot: 'Level 5' }),
    row({ class_type_code: 'S', class_type_snapshot: 'Team', status: 'CANCELLED' }),
    row({ is_tournament: true, class_type_code: null, class_type_snapshot: null }),
  ];
  const d = classDistribution(rows);
  assert.deepEqual(d.byType.map((b) => [b.label, b.scheduled, b.regular, b.extra, b.conducted]), [
    ['One-to-one', 1, 1, 0, 1], ['Group', 3, 2, 1, 2], ['Tournament', 1, 1, 0, 1],
  ]);
  assert.deepEqual(d.byLevel.map((b) => [b.label, b.scheduled]), [['Level 3', 4], ['Level 5', 1]]);
  assert.equal(drawerFilter(rows, 'extra').length, 1);
  assert.equal(drawerFilter(rows, 'cancelled').length, 1);
  assert.equal(drawerFilter(rows, 'pending').length, 1);
  assert.equal(drawerFilter(rows, 'all').length, 6);
});

test('labels the screens show come from the date itself: "Tue, 08 Dec 2026", month names, week ranges across a year', () => {
  assert.equal(dayLabelOf('2026-12-08'), 'Tue, 08 Dec 2026');
  assert.equal(dayLabelOf('2028-02-29'), 'Tue, 29 Feb 2028');
  assert.equal(monthLabelOf('2026-12'), 'December 2026');
  assert.equal(rangeLabelOf('2026-12-06', '2026-12-12'), 'Dec 6 – Dec 12, 2026');
  assert.equal(rangeLabelOf('2026-12-27', '2027-01-02'), 'Dec 27, 2026 – Jan 2, 2027');
  // a week belongs to the month holding four of its seven days
  assert.equal(monthOfWeek('2026-08-30'), '2026-09');
  assert.equal(monthOfWeek('2026-11-29'), '2026-12');
  assert.equal(monthOfWeek('2026-12-27'), '2026-12');
  assert.equal(heldCount(summarize([reg(1, 'PRESENT'), reg(2, 'CANCELLED'), extra(3, 'PENDING'), extra(4, 'CANCELLED')])), 2);
});

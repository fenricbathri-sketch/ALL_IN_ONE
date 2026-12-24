import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ForcePageButton } from '../features/forceDelete/ForcePageButton';
import { useSearchParams } from 'react-router-dom';
import { displayStudentName } from '../../shared/names';
import { BadgeIndianRupee, Check, ChevronLeft, ChevronRight, Pencil, Plus, Undo2 } from 'lucide-react';
import { Alert, Badge, Button, Card, CardHeader, Drawer, EmptyState, Field, FilterBar, Input, Modal, PageHeader, RefreshButton, SearchInput, Select, Skeleton, StatCard, Textarea, cx } from '../components/ui';
import { useAuth } from '../app/AuthContext';
import { LockGate, useLockGate } from '../features/locks/LockGate';
import { apiFetch } from '../lib/api';
import { didNotArrive } from '../lib/reads';
import { BarChart, C, ChartCard, Donut, KpiRow, StatTile, slot } from '../components/charts';
import { useLiveVersion } from '../lib/useLiveVersion';
import { todayISO } from '../features/schedule/shared';
import { StudentProfileButton } from '../features/students/StudentPanel';
import { newRequestId } from '../features/students/lifecycle';
import { academyToday } from '../../shared/zone';
import { useLatest } from '../lib/useLatest';

type CellState = 'not_enrolled' | 'no_fee' | 'free' | 'paid' | 'partial' | 'unpaid';
interface Payment { id: string; instalment_no: number; amount: number | null; paid_on: string | null; remarks: string | null }
interface MonthCell { month: number; fee: number | null; paid: number; state: CellState; pending: number; payments: Payment[] }
interface GridRow { student_id: string; full_name: string; status: string; level: number; joining_date: string; current_fee: number | null; months: MonthCell[] }
interface Summary {
  total_students: number; paid_students: number; pending_students: number; collected: number; pending_amount: number;
  monthly: { month: number; collected: number; pending: number; paid_count: number; unpaid_count: number }[];
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const inr = (n: number | null | undefined) =>
  n === null || n === undefined ? '—' : new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: n % 1 ? 2 : 0 }).format(Number(n));

const CELL: Record<CellState, { cls: string; label: string }> = {
  paid: { cls: 'bg-success-100 text-success-800 border-success-300', label: 'Paid' },
  partial: { cls: 'bg-warning-100 text-warning-900 border-warning-300', label: 'Partial' },
  unpaid: { cls: 'bg-danger-50 text-danger-700 border-danger-200', label: 'Unpaid' },
  no_fee: { cls: 'bg-surface-muted text-fg-subtle border-border', label: 'No fee set' },
  free: { cls: 'bg-surface-muted text-fg-muted border-border', label: 'No fee (0)' },
  not_enrolled: { cls: 'hatched text-fg-subtle border-border', label: 'Not enrolled' },
};

/** Fees (features/04 A) — 🔒 lockable, optional module. */
export const FeesPage: React.FC = () => {
  const { settings } = useAuth();
  const [gen, setGen] = useState(0); // a Force delete reloads the page body
  if (settings && settings.fees_module_enabled === false)
    return (
      <>
        <PageHeader title="Fees" icon={<BadgeIndianRupee className="w-5 h-5" />} />
        <Card><EmptyState title="The Fees module is turned off" message="A Super Admin can turn it on in Settings → Academy. No fee data was deleted." /></Card>
      </>
    );
  return (
    <>
      <PageHeader
        title="Fees"
        icon={<BadgeIndianRupee className="w-5 h-5" />}
        description="Monthly fees per student: who has paid, what was collected, what is pending."
        actions={<><RefreshButton size="md" /><ForcePageButton page="fees" onDone={() => setGen((g) => g + 1)} what="Every fee plan and every payment goes for good, for every student and year. Fee settings stay." /></>}
      />
      <LockGate page="fees">
        <FeesBody key={gen} />
      </LockGate>
    </>
  );
};

const FeesBody: React.FC = () => {
  const { handleLockError } = useLockGate();
  const [params, setParams] = useSearchParams();
  const now = new Date(`${academyToday()}T12:00:00`);
  const [year, setYear] = useState(Number(params.get('year')) || now.getFullYear());
  const [focusMonth, setFocusMonth] = useState<number | 0>(now.getFullYear() === (Number(params.get('year')) || now.getFullYear()) ? now.getMonth() + 1 : 0);
  const [rows, setRows] = useState<GridRow[] | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  /** The whole year's numbers (the same as `summary` when the dashboard shows the whole year) — for the totals row. */
  const [yearSummary, setYearSummary] = useState<Summary | null>(null);
  const [q, setQ] = useState('');
  const [error, setError] = useState('');
  const [openCell, setOpenCell] = useState<{ row: GridRow; cell: MonthCell } | null>(null);
  const [editFee, setEditFee] = useState<GridRow | null>(null);
  const [history, setHistory] = useState<GridRow | null>(null);

  /** The year and month of what is on screen: a failed reload keeps it, a failed change of year or month does not. */
  const onScreen = useRef('');
  // APP-03: only the newest request may change the screen (a late answer for another year or month is dropped)
  const latest = useLatest();
  const load = useCallback(async () => {
    const wanted = `${year}|${focusMonth}`;
    const mine = latest();
    try {
      const [g, s, y] = await Promise.all([
        apiFetch<{ rows: GridRow[] }>(`/api/fees/grid?year=${year}`),
        apiFetch<{ summary: Summary }>(`/api/fees/summary?year=${year}${focusMonth ? `&month=${focusMonth}` : ''}`),
        focusMonth ? apiFetch<{ summary: Summary }>(`/api/fees/summary?year=${year}`) : Promise.resolve(null),
      ]);
      if (!mine()) return;
      setRows(g.rows);
      setSummary(s.summary);
      setYearSummary(y ? y.summary : s.summary);
      onScreen.current = wanted;
      setError('');
    } catch (e) {
      if (!mine()) return;
      if (!handleLockError(e)) setError((e as Error).message);
      if (onScreen.current === wanted && didNotArrive(e)) return;
      setRows([]);
      setSummary(null);
      setYearSummary(null);
    }
  }, [year, focusMonth, handleLockError, latest]);
  useEffect(() => {
    load();
  }, [load]);
  // Live: a payment or a fee change by anyone redraws the tiles, the charts and the grid
  useLiveVersion(() => void load(), ['fees', 'students']);
  useEffect(() => {
    const sid = params.get('student');
    if (sid && rows) {
      const r = rows.find((x) => x.student_id === sid);
      if (r) setHistory(r);
    }
  }, [params, rows]);

  const shown = (rows || []).filter((r) => !q.trim() || r.full_name.toLowerCase().includes(q.trim().toLowerCase()));

  return (
    <>
      <FilterBar>
        <Button size="icon" variant="ghost" aria-label="Previous year" onClick={() => setYear(year - 1)}><ChevronLeft className="w-4 h-4" /></Button>
        <span className="font-semibold text-fg tabular-nums">{year}</span>
        <Button size="icon" variant="ghost" aria-label="Next year" onClick={() => setYear(year + 1)}><ChevronRight className="w-4 h-4" /></Button>
        <Select value={focusMonth} onChange={(e) => setFocusMonth(Number(e.target.value))} className="w-auto" aria-label="Dashboard period">
          <option value={0}>Whole year</option>
          {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m} {year}</option>)}
        </Select>
        <SearchInput value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search students" />
      </FilterBar>
      {error && <Alert tone="danger" className="mb-3">{error}</Alert>}

      {summary && (
        <>
          <KpiRow className="mb-4">
            <StatTile label="Students billed" value={summary.total_students} hint={focusMonth ? `${MONTHS[focusMonth - 1]} ${year}` : `${year}`} />
            <StatTile label="Fully paid" value={summary.paid_students} tone="good" hint={`${Math.round((100 * summary.paid_students) / Math.max(1, summary.total_students))}% of billed`} />
            <StatTile label="Not paid" value={summary.pending_students} tone={summary.pending_students ? 'critical' : 'neutral'} />
            <StatTile label="Collected" value={summary.collected} format={inr} hint="Actual amounts received" trend={summary.monthly.map((m) => m.collected)} />
            <StatTile label="Pending" value={summary.pending_amount} format={inr} tone={summary.pending_amount ? 'warning' : 'neutral'} hint="Each student's own fee minus paid" trend={summary.monthly.map((m) => m.pending)} />
          </KpiRow>
          <div className="grid lg:grid-cols-3 gap-4 mb-4">
            <ChartCard
              className="lg:col-span-2"
              title={`Collection in ${year}`}
              subtitle="Collected and still pending, month by month · click a month to focus it"
              live={['fees']}
              table={{ columns: ['Month', 'Collected', 'Pending', 'Paid', 'Not paid'], rows: summary.monthly.map((m) => [MONTHS[m.month - 1], inr(m.collected), inr(m.pending), m.paid_count, m.unpaid_count]) }}
            >
              <BarChart
                stacked
                height={230}
                data={summary.monthly.map((m) => ({ label: MONTHS[m.month - 1], hint: `${MONTHS[m.month - 1]} ${year}`, values: [m.collected, m.pending] }))}
                series={[{ key: 'collected', label: 'Collected', color: slot(0) }, { key: 'pending', label: 'Pending', color: C.serious }]}
                format={(n) => inr(n)}
                ariaLabel={`Fees collected and pending per month in ${year}`}
                onSelect={(i) => setFocusMonth(i + 1)}
              />
            </ChartCard>
            <ChartCard title={focusMonth ? `${MONTHS[focusMonth - 1]} ${year}` : `${year}`} subtitle="Students fully paid vs pending" live={['fees']}
              table={{ columns: ['', 'Students'], rows: [['Fully paid', summary.paid_students], ['Pending', summary.pending_students]] }}>
              <Donut
                size={140}
                legend="below"
                ariaLabel="Students fully paid vs pending"
                center={{ value: `${Math.round((100 * summary.paid_students) / Math.max(1, summary.paid_students + summary.pending_students))}%`, label: 'paid' }}
                parts={[
                  { key: 'paid', label: 'Fully paid', value: summary.paid_students, color: C.good, icon: <Check className="w-3.5 h-3.5 text-success-700" /> },
                  { key: 'pending', label: 'Pending', value: summary.pending_students, color: C.critical, hatch: true },
                ]}
              />
            </ChartCard>
          </div>
        </>
      )}

      {rows === null ? (
        <Card><Skeleton lines={8} /></Card>
      ) : shown.length === 0 ? (
        <Card><EmptyState title="No students" /></Card>
      ) : (
        <div className="overflow-x-auto bg-surface border border-border rounded-lg">
          <table className="w-full text-xs min-w-[1100px]">
            <thead className="bg-surface-muted text-fg-muted">
              <tr>
                <th className="px-3 py-2 text-left font-medium sticky left-0 bg-surface-muted">Student</th>
                <th className="px-2 py-2 text-right font-medium">Fee / month</th>
                {MONTHS.map((m) => <th key={m} className="px-1 py-2 font-medium text-center">{m}</th>)}
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.student_id} className="border-t border-border">
                  <td className="px-3 py-1.5 sticky left-0 bg-surface">
                    <button className="text-left font-medium text-fg hover:underline cursor-pointer" onClick={() => setHistory(r)}>{displayStudentName(r.full_name)}</button>
                    <StudentProfileButton id={r.student_id} name={displayStudentName(r.full_name)} className="ml-1" />
                    {r.status === 'past' && <Badge className="ml-1">past</Badge>}
                  </td>
                  <td className="px-2 py-1.5 text-right whitespace-nowrap">
                    <button className="inline-flex items-center gap-1 hover:underline cursor-pointer tabular-nums" onClick={() => setEditFee(r)} title="Change fee">
                      {inr(r.current_fee)} <Pencil className="w-3 h-3 text-fg-subtle" />
                    </button>
                  </td>
                  {r.months.map((c) => (
                    <td key={c.month} className="px-0.5 py-1">
                      <button
                        disabled={c.state === 'not_enrolled' && c.payments.length === 0}
                        onClick={() => setOpenCell({ row: r, cell: c })}
                        title={`${MONTHS[c.month - 1]}: ${CELL[c.state].label}${c.fee !== null ? ` · fee ${inr(c.fee)}` : ''}${c.paid ? ` · paid ${inr(c.paid)}` : ''}`}
                        className={cx('w-full h-8 rounded border flex items-center justify-center gap-0.5 cursor-pointer disabled:cursor-default', CELL[c.state].cls)}
                      >
                        {c.state === 'paid' && <Check className="w-3.5 h-3.5" aria-label="Paid" />}
                        {c.state === 'partial' && <span className="tabular-nums">{Math.round((100 * c.paid) / (c.fee || 1))}%</span>}
                        {c.state === 'unpaid' && <span className="sr-only">Unpaid</span>}
                      </button>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
            {yearSummary && (
              // Part C2: totals from the database (fees_summary), never added up in the browser
              <tfoot className="bg-surface-muted text-fg font-semibold border-t-2 border-border">
                <tr>
                  <th scope="row" className="px-3 py-2 text-left sticky left-0 bg-surface-muted">Collected (all students)</th>
                  <td className="px-2 py-2" aria-hidden="true" />
                  {yearSummary.monthly.map((m) => (
                    <td key={m.month} className={cx('px-1 py-2 text-center tabular-nums whitespace-nowrap', focusMonth === m.month && 'text-primary-700')}
                        title={`${MONTHS[m.month - 1]} ${year}: collected ${inr(m.collected)}, pending ${inr(m.pending)}`}>
                      {inr(m.collected)}
                    </td>
                  ))}
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      )}
      {yearSummary && rows !== null && shown.length > 0 && (
        <div className="flex flex-wrap justify-end gap-x-6 gap-y-1 mt-2 text-sm" aria-label="Fee totals">
          {focusMonth ? (
            <span>Monthly total ({MONTHS[focusMonth - 1]} {year}): <strong className="tabular-nums">{inr(yearSummary.monthly[focusMonth - 1]?.collected ?? 0)}</strong></span>
          ) : null}
          <span>Yearly total ({year}): <strong className="tabular-nums">{inr(yearSummary.collected)}</strong></span>
        </div>
      )}
      <div className="flex flex-wrap gap-3 mt-2 text-xs text-fg-muted">
        {(Object.keys(CELL) as CellState[]).map((k) => (
          <span key={k} className="inline-flex items-center gap-1"><span className={cx('w-4 h-3 rounded border', CELL[k].cls)} /> {CELL[k].label}</span>
        ))}
      </div>


      {openCell && <MonthDialog year={year} row={openCell.row} cell={openCell.cell} onClose={() => setOpenCell(null)} onChanged={() => { setOpenCell(null); load(); }} />}
      {editFee && <FeeDialog year={year} row={editFee} onClose={() => setEditFee(null)} onSaved={() => { setEditFee(null); load(); }} />}
      {history && <HistoryDrawer row={history} onClose={() => { setHistory(null); if (params.get('student')) setParams({}); }} />}
    </>
  );
};

const MonthDialog: React.FC<{ year: number; row: GridRow; cell: MonthCell; onClose: () => void; onChanged: () => void }> = ({ year, row, cell, onClose, onChanged }) => {
  const { handleLockError } = useLockGate();
  const hasPayment = cell.payments.length > 0;
  const [amount, setAmount] = useState(String(hasPayment ? cell.pending || '' : cell.fee ?? ''));
  /** APP-05: the browser reports '' for text it cannot read as a number; never send that as "no amount" (= the month's fee). */
  const [amountBad, setAmountBad] = useState(false);
  const [paidOn, setPaidOn] = useState(todayISO());
  const [remarks, setRemarks] = useState('');
  const [voiding, setVoiding] = useState<Payment | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  /** LOG-001: one key for this window, so pressing again after a lost answer never records the same money twice. */
  const [requestKey] = useState(newRequestId);
  const run = async (fn: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await fn();
      onChanged();
    } catch (e) {
      if (!handleLockError(e)) setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open onClose={onClose} title={`${displayStudentName(row.full_name)} · ${MONTHS[cell.month - 1]} ${year}`} description={`${CELL[cell.state].label} · fee ${inr(cell.fee)} · paid ${inr(cell.paid)}`}>
      <div className="space-y-4">
        {hasPayment && (
          <ul className="divide-y divide-border text-sm">
            {cell.payments.map((p) => (
              <li key={p.id} className="py-2 flex items-center justify-between gap-2">
                <span>
                  <b className="tabular-nums">{inr(p.amount)}</b> · {p.paid_on ? new Date(`${p.paid_on}T12:00:00`).toLocaleDateString() : '—'}
                  {p.instalment_no > 1 && <Badge className="ml-1">instalment {p.instalment_no}</Badge>}
                  {p.remarks && <span className="block text-xs text-fg-muted">{p.remarks}</span>}
                </span>
                <Button size="sm" variant="ghost" icon={<Undo2 className="w-3.5 h-3.5" />} onClick={() => setVoiding(p)}>Undo</Button>
              </li>
            ))}
          </ul>
        )}
        {voiding ? (
          <div className="space-y-2 rounded-md border border-danger-200 p-3">
            <Field label="Why is this payment being undone?" htmlFor="void-r" required>
              <Textarea id="void-r" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason (kept in the history)" />
            </Field>
            <div className="flex gap-2">
              <Button onClick={() => setVoiding(null)}>Cancel</Button>
              <Button variant="danger" loading={busy} disabled={reason.trim().length < 3} onClick={() => run(() => apiFetch(`/api/fees/payments/${voiding.id}/void`, { method: 'POST', body: { reason } }))}>Undo payment</Button>
            </div>
          </div>
        ) : (
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              run(() => apiFetch('/api/fees/payments', { method: 'POST', body: { student_id: row.student_id, year, month: cell.month, amount: amountBad ? 'not a number' : amount.trim() === '' ? null : amount.trim(), paid_on: paidOn, remarks, new_instalment: hasPayment, request_key: requestKey } }));
            }}
          >
            <div className="text-sm font-medium text-fg">{hasPayment ? '+ Add instalment' : 'Mark as paid'}</div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Amount paid (₹)" htmlFor="pay-amt"><Input id="pay-amt" type="number" min={0} step="0.01" value={amount} onChange={(e) => { setAmount(e.target.value); setAmountBad(e.target.validity.badInput); }} placeholder="Enter amount" /></Field>
              <Field label="Payment date" htmlFor="pay-date"><Input id="pay-date" type="date" max={todayISO()} value={paidOn} onChange={(e) => setPaidOn(e.target.value)} /></Field>
            </div>
            <Field label="Remarks" htmlFor="pay-rem"><Input id="pay-rem" value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Optional, e.g. paid by UPI" /></Field>
            <Button type="submit" variant="primary" loading={busy} icon={<Plus className="w-4 h-4" />}>{hasPayment ? 'Add instalment' : 'Mark paid'}</Button>
          </form>
        )}
        {error && <Alert tone="danger">{error}</Alert>}
      </div>
    </Modal>
  );
};

const FeeDialog: React.FC<{ year: number; row: GridRow; onClose: () => void; onSaved: () => void }> = ({ year, row, onClose, onSaved }) => {
  const { handleLockError } = useLockGate();
  const [fee, setFee] = useState(String(row.current_fee ?? ''));
  const [from, setFrom] = useState(academyToday().startsWith(`${year}-`) ? Number(academyToday().slice(5, 7)) : 1);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <Modal
      open
      onClose={onClose}
      size="sm"
      title={`Monthly fee · ${displayStudentName(row.full_name)}`}
      description="A new fee applies from the chosen month; earlier months keep their fee."
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" loading={busy} onClick={async () => {
            setBusy(true);
            try {
              await apiFetch('/api/fees/plans', { method: 'POST', body: { student_id: row.student_id, monthly_fee: fee.trim(), year, month: from, note } });
              onSaved();
            } catch (e) {
              if (!handleLockError(e)) setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}>Save fee</Button>
        </>
      }
    >
      <div className="space-y-3">
        <Field label="Fee per month (₹)" htmlFor="fee-v"><Input id="fee-v" type="number" min={0} step="1" value={fee} onChange={(e) => setFee(e.target.value)} placeholder="Enter monthly fee" /></Field>
        <Field label="From" htmlFor="fee-from">
          <Select id="fee-from" value={from} onChange={(e) => setFrom(Number(e.target.value))}>{MONTHS.map((m, i) => <option key={m} value={i + 1}>{m} {year}</option>)}</Select>
        </Field>
        <Field label="Note" htmlFor="fee-note"><Input id="fee-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional, e.g. new batch" /></Field>
        {error && <Alert tone="danger">{error}</Alert>}
      </div>
    </Modal>
  );
};

export const FeeHistoryPanel: React.FC<{ studentId: string }> = ({ studentId }) => {
  const { handleLockError } = useLockGate();
  const [h, setH] = useState<{ plans: any[]; payments: any[] } | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    apiFetch<{ history: { plans: any[]; payments: any[] } }>(`/api/fees/history?student=${studentId}`)
      .then((r) => setH(r.history))
      .catch((e) => {
        if (!handleLockError(e)) setError(e.message);
      });
  }, [studentId, handleLockError]);
  if (error) return <Alert tone="danger">{error}</Alert>;
  if (!h) return <Skeleton lines={5} />;
  return (
    <div className="space-y-4">
      <Card>
        <CardHeader title="Fee history" />
        {h.plans.length === 0 ? <p className="text-sm text-fg-muted">No fee set.</p> : (
          <ul className="text-sm divide-y divide-border">
            {h.plans.map((p, i) => <li key={i} className="py-1.5 flex justify-between"><span>{inr(p.monthly_fee)} / month from {new Date(`${p.effective_from}T12:00:00`).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}{p.note ? ` · ${p.note}` : ''}</span><span className="text-fg-muted text-xs">{p.by}</span></li>)}
          </ul>
        )}
      </Card>
      <Card>
        <CardHeader title="Payments" />
        {h.payments.length === 0 ? <p className="text-sm text-fg-muted">No payments recorded.</p> : (
          <ul className="text-sm divide-y divide-border">
            {h.payments.map((p) => (
              <li key={p.id} className={cx('py-1.5 flex justify-between gap-2', p.status === 'voided' && 'line-through text-fg-muted')}>
                <span>{MONTHS[p.month - 1]} {p.year}{p.instalment_no > 1 ? ` (instalment ${p.instalment_no})` : ''} · {p.paid_on ? new Date(`${p.paid_on}T12:00:00`).toLocaleDateString() : '—'}{p.remarks ? ` · ${p.remarks}` : ''}{p.status === 'voided' ? ` · undone: ${p.voided_reason}` : ''}</span>
                <b className="tabular-nums">{inr(p.amount)}</b>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
};

const HistoryDrawer: React.FC<{ row: GridRow; onClose: () => void }> = ({ row, onClose }) => (
  <Drawer open onClose={onClose} title={displayStudentName(row.full_name)} description="Fee plans and every payment, including undone ones.">
    <FeeHistoryPanel studentId={row.student_id} />
  </Drawer>
);

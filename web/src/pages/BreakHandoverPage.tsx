/**
 * Coaches → Break handover (BREAK_HANDOVER_BUILD_PROMPT Parts 3–5; owner answers 2026-12-14).
 *   Mode A — Break: a coach away for a date range. Only the classes inside the window are handed over; the weekly routine
 *            is never changed, so the coach's classes come back by themselves after the break.
 *   Mode B — Short leave: 1–2 days, per-class cover without recording a break.
 * Both open the same workspace (pool, compatibility tester, remaining classes, history). Admin / Super Admin only: the
 * route is RequireStaff and every /api/handover call is staff-only on the server.
 * Live: a change on another screen (schedule, published classes, coach attendance) reloads the pool at once.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, CalendarOff, CalendarPlus, Plane } from 'lucide-react';
import { Alert, Badge, Button, Card, EmptyState, Field, Input, PageHeader, RefreshButton, Select, Skeleton, Tabs, toast } from '../components/ui';
import { useLiveVersion } from '../lib/useLiveVersion';
import { useCoaches } from '../features/schedule/lookups';
import { useBatchTypes } from '../features/academy/batchTypes';
import { displayCoachName } from '../../shared/names';
import { LEAVE_LABEL, LeaveType, shortDate, SHORT_LEAVE_MAX_DAYS } from '../../shared/handover';
import { BreakRow, handoverApi, Pool } from '../features/handover/api';
import { Workspace } from '../features/handover/Workspace';
import { HandoverHistory } from '../features/handover/HandoverHistory';
import { ReasonModal } from '../features/handover/ReasonModal';

const STATE: Record<BreakRow['state'], { label: string; tone: 'primary' | 'warning' | 'neutral' | 'danger' }> = {
  on_break: { label: 'On break now', tone: 'warning' },
  upcoming: { label: 'Upcoming', tone: 'primary' },
  ended: { label: 'Ended', tone: 'neutral' },
  cancelled: { label: 'Cancelled', tone: 'neutral' },
};

const addDays = (ymd: string, n: number) => {
  const d = new Date(`${ymd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

export const BreakHandoverPage: React.FC = () => {
  const { labels } = useBatchTypes();
  const [params, setParams] = useSearchParams();
  const mode: LeaveType = params.get('mode') === 'short' ? 'short_leave' : 'break';
  const coaches = useCoaches();
  const usable = useMemo(() => coaches.filter((c) => c.active && c.engine_key).sort((a, b) => a.full_name.localeCompare(b.full_name)), [coaches]);
  const nameOf = useCallback((id: string) => {
    const c = coaches.find((x) => x.profile_id === id);
    return c ? displayCoachName(c.full_name, c.name_keep_exact) : 'Coach';
  }, [coaches]);

  // ── breaks (Mode A) ──
  const [breaks, setBreaks] = useState<BreakRow[] | null>(null);
  const [today, setToday] = useState('');
  const [breaksError, setBreaksError] = useState('');
  const loadBreaks = useCallback(async () => {
    try {
      const r = await handoverApi.breaks();
      setBreaks(r.breaks);
      setToday(r.today);
      setBreaksError('');
    } catch (e) {
      setBreaksError((e as Error).message);
      setBreaks((b) => b || []);
    }
  }, []);
  useEffect(() => {
    void loadBreaks();
  }, [loadBreaks]);

  const breakId = mode === 'break' ? params.get('break') : null;
  const openBreak = breaks?.find((b) => b.id === breakId) || null;
  const shortCoach = mode === 'short_leave' ? params.get('coach') || '' : '';
  const shortFrom = mode === 'short_leave' ? params.get('from') || '' : '';
  const shortTo = mode === 'short_leave' ? params.get('to') || params.get('from') || '' : '';
  const coachId = openBreak?.coach_id || shortCoach;

  // ── the pool ──
  const [pool, setPool] = useState<Pool | null>(null);
  const [poolError, setPoolError] = useState('');
  const [loadingPool, setLoadingPool] = useState(false);
  const [version, setVersion] = useState(0);
  const poolKey = openBreak && openBreak.status === 'active' ? `b:${openBreak.id}` : shortCoach && shortFrom ? `s:${shortCoach}:${shortFrom}:${shortTo}` : '';
  const loadPool = useCallback(async (quiet = false) => {
    if (!poolKey) {
      setPool(null);
      return;
    }
    if (!quiet) setLoadingPool(true);
    try {
      const r = poolKey.startsWith('b:')
        ? await handoverApi.pool({ coach_id: openBreak!.coach_id, break_id: openBreak!.id })
        : await handoverApi.pool({ coach_id: shortCoach, from_date: shortFrom, to_date: shortTo });
      setPool(r);
      setPoolError('');
    } catch (e) {
      setPoolError((e as Error).message);
      if (!quiet) setPool(null);
    } finally {
      setLoadingPool(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [poolKey]);
  useEffect(() => {
    void loadPool();
  }, [loadPool]);
  // a change anywhere (a class moved on the Day planner, a hand-over on another screen, attendance) → the pool follows
  useLiveVersion(() => {
    void loadBreaks();
    void loadPool(true);
  }, ['schedule', 'sessions', 'coach_attendance', 'config', 'accounts']);

  const changed = async () => {
    await Promise.all([loadPool(true), loadBreaks()]);
    setVersion((v) => v + 1);
  };

  const setMode = (m: LeaveType) => setParams(m === 'short_leave' ? { mode: 'short' } : {});

  return (
    <>
      <PageHeader
        title="Break handover"
        icon={<Plane className="w-5 h-5" />}
        description="Hand a coach's classes to other coaches while they are away. Only the days of the leave change; the weekly routine stays as it is."
        actions={<><RefreshButton size="md" /><Link to="/coaches" className="text-xs text-primary-700 hover:underline inline-flex items-center gap-1"><ArrowLeft className="w-3.5 h-3.5" /> Coaches</Link></>}
      />
      <div className="space-y-4">
        <Tabs<LeaveType>
          tabs={[{ id: 'break', label: 'Break (several days)' }, { id: 'short_leave', label: LEAVE_LABEL.short_leave }]}
          value={mode}
          onChange={setMode}
        />

        {mode === 'break' ? (
          <BreakPicker breaks={breaks} error={breaksError} today={today} coaches={usable} openId={breakId}
            onOpen={(id) => setParams({ break: id })}
            onCreated={async (id) => {
              await loadBreaks();
              setParams({ break: id });
            }}
            onCancelled={async () => {
              await loadBreaks();
              setParams({});
            }} />
        ) : (
          <ShortLeavePicker coaches={usable} coach={shortCoach} from={shortFrom} to={shortTo} today={today}
            onShow={(c, f, t) => setParams({ mode: 'short', coach: c, from: f, to: t })} />
        )}

        {poolKey && (
          <>
            <div className="flex flex-wrap items-baseline gap-2">
              <h2 className="text-lg font-semibold text-fg">{nameOf(coachId)}</h2>
              <span className="text-sm text-fg-muted">
                {mode === 'break' && openBreak ? `${shortDate(openBreak.date_from)} – ${shortDate(openBreak.date_to)}` : `${shortDate(shortFrom)}${shortTo !== shortFrom ? ` – ${shortDate(shortTo)}` : ''}`}
              </span>
              <Badge tone="neutral">{LEAVE_LABEL[mode]}</Badge>
            </div>
            {poolError && <Alert tone="danger">{poolError} <button type="button" className="underline ml-1" onClick={() => void loadPool()}>Try again</button></Alert>}
            {loadingPool && !pool ? (
              <div className="grid gap-4 lg:grid-cols-2"><Card><Skeleton lines={6} /></Card><Card><Skeleton lines={4} /></Card></div>
            ) : pool ? (
              <Workspace pool={pool} leave={mode} breakId={openBreak?.id || null} originalId={coachId} originalName={nameOf(coachId)} coaches={coaches} onChanged={changed} />
            ) : null}
            <HandoverHistory coachId={coachId} breakId={mode === 'break' ? openBreak?.id : null} names={labels} version={version} onUndone={changed} />
          </>
        )}
      </div>
    </>
  );
};

const BreakPicker: React.FC<{
  breaks: BreakRow[] | null;
  error: string;
  today: string;
  coaches: ReturnType<typeof useCoaches>;
  openId: string | null;
  onOpen: (id: string) => void;
  onCreated: (id: string) => Promise<void>;
  onCancelled: () => Promise<void>;
}> = ({ breaks, error, today, coaches, openId, onOpen, onCreated, onCancelled }) => {
  const [adding, setAdding] = useState(false);
  const [coach, setCoach] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const [cancelling, setCancelling] = useState<BreakRow | null>(null);
  const [showOld, setShowOld] = useState(false);

  const create = async () => {
    setBusy(true);
    setFormError('');
    try {
      const r = await handoverApi.createBreak({ coach_id: coach, from_date: from, to_date: to, note: note.trim() || undefined });
      toast.show('Break recorded. No new students go to this coach in those days. Now hand over the classes.', { tone: 'success' });
      setAdding(false);
      setCoach('');
      setFrom('');
      setTo('');
      setNote('');
      await onCreated(r.id);
    } catch (e) {
      setFormError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const cancel = async (reason: string) => {
    if (!cancelling) return;
    setBusy(true);
    try {
      await handoverApi.cancelBreak(cancelling.id, reason);
      toast.show('Break ended. Classes already handed over keep their own Undo.', { tone: 'success' });
      setCancelling(null);
      await onCancelled();
    } catch (e) {
      toast.show((e as Error).message, { tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };

  const current = (breaks || []).filter((b) => b.state === 'on_break' || b.state === 'upcoming');
  const old = (breaks || []).filter((b) => b.state === 'ended' || b.state === 'cancelled');
  const list = showOld ? [...current, ...old] : current;
  const bad = from && to && to < from ? 'The last day is before the first day.' : '';

  return (
    <Card className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-semibold text-fg mr-auto">Coach breaks</h3>
        {old.length > 0 && <button type="button" className="text-xs text-primary-700 hover:underline" onClick={() => setShowOld((v) => !v)}>{showOld ? 'Hide old breaks' : `Show old breaks (${old.length})`}</button>}
        <Button size="sm" variant={adding ? 'secondary' : 'primary'} icon={<CalendarPlus className="w-4 h-4" />} onClick={() => setAdding((v) => !v)}>{adding ? 'Close' : 'Record a break'}</Button>
      </div>
      {error && <Alert tone="danger">{error}</Alert>}

      {adding && (
        <div className="rounded-lg border border-border p-3 space-y-3 bg-surface-muted/40">
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Coach" htmlFor="brk-coach" required>
              <Select id="brk-coach" value={coach} onChange={(e) => setCoach(e.target.value)}>
                <option value="">Choose the coach who is away</option>
                {coaches.map((c) => <option key={c.profile_id} value={c.profile_id}>{displayCoachName(c.full_name, c.name_keep_exact)}</option>)}
              </Select>
            </Field>
            <Field label="First day away" htmlFor="brk-from" required>
              <Input id="brk-from" type="date" value={from} min={today || undefined} onChange={(e) => setFrom(e.target.value)} />
            </Field>
            <Field label="Last day away" htmlFor="brk-to" required error={bad || null}>
              <Input id="brk-to" type="date" value={to} min={from || today || undefined} onChange={(e) => setTo(e.target.value)} invalid={Boolean(bad)} />
            </Field>
          </div>
          <Field label="Note (optional)" htmlFor="brk-note" hint="Seen by staff only.">
            <Input id="brk-note" value={note} maxLength={300} placeholder="e.g. Family function" onChange={(e) => setNote(e.target.value)} />
          </Field>
          {formError && <Alert tone="danger">{formError}</Alert>}
          <div className="flex justify-end">
            <Button variant="primary" loading={busy} disabled={!coach || !from || !to || Boolean(bad)} onClick={() => void create()}>Save break</Button>
          </div>
        </div>
      )}

      {breaks === null ? <Skeleton lines={2} /> : list.length === 0 ? (
        <EmptyState compact icon={<CalendarOff className="w-5 h-5" />} title="No coach is on a break" message="Record a break when a coach will be away for several days. No new students are placed with them in those days." />
      ) : (
        <ul className="divide-y divide-border">
          {list.map((b) => (
            <li key={b.id} className="py-2.5 flex flex-wrap items-center gap-3">
              <div className="min-w-0 flex-1">
                <div className="text-sm font-medium text-fg flex flex-wrap items-center gap-2">
                  {b.coach_name}
                  <Badge tone={STATE[b.state].tone}>{STATE[b.state].label}</Badge>
                  {b.handed_over > 0 && <Badge tone="success">{b.handed_over} handed over</Badge>}
                </div>
                <div className="text-xs text-fg-muted">{shortDate(b.date_from)} – {shortDate(b.date_to)}{b.note ? ` · ${b.note}` : ''}</div>
              </div>
              {b.status === 'active' && (
                <>
                  <Button size="sm" variant={openId === b.id ? 'primary' : 'secondary'} onClick={() => onOpen(b.id)}>{openId === b.id ? 'Open' : 'Hand over classes'}</Button>
                  {b.state !== 'ended' && <Button size="sm" variant="ghost" onClick={() => setCancelling(b)}>End break</Button>}
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      <ReasonModal open={Boolean(cancelling)} title="End this break?" danger busy={busy} confirmLabel="End break"
        description="The break record is closed and the coach can get new students again. Classes already handed over stay with their cover coach until you undo them."
        placeholder="e.g. Coach came back early" onClose={() => setCancelling(null)} onConfirm={(r) => void cancel(r)} />
    </Card>
  );
};

const ShortLeavePicker: React.FC<{
  coaches: ReturnType<typeof useCoaches>;
  coach: string;
  from: string;
  to: string;
  today: string;
  onShow: (coach: string, from: string, to: string) => void;
}> = ({ coaches, coach: c0, from: f0, to: t0, today, onShow }) => {
  const [coach, setCoach] = useState(c0);
  const [from, setFrom] = useState(f0);
  const [to, setTo] = useState(t0);
  useEffect(() => {
    setCoach(c0);
    setFrom(f0);
    setTo(t0);
  }, [c0, f0, t0]);
  const last = to || from;
  const bad = from && last < from ? 'The last day is before the first day.'
    : from && last > addDays(from, SHORT_LEAVE_MAX_DAYS - 1) ? `A short leave is at most ${SHORT_LEAVE_MAX_DAYS} days. For longer, record a break.` : '';
  return (
    <Card className="space-y-3">
      <p className="text-sm text-fg-muted">For one or two days away: pick the coach and the days. Each class gets its own cover coach; no break is recorded.</p>
      <div className="grid gap-3 sm:grid-cols-[2fr_1fr_1fr_auto] items-end">
        <Field label="Coach" htmlFor="sl-coach" required>
          <Select id="sl-coach" value={coach} onChange={(e) => setCoach(e.target.value)}>
            <option value="">Choose the coach who is away</option>
            {coaches.map((x) => <option key={x.profile_id} value={x.profile_id}>{displayCoachName(x.full_name, x.name_keep_exact)}</option>)}
          </Select>
        </Field>
        <Field label="Day" htmlFor="sl-from" required>
          <Input id="sl-from" type="date" value={from} min={today || undefined} onChange={(e) => setFrom(e.target.value)} />
        </Field>
        <Field label="Second day (optional)" htmlFor="sl-to">
          <Input id="sl-to" type="date" value={to} min={from || undefined} max={from ? addDays(from, SHORT_LEAVE_MAX_DAYS - 1) : undefined} onChange={(e) => setTo(e.target.value)} invalid={Boolean(bad)} />
        </Field>
        <Button variant="primary" disabled={!coach || !from || Boolean(bad)} onClick={() => onShow(coach, from, last)}>Show classes</Button>
      </div>
      {bad && <p className="text-xs text-danger-700">{bad}</p>}
    </Card>
  );
};

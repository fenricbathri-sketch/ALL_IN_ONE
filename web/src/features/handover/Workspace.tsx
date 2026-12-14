/**
 * The Break Handover Workspace (BREAK_HANDOVER_BUILD_PROMPT Parts 4–5): left the Break Classes Pool (Unassigned / Matched /
 * Assigned), right the Coach Compatibility Tester (test several coaches, keep and compare their scores), below the Remaining
 * Classes with level-eligible, clash-free suggestions. Every hand-over is checked again by the engine on the server.
 * A clash with the coach's own class or a level they are not listed for is never takeable; a class outside their
 * Availability / Preferred timing is takeable with a warning and needs an override reason (saved times never change).
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Check, ClipboardCopy, FlaskConical, Search, Send, UserCheck, Users } from 'lucide-react';
import { Alert, Badge, Button, Card, EmptyState, Field, MatchDonut, Modal, PercentBadge, ProgressLoader, Select, Spinner, Textarea, toast } from '../../components/ui';
import { cx } from '../../components/ui/cx';
import { ApiError } from '../../lib/api';
import { settleLiveVersion } from '../../lib/useLiveVersion';
import { useAcademyName } from '../../lib/branding';
import { displayCoachName } from '../../../shared/names';
import { levelCode } from '../../../shared/levels';
import { batchTypeLabel, LeaveType, requestLine, scheduleRequestText, shortDate } from '../../../shared/handover';
import type { CoachOption } from '../schedule/lookups';
import { Assignment, Candidate, Evaluation, handoverApi, Pool, PoolClass, refOf, Suggestion, Verdict } from './api';
import { ReasonModal } from './ReasonModal';

interface Test {
  coachId: string;
  run: number;
  sig: string;
  result: Evaluation | null;
  error: string;
  /** the bar reached 100 % — the donut shows */
  shown: boolean;
}

interface Pending {
  assignments: Assignment[];
  /** classes that need the override reason, with the warning words */
  flagged: { label: string; warnings: string[] }[];
  coverName: string;
}

const timeOf = (c: { time_slot: string; end_slot?: string | null }) => [c.time_slot, c.end_slot].filter(Boolean).join(' – ');

export const Workspace: React.FC<{
  pool: Pool;
  leave: LeaveType;
  breakId: string | null;
  originalId: string;
  originalName: string;
  coaches: CoachOption[];
  onChanged: () => Promise<void>;
}> = ({ pool, leave, breakId, originalId, originalName, coaches, onChanged }) => {
  const academy = useAcademyName();
  const names = pool.batch_type_names;
  const others = useMemo(
    () => coaches.filter((c) => c.active && c.engine_key && c.profile_id !== originalId)
      .sort((a, b) => a.full_name.localeCompare(b.full_name)),
    [coaches, originalId],
  );
  const coachName = useCallback((id: string) => {
    const c = coaches.find((x) => x.profile_id === id);
    return c ? displayCoachName(c.full_name, c.name_keep_exact) : 'Coach';
  }, [coaches]);

  // the pool as it is now: classes still with the coach on leave
  const sig = useMemo(() => pool.classes.map(refOf).join(','), [pool.classes]);
  const refs = useMemo(() => pool.classes.map((c) => ({ class_id: c.class_id, date: c.date })), [pool.classes]);

  // ── selection (Part 5.2) ─────────────────────────────────────────────────────────────────────────────────────
  const [selected, setSelected] = useState<Set<string>>(new Set());
  useEffect(() => {
    // a refresh keeps the ticks of classes that are still in the pool
    const live = new Set(pool.classes.map(refOf));
    setSelected((s) => new Set([...s].filter((r) => live.has(r))));
  }, [pool.classes]);
  const toggle = (r: string) => setSelected((s) => {
    const n = new Set(s);
    if (n.has(r)) n.delete(r); else n.add(r);
    return n;
  });

  // ── the compatibility tester (Part 4.2) ──────────────────────────────────────────────────────────────────────
  const [tests, setTests] = useState<Test[]>([]);
  const [active, setActive] = useState('');
  const [pick, setPick] = useState('');
  const runSeq = useRef(0);
  const runTest = useCallback(async (coachId: string) => {
    if (!coachId || !refs.length) return;
    const run = ++runSeq.current;
    setActive(coachId);
    setTests((ts) => {
      const rest = ts.filter((t) => t.coachId !== coachId);
      return [{ coachId, run, sig, result: null, error: '', shown: false }, ...rest];
    });
    try {
      const r = await handoverApi.evaluate({ cover_coach_id: coachId, original_coach_id: originalId, classes: refs });
      setTests((ts) => ts.map((t) => (t.coachId === coachId && t.run === run ? { ...t, result: r } : t)));
    } catch (e) {
      setTests((ts) => ts.map((t) => (t.coachId === coachId && t.run === run ? { ...t, error: (e as Error).message, shown: true } : t)));
    }
  }, [refs, sig, originalId]);
  const current = tests.find((t) => t.coachId === active) || null;
  // the pool changed (a hand-over here or on another screen): the active coach is tested again at once; the others are
  // marked "re-test" so an old score is never mistaken for a current one
  useEffect(() => {
    if (current && current.sig !== sig && current.result) void runTest(current.coachId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig]);
  const verdicts = useMemo(() => {
    const m = new Map<string, Verdict>();
    if (current?.result && current.sig === sig) for (const v of current.result.verdicts) m.set(refOf(v), v);
    return m;
  }, [current, sig]);

  // ── assigning ───────────────────────────────────────────────────────────────────────────────────────────────
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
  const [error, setError] = useState('');
  const byRef = useMemo(() => new Map(pool.classes.map((c) => [refOf(c), c])), [pool.classes]);
  const label = (c: { date: string; time_slot: string }) => `${shortDate(c.date)} · ${c.time_slot}`;

  const send = async (assignments: Assignment[], coverName: string) => {
    setBusy(true);
    setError('');
    try {
      const r = await handoverApi.assign({ leave_type: leave, break_id: breakId, original_coach_id: originalId, assignments });
      toast.show(`${r.handed_over} class${r.handed_over === 1 ? '' : 'es'} handed over to ${coverName}.`, { tone: 'success' });
      setPending(null);
      setSelected(new Set());
      settleLiveVersion();
      await onChanged();
    } catch (e) {
      const err = e as ApiError;
      if (err.code === 'reason_required' && err.details) {
        // the server found a time warning the screen did not know yet: ask for the reason for that class
        const d = err.details as { class_id: string; date: string; warnings: { text: string }[] };
        const c = byRef.get(refOf(d));
        setPending({ assignments, coverName, flagged: [{ label: c ? label(c) : d.date, warnings: d.warnings.map((w) => w.text) }] });
      } else {
        setError(err.message);
        setPending(null);
      }
    } finally {
      setBusy(false);
    }
  };

  /** Hand classes to one coach: a time warning asks for the override reason first. */
  const assignTo = (coverId: string, list: PoolClass[], warningsOf: (c: PoolClass) => string[]) => {
    const coverName = coachName(coverId);
    const assignments = list.map((c) => ({ class_id: c.class_id, date: c.date, cover_coach_id: coverId }));
    const flagged = list.map((c) => ({ label: label(c), warnings: warningsOf(c) })).filter((f) => f.warnings.length);
    if (flagged.length) setPending({ assignments, coverName, flagged });
    else void send(assignments, coverName);
  };

  const takeable = pool.classes.filter((c) => verdicts.get(refOf(c))?.takeable);
  const ticked = pool.classes.filter((c) => selected.has(refOf(c)));
  const tickedNotTakeable = ticked.filter((c) => !verdicts.get(refOf(c))?.takeable);
  const warnOf = (c: PoolClass) => (verdicts.get(refOf(c))?.warnings || []).map((w) => w.text);
  const ready = Boolean(current?.result && current.shown && current.sig === sig);

  // ── copy schedule request (Part 5.1) ─────────────────────────────────────────────────────────────────────────
  const [copyOpen, setCopyOpen] = useState(false);
  const copyList = ticked.length ? ticked : takeable.length ? takeable : pool.classes;
  const requestText = useMemo(
    () => scheduleRequestText(copyList.map((c) => requestLine(c, names)), { coachName: active ? coachName(active) : undefined, academy }),
    [copyList, names, active, coachName, academy],
  );

  const [filter, setFilter] = useState<'all' | 'open' | 'assigned'>('all');
  const total = pool.classes.length + pool.assigned.length;

  return (
    <div className="space-y-4">
      {error && <Alert tone="danger">{error}</Alert>}
      {pool.truncated && <Alert tone="warning">Only the first classes are listed. Choose a shorter window to see the rest.</Alert>}

      <div className="grid gap-4 lg:grid-cols-2 items-start">
        {/* ── LEFT: Break Classes Pool ── */}
        <Card className="p-0 overflow-hidden">
          <div className="px-4 py-3 border-b border-border flex flex-wrap items-center gap-2">
            <h3 className="font-semibold text-fg mr-auto">Break classes pool</h3>
            <PoolCount label="Unassigned" n={pool.classes.length - takeable.length} />
            {ready && <PoolCount label="Matched" n={takeable.length} tone="primary" />}
            <PoolCount label="Assigned" n={pool.assigned.length} tone="success" />
          </div>
          <div className="px-4 py-2 border-b border-border flex flex-wrap items-center gap-2 text-xs">
            {(['all', 'open', 'assigned'] as const).map((f) => (
              <button key={f} type="button" onClick={() => setFilter(f)}
                className={cx('px-2 py-1 rounded border', filter === f ? 'border-primary bg-primary-50 text-primary-700 font-semibold' : 'border-border text-fg-muted hover:bg-surface-muted')}>
                {f === 'all' ? `All (${total})` : f === 'open' ? `With ${originalName} (${pool.classes.length})` : `Handed over (${pool.assigned.length})`}
              </button>
            ))}
            {filter !== 'assigned' && pool.classes.length > 0 && (
              <span className="ml-auto flex gap-2">
                <button type="button" className="text-primary-700 hover:underline disabled:opacity-50 disabled:no-underline" disabled={!ready || !takeable.length}
                  onClick={() => setSelected(new Set(takeable.map(refOf)))}>Tick all takeable</button>
                <button type="button" className="text-primary-700 hover:underline" onClick={() => setSelected(new Set(pool.classes.map(refOf)))}>Tick all</button>
                <button type="button" className="text-fg-muted hover:underline" onClick={() => setSelected(new Set())}>Clear</button>
              </span>
            )}
          </div>
          {total === 0 ? (
            <EmptyState compact title="No classes in this window" message={`${originalName} has no classes from ${shortDate(pool.first_open_day || pool.from)} to ${shortDate(pool.to)}.`} />
          ) : (
            <ul className="divide-y divide-border lg:max-h-[60vh] overflow-y-auto overscroll-contain" aria-label="Break classes">
              {filter !== 'assigned' && pool.classes.map((c) => (
                <PoolRow key={refOf(c)} c={c} names={names} checked={selected.has(refOf(c))} onToggle={() => toggle(refOf(c))}
                  verdict={verdicts.get(refOf(c))} testedName={ready && active ? coachName(active) : ''} />
              ))}
              {filter !== 'open' && pool.assigned.map((a) => (
                <li key={a.handover_id} className="px-4 py-2.5 flex items-start gap-3 bg-surface-muted/40">
                  <Check className="w-4 h-4 mt-0.5 text-success-700 shrink-0" aria-hidden />
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium text-fg">{shortDate(a.date)}</div>
                    <div className="text-sm text-fg tabular-nums">{a.time_slot}</div>
                    <div className="text-xs text-fg-muted">{batchTypeLabel(a.batch_type, names)} · {levelCode(a.level_number)}</div>
                  </div>
                  <Badge tone="success" title={a.preference_override_reason ? `Override: ${a.preference_override_reason}` : undefined}>Assigned → {a.cover_coach}</Badge>
                </li>
              ))}
              {filter === 'open' && pool.classes.length === 0 && <li className="px-4 py-6 text-sm text-fg-muted text-center">Every class is handed over.</li>}
            </ul>
          )}
        </Card>

        {/* ── RIGHT: Coach Compatibility Tester ── */}
        <Card className="space-y-4">
          <div className="flex items-center gap-2">
            <FlaskConical className="w-4 h-4 text-primary-700" aria-hidden />
            <h3 className="font-semibold text-fg">Coach compatibility tester</h3>
          </div>
          {pool.classes.length === 0 ? (
            <p className="text-sm text-fg-muted">Nothing left to hand over.</p>
          ) : (
            <>
              <div className="flex flex-wrap items-end gap-2">
                <Field label="Test a coach against the classes still with the coach" htmlFor="ho-test-coach" className="flex-1 min-w-[12rem]">
                  <Select id="ho-test-coach" value={pick} onChange={(e) => setPick(e.target.value)}>
                    <option value="">Choose a coach</option>
                    {others.map((c) => <option key={c.profile_id} value={c.profile_id}>{displayCoachName(c.full_name, c.name_keep_exact)}</option>)}
                  </Select>
                </Field>
                <Button variant="primary" icon={<Search className="w-4 h-4" />} disabled={!pick || Boolean(current && !current.shown && current.coachId === pick)}
                  onClick={() => void runTest(pick)}>Test</Button>
              </div>

              {current && (
                <div className="rounded-lg border border-border p-3 space-y-3 min-h-[21rem]">
                  <div className="text-sm font-semibold text-fg">{coachName(current.coachId)}</div>
                  {!current.shown ? (
                    <ProgressLoader key={current.run} done={Boolean(current.result)} label={`Checking ${pool.classes.length} classes`}
                      onFinished={() => setTests((ts) => ts.map((t) => (t.run === current.run ? { ...t, shown: true } : t)))} />
                  ) : current.error ? (
                    <Alert tone="danger">{current.error}</Alert>
                  ) : current.result && (
                    <>
                      <MatchDonut
                        ariaLabel={`${current.result.takeable} of ${current.result.total} classes takeable`}
                        pct={current.result.match_pct}
                        parts={[
                          { key: 'ok', label: 'Takeable', value: current.result.takeable },
                          { key: 'clash', label: 'Clashing', value: current.result.clashing, color: 'var(--cm-scale-critical)' },
                          { key: 'level', label: 'Not eligible (level)', value: current.result.not_eligible, color: 'var(--cm-scale-low)' },
                          ...(current.result.blocked ? [{ key: 'other', label: 'Not possible (leave / inactive)', value: current.result.blocked }] : []),
                        ]}
                      />
                      <div className="flex flex-wrap items-center gap-2 text-sm">
                        <PercentBadge pct={current.result.match_pct} />
                        <span className="font-semibold tabular-nums">{current.result.takeable} Takeable / {current.result.clashing} Clashing</span>
                        {current.result.with_warnings > 0 && (
                          <Badge tone="warning" title="Outside the coach's Availability or Preferred timing: takeable with an override reason">
                            {current.result.with_warnings} outside their time
                          </Badge>
                        )}
                        {current.result.is_new_coach && <Badge tone="neutral">No classes yet this month</Badge>}
                      </div>
                      {current.sig !== sig && <Alert tone="warning">The classes changed since this test. Test again.</Alert>}
                    </>
                  )}
                </div>
              )}

              {tests.length > 1 && (
                <div>
                  <div className="text-xs font-semibold text-fg-muted mb-1.5">Tested coaches — compare</div>
                  <ul className="flex flex-wrap gap-2">
                    {tests.map((t) => (
                      <li key={t.coachId}>
                        <button type="button" onClick={() => (t.sig === sig ? setActive(t.coachId) : void runTest(t.coachId))}
                          className={cx('flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-sm', t.coachId === active ? 'border-primary bg-primary-50' : 'border-border hover:bg-surface-muted')}>
                          <span className="font-medium text-fg">{coachName(t.coachId)}</span>
                          {t.result ? (
                            <PercentBadge pct={t.result.match_pct}>{t.result.takeable}/{t.result.total}</PercentBadge>
                          ) : t.error ? <Badge tone="danger">error</Badge> : <Spinner className="w-3.5 h-3.5" />}
                          {t.sig !== sig && t.result && <span className="text-xs text-warning-700">re-test</span>}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* actions: Path A (everything takeable to this coach) and Path B (the ticked ones) */}
              <div className="flex flex-wrap gap-2 pt-1 border-t border-border">
                <Button variant="primary" icon={<UserCheck className="w-4 h-4" />} disabled={!ready || !ticked.length || tickedNotTakeable.length > 0 || busy}
                  loading={busy} onClick={() => active && assignTo(active, ticked, warnOf)}>
                  Assign selected ({ticked.length})
                </Button>
                <Button icon={<Users className="w-4 h-4" />} disabled={!ready || !takeable.length || busy}
                  onClick={() => active && assignTo(active, takeable, warnOf)}>
                  Select all &amp; assign ({takeable.length})
                </Button>
                <Button icon={<ClipboardCopy className="w-4 h-4" />} disabled={!pool.classes.length} onClick={() => setCopyOpen(true)}>Copy schedule request</Button>
              </div>
              {ready && tickedNotTakeable.length > 0 && (
                <p className="text-xs text-danger-700">
                  {tickedNotTakeable.length} ticked class{tickedNotTakeable.length === 1 ? '' : 'es'} cannot go to {coachName(active)} (clash or level). Untick {tickedNotTakeable.length === 1 ? 'it' : 'them'} or test another coach.
                </p>
              )}
              {!current && <p className="text-xs text-fg-muted">Test one or more coaches; each score stays here to compare. Unticked classes stay with {originalName} in Remaining classes below.</p>}
            </>
          )}
        </Card>
      </div>

      <Remaining pool={pool} originalId={originalId} others={others} coachName={coachName} busy={busy}
        onAssign={(coverId, c, warnings) => assignTo(coverId, [c], () => warnings)} />

      {/* override reason (Part 4.3): one class lets through; the coach's saved times are not changed */}
      <ReasonModal
        open={Boolean(pending)}
        title="Violates Coach Preference Time"
        description={pending ? `${pending.flagged.length} class${pending.flagged.length === 1 ? ' is' : 'es are'} outside ${pending.coverName}'s Availability or Preferred timing. The saved times are not changed.` : ''}
        label="Override reason"
        placeholder="e.g. Coach agreed by phone"
        confirmLabel={`Assign ${pending?.assignments.length || 0} with override`}
        busy={busy}
        onClose={() => setPending(null)}
        onConfirm={(reason) => pending && void send(pending.assignments.map((a) => ({ ...a, override_reason: reason })), pending.coverName)}
      >
        <ul className="text-sm space-y-1.5">
          {pending?.flagged.map((f) => (
            <li key={f.label} className="flex gap-2">
              <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0 text-warning-700" aria-hidden />
              <span><span className="font-medium">{f.label}</span> — <span className="text-fg-muted">{f.warnings.join(' ')}</span></span>
            </li>
          ))}
        </ul>
      </ReasonModal>

      <CopyRequest open={copyOpen} onClose={() => setCopyOpen(false)} text={requestText} count={copyList.length}
        scope={ticked.length ? 'the ticked classes' : takeable.length ? `the classes ${coachName(active)} can take` : 'every class still with the coach'} />
    </div>
  );
};

const PoolCount: React.FC<{ label: string; n: number; tone?: 'primary' | 'success' }> = ({ label, n, tone }) => (
  <Badge tone={tone || 'neutral'}><span className="tabular-nums">{n}</span>&nbsp;{label}</Badge>
);

const PoolRow: React.FC<{ c: PoolClass; names: Record<string, string>; checked: boolean; onToggle: () => void; verdict?: Verdict; testedName: string }> = ({ c, names, checked, onToggle, verdict, testedName }) => {
  const id = `ho-${c.class_id}-${c.date}`.replace(/[^A-Za-z0-9_-]/g, '_');
  let status: React.ReactNode = <Badge tone="neutral">Unassigned</Badge>;
  if (verdict) {
    if (verdict.status === 'clash') status = <Badge tone="danger" title={verdict.blockers.map((b) => b.text).join(' ')}>Clash</Badge>;
    else if (verdict.status === 'not_eligible') status = <Badge tone="danger" title={verdict.blockers.map((b) => b.text).join(' ')}>Not eligible</Badge>;
    else if (!verdict.takeable) status = <Badge tone="danger" title={verdict.blockers.map((b) => b.text).join(' ')}>Not possible</Badge>;
    else if (verdict.warnings.length) status = <Badge tone="warning" title={`Outside their time — needs an override reason. ${verdict.warnings.map((w) => w.text).join(' ')}`}><AlertTriangle className="w-3 h-3" aria-label="outside their time" /> Matched</Badge>;
    else status = <Badge tone="primary">Matched</Badge>;
  }
  const why = verdict && !verdict.takeable
    ? verdict.clash
      ? `${testedName} already teaches ${verdict.clash.time_slot}${verdict.clash.batch_name ? ` (${verdict.clash.batch_name})` : ''}.`
      : verdict.blockers.map((b) => b.text).join(' ')
    : verdict?.warnings.length ? verdict.warnings.map((w) => w.text).join(' ') : '';
  return (
    <li className="px-4 py-2.5 flex items-start gap-3">
      <input id={id} type="checkbox" className="mt-1 w-4 h-4 accent-[var(--cm-primary)]" checked={checked} onChange={onToggle} />
      <label htmlFor={id} className="min-w-0 flex-1 cursor-pointer">
        <div className="text-sm font-medium text-fg">{shortDate(c.date)} · {c.weekday}</div>
        <div className="text-sm text-fg tabular-nums">{timeOf(c)}</div>
        <div className="text-xs text-fg-muted">
          {batchTypeLabel(c.batch_type, names)} · <span className="font-mono" title={c.level || undefined}>{levelCode(c.level_number)}</span>
          {c.students > 0 && <> · {c.students} student{c.students === 1 ? '' : 's'}</>}
          {c.is_tournament && <> · tournament</>}
        </div>
        {why && <div className={cx('text-xs mt-0.5', verdict?.takeable ? 'text-warning-700' : 'text-danger-700')}>{why}</div>}
      </label>
      <span className="shrink-0">{status}</span>
    </li>
  );
};

/** Part 5.1: Date, Day, Time, Batch Type only — built by shared/handover.ts from a whitelist. */
const CopyRequest: React.FC<{ open: boolean; onClose: () => void; text: string; count: number; scope: string }> = ({ open, onClose, text, count, scope }) => {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (open) setCopied(false);
  }, [open]);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      toast.show('Could not copy. Select the text and copy it by hand.', { tone: 'warning' });
    }
  };
  return (
    <Modal open={open} onClose={onClose} title="Copy schedule request"
      description={`${count} class${count === 1 ? '' : 'es'} (${scope}). Only date, day, time and batch type — no student names or contacts.`}
      footer={<><Button onClick={onClose}>Close</Button><Button variant="primary" icon={copied ? <Check className="w-4 h-4" /> : <ClipboardCopy className="w-4 h-4" />} onClick={() => void copy()}>{copied ? 'Copied' : 'Copy'}</Button></>}>
      <Textarea readOnly rows={Math.min(14, count + 5)} value={text} className="font-mono text-xs" aria-label="Schedule request text" onFocus={(e) => e.currentTarget.select()} />
    </Modal>
  );
};

/**
 * Part 5.3 — the classes still with the coach on leave. Suggestions are strictly level-eligible and clash-free (time
 * warnings shown, reason asked); "Other coach" is a manual pick the server still checks.
 */
const Remaining: React.FC<{
  pool: Pool;
  originalId: string;
  others: CoachOption[];
  coachName: (id: string) => string;
  busy: boolean;
  onAssign: (coverId: string, c: PoolClass, warnings: string[]) => void;
}> = ({ pool, originalId, others, coachName, busy, onAssign }) => {
  const [sugg, setSugg] = useState<Map<string, Suggestion> | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState('');
  const [choice, setChoice] = useState<Record<string, string>>({});
  const sig = pool.classes.map(refOf).join(',');
  const find = useCallback(async () => {
    if (!pool.classes.length) return;
    setLoading(true);
    setErr('');
    try {
      const r = await handoverApi.suggest({ original_coach_id: originalId, classes: pool.classes.map((c) => ({ class_id: c.class_id, date: c.date })) });
      setSugg(new Map(r.classes.map((s) => [refOf(s), s])));
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [pool.classes, originalId]);
  // suggestions follow the pool (a hand-over changes who is free)
  useEffect(() => {
    if (sugg) void find();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig]);

  if (!pool.classes.length) return null;
  const noneCount = sugg ? pool.classes.filter((c) => sugg.get(refOf(c))?.none).length : 0;
  return (
    <Card className="p-0 overflow-hidden">
      <div className="px-4 py-3 border-b border-border flex flex-wrap items-center gap-2">
        <h3 className="font-semibold text-fg mr-auto">Remaining classes <span className="text-fg-muted font-normal">({pool.classes.length})</span></h3>
        <Button size="sm" icon={<Search className="w-4 h-4" />} loading={loading} onClick={() => void find()}>{sugg ? 'Refresh suggestions' : 'Find coaches'}</Button>
      </div>
      {err && <div className="p-3"><Alert tone="danger">{err}</Alert></div>}
      {noneCount > 0 && (
        <div className="p-3 pb-0"><Alert tone="warning">{noneCount} class{noneCount === 1 ? ' has' : 'es have'} no eligible coach. Pick another coach by hand (the server still checks) or keep {noneCount === 1 ? 'it' : 'them'} with the coach.</Alert></div>
      )}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[40rem] text-sm">
          <thead className="text-xs text-fg-muted bg-surface-muted">
            <tr>
              <th className="text-left font-medium px-3 py-2">Date</th>
              <th className="text-left font-medium px-3 py-2">Day</th>
              <th className="text-left font-medium px-3 py-2">Time</th>
              <th className="text-left font-medium px-3 py-2">Batch type</th>
              <th className="text-left font-medium px-3 py-2">Level</th>
              <th className="text-left font-medium px-3 py-2">Students</th>
            </tr>
          </thead>
          {pool.classes.map((c) => {
            const r = refOf(c);
            const s = sugg?.get(r);
            const pickId = choice[r] || '';
            const cand: Candidate | undefined = s?.candidates.find((x) => x.coach_id === pickId);
            return (
              // one class = its details + its cover-coach picker on the line below (the picker never scrolls out of view)
              <tbody key={r} className="border-t border-border">
                <tr className="align-top">
                  <td className="px-3 pt-2 whitespace-nowrap">{shortDate(c.date)}</td>
                  <td className="px-3 pt-2">{c.weekday}</td>
                  <td className="px-3 pt-2 whitespace-nowrap">{timeOf(c)}</td>
                  <td className="px-3 pt-2">{batchTypeLabel(c.batch_type, pool.batch_type_names)}</td>
                  <td className="px-3 pt-2 font-mono" title={c.level || undefined}>{levelCode(c.level_number)}</td>
                  <td className="px-3 pt-2 text-fg-muted">{c.student_names.length ? c.student_names.join(', ') : '—'}</td>
                </tr>
                <tr>
                  <td colSpan={6} className="px-3 pt-1.5 pb-2.5">
                    {s?.none && (
                      <p className="text-xs text-danger-700 mb-1.5 flex gap-1"><AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" aria-hidden />No eligible coach available for this class (running out of coaches).</p>
                    )}
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-medium text-fg-muted">Cover coach</span>
                      <Select aria-label={`Cover coach for ${shortDate(c.date)} ${c.time_slot}`} value={pickId} className="w-auto min-w-[14rem] max-w-full"
                        onChange={(e) => setChoice((m) => ({ ...m, [r]: e.target.value }))}>
                        <option value="">{s ? (s.none ? 'Choose a coach by hand' : 'Choose a suggested coach') : 'Choose a coach'}</option>
                        {s && s.candidates.length > 0 && (
                          <optgroup label="Suggested (level OK, no clash)">
                            {s.candidates.map((x) => (
                              <option key={x.coach_id} value={x.coach_id}>
                                {x.name}{x.warnings.length ? ' — outside their time' : ''}{x.knows_students ? ` — knows ${x.knows_students}` : ''}
                              </option>
                            ))}
                          </optgroup>
                        )}
                        <optgroup label={s ? 'Other coaches (checked when you assign)' : 'Coaches (checked when you assign)'}>
                          {others.filter((o) => !s?.candidates.some((x) => x.coach_id === o.profile_id)).map((o) => (
                            <option key={o.profile_id} value={o.profile_id}>{coachName(o.profile_id)}</option>
                          ))}
                        </optgroup>
                      </Select>
                      <Button size="sm" variant="primary" icon={<Send className="w-3.5 h-3.5" />} disabled={!pickId || busy}
                        onClick={() => onAssign(pickId, c, (cand?.warnings || []).map((w) => w.text))}>Assign</Button>
                      {s && !s.none && !pickId && <span className="text-xs text-fg-muted">{s.candidates.length} suggested{s.more ? ` (+${s.more} more)` : ''}</span>}
                    </div>
                    {cand?.warnings.length ? <p className="text-xs text-warning-700 mt-1">{cand.warnings.map((w) => w.text).join(' ')} An override reason is asked.</p> : null}
                  </td>
                </tr>
              </tbody>
            );
          })}
        </table>
      </div>
    </Card>
  );
};

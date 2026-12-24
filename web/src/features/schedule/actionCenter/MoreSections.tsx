/**
 * Action Center → More (M5.18–M5.23, M2.22): Coach free time · Deleted & restored · Approved exceptions · Smart batch
 * opportunities · Merge small batches · New trainer assignment. Read-mostly screens over the engine's own data; Restore,
 * Revert and the trainer assignment (the engine's own plans, one Undo) are the only writes.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { firstRows, LIST_PAGE } from './showMore';
import { PersonPicker } from '../../../components/people/PersonPicker';
import { AlertTriangle, Info } from 'lucide-react';
import { RecentChangesFeed } from '../RecentChanges';
import { useLiveVersion } from '../../../lib/useLiveVersion';
import { Alert, Badge, Button, Card, EmptyState, Input, Select, cx, toast } from '../../../components/ui';
import { engine, type DeletedClass } from '../engineApi';
import { EngineView, useEngine } from '../useEngine';
import { displayCoachName, displayStudentName } from '../../../../shared/names';
import { CoachName } from '../../coaches/CoachPanel';
import { BatchTypeName } from '../../academy/batchTypes';
import { useCoaches } from '../lookups';
import { StudentName, StudentNames } from '../../students/StudentPanel';
import { levelsInText, levelText } from '../../../../shared/levels';

export type MoreId = 'issues' | 'deleted_classes' | 'coach_free' | 'deleted' | 'exceptions' | 'smart' | 'merge' | 'trainer';
export const MORE_TITLES: Record<MoreId, string> = {
  issues: 'Issue list & recent changes',
  deleted_classes: 'Deleted classes',
  trainer: 'New trainer assignment',
  coach_free: 'Coach free time',
  deleted: 'Deleted students, trainers & batches',
  exceptions: 'Approved exceptions',
  smart: 'Smart batch opportunities',
  merge: 'Merge small batches',
};

export const MoreSection: React.FC<{ id: MoreId; month: string; onChanged: () => void }> = ({ id, month, onChanged }) => (
  <Card>
    <h3 className="text-base font-semibold mb-3">{MORE_TITLES[id]}</h3>
    {id === 'issues' && <IssueList month={month} onChanged={onChanged} />}
    {id === 'coach_free' && <CoachFree month={month} />}
    {id === 'deleted_classes' && <DeletedClasses month={month} onChanged={onChanged} />}
    {id === 'deleted' && <Deleted month={month} onChanged={onChanged} />}
    {id === 'exceptions' && <Exceptions month={month} onChanged={onChanged} />}
    {id === 'smart' && <Smart month={month} />}
    {id === 'merge' && <Merge month={month} />}
    {id === 'trainer' && <TrainerAssignment month={month} onChanged={onChanged} />}
  </Card>
);

const CoachFree: React.FC<{ month: string }> = ({ month }) => {
  const [coach, setCoach] = useState('');
  const [status, setStatus] = useState('');
  const [date, setDate] = useState('');
  const { state, reload } = useEngine(() => engine.coachAvailability({ month, coach_name: coach || undefined, status: status || undefined, date: date || undefined }), [month, coach, status, date]);
  useLiveVersion(reload);
  // APP-08: a page of rows at a time with "Show more"; new filters start at the first page again
  const [upTo, setUpTo] = useState(LIST_PAGE);
  useEffect(() => setUpTo(LIST_PAGE), [month, coach, status, date]);
  return (
    <>
      <div className="flex flex-wrap gap-2 mb-3">
        <Input aria-label="Coach" placeholder="Coach" className="w-40" value={coach} onChange={(e) => setCoach(e.target.value)} />
        <Input aria-label="Date" type="date" className="w-44" value={date} onChange={(e) => setDate(e.target.value)} />
        <Select aria-label="Status" className="w-44" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">Any status</option>
          <option value="Available">Available</option>
          <option value="Full">Full</option>
          <option value="Partial">Partial</option>
        </Select>
      </div>
      <EngineView state={state} reload={reload}>
        {(d: any) => {
          const rows: any[] = d.records || [];
          const open = rows.reduce((n, r) => n + (r.available_slots_count || 0), 0);
          const coaches = new Set(rows.map((r) => r.coach_name)).size;
          const page = firstRows(rows, upTo);
          return rows.length === 0 ? (
            <EmptyState title="No days match" />
          ) : (
            <>
              <p className="text-sm text-fg-muted mb-2">{coaches} coaches · {open} open hours in {rows.length} coach-days</p>
              <div className="overflow-x-auto max-h-[28rem] overflow-y-auto">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-surface text-xs text-fg-muted text-left">
                    <tr><th className="py-1 pr-2">Date</th><th className="pr-2">Coach</th><th className="pr-2">Booked</th><th className="pr-2">Open slots</th><th>Status</th></tr>
                  </thead>
                  <tbody>
                    {page.rows.map((r, i) => (
                      <tr key={i} className="border-t border-border align-top">
                        <td className="py-1 pr-2 whitespace-nowrap">{r.day?.slice(0, 3)} {r.date}</td>
                        <td className="pr-2 font-medium"><CoachName name={r.coach_name} /></td>
                        <td className="pr-2">{r.assigned_classes_count}/{r.daily_limit}</td>
                        <td className="pr-2 text-fg-muted">{(r.available_slots || []).join(', ') || '—'}</td>
                        <td><Badge tone={r.has_conflict ? 'danger' : r.status === 'Full' ? 'neutral' : 'success'}>{r.status}</Badge></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {page.rest > 0 && (
                <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-fg-muted">
                  <span>Showing {page.rows.length} of {rows.length} coach-days.</span>
                  <Button size="sm" variant="ghost" onClick={() => setUpTo(upTo + LIST_PAGE)}>Show more ({page.rest})</Button>
                </div>
              )}
            </>
          );
        }}
      </EngineView>
    </>
  );
};

/**
 * Deleted classes (MASTER_ENGINEERING_PROMPT Part A): every class deleted this month, with what it was (date, time, coach,
 * level, batch, students) and who deleted it. Restore puts the same class back; the engine checks the month as it is now
 * and refuses when the coach is busy or away, or when a student now has another class that day — then "Restore without"
 * leaves those students out. A second Restore of the same class is refused, so nothing is ever doubled.
 */
const DeletedClasses: React.FC<{ month: string; onChanged: () => void }> = ({ month, onChanged }) => {
  const { state, reload } = useEngine(() => engine.deletedClasses(month), [month]);
  useLiveVersion(reload);
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const restore = async (row: DeletedClass, drop: string[] = []) => {
    setBusy(row.exception_id);
    setMsg(null);
    try {
      const r = await engine.restoreDeletedClass(row.exception_id, month, drop);
      const without = drop.length ? ` without ${drop.length} student${drop.length === 1 ? '' : 's'}` : '';
      const note = (r.notes || []).length ? ` ${r.notes.join(' ')}` : '';
      toast.show(`Class restored${without}.${note}`, { tone: 'success' });
      reload();
      onChanged();
    } catch (e: any) {
      setMsg({ tone: 'danger', text: e.message || 'Could not restore the class.' });
      reload();
    } finally {
      setBusy('');
    }
  };
  return (
    <>
      <p className="text-sm text-fg-muted mb-3">
        Classes deleted this month, with who was in them. Restore brings the same class back after checking the schedule as it is now.
      </p>
      {msg && <Alert tone={msg.tone} className="mb-2">{msg.text}</Alert>}
      <EngineView state={state} reload={reload}>
        {(d: { classes: DeletedClass[] }) => {
          const rows = d.classes || [];
          if (rows.length === 0) return <EmptyState title="No deleted classes this month" />;
          return (
            <ul className="divide-y divide-border text-sm">
              {rows.map((r) => {
                const c = r.conflicts || { class: [], students: {}, notes: [] };
                const name = (sid: string) => displayStudentName(r.student_names[r.student_ids.indexOf(sid)] || sid);
                const clashing = Object.keys(c.students || {});
                const blocked = r.restorable === false || (c.class || []).length > 0;
                return (
                  <li key={r.exception_id} className="py-3 flex flex-col gap-1">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <span>
                        <span className="font-medium">{r.date} · {r.time_slot}</span> · <CoachName name={r.coach_name} />
                        {r.student_level ? <> · <Badge>{levelText(r.student_level)}</Badge></> : null}
                        {r.batch_type ? <> <Badge><BatchTypeName code={r.batch_type} /></Badge></> : null}
                        {r.batch_name ? <span className="text-fg-muted"> · {levelsInText(r.batch_name)}</span> : null}
                        <span className="block">
                          <StudentNames people={r.student_ids.map((sid) => ({ id: sid, label: name(sid) }))} empty={<span className="text-fg-muted">No students</span>} />
                        </span>
                        <span className="block text-xs text-fg-muted">
                          Deleted {r.deleted_at || ''}{r.deleted_by ? ` by ${r.deleted_by}` : ''}{r.reason ? ` · ${r.reason}` : ''}
                        </span>
                      </span>
                      <span className="flex flex-wrap gap-2">
                        {clashing.length > 0 && !blocked && (
                          <Button size="sm" variant="secondary" disabled={busy === r.exception_id} onClick={() => restore(r, clashing)}>
                            Restore without {clashing.length === 1 ? name(clashing[0]) : `${clashing.length} students`}
                          </Button>
                        )}
                        <Button size="sm" variant="primary" disabled={blocked || clashing.length > 0 || busy === r.exception_id}
                          title={blocked ? 'This class cannot come back as it is: see the reason below.' : clashing.length ? 'Some students now have another class that day.' : undefined}
                          onClick={() => restore(r)}>
                          {busy === r.exception_id ? 'Restoring…' : 'Restore'}
                        </Button>
                      </span>
                    </div>
                    {(c.class || []).map((t, i) => <Alert key={`c${i}`} tone="danger">{t}</Alert>)}
                    {clashing.map((sid) => (
                      <p key={sid} className="text-xs text-warning-700 flex items-start gap-1">
                        <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" aria-hidden />
                        <span>{name(sid)}: {(c.students[sid] || []).join(' ')}</span>
                      </p>
                    ))}
                    {(c.notes || []).map((t, i) => (
                      <p key={`n${i}`} className="text-xs text-fg-muted flex items-start gap-1">
                        <Info className="w-3.5 h-3.5 mt-0.5 shrink-0" aria-hidden /><span>{t}</span>
                      </p>
                    ))}
                  </li>
                );
              })}
            </ul>
          );
        }}
      </EngineView>
    </>
  );
};

const Deleted: React.FC<{ month: string; onChanged: () => void }> = ({ month, onChanged }) => {
  const { state, reload } = useEngine(() => engine.deletedRecords(), []);
  useLiveVersion(reload);
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const restore = async (id: string) => {
    setBusy(id);
    try {
      const r: any = await engine.restoreDeleted(id, month);
      setMsg({ tone: 'success', text: r?.message || 'Restored.' });
      onChanged();
    } catch (e: any) {
      setMsg({ tone: 'danger', text: e.message });
    } finally {
      setBusy('');
      reload();
    }
  };
  return (
    <>
      <p className="text-sm text-fg-muted mb-3">Removed students, trainers and batches stay listed here, newest first. Past classes are kept. Deleted classes have their own list.</p>
      {msg && <Alert tone={msg.tone} className="mb-2">{msg.text}</Alert>}
      <EngineView state={state} reload={reload}>
        {(d: any) => {
          const rows: any[] = d.records || [];
          return rows.length === 0 ? (
            <EmptyState title="Nothing deleted" />
          ) : (
            <ul className="divide-y divide-border text-sm">
              {rows.map((r) => (
                <li key={r.record_id} className="py-2 flex flex-wrap items-center gap-2 justify-between">
                  <span>
                    <span className="font-medium">{r.record_name}</span> <Badge>{r.record_type}</Badge> <Badge tone="warning">{String(r.deletion_scope).replace(/_/g, ' ')}</Badge>
                    <span className="block text-xs text-fg-muted">
                      {r.deleted_at} · {r.deleted_by}
                      {r.historical_classes_preserved ? ` · ${r.historical_classes_preserved} past classes kept` : ''}
                      {r.affected_future_classes ? ` · ${r.affected_future_classes} upcoming classes affected` : ''}
                    </span>
                  </span>
                  {r.deletion_scope === 'restored_active'
                    ? <Badge tone="success">Restored</Badge>
                    : <Button size="sm" disabled={busy === r.record_id} onClick={() => restore(r.record_id)}>{busy === r.record_id ? 'Restoring…' : 'Restore'}</Button>}
                </li>
              ))}
            </ul>
          );
        }}
      </EngineView>
    </>
  );
};

const Exceptions: React.FC<{ month: string; onChanged: () => void }> = ({ month, onChanged }) => {
  const { state, reload } = useEngine(() => engine.exceptions(month), [month]);
  useLiveVersion(reload);
  const [msg, setMsg] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const revert = async (id: string) => {
    try {
      await engine.revertException(id, month);
      setMsg({ tone: 'success', text: 'Reverted: the class is back as it was.' });
      reload();
      onChanged();
    } catch (e: any) {
      setMsg({ tone: 'danger', text: e.message });
    }
  };
  return (
    <>
      <p className="text-sm text-fg-muted mb-3">Every change that departs from the month's plan, with who made it and why. Revert puts the class back.</p>
      {msg && <Alert tone={msg.tone} className="mb-2">{msg.text}</Alert>}
      <EngineView state={state} reload={reload}>
        {(d: any) => {
          const rows: any[] = d.exceptions || d.records || (Array.isArray(d) ? d : []);
          return rows.length === 0 ? (
            <EmptyState title="No approved exceptions this month" />
          ) : (
            <ul className="divide-y divide-border text-sm">
              {rows.map((r) => (
                <li key={r.id} className="py-2 flex flex-wrap justify-between gap-2">
                  <span>
                    <span className="font-medium">{r.date} {String(r.start_time || '').split('-')[0]}</span> · <CoachName name={r.coach_id} /> · <Badge>{String(r.action_type).replace(/_/g, ' ')}</Badge>{' '}
                    <Badge tone="primary">{String(r.subtype).replace(/_/g, ' ')}</Badge>
                    <span className="block text-xs text-fg-muted">
                      {(r.affected_student_ids || []).length} student(s) · {r.reason || 'no reason'} · {r.created_by}, {r.created_at}
                    </span>
                  </span>
                  <Button size="sm" variant="ghost" onClick={() => revert(r.id)}>Revert</Button>
                </li>
              ))}
            </ul>
          );
        }}
      </EngineView>
    </>
  );
};

const Smart: React.FC<{ month: string }> = ({ month }) => {
  const { state, reload } = useEngine(() => engine.smartBatches(month), [month]);
  useLiveVersion(reload);
  return (
    <EngineView state={state} reload={reload}>
      {(d: any) => {
        const rows: any[] = d.opportunities || [];
        return rows.length === 0 ? (
          <EmptyState title="No opportunities" message="Students who are missing classes would not fill any existing or new batch better." />
        ) : (
          <ul className="divide-y divide-border text-sm">
            {rows.map((o) => (
              <li key={o.opportunity_id} className="py-2">
                <div className="font-medium flex flex-wrap items-center gap-2">{o.title} <Badge tone="primary">Resolves {o.student_count ?? (o.student_ids || []).length} students</Badge></div>
                {(o.student_names || []).length > 0 && <div className="text-xs text-fg">Students: <StudentNames people={(o.student_names as string[]).map((n, i) => ({ code: o.student_ids?.[i], label: n }))} /></div>}
                <div className="text-fg-muted">{o.suggestion || o.impact_summary}</div>
                <div className="text-xs text-fg-muted">
                  {levelText(o.student_level)} · <BatchTypeName code={o.batch_type} /> · {o.student_count ?? (o.student_ids || []).length} students
                  {o.potential_seats_saved ? ` · saves ${o.potential_seats_saved} seats` : ''}{o.requires_confirmation ? ' · needs your OK' : ''}
                </div>
              </li>
            ))}
          </ul>
        );
      }}
    </EngineView>
  );
};

const Merge: React.FC<{ month: string }> = ({ month }) => {
  const { state, reload } = useEngine(() => engine.consolidation(month), [month]);
  useLiveVersion(reload);
  return (
    <EngineView state={state} reload={reload}>
      {(d: any) => {
        const rows: any[] = d.advisories || [];
        return rows.length === 0 ? (
          <EmptyState title="No small batches to merge" />
        ) : (
          <ul className="divide-y divide-border text-sm">
            {rows.map((o, i) => (
              <li key={i} className={cx('py-2')}>
                <div className="font-medium">{o.date} {String(o.time_slot).split('-')[0]} · <CoachName name={o.coach_name} /> · {levelText(o.student_level)} <BatchTypeName code={o.batch_type} /></div>
                <div className="text-fg-muted">{o.suggestion}</div>
                {o.potential_seats_saved ? <div className="text-xs text-fg-muted">Would free {o.potential_seats_saved} seat(s)</div> : null}
              </li>
            ))}
          </ul>
        );
      }}
    </EngineView>
  );
};

/**
 * M2.22 — New trainer assignment: pick a trainer → the engine's plan with ONLY that trainer for each student of
 * their levels who is missing classes ("Every week with <trainer>") → assign the ones you tick in one go (one Undo).
 * A removed coach's upcoming classes are offered to another coach on their own card in Fix now ("Give the class to …").
 */
const TrainerAssignment: React.FC<{ month: string; onChanged: () => void }> = ({ month, onChanged }) => {
  const coaches = useCoaches();
  const [coach, setCoach] = useState('');
  const [rows, setRows] = useState<{ item: any; option: any }[] | null>(null);
  const [none, setNone] = useState<string[]>([]);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [progress, setProgress] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ tone: 'success' | 'danger'; text: string; doneId?: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const find = async () => {
    setBusy(true);
    setMsg(null);
    setRows(null);
    try {
      const ac: any = await engine.actionCenter(month);
      const levels = new Set((coaches.find((c) => c.engine_key.toUpperCase() === coach)?.levels || []).map((l) => `Level ${l.level}`));
      const missing = (ac.items || []).filter((it: any) => it.kind === 'missing' && it.student_id && (!levels.size || levels.has(it.level))).slice(0, 40);
      const found: { item: any; option: any }[] = [];
      const skipped: string[] = [];
      for (const [i, it] of missing.entries()) {
        setProgress(`Checking ${i + 1} of ${missing.length}: ${it.student_name}`);
        try {
          const plans = await engine.plans(it.student_id, it.needed, month);
          const mine = (plans.option_sets || []).filter((o) => (o.items || []).length && (o.items || []).every((x: any) => String(x.coach_id).toUpperCase() === coach));
          mine.sort((a, b) => (b.classes_covered || 0) - (a.classes_covered || 0));
          if (mine[0]) found.push({ item: it, option: mine[0] });
          else skipped.push(it.student_name);
        } catch {
          skipped.push(it.student_name);
        }
      }
      setRows(found);
      setNone(skipped);
      setSel(new Set(found.filter((f) => !f.option.needs_ok).map((f) => f.item.id)));
    } catch (e: any) {
      setMsg({ tone: 'danger', text: e.message });
    } finally {
      setProgress(null);
      setBusy(false);
    }
  };
  const assign = async () => {
    if (!rows) return;
    setBusy(true);
    try {
      const picked = rows.filter((r) => sel.has(r.item.id));
      const res: any = await engine.acceptFixesBulk(month, picked.map((r) => ({ month, student_id: r.item.student_id, items: r.option.items, item_id: r.item.id, title: `${r.item.student_name} with ${coach}` })));
      setMsg({ tone: res?.applied_count ? 'success' : 'danger', text: `Assigned ${res?.applied_count || 0} student(s) to ${displayCoachName(coach)}.${res?.failed?.length ? ` ${res.failed.length} no longer fit.` : ''}`, doneId: res?.done_id });
      setRows(null);
      onChanged();
    } catch (e: any) {
      setMsg({ tone: 'danger', text: e.message });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-3">
      <p className="text-sm text-fg-muted">For a new or freed-up trainer: the students of their levels who are still missing classes, each with the engine's plan using only this trainer.</p>
      <div className="flex flex-wrap gap-2 items-center">
        <div className="w-72">
          <PersonPicker kind="coach" aria-label="Trainer" placeholder="Pick a trainer"
            value={coaches.find((c) => c.engine_key.toUpperCase() === coach)?.profile_id || null}
            onChange={(id) => (setCoach((coaches.find((c) => c.profile_id === id)?.engine_key || '').toUpperCase()), setRows(null))} />
        </div>
        <Button disabled={!coach || busy} loading={busy && !rows} onClick={find}>Find students for this trainer</Button>
      </div>
      {progress && <p className="text-xs text-fg-muted">{progress}</p>}
      {msg && (
        <Alert tone={msg.tone} className="flex items-center justify-between gap-2">
          <span>{msg.text}</span>
          {msg.doneId && <Button size="sm" onClick={async () => (await engine.undo(month, msg.doneId!), setMsg({ tone: 'success', text: 'Undone.' }), onChanged())}>Undo</Button>}
        </Alert>
      )}
      {rows && (rows.length === 0 ? <EmptyState title={`No missing student fits ${displayCoachName(coach)}`} message={none.length ? `Checked: ${none.slice(0, 8).join(', ')}${none.length > 8 ? '…' : ''}` : undefined} /> : (
        <>
          <ul className="divide-y divide-border text-sm">
            {rows.map((r) => (
              <li key={r.item.id} className="py-2 flex items-start gap-2">
                <input type="checkbox" className="mt-1" checked={sel.has(r.item.id)} onChange={() => setSel((s) => { const x = new Set(s); x.has(r.item.id) ? x.delete(r.item.id) : x.add(r.item.id); return x; })} />
                <span className="flex-1">
                  <StudentName code={r.item.student_id} className="font-medium">{displayStudentName(r.item.student_name)}</StudentName> <span className="text-fg-muted">· {levelText(r.item.level)} · missing {r.item.needed}</span>
                  <span className="block text-xs text-fg-muted">{r.option.pattern_text || r.option.title} — covers {r.option.classes_covered} of {r.item.needed}{r.option.needs_ok ? ' · needs your OK' : ''}</span>
                </span>
                {!r.option.is_complete && <Badge tone="warning">Partial</Badge>}
              </li>
            ))}
          </ul>
          <Button variant="success" disabled={!sel.size || busy} loading={busy} onClick={assign}>Assign {sel.size} to {displayCoachName(coach)}</Button>
        </>
      ))}
    </div>
  );
};

/**
 * The earlier scheduler's "Attention > General" (M5.21): the latest changes (NEW since you last looked), then the live list of rule and data
 * issues — search, category filter, "Action required" before "For information", Resolve. Reloads when the schedule changes.
 */
const IssueList: React.FC<{ month: string; onChanged: () => void }> = ({ month, onChanged }) => {
  const { state, reload } = useEngine(() => engine.attentionIssues(month), [month]);
  useLiveVersion(reload);
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const resolve = async (id: string) => {
    setBusy(id);
    try {
      await engine.resolveIssue(id, month);
      setMsg({ tone: 'success', text: 'Resolved.' });
      reload();
      onChanged();
    } catch (e: any) {
      setMsg({ tone: 'danger', text: e.message });
    } finally {
      setBusy('');
    }
  };
  return (
    <>
      <RecentChangesFeed />
      <EngineView state={state} reload={reload}>
        {(d: any) => <IssueRows issues={d.issues || []} q={q} setQ={setQ} cat={cat} setCat={setCat} busy={busy} msg={msg} onResolve={resolve} />}
      </EngineView>
    </>
  );
};

const catLabel = (c: string) => String(c || 'general').replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (x) => x.toUpperCase());

const IssueRows: React.FC<{ issues: any[]; q: string; setQ: (v: string) => void; cat: string; setCat: (v: string) => void; busy: string;
  msg: { tone: 'success' | 'danger'; text: string } | null; onResolve: (id: string) => void }> = ({ issues, q, setQ, cat, setCat, busy, msg, onResolve }) => {
  const cats = useMemo(() => [...new Set(issues.map((i) => i.category || 'general'))].sort(), [issues]);
  // APP-08: each group shows a page at a time with "Show more"; a new search or category starts at the first page again
  const [upTo, setUpTo] = useState<Record<string, number>>({});
  useEffect(() => setUpTo({}), [q, cat]);
  const needle = q.trim().toLowerCase();
  const visible = issues.filter((i) => (!cat || (i.category || 'general') === cat)
    && (!needle || [i.message, i.student_id, i.student_name, i.coach, i.date, i.category].some((v) => String(v || '').toLowerCase().includes(needle))));
  const groups = [
    { key: 'action', title: 'Action required', icon: <AlertTriangle className="w-4 h-4 text-danger-600" />, list: visible.filter((i) => i.severity === 'action') },
    { key: 'info', title: 'For information', icon: <Info className="w-4 h-4 text-primary-600" />, list: visible.filter((i) => i.severity !== 'action') },
  ];
  return (
    <div className="space-y-3">
      <h4 className="text-sm font-semibold">Issues this month <Badge tone={groups[0].list.length ? 'danger' : 'success'}>{groups[0].list.length} need action</Badge> <Badge>{groups[1].list.length} for information</Badge></h4>
      <div className="flex flex-wrap gap-2">
        <Input aria-label="Search issues" placeholder="Search by student, ID, coach, date or text" className="w-72" value={q} onChange={(e) => setQ(e.target.value)} />
        <Select aria-label="Category" className="w-auto" value={cat} onChange={(e) => setCat(e.target.value)}>
          <option value="">All categories</option>
          {cats.map((c) => <option key={c} value={c}>{catLabel(c)}</option>)}
        </Select>
      </div>
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      {visible.length === 0 ? <EmptyState compact title={issues.length ? 'No issue matches' : 'No issues this month'} message={issues.length ? undefined : 'Rule and data problems the engine finds appear here; they disappear by themselves once fixed.'} /> : groups.map((g) => g.list.length > 0 && (
        <section key={g.key} aria-label={g.title}>
          <h5 className="text-xs font-semibold text-fg-muted mb-1.5 flex items-center gap-1.5">{g.icon} {g.title} ({g.list.length})</h5>
          <ul className="space-y-1.5">
            {firstRows(g.list, upTo[g.key] ?? LIST_PAGE).rows.map((i) => (
              <li key={i.id} className="rounded-md border border-border px-3 py-2 text-sm flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5"><Badge>{catLabel(i.category)}</Badge>{i.date && <span className="text-xs text-fg-muted">{i.date}</span>}{i.coach && <span className="text-xs text-fg-muted">· <CoachName name={i.coach} /></span>}{i.student_name && <span className="text-xs text-fg-muted">· <StudentName code={i.student_id}>{i.student_name}</StudentName> {i.student_id ? `(${i.student_id})` : ''}</span>}</div>
                  <div className="text-fg mt-0.5">{i.message}</div>
                </div>
                <Button size="sm" variant="ghost" loading={busy === i.id} onClick={() => onResolve(i.id)}>Resolve</Button>
              </li>
            ))}
          </ul>
          {firstRows(g.list, upTo[g.key] ?? LIST_PAGE).rest > 0 && (
            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-fg-muted">
              <span>Showing {Math.min(g.list.length, upTo[g.key] ?? LIST_PAGE)} of {g.list.length}.</span>
              <Button size="sm" variant="ghost" onClick={() => setUpTo({ ...upTo, [g.key]: (upTo[g.key] ?? LIST_PAGE) + LIST_PAGE })}>Show more ({firstRows(g.list, upTo[g.key] ?? LIST_PAGE).rest})</Button>
            </div>
          )}
        </section>
      ))}
    </div>
  );
};

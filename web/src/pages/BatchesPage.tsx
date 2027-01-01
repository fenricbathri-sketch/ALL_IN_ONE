/**
 * Batches (M8.15, the batch editor): the master batches the engine joins students to. Create / edit — name (the
 * standard pattern is applied), batch type with its capacity, level, fixed trainer, weekly slots from the academy's start
 * times, and the enrolled students (picked by ID) — with search, filters, status (Empty · Overfilled · Below min · Full ·
 * Optimal), enrol / remove (a student already in another batch is confirmed) and archive (never erased; Restore in the
 * Action Center's Deleted & restored).
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Layers, Pencil, Plus, Trash2 } from 'lucide-react';
import { Alert, Badge, Button, Card, ConfirmDialog, Drawer, EmptyState, Field, FilterBar, Input, PageHeader, Select, Textarea, RefreshButton } from '../components/ui';
import { BarChart, C, ChartCard, Donut, MeterList, slot, StatTile } from '../components/charts';
import { FormConflict } from '../components/FormConflict';
import { PersonPicker } from '../components/people/PersonPicker';
import type { PersonOption } from '../features/people/api';
import { BATCH_BOX, type Batch, type BatchBoxes, batchSeen, batchValues, boxesOf } from '../features/schedule/batchChanges';
import { engine } from '../features/schedule/engineApi';
import { EngineView, useEngine } from '../features/schedule/useEngine';
import { ApiError } from '../lib/api';
import { same } from '../lib/formChanges';
import { useLiveVersion } from '../lib/useLiveVersion';
import { useAcademyConfig } from '../features/academy/api';
import { useBatchTypes } from '../features/academy/batchTypes';
import { batchSizeText, defaultMonthlyQuota } from '../../shared/academyConfig';
import { useCoaches } from '../features/schedule/lookups';
import { useUrlState } from '../lib/navigation';
import { displayCoachName, displayStudentName } from '../../shared/names';
import { CoachName } from '../features/coaches/CoachPanel';
import { WEEKDAYS } from '../../shared/academyConfig';
import { StudentName, StudentNames } from '../features/students/StudentPanel';
import { zoned } from '../../shared/zone';
import { compareLevels, levelLabel, levelNumber, levelSearchTerms, levelsInText, levelText, removedMark } from '../../shared/levels';

const statusOf = (b: Batch, max: number, min: number) => {
  const n = (b.student_ids || []).length;
  if (n === 0) return 'Empty';
  if (n > max) return 'Overfilled';
  if (n >= max) return 'Full';
  if (n < min) return 'Below min';
  return 'Optimal';
};
const TONE: Record<string, 'neutral' | 'danger' | 'warning' | 'success'> = { Empty: 'neutral', Overfilled: 'danger', 'Below min': 'warning', Full: 'success', Optimal: 'success' };
const STATUSES = ['Empty', 'Below min', 'Optimal', 'Full', 'Overfilled'];

export const BatchesPage: React.FC = () => {
  const { config } = useAcademyConfig();
  const { state, reload, refreshing, updatedAt } = useEngine(() => Promise.all([engine.batches(), engine.masterStudents()]), []);
  useLiveVersion(reload, ['schedule', 'config', 'students']);
  const [q, setQ] = useUrlState('q');
  const [type, setType] = useUrlState('type');
  const [level, setLevel] = useUrlState('level');
  const [stat, setStat] = useUrlState('status');
  const [editing, setEditing] = useState<Batch | 'new' | null>(null);
  const [archive, setArchive] = useState<Batch | null>(null);
  const [msg, setMsg] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const types = useBatchTypes();
  const cap = types.find;

  return (
    <>
      <PageHeader title="Batches" icon={<Layers className="w-5 h-5" />} description="The master batches the engine joins students to. Over the maximum is blocked; under the minimum is allowed and flagged." actions={
        <div className="flex flex-wrap items-center gap-2">
          {/* Refresh only reloads the list; a changed batch is used by the next build, on Month plans */}
          <span className="text-xs text-fg-muted" aria-live="polite">
            {refreshing ? 'Updating…' : updatedAt ? `Updated ${zoned(updatedAt, { hour: 'numeric', minute: '2-digit' })}` : ''}
          </span>
          <RefreshButton size="md" title="Load the batches and students again" />
          <Link className="text-xs text-primary-700 hover:underline" to="/schedule/months">Month plans</Link>
          {/* The form needs the students and coaches the engine sends: until they are here the button says why it waits (F04, 2026-12-31) */}
          <Button variant="primary" icon={<Plus className="w-4 h-4" />} disabled={state.status !== 'ready'} onClick={() => setEditing('new')}
            title={state.status === 'ready' ? undefined : 'The batches are not loaded yet'} aria-describedby={state.status === 'ready' ? undefined : 'new-batch-waits'}>New batch</Button>
          {state.status !== 'ready' && (
            <span id="new-batch-waits" className="text-xs text-fg-muted">
              {state.status === 'waking' ? 'New batch opens as soon as the scheduler is awake.' : state.status === 'loading' ? 'New batch opens when the batches are loaded.' : 'New batch needs the list of batches, which could not be loaded.'}
            </span>
          )}
        </div>} />
      {msg && <Alert tone={msg.tone} className="mb-3">{msg.text}</Alert>}
      <EngineView state={state} reload={reload}>
        {([braw, sraw]: [any, any]) => {
          const batches: Batch[] = braw?.batches || [];
          const students: any[] = Array.isArray(sraw) ? sraw : sraw?.students || sraw?.data || [];
          const nameOf = new Map(students.map((s) => [s.student_id, s.student_name]));
          const needle = q.trim().toLowerCase();
          const rows = batches.filter((b) => {
            const c = cap(b.batch_type);
            if (type && b.batch_type !== type) return false;
            if (level && b.level !== level) return false;
            if (stat && statusOf(b, b.capacity_max ?? c?.max_size ?? types.main.max_size, b.capacity_min ?? c?.min_size ?? 1) !== stat) return false;
            // CUST-06: what the page shows is searchable (custom level name / short code, the type's name, the trainer's shown name);
            // the filters keep the stable keys ("Level 3", the type code)
            const hay = [b.batch_name, levelsInText(b.batch_name), b.batch_id, b.fixed_trainer || '', b.fixed_trainer ? displayCoachName(b.fixed_trainer) : '',
              levelSearchTerms(b.level), levelText(b.level), b.batch_type, c?.name || ''].join(' ').toLowerCase();
            return !needle || hay.includes(needle);
          });
          const seats = batches.reduce((n, b) => n + (b.student_ids || []).length, 0);
          // charts: status, type and seats per level, from the same batches the cards show
          const maxOf = (b: Batch) => b.capacity_max ?? cap(b.batch_type)?.max_size ?? types.main.max_size;
          const statusCount: Record<string, number> = {};
          batches.forEach((b) => {
            const k = statusOf(b, maxOf(b), b.capacity_min ?? cap(b.batch_type)?.min_size ?? 1);
            statusCount[k] = (statusCount[k] || 0) + 1;
          });
          const capTotal = batches.reduce((n, b) => n + maxOf(b), 0);
          const typeCodes = [...new Set(batches.map((b) => b.batch_type))];
          const typeParts = typeCodes.map((code, i) => ({ key: code, label: cap(code)?.name || code, value: batches.filter((b) => b.batch_type === code).length, color: slot(i) }));
          // in the Settings order (a text the engine wrote without a number goes last)
          const levels = [...new Set(batches.map((b) => b.level))].sort((a, b) =>
            compareLevels(levelNumber(a) ?? 999, levelNumber(b) ?? 999) || a.localeCompare(b, undefined, { numeric: true }));
          const levelRows = levels.map((l) => {
            const bs = batches.filter((b) => b.level === l);
            const used = bs.reduce((n, b) => n + (b.student_ids || []).length, 0);
            const max = bs.reduce((n, b) => n + maxOf(b), 0);
            return { key: l, label: `${levelText(l)}${removedOf(l)}`, value: used, max, tone: used > max ? 'critical' as const : 'accent' as const, figure: <span className="tabular-nums">{used}<span className="text-fg-muted"> / {max}</span></span>, onClick: () => setLevel(level === l ? '' : l) };
          });
          return (
            <>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-3">
                <StatTile label="Batches" value={batches.length} />
                <StatTile label="Students enrolled" value={seats} />
                <StatTile label="Seats free" value={Math.max(0, capTotal - seats)} hint={`of ${capTotal} seats`} />
                <StatTile label="Overfilled" value={statusCount.Overfilled || 0} tone={statusCount.Overfilled ? 'critical' : 'neutral'} />
              </div>
              {batches.length > 0 && (
                <div className="grid lg:grid-cols-3 gap-4 mb-3">
                  <ChartCard title="Batches by status" subtitle="Click a bar to filter the cards" live={['schedule']}
                    table={{ columns: ['Status', 'Batches'], rows: STATUSES.map((x) => [x, statusCount[x] || 0]) }}>
                    <BarChart height={170} ariaLabel="Batches by status" data={STATUSES.map((x) => ({ label: x, values: [statusCount[x] || 0] }))}
                      series={[{ key: 'n', label: 'Batches', color: C.accent }]} highlight={stat ? STATUSES.indexOf(stat) : undefined}
                      onSelect={(i) => setStat(stat === STATUSES[i] ? '' : STATUSES[i])} />
                  </ChartCard>
                  <ChartCard title="By batch type" subtitle="Click a part to filter" live={['schedule']}
                    table={{ columns: ['Type', 'Batches'], rows: typeParts.map((p) => [p.label, p.value]) }}>
                    <Donut size={140} ariaLabel="Batches by type" parts={typeParts} center={{ value: batches.length, label: 'batches' }}
                      onSelect={(k) => setType(type === k ? '' : k)} />
                  </ChartCard>
                  <ChartCard title="Seats used per level" subtitle="Enrolled vs the batches' maximum" live={['schedule']}
                    table={{ columns: ['Level', 'Enrolled', 'Seats'], rows: levelRows.map((r) => [r.label, r.value, r.max]) }}>
                    <MeterList rows={levelRows} />
                  </ChartCard>
                </div>
              )}
              <FilterBar>
                <Input aria-label="Search" placeholder="Search batch, trainer, level…" className="w-64" value={q} onChange={(e) => setQ(e.target.value)} />
                <Select aria-label="Batch type" className="w-auto" value={type} onChange={(e) => setType(e.target.value)}><option value="">All types</option>{types.all.filter((b) => b.active !== false || typeCodes.includes(b.engine_code)).map((b) => <option key={b.code} value={b.engine_code}>{b.name}</option>)}</Select>
                <Select aria-label="Level" className="w-auto" value={level} onChange={(e) => setLevel(e.target.value)}><option value="">All levels</option>{(config?.levels || []).filter((l) => l.active || levels.includes(`Level ${l.number}`)).map((l) => <option key={l.number} value={`Level ${l.number}`}>{levelLabel(l.number, l.name)}{removedMark(l.number)}</option>)}</Select>
                <Select aria-label="Status" className="w-auto" value={stat} onChange={(e) => setStat(e.target.value)}><option value="">Any status</option>{Object.keys(TONE).map((s) => <option key={s}>{s}</option>)}</Select>
              </FilterBar>
              {rows.length === 0 ? (
                <Card><EmptyState title={batches.length ? 'No batches match' : 'No batches yet'} message="Batches are optional: the engine also joins students to classes it creates itself." action={<Button variant="primary" onClick={() => setEditing('new')}>New batch</Button>} /></Card>
              ) : (
                <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-3">
                  {rows.map((b) => {
                    const c = cap(b.batch_type);
                    const max = b.capacity_max ?? c?.max_size ?? types.main.max_size;
                    const st = statusOf(b, max, b.capacity_min ?? c?.min_size ?? 1);
                    return (
                      <Card key={b.batch_id} className="space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <div><div className="font-semibold">{b.batch_name}</div><div className="text-xs text-fg-muted font-mono">{b.batch_id}</div></div>
                          <Badge tone={TONE[st]}>{st}</Badge>
                        </div>
                        <div className="text-xs text-fg-muted">{levelText(b.level)}{removedOf(b.level)} · {c?.name || b.batch_type} · {(b.student_ids || []).length} / {max}{config && c && ` · ${defaultMonthlyQuota(config, c.code).count} classes a month`} · trainer {b.fixed_trainer && b.fixed_trainer !== 'Unassigned' ? <CoachName name={b.fixed_trainer} /> : 'not fixed'}</div>
                        <div className="text-xs"><StudentNames people={((b.student_ids || []) as string[]).slice(0, 8).map((id) => ({ code: id, label: displayStudentName(String(nameOf.get(id) || id)) }))} />{(b.student_ids || []).length > 8 ? ' …' : ''}</div>
                        <div className="flex gap-1 pt-1">
                          <Button size="sm" icon={<Pencil className="w-3.5 h-3.5" />} onClick={() => setEditing(b)}>Edit</Button>
                          <Button size="sm" variant="ghost" className="text-danger-700" icon={<Trash2 className="w-3.5 h-3.5" />} onClick={() => setArchive(b)}>Archive</Button>
                        </div>
                      </Card>
                    );
                  })}
                </div>
              )}
              {editing && <BatchForm batch={editing === 'new' ? null : editing} names={nameOf} onClose={() => setEditing(null)} onSaved={(t) => (setEditing(null), setMsg({ tone: 'success', text: t }), reload())} />}
              <ConfirmDialog open={Boolean(archive)} title="Archive this batch?" message={`${archive?.batch_name} is removed from the active schedule. It is kept (Deleted & restored) and can be restored; past classes are preserved.`} confirmLabel="Archive"
                onClose={() => setArchive(null)}
                onConfirm={async () => { try { await engine.deleteBatch(archive!.batch_id, 'archive'); setMsg({ tone: 'success', text: 'Batch archived.' }); reload(); } catch (e: any) { setMsg({ tone: 'danger', text: e.message }); } setArchive(null); }} />
            </>
          );
        }}
      </EngineView>
    </>
  );
};

const LABELS = { batch_name: 'Name', batch_type: 'Batch type', level: 'Level', capacity_min: 'Minimum', capacity_max: 'Maximum', fixed_trainer: 'Fixed trainer',
  weekly_slots: 'Weekly slots', student_ids: 'Students', notes: 'Notes' };

/** CUST-06: " (removed)" for a level removed in Settings; only for the exact form "Level N" (a name is never read as a number). */
const removedOf = (t: string | null | undefined) => (/^Level \d{1,2}$/.test(String(t ?? '')) ? removedMark(levelNumber(t)) : '');

const BatchForm: React.FC<{ batch: Batch | null; names: Map<string, string>; onClose: () => void; onSaved: (msg: string) => void }> = ({ batch, names, onClose, onSaved }) => {
  const { config } = useAcademyConfig();
  const types = useBatchTypes();
  const coaches = useCoaches();
  // Two people, one batch (2027-01-02): only what was changed since `base` is saved; the engine asks when somebody else changed the same
  const [base, setBase] = useState(batch);
  const [conflict, setConflict] = useState<Partial<Batch> | null>(null);
  const conflictRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (conflict) conflictRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [conflict]);
  const [id, setId] = useState(batch?.batch_id || '');
  // Chosen once: Save pressed again after a lost answer is the same new batch, never a second one
  const [newId] = useState(() => `B-${Date.now().toString(36).toUpperCase()}`);
  const [f, setF] = useState<BatchBoxes>(() => boxesOf(batch));
  const people = (ids: string[]) => ids.map((x) => ({ id: x, name: String(names.get(x) || x) }));
  const [roster, setRoster] = useState<{ id: string; name: string }[]>(() => people(batch?.student_ids || []));
  const [picker, setPicker] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const type = types.find(f.type) ?? types.main;
  // CUST-04: an empty box = the batch type's own size; a typed number is checked as typed (0 is not "empty")
  const max = f.max === '' ? type.max_size : Number(f.max);
  const min = f.min === '' ? Math.min(type.min_size, type.max_size) : Number(f.min);
  const sizeError = min < 1 ? 'Minimum must be at least 1 student.'
    : max < 1 ? 'Maximum must be at least 1 student.'
    : max > type.max_size ? `A ${type.name} holds at most ${type.max_size} students.`
    : min > max ? `Minimum ${min} is more than the maximum ${max}.` : '';
  const levelNum = Number(/\d+/.exec(f.level)?.[0]) || null;
  const eligible = coaches.filter((c) => c.active && (!levelNum || c.levels.some((l) => l.level === levelNum)));
  // CUST-05: a trainer kept from before (another level, or made inactive) stays visible and must be resolved, unless this edit
  // keeps both the level and the trainer as saved (an unrelated edit keeps the history)
  const trainerOk = f.trainer === 'Unassigned' || eligible.some((c) => c.engine_key === f.trainer);
  const trainerKept = Boolean(base) && f.trainer === (base?.fixed_trainer || 'Unassigned') && f.level === (base?.level || '');
  const trainerName = coaches.find((c) => c.engine_key === f.trainer);
  const trainerError = trainerOk || trainerKept ? '' : `${trainerName ? displayCoachName(trainerName.full_name, trainerName.name_keep_exact) : f.trainer} ${trainerName && !trainerName.active ? 'is not an active coach' : `does not teach ${levelNum ? levelLabel(levelNum) : 'this level'}`}. Choose a fixed trainer for this level, or Not fixed.`;
  const set = (k: keyof typeof f, v: string) => setF((x) => ({ ...x, [k]: v }));
  /** CUST-04: a new type refreshes the sizes that were the old type's own (typed ones stay and are checked). */
  const setType = (code: string) => setF((x) => ({
    ...x, type: code,
    min: x.min === '' || Number(x.min) === type.min_size ? '' : x.min,
    max: x.max === '' || Number(x.max) === type.max_size ? '' : x.max,
  }));

  /** The other person's values are known now: put into the form, or left alone. Either way the next Save is checked against them. */
  const settle = (theirs: Partial<Batch>, take: boolean) => {
    const next = { ...base!, ...theirs };
    if (take) {
      const boxes = boxesOf(next);
      setF((x) => ({ ...x, ...Object.fromEntries(Object.keys(theirs).filter((k) => BATCH_BOX[k]).map((k) => [BATCH_BOX[k], boxes[BATCH_BOX[k]]])) }));
      if (theirs.student_ids) setRoster(people(theirs.student_ids));
    }
    setBase(next);
    setConflict(null);
    setError('');
  };
  const coachText = (key: unknown) => {
    const c = coaches.find((x) => x.engine_key === key);
    return !key || key === 'Unassigned' ? 'not fixed' : c ? displayCoachName(c.full_name, c.name_keep_exact) : String(key);
  };
  const shown = (key: string, v: unknown): string | undefined => {
    if (key === 'student_ids') return ((v as string[]) || []).map((x) => displayStudentName(roster.find((r) => r.id === x)?.name || String(names.get(x) || x))).sort().join(', ') || 'no students';
    if (key === 'weekly_slots') return ((v as string[]) || []).join(', ') || undefined;
    if (key === 'batch_type') return types.name(String(v ?? ''));
    if (key === 'level') return v ? `${levelText(String(v))}${removedOf(String(v))}` : undefined;
    if (key === 'fixed_trainer') return coachText(v);
    if (key === 'capacity_min' || key === 'capacity_max') return v == null ? "the batch type's own size" : String(v);
    return undefined;
  };
  const mine = () => batchValues({ ...f, type: f.type || type.engine_code }, roster.map((r) => r.id));
  const conflictBox = () => {
    if (!conflict) return null;
    const now = mine() as Record<string, unknown>;
    // Two that belong together are answered together; the half that is the same needs no line
    const theirs = Object.fromEntries(Object.entries(conflict).filter(([k, v]) => !same(v, now[k]) && (shown(k, v) === undefined || shown(k, v) !== shown(k, now[k]))));
    return (
      <div ref={conflictRef}>
        <FormConflict theirs={theirs} mine={now} labels={LABELS} show={shown} onTake={() => settle(conflict, true)} onKeep={() => settle(conflict, false)} />
      </div>
    );
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (conflict) return;
    if (!f.name.trim() || !f.level) return setError('Give the batch a name and a level.');
    if (sizeError) return setError(sizeError);
    if (trainerError) return setError(trainerError);
    if (roster.length > max) return setError(`This batch holds at most ${max} students.`);
    const seen = base && batchSeen(base, mine());
    if (seen && !Object.keys(seen).length) return onSaved('Nothing was changed.');
    setBusy(true);
    try {
      // `seen` names the changed fields; the engine keeps every other field as it is stored now. An ID typed for a new batch must be free
      await engine.saveBatch({
        batch_id: id.trim() || newId, ...mine(), remove_from_other_batches: true, ...(seen ? { seen } : id.trim() ? { is_new: true } : {}),
      });
      onSaved(batch ? 'Batch saved.' : 'Batch created.');
    } catch (err: any) {
      if (err instanceof ApiError && err.code === 'stale' && err.details?.current) setConflict(err.details.current);
      else setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Drawer open onClose={onClose} size="lg" title={batch ? `Edit batch · ${batch.batch_name}` : 'New batch'}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button variant="primary" type="submit" form="batch-form" loading={busy} disabled={Boolean(conflict)}>Save</Button></>}>
      <form id="batch-form" onSubmit={save} className="space-y-3" noValidate>
        <div className="grid sm:grid-cols-2 gap-3">
          <Field label="Name" htmlFor="bf-name" required hint={`The standard pattern, e.g. “${types.main.engine_code} Level 3 Batch 1”`}><Input id="bf-name" value={f.name} onChange={(e) => set('name', e.target.value)} /></Field>
          <Field label="Batch ID" htmlFor="bf-id" hint="Leave empty to generate"><Input id="bf-id" value={id} disabled={Boolean(batch)} onChange={(e) => setId(e.target.value)} /></Field>
          <Field label="Batch type" htmlFor="bf-type"><Select id="bf-type" value={type.engine_code} onChange={(e) => setType(e.target.value)}>{types.all.filter((b) => b.active !== false || b.code === type.code).map((b) => <option key={b.code} value={b.engine_code}>{b.name} ({batchSizeText(b)}{config ? ` · ${defaultMonthlyQuota(config, b.code).count} a month` : ''})</option>)}</Select></Field>
          <Field label="Level" htmlFor="bf-level" required><Select id="bf-level" value={f.level} onChange={(e) => set('level', e.target.value)}><option value="">Choose a level</option>{(config?.levels || []).filter((l) => l.active || l.number === levelNum).map((l) => <option key={l.number} value={`Level ${l.number}`}>{levelLabel(l.number, l.name)}</option>)}</Select></Field>
          <Field label="Fixed trainer" htmlFor="bf-tr" hint={levelNum ? `Coaches who teach ${levelLabel(levelNum)}` : undefined}><Select id="bf-tr" value={f.trainer} onChange={(e) => set('trainer', e.target.value)}><option value="Unassigned">Not fixed</option>{!trainerOk && <option value={f.trainer}>{trainerName ? displayCoachName(trainerName.full_name, trainerName.name_keep_exact) : f.trainer} (not for this level now)</option>}{eligible.map((c) => <option key={c.profile_id} value={c.engine_key}>{displayCoachName(c.full_name, c.name_keep_exact)}</option>)}</Select></Field>
          <div className="grid grid-cols-2 gap-2"><Field label="Minimum" htmlFor="bf-min"><Input id="bf-min" inputMode="numeric" value={f.min} placeholder={String(type.min_size)} onChange={(e) => set('min', e.target.value.replace(/\D/g, ''))} /></Field><Field label="Maximum" htmlFor="bf-max"><Input id="bf-max" inputMode="numeric" value={f.max} placeholder={String(type.max_size)} onChange={(e) => set('max', e.target.value.replace(/\D/g, ''))} /></Field></div>
        </div>
        <Field label="Weekly slots" htmlFor="bf-slots" hint={`One per line, e.g. “${WEEKDAYS[1]} 06:00 PM”`}><Textarea id="bf-slots" rows={2} value={f.slots} onChange={(e) => set('slots', e.target.value)} /></Field>
        {(sizeError || trainerError) && <Alert tone="warning">{sizeError || trainerError}</Alert>}
        <Field label="Students" hint={`${roster.length} of ${max}${roster.length > 0 && roster.length < min ? ` · below the minimum of ${min} (allowed)` : ''}`}>
          <div className="space-y-2">
            <ul className="flex flex-wrap gap-1">{roster.map((r) => <li key={r.id} className="inline-flex items-center gap-1 text-xs bg-surface-muted rounded-full pl-2 pr-1 py-0.5">{displayStudentName(r.name)}<button type="button" aria-label={`Remove ${r.name}`} className="px-1 text-fg-muted hover:text-danger-700 cursor-pointer" onClick={() => setRoster((x) => x.filter((y) => y.id !== r.id))}>×</button></li>)}{roster.length === 0 && <li className="text-xs text-fg-muted">No students yet</li>}</ul>
            <PersonPicker kind="student" multiple level={levelNum} value={picker} placeholder="Enrol a student by name or Student ID"
              onChange={(_ids, people: PersonOption[]) => { const have = new Set(roster.map((r) => r.id)); const fresh = people.filter((p) => p.code && !have.has(p.code)).map((p) => ({ id: p.code as string, name: p.full_name })); if (fresh.length) setRoster((x) => [...x, ...fresh]); setPicker([]); }} />
            <p className="text-xs text-fg-muted">One student, one batch: a student who is in another batch leaves it when you save.</p>
          </div>
        </Field>
        <Field label="Notes" htmlFor="bf-notes"><Textarea id="bf-notes" rows={2} value={f.notes} onChange={(e) => set('notes', e.target.value)} /></Field>
        {conflictBox()}
        {error && <Alert tone="danger">{error}</Alert>}
      </form>
    </Drawer>
  );
};

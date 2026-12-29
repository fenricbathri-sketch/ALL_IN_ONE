/** The academy's batch types: add, rename, sizes, remove, delete, and the rules of each type. */
import React, { useState } from 'react';
import { EyeOff, Plus, RotateCcw, Trash2, Undo2, X } from 'lucide-react';
import { Alert, Badge, Button, Card, CardHeader, Field, Input, Select, StrictConfirm, Toggle } from '../../../components/ui';
import { AcademyConfig, BatchTypeConfig, batchSizeText, defaultMonthlyQuota } from '../../../../shared/academyConfig';
import { deleteBatchType } from '../../academy/api';
import { ErrorLine, num, numOrEmpty, SetupCard, Unused } from './parts';

/** The settings whose message has no field of its own. */
const ERRORS = ['code', 'engine_code', 'one_on_one', 'size', 'aliases', 'sort_order', 'class_minutes', 'can_run_parallel', 'active'];

interface Props extends SetupCard {
  saved: string[];
  /** Where new student IDs start (Settings → Student IDs; CM for Clevermate). */
  idStart?: string;
  /** Settings only (not the wizard): the codes in use as saved. Rows get Remove / Delete / Undo / Bring back instead of the switch. */
  savedActive?: string[];
  /** Settings only: the saved version, whether the draft has unsaved changes, and what to do after a Delete. */
  version?: number;
  dirty?: boolean;
  onDeleted?: (config: AcademyConfig, code: string) => void;
  /** Types to erase right after the next Save (Delete on a type in use: Save hides it, then it is deleted if nothing used it). */
  toDelete?: string[];
  onToDelete?: (codes: string[]) => void;
}

export const BatchTypesCard: React.FC<Props> = ({ draft, up, err, wizard, saved, idStart = 'CM', savedActive, version, dirty, onDeleted, toDelete = [], onToDelete }) => {
  const [code, setCode] = useState('');
  const [deleting, setDeleting] = useState<BatchTypeConfig | null>(null);
  const [busy, setBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  /** Settings: Remove = hidden when saved (old records keep it); Delete = hidden by Save, then erased if nothing ever used it. */
  const setUse = (c: string, on: boolean, erase = false) => {
    edit(c, (x) => { x.active = on; if (on && perType) x.monthly_quota ??= draft.scheduling.monthly_quota; });
    onToDelete?.(erase ? [...toDelete.filter((x) => x !== c), c] : toDelete.filter((x) => x !== c));
  };
  const remove = async () => {
    if (!deleting || version === undefined) return;
    setBusy(true);
    setDeleteError(null);
    try {
      const c = await deleteBatchType(deleting.code, version);
      onDeleted?.(c, deleting.code);
      setDeleting(null);
    } catch (e) {
      setDeleteError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const taken = draft.batch_types.some((b) => b.code === code || b.engine_code === code || b.aliases.includes(code));
  const perType = draft.scheduling.quota_scope === 'batch_type';
  const plays = (c: string) => draft.tournaments.batch_types.includes(c);
  const setPlays = (d: AcademyConfig, c: string, on: boolean) => void (d.tournaments.batch_types = [...d.tournaments.batch_types.filter((x) => x !== c), ...(on ? [c] : [])]);
  const edit = (c: string, change: (b: BatchTypeConfig) => void) => up((d) => change(d.batch_types.find((b) => b.code === c)!));
  const add = () => {
    up((d) => void d.batch_types.push({
      code, engine_code: code, name: '', min_size: 2, max_size: 6, one_on_one: false, under_size_policy: 'flag', aliases: [],
      sort_order: Math.max(0, ...d.batch_types.map((b) => b.sort_order)) + 1, monthly_quota: d.scheduling.quota_scope === 'batch_type' ? d.scheduling.monthly_quota : null, class_minutes: null, level_mixing: null,
      can_run_parallel: false, distribution_weight: 1, fill_order: 'fill_existing_first', cover_max_classes: null, student_id_prefix: null, active: true,
    }));
    setCode('');
  };
  const types = [...draft.batch_types].sort((a, b) => a.sort_order - b.sort_order);
  const oneAtATime = draft.coach_rules?.one_class_at_a_time !== false;
  return (
    <Card>
      <CardHeader title="Batch types" subtitle={wizard ? 'Students of different types never share a class, and a class never goes over the biggest size.' : 'Students of different types never share a class, and a class never goes over the biggest size. Remove hides a type on every screen when you save (old students and classes keep its name); it is refused while current students have it. Delete also erases it when nothing ever used it.'} />
      {err('batch_types') && <Alert tone="danger">{err('batch_types')}</Alert>}
      <div className="space-y-3">
        {types.filter((b) => !wizard || b.active !== false).map((b) => {
          const at = `batch_types.${b.code}`;
          const isNew = !saved.includes(b.code);
          const name = b.name || b.code;
          return (
            <fieldset key={b.code} className="rounded-md border border-border p-3">
              <legend className="px-1 text-xs font-medium">
                <span className="font-mono">{b.code}</span> {isNew && <Badge tone="primary">New</Badge>} {b.active === false && <Badge title="Not offered for new students, batches or classes. Old records keep it.">Hidden</Badge>}
                <span className="ml-1 font-normal text-fg-muted">{batchSizeText(b)} {b.max_size === 1 ? 'student' : 'students'} · {defaultMonthlyQuota(draft, b.code).count} classes a month{draft.tournaments.enabled !== false && ` · tournaments ${plays(b.code) ? 'on' : 'off'}`}</span>
              </legend>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <Field label="Name" error={err(`${at}.name`)}>
                  <Input value={b.name} maxLength={40} placeholder="Enter a name" onChange={(e) => edit(b.code, (x) => void (x.name = e.target.value))} />
                </Field>
                <div className="space-y-1">
                  <span className="block text-xs font-medium">Students in a class</span>
                  <div className="flex items-center gap-2">
                    <Input aria-label={`${name}: fewest students`} type="number" min={1} max={50} className="w-20" value={b.min_size} disabled={b.one_on_one} onChange={(e) => edit(b.code, (x) => void (x.min_size = num(e.target.value)))} />
                    <span className="text-sm text-fg-muted">to</span>
                    <Input aria-label={`${name}: most students`} type="number" min={1} max={50} className="w-20" value={b.max_size} disabled={b.one_on_one} onChange={(e) => edit(b.code, (x) => void (x.max_size = num(e.target.value)))} />
                  </div>
                </div>
                <Field label="Fewer than the smallest size" error={err(`${at}.under_size_policy`)}>
                  <Select value={b.under_size_policy} disabled={b.one_on_one} onChange={(e) => edit(b.code, (x) => void (x.under_size_policy = e.target.value as BatchTypeConfig['under_size_policy']))}>
                    <option value="flag">Fine, shown in the Action Center</option>
                    <option value="allow">Fine, not shown</option>
                    <option value="block">The engine starts none that small</option>
                  </Select>
                </Field>
                <Field label="Monthly quota" error={err(`${at}.monthly_quota`)}
                  hint={perType ? 'Classes a month for students of this type (1–31)' : 'Every type follows the academy’s number. Change it, or give each type its own, in Monthly classes.'}>
                  <Input aria-label={`${name}: monthly quota`} type="number" min={1} max={31} disabled={!perType} value={(perType ? b.monthly_quota : draft.scheduling.monthly_quota) ?? ''} onChange={(e) => edit(b.code, (x) => void (x.monthly_quota = numOrEmpty(e.target.value)))} />
                </Field>
                <Field label="Levels in one class" error={err(`${at}.level_mixing`)}>
                  <Select value={b.level_mixing ?? ''} disabled={b.one_on_one} onChange={(e) => edit(b.code, (x) => void (x.level_mixing = (e.target.value || null) as BatchTypeConfig['level_mixing']))}>
                    <option value="">As the academy</option>
                    <option value="same_level">One level only</option>
                    <option value="neighbour_levels">Also one level apart</option>
                    <option value="any">Any level</option>
                  </Select>
                </Field>
                <Field label="New students join" error={err(`${at}.fill_order`)}>
                  <Select value={b.fill_order ?? 'fill_existing_first'} disabled={b.one_on_one} onChange={(e) => edit(b.code, (x) => void (x.fill_order = e.target.value as BatchTypeConfig['fill_order']))}>
                    <option value="fill_existing_first">The class that fits best</option>
                    <option value="balance_sizes">The emptiest class first</option>
                  </Select>
                </Field>
                <Field label="Placed earlier (weight)" hint="1 = as the others; above 1 = before them" error={err(`${at}.distribution_weight`)}>
                  <Input type="number" min={0.1} max={10} step={0.1} value={b.distribution_weight ?? 1} onChange={(e) => edit(b.code, (x) => void (x.distribution_weight = num(e.target.value)))} />
                </Field>
                <Field label="Most classes from a second coach" hint="When the main coach can't give them all: one other coach, never a third. Empty = no limit." error={err(`${at}.cover_max_classes`)}>
                  <Input aria-label={`${name}: most classes from a second coach a month`} type="number" min={0} max={31} step={1} placeholder="No limit" value={b.cover_max_classes ?? ''}
                    onChange={(e) => edit(b.code, (x) => void (x.cover_max_classes = numOrEmpty(e.target.value)))} />
                </Field>
                <Field label="New student IDs start with" hint={`Empty = ${idStart}${b.code}. IDs given before stay.`} error={err(`${at}.student_id_prefix`)}>
                  <Input value={b.student_id_prefix ?? ''} maxLength={8} onChange={(e) => edit(b.code, (x) => void (x.student_id_prefix = e.target.value.toUpperCase() || null))} />
                </Field>
              </div>
              <div className="mt-3 flex flex-wrap gap-x-6 gap-y-2">
                <Toggle checked={plays(b.code)} onChange={(v) => up((d) => setPlays(d, b.code, v))} label={<span className="text-xs font-normal">Tournament eligible</span>}
                  description={draft.tournaments.enabled === false ? 'Counts only when the academy has tournaments (Tournaments).' : undefined} />
                {isNew ? (
                  <Toggle checked={b.one_on_one} label={<span className="text-xs font-normal">One-on-one: the coach has only this student (can't change later)</span>}
                    onChange={(v) => edit(b.code, (x) => void Object.assign(x, v ? { one_on_one: true, min_size: 1, max_size: 1, can_run_parallel: false } : { one_on_one: false, min_size: 2, max_size: 6 }))} />
                ) : b.one_on_one && <span className="text-xs text-fg-muted">One-on-one: the coach has only this student.</span>}
                {!b.one_on_one && (
                  <Toggle checked={!!b.can_run_parallel} onChange={(v) => edit(b.code, (x) => void (x.can_run_parallel = v))}
                    label={<span className="text-xs font-normal">May run beside another class of the same coach</span>}
                    description={oneAtATime ? 'Counts only when "A coach teaches one class at a time" is off (Coach rules).' : undefined} />
                )}
                {wizard && <Toggle checked={b.active !== false} onChange={(v) => setUse(b.code, v)} label={<span className="text-xs font-normal">{b.active !== false ? 'In use' : 'Hidden'}</span>} />}
                {isNew ? (
                  <Button size="sm" variant="ghost" icon={<X className="w-4 h-4" />} onClick={() => up((d) => { d.batch_types = d.batch_types.filter((x) => x.code !== b.code); setPlays(d, b.code, false); })}>Cancel</Button>
                ) : !wizard && (
                  savedActive?.includes(b.code) ? (
                    b.active !== false ? (
                      <span className="flex gap-1">
                        <Button size="sm" variant="secondary" icon={<EyeOff className="w-4 h-4" />} title="Hidden on every screen when you save; old records keep it" onClick={() => setUse(b.code, false)}>Remove</Button>
                        <Button size="sm" variant="ghost" className="text-danger-700" icon={<Trash2 className="w-4 h-4" />} title="Save hides it, then it is erased if nothing ever used it" onClick={() => setUse(b.code, false, true)}>Delete</Button>
                      </span>
                    ) : (
                      <span className="flex items-center gap-2 text-xs text-warning-800">{toDelete.includes(b.code) ? 'Deleted' : 'Removed'} when you save
                        <Button size="sm" variant="ghost" icon={<Undo2 className="w-4 h-4" />} onClick={() => setUse(b.code, true)}>Undo</Button></span>
                    )
                  ) : b.active !== false ? (
                    // brought back, not saved yet: only Undo (a Delete here would leave a pending erase for a later, unrelated Save)
                    <span className="flex items-center gap-2 text-xs text-fg-muted">Brought back when you save
                      <Button size="sm" variant="ghost" icon={<Undo2 className="w-4 h-4" />} onClick={() => setUse(b.code, false)}>Undo</Button></span>
                  ) : (
                    <span className="flex gap-1">
                      <Button size="sm" variant="secondary" icon={<RotateCcw className="w-4 h-4" />} onClick={() => setUse(b.code, true)}>Bring back</Button>
                      {version !== undefined && (
                        <Button size="sm" variant="ghost" icon={<Trash2 className="w-4 h-4" />} disabled={dirty || busy}
                          title={dirty ? 'Save or undo your changes first' : 'Erased only if nothing ever used it'} onClick={() => { setDeleteError(null); setDeleting(b); }}>Delete</Button>
                      )}
                    </span>
                  )
                )}
              </div>
              {ERRORS.map((k) => <ErrorLine key={k}>{err(`${at}.${k}`)}</ErrorLine>)}
            </fieldset>
          );
        })}
      </div>
      {wizard && (
        <Unused count={types.filter((b) => b.active === false).length} what="batch types">
          {types.filter((b) => b.active === false).map((b) => (
            <Toggle key={b.code} checked={false} onChange={() => setUse(b.code, true)} label={<span className="text-xs font-normal">Use {b.name} ({b.code})</span>} />
          ))}
        </Unused>
      )}
      <div className="mt-3 flex flex-wrap items-end gap-2">
        <Field label="Code of a new type" htmlFor="ac-new-type" hint="1–4 letters; it never changes" error={code && taken ? 'This code is already used.' : null}>
          <Input id="ac-new-type" className="w-40" maxLength={4} value={code} placeholder="Enter a code" onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, ''))} />
        </Field>
        <Button variant="secondary" icon={<Plus className="w-4 h-4" />} disabled={!code || taken} onClick={add}>Add batch type</Button>
      </div>
      <StrictConfirm open={!!deleting} danger busy={busy} title={deleting ? `Delete batch type ${deleting.code}?` : 'Delete the batch type?'} confirmLabel="Delete the batch type"
        message={<>{deleting?.code} · {deleting?.name} and its rules are erased. This works only when no student, class, ID, report or tournament ever had it; otherwise it stays hidden.</>}
        onConfirm={remove} onClose={() => !busy && setDeleting(null)}>
        {deleteError && <Alert tone="danger">{deleteError}</Alert>}
      </StrictConfirm>
    </Card>
  );
};

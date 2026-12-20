/** The academy's batch types: add, rename, sizes, hide, and the rules of each type. */
import React, { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { Alert, Badge, Button, Card, CardHeader, Field, Input, Select, Toggle } from '../../../components/ui';
import type { BatchTypeConfig } from '../../../../shared/academyConfig';
import { ErrorLine, num, numOrEmpty, SetupCard, Unused } from './parts';

/** The settings whose message has no field of its own. */
const ERRORS = ['code', 'engine_code', 'one_on_one', 'size', 'aliases', 'sort_order', 'class_minutes', 'can_run_parallel', 'active'];

export const BatchTypesCard: React.FC<SetupCard & { saved: string[] }> = ({ draft, up, err, wizard, saved }) => {
  const [code, setCode] = useState('');
  const taken = draft.batch_types.some((b) => b.code === code || b.engine_code === code || b.aliases.includes(code));
  const edit = (c: string, change: (b: BatchTypeConfig) => void) => up((d) => change(d.batch_types.find((b) => b.code === c)!));
  const add = () => {
    up((d) => void d.batch_types.push({
      code, engine_code: code, name: '', min_size: 2, max_size: 6, one_on_one: false, under_size_policy: 'flag', aliases: [],
      sort_order: Math.max(0, ...d.batch_types.map((b) => b.sort_order)) + 1, monthly_quota: null, class_minutes: null, level_mixing: null,
      can_run_parallel: false, distribution_weight: 1, fill_order: 'fill_existing_first', cover_max_classes: null, student_id_prefix: null, active: true,
    }));
    setCode('');
  };
  const types = [...draft.batch_types].sort((a, b) => a.sort_order - b.sort_order);
  const oneAtATime = draft.coach_rules?.one_class_at_a_time !== false;
  return (
    <Card>
      <CardHeader title="Batch types" subtitle="Students of different types never share a class, and a class never goes over the biggest size. A type that is no longer used is hidden, never deleted." />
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
                <Field label="Classes a month" hint={`Empty = the academy's (${draft.scheduling.monthly_quota})`} error={err(`${at}.monthly_quota`)}>
                  <Input type="number" min={1} max={31} value={b.monthly_quota ?? ''} onChange={(e) => edit(b.code, (x) => void (x.monthly_quota = numOrEmpty(e.target.value)))} />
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
                <Field label="New student IDs start with" hint={`Empty = CM${b.code}. IDs given before stay.`} error={err(`${at}.student_id_prefix`)}>
                  <Input value={b.student_id_prefix ?? ''} maxLength={8} onChange={(e) => edit(b.code, (x) => void (x.student_id_prefix = e.target.value.toUpperCase() || null))} />
                </Field>
              </div>
              <div className="mt-3 flex flex-wrap gap-x-6 gap-y-2">
                {isNew ? (
                  <Toggle checked={b.one_on_one} label={<span className="text-xs font-normal">One-on-one: the coach has only this student (can't change later)</span>}
                    onChange={(v) => edit(b.code, (x) => void Object.assign(x, v ? { one_on_one: true, min_size: 1, max_size: 1, can_run_parallel: false } : { one_on_one: false, min_size: 2, max_size: 6 }))} />
                ) : b.one_on_one && <span className="text-xs text-fg-muted">One-on-one: the coach has only this student.</span>}
                {!b.one_on_one && (
                  <Toggle checked={!!b.can_run_parallel} onChange={(v) => edit(b.code, (x) => void (x.can_run_parallel = v))}
                    label={<span className="text-xs font-normal">May run beside another class of the same coach</span>}
                    description={oneAtATime ? 'Counts only when "A coach teaches one class at a time" is off (Coach rules).' : undefined} />
                )}
                <Toggle checked={b.active !== false} onChange={(v) => edit(b.code, (x) => void (x.active = v))} label={<span className="text-xs font-normal">{b.active !== false ? 'In use' : 'Hidden'}</span>} />
                {isNew && (
                  <Button size="sm" variant="ghost" icon={<X className="w-4 h-4" />} onClick={() => up((d) => void (d.batch_types = d.batch_types.filter((x) => x.code !== b.code)))}>Remove</Button>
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
            <Toggle key={b.code} checked={false} onChange={() => edit(b.code, (x) => void (x.active = true))} label={<span className="text-xs font-normal">Use {b.name} ({b.code})</span>} />
          ))}
        </Unused>
      )}
      <div className="mt-3 flex flex-wrap items-end gap-2">
        <Field label="Code of a new type" htmlFor="ac-new-type" hint="1–4 letters; it never changes" error={code && taken ? 'This code is already used.' : null}>
          <Input id="ac-new-type" className="w-40" maxLength={4} value={code} placeholder="Enter a code" onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, ''))} />
        </Field>
        <Button variant="secondary" icon={<Plus className="w-4 h-4" />} disabled={!code || taken} onClick={add}>Add batch type</Button>
      </div>
    </Card>
  );
};

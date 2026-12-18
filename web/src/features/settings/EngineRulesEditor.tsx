/**
 * Settings → Engine rules → the academy's engine rules. Every row of the table academy_engine_rules is listed with its name, meaning and
 * limits, so a new rule needs no work here. Saved as a part of the academy configuration: checked, audited and with a version.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { RotateCcw, Save } from 'lucide-react';
import { Alert, Badge, Button, Card, CardHeader, EmptyState, Input, Select, Spinner, Toggle } from '../../components/ui';
import { useAuth } from '../../app/AuthContext';
import { classWords, nameList, WEEKDAYS, WEEKDAYS_SHORT } from '../../../shared/academyConfig';
import { EngineRule, listEngineRules, loadAcademyConfig, previewAcademyConfig, saveAcademyConfig } from '../academy/api';
import { useBatchTypes } from '../academy/batchTypes';
import { Chips, ErrorLine } from './academySetup/parts';

const GROUPS: Record<string, [string, string]> = {
  golden_hour: ['Golden hour', 'The time most parents want, and who gets it first.'],
  moves: ['Moves, breaks and make-up classes', 'How often an existing student may be moved, and where a missed class goes.'],
  months: ['From month to month', 'Fairness between months and how far ahead the engine plans.'],
  plan_costs: ['What the month plan avoids', 'Costs of the new engine\'s month plan: higher is avoided more, below 0 is preferred.'],
  suggestions: ['What is suggested first', 'Points for ways to fix and suggestions: higher is offered first.'],
  limits: ['Time limits', 'How long the engine may think. A Super Admin changes these.'],
};
/** The weekdays of a rule come from the database in its own order, so the order of keys doesn't count. */
const inOrder = (v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.entries(v).filter(([, x]) => !Array.isArray(x) || x.length).sort(([a], [b]) => a.localeCompare(b)) : v);
const same = (a: unknown, b: unknown) => JSON.stringify(inOrder(a)) === JSON.stringify(inOrder(b));
const CHOICES: Record<string, string> = { strong: 'Strong', normal: 'Normal', off: 'Off', within_month: 'Within the same month', next_month: 'Next month is fine', none: 'None' };

export const EngineRulesEditor: React.FC = () => {
  const { isSuperAdmin } = useAuth();
  const { main, shared } = useBatchTypes();
  const [rules, setRules] = useState<EngineRule[] | null>(null);
  const [changed, setChanged] = useState<Record<string, unknown>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const load = () => listEngineRules().then((r) => {
    setRules(r);
    setLoadError(null);
  }).catch((e) => setLoadError(e.message));
  useEffect(() => void load(), []);
  const groups = useMemo(() => [...new Set((rules || []).map((r) => r.rule_group))], [rules]);

  const words = (text: string) => classWords(text.replaceAll('{main}', main.name).replaceAll('{shared}', nameList(shared, 'or')));
  const set = (r: EngineRule, v: unknown) => setChanged((c) => {
    const { [r.key]: _was, ...rest } = c;
    return same(v, r.value) ? rest : { ...rest, [r.key]: v };
  });
  const save = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const config = { ...(await loadAcademyConfig(true)), engine_rules: changed };
      const p = await previewAcademyConfig(config);
      setErrors(p.errors);
      if (Object.keys(p.errors).length) {
        const other = Object.entries(p.errors).filter(([k]) => !k.startsWith('engine_rules.')).map(([, text]) => text);
        setMsg({ tone: 'danger', text: other.length ? `Fix this in Academy Configuration first: ${other.join(' ')}` : 'Nothing is saved yet. Some rules need fixing (marked below).' });
        return;
      }
      const r = await saveAcademyConfig(config, config.version, p.needs_confirm ? p.impact_hash : null, '');
      setChanged({});
      await load();
      setMsg({ tone: 'success', text: r.changed.length ? `Saved as version ${r.version}. The engine uses the rules from its next run.` : 'Nothing changed.' });
    } catch (e: any) {
      setMsg({ tone: 'danger', text: e.message });
    } finally {
      setBusy(false);
    }
  };

  const n = Object.keys(changed).length;
  return (
    <Card>
      <CardHeader title="Rules of the engine" subtitle="Every rule has a tested standard value. Change one only when you want the engine to decide differently; “Standard” brings it back."
        action={<span className="flex flex-wrap items-center gap-2">
          {n > 0 && <span className="text-xs text-fg-muted">{n} changed</span>}
          {n > 0 && <Button variant="ghost" onClick={() => (setChanged({}), setErrors({}), setMsg(null))}>Undo changes</Button>}
          <Button variant="primary" icon={<Save className="w-4 h-4" />} loading={busy} disabled={!n} onClick={save}>Save</Button>
        </span>} />
      {msg && <Alert tone={msg.tone} className="mb-3">{msg.text}</Alert>}
      {loadError && <Alert tone="danger">{loadError} <Button size="sm" variant="ghost" onClick={load}>Try again</Button></Alert>}
      {!rules ? (!loadError && <Spinner label="Loading the rules…" />) : rules.length === 0 ? <EmptyState compact title="No rules" /> : (
        <div className="space-y-2">
          {groups.map((g, i) => {
            const list = rules.filter((r) => r.rule_group === g);
            const own = list.filter((r) => !same(r.key in changed ? changed[r.key] : r.value, r.default_value)).length;
            const bad = list.filter((r) => errors[`engine_rules.${r.key}`]).length;
            return (
              <details key={g} open={i === 0 || undefined} className="rounded-md border border-border">
                <summary className="cursor-pointer px-3 py-2 text-sm">
                  <span className="font-medium">{GROUPS[g]?.[0] ?? g}</span>{' '}
                  {own > 0 && <Badge tone="primary">{own} of your own</Badge>} {bad > 0 && <Badge tone="danger">{bad} to fix</Badge>}
                  <span className="block text-xs text-fg-muted">{GROUPS[g]?.[1]}</span>
                </summary>
                <ul className="divide-y divide-border border-t border-border px-3">
                  {list.map((r) => {
                    const value = r.key in changed ? changed[r.key] : r.value;
                    const locked = r.advanced && !isSuperAdmin;
                    const name = words(r.name);
                    return (
                      <li key={r.key} className="py-2 flex flex-wrap items-start gap-x-4 gap-y-2">
                        <div className="min-w-48 flex-1">
                          <label htmlFor={`er-${r.key}`} className="block text-sm font-medium">{name}</label>
                          <p className="text-xs text-fg-muted">{words(r.meaning)}</p>
                          <ErrorLine>{errors[`engine_rules.${r.key}`] || null}</ErrorLine>
                        </div>
                        <RuleInput rule={r} name={name} value={value} disabled={locked} onChange={(v) => set(r, v)} />
                        <span className="w-28 text-right">
                          {same(value, r.default_value) ? <span className="text-xs text-fg-muted">Standard</span> : (
                            <Button size="sm" variant="ghost" disabled={locked} icon={<RotateCcw className="w-3.5 h-3.5" />} aria-label={`${name}: back to the standard`} onClick={() => set(r, r.default_value)}>Standard</Button>
                          )}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </details>
            );
          })}
        </div>
      )}
    </Card>
  );
};

const RuleInput: React.FC<{ rule: EngineRule; name: string; value: any; disabled: boolean; onChange: (v: unknown) => void }> = ({ rule, name, value, disabled, onChange }) => {
  const id = `er-${rule.key}`;
  switch (rule.kind) {
    case 'switch':
      return <Toggle id={id} checked={value === true} disabled={disabled} onChange={onChange} label={<span className="text-xs font-normal">{value ? 'On' : 'Off'}</span>} />;
    case 'whole':
    case 'decimal':
      return <Input id={id} type="number" className="w-28" min={rule.min_value ?? undefined} max={rule.max_value ?? undefined} step={rule.kind === 'whole' ? 1 : 'any'} disabled={disabled}
        value={value ?? ''} onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))} />;
    case 'choice':
      return (
        <Select id={id} className="w-52" value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
          {(rule.options || []).map((o) => <option key={o} value={o}>{CHOICES[o] ?? o}</option>)}
        </Select>
      );
    case 'weekdays':
      return <Chips label={name} value={(value || []) as string[]} onChange={(v) => !disabled && onChange(WEEKDAYS.filter((d) => v.includes(d)))} options={WEEKDAYS.map((d, i) => ({ id: d as string, name: WEEKDAYS_SHORT[i] }))} />;
    case 'times_by_day':
      return (
        <div className="grid w-full grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
          {WEEKDAYS.map((d, i) => (
            <label key={d} className="min-w-0 space-y-1 text-xs text-fg-muted">{WEEKDAYS_SHORT[i]}
              <TextList id={i === 0 ? id : `${id}-${i}`} label={`${name}, ${d}`} placeholder="None" className="w-full" value={value?.[d] || []} disabled={disabled} onChange={(v) => {
                const { [d]: _was, ...rest } = value || {};
                onChange(v.length ? Object.fromEntries(WEEKDAYS.filter((x) => x === d || rest[x]).map((x) => [x, x === d ? v : rest[x]])) : rest);
              }} />
            </label>
          ))}
        </div>
      );
    default:
      return <TextList id={id} label={name} placeholder={rule.kind === 'months' ? 'e.g. 2027-01' : 'e.g. 18:00, 20:00'} value={value || []} disabled={disabled} onChange={onChange} />;
  }
};

/** A list written with commas. The text stays as typed until the field is left. */
const TextList: React.FC<{ id: string; label: string; placeholder: string; value: string[]; disabled: boolean; onChange: (v: string[]) => void; className?: string }> = ({ id, label, placeholder, value, disabled, onChange, className = 'w-full sm:w-52' }) => {
  const [text, setText] = useState<string | null>(null);
  return (
    <Input id={id} aria-label={label} placeholder={placeholder} className={className} value={text ?? value.join(', ')} disabled={disabled}
      onChange={(e) => {
        setText(e.target.value);
        onChange(e.target.value.split(',').map((x) => x.trim()).filter(Boolean));
      }} onBlur={() => setText(null)} />
  );
};

import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Save } from 'lucide-react';
import { Alert, Button, Card, CardHeader, ConfirmDialog, Field, Input, Select } from '../../components/ui';
import { EngineExplained } from './EngineExplained';
import { EnginePolicySettings } from './EnginePolicySettings';
import { LearningSuggestions } from './LearningSuggestions';
import { engine } from '../schedule/engineApi';
import { EngineView, useEngine } from '../schedule/useEngine';
import { rebuildMonth } from '../schedule/rebuild';
import { screenMonth } from '../../lib/scheduleMonth';
import { monthLabel } from '../schedule/shared';

/**
 * Settings → Engine rules: the scheduling engine's tunable settings (capacities, weights, tournament slots …)
 * and the trainer priority matrix (which coaches teach each level, in order). Academy-specific rules are
 * data here, not code (OPEN_QUESTIONS #14).
 */
export const EngineSettings: React.FC = () => (
  <div className="space-y-4">
    <SettingsEditor />
    <PriorityMatrix />
    <EnginePolicySettings />
    <LearningSuggestions />
    <EngineExplained />
  </div>
);

type Json = string | number | boolean | null | Json[] | { [k: string]: Json };
const label = (k: string) => k.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

const SettingsEditor: React.FC = () => {
  const { state, reload } = useEngine(() => engine.settings(), []);
  const [draft, setDraft] = useState<Record<string, Json> | null>(null);
  const [msg, setMsg] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmSave, setConfirmSave] = useState(false);
  useEffect(() => {
    if (state.status !== 'ready') return;
    // The scoring weights are engine rules (the card below): saved from here, an old copy would go over a newer value
    const { objective_weights: _rules, ...settings } = JSON.parse(JSON.stringify((state.data as any).engine_settings || {}));
    setDraft(settings);
  }, [state]);

  const save = async () => {
    if (!draft) return;
    setConfirmSave(false);
    setBusy(true);
    setMsg(null);
    try {
      await engine.updateSettings(draft);
      setMsg({ tone: 'success', text: `Engine settings saved. New plans use them right away; ${monthLabel(screenMonth())} is being rebuilt with them (a published month is never rebuilt).` });
      reload();
      // M10.06: saving re-runs the engine for the month on screen (outcome shown as a message)
      void rebuildMonth();
    } catch (e: any) {
      setMsg({ tone: 'danger', text: e.message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader
        title="Engine settings"
        subtitle="The engine's own technical settings. Sizes, hours and tournaments are in Academy Configuration; how it decides is in the rules below. Changes affect new placements only; protected months are never reshuffled."
        action={
          <Button variant="primary" icon={<Save className="w-4 h-4" />} loading={busy} onClick={() => setConfirmSave(true)} disabled={!draft}>
            Save
          </Button>
        }
      />
      {/* Requirement 14: a configuration change is confirmed first (then the month on screen is rebuilt) */}
      <ConfirmDialog
        open={confirmSave}
        danger={false}
        title="Save the engine settings?"
        message={<ul className="list-disc ml-5 space-y-1">
          <li>New placements and plans use them at once.</li>
          <li>{monthLabel(screenMonth())} is built again with them if it is a draft. A published (locked) month is never rebuilt.</li>
          <li>The change is audited.</li>
        </ul>}
        confirmLabel="Save and rebuild"
        busy={busy}
        onClose={() => setConfirmSave(false)}
        onConfirm={save}
      />
      {msg && <Alert tone={msg.tone} className="mb-3">{msg.text}</Alert>}
      <EngineView state={state} reload={reload}>
        {() => (draft ? <JsonFields value={draft} onChange={(v) => setDraft(v as Record<string, Json>)} path="" /> : null)}
      </EngineView>
    </Card>
  );
};

const JsonFields: React.FC<{ value: Json; onChange: (v: Json) => void; path: string }> = ({ value, onChange, path }) => {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const entries = Object.entries(value);
    return (
      <div className={path ? 'grid sm:grid-cols-2 lg:grid-cols-3 gap-3' : 'space-y-4'}>
        {entries.map(([k, v]) =>
          v && typeof v === 'object' && !Array.isArray(v) ? (
            <fieldset key={k} className={`border border-border rounded-md p-3 ${path ? '' : ''} col-span-full`}>
              <legend className="px-1 text-xs font-semibold text-fg-muted">{label(k)}</legend>
              <JsonFields value={v} path={`${path}.${k}`} onChange={(nv) => onChange({ ...(value as object), [k]: nv } as Json)} />
            </fieldset>
          ) : (
            <Field key={k} label={label(k)} htmlFor={`es${path}.${k}`}>
              <Scalar id={`es${path}.${k}`} value={v} onChange={(nv) => onChange({ ...(value as object), [k]: nv } as Json)} />
            </Field>
          )
        )}
      </div>
    );
  }
  return <Scalar id={`es${path}`} value={value} onChange={onChange} />;
};

const Scalar: React.FC<{ id: string; value: Json; onChange: (v: Json) => void }> = ({ id, value, onChange }) => {
  if (typeof value === 'number') return <Input id={id} type="number" step="any" value={String(value)} onChange={(e) => onChange(e.target.value === '' ? 0 : Number(e.target.value))} />;
  if (typeof value === 'boolean')
    return (
      <Select id={id} value={value ? 'yes' : 'no'} onChange={(e) => onChange(e.target.value === 'yes')}>
        <option value="yes">Yes</option>
        <option value="no">No</option>
      </Select>
    );
  if (Array.isArray(value) && value.every((x) => typeof x === 'string' || typeof x === 'number'))
    return (
      <Input
        id={id}
        value={value.join(', ')}
        onChange={(e) => onChange(e.target.value.split(',').map((x) => x.trim()).filter(Boolean).map((x) => (typeof value[0] === 'number' && !isNaN(Number(x)) ? Number(x) : x)))}
        placeholder="Comma-separated values"
      />
    );
  if (Array.isArray(value)) return <Input id={id} value={JSON.stringify(value)} disabled />;
  return <Input id={id} value={value === null ? '' : String(value)} onChange={(e) => onChange(e.target.value)} />;
};


/**
 * The trainer priority list moved to Coaches → Coach priority (MASTER_ENGINEERING_PROMPT Part B2 §5): one editor, with
 * move / add / remove / tier, each audited. This card only points there.
 */
const PriorityMatrix: React.FC = () => (
  <Card>
    <CardHeader title="Trainer priority" subtitle="Which coaches teach each level, and in what order, is now managed on the Coaches page." />
    <Link to="/coaches/priority" className="text-sm text-primary-700 underline">Open Coaches → Coach priority</Link>
  </Card>
);

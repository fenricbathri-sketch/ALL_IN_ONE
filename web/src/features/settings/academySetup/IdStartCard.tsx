/**
 * Settings → Academy configuration → Batch types: where new student IDs start (owner 2026-12-22, decision 6). Saved on its own
 * (PUT /api/academy-config/id-start, Settings PIN, audited). IDs already given never change; a batch type's own start still wins.
 */
import React, { useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import { Alert, Button, Card, CardHeader, Field, Input } from '../../../components/ui';
import { cleanIdStart, sampleIdText } from '../../../../shared/studentIds';
import type { BatchTypeConfig, LevelConfig } from '../../../../shared/academyConfig';
import { saveIdStart } from '../../academy/api';

/** types, levels: the saved ones, for a sample ID made the database's way (CUST-08: a real active level and type, never a reserved ID). */
export const IdStartCard: React.FC<{ value: string; onSaved: (v: string) => void; types: BatchTypeConfig[]; levels: LevelConfig[] }> = ({ value, onSaved, types, levels }) => {
  const [text, setText] = useState(value);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  useEffect(() => setText(value), [value]);
  const clean = cleanIdStart(text);
  const save = async () => {
    if (!clean) return;
    setBusy(true);
    setMsg(null);
    try {
      const r = await saveIdStart(clean);
      onSaved(r.student_id_start);
      setMsg({ tone: 'success', text: r.changed ? `Saved. ${sampleIdText(r.student_id_start, types, levels) ?? 'New students get IDs that start with it.'}` : 'Nothing changed.' });
    } catch (e) {
      setMsg({ tone: 'danger', text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card>
      <CardHeader title="Student IDs" subtitle="The letters every new student ID starts with, before the batch type. IDs already given never change." />
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      <div className="flex flex-wrap items-end gap-2">
        <Field label="ID start" htmlFor="ac-id-start" className="w-48"
          hint={clean ? sampleIdText(clean, types, levels) : undefined} error={text && !clean ? 'Use 1 to 8 letters (A–Z) or digits.' : undefined}>
          <Input id="ac-id-start" value={text} maxLength={8} placeholder="Enter letters, e.g. AB" onChange={(e) => setText(e.target.value.toUpperCase())} />
        </Field>
        <Button variant="secondary" icon={<Save className="w-4 h-4" />} loading={busy} disabled={!clean || clean === value || busy} onClick={save}>Save ID start</Button>
      </div>
    </Card>
  );
};

/**
 * The tick box of an Action Center card or a vacant batch (owner 2026-12-21): the Admin has looked at it and does not want it,
 * so it vanishes. It comes back by itself when something about it changes (another number of classes, a freed seat, a new
 * student who fits); a day that passes is no change. The engine compares what the card said (`tick`) with what it says now.
 */
import React, { useState } from 'react';
import { Eye } from 'lucide-react';
import { Button, Card, toast } from '../../../components/ui';
import { apiFetch } from '../../../lib/api';
import { levelsInText } from '../../../../shared/levels';

export interface Tick { key: string; facts: string; parts: string[] }
export interface Ticked { key: string; title: string; note: string; at: string | null }

export const ticks = {
  hide: (month: string, tick: Tick, title: string, note = '') => apiFetch('/api/action-center/tick', { method: 'POST', body: { month, tick, title, note } }),
  show: (month: string, key: string) => apiFetch('/api/action-center/untick', { method: 'POST', body: { month, key } }),
};

/** Ticks a card off, with Undo in the message. Returns false when it could not be saved (the card stays). */
export async function tickOff(month: string, tick: Tick, title: string, onChanged: () => void, note = ''): Promise<boolean> {
  try {
    await ticks.hide(month, tick, title, note);
    toast.show('Ticked. It comes back only if something about it changes.', {
      tone: 'success',
      onUndo: () => void ticks.show(month, tick.key).then(onChanged).catch((e: any) => toast.show(e.message, { tone: 'danger' })),
    });
    onChanged();
    return true;
  } catch (e: any) {
    toast.show(e.message, { tone: 'danger' });
    return false;
  }
}

export const TickBox: React.FC<{ title: string; onTick: () => Promise<unknown> | void; disabled?: boolean }> = ({ title, onTick, disabled }) => {
  const [on, setOn] = useState(false);
  return (
    <label className="inline-flex items-center gap-1.5 min-h-8 text-sm text-fg-muted cursor-pointer whitespace-nowrap" title="Seen, not wanted: hide it until something about it changes">
      <input type="checkbox" className="w-4 h-4 cursor-pointer" checked={on} disabled={disabled || on} aria-label={`Tick to hide: ${title}`}
        onChange={async () => { setOn(true); await onTick(); setOn(false); }} />
      Tick to hide
    </label>
  );
};

/** What was ticked off this month, closed by default; "Show again" takes a tick back. */
export const TickedList: React.FC<{ month: string; items?: Ticked[]; onChanged: () => void }> = ({ month, items = [], onChanged }) => {
  const [busy, setBusy] = useState<string | null>(null);
  if (!items.length) return null;
  const show = async (t: Ticked) => {
    setBusy(t.key);
    try {
      await ticks.show(month, t.key);
      onChanged();
    } catch (e: any) {
      toast.show(e.message, { tone: 'danger' });
    } finally {
      setBusy(null);
    }
  };
  return (
    <Card>
      <details>
        <summary className="text-sm font-semibold cursor-pointer">Ticked off ({items.length})</summary>
        <p className="text-xs text-fg-muted mt-1">Hidden until something about them changes.</p>
        <ul className="divide-y divide-border text-sm mt-1">
          {items.map((t) => (
            <li key={t.key} className="py-1.5 flex items-center justify-between gap-2">
              <span className="min-w-0 break-words">{levelsInText(t.title)}{t.note && <span className="block text-xs text-fg-muted">{t.note}</span>}</span>
              <Button size="sm" variant="ghost" icon={<Eye className="w-3.5 h-3.5" />} loading={busy === t.key} onClick={() => show(t)}>Show again</Button>
            </li>
          ))}
        </ul>
      </details>
    </Card>
  );
};

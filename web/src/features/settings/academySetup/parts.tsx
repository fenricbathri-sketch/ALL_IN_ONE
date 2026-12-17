/** What the cards of Settings → Academy configuration share. Every card edits the one draft; saving is the page's job. */
import React from 'react';
import { cx, Input } from '../../../components/ui';
import type { AcademyConfig } from '../../../../shared/academyConfig';

export interface SetupCard {
  draft: AcademyConfig;
  /** Changes a copy of the draft. */
  up: (change: (d: AcademyConfig) => void) => void;
  /** The server's message for a setting after "Check changes", by its key ("levels.3.name"). */
  err: (key: string) => string | null;
  /** In the setup wizard: names can be changed here, and what the academy does not use is folded away. */
  wizard?: boolean;
}

/** The entries in use, and the unused ones behind a line to open (only in the wizard). */
export const Unused: React.FC<{ count: number; what: string; children: React.ReactNode }> = ({ count, what, children }) => (count ? (
  <details className="mt-3">
    <summary className="py-1 text-xs text-fg-muted cursor-pointer">Not used: {count} {what}</summary>
    <div className="mt-2 space-y-3">{children}</div>
  </details>
) : null)

export const num = (v: string): number => (v === '' ? 0 : Number(v));
/** An empty field means "the academy's own value". */
export const numOrEmpty = (v: string): number | null => (v === '' ? null : Number(v));

export const ErrorLine: React.FC<{ children: string | null }> = ({ children }) =>
  children ? <p className="text-xs text-danger-700 mt-1" role="alert">{children}</p> : null;

/** A row of buttons of which any number can be on. */
export function Chips<T extends string | number>({ label, options, value, onChange }: {
  label: string; options: { id: T; name: string }[]; value: T[]; onChange: (next: T[]) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
      {options.map((o) => {
        const on = value.includes(o.id);
        return (
          <button key={o.id} type="button" aria-pressed={on} onClick={() => onChange(on ? value.filter((x) => x !== o.id) : [...value, o.id])}
            className={cx('min-h-8 px-2.5 rounded-md border text-xs font-medium cursor-pointer', on ? 'bg-primary text-on-primary border-primary' : 'bg-surface border-border text-fg')}>
            {o.name}
          </button>
        );
      })}
    </div>
  );
}

/** One choice of a few, each with a sentence that says what it does. */
export function Choice<T extends string>({ label, options, value, onChange }: {
  label: string; options: { id: T; name: string; text: string }[]; value: T; onChange: (next: T) => void;
}) {
  return (
    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={o.id} type="button" role="radio" aria-checked={value === o.id} onClick={() => onChange(o.id)}
          className={cx('rounded-md border px-3 py-2 text-left text-sm cursor-pointer', value === o.id ? 'border-primary bg-primary-50' : 'border-border bg-surface')}>
          <span className="block font-semibold">{o.name}</span>
          <span className="block text-xs text-fg-muted">{o.text}</span>
        </button>
      ))}
    </div>
  );
}

export const TimeInput: React.FC<{ label: string; value: string; onChange: (v: string) => void }> = ({ label, value, onChange }) => (
  <Input aria-label={label} type="time" step={900} className="w-28" value={value} onChange={(e) => onChange(e.target.value)} />
);

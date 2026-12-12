import React, { useEffect, useRef, useState } from 'react';
import { Check, Monitor, Moon, Palette, Sun } from 'lucide-react';
import { cx } from '../../components/ui';
import { SKINS, SkinId, ThemePref, applyTheme, getSkin, getThemePref, setSkin, setThemePref } from '../../lib/theme';

const MODES: { id: ThemePref; label: string; icon: React.ReactNode }[] = [
  { id: 'light', label: 'Light', icon: <Sun className="w-3.5 h-3.5" /> },
  { id: 'dark', label: 'Dark', icon: <Moon className="w-3.5 h-3.5" /> },
  { id: 'system', label: 'Device', icon: <Monitor className="w-3.5 h-3.5" /> },
];

/** A tiny dashboard drawn in the look's own colours (skins.css → [data-skin-preview]). */
const Preview: React.FC<{ id: SkinId }> = ({ id }) => (
  <svg data-skin-preview={id} viewBox="0 0 120 64" className="w-full h-auto rounded-md block" aria-hidden>
    <rect width="120" height="64" fill="var(--pv-bg)" />
    <rect x="0" y="0" width="22" height="64" fill="var(--pv-card)" opacity="0.6" />
    <rect x="5" y="8" width="12" height="3" rx="1.5" fill="var(--pv-accent)" />
    <rect x="5" y="16" width="12" height="2" rx="1" fill="var(--pv-muted)" />
    <rect x="5" y="22" width="12" height="2" rx="1" fill="var(--pv-muted)" />
    <rect x="28" y="7" width="86" height="50" rx="4" fill="var(--pv-card)" stroke="var(--pv-muted)" strokeOpacity="0.5" strokeWidth="0.5" />
    <rect x="34" y="12" width="22" height="3" rx="1.5" fill="var(--pv-fg)" opacity="0.85" />
    {[18, 26, 14, 30, 22, 34].map((h, i) => (
      <rect key={i} x={36 + i * 8} y={50 - h} width="5" height={h} rx="1.5" fill={i === 5 ? 'var(--pv-accent)' : 'var(--pv-muted)'} />
    ))}
    <path d="M86 44 L94 36 L101 40 L109 26" fill="none" stroke="var(--pv-c1)" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    <rect x="86" y="47" width="8" height="3" rx="1.5" fill="var(--pv-c2)" />
    <rect x="96" y="47" width="6" height="3" rx="1.5" fill="var(--pv-c3)" />
  </svg>
);

/**
 * Look + light / dark (UI_REDESIGN_PROMPT.md section 5). `live` saves at once (header menu); without it the caller
 * saves (Display dialog previews and puts back on Cancel).
 */
export const LookPicker: React.FC<{
  skin: SkinId;
  mode: ThemePref;
  onChange: (skin: SkinId, mode: ThemePref) => void;
  compact?: boolean;
}> = ({ skin, mode, onChange, compact }) => (
  <div className="flex flex-col gap-3">
    <div className={cx('grid gap-2', compact ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-3')} role="radiogroup" aria-label="Look">
      {SKINS.map((s) => (
        <button
          key={s.id}
          type="button"
          role="radio"
          aria-checked={skin === s.id}
          onClick={() => onChange(s.id, mode)}
          className={cx(
            'relative text-left p-1.5 rounded-lg border cursor-pointer transition-colors',
            skin === s.id ? 'border-primary ring-2 ring-primary' : 'border-border hover:bg-surface-muted'
          )}
        >
          <Preview id={s.id} />
          <span className="flex items-center gap-1 px-1 pt-1.5 text-sm font-medium text-fg">
            {s.label}
            {skin === s.id && <Check className="w-3.5 h-3.5 text-primary-700" />}
          </span>
          {!compact && <span className="block px-1 pb-0.5 text-xs text-fg-muted">{s.hint}</span>}
        </button>
      ))}
    </div>
    {skin === 'classic' ? (
      <div className="inline-flex rounded-md border border-border p-0.5 self-start" role="radiogroup" aria-label="Light or dark">
        {MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            role="radio"
            aria-checked={mode === m.id}
            onClick={() => onChange(skin, m.id)}
            className={cx(
              'inline-flex items-center gap-1.5 h-7 px-2.5 rounded text-xs cursor-pointer transition-colors',
              mode === m.id ? 'bg-primary-50 text-primary-800 font-medium' : 'text-fg-muted hover:text-fg'
            )}
          >
            {m.icon} {m.label}
          </button>
        ))}
      </div>
    ) : (
      <p className="text-xs text-fg-muted">{SKINS.find((s) => s.id === skin)?.mode === 'dark' ? 'A dark look' : 'A light look'}. Classic offers light, dark and device.</p>
    )}
  </div>
);

/** Header button: pick a look in one tap, saved on this device at once. */
export const LookButton: React.FC = () => {
  const [open, setOpen] = useState(false);
  const [skin, setSkinState] = useState<SkinId>(getSkin);
  const [mode, setMode] = useState<ThemePref>(getThemePref);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    setSkinState(getSkin());
    setMode(getThemePref());
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);
  return (
    <div className="relative" ref={ref}>
      <button
        className="p-2 rounded-md hover:bg-surface-muted text-fg-muted cursor-pointer"
        title="Look: colours and light / dark"
        aria-label="Change the look"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <Palette className="w-4 h-4" />
      </button>
      {open && (
        <div className="absolute right-0 top-full mt-2 z-50 w-72 max-w-[calc(100vw-2rem)] rounded-xl border border-border bg-surface shadow-lg p-3 cm-pop">
          <div className="text-sm font-medium text-fg mb-2">Look</div>
          <LookPicker
            compact
            skin={skin}
            mode={mode}
            onChange={(s, m) => {
              setSkinState(s);
              setMode(m);
              if (m !== getThemePref()) setThemePref(m);
              setSkin(s);
            }}
          />
        </div>
      )}
    </div>
  );
};

/** Preview without saving (Display dialog). */
export const previewLook = (skin: SkinId, mode: ThemePref) => applyTheme(mode, skin);

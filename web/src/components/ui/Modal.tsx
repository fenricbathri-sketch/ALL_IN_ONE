import React, { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { cx } from './cx';
import { Button } from './Button';

/** Open dialogs and drawers, newest last: Escape closes only the one on top (e.g. a student panel over a dialog). */
const openOverlays: symbol[] = [];

function useEscape(open: boolean, onClose: () => void) {
  const me = useRef<symbol>(Symbol('overlay'));
  // The place in the stack depends only on opening and closing, not on a new onClose function on every render
  useEffect(() => {
    if (!open) return;
    const id = me.current;
    openOverlays.push(id);
    return () => {
      openOverlays.splice(openOverlays.lastIndexOf(id), 1);
    };
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || openOverlays[openOverlays.length - 1] !== me.current) return;
      e.stopImmediatePropagation(); // closing the top one must not let the one below see the same key press
      onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
}

const CAN_FOCUS = 'a[href], button, input, select, textarea, summary, [tabindex], [contenteditable="true"]';

/** What Tab reaches inside a box, in page order. In a group of radio buttons that is only the chosen one. */
function tabStops(box: HTMLElement): HTMLElement[] {
  const all = [...box.querySelectorAll<HTMLElement>(CAN_FOCUS)].filter((el) => el.tabIndex >= 0 && !el.matches(':disabled') && el.getClientRects().length > 0);
  const chosen = new Set(all.filter((el) => el.matches('input[type="radio"]:checked')).map((el) => (el as HTMLInputElement).name));
  return all.filter((el) => !el.matches('input[type="radio"]:not(:checked)') || !chosen.has((el as HTMLInputElement).name));
}

/**
 * The keyboard focus of a dialog: it goes into the dialog on opening, Tab stays inside while it is open, and on closing it
 * goes back to what opened it. Put the returned ref on the dialog's box, with tabIndex={-1}. Every dialog of the app uses it.
 */
export function useDialogFocus(open: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  const opener = useRef<Element | null>(null);
  const inside = useRef<HTMLElement | null>(null);
  const wasOpen = useRef(false);
  // Read while rendering: a field with autoFocus (e.g. the PIN) takes the focus before any effect runs
  if (open && !wasOpen.current) opener.current = document.activeElement;
  wasOpen.current = open;
  useEffect(() => {
    const box = ref.current;
    if (!open || !box) return;
    if (!box.contains(document.activeElement)) {
      // One dialog took the place of another: the first one has just handed the focus back to the button behind both
      if (!opener.current?.isConnected && document.activeElement !== document.body) opener.current = document.activeElement;
      (inside.current && box.contains(inside.current) ? inside.current : box).focus();
    }
    const onTab = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
      const stops = tabStops(box);
      const now = document.activeElement;
      const edge = e.shiftKey ? stops[0] : stops[stops.length - 1];
      if (stops.length && now !== edge && !(e.shiftKey && now === box)) return;
      e.preventDefault();
      (e.shiftKey ? stops[stops.length - 1] : stops[0])?.focus();
    };
    box.addEventListener('keydown', onTab);
    return () => {
      box.removeEventListener('keydown', onTab);
      const now = document.activeElement;
      inside.current = now instanceof HTMLElement && now !== box && box.contains(now) ? now : null;
      const back = opener.current;
      // Not when something else has the focus already (another dialog, a field the page chose)
      if (back instanceof HTMLElement && back.isConnected && (!now || now === document.body || box.contains(now))) back.focus({ preventScroll: true });
    };
  }, [open]);
  return ref;
}

interface OverlayProps {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  description?: React.ReactNode;
  footer?: React.ReactNode;
  children: React.ReactNode;
  size?: 'sm' | 'md' | 'lg';
}

export const Modal: React.FC<OverlayProps> = ({ open, onClose, title, description, footer, children, size = 'md' }) => {
  useEscape(open, onClose);
  const ref = useDialogFocus(open);
  if (!open) return null;
  const width = { sm: 'max-w-sm', md: 'max-w-lg', lg: 'max-w-3xl' }[size];
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4" role="dialog" aria-modal="true">
      <div className="absolute inset-0 bg-overlay" onClick={onClose} />
      <div
        ref={ref}
        tabIndex={-1}
        className={cx('relative w-full bg-surface border border-border shadow-lg rounded-t-xl sm:rounded-xl max-h-[85vh] flex flex-col outline-none', width)}
      >
        <OverlayHeader title={title} description={description} onClose={onClose} />
        <div className="flex-1 min-h-0 px-5 py-4 overflow-y-auto overscroll-contain">{children}</div>
        {footer && <div className="shrink-0 px-5 py-3 border-t border-border flex flex-wrap justify-end gap-2">{footer}</div>}
      </div>
    </div>
  );
};

export const Drawer: React.FC<OverlayProps> = ({ open, onClose, title, description, footer, children, size = 'md' }) => {
  useEscape(open, onClose);
  const ref = useDialogFocus(open);
  if (!open) return null;
  const width = { sm: 'sm:max-w-sm', md: 'sm:max-w-lg', lg: 'sm:max-w-2xl' }[size];
  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true">
      <div className="absolute inset-0 bg-overlay" onClick={onClose} />
      <div ref={ref} tabIndex={-1} className={cx('relative w-full h-full bg-surface border-l border-border shadow-lg flex flex-col outline-none', width)}>
        <OverlayHeader title={title} description={description} onClose={onClose} />
        <div className="flex-1 min-h-0 px-5 py-4 overflow-y-auto overscroll-contain">{children}</div>
        {footer && <div className="shrink-0 px-5 py-3 border-t border-border flex flex-wrap justify-end gap-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]">{footer}</div>}
      </div>
    </div>
  );
};

const OverlayHeader: React.FC<{ title: React.ReactNode; description?: React.ReactNode; onClose: () => void }> = ({ title, description, onClose }) => (
  <div className="shrink-0 px-5 py-4 border-b border-border flex items-start justify-between gap-3">
    <div className="min-w-0">
      <h2 className="text-base font-semibold text-fg">{title}</h2>
      {description && <p className="text-xs text-fg-muted mt-0.5">{description}</p>}
    </div>
    <button onClick={onClose} className="p-1.5 -m-1 rounded-md text-fg-muted hover:bg-surface-muted cursor-pointer" aria-label="Close">
      <X className="w-4 h-4" />
    </button>
  </div>
);

/** Confirmation dialog for destructive actions. */
export const ConfirmDialog: React.FC<{
  open: boolean;
  title: string;
  message: React.ReactNode;
  confirmLabel?: string;
  danger?: boolean;
  busy?: boolean;
  /** Keeps the confirm button off until the dialog's own input is valid (e.g. a typed word). */
  confirmDisabled?: boolean;
  onConfirm: () => void;
  onClose: () => void;
  children?: React.ReactNode;
}> = ({ open, title, message, confirmLabel = 'Confirm', danger = true, busy, confirmDisabled, onConfirm, onClose, children }) => (
  <Modal
    open={open}
    onClose={onClose}
    title={title}
    size="sm"
    footer={
      <>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant={danger ? 'danger' : 'primary'} disabled={confirmDisabled} loading={busy} onClick={onConfirm}>
          {busy ? 'Working…' : confirmLabel}
        </Button>
      </>
    }
  >
    <div className="text-sm text-fg">{message}</div>
    {children}
  </Modal>
);

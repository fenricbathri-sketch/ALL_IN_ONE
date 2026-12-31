/**
 * Escape, the X and a click outside a form (F02, 2026-12-31): a form in which nothing was changed closes, any other asks first.
 * The form's own Cancel button closes at once.
 */
import { useRef } from 'react';
import { askConfirm } from '../components/ui';

export function useLeaveForm(changed: () => boolean, onClose: () => void): () => Promise<void> {
  const asking = useRef(false);
  return async () => {
    if (asking.current) return;
    if (!changed()) return onClose();
    asking.current = true;
    const yes = await askConfirm({ title: 'Close without saving?', message: 'What you filled in here is not saved yet.', confirmLabel: 'Close without saving' });
    asking.current = false;
    if (yes) onClose();
  };
}

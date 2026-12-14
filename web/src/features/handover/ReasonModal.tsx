import React, { useEffect, useState } from 'react';
import { Button, Field, Modal, Textarea } from '../../components/ui';

/** Asks for a reason (at least 3 characters) before an action: override, Undo, cancelling a break. */
export const ReasonModal: React.FC<{
  open: boolean;
  title: string;
  description?: React.ReactNode;
  label?: string;
  placeholder?: string;
  confirmLabel: string;
  danger?: boolean;
  busy?: boolean;
  onClose: () => void;
  onConfirm: (reason: string) => void;
  children?: React.ReactNode;
}> = ({ open, title, description, label = 'Reason', placeholder = 'Enter the reason', confirmLabel, danger, busy, onClose, onConfirm, children }) => {
  const [reason, setReason] = useState('');
  useEffect(() => {
    if (open) setReason('');
  }, [open]);
  const okReason = reason.trim().length >= 3;
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      description={description}
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>Cancel</Button>
          <Button variant={danger ? 'danger' : 'primary'} loading={busy} disabled={!okReason} onClick={() => onConfirm(reason.trim())}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      {children}
      <Field label={label} required htmlFor="handover-reason" hint="At least 3 characters. Kept in the audit log." className={children ? 'mt-3' : ''}>
        <Textarea id="handover-reason" rows={2} value={reason} maxLength={500} placeholder={placeholder} onChange={(e) => setReason(e.target.value)} autoFocus />
      </Field>
    </Modal>
  );
};

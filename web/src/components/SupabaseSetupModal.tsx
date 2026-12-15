import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Database, ShieldCheck, Activity } from 'lucide-react';
import { Button, Modal } from './ui';

interface DatabaseStatusModalProps {
  isOpen: boolean;
  onClose: () => void;
}

interface Status {
  configured: boolean;
  connected: boolean;
  schemaReady: boolean;
  message: string;
}

/**
 * Read-only connection status. In the multi-coach version the database connection is fixed by
 * the server's environment variables and can't be changed from the browser.
 */
export const SupabaseSetupModal: React.FC<DatabaseStatusModalProps> = ({ isOpen, onClose }) => {
  const [status, setStatus] = useState<Status | null>(null);
  const [loading, setLoading] = useState(false);

  const busy = useRef(false);
  const load = useCallback(() => {
    if (busy.current) return; // one check at a time, however often the button is pressed
    busy.current = true;
    setLoading(true);
    fetch('/api/supabase/status', { cache: 'no-store' })
      .then((r) => r.json())
      .then(setStatus)
      .catch(() => setStatus({ configured: false, connected: false, schemaReady: false, message: 'Server unreachable (offline?).' }))
      .finally(() => {
        busy.current = false;
        setLoading(false);
      });
  }, []);

  useEffect(() => {
    if (isOpen) load();
  }, [isOpen, load]);

  if (!isOpen) return null;

  const good = status?.connected && status?.schemaReady;

  return (
    <Modal
      open
      onClose={onClose}
      title={<span className="inline-flex items-center gap-2"><Database className="w-4 h-4 text-success-700" aria-hidden /> Database status</span>}
      description={loading ? 'Checking…' : good ? 'Connected' : 'Needs attention'}
      footer={
        <>
          <Button loading={loading} icon={<Activity className="w-4 h-4" />} onClick={load}>Re-check</Button>
          <Button variant="primary" onClick={onClose}>Close</Button>
        </>
      }
    >
        <div id="supabase-setup-container" className="space-y-3 text-xs">
          <div className="p-3 rounded-md bg-neutral-50 border border-neutral-200 space-y-1.5">
            <div>{status?.message || '…'}</div>
          </div>
          <div className="p-3 rounded-md bg-success-50 border border-success-200 text-success-900 flex gap-2">
            <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
            <p>
              Every account only sees the data it is allowed to: coaches see only their own classes and syllabus, enforced by
              database Row Level Security. The connection is configured by the server administrator.
            </p>
          </div>
        </div>
    </Modal>
  );
};

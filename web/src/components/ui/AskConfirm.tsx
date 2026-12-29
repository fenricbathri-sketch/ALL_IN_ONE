import React, { useCallback, useEffect, useState } from 'react';
import { ConfirmDialog } from './Modal';

interface Question {
  title: string;
  message: React.ReactNode;
  confirmLabel?: string;
  danger?: boolean;
}
type Asked = Question & { answer: (yes: boolean) => void };

let show: ((q: Asked) => void) | null = null;

/** A yes / no question in the app's own box, in place of the browser's window.confirm (which always shows the page behind). */
export const askConfirm = (q: Question) => new Promise<boolean>((answer) => (show ? show({ ...q, answer }) : answer(false)));

/** Drawn once, in the app shell. */
export const AskConfirmHost: React.FC = () => {
  const [asked, setAsked] = useState<Asked | null>(null);
  useEffect(() => {
    show = setAsked;
    return () => {
      show = null;
    };
  }, []);
  const done = useCallback(
    (yes: boolean) => {
      asked?.answer(yes);
      setAsked(null);
    },
    [asked]
  );
  const no = useCallback(() => done(false), [done]);
  return <ConfirmDialog open={Boolean(asked)} title={asked?.title || ''} message={asked?.message} confirmLabel={asked?.confirmLabel} danger={asked?.danger} onConfirm={() => done(true)} onClose={no} />;
};

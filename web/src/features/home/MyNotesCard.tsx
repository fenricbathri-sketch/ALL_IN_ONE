/**
 * "My notes" (owner request 2026-12-12): the signed-in person's ONE private plain-text note on their home dashboard.
 * Only they can ever read it (the server reads and saves it as them; see server/routes/notes.ts).
 *  - Autosave, no Save button: 1 s after typing stops, when the box loses focus, and when the page is hidden or closed
 *    (a keepalive request). "Saving…" / "Saved" / "Not saved, retrying".
 *  - Two devices: a version number. If the note changed elsewhere, the text typed here is kept (it is the newer edit)
 *    and the other text is shown to copy — neither is lost silently.
 *  - Plain text only, at most 20,000 characters. Loaded once; never polled. Nothing is kept in the browser's storage.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Copy, NotebookPen, Trash2 } from 'lucide-react';
import { Alert, Button, Card, CardHeader, ConfirmDialog, Skeleton, Textarea, cx } from '../../components/ui';
import { ApiError, apiFetch, apiKeepalive } from '../../lib/api';
import { cleanNote, NOTE_MAX_CHARS, NOTE_SAVE_DELAY_MS, noteLength } from '../../../shared/privateNotes';

type Status = 'idle' | 'saving' | 'saved' | 'retrying' | 'error';
interface SaveAnswer { conflict: boolean; body?: string; version: number; updated_at: string | null }

/** Keeps at most the allowed number of characters (counted as the database counts them). */
const fit = (text: string) => (noteLength(text) > NOTE_MAX_CHARS ? [...text].slice(0, NOTE_MAX_CHARS).join('') : text);

export const MyNotesCard: React.FC<{ className?: string }> = ({ className }) => {
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [text, setText] = useState('');
  const [status, setStatus] = useState<Status>('idle');
  const [error, setError] = useState('');
  const [other, setOther] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [copied, setCopied] = useState(false);

  const textRef = useRef('');
  const version = useRef(0);
  const saved = useRef(''); // the text the server holds at `version`
  const inflight = useRef(false);
  const again = useRef(false);
  const timer = useRef<number | undefined>(undefined);
  const retryIn = useRef(3_000);

  const load = useCallback(() => {
    setLoadError('');
    apiFetch<{ body: string; version: number }>('/api/notes/me')
      .then((r) => {
        version.current = r.version;
        saved.current = r.body;
        textRef.current = r.body;
        setText(r.body);
        setLoaded(true);
      })
      .catch((e) => setLoadError(e.message));
  }, []);
  useEffect(load, [load]);

  const save = useCallback(async () => {
    window.clearTimeout(timer.current);
    if (!loaded) return;
    if (inflight.current) {
      again.current = true;
      return;
    }
    const body = textRef.current;
    if (body === saved.current) {
      setStatus((s) => (s === 'idle' ? s : 'saved'));
      return;
    }
    inflight.current = true;
    setStatus('saving');
    setError('');
    try {
      const r = await apiFetch<SaveAnswer>('/api/notes/me', { method: 'PUT', body: { body, version: version.current } });
      version.current = r.version;
      if (r.conflict) {
        saved.current = r.body ?? '';
        // our own keepalive save already got there: nothing to show
        if ((r.body ?? '') !== body) setOther(r.body ?? '');
        again.current = true; // keep the text typed here: save it on top of the newer version
      } else {
        saved.current = body;
        setStatus('saved');
      }
      retryIn.current = 3_000;
    } catch (e) {
      if (e instanceof ApiError && e.status === 400) {
        setStatus('error');
        setError(e.message);
      } else {
        setStatus('retrying');
        timer.current = window.setTimeout(() => void save(), retryIn.current);
        retryIn.current = Math.min(retryIn.current * 2, 30_000);
      }
    } finally {
      inflight.current = false;
    }
    if (again.current) {
      again.current = false;
      void save();
    }
  }, [loaded]);

  const onChange = (value: string) => {
    const next = fit(cleanNote(value));
    textRef.current = next;
    setText(next);
    setStatus('saving');
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void save(), NOTE_SAVE_DELAY_MS);
  };

  // Hidden or closing: send what is not saved yet, without waiting for an answer
  useEffect(() => {
    const flush = () => {
      if (!loaded || textRef.current === saved.current) return;
      window.clearTimeout(timer.current);
      if (!apiKeepalive('/api/notes/me', 'PUT', { body: textRef.current, version: version.current })) void save();
    };
    // back again: confirm the keepalive save (if it got there, the server already holds this text and the check is quiet)
    const onVisibility = () => (document.visibilityState === 'hidden' ? flush() : textRef.current !== saved.current && void save());
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', flush);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', flush);
      flush(); // another page of the app
      window.clearTimeout(timer.current);
    };
  }, [loaded, save]);

  const clear = async () => {
    setClearing(true);
    window.clearTimeout(timer.current);
    try {
      const r = await apiFetch<SaveAnswer>('/api/notes/me', { method: 'PUT', body: { clear: true } });
      version.current = r.version;
      saved.current = '';
      textRef.current = '';
      setText('');
      setStatus('saved');
      setConfirmClear(false);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setClearing(false);
    }
  };

  const copyOther = async () => {
    try {
      await navigator.clipboard.writeText(other || '');
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2_000);
    } catch {
      /* the text stays selectable in the box */
    }
  };

  const statusText = { idle: '', saving: 'Saving…', saved: 'Saved', retrying: 'Not saved, retrying', error: 'Not saved' }[status];
  const count = noteLength(text);

  return (
    <Card className={className}>
      <CardHeader
        icon={<NotebookPen className="w-4 h-4" />}
        title="My notes"
        subtitle="Only you can see this note."
        action={
          <span
            role="status"
            aria-live="polite"
            className={cx('text-xs', status === 'retrying' || status === 'error' ? 'text-danger-700 font-medium' : 'text-fg-muted')}
          >
            {statusText}
          </span>
        }
      />
      {loadError ? (
        <Alert tone="danger">
          {loadError} <Button size="sm" className="ml-2" onClick={load}>Try again</Button>
        </Alert>
      ) : !loaded ? (
        <Skeleton lines={4} />
      ) : (
        <>
          <label htmlFor="my-notes" className="sr-only">My notes</label>
          <Textarea
            id="my-notes"
            rows={8}
            value={text}
            spellCheck
            placeholder="Write anything you want to remember. It saves by itself."
            onChange={(e) => onChange(e.target.value)}
            onBlur={() => void save()}
            onKeyDown={(e) => {
              // there is no Save to press: Ctrl+S saves now instead of opening the browser's "save page"
              if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
                e.preventDefault();
                void save();
              }
            }}
            className="font-[inherit] leading-relaxed resize-y min-h-40"
          />
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <span className={cx('text-xs tabular-nums', count >= NOTE_MAX_CHARS ? 'text-danger-700' : 'text-fg-muted')}>
              {count.toLocaleString()} / {NOTE_MAX_CHARS.toLocaleString()} characters
            </span>
            <Button size="sm" variant="ghost" icon={<Trash2 className="w-4 h-4" />} disabled={!text} onClick={() => setConfirmClear(true)}>
              Clear note
            </Button>
          </div>
          {error && <Alert tone="danger" className="mt-2">{error}</Alert>}
          {other !== null && (
            <Alert tone="warning" className="mt-3">
              <p className="font-medium">This note was changed on another device.</p>
              <p className="mt-0.5">Your text here is kept. The other text is below. Copy anything you need from it.</p>
              <Textarea readOnly rows={4} value={other} aria-label="The note from the other device" className="mt-2 bg-surface" />
              <div className="mt-2 flex gap-2">
                <Button size="sm" icon={<Copy className="w-4 h-4" />} onClick={copyOther}>{copied ? 'Copied' : 'Copy it'}</Button>
                <Button size="sm" variant="ghost" onClick={() => setOther(null)}>Done</Button>
              </div>
            </Alert>
          )}
        </>
      )}
      <ConfirmDialog
        open={confirmClear}
        title="Clear your note?"
        message="Everything in My notes is removed. This cannot be undone."
        confirmLabel="Clear note"
        busy={clearing}
        onConfirm={clear}
        onClose={() => setConfirmClear(false)}
      />
    </Card>
  );
};

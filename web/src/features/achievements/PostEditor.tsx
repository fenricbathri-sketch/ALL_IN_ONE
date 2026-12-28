/**
 * Write or change an academy achievement. Saving sends the text first, then the picture (with its progress); each answer
 * brings the new version, so a failed picture can be sent again without losing or repeating the text.
 */
import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ImagePlus, Trash2 } from 'lucide-react';
import { Alert, Button, Drawer, Field, Input, ProgressBar, Select, Textarea, Toggle } from '../../components/ui';
import { PersonPicker } from '../../components/people/PersonPicker';
import type { PersonOption } from '../people/api';
import { ApiError, apiFetch } from '../../lib/api';
import { apiUpload } from '../../lib/apiUpload';
import { preparePhoto, type PreparedPhoto } from '../../lib/photoPrep';
import { academyToday, zoneLabel } from '../../../shared/zone';
import { PostPreview } from './PostPreview';
import { CATEGORIES, draftBody, draftErrors, draftOf, emptyDraft, LIMITS, permissionAskedAgain, type Audience, type Category, type Draft, type Errors, type Focus, type Post } from './postForm';

const API = '/api/academy-achievements';
const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));
const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? '';

export const PermissionTick: React.FC<{ checked: boolean; onChange: (v: boolean) => void; error?: string }> = ({ checked, onChange, error }) => {
  const id = useId();
  return (
    <div className="rounded-md border border-border bg-surface-muted p-3">
      <label htmlFor={id} className="flex items-start gap-2 text-sm text-fg cursor-pointer">
        <input id={id} type="checkbox" className="mt-0.5 w-4 h-4" checked={checked} onChange={(e) => onChange(e.target.checked)} />
        <span>The parents of every child named or shown in this post agreed that it is published.</span>
      </label>
      <p className={error ? 'text-xs text-danger-700 mt-1' : 'text-xs text-fg-muted mt-1'} role={error ? 'alert' : undefined}>
        {error || 'Your name and the time are recorded with the post.'}
      </p>
    </div>
  );
};

export const PostEditor: React.FC<{
  post: Post | null;
  canAcademy: boolean;
  maxBytes: number;
  onSaved: (p: Post) => void;
  /** Saved, and now to be published */
  onPublish: (p: Post) => void;
  onClose: () => void;
}> = ({ post, canAcademy, maxBytes, onSaved, onPublish, onClose }) => {
  const [saved, setSaved] = useState<Post | null>(post);
  const [newId] = useState(() => crypto.randomUUID());
  const [d, setD] = useState<Draft>(() => (post ? draftOf(post) : emptyDraft(canAcademy)));
  const [names, setNames] = useState<Record<string, string>>(() => Object.fromEntries((post?.students ?? []).map((s) => [s.id, s.name])));
  /** undefined: as saved; null: taken off; a photo: to be sent */
  const [photo, setPhoto] = useState<PreparedPhoto | null | undefined>(undefined);
  const [permission, setPermission] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<'' | 'photo' | 'save' | 'publish'>('');
  const [progress, setProgress] = useState<number | null>(null);
  const [leaving, setLeaving] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const stop = useRef<AbortController | null>(null);
  useEffect(() => () => stop.current?.abort(), []);

  const set = (x: Partial<Draft>) => {
    setD((o) => ({ ...o, ...x }));
    setErrors((e) => Object.fromEntries(Object.entries(e).filter(([k]) => !(k in x))) as Errors);
  };
  const body = useMemo(() => draftBody(d, saved), [d, saved]);
  const first = useRef(JSON.stringify(d));
  const dirty = photo !== undefined || (saved ? Boolean(body) : JSON.stringify(d) !== first.current);
  const picture = photo ? photo.dataUrl : photo === null ? null : saved?.image_url ?? null;
  const hasPicture = photo ? true : photo === null ? false : Boolean(saved?.has_image);
  const people = hasPicture || d.student_ids.length > 0;
  const askAgain = people && permissionAskedAgain(d, saved, Boolean(photo));
  const published = saved?.status === 'published';

  const pick = async (f: File | undefined) => {
    if (!f) return;
    setBusy('photo');
    setError('');
    try {
      setPhoto(await preparePhoto(f, maxBytes));
      setPermission(false);
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy('');
      if (file.current) file.current.value = '';   // the same file can be chosen again
    }
  };

  const save = async (then: 'save' | 'publish') => {
    const found = draftErrors(d);
    if (published && askAgain && !permission) found.permission = 'Needed: families can already see this post.';
    setErrors(found);
    if (Object.keys(found).length) return setError('Check the marked fields.');
    setBusy(then);
    setError('');
    let now = saved;
    try {
      if (body || !now) {
        const fields = { ...body, ...(askAgain && permission ? { permission: true } : {}) };
        const r = now
          ? await apiFetch<{ post: Post }>(`${API}/${now.id}`, { method: 'PATCH', body: { ...fields, version: now.version } })
          : await apiFetch<{ post: Post }>(API, { method: 'POST', body: { ...fields, id: newId } });
        now = r.post;
        setSaved(now);
        onSaved(now);
      }
      if (photo) {
        stop.current = new AbortController();
        setProgress(0);
        const r = await apiUpload<{ post: Post }>(`${API}/${now.id}/image`, { version: now.version, image: photo.dataUrl, permission }, setProgress, stop.current.signal);
        now = r.post;
      } else if (photo === null && now.has_image) {
        now = (await apiFetch<{ post: Post }>(`${API}/${now.id}/image`, { method: 'DELETE', body: { version: now.version } })).post;
      } else if (askAgain && permission && !now.permission_at) {
        now = (await apiFetch<{ post: Post }>(`${API}/${now.id}`, { method: 'PATCH', body: { version: now.version, permission: true } })).post;
      }
      setSaved(now);
      setPhoto(undefined);
      onSaved(now);
      if (then === 'publish') onPublish(now);
      else onClose();
    } catch (e) {
      if (e instanceof ApiError && e.code === 'aborted') return;
      const changed = e instanceof ApiError && e.code === 'changed';
      setError(changed ? 'Somebody else changed this achievement meanwhile. Close it and open it again; copy your text first.'
        : now && now !== saved ? `The text is saved, but not the picture: ${errText(e)}` : errText(e));
    } finally {
      setBusy('');
      setProgress(null);
    }
  };
  const close = () => {
    if (busy === 'save' || busy === 'publish') return;
    if (dirty && !leaving) return setLeaving(true);
    onClose();
  };

  const preview = {
    title: d.title, summary: d.summary, details: d.details, category: d.category, achieved_on: d.achieved_on, image: picture, image_focus: d.image_focus,
    students: d.show_students ? d.student_ids.map((id) => firstName(names[id] ?? '')).filter(Boolean) : [],
  };
  const count = (s: string, max: number) => `${[...s.trim()].length} of ${max}`;

  return (
    <Drawer open onClose={close} size="lg" title={saved ? 'Change achievement' : 'New achievement'}
      description={published ? 'Families can already see this post: a saved change shows in the app at once.' : 'A draft is seen by staff only, until you publish it.'}
      footer={leaving ? (
        <>
          <p className="text-sm text-fg mr-auto self-center" role="alert">Your changes are not saved.</p>
          <Button onClick={() => setLeaving(false)}>Keep editing</Button>
          <Button variant="danger" onClick={onClose}>Close without saving</Button>
        </>
      ) : (
        <>
          <Button onClick={close} disabled={busy === 'save' || busy === 'publish'}>Cancel</Button>
          <Button variant={published ? 'primary' : 'secondary'} loading={busy === 'save'} disabled={Boolean(busy) || !dirty && !(askAgain && permission)} onClick={() => void save('save')}>
            {published ? 'Save changes' : 'Save draft'}
          </Button>
          {!published && <Button variant="primary" loading={busy === 'publish'} disabled={Boolean(busy)} onClick={() => void save('publish')}>Save and publish…</Button>}
        </>
      )}>
      <div className="space-y-4">
        {error && <Alert tone="danger">{error}</Alert>}
        {saved?.system_note && <Alert tone="warning">{saved.system_note}</Alert>}
        <Field label="Title" htmlFor="post-title" required error={errors.title} hint={count(d.title, LIMITS.title)}>
          <Input id="post-title" value={d.title} maxLength={LIMITS.title * 2} invalid={Boolean(errors.title)} placeholder="Enter what was achieved" onChange={(e) => set({ title: e.target.value })} />
        </Field>
        <div className="grid sm:grid-cols-2 gap-4">
          <Field label="Category" htmlFor="post-category" required error={errors.category}>
            <Select id="post-category" value={d.category} invalid={Boolean(errors.category)} onChange={(e) => set({ category: e.target.value as Category })}>
              <option value="" disabled>Choose a category</option>
              {Object.entries(CATEGORIES).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
            </Select>
          </Field>
          <Field label="Date of the achievement" htmlFor="post-date" required error={errors.achieved_on}>
            <Input id="post-date" type="date" value={d.achieved_on} max={academyToday()} invalid={Boolean(errors.achieved_on)} onChange={(e) => set({ achieved_on: e.target.value })} />
          </Field>
        </div>
        <Field label="Short description" htmlFor="post-summary" error={errors.summary} hint={`Shown on the card. ${count(d.summary, LIMITS.summary)}`}>
          <Textarea id="post-summary" rows={2} value={d.summary} onChange={(e) => set({ summary: e.target.value })} />
        </Field>
        <Field label="Full text" htmlFor="post-details" error={errors.details} hint={`Shown when a family opens the post. ${count(d.details, LIMITS.details)}`}>
          <Textarea id="post-details" rows={6} value={d.details} onChange={(e) => set({ details: e.target.value })} />
        </Field>

        <div className="space-y-2">
          <p className="text-xs font-medium text-fg">Picture</p>
          <input ref={file} type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" className="sr-only" tabIndex={-1} aria-label="Photo file" onChange={(e) => void pick(e.target.files?.[0])} />
          <div className="flex flex-wrap items-center gap-2">
            <Button icon={<ImagePlus className="w-4 h-4" />} loading={busy === 'photo'} disabled={Boolean(busy)} onClick={() => file.current?.click()}>
              {hasPicture ? 'Change the picture' : 'Choose a picture'}
            </Button>
            {hasPicture && (
              <Button variant="ghost" icon={<Trash2 className="w-4 h-4" />} disabled={Boolean(busy)} onClick={() => setPhoto(saved?.has_image ? null : undefined)}>Remove it</Button>
            )}
            {photo && <span className="text-xs text-fg-muted">{photo.width} x {photo.height}, {Math.round(photo.bytes / 1024)} KB</span>}
          </div>
          <p className="text-xs text-fg-muted">JPEG, PNG or WebP. It is made smaller here before it is sent. Without a picture the app shows a drawing.</p>
          {hasPicture && (
            <Field label="Part of the picture on the card" htmlFor="post-focus" className="max-w-xs">
              <Select id="post-focus" value={d.image_focus} onChange={(e) => set({ image_focus: e.target.value as Focus })}>
                <option value="top">Top</option>
                <option value="center">Middle</option>
                <option value="bottom">Bottom</option>
              </Select>
            </Field>
          )}
          {progress !== null && (
            <div role="status" aria-label="Upload" className="space-y-1">
              <ProgressBar value={progress} max={1} label="Upload" />
              <p className="text-xs text-fg-muted">{progress < 1 ? `Sending the picture: ${Math.round(progress * 100)}%` : 'Checking and storing the picture…'}</p>
            </div>
          )}
        </div>

        <Field label="Who sees it" htmlFor="post-audience" hint={canAcademy ? undefined : 'Only a Super Admin can post for the whole academy.'}>
          <Select id="post-audience" value={d.audience} onChange={(e) => set({ audience: e.target.value as Audience })}>
            {(canAcademy || d.audience === 'academy') && <option value="academy">Every family of the academy</option>}
            <option value="students">Only the families of the linked students</option>
          </Select>
        </Field>
        <Field label="Linked students" htmlFor="post-students" required={d.audience === 'students'} error={errors.student_ids} hint="Optional, unless only their families see it.">
          <PersonPicker id="post-students" kind="student" multiple status="all" value={d.student_ids} invalid={Boolean(errors.student_ids)} placeholder="Search a student"
            onChange={(ids: string[], found: PersonOption[]) => {
              setNames((n) => ({ ...n, ...Object.fromEntries(found.map((p) => [p.id, p.full_name])) }));
              set({ student_ids: ids });
            }} />
        </Field>
        {d.student_ids.length > 0 && (
          <Toggle checked={d.show_students} onChange={(v) => set({ show_students: v })} label="Show their first names" description="Every family who sees the post reads them. Off: the names stay with the staff." />
        )}
        {people && (askAgain
          ? <PermissionTick checked={permission} onChange={(v) => { setPermission(v); setErrors((e) => ({ ...e, permission: undefined })); }} error={errors.permission} />
          : <p className="text-xs text-fg-muted">The parents' permission is confirmed for this post.</p>)}

        <div className="grid sm:grid-cols-2 gap-4">
          <Field label="Show from" htmlFor="post-from" error={errors.publish_at} hint={`Empty: as soon as it is published. ${zoneLabel()} time.`}>
            <Input id="post-from" type="datetime-local" value={d.publish_at} onChange={(e) => set({ publish_at: e.target.value })} />
          </Field>
          <Field label="Show until" htmlFor="post-until" error={errors.expire_at} hint="Empty: no end.">
            <Input id="post-until" type="datetime-local" value={d.expire_at} invalid={Boolean(errors.expire_at)} onChange={(e) => set({ expire_at: e.target.value })} />
          </Field>
        </div>
        <Toggle checked={d.pinned} onChange={(v) => set({ pinned: v })} label="Pin it to the top" description="Pinned posts come before all others." />
        <div className="pt-4 border-t border-border"><PostPreview post={preview} /></div>
      </div>
    </Drawer>
  );
};

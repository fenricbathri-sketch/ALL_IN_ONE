/**
 * Academy achievements (docs/features/16_family_app.md §6): the posts families see on the app's
 * Home. Not Records → Achievements, which keeps each student's results and evidence behind its PIN.
 *
 * Calls: the list (30 a page); a change redraws its own row from its answer; the list loads again when the shared refresh
 * check sees a new audit line. The server and the database decide who may see and change what.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Award, EyeOff, Pencil, Pin, PinOff, Plus, Send, Trash2 } from 'lucide-react';
import { Alert, Badge, Button, Card, ConfirmDialog, EmptyState, Modal, PageHeader, RefreshButton, Skeleton, Tabs, toast } from '../../components/ui';
import { ApiError, apiFetch } from '../../lib/api';
import { didNotArrive } from '../../lib/reads';
import { useLiveVersion } from '../../lib/useLiveVersion';
import { zoned } from '../../../shared/zone';
import { PermissionTick, PostEditor } from './PostEditor';
import { PostPicture, PostPreview } from './PostPreview';
import { audienceText, CATEGORIES, needsPermission, neighbour, plainDay, STATE, swapped, type Post, type PostList, type PostState } from './postForm';

const API = '/api/academy-achievements';
const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));
const when = (iso: string) => zoned(iso, { dateStyle: 'medium', timeStyle: 'short' });
type Tab = 'all' | PostState;
const TABS: { id: Tab; label: string }[] = [{ id: 'all', label: 'All' }, ...(['live', 'scheduled', 'draft', 'unpublished', 'expired'] as const).map((id) => ({ id, label: id === 'draft' ? 'Drafts' : STATE[id].label }))];

export const AcademyAchievementsPage: React.FC = () => {
  const [tab, setTab] = useState<Tab>('all');
  const [list, setList] = useState<PostList | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [more, setMore] = useState(false);
  const [editing, setEditing] = useState<{ post: Post | null } | null>(null);
  const [publishing, setPublishing] = useState<Post | null>(null);
  const [asking, setAsking] = useState<{ post: Post; what: 'delete' | 'unpublish' } | null>(null);
  const run = useRef(0);
  const shown = useRef(0);
  shown.current = list?.items.length ?? 0;

  const page = useCallback((cursor: string | null) => {
    const q = new URLSearchParams({ ...(tab !== 'all' ? { state: tab } : {}), ...(cursor ? { cursor } : {}) }).toString();
    return apiFetch<PostList>(`${API}${q ? `?${q}` : ''}`);
  }, [tab]);
  const load = useCallback(async () => {
    const mine = ++run.current;
    setError('');
    try {
      let r = await page(null);
      // as many as were on the screen, so a refresh never takes the opened pages away
      while (r.next_cursor && r.items.length < shown.current && run.current === mine) {
        const next = await page(r.next_cursor);
        r = { ...next, items: [...r.items, ...next.items] };
      }
      if (run.current === mine) setList(r);
    } catch (e) {
      if (run.current === mine) setError(didNotArrive(e) ? `${errText(e)} What you see may be out of date.` : errText(e));
    }
  }, [page]);
  useEffect(() => {
    shown.current = 0;
    setList(null);
    void load();
  }, [load]);
  useLiveVersion(() => void load(), ['audit']);

  const loadMore = async () => {
    if (!list?.next_cursor || more) return;
    const mine = run.current;
    setMore(true);
    try {
      const r = await page(list.next_cursor);
      if (run.current === mine) setList((l) => l && { ...r, items: [...l.items, ...r.items.filter((x) => !l.items.some((y) => y.id === x.id))] });
    } catch (e) {
      setError(errText(e));
    } finally {
      setMore(false);
    }
  };
  /** The answer of a change in its row; the live check loads the list again (its place, another tab). */
  const put = (p: Post) => setList((l) => l && { ...l, items: l.items.some((x) => x.id === p.id) ? l.items.map((x) => (x.id === p.id ? p : x)) : tab === 'all' || tab === p.state ? [p, ...l.items] : l.items });

  const act = async (key: string, fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(key);
    setError('');
    try {
      await fn();
    } catch (e) {
      setError(errText(e));
      if (e instanceof ApiError && (e.code === 'changed' || e.status === 404)) void load();
    } finally {
      setBusy('');
    }
  };
  const open = (p: Post) => act(`${p.id}:edit`, async () => setEditing({ post: (await apiFetch<{ post: Post }>(`${API}/${p.id}`)).post }));
  const askPublish = (p: Post) => act(`${p.id}:publish`, async () => setPublishing((await apiFetch<{ post: Post }>(`${API}/${p.id}`)).post));
  const pin = (p: Post) => act(`${p.id}:pin`, async () => put((await apiFetch<{ post: Post }>(`${API}/${p.id}`, { method: 'PATCH', body: { version: p.version, pinned: !p.pinned } })).post));
  const move = (p: Post, dir: -1 | 1) => {
    const other = list && neighbour(list.items, p.id, dir);
    if (!other) return;
    void act(`${p.id}:move`, async () => {
      await apiFetch(`${API}/order`, { method: 'POST', body: { ids: dir < 0 ? [p.id, other.id] : [other.id, p.id] } });
      setList((l) => l && { ...l, items: swapped(l.items, p.id, other.id) });
    });
  };
  const confirmed = () => asking && act(`${asking.post.id}:${asking.what}`, async () => {
    const { post, what } = asking;
    setAsking(null);
    if (what === 'delete') {
      await apiFetch(`${API}/${post.id}`, { method: 'DELETE', body: { version: post.version } });
      setList((l) => l && { ...l, items: l.items.filter((x) => x.id !== post.id) });
      toast.show('Achievement deleted.');
    } else {
      put((await apiFetch<{ post: Post }>(`${API}/${post.id}/status`, { method: 'POST', body: { version: post.version, action: 'unpublish' } })).post);
      toast.show('Taken down. Families no longer see it.');
    }
  });

  const items = list?.items ?? [];
  return (
    <>
      <PageHeader
        title="Academy achievements"
        icon={<Award className="w-5 h-5" />}
        description="What families see on the Home screen of the app: wins, milestones and awards."
        actions={
          <>
            <Button size="md" variant="primary" icon={<Plus className="w-4 h-4" />} disabled={!list} onClick={() => setEditing({ post: null })}>New achievement</Button>
            <RefreshButton size="md" />
          </>
        }
      />
      <Tabs<Tab> value={tab} onChange={setTab} tabs={TABS} />
      {error && (
        <Alert tone="danger" className="mb-3">
          {error} <button type="button" className="underline font-medium" onClick={() => void load()}>Try again</button>
        </Alert>
      )}
      {!list ? (
        !error && <Card><Skeleton lines={6} /></Card>
      ) : items.length === 0 ? (
        <Card>
          <EmptyState icon={<Award className="w-5 h-5" />} title={tab === 'all' ? 'No achievements yet' : 'Nothing here'}
            message={tab === 'all' ? 'Post the first one: a tournament win, an award, a milestone of the academy.' : 'No achievement is in this state.'}
            action={tab === 'all' ? <Button variant="primary" onClick={() => setEditing({ post: null })}>New achievement</Button> : undefined} />
        </Card>
      ) : (
        <>
          <ul className="space-y-3" aria-label="Achievements">
            {items.map((p) => (
              <li key={p.id}>
                <Card>
                  <div className="flex flex-col sm:flex-row gap-4">
                    <PostPicture src={p.image_url} category={p.category} focus={p.image_focus} className="rounded-md w-full sm:w-44 shrink-0 self-start" />
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <p className="font-medium text-fg break-words min-w-0">{p.title}</p>
                        <div className="flex gap-1.5">
                          {p.pinned && <Badge><Pin className="w-3 h-3" aria-hidden /> Pinned</Badge>}
                          <Badge tone={STATE[p.state].tone}>{STATE[p.state].label}</Badge>
                        </div>
                      </div>
                      <p className="text-xs text-fg-muted">{CATEGORIES[p.category]} · {plainDay(p.achieved_on)} · {audienceText(p)}</p>
                      {p.summary && <p className="text-sm text-fg-muted break-words line-clamp-2">{p.summary}</p>}
                      {(p.state === 'scheduled' || p.expire_at) && (
                        <p className="text-xs text-fg-muted">
                          {[p.state === 'scheduled' && p.publish_at && `Shows from ${when(p.publish_at)}`, p.expire_at && `${p.state === 'expired' ? 'Ended' : 'Shows until'} ${when(p.expire_at)}`].filter(Boolean).join(' · ')}
                        </p>
                      )}
                      {p.system_note && <Alert tone="warning">{p.system_note}</Alert>}
                      {p.can_edit ? (
                        <div className="flex flex-wrap gap-2 pt-2">
                          <Button size="sm" icon={<Pencil className="w-3.5 h-3.5" />} loading={busy === `${p.id}:edit`} disabled={Boolean(busy)} onClick={() => void open(p)}>Edit</Button>
                          {p.status === 'published'
                            ? <Button size="sm" icon={<EyeOff className="w-3.5 h-3.5" />} loading={busy === `${p.id}:unpublish`} disabled={Boolean(busy)} onClick={() => setAsking({ post: p, what: 'unpublish' })}>Take down</Button>
                            : <Button size="sm" variant="success" icon={<Send className="w-3.5 h-3.5" />} loading={busy === `${p.id}:publish`} disabled={Boolean(busy)} onClick={() => void askPublish(p)}>Publish…</Button>}
                          <Button size="sm" variant="ghost" icon={p.pinned ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />} loading={busy === `${p.id}:pin`} disabled={Boolean(busy)} onClick={() => void pin(p)}>
                            {p.pinned ? 'Unpin' : 'Pin'}
                          </Button>
                          <Button size="sm" variant="ghost" aria-label={`Move up: ${p.title}`} title="Move up" icon={<ArrowUp className="w-3.5 h-3.5" />} disabled={Boolean(busy) || !neighbour(items, p.id, -1)} onClick={() => move(p, -1)} />
                          <Button size="sm" variant="ghost" aria-label={`Move down: ${p.title}`} title="Move down" icon={<ArrowDown className="w-3.5 h-3.5" />} disabled={Boolean(busy) || !neighbour(items, p.id, 1)} onClick={() => move(p, 1)} />
                          <Button size="sm" variant="ghost" icon={<Trash2 className="w-3.5 h-3.5" />} loading={busy === `${p.id}:delete`} disabled={Boolean(busy)} onClick={() => setAsking({ post: p, what: 'delete' })}>Delete</Button>
                        </div>
                      ) : (
                        <p className="text-xs text-fg-muted">Only a Super Admin can change this one.</p>
                      )}
                    </div>
                  </div>
                </Card>
              </li>
            ))}
          </ul>
          {list.next_cursor && <div className="mt-4 text-center"><Button loading={more} onClick={() => void loadMore()}>Show more</Button></div>}
        </>
      )}
      {editing && list && (
        <PostEditor post={editing.post} canAcademy={list.can_academy} maxBytes={list.image_max_bytes} onSaved={put} onClose={() => setEditing(null)}
          onPublish={(p) => { setEditing(null); setPublishing(p); }} />
      )}
      {publishing && <PublishDialog post={publishing} onClose={() => setPublishing(null)} onDone={(p) => { put(p); setPublishing(null); toast.show(p.state === 'scheduled' ? `Families see it from ${when(p.publish_at!)}.` : 'Published. Families see it in the app.'); }} />}
      <ConfirmDialog open={Boolean(asking)} title={asking?.what === 'delete' ? 'Delete this achievement?' : 'Take it down?'}
        message={asking?.what === 'delete' ? `"${asking.post.title}" and its picture are deleted for good. This cannot be undone.` : `Families no longer see "${asking?.post.title ?? ''}". You can publish it again.`}
        confirmLabel={asking?.what === 'delete' ? 'Delete' : 'Take down'} danger={asking?.what === 'delete'} onConfirm={() => void confirmed()} onClose={() => setAsking(null)} />
    </>
  );
};

/** The last look before families see it: the preview, who sees it, and the parents' permission. */
const PublishDialog: React.FC<{ post: Post; onDone: (p: Post) => void; onClose: () => void }> = ({ post, onDone, onClose }) => {
  const ask = needsPermission(post) && !post.permission_at;
  const [permission, setPermission] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const publish = async () => {
    setBusy(true);
    setError('');
    try {
      onDone((await apiFetch<{ post: Post }>(`${API}/${post.id}/status`, { method: 'POST', body: { version: post.version, action: 'publish', permission } })).post);
    } catch (e) {
      setError(errText(e));
      setBusy(false);
    }
  };
  const later = post.publish_at && Date.parse(post.publish_at) > Date.now() ? post.publish_at : null;
  return (
    <Modal open onClose={onClose} title="Publish this achievement?" description={`Seen by: ${audienceText(post)}. ${later ? `From ${when(later)}.` : 'At once.'}`}
      footer={
        <>
          <Button onClick={onClose}>Not yet</Button>
          <Button variant="success" loading={busy} disabled={ask && !permission} onClick={() => void publish()}>Publish</Button>
        </>
      }>
      <div className="space-y-4">
        {error && <Alert tone="danger">{error}</Alert>}
        <PostPreview post={{ title: post.title, summary: post.summary, details: post.details ?? '', category: post.category, achieved_on: post.achieved_on, image: post.image_url, image_focus: post.image_focus,
          students: post.show_students ? post.students.map((s) => s.name.trim().split(/\s+/)[0]) : [] }} />
        {ask && <PermissionTick checked={permission} onChange={setPermission} />}
      </div>
    </Modal>
  );
};

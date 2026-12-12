/**
 * Dashboard links (owner request 2026-12-12): the link icons on every role's home dashboard, and the editor (Admins and
 * Super Admins) used both in Settings → Dashboard links and from the pencil on the icon row.
 */
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { BookOpen, CalendarDays, FileText, Globe, Link2, MessageCircle, Pencil, Trophy, Video } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { Alert, Button, Card, Drawer, Field, Input, Skeleton, cx, toast } from '../../components/ui';
import { apiFetch } from '../../lib/api';
import { useAuth } from '../../app/AuthContext';
import {
  DashboardLink, ICON_LABEL, LINK_ICONS, LINK_LABEL_MAX, LINK_SLOTS, LinkIcon, LinkSlot, linkLabelProblem, linkUrlProblem, safeHref, SLOT_DEFAULTS,
} from '../../../shared/dashboardLinks';

export const LINK_ICON: Record<LinkIcon, LucideIcon> = {
  globe: Globe, video: Video, link: Link2, calendar: CalendarDays, book: BookOpen, chat: MessageCircle, trophy: Trophy, document: FileText,
};

const CHANGED = 'cm:dashboard-links-changed';
const fetchLinks = () => apiFetch<{ links: DashboardLink[] }>('/api/dashboard-links').then((r) => r.links);

function useLinks() {
  const [links, setLinks] = useState<DashboardLink[] | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(() => {
    fetchLinks().then((l) => { setLinks(l); setError(''); }).catch((e) => setError(e.message));
  }, []);
  useEffect(() => {
    load();
    window.addEventListener(CHANGED, load);
    return () => window.removeEventListener(CHANGED, load);
  }, [load]);
  return { links, error, load };
}

const PILL = 'inline-flex items-center gap-2 rounded-full border border-border bg-surface text-sm font-medium text-fg shadow-sm';

/** How much width the row may use: its share of the page header (beside the title), or the whole line on a phone. */
function roomFor(nav: HTMLElement): number {
  const holder = nav.parentElement;
  if (!holder || !getComputedStyle(holder).display.includes('flex')) return nav.clientWidth;
  const row = holder.parentElement;
  const max = getComputedStyle(holder).maxWidth;
  let room = row ? (max.endsWith('%') ? (row.clientWidth * parseFloat(max)) / 100 : row.clientWidth) : holder.clientWidth;
  const gap = parseFloat(getComputedStyle(holder).columnGap) || 0;
  for (const el of Array.from(holder.children)) if (el !== nav) room -= (el as HTMLElement).offsetWidth + gap;
  return room;
}

/**
 * The link icons at the top right of the home page. Each shows its name beside the icon when all of them fit on one
 * line; otherwise icons only (the name stays as the tooltip and the screen-reader name). Nothing at all for a coach
 * when no link is set.
 */
export const DashboardLinksRow: React.FC<{ className?: string }> = ({ className }) => {
  const { isStaff } = useAuth();
  const { links } = useLinks();
  const [editing, setEditing] = useState(false);
  const [compact, setCompact] = useState(true);
  const navRef = useRef<HTMLElement>(null);
  const fullRef = useRef<HTMLDivElement>(null);
  const editRef = useRef<HTMLSpanElement>(null);
  const shown = (links || []).filter((l) => safeHref(l.url));
  const shape = shown.map((l) => `${l.icon}:${l.label}`).join('|');

  useLayoutEffect(() => {
    const nav = navRef.current, full = fullRef.current;
    if (!nav || !full || !shape) return;
    const decide = () => {
      const pencil = editRef.current ? editRef.current.offsetWidth + 8 : 0;
      setCompact(full.scrollWidth + pencil > roomFor(nav) + 0.5);
    };
    decide();
    const ro = new ResizeObserver(decide);
    ro.observe(nav.parentElement?.parentElement || nav.parentElement || nav);
    ro.observe(full);
    return () => ro.disconnect();
  }, [shape]);

  if (!links || (!shown.length && !isStaff)) return null;
  return (
    <nav ref={navRef} aria-label="Links" className={cx('flex flex-wrap items-center justify-end gap-2', className)}>
      {shown.map((l) => {
        const Icon = LINK_ICON[l.icon] || Link2;
        return (
          <a
            key={l.slot}
            href={safeHref(l.url)!}
            target="_blank"
            rel="noopener noreferrer"
            title={`${l.label} (opens in a new tab)`}
            aria-label={`${l.label} (opens in a new tab)`}
            className={cx(PILL, compact ? 'p-2' : 'px-3 py-1.5', 'hover:bg-surface-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-focus')}
          >
            <Icon className="w-4 h-4 shrink-0 text-primary-600" aria-hidden />
            {!compact && <span className="max-w-[10rem] truncate">{l.label}</span>}
          </a>
        );
      })}
      {isStaff && (
        <span ref={editRef} className="inline-flex">
          <Button size="sm" variant="ghost" icon={<Pencil className="w-3.5 h-3.5" />} onClick={() => setEditing(true)} aria-label="Edit the dashboard links">
            {shown.length ? '' : 'Add links'}
          </Button>
        </span>
      )}
      {/* the same links with their names, never seen: its width says whether the names fit */}
      <div ref={fullRef} aria-hidden className="fixed left-0 top-0 invisible pointer-events-none flex gap-2 whitespace-nowrap">
        {shown.map((l) => {
          const Icon = LINK_ICON[l.icon] || Link2;
          return (
            <span key={l.slot} className={cx(PILL, 'px-3 py-1.5')}>
              <Icon className="w-4 h-4 shrink-0" />
              <span className="max-w-[10rem] truncate">{l.label}</span>
            </span>
          );
        })}
      </div>
      <Drawer open={editing} onClose={() => setEditing(false)} size="lg" title="Dashboard links" description="Up to 4 links every role sees on the home page.">
        <DashboardLinksEditor />
      </Drawer>
    </nav>
  );
};

/** The four slots, each with label, link, icon, Save and Remove. */
export const DashboardLinksEditor: React.FC = () => {
  const { links, error, load } = useLinks();
  if (error) return <Alert tone="danger">{error} <Button size="sm" className="ml-2" onClick={load}>Try again</Button></Alert>;
  if (!links) return <Skeleton lines={6} />;
  return (
    <div className="space-y-3">
      <p className="text-sm text-fg-muted">An icon shows on everyone's home page only when its link is set. Links open in a new tab. Only https:// links.</p>
      {LINK_SLOTS.map((slot) => (
        <SlotForm key={`${slot}:${links.find((l) => l.slot === slot)?.updated_at || ''}`} slot={slot} link={links.find((l) => l.slot === slot) || null} />
      ))}
    </div>
  );
};

const SlotForm: React.FC<{ slot: LinkSlot; link: DashboardLink | null }> = ({ slot, link }) => {
  const [label, setLabel] = useState(link?.label ?? SLOT_DEFAULTS[slot].label);
  const [url, setUrl] = useState(link?.url ?? '');
  const [icon, setIcon] = useState<LinkIcon>(link?.icon ?? SLOT_DEFAULTS[slot].icon);
  const [busy, setBusy] = useState<'save' | 'remove' | null>(null);
  const [touched, setTouched] = useState(false);
  const [error, setError] = useState('');
  const labelProblem = touched ? linkLabelProblem(label) : null;
  const urlProblem = touched ? linkUrlProblem(url) : null;
  const dirty = !link || label.trim() !== link.label || url.trim() !== link.url || icon !== link.icon;

  const changed = () => window.dispatchEvent(new Event(CHANGED));
  const save = async () => {
    setTouched(true);
    if (linkLabelProblem(label) || linkUrlProblem(url)) return;
    setBusy('save');
    setError('');
    try {
      await apiFetch(`/api/dashboard-links/${slot}`, { method: 'PUT', body: { label: label.trim(), url: url.trim(), icon } });
      toast.show(`Link ${slot} saved`, { tone: 'success' });
      changed();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  const remove = async () => {
    setBusy('remove');
    setError('');
    try {
      await apiFetch(`/api/dashboard-links/${slot}`, { method: 'DELETE' });
      toast.show(`Link ${slot} removed`, { tone: 'success' });
      changed();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-fg">Link {slot}{slot > 2 ? ' (spare)' : ''}</h3>
        <span className="text-xs text-fg-muted">{link ? 'Shown on the home page' : 'Not set: no icon'}</span>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Label" htmlFor={`link-${slot}-label`} error={labelProblem} hint={`1 to ${LINK_LABEL_MAX} characters`}>
          <Input id={`link-${slot}-label`} value={label} maxLength={LINK_LABEL_MAX} placeholder="Enter a short label" invalid={Boolean(labelProblem)}
            onChange={(e) => setLabel(e.target.value)} />
        </Field>
        <Field label="Link" htmlFor={`link-${slot}-url`} error={urlProblem}>
          <Input id={`link-${slot}-url`} type="url" inputMode="url" value={url} placeholder="https://" invalid={Boolean(urlProblem)}
            onChange={(e) => setUrl(e.target.value)} onBlur={() => url && setTouched(true)} />
        </Field>
      </div>
      <fieldset>
        <legend className="text-xs font-medium text-fg mb-1">Icon</legend>
        <div className="flex flex-wrap gap-1.5">
          {LINK_ICONS.map((i) => {
            const Icon = LINK_ICON[i];
            return (
              <button
                key={i}
                type="button"
                aria-pressed={icon === i}
                aria-label={ICON_LABEL[i]}
                title={ICON_LABEL[i]}
                onClick={() => setIcon(i)}
                className={cx(
                  'inline-flex h-9 w-9 items-center justify-center rounded-md border cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-focus',
                  icon === i ? 'bg-primary border-primary text-on-primary' : 'bg-surface border-border text-fg hover:bg-surface-muted'
                )}
              >
                <Icon className="w-4 h-4" aria-hidden />
              </button>
            );
          })}
        </div>
      </fieldset>
      {error && <Alert tone="danger">{error}</Alert>}
      <div className="flex flex-wrap justify-end gap-2">
        {link && <Button size="sm" variant="ghost" loading={busy === 'remove'} disabled={busy !== null} onClick={remove}>Remove</Button>}
        <Button size="sm" variant="primary" loading={busy === 'save'} disabled={busy !== null || !dirty} onClick={save}>Save</Button>
      </div>
    </Card>
  );
};

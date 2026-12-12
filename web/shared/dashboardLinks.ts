/**
 * Dashboard links (owner request 2026-12-12): up to 4 link icons on every role's home dashboard. The same rules in the
 * page, the server and the database (public.dashboard_links' checks and dashboard_link_set).
 */
export const LINK_SLOTS = [1, 2, 3, 4] as const;
export type LinkSlot = (typeof LINK_SLOTS)[number];
export const LINK_ICONS = ['globe', 'video', 'link', 'calendar', 'book', 'chat', 'trophy', 'document'] as const;
export type LinkIcon = (typeof LINK_ICONS)[number];
export const LINK_LABEL_MAX = 30;
export const LINK_URL_MAX = 2048;

export interface DashboardLink {
  slot: LinkSlot;
  label: string;
  url: string;
  icon: LinkIcon;
  updated_at?: string | null;
}

/** What each slot suggests when it is empty. */
export const SLOT_DEFAULTS: Record<LinkSlot, { label: string; icon: LinkIcon }> = {
  1: { label: 'Academy site', icon: 'globe' },
  2: { label: 'Meeting link', icon: 'video' },
  3: { label: '', icon: 'link' },
  4: { label: '', icon: 'link' },
};

export const ICON_LABEL: Record<LinkIcon, string> = {
  globe: 'Globe', video: 'Video', link: 'Link', calendar: 'Calendar', book: 'Book', chat: 'Chat', trophy: 'Trophy', document: 'Document',
};

export const isSlot = (n: unknown): n is LinkSlot => typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= 4;
export const isIcon = (s: unknown): s is LinkIcon => typeof s === 'string' && (LINK_ICONS as readonly string[]).includes(s);

/** null when the link is fine; otherwise what is wrong. https:// only — never javascript:, http:, data: or the like. */
export function linkUrlProblem(raw: unknown): string | null {
  const url = typeof raw === 'string' ? raw.trim() : '';
  if (!url) return 'Enter the link.';
  if (url.length > LINK_URL_MAX) return `The link can be at most ${LINK_URL_MAX} characters.`;
  if (!/^https:\/\//i.test(url) || /[\s<>"\u0000-\u001F\u007F]/.test(url)) return 'The link must start with https://';
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return 'That is not a valid link.';
  }
  if (u.protocol !== 'https:' || !u.hostname) return 'The link must start with https://';
  if (!/^https:\/\//.test(url)) return 'Write https:// in small letters.';
  return null;
}

export function linkLabelProblem(raw: unknown): string | null {
  const label = typeof raw === 'string' ? raw.trim() : '';
  if (!label) return 'Enter a label.';
  if ([...label].length > LINK_LABEL_MAX) return `The label can be at most ${LINK_LABEL_MAX} characters.`;
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001F\u007F]/.test(label)) return 'The label cannot hold control characters.';
  return null;
}

/** Only ever render a link the rules accept (a stored bad value is never turned into an href). */
export const safeHref = (url: string): string | null => (linkUrlProblem(url) === null ? url.trim() : null);

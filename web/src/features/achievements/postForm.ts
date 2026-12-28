/**
 * Academy achievements, the pure rules of the staff's screen (docs/features/16_family_app.md §6): what a post
 * holds, the checks (the database's own limits, tested against the migration in server/lib/postForm.test.ts) and what a
 * save sends (only what changed). The server and the database decide everything again.
 */
import { academyMinutes, academyToday, academyZone, dayStart } from '../../../shared/zone';

export const CATEGORIES = {
  tournament_winner: 'Tournament winner',
  student_achievement: 'Student achievement',
  academy_milestone: 'Academy milestone',
  championship: 'Championship',
  international_recognition: 'International recognition',
  coach_achievement: 'Coach achievement',
  special_recognition: 'Special recognition',
} as const;
export type Category = keyof typeof CATEGORIES;
export type Audience = 'academy' | 'students';
export type Focus = 'top' | 'center' | 'bottom';
export type PostState = 'draft' | 'scheduled' | 'live' | 'expired' | 'unpublished';

/** A post as GET /api/academy-achievements lists it (`details` only from GET …/:id and the answers to a change). */
export interface Post {
  id: string;
  title: string;
  summary: string;
  details?: string;
  category: Category;
  achieved_on: string;
  audience: Audience;
  show_students: boolean;
  state: PostState;
  status: 'draft' | 'published' | 'unpublished';
  publish_at: string | null;
  expire_at: string | null;
  pinned: boolean;
  image_focus: Focus;
  has_image: boolean;
  image_url: string | null;
  permission_at: string | null;
  system_note: string | null;
  version: number;
  updated_at: string;
  updated_by: string | null;
  can_edit: boolean;
  students: { id: string; name: string; in_bin: boolean }[];
}
export interface PostList {
  items: Post[];
  next_cursor: string | null;
  can_academy: boolean;
  image_max_bytes: number;
}

export interface Draft {
  title: string;
  summary: string;
  details: string;
  category: Category | '';
  achieved_on: string;
  audience: Audience;
  student_ids: string[];
  show_students: boolean;
  pinned: boolean;
  image_focus: Focus;
  /** 'YYYY-MM-DDTHH:MM' on the academy's clock; '' = not set */
  publish_at: string;
  expire_at: string;
}

export const LIMITS = { titleMin: 3, title: 100, summary: 200, details: 4000, students: 30 };

export const STATE: Record<PostState, { label: string; tone: 'neutral' | 'primary' | 'success' | 'warning' }> = {
  draft: { label: 'Draft', tone: 'neutral' },
  scheduled: { label: 'Scheduled', tone: 'primary' },
  live: { label: 'Live', tone: 'success' },
  expired: { label: 'Ended', tone: 'neutral' },
  unpublished: { label: 'Taken down', tone: 'warning' },
};

/** An instant as the academy's clock shows it, for <input type="datetime-local">. */
export function toLocal(iso: string | null, zone: string = academyZone()): string {
  if (!iso) return '';
  const at = new Date(iso);
  const m = academyMinutes(at, zone);
  return `${academyToday(at, zone)}T${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}
/** The other way round, whatever the browser's own time zone is (also over a change of the clock). */
export function fromLocal(local: string, zone: string = academyZone()): string | null {
  const x = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})/.exec(local);
  if (!x) return null;
  const minutes = Number(x[2]) * 60 + Number(x[3]);
  const at = new Date(dayStart(x[1], zone).getTime() + minutes * 60_000);
  const off = academyToday(at, zone) === x[1] ? minutes - academyMinutes(at, zone) : 0;
  return new Date(at.getTime() + off * 60_000).toISOString();
}

export const emptyDraft = (canAcademy: boolean): Draft => ({
  title: '', summary: '', details: '', category: '', achieved_on: academyToday(), audience: canAcademy ? 'academy' : 'students',
  student_ids: [], show_students: false, pinned: false, image_focus: 'center',
  publish_at: '', expire_at: '',
});
export const draftOf = (p: Post): Draft => ({
  title: p.title, summary: p.summary, details: p.details ?? '', category: p.category, achieved_on: p.achieved_on, audience: p.audience,
  student_ids: p.students.map((s) => s.id), show_students: p.show_students, pinned: p.pinned,
  image_focus: p.image_focus, publish_at: toLocal(p.publish_at), expire_at: toLocal(p.expire_at),
});

const len = (s: string) => [...s].length;   // characters as the database counts them
export type Errors = Partial<Record<keyof Draft | 'permission', string>>;

export function draftErrors(d: Draft, now: Date = new Date()): Errors {
  const e: Errors = {};
  const t = len(d.title.trim());
  if (t < LIMITS.titleMin || t > LIMITS.title) e.title = `Between ${LIMITS.titleMin} and ${LIMITS.title} characters.`;
  if (len(d.summary.trim()) > LIMITS.summary) e.summary = `Up to ${LIMITS.summary} characters.`;
  if (len(d.details.trim()) > LIMITS.details) e.details = `Up to ${LIMITS.details} characters.`;
  if (!d.category) e.category = 'Choose a category.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.achieved_on) || d.achieved_on > academyToday(now) || d.achieved_on < '1950-01-01') e.achieved_on = 'Today or earlier.';
  if (d.audience === 'students' && !d.student_ids.length) e.student_ids = 'Choose at least one student.';
  if (d.student_ids.length > LIMITS.students) e.student_ids = `At most ${LIMITS.students} students.`;
  if (d.publish_at && d.expire_at && d.expire_at <= d.publish_at) e.expire_at = 'The end must be after the start.';
  return e;
}

const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));

/** What a save sends: everything for a new post, else only what changed (null: nothing). */
export function draftBody(d: Draft, was: Post | null): Record<string, unknown> | null {
  const old = was && draftOf(was);
  const out: Record<string, unknown> = {};
  for (const k of ['title', 'summary', 'details'] as const) if (!old || d[k].trim() !== old[k]) out[k] = d[k].trim();
  for (const k of ['category', 'achieved_on', 'audience', 'show_students', 'pinned', 'image_focus'] as const) if (!old || d[k] !== old[k]) out[k] = d[k];
  for (const k of ['publish_at', 'expire_at'] as const) if (!old || d[k] !== old[k]) out[k] = fromLocal(d[k]);
  if (!old || !sameSet(d.student_ids, old.student_ids)) out.student_ids = d.student_ids;
  return Object.keys(out).length ? out : null;
}

/** A picture or a linked student needs the parents' permission before families can see the post. */
export const needsPermission = (x: { has_image: boolean; students: unknown[] }) => x.has_image || x.students.length > 0;
/** The permission of before no longer covers what is on the screen: another child, first names switched on, a new picture. */
export function permissionAskedAgain(d: Draft, was: Post | null, newPicture: boolean): boolean {
  if (!was?.permission_at) return newPicture || d.student_ids.length > 0 || Boolean(was?.has_image);
  const before = was.students.map((s) => s.id);
  return newPicture || d.student_ids.some((x) => !before.includes(x)) || (d.show_students && !was.show_students && d.student_ids.length > 0);
}

export const audienceText = (p: Pick<Post, 'audience' | 'students'>): string =>
  p.audience === 'academy' ? 'Whole academy'
    : p.students.length === 1 ? '1 student' : p.students.length ? `${p.students.length} students` : 'No student any more';

export const plainDay = (ymd: string) =>
  new Date(`${ymd}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

/** The post to swap places with, one step up or down; null at the edge, and across the pinned ones (they stay on top). */
export function neighbour(items: Post[], id: string, dir: -1 | 1): Post | null {
  const i = items.findIndex((p) => p.id === id);
  const next = items[i + dir];
  return i >= 0 && next && next.pinned === items[i].pinned && next.can_edit && items[i].can_edit ? next : null;
}
export function swapped(items: Post[], a: string, b: string): Post[] {
  const i = items.findIndex((p) => p.id === a), j = items.findIndex((p) => p.id === b);
  if (i < 0 || j < 0) return items;
  const out = [...items];
  [out[i], out[j]] = [out[j], out[i]];
  return out;
}

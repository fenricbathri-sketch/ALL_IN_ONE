/**
 * The family app's staff screens (docs/features/16_family_app.md §2): the
 * answers' types and the form checks. The checks are the database's own (migration 20261231254000_family_app.sql:
 * the tables' checks and family_staff_settings_set), so staff read a sentence instead of a constraint name; the
 * database still decides. Tested in server/lib/familyForm.test.ts.
 */

export interface FamilyChild {
  student_id: string;
  name: string;
  student_code: string | null;
  status: string;
}
export interface Guardian {
  relation: string;
  name: string;
  phone?: string;
  email?: string;
}
export interface FamilyCode {
  hint: string;
  expires_at: string;
  uses: number;
  max_uses: number;
}
/** One family as GET /api/family-app lists it, and as every change answers with it. */
export interface FamilyCard {
  id: string;
  display_name: string;
  signin_email: string | null;
  status: 'active' | 'disabled';
  disabled_reason: string | null;
  created_at: string;
  children: FamilyChild[];
  guardians: Guardian[];
  code: FamilyCode | null;
  devices: number;
  deletion_requested: boolean;
  /** the open "delete my account" request (null: none) */
  deletion?: { requested_at: string; due_at: string | null; reason: string | null } | null;
}
/** A request from the public web form (GET /api/family-app/web-deletions, Super Admin). */
export interface WebDeletion {
  id: string;
  requester_name: string;
  student_name: string | null;
  contact: string;
  message: string | null;
  status: 'open' | 'done' | 'rejected';
  created_at: string;
  handled_at: string | null;
  handled_note: string | null;
}
export interface FamilyListSettings {
  enabled: boolean;
  otp_mode: 'when_email' | 'off';
  code_days: number;
  code_max_uses: number;
}
export interface FamilyList {
  settings: FamilyListSettings;
  families: FamilyCard[];
}

export const LINK_KEYS = ['website', 'instagram', 'facebook', 'youtube', 'linkedin', 'privacy_policy'] as const;
export const COLOUR_KEYS = ['primary', 'primary_dark', 'accent', 'accent_light', 'canvas', 'surface'] as const;
export type LinkKey = (typeof LINK_KEYS)[number];
export type ColourKey = (typeof COLOUR_KEYS)[number];
export const LINK_LABELS: Record<LinkKey, string> = {
  website: 'Website', instagram: 'Instagram', facebook: 'Facebook', youtube: 'YouTube', linkedin: 'LinkedIn', privacy_policy: 'Privacy policy',
};
export const COLOUR_LABELS: Record<ColourKey, string> = {
  primary: 'Main colour', primary_dark: 'Main colour, dark', accent: 'Accent', accent_light: 'Accent, light', canvas: 'Background', surface: 'Cards',
};

/** GET /api/family-app/settings (Super Admin): the whole form. */
export interface FamilyAppSettings extends FamilyListSettings {
  consent_version: string;
  consent_text: string | null;
  city: string | null;
  quote_text: string | null;
  quote_author: string | null;
  links: Partial<Record<LinkKey, string>>;
  theme: Partial<Record<ColourKey, string>>;
  updated_at: string | null;
}

// ── the database's rules ─────────────────────────────────────────────────────────────────────────────────────────────
export const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
export const PHONE = /^\+?[0-9 ()-]{6,20}$/;
export const LINK = /^https:\/\/[^\s]+$/;
export const COLOUR = /^#[0-9A-Fa-f]{6}$/;
export const CONSENT_VERSION = /^[A-Za-z0-9._-]{1,20}$/;
export const MAX_STUDENTS = 8;
export const MAX_GUARDIANS = 4;

const len = (s: string) => [...s].length;

// ── a family ─────────────────────────────────────────────────────────────────────────────────────────────────────────
export interface GuardianDraft {
  relation: string;
  name: string;
  phone: string;
  email: string;
}
export interface FamilyDraft {
  display_name: string;
  signin_email: string;
  guardians: GuardianDraft[];
  student_ids: string[];
}

export const emptyGuardian = (): GuardianDraft => ({ relation: 'Parent', name: '', phone: '', email: '' });
export const draftOf = (f: FamilyCard | null): FamilyDraft => ({
  display_name: f?.display_name ?? '',
  signin_email: f?.signin_email ?? '',
  guardians: (f?.guardians ?? []).map((g) => ({ relation: g.relation, name: g.name, phone: g.phone ?? '', email: g.email ?? '' })),
  student_ids: (f?.children ?? []).map((c) => c.student_id),
});

const typed = (g: GuardianDraft) => [g.name, g.phone, g.email].some((v) => v.trim() !== '');

/** The guardians to send: rows with nothing typed are left out (the relation alone is no guardian). */
export function cleanGuardians(rows: GuardianDraft[]): Guardian[] {
  return rows.filter(typed).map((g) => {
    const out: Guardian = { relation: g.relation.trim() || 'Parent', name: g.name.trim() };
    if (g.phone.trim()) out.phone = g.phone.trim();
    if (g.email.trim()) out.email = g.email.trim().toLowerCase();
    return out;
  });
}

/** Field → sentence. Keys: display_name, signin_email, students, guardians, guardian.<row>.<field>. */
export function familyErrors(d: FamilyDraft, withStudents: boolean): Record<string, string> {
  const e: Record<string, string> = {};
  const name = d.display_name.trim();
  if (!name || len(name) > 80) e.display_name = 'Give the family a name (up to 80 characters).';
  const mail = d.signin_email.trim();
  if (mail && (len(mail) > 254 || !EMAIL.test(mail))) e.signin_email = 'This is not an e-mail address.';
  if (withStudents && (d.student_ids.length < 1 || d.student_ids.length > MAX_STUDENTS)) e.students = `Choose one to ${MAX_STUDENTS} students.`;
  const rows = d.guardians;
  if (rows.filter(typed).length > MAX_GUARDIANS) e.guardians = `A family has at most ${MAX_GUARDIANS} guardians.`;
  rows.forEach((g, i) => {
    if (!typed(g)) return;
    const relation = g.relation.trim();
    if (len(relation) > 40) e[`guardian.${i}.relation`] = 'Up to 40 characters.';
    const n = g.name.trim();
    if (!n) e[`guardian.${i}.name`] = 'Enter the guardian\'s name.';
    else if (len(n) > 80) e[`guardian.${i}.name`] = 'Up to 80 characters.';
    if (g.phone.trim() && !PHONE.test(g.phone.trim())) e[`guardian.${i}.phone`] = 'Digits, spaces, ( ) and - only, 6 to 20, with + in front if you like.';
    const gm = g.email.trim();
    if (gm && (len(gm) > 254 || !EMAIL.test(gm))) e[`guardian.${i}.email`] = 'This is not an e-mail address.';
  });
  return e;
}

/** A new family's body for POST /api/family-app/families. */
export const createBody = (d: FamilyDraft) => ({
  display_name: d.display_name.trim(),
  signin_email: d.signin_email.trim() || null,
  student_ids: d.student_ids,
  guardians: cleanGuardians(d.guardians),
});

/** PATCH /api/family-app/families/:id: only what changed (null: nothing). An empty e-mail clears it. */
export function familyPatch(f: FamilyCard, d: FamilyDraft): Record<string, unknown> | null {
  const out: Record<string, unknown> = {};
  if (d.display_name.trim() !== f.display_name) out.display_name = d.display_name.trim();
  if (d.signin_email.trim().toLowerCase() !== (f.signin_email ?? '')) out.signin_email = d.signin_email.trim();
  const next = cleanGuardians(d.guardians);
  const was = f.guardians.map((g) => ({ relation: g.relation, name: g.name, ...(g.phone ? { phone: g.phone } : {}), ...(g.email ? { email: g.email } : {}) }));
  if (JSON.stringify(next) !== JSON.stringify(was)) out.guardians = next;
  return Object.keys(out).length ? out : null;
}

// ── the app's settings ───────────────────────────────────────────────────────────────────────────────────────────────
export interface SettingsDraft {
  enabled: boolean;
  otp_mode: 'when_email' | 'off';
  code_days: string;
  code_max_uses: string;
  consent_version: string;
  consent_text: string;
  city: string;
  quote_text: string;
  quote_author: string;
  links: Record<LinkKey, string>;
  theme: Record<ColourKey, string>;
}

export const settingsDraftOf = (s: FamilyAppSettings): SettingsDraft => ({
  enabled: s.enabled,
  otp_mode: s.otp_mode,
  code_days: String(s.code_days),
  code_max_uses: String(s.code_max_uses),
  consent_version: s.consent_version,
  consent_text: s.consent_text ?? '',
  city: s.city ?? '',
  quote_text: s.quote_text ?? '',
  quote_author: s.quote_author ?? '',
  links: Object.fromEntries(LINK_KEYS.map((k) => [k, s.links?.[k] ?? ''])) as Record<LinkKey, string>,
  theme: Object.fromEntries(COLOUR_KEYS.map((k) => [k, s.theme?.[k] ?? ''])) as Record<ColourKey, string>,
});

const whole = (v: string, min: number, max: number) => /^\d+$/.test(v.trim()) && Number(v) >= min && Number(v) <= max;

/** Field → sentence. Keys: the setting's own, links.<key>, theme.<key>. */
export function settingsErrors(d: SettingsDraft): Record<string, string> {
  const e: Record<string, string> = {};
  if (!whole(d.code_days, 1, 365)) e.code_days = 'A whole number of days, 1 to 365.';
  if (!whole(d.code_max_uses, 1, 100)) e.code_max_uses = 'A whole number, 1 to 100.';
  if (!CONSENT_VERSION.test(d.consent_version.trim())) e.consent_version = 'Up to 20 letters, digits, dots, dashes or underscores, e.g. 2027-01.';
  const ct = d.consent_text.trim();
  if (ct && (len(ct) < 20 || len(ct) > 2000)) e.consent_text = 'Between 20 and 2,000 characters, or empty for the standard text.';
  if (len(d.city.trim()) > 80) e.city = 'Up to 80 characters.';
  if (len(d.quote_text.trim()) > 200) e.quote_text = 'Up to 200 characters.';
  if (len(d.quote_author.trim()) > 80) e.quote_author = 'Up to 80 characters.';
  for (const k of LINK_KEYS) {
    const v = d.links[k].trim();
    if (v && (!LINK.test(v) || len(v) > 300)) e[`links.${k}`] = 'An https:// address (up to 300 characters).';
  }
  for (const k of COLOUR_KEYS) {
    const v = d.theme[k].trim();
    if (v && !COLOUR.test(v)) e[`theme.${k}`] = 'A colour as #RRGGBB, e.g. #1F6FEB.';
  }
  return e;
}

const filled = <K extends string>(m: Record<K, string>, keys: readonly K[]) =>
  Object.fromEntries(keys.filter((k) => m[k].trim()).map((k) => [k, m[k].trim()])) as Partial<Record<K, string>>;
const same = (a: object, b: object) => JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort());

/** PUT /api/family-app/settings: only what changed (null: nothing). Links and colours go as whole sets. */
export function settingsPatch(s: FamilyAppSettings, d: SettingsDraft): Record<string, unknown> | null {
  const out: Record<string, unknown> = {};
  if (d.enabled !== s.enabled) out.enabled = d.enabled;
  if (d.otp_mode !== s.otp_mode) out.otp_mode = d.otp_mode;
  if (Number(d.code_days) !== s.code_days) out.code_days = Number(d.code_days);
  if (Number(d.code_max_uses) !== s.code_max_uses) out.code_max_uses = Number(d.code_max_uses);
  if (d.consent_version.trim() !== s.consent_version) out.consent_version = d.consent_version.trim();
  for (const k of ['consent_text', 'city', 'quote_text', 'quote_author'] as const) {
    if (d[k].trim() !== (s[k] ?? '')) out[k] = d[k].trim();
  }
  const links = filled(d.links, LINK_KEYS);
  if (!same(links, s.links ?? {})) out.links = links;
  const theme = filled(d.theme, COLOUR_KEYS);
  if (!same(theme, s.theme ?? {})) out.theme = theme;
  return Object.keys(out).length ? out : null;
}

// ── leave notices and messages ───────────────────────────────────────────────────────────────────────────────────────
/** A leave notice as GET /api/family-notices lists it. */
export interface FamilyNotice {
  id: string;
  kind: 'single_day' | 'short_break';
  from_date: string;
  to_date: string;
  note: string;
  status: 'sent' | 'seen' | 'accepted' | 'declined';
  staff_reply: string | null;
  created_at: string;
  handled_at: string | null;
  student_id: string;
  student_name: string;
  student_code: string | null;
  student_status: string;
  family: string;
}
export type NoticeAction = 'seen' | 'accept' | 'decline';

const plainDay = (ymd: string) => new Date(`${ymd}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
/** "25 Dec 2026", or "25 Dec 2026 to 28 Dec 2026 (4 days)": the academy's days, whatever the browser's time zone. */
export function noticeDates(n: Pick<FamilyNotice, 'from_date' | 'to_date'>): string {
  if (n.from_date === n.to_date) return plainDay(n.from_date);
  const days = Math.round((Date.parse(n.to_date) - Date.parse(n.from_date)) / 86_400_000) + 1;
  return `${plainDay(n.from_date)} to ${plainDay(n.to_date)} (${days} days)`;
}

/** The answered notice in its place (it stays on screen with its answer until the list loads again). */
export const withAnswer = (list: FamilyNotice[], id: string, status: FamilyNotice['status'], reply: string | null): FamilyNotice[] =>
  list.map((n) => (n.id === id ? { ...n, status, staff_reply: reply } : n));

/** A message to the families: the database's own rules. */
export function messageErrors(d: { title: string; body: string }): Record<string, string> {
  const e: Record<string, string> = {};
  if (len(d.title.trim()) < 3 || len(d.title.trim()) > 120) e.title = 'Between 3 and 120 characters.';
  if (!d.body.trim() || len(d.body.trim()) > 500) e.body = 'Up to 500 characters.';
  return e;
}

// ── showing a family ─────────────────────────────────────────────────────────────────────────────────────────────────
/** What the search box looks through: the family, its children and codes, its guardians. */
export const familySearchText = (f: FamilyCard) =>
  [f.display_name, f.signin_email, ...f.children.flatMap((c) => [c.name, c.student_code]), ...f.guardians.flatMap((g) => [g.name, g.phone, g.email]), f.code?.hint]
    .filter(Boolean).join(' ').toLowerCase();

/** Students already in a family (a student may be in two: parents who live apart) → the families' names. */
export function familiesByStudent(families: FamilyCard[]): Map<string, string[]> {
  const m = new Map<string, string[]>();
  for (const f of families) for (const c of f.children) m.set(c.student_id, [...(m.get(c.student_id) ?? []), f.display_name]);
  return m;
}

/** Puts a changed family's card in its place (a new one in name order); null drops it (deleted, or the caller no longer sees it). */
export function withCard(list: FamilyCard[], id: string, card: FamilyCard | null): FamilyCard[] {
  const rest = list.filter((f) => f.id !== id);
  if (!card) return rest;
  const at = list.findIndex((f) => f.id === id);
  if (at >= 0) return list.map((f) => (f.id === id ? card : f));
  return [...rest, card].sort((a, b) => a.display_name.localeCompare(b.display_name) || a.id.localeCompare(b.id));
}

// ── the student logins (the page's first list: one row per student, whichever family holds the login) ────────────────
export interface StudentPick { id: string; full_name: string; student_code?: string | null; level: number; status: string }
/** none: no family yet · deletion: asked to delete · off: turned off · no_code: needs a new code · ready: a code that works, on no device · in: on a device */
export type LoginState = 'none' | 'deletion' | 'off' | 'no_code' | 'ready' | 'in';
export interface StudentLogin { key: string; student: StudentPick; family: FamilyCard | null; state: LoginState }

export function loginState(f: FamilyCard | null): LoginState {
  if (!f) return 'none';
  if (f.deletion_requested) return 'deletion';
  if (f.status === 'disabled') return 'off';
  if (f.devices > 0) return 'in';
  return f.code ? 'ready' : 'no_code';
}

/** Every current student with their login; a student in two families (parents who live apart) has two rows. */
export function studentLogins(students: StudentPick[], families: FamilyCard[]): StudentLogin[] {
  const by = new Map<string, FamilyCard[]>();
  for (const f of families) for (const c of f.children) by.set(c.student_id, [...(by.get(c.student_id) ?? []), f]);
  return students.filter((s) => s.status === 'current').flatMap((s) => {
    const mine = by.get(s.id);
    if (!mine) return [{ key: s.id, student: s, family: null, state: 'none' as const }];
    return mine.map((f) => ({ key: `${s.id}:${f.id}`, student: s, family: f, state: loginState(f) }));
  });
}

/** A login made straight from a student's row: a family of that one student, named after them (staff can change it). */
export const loginBody = (name: string, studentId: string) =>
  ({ student_id: studentId, display_name: [...name.trim()].slice(0, 80).join('').trim() });

/** What a new code also changes: the brothers and sisters on the same login. */
export function alsoCovers(f: FamilyCard, studentId: string, show: (name: string) => string = (n) => n): string {
  return f.children.filter((c) => c.student_id !== studentId && c.status === 'current').map((c) => show(c.name)).join(', ');
}

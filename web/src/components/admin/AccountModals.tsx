import React, { useEffect, useState } from 'react';
import { X, Copy, Check, KeyRound, UserPlus, Save, GraduationCap, Shield } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { copyToClipboard } from '../../lib/reportUtils';
import { AppRole, CoachProfile, UserProfile, ROLE_LABELS } from '../../types';
import { saveCoachProfile } from '../../lib/coaches';
import { useAcademyName } from '../../lib/branding';
import { MIN_PASSWORD_LENGTH } from '../../../shared/accounts';
import { COMBO_HINTS, COMBO_LABELS, comboOf, creatableCombos, RoleCombo, ROLE_COMBOS, splitCombo } from '../../../shared/roles';
import { useAcademyConfig } from '../../features/academy/api';
import { resetCoachCache, useCoaches } from '../../features/schedule/lookups';
import { Overlay, toast, useDialogFocus } from '../ui';
import { levelCode, levelTitle } from '../../../shared/levels';
import { CoachRuleForm } from '../../features/coaches/CoachRules';
import { CoachTimes, CoachTimesSection } from '../../features/coaches/CoachTimes';
import { useAccountDetails } from '../../features/people/useAccountDetails';

const input =
  'w-full rounded-md bg-neutral-50 border border-neutral-200 px-3 py-2 text-sm text-neutral-900 focus:outline-none focus:border-primary-600 focus:bg-surface';

/**
 * The account dialogs' frame (BREAK_HANDOVER_BUILD_PROMPT Part 1.2): always inside the viewport — at most 85% of its
 * height, a fixed header, the body scrolls on its own, and <ModalActions> keeps the buttons visible at the bottom.
 */
export const ModalShell: React.FC<{ title: string; icon?: React.ReactNode; onClose: () => void; children: React.ReactNode; wide?: boolean }> = ({
  title,
  icon,
  onClose,
  children,
  wide,
}) => {
  const ref = useDialogFocus(true);
  return (
    <Overlay onClose={onClose} label={title} className="items-end sm:items-center justify-center p-0 sm:p-4">
      <div ref={ref} tabIndex={-1} className={`relative w-full ${wide ? 'max-w-4xl' : 'max-w-lg'} max-h-[85vh] flex flex-col rounded-t-xl sm:rounded-xl bg-surface border border-border shadow-lg text-fg outline-none`}>
        <div className="shrink-0 flex items-center justify-between gap-3 px-5 py-3 border-b border-border">
          <div className="flex items-center gap-2 min-w-0">
            {icon}
            <h3 className="text-base font-semibold truncate">{title}</h3>
          </div>
          <button onClick={onClose} aria-label="Close" className="p-1.5 text-fg-muted hover:text-fg rounded hover:bg-surface-muted cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain scroll-pb-20 px-5 pb-4">{children}</div>
      </div>
    </Overlay>
  );
};

/** The action row of a ModalShell form: sticks to the bottom of the scrolling body, so Save / Cancel never leave view. */
export const ModalActions: React.FC<{ children: React.ReactNode; className?: string }> = ({ children, className = '' }) => (
  <div className={`sticky -bottom-4 -mx-5 -mb-4 mt-4 px-5 py-3 bg-surface border-t border-border flex flex-wrap justify-end gap-2 ${className}`}>{children}</div>
);

/** Shows a credential once with a copy button. */
export const CredentialNotice: React.FC<{ username: string; password: string }> = ({ username, password }) => {
  const [copied, setCopied] = useState(false);
  const academy = useAcademyName();
  const text = `${academy} login\nID: ${username}\nTemporary password: ${password}\n(You will be asked to set a new password when you first sign in.)`;
  return (
    <div className="mt-4 p-3 rounded-md bg-success-50 border border-success-200 text-xs text-success-900 space-y-2">
      <p className="font-semibold">Share these login details with the user securely. The password will not be shown again.</p>
      <div className="font-mono bg-surface border border-success-200 rounded p-2">
        <div>ID: <b id="credential-username">{username}</b></div>
        <div>Password: <b id="credential-password">{password}</b></div>
      </div>
      <button
        onClick={async () => {
          if (await copyToClipboard(text)) {
            setCopied(true);
            setTimeout(() => setCopied(false), 2500);
          }
        }}
        className="px-3 py-1.5 rounded bg-success-600 hover:bg-success-700 text-on-solid font-semibold inline-flex items-center gap-1.5"
      >
        {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
        {copied ? 'Copied' : 'Copy login details'}
      </button>
    </div>
  );
};

interface UserFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved: () => void;
  /** null = create */
  editing: UserProfile | null;
  /** Roles the current admin may assign in this form (edit mode shows the role; Change role changes it). */
  allowedRoles: AppRole[];
  defaultRole: AppRole;
  /** Who is creating: a Super Admin may create all five account types, an Admin only Coach / Admin / Admin + Coach. */
  actorRole: AppRole;
  /** Editing an account that also coaches (shown as "+ Coach"). */
  editCoach?: boolean;
}

export const UserFormModal: React.FC<UserFormModalProps> = ({ isOpen, onClose, onSaved, editing, allowedRoles, defaultRole, actorRole, editCoach }) => {
  const combos = creatableCombos(actorRole);
  const firstCombo = (): RoleCombo => {
    const want = comboOf(defaultRole, defaultRole === 'coach');
    return combos.includes(want) ? want : combos[0] || 'coach';
  };
  const [form, setForm] = useState({
    full_name: '',
    username: '',
    password: '',
    contact_email: '',
    phone: '',
    availability: '',
    role: defaultRole as AppRole,
    account_status: 'active' as 'active' | 'inactive',
    is_coach: false,
    combo: 'coach' as RoleCombo,
    specialization: '',
    experience: '',
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState<{ username: string; password: string } | null>(null);
  const details = useAccountDetails({ full_name: form.full_name, contact_email: form.contact_email, phone: form.phone, availability: form.availability },
    (v) => setForm((f) => ({ ...f, ...v })), 'Save changes');
  // Part B1: the levels this coach may teach, from Settings (never a fixed list). Saving adds the coach LAST in each
  // new level's priority list (NORMAL tier) and removes them from levels taken off — one audited change each.
  const coachOptions = useCoaches();
  const startLevels = editing ? (coachOptions.find((c) => c.profile_id === editing.id)?.levels || []).map((l) => l.level) : [];
  const [levels, setLevels] = useState<number[]>([]);
  useEffect(() => {
    if (isOpen) setLevels(startLevels);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, editing?.id, coachOptions.length]);

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    setCreated(null);
    const start = { full_name: editing?.full_name || '', contact_email: editing?.contact_email || '', phone: editing?.phone || '', availability: editing?.availability || '' };
    details.start(start);
    setForm({
      ...start,
      username: editing?.username || '',
      password: '',
      role: editing?.role || defaultRole,
      account_status: editing?.account_status || 'active',
      is_coach: false,
      combo: firstCombo(),
      specialization: '',
      experience: '',
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, editing, defaultRole]);

  if (!isOpen) return null;
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm({ ...form, [k]: e.target.value });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      if (editing) {
        const { fields, seen } = details.change();
        const patch: Record<string, unknown> = { ...fields };
        if (form.role !== editing.role) patch.role = form.role;
        if (form.account_status !== editing.account_status) patch.account_status = form.account_status;
        if (Object.keys(patch).length) await apiFetch(`/api/admin/users/${editing.id}`, { method: 'PATCH', body: { ...patch, seen } });
        if (editCoach) await saveLevels(editing.id, startLevels, levels);
        onSaved();
        onClose();
      } else {
        // One of the five account types (Group G); the server and the database check who may create it
        const coach = splitCombo(form.combo).isCoach;
        const { is_coach, role, combo, specialization, experience, ...account } = form;
        const res = await apiFetch<{ temporary_password?: string; user?: { id: string } }>('/api/admin/users', {
          method: 'POST',
          body: {
            ...account,
            combo,
            password: form.password || undefined,
            ...(coach ? { specialization, experience } : {}),
          },
        });
        if (coach && res.user?.id && levels.length) await saveLevels(res.user.id, [], levels);
        onSaved();
        setCreated({ username: form.username.trim(), password: res.temporary_password || form.password });
      }
    } catch (err: any) {
      if (!details.isConflict(err)) setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const roleLabel = editing ? ROLE_LABELS[form.role] : COMBO_LABELS[form.combo];

  return (
    <ModalShell
      title={editing ? `Edit ${editing.username}` : `Create ${roleLabel} Account`}
      icon={<UserPlus className="w-4 h-4 text-primary-600" />}
      onClose={onClose}
    >
      {created ? (
        <>
          <CredentialNotice username={created.username} password={created.password} />
          <ModalActions>
            <button onClick={onClose} className="px-4 py-2 rounded-md bg-primary hover:bg-primary-hover text-on-primary text-xs font-medium">Done</button>
          </ModalActions>
        </>
      ) : (
        <form onSubmit={submit} className="mt-4 space-y-3 text-xs">
          {error && <div id="user-form-error" className="p-2.5 rounded-md bg-danger-50 border border-danger-200 text-danger-700">{error}</div>}
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-neutral-600 mb-1">Full name *</label>
              <input id="user-form-name" required value={form.full_name} onChange={set('full_name')} className={input} placeholder="Enter full name" />
            </div>
            <div>
              <label className="block font-semibold text-neutral-600 mb-1">Coach ID / Username *</label>
              <input
                id="user-form-username"
                required
                disabled={Boolean(editing)}
                value={form.username}
                onChange={set('username')}
                className={`${input} font-mono disabled:opacity-60`}
                placeholder="e.g. PAXTON01"
              />
              {!editing && <p className="mt-1 text-xs text-neutral-500">3–32 letters, numbers, . - _ (must be unique)</p>}
            </div>
          </div>
          {!editing && (
            <div>
              <label className="block font-semibold text-neutral-600 mb-1">Initial password</label>
              <input
                id="user-form-password"
                type="text"
                autoComplete="off"
                value={form.password}
                onChange={set('password')}
                className={`${input} font-mono`}
                placeholder="Leave empty to generate one"
              />
              <p className="mt-1 text-xs text-neutral-500">
                Min {MIN_PASSWORD_LENGTH} characters with a letter and a number. The user must change it at first login.
              </p>
            </div>
          )}
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-neutral-600 mb-1">Email (optional)</label>
              <input id="user-form-email" type="email" value={form.contact_email} onChange={set('contact_email')} className={input} />
            </div>
            <div>
              <label className="block font-semibold text-neutral-600 mb-1">Phone (optional)</label>
              <input id="user-form-phone" value={form.phone} onChange={set('phone')} className={input} />
            </div>
          </div>
          <div>
            <label htmlFor="user-form-availability" className="block font-semibold text-neutral-600 mb-1">Note about availability</label>
            <input id="user-form-availability" value={form.availability} onChange={set('availability')} className={input} placeholder="Enter a note (optional)" />
            <p className="mt-1 text-xs text-neutral-500">A note only. Working hours and preferred times are set with the Edit coach profile button of the coach, or by the coach on their Profile.</p>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            {editing ? (
              <div>
                <label className="block font-semibold text-neutral-600 mb-1">Account type</label>
                <div id="user-form-role" className="rounded-md bg-neutral-100 border border-neutral-200 px-3 py-2 text-sm text-neutral-700">{ROLE_LABELS[form.role]}{editCoach ? ' + Coach' : ''}</div>
                <p className="mt-1 text-xs text-neutral-500">Changed with the shield icon (Change role) in the list — Super Admins only.</p>
              </div>
            ) : (
              <div>
                <label htmlFor="user-form-combo" className="block font-semibold text-neutral-600 mb-1">Account type *</label>
                <select id="user-form-combo" value={form.combo} onChange={(e) => setForm({ ...form, combo: e.target.value as RoleCombo })} className={input}>
                  {combos.map((c) => (
                    <option key={c} value={c}>{COMBO_LABELS[c]}</option>
                  ))}
                </select>
              </div>
            )}
            <div>
              <label className="block font-semibold text-neutral-600 mb-1">Account status</label>
              <select id="user-form-status" value={form.account_status} onChange={set('account_status')} className={input}>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
          </div>
          {!editing && <p className="text-xs text-neutral-500">{COMBO_HINTS[form.combo]}</p>}
          {!editing && splitCombo(form.combo).isCoach && (
            <div className="space-y-2 p-3 rounded-md bg-primary-50/50 border border-primary-100">
              <div className="font-semibold text-neutral-700">Coach profile</div>
              {(
                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-neutral-600 mb-1">Specialisation</label>
                    <input id="user-form-specialization" value={form.specialization} onChange={set('specialization')} maxLength={200} className={input} placeholder="e.g. Openings, Endgames" />
                  </div>
                  <div>
                    <label className="block font-semibold text-neutral-600 mb-1">Experience</label>
                    <input id="user-form-experience" value={form.experience} onChange={set('experience')} maxLength={300} className={input} placeholder="e.g. 6 years, FIDE 1850" />
                  </div>
                </div>
              )}
            </div>
          )}
          {((!editing && splitCombo(form.combo).isCoach) || (editing && editCoach)) && (
            <EligibleLevels value={levels} onChange={setLevels} />
          )}
          {details.box}
          <ModalActions>
            <button type="button" onClick={onClose} className="px-4 py-2 rounded-md bg-neutral-100 hover:bg-neutral-200 font-semibold text-neutral-700">Cancel</button>
            <button id="user-form-submit" type="submit" disabled={busy || details.asking} className="px-4 py-2 rounded-md bg-primary-600 hover:bg-primary-700 disabled:opacity-50 text-on-primary font-semibold inline-flex items-center gap-1.5">
              <Save className="w-3.5 h-3.5" />
              {busy ? 'Saving…' : editing ? 'Save changes' : 'Create account'}
            </button>
          </ModalActions>
        </form>
      )}
    </ModalShell>
  );
};

/** Part B1: add the coach (last, NORMAL) to new levels and take them off removed ones; one audited change per level. */
async function saveLevels(profileId: string, before: number[], after: number[]) {
  const add = after.filter((l) => !before.includes(l)).sort((a, b) => a - b);
  const remove = before.filter((l) => !after.includes(l)).sort((a, b) => a - b);
  const failed: string[] = [];
  let flagged = 0;
  for (const [op, list] of [['add', add], ['remove', remove]] as const) {
    for (const level of list) {
      try {
        const r = await apiFetch<{ flagged?: unknown[] }>(`/api/coach-priority/${level}/op`, { method: 'POST', body: { op, profile_id: profileId } });
        flagged += r.flagged?.length || 0;
      } catch (e) {
        failed.push(`${levelCode(level)}: ${(e as Error).message}`);
      }
    }
  }
  resetCoachCache();
  if (flagged) toast.show(`${flagged} future class(es) of the removed level(s) stay with this coach and are listed in the Action Center.`, { tone: 'warning' });
  if (failed.length) toast.show(`The account was saved, but some levels were not: ${failed.join('; ')}`, { tone: 'danger', timeout: 15_000 });
}

/** The levels a coach may teach: the active levels of Settings → Academy configuration (never a fixed 1–10 list). */
const EligibleLevels: React.FC<{ value: number[]; onChange: (v: number[]) => void }> = ({ value, onChange }) => {
  const { config, error } = useAcademyConfig();
  const active = (config?.levels || []).filter((l) => l.active).sort((a, b) => a.sort_order - b.sort_order || a.number - b.number);
  return (
    <fieldset className="space-y-2 p-3 rounded-md border border-neutral-200">
      <legend className="px-1 font-semibold text-neutral-700">Eligible levels</legend>
      {error ? <p className="text-danger-700">{error}</p> : !config ? <p className="text-neutral-500">Loading levels…</p> : active.length === 0 ? (
        <p className="text-neutral-500">No active levels. Turn levels on in Settings → Academy configuration.</p>
      ) : (
        <div className="grid grid-cols-5 gap-x-3 gap-y-1.5">
          {active.map((l) => (
            <label key={l.number} title={levelTitle(l.number, l.name)} className="inline-flex items-center gap-1.5 cursor-pointer font-mono font-semibold">
              <input type="checkbox" checked={value.includes(l.number)} aria-label={levelTitle(l.number, l.name)}
                onChange={(e) => onChange(e.target.checked ? [...value, l.number] : value.filter((x) => x !== l.number))} />
              {levelCode(l.number)}
            </label>
          ))}
        </div>
      )}
      <p className="text-xs text-neutral-500">A new level puts the coach last in that level's priority list (Coaches → Coach priority). Taking a level off never moves a class.</p>
    </fieldset>
  );
};

/**
 * Add the COACH role to an existing account (creates its linked coach profile), or edit an
 * existing coach profile. The same account, login and password are kept.
 */
export const CoachProfileModal: React.FC<{
  user: UserProfile | null;
  coach: CoachProfile | null;
  onClose: () => void;
  onSaved: (created: boolean) => void;
  times: CoachTimes;
}> = ({ user, coach, onClose, onSaved, times }) => {
  const [form, setForm] = useState({ coach_status: 'active' as 'active' | 'inactive', specialization: '', experience: '', availability: '' });
  const [editingTimes, setEditingTimes] = useState(false);
  const [timesSaved, setTimesSaved] = useState('');
  useEffect(() => { setEditingTimes(false); setTimesSaved(''); }, [user?.id]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const { coach_status: status, ...boxes } = form;
  const [openedStatus, setOpenedStatus] = useState(status);   // not coach.coach_status: that follows the list, and somebody may switch it meanwhile
  const details = useAccountDetails(boxes, (v) => setForm((f) => ({ ...f, ...v })), coach ? 'Save coach profile' : 'Add Coach role');

  useEffect(() => {
    if (!user) return;
    setError('');
    const start = { specialization: coach?.specialization || '', experience: coach?.experience || '', availability: user.availability || '' };
    details.start(start);
    setForm({ coach_status: coach?.coach_status || 'active', ...start });
    setOpenedStatus(coach?.coach_status || 'active');
    // not on every reload of the list: saving the times reloads it, and that must not wipe what is typed here
  }, [user?.id, coach?.user_id]);

  if (!user) return null;
  const adding = !coach;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const { fields, seen } = details.change();
      const changed = { ...fields, ...(adding || status !== openedStatus ? { coach_status: status } : {}) };
      const res = Object.keys(changed).length ? await saveCoachProfile(user.id, { ...changed, seen }) : { created: false };
      onSaved(res.created);
      onClose();
    } catch (err: any) {
      if (!details.isConflict(err)) setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
    <ModalShell
      title={adding ? `Add Coach role — ${user.username}` : `Coach profile — ${user.username}`}
      icon={<GraduationCap className="w-4 h-4 text-primary-600" />}
      onClose={editingTimes ? () => undefined : onClose}
    >
      <form onSubmit={submit} className="mt-4 space-y-3 text-xs">
        {error && <div id="coach-form-error" className="p-2.5 rounded-md bg-danger-50 border border-danger-200 text-danger-700">{error}</div>}
        {adding && (
          <p className="text-neutral-600">
            <b>{user.full_name}</b> keeps the same login, password and <b>{ROLE_LABELS[user.role]}</b> access, and also becomes a coach.
          </p>
        )}
        <div className="grid sm:grid-cols-2 gap-3">
          <div>
            <label className="block font-semibold text-neutral-600 mb-1">Specialisation</label>
            <input id="coach-form-specialization" value={form.specialization} onChange={(e) => setForm({ ...form, specialization: e.target.value })} maxLength={200} className={input} placeholder="e.g. Openings, Endgames" />
          </div>
          <div>
            <label className="block font-semibold text-neutral-600 mb-1">Experience</label>
            <input id="coach-form-experience" value={form.experience} onChange={(e) => setForm({ ...form, experience: e.target.value })} maxLength={300} className={input} placeholder="e.g. 6 years, FIDE 1850" />
          </div>
        </div>
        {!adding && <CoachTimesSection times={times} id={user.id} saved={timesSaved} onEdit={() => { setTimesSaved(''); setEditingTimes(true); }} />}
        <div>
          <label htmlFor="coach-form-availability" className="block font-semibold text-neutral-600 mb-1">Note about availability</label>
          <input id="coach-form-availability" value={form.availability} onChange={(e) => setForm({ ...form, availability: e.target.value })} maxLength={1000} className={input} placeholder="Enter a note (optional)" />
          <p className="mt-1 text-xs text-neutral-500">{adding ? 'A note only. Once the role is added, open Edit coach profile again to set the working hours and preferred times.' : 'A note only. The scheduler uses the working hours and preferred times above.'}</p>
        </div>
        <div>
          <label className="block font-semibold text-neutral-600 mb-1">Coaching status</label>
          <select id="coach-form-status" value={form.coach_status} onChange={(e) => setForm({ ...form, coach_status: e.target.value as 'active' | 'inactive' })} className={input}>
            <option value="active">Active — can be assigned classes</option>
            <option value="inactive">Inactive — not assigned new classes</option>
          </select>
          <p className="mt-1 text-xs text-neutral-500">This only affects coaching. Login access is controlled by the account status.</p>
        </div>
        {details.box}
        <ModalActions>
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-md bg-neutral-100 hover:bg-neutral-200 font-semibold text-neutral-700">Cancel</button>
          <button id="coach-form-submit" type="submit" disabled={busy || details.asking} className="px-4 py-2 rounded-md bg-primary-600 hover:bg-primary-700 disabled:opacity-50 text-on-primary font-semibold inline-flex items-center gap-1.5">
            <Save className="w-3.5 h-3.5" />
            {busy ? 'Saving…' : adding ? 'Add Coach role' : 'Save coach profile'}
          </button>
        </ModalActions>
      </form>
    </ModalShell>
    {/* outside the form above: a form inside a form would save both */}
    {editingTimes && times.byId?.get(user.id) && (
      <CoachRuleForm
        coach={times.byId.get(user.id)!}
        onClose={() => setEditingTimes(false)}
        onSaved={(t) => { setEditingTimes(false); setTimesSaved(t); resetCoachCache(); times.reload(); }}
      />
    )}
    </>
  );
};

export const ResetPasswordModal: React.FC<{ user: UserProfile | null; onClose: () => void }> = ({ user, onClose }) => {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);

  useEffect(() => {
    setPassword('');
    setError('');
    setDone(null);
  }, [user?.id]);

  if (!user) return null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await apiFetch<{ temporary_password?: string }>(`/api/admin/users/${user.id}/reset-password`, {
        method: 'POST',
        body: { password: password || undefined },
      });
      setDone(res.temporary_password || password);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalShell title={`Reset password — ${user.username}`} icon={<KeyRound className="w-4 h-4 text-warning-600" />} onClose={onClose}>
      {done ? (
        <>
          <CredentialNotice username={user.username} password={done} />
          <ModalActions>
            <button onClick={onClose} className="px-4 py-2 rounded-md bg-primary hover:bg-primary-hover text-on-primary text-xs font-medium">Done</button>
          </ModalActions>
        </>
      ) : (
        <form onSubmit={submit} className="mt-4 space-y-3 text-xs">
          {error && <div className="p-2.5 rounded-md bg-danger-50 border border-danger-200 text-danger-700">{error}</div>}
          <p className="text-neutral-600">
            Sets a new temporary password for <b>{user.full_name}</b>. They will have to choose their own password at next sign-in.
          </p>
          <input
            id="reset-password-input"
            type="text"
            autoComplete="off"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Leave empty to generate one"
            className={`${input} font-mono`}
          />
          <ModalActions>
            <button type="button" onClick={onClose} className="px-4 py-2 rounded-md bg-neutral-100 hover:bg-neutral-200 font-semibold text-neutral-700">Cancel</button>
            <button id="reset-password-submit" type="submit" disabled={busy} className="px-4 py-2 rounded-md bg-warning-600 hover:bg-warning-700 disabled:opacity-50 text-on-warning font-semibold">
              {busy ? 'Resetting…' : 'Reset password'}
            </button>
          </ModalActions>
        </form>
      )}
    </ModalShell>
  );
};

/** What stopping someone's coaching affects, in one sentence ("" when nothing). */
export function impactText(impact?: { upcoming_classes: number; students_assigned: number }): string {
  if (!impact || (!impact.upcoming_classes && !impact.students_assigned)) return '';
  const parts = [
    impact.upcoming_classes ? `${impact.upcoming_classes} upcoming class${impact.upcoming_classes === 1 ? '' : 'es'} now need a new coach (Schedule → Action Center)` : '',
    impact.students_assigned ? `${impact.students_assigned} student${impact.students_assigned === 1 ? '' : 's'} still list them as assigned coach (Students)` : '',
  ].filter(Boolean);
  return ` ${parts.join('; ')}.`;
}

// ───────────────────────────── Change role (Super Admin only): one of the five combinations ─────────────────────────────
const LEVEL_ORDER: AppRole[] = ['coach', 'admin', 'super_admin'];

export const RoleChangeModal: React.FC<{
  user: UserProfile | null;
  /** The account's coaching is active (decides "+ Coach"). */
  coachActive: boolean;
  onClose: () => void;
  onSaved: (message: string) => void;
}> = ({ user, coachActive, onClose, onSaved }) => {
  const [combo, setCombo] = useState<RoleCombo>('coach');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const current = user ? comboOf(user.role, coachActive) : 'coach';

  useEffect(() => {
    if (user) {
      setCombo(comboOf(user.role, coachActive));
      setError('');
    }
  }, [user, coachActive]);

  if (!user) return null;
  const changed = combo !== current;
  const to = splitCombo(combo);
  const promoting = LEVEL_ORDER.indexOf(to.role) > LEVEL_ORDER.indexOf(user.role);
  const demoting = LEVEL_ORDER.indexOf(to.role) < LEVEL_ORDER.indexOf(user.role);

  const save = async () => {
    if (!changed || saving) return;
    setSaving(true);
    setError('');
    try {
      const r = await apiFetch<{ impact?: { upcoming_classes: number; students_assigned: number } }>(`/api/admin/users/${user.id}`, { method: 'PATCH', body: { combo } });
      onSaved(`${user.full_name} is now ${COMBO_LABELS[combo]}.${impactText(r.impact)}`);
      onClose();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell title={`Change role · ${user.full_name}`} icon={<Shield className="w-5 h-5 text-primary-600" />} onClose={onClose}>
      <div className="pt-4 space-y-3 text-sm">
        <p className="text-xs text-neutral-600">
          Current: <b>{COMBO_LABELS[current]}</b> · Login ID <span className="font-mono">{user.username}</span> stays the same.
        </p>
        <div className="space-y-2" role="radiogroup" aria-label="New account type">
          {ROLE_COMBOS.map((c) => (
            <label
              key={c}
              className={`flex items-start gap-2 p-2.5 rounded-md border cursor-pointer ${combo === c ? 'border-primary-500 bg-primary-50' : 'border-neutral-200 hover:bg-neutral-50'}`}
            >
              <input type="radio" name="new-role" value={c} data-role-option={c} checked={combo === c} onChange={() => setCombo(c)} className="mt-0.5" />
              <span>
                <span className="block text-sm font-semibold text-neutral-900">
                  {COMBO_LABELS[c]}
                  {c === current && <span className="ml-1 text-xs font-semibold text-neutral-500">(current)</span>}
                </span>
                <span className="block text-xs text-neutral-600">{COMBO_HINTS[c]}</span>
              </span>
            </label>
          ))}
        </div>
        {changed && (
          <div className="rounded-md bg-warning-50 border border-warning-200 px-3 py-2 text-xs text-warning-900">
            {promoting ? 'Promote' : demoting ? 'Demote' : 'Change'} <b>{user.full_name}</b> from <b>{COMBO_LABELS[current]}</b> to <b>{COMBO_LABELS[combo]}</b>?
            {' '}It takes effect immediately.
            {splitCombo(current).isCoach && !to.isCoach
              ? ' Their coaching stops: past classes and attendance stay, and their coming classes will need a new coach (Schedule → Action Center). Their password is not changed.'
              : ' Their classes, students and password are not changed.'}
            {user.role === 'admin' && user.can_approve_attendance && to.role !== 'admin' ? ' They stop being an attendance approver.' : ''}
          </div>
        )}
        {error && <div id="role-change-error" className="rounded bg-danger-50 border border-danger-200 px-3 py-2 text-xs text-danger-700">{error}</div>}
        <ModalActions>
          <button type="button" onClick={onClose} className="px-3 py-2 rounded bg-neutral-100 hover:bg-neutral-200 text-xs font-semibold">Cancel</button>
          <button
            type="button"
            id="role-change-confirm"
            disabled={!changed || saving}
            onClick={save}
            className="px-3 py-2 rounded bg-primary-600 hover:bg-primary-700 text-on-primary text-xs font-semibold disabled:opacity-50"
          >
            {saving ? 'Saving…' : 'Confirm role change'}
          </button>
        </ModalActions>
      </div>
    </ModalShell>
  );
};

/**
 * Part C5 — click a coach's name and the coach's profile opens as a right-side panel, like the student panel. Staff only
 * (Admin / Super Admin): the provider is mounted for staff, and every call behind it is a staff route on the server
 * (/api/coaches/scheduling, /api/coach-attendance), which refuses coaches. For a coach, <CoachName> is plain text.
 * The panel shows no contact data (phone, e-mail, address): status, role, tier, levels with place and tier, weekly
 * working hours, this month's classes against the target, the classes with their batches and students (names open the
 * student panel), and this month's attendance with its history (spec C5 items 1-3).
 *   <CoachName name|id>      the clickable name (engine key, display name or profile id)
 *   useCoachPanel().open()   from code
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { CalendarCheck, Gauge, ListOrdered, Pencil, Plane } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Alert, Badge, Button, Card, Drawer, PercentBadge, Skeleton } from '../../components/ui';
import { cx } from '../../components/ui/cx';
import { displayCoachName } from '../../../shared/names';
import { compareLevels, levelCode, levelLabel, levelTitle } from '../../../shared/levels';
import { resetCoachCache, useCoaches, type CoachOption } from '../schedule/lookups';
import { CoachRuleForm, type Coach as CoachRulesRow } from './CoachRules';
import { coachAtt, type CoachPeriod } from '../coachAttendance/api';
import { apiFetch } from '../../lib/api';
import { useLiveVersion } from '../../lib/useLiveVersion';
import { todayISO } from '../schedule/shared';
import { useAcademyConfig } from '../academy/api';
import { useBatchTypes } from '../academy/batchTypes';
import { AvailabilitySummary } from '../../components/people/AvailabilityEditor';
import { Availability, clock12, WEEKDAYS_SHORT } from '../../../shared/academyConfig';
import { StudentNames } from '../students/StudentPanel';
import { statusText, STATUS_TONE } from '../coachAttendance/ClassRows';

interface PanelCtx { enabled: boolean; open: (coach: string) => void }
const Ctx = createContext<PanelCtx>({ enabled: false, open: () => undefined });

export const CoachPanelProvider: React.FC<{ enabled: boolean; children: React.ReactNode }> = ({ enabled, children }) => {
  const [ref, setRef] = useState<string | null>(null);
  const close = useCallback(() => setRef(null), []);
  const value = useMemo(() => ({ enabled, open: (c: string) => enabled && setRef(c) }), [enabled]);
  return (
    <Ctx.Provider value={value}>
      {children}
      {enabled && ref && <CoachDrawer key={ref} coach={ref} onClose={close} />}
    </Ctx.Provider>
  );
};

export const useCoachPanel = () => useContext(Ctx);

const norm = (s: string | null | undefined) => String(s || '').trim().toUpperCase();

/** A coach by profile id, engine key or name. */
export function findCoach(coaches: CoachOption[], ref: string): CoachOption | undefined {
  const r = norm(ref);
  return coaches.find((c) => c.profile_id === ref) || coaches.find((c) => norm(c.engine_key) === r) || coaches.find((c) => norm(c.full_name) === r);
}

interface SchedulingRow {
  profile_id: string;
  monthly_min?: number | null;
  monthly_max?: number | null;
  tournament_role?: string | null;
  default_tier?: Tier | null;
  departed_at?: string | null;
  general_availability?: Availability | null;
  preferred_availability?: Availability | null;
  daily_caps?: number[] | null;
}
const hasWindows = (a?: Availability | null) => !!a && Object.values(a).some((w: [string, string][]) => w.length > 0);
type Tier = 'PRIMARY' | 'NORMAL' | 'LAST_RESORT';
const TIER_LABEL: Record<Tier, string> = { PRIMARY: 'Primary', NORMAL: 'Normal', LAST_RESORT: 'Last resort' };
interface ClassSlot {
  weekday: string; start_time: string; batch: string | null; batch_type: string | null; level: number | null; level_name: string | null;
  kind: string; dates: string[]; upcoming: number; students: { id: string; code: string | null; name: string }[];
}
interface ClassesAnswer { total: number; levels: { level: number; rank: number; tier_override: Tier | null; effective_tier: Tier }[]; slots: ClassSlot[] }

const CoachDrawer: React.FC<{ coach: string; onClose: () => void }> = ({ coach, onClose }) => {
  const coaches = useCoaches();
  const { config } = useAcademyConfig();
  const types = useBatchTypes();
  const found = findCoach(coaches, coach);
  const month = todayISO().slice(0, 7);
  const [rules, setRules] = useState<(SchedulingRow & Partial<CoachRulesRow>) | null>(null);
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState('');
  const [att, setAtt] = useState<CoachPeriod | null>(null);
  const [classes, setClasses] = useState<ClassesAnswer | null>(null);
  const [error, setError] = useState('');
  // a hand-over, a moved class or a verified attendance elsewhere: the open profile follows (BREAK_HANDOVER Part 7)
  const [tick, setTick] = useState(0);
  useLiveVersion(() => setTick((t) => t + 1), ['schedule', 'sessions', 'coach_attendance', 'config']);
  useEffect(() => setAtt(null), [found?.profile_id]);
  useEffect(() => {
    if (!found) return;
    let alive = true;
    apiFetch<{ coaches: (SchedulingRow & Partial<CoachRulesRow>)[] }>('/api/coaches/scheduling')
      .then((r) => alive && setRules(r.coaches.find((x) => x.profile_id === found.profile_id) || null))
      .catch((e) => alive && setError(e.message));
    apiFetch<ClassesAnswer>(`/api/coaches/${found.profile_id}/classes?month=${month}`)
      .then((r) => alive && setClasses(r))
      .catch((e) => alive && setError(e.message));
    coachAtt.month(found.profile_id, month)
      .then((p) => alive && setAtt(p))
      .catch(() => undefined); // attendance is optional here (e.g. no records yet); a failed reload keeps what is shown
    return () => {
      alive = false;
    };
  }, [found?.profile_id, month, tick]); // eslint-disable-line react-hooks/exhaustive-deps

  const name = found ? displayCoachName(found.full_name, found.name_keep_exact) : displayCoachName(coach);
  const levelName = (n: number | null, fallback?: string | null) =>
    n === null ? fallback || '—' : config?.levels.find((l) => l.number === n)?.name || fallback || levelLabel(n);
  const tier = (rules?.default_tier || 'NORMAL') as Tier;
  const load = classes?.total ?? null;
  const min = rules?.monthly_min ?? null;
  const max = rules?.monthly_max ?? null;
  const history = att ? [...att.rows].sort((a, b) => (b.class_date + b.start_time).localeCompare(a.class_date + a.start_time)) : [];
  return (
    <>
    <Drawer
      open
      onClose={onClose}
      size="lg"
      title={name}
      description={found ? (
        <span className="inline-flex flex-wrap gap-3">
          <Link to={`/coaches/attendance?coach=${found.profile_id}`} onClick={onClose} className="inline-flex items-center gap-1 text-primary-700 underline">
            <CalendarCheck className="w-3 h-3" /> Attendance
          </Link>
          <Link to={`/coaches/work?month=${month}`} onClick={onClose} className="inline-flex items-center gap-1 text-primary-700 underline">
            <Gauge className="w-3 h-3" /> Coach work
          </Link>
          <Link to="/coaches/priority" onClick={onClose} className="inline-flex items-center gap-1 text-primary-700 underline">
            <ListOrdered className="w-3 h-3" /> Coach priority
          </Link>
          <Link to={`/coaches/handover?mode=short&coach=${found.profile_id}`} onClick={onClose} className="inline-flex items-center gap-1 text-primary-700 underline">
            <Plane className="w-3 h-3" /> Hand over classes
          </Link>
        </span>
      ) : undefined}
    >
      {!coaches.length ? (
        <Card><Skeleton lines={4} /></Card>
      ) : !found ? (
        <Alert tone="info">{name} has no coach account in Clevermate (a name from an imported schedule).</Alert>
      ) : (
        <div className="space-y-5 text-sm">
          {error && <Alert tone="danger">{error}</Alert>}

          <section aria-label="Overview" className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              {rules?.departed_at && !found.active
                ? <Badge tone="neutral">Left {String(rules.departed_at).slice(0, 10)}</Badge>
                : <Badge tone={found.active ? 'success' : 'neutral'}>{found.active ? 'Active' : 'Inactive'}</Badge>}
              <Badge>{rules?.tournament_role === 'tournament_only' ? 'Tournaments only' : 'Teacher'}</Badge>
              {rules && <Badge>{TIER_LABEL[tier]} tier</Badge>}
              {rules?.tournament_role && !['regular_and_tournament', 'tournament_only'].includes(rules.tournament_role) && (
                <Badge>Tournaments: {rules.tournament_role.replace(/_/g, ' ')}</Badge>
              )}
              <span className="font-mono text-xs text-fg-muted">{found.engine_key}</span>
            </div>
            <dl className="grid grid-cols-3 gap-2">
              <Stat label="Classes this month" value={load ?? '…'} />
              <Stat label="Monthly target" value={min === null && max === null ? '—' : `${min ?? 0}–${max ?? '∞'}`} />
              <Stat label="Against target" value={load === null ? '…' : min !== null && load < min ? 'Under' : max !== null && load > max ? 'Over' : 'Within'} />
            </dl>
            <p className="text-xs text-fg-muted">The monthly target is a planning number, never a limit.</p>
          </section>

          <section aria-label="Levels">
            <h3 className="text-xs font-semibold text-fg-muted mb-1">Levels (place in each level’s priority list)</h3>
            {(classes?.levels || found.levels).length === 0 ? (
              <p className="text-fg-muted">Not listed for any level: new students are never placed with this coach.</p>
            ) : (
              <ul className="flex flex-wrap gap-1.5">
                {[...(classes?.levels || found.levels.map((l) => ({ ...l, tier_override: null, effective_tier: tier })))].sort((a, b) => compareLevels(a.level, b.level)).map((l) => (
                  <li key={l.level}>
                    <Badge title={levelTitle(l.level, levelName(l.level))}><span className="font-mono">{levelCode(l.level)}</span> · #{l.rank}{l.tier_override ? ` · ${TIER_LABEL[l.tier_override]}` : ''}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section aria-label="Weekly working hours">
            <div className="flex items-center justify-between gap-2 mb-1">
              <h3 className="text-xs font-semibold text-fg-muted">Weekly working hours</h3>
              {rules && <Button size="sm" icon={<Pencil className="w-3.5 h-3.5" />} onClick={() => { setSaved(''); setEditing(true); }}>Edit scheduling rules</Button>}
            </div>
            {saved && <Alert tone="success" className="mb-2">{saved}</Alert>}
            {rules ? (
              <>
                <AvailabilitySummary className="text-sm" value={hasWindows(rules.general_availability) ? rules.general_availability : null} />
                {!hasWindows(rules.general_availability) && (
                  <p className="mt-1 text-xs text-warning-800">No working hours yet: the engine cannot plan classes for this coach. Set General availability first, then Preferred timing inside it.</p>
                )}
                <h4 className="mt-2 text-xs font-semibold text-fg-muted">Preferred timing (tried first)</h4>
                <AvailabilitySummary className="text-sm" value={hasWindows(rules.preferred_availability) ? rules.preferred_availability : null} />
                {rules.daily_caps && rules.daily_caps.length === 7 && (
                  <p className="mt-1 text-xs text-fg-muted">Most classes a day: {WEEKDAYS_SHORT.map((d, i) => `${d} ${rules.daily_caps![i]}`).join(' · ')}</p>
                )}
              </>
            ) : <Skeleton lines={1} />}
          </section>

          <section aria-label="Classes and students">
            <h3 className="text-xs font-semibold text-fg-muted mb-1">Classes and students this month</h3>
            {!classes ? <Skeleton lines={3} /> : classes.slots.length === 0 ? (
              <p className="text-fg-muted">No published classes this month.</p>
            ) : (
              <ul className="divide-y divide-border rounded border border-border">
                {classes.slots.map((c, i) => (
                  <li key={i} className="px-3 py-2">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                      <span className="font-medium text-fg">{c.weekday.slice(0, 3)} {clock12(c.start_time)} · {c.batch || (types.find(c.batch_type)?.one_on_one ? types.name(c.batch_type) : 'Class')}</span>
                      <span className="text-xs text-fg-muted">
                        {[types.find(c.batch_type)?.name || null, levelName(c.level, c.level_name), c.kind !== 'regular' ? c.kind : null].filter(Boolean).join(' · ')}
                        {' · '}{c.dates.length} {c.dates.length === 1 ? 'date' : 'dates'}{c.upcoming ? `, ${c.upcoming} to come` : ''}
                      </span>
                    </div>
                    <p className="text-xs mt-0.5">
                      <StudentNames people={c.students.map((s) => ({ id: s.id, code: s.code, label: s.name }))} empty={<span className="text-fg-muted">No students</span>} />
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section aria-label="Attendance">
            <h3 className="text-xs font-semibold text-fg-muted mb-1">Attendance this month</h3>
            {att ? (
              <>
                <dl className="grid grid-cols-4 gap-2">
                  <Stat label="Classes" value={att.summary.S_reg} />
                  <Stat label="Present" value={att.summary.P_reg} />
                  <Stat label="Absent" value={att.summary.A_reg} />
                  <Stat label="Rate" value={<PercentBadge pct={att.summary.attendance_pct}>{att.summary.attendance_pct === null ? 'N/A' : undefined}</PercentBadge>} />
                </dl>
                {history.length > 0 && (
                  <ul className="mt-2 max-h-56 overflow-y-auto divide-y divide-border rounded border border-border">
                    {history.map((r) => (
                      <li key={r.id} className="flex items-center justify-between gap-2 px-3 py-1.5 text-xs">
                        <span>{r.class_date} · {clock12(String(r.start_time).slice(0, 5))} · {r.batch_or_student_snapshot?.title || r.batch_or_student_snapshot?.batch_label || r.class_type_snapshot || 'Class'}</span>
                        <Badge tone={STATUS_TONE[r.status]}>{statusText(r)}</Badge>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            ) : <p className="text-fg-muted">No attendance records this month.</p>}
          </section>
        </div>
      )}
    </Drawer>
    {editing && rules && (
      <CoachRuleForm
        coach={{ ...rules, full_name: rules.full_name || found?.full_name || name } as CoachRulesRow}
        onClose={() => setEditing(false)}
        onSaved={(t) => { setEditing(false); setSaved(t); resetCoachCache(); setTick((x) => x + 1); }}
      />
    )}
    </>
  );
};

const Stat: React.FC<{ label: string; value: React.ReactNode }> = ({ label, value }) => (
  <div className="rounded border border-border p-2">
    <dt className="text-xs text-fg-muted">{label}</dt>
    <dd className="text-base font-semibold tabular-nums">{value}</dd>
  </div>
);

/** A coach's name that opens the coach panel (staff); plain text for everyone else. */
export const CoachName: React.FC<{ name?: string | null; id?: string | null; className?: string; children?: React.ReactNode }> = ({ name, id, className, children }) => {
  const { enabled, open } = useCoachPanel();
  const ref = id || name;
  const label = children ?? displayCoachName(name || '');
  if (!enabled || !ref || norm(ref) === 'UNASSIGNED') return <span className={className}>{label}</span>;
  const go = (e: React.SyntheticEvent) => {
    e.stopPropagation();
    e.preventDefault();
    open(ref);
  };
  return (
    <span
      role="button"
      tabIndex={0}
      title="Open coach profile"
      className={cx('cursor-pointer underline decoration-dotted underline-offset-2 hover:text-primary-700', className)}
      onClick={go}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && go(e)}
    >
      {label}
    </span>
  );
};

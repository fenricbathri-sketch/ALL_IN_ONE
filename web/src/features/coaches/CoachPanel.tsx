/**
 * Part C5 — click a coach's name and the coach's profile opens as a right-side panel, like the student panel. Staff only
 * (Admin / Super Admin): the provider is mounted for staff, and every call behind it is a staff route on the server
 * (/api/coaches/scheduling, /api/coach-attendance), which refuses coaches. For a coach, <CoachName> is plain text.
 * The panel shows no contact data (phone, e-mail, address): only the name, status, levels with their place in each
 * level's priority list, the monthly number, and this month's attendance.
 *   <CoachName name|id>      the clickable name (engine key, display name or profile id)
 *   useCoachPanel().open()   from code
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { CalendarCheck, ExternalLink, Gauge } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Alert, Badge, Card, Drawer, Skeleton } from '../../components/ui';
import { cx } from '../../components/ui/cx';
import { displayCoachName } from '../../../shared/names';
import { useCoaches, type CoachOption } from '../schedule/lookups';
import { coachAtt, type CoachPeriod } from '../coachAttendance/api';
import { apiFetch } from '../../lib/api';
import { todayISO } from '../schedule/shared';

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
}

const CoachDrawer: React.FC<{ coach: string; onClose: () => void }> = ({ coach, onClose }) => {
  const coaches = useCoaches();
  const found = findCoach(coaches, coach);
  const month = todayISO().slice(0, 7);
  const [rules, setRules] = useState<SchedulingRow | null>(null);
  const [att, setAtt] = useState<CoachPeriod | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!found) return;
    let alive = true;
    apiFetch<{ coaches: SchedulingRow[] }>('/api/coaches/scheduling')
      .then((r) => alive && setRules(r.coaches.find((x) => x.profile_id === found.profile_id) || null))
      .catch((e) => alive && setError(e.message));
    coachAtt.month(found.profile_id, month)
      .then((p) => alive && setAtt(p))
      .catch(() => alive && setAtt(null)); // attendance is optional here (e.g. no records yet)
    return () => {
      alive = false;
    };
  }, [found?.profile_id, month]); // eslint-disable-line react-hooks/exhaustive-deps

  const name = found ? displayCoachName(found.full_name, found.name_keep_exact) : displayCoachName(coach);
  return (
    <Drawer
      open
      onClose={onClose}
      size="md"
      title={name}
      description={found ? (
        <span className="inline-flex flex-wrap gap-3">
          <Link to={`/coaches/attendance?coach=${found.profile_id}`} onClick={onClose} className="inline-flex items-center gap-1 text-primary-700 underline">
            <CalendarCheck className="w-3 h-3" /> Attendance
          </Link>
          <Link to={`/coaches/work?month=${month}`} onClick={onClose} className="inline-flex items-center gap-1 text-primary-700 underline">
            <Gauge className="w-3 h-3" /> Coach work
          </Link>
          <Link to="/coaches" onClick={onClose} className="inline-flex items-center gap-1 text-primary-700 underline">
            Coaches <ExternalLink className="w-3 h-3" />
          </Link>
        </span>
      ) : undefined}
    >
      {!coaches.length ? (
        <Card><Skeleton lines={4} /></Card>
      ) : !found ? (
        <Alert tone="info">{name} has no coach account in Clevermate (a name from an imported schedule).</Alert>
      ) : (
        <div className="space-y-4 text-sm">
          {error && <Alert tone="danger">{error}</Alert>}
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={found.active ? 'success' : 'neutral'}>{found.active ? 'Active' : 'Inactive'}</Badge>
            <span className="font-mono text-xs text-fg-muted">{found.engine_key}</span>
            {rules?.tournament_role && rules.tournament_role !== 'regular_and_tournament' && (
              <Badge>{rules.tournament_role.replace(/_/g, ' ')}</Badge>
            )}
          </div>
          <section>
            <h3 className="text-xs font-semibold text-fg-muted mb-1">Levels (place in each level's priority list)</h3>
            {found.levels.length === 0 ? (
              <p className="text-fg-muted">Not listed for any level.</p>
            ) : (
              <ul className="flex flex-wrap gap-1.5">
                {[...found.levels].sort((a, b) => a.level - b.level).map((l) => (
                  <li key={l.level}><Badge>Level {l.level} · #{l.rank}</Badge></li>
                ))}
              </ul>
            )}
          </section>
          <section>
            <h3 className="text-xs font-semibold text-fg-muted mb-1">Monthly number</h3>
            {rules ? (
              <p>{rules.monthly_min ?? 0}–{rules.monthly_max ?? 'no maximum'} classes a month <span className="text-fg-muted">(a target, not a limit)</span></p>
            ) : <Skeleton lines={1} />}
          </section>
          <section>
            <h3 className="text-xs font-semibold text-fg-muted mb-1">This month's attendance</h3>
            {att ? (
              <dl className="grid grid-cols-3 gap-2">
                <Stat label="Classes" value={att.summary.S_reg} />
                <Stat label="Present" value={att.summary.P_reg} />
                <Stat label="Attendance" value={att.summary.attendance_pct === null ? '—' : `${Math.round(att.summary.attendance_pct)}%`} />
              </dl>
            ) : <p className="text-fg-muted">No attendance records this month.</p>}
          </section>
        </div>
      )}
    </Drawer>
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

/**
 * Group K, phase K3 — Tournament Age Segregation API (docs/features/10 §4 items 2.2–2.4; owner default CQ1).
 *
 *   GET /api/contacts/age-segregation?tournament_date=YYYY-MM-DD&cutoff=YYYY-MM-DD&rule=exact|calendar_year
 *
 * Shows dates of birth, which are Contacts data: Admin + Super Admin only, and behind the Contacts PIN whenever that
 * lock is ON (the route sits under /api/contacts, so the security registry requires the lock). A coach never gets it.
 * Everything is worked out on each call from the stored date of birth (no age is stored): today's age, age on the
 * cutoff date, the youngest category and the counts of Under 7 … Under 30. Tournament date defaults to today, the
 * cutoff to the tournament date, the rule to "exact". Nothing is saved.
 */
import { HttpError, ok } from '../core/http';
import type { RouteDef } from '../core/router';
import { rpc } from '../core/supabase';
import { academyToday, isYmd } from '../../shared/coachAttendance';
import { ELIGIBILITY_RULES, EligibilityRule, segregate } from '../../shared/ageSegregation';

export interface AgeRosterRow {
  student_id: string;
  full_name: string;
  name_keep_exact: boolean;
  student_code: string | null;
  date_of_birth: string | null;
  level: number | null;
  level_name: string | null;
  batch_type: string | null;
  batch_type_name: string | null;
  batch_id: string | null;
  batch_name: string | null;
  coach_id: string | null;
  coach_name: string | null;
  coach_source: 'assigned' | 'schedule' | null;
}

/** The columns a student row may carry — nothing else from the roster reaches the browser. */
export const ROSTER_FIELDS: (keyof AgeRosterRow)[] = [
  'student_id', 'full_name', 'name_keep_exact', 'student_code', 'date_of_birth', 'level', 'level_name', 'batch_type',
  'batch_type_name', 'batch_id', 'batch_name', 'coach_id', 'coach_name', 'coach_source',
];

/** I/O behind the route (replaced by fakes in server/lib/ageSegregationRoutes.test.ts). */
export const ageDeps = {
  today: () => academyToday(),
  roster: (actorId: string) => rpc<AgeRosterRow[]>('tournament_age_roster', { p_actor: actorId }),
};

const pick = (r: AgeRosterRow): AgeRosterRow =>
  Object.fromEntries(ROSTER_FIELDS.map((k) => [k, r[k] ?? null])) as unknown as AgeRosterRow;

/** A real calendar date in a sensible range. */
function dateParam(v: string | null, fallback: string, what: string): string {
  if (v === null || v === '') return fallback;
  if (!isYmd(v) || v < '1900-01-01' || v > '2199-12-31') throw new HttpError(400, `${what} must be a date (YYYY-MM-DD).`);
  return v;
}

export const ageSegregationRoutes: RouteDef[] = [
  {
    method: 'GET',
    path: '/api/contacts/age-segregation',
    auth: 'staff',
    page: 'contacts',
    summary: 'Tournament Age Segregation: current students by Under 7 … Under 30 (overlapping), live age from the date of birth',
    handler: async (ctx) => {
      const today = ageDeps.today();
      const tournamentDate = dateParam(ctx.query.get('tournament_date'), today, 'The tournament date');
      const cutoff = dateParam(ctx.query.get('cutoff'), tournamentDate, 'The cutoff date');
      const rule = (ctx.query.get('rule') || 'exact') as EligibilityRule;
      if (!ELIGIBILITY_RULES.includes(rule)) throw new HttpError(400, 'The rule must be "exact" or "calendar_year".');
      const roster = ((await ageDeps.roster(ctx.actor.id)) || []).map(pick);
      const s = segregate(roster, { today, cutoff, rule });
      const byName = (a: { full_name: string }, b: { full_name: string }) => a.full_name.localeCompare(b.full_name);
      return ok({
        success: true,
        today,
        tournament_date: tournamentDate,
        cutoff,
        rule,
        totals: { students: s.total, valid: s.valid.length, invalid: s.invalid.length },
        categories: s.categories,
        students: s.valid.sort(byName),
        invalid: s.invalid.sort(byName),
      });
    },
  },
];

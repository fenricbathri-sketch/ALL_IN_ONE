/** Tournament Age Segregation (Group K): the one call behind the page. Admin / Super Admin, behind the Contacts PIN. */
import { apiFetch } from '../../lib/api';
import type { AgeRosterRow } from '../../../server/routes/ageSegregation';

export type { AgeRosterRow };

export interface AgeRoster {
  today: string;
  /** Current students with a usable date of birth … */
  students: AgeRosterRow[];
  /** … and the others. */
  invalid: AgeRosterRow[];
}

export const ageApi = {
  // The cutoff date and the rule are applied in the page with the same shared functions as the server, so no refetch
  roster: () => apiFetch<AgeRoster>('/api/contacts/age-segregation'),
};

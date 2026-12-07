/**
 * A small demo academy for a client presentation (owner 2026-12-06): `npm run seed:demo -- --set=presentation`.
 *   - Levels 1–5, two coaches each (made-up English names): the first is the level's main coach (the students are
 *     assigned to them), the second is the level's second choice (the engine uses them when the first is full).
 *   - 5 students per level: 1 Individual, 2 Squad (one Squad batch), 2 Group (one Group batch).
 *   - Every student is free on Sunday (9 AM–1 PM) and on two weekday evenings (5–8 PM): Friday & Saturday, Monday &
 *     Tuesday, Tuesday & Wednesday or Thursday & Monday, rotated across the levels. The two students of a batch share
 *     their days, so the batch can meet together.
 * All names are invented; no contact details. Every row is flagged is_demo, so `--remove` deletes it all again.
 * Pure: no database access.
 */
import type { Availability } from '../../shared/academyConfig';
import type { DemoBatch, DemoStudent } from './data';

export const PRESENTATION_COACHES = [
  { level: 1, name: 'Emma Collins', username: 'emma.collins', assist: false },
  { level: 1, name: 'Daniel Brooks', username: 'daniel.brooks', assist: true },
  { level: 2, name: 'Grace Whitman', username: 'grace.whitman', assist: false },
  { level: 2, name: 'Samuel Reed', username: 'samuel.reed', assist: true },
  { level: 3, name: 'Olivia Hart', username: 'olivia.hart', assist: false },
  { level: 3, name: 'James Porter', username: 'james.porter', assist: true },
  { level: 4, name: 'Charlotte Lane', username: 'charlotte.lane', assist: false },
  { level: 4, name: 'Henry Walsh', username: 'henry.walsh', assist: true },
  { level: 5, name: 'Amelia Grant', username: 'amelia.grant', assist: false },
  { level: 5, name: 'Thomas Ward', username: 'thomas.ward', assist: true },
] as const;

/** Per level: the Individual, the two Squad students, the two Group students. */
const STUDENT_NAMES: Record<number, [string, string, string, string, string]> = {
  1: ['Leo Mitchell', 'Ava Thompson', 'Noah Fletcher', 'Isla Bennett', 'Jack Morgan'],
  2: ['Ruby Clarke', 'Ethan Shaw', 'Lily Parker', 'Harry Dixon', 'Mia Russell'],
  3: ['Freddie Cole', 'Ella Harper', 'George Mason', 'Poppy Fisher', 'Oscar Bell'],
  4: ['Chloe Barnes', 'Alfie Hughes', 'Evie Palmer', 'Archie Lawson', 'Sienna Price'],
  5: ['Max Holland', 'Daisy Spencer', 'Toby Richards', 'Phoebe Knight', 'Arthur Gibson'],
};

/** Weekday pairs (0 = Monday … 5 = Saturday); Sunday (6) is added for everyone. */
export const DAY_PAIRS: { label: string; days: [number, number] }[] = [
  { label: 'Friday & Saturday', days: [4, 5] },
  { label: 'Monday & Tuesday', days: [0, 1] },
  { label: 'Tuesday & Wednesday', days: [1, 2] },
  { label: 'Thursday & Monday', days: [3, 0] },
];

const WEEKDAY_WINDOW: [string, string] = ['17:00', '20:00'];
const SUNDAY_WINDOW: [string, string] = ['09:00', '13:00'];

export function presentationAvailability(days: [number, number]): Availability {
  const out: Availability = {};
  for (let d = 0; d < 7; d++) {
    out[String(d)] = d === 6 ? [[...SUNDAY_WINDOW]] : days.includes(d) ? [[...WEEKDAY_WINDOW]] : [];
  }
  return out;
}

export function buildPresentationData(): { students: DemoStudent[]; batches: DemoBatch[]; days: Record<string, string> } {
  const students: DemoStudent[] = [];
  const batches: DemoBatch[] = [];
  const days: Record<string, string> = {};
  for (let level = 1; level <= 5; level++) {
    const [individual, squad1, squad2, group1, group2] = STUDENT_NAMES[level];
    const groups: { type: 'I' | 'S' | 'G'; word: string; names: string[] }[] = [
      { type: 'I', word: 'Individual', names: [individual] },
      { type: 'S', word: 'Squad', names: [squad1, squad2] },
      { type: 'G', word: 'Group', names: [group1, group2] },
    ];
    groups.forEach((g, k) => {
      const pair = DAY_PAIRS[(level - 1 + k) % DAY_PAIRS.length];
      const batch_id = `DEMO-L${level}-${g.type}1`;
      batches.push({ batch_id, batch_name: `Level ${level} ${g.word}`, level, batch_type: g.type, student_names: [...g.names] });
      for (const name of g.names) {
        students.push({ name, level, batch_type: g.type, batch_id, time_preference: 'none', availability: presentationAvailability(pair.days) });
        days[name] = `${pair.label} + Sunday`;
      }
    });
  }
  return { students, batches, days };
}

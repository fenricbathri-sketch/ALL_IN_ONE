/**
 * Part C5 — the coach profile's "Classes, batches and students taught" (MASTER_ENGINEERING_PROMPT C5 item 2).
 *
 *   GET /api/coaches/:id/classes?month=YYYY-MM   the coach's published classes of the month, one row per weekly slot
 *                                                 (weekday, start, batch, type, level, kind) with its dates and students,
 *                                                 plus the coach's levels with place and tier
 *
 * Staff only, like the rest of the coach profile (/api/coaches/scheduling, /api/coach-attendance). Students come with their
 * name and Student ID only — never contacts, fees or notes (CLAUDE.md rule 5). Read-only.
 */
import { HttpError, ok } from '../core/http';
import type { RouteDef } from '../core/router';
import { getAdmin } from '../core/supabase';
import { levelsNow } from '../core/config';
import { academyToday } from '../../shared/zone';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export interface SessionRow {
  id: string; class_date: string; start_time: string; batch_label: string | null; batch_type: string | null;
  level: number | null; level_name: string | null; kind: string; status: string;
  class_session_students?: { student_id: string; students?: { id: string; student_code: string | null; full_name: string | null } | null }[];
}
export interface ClassSlot {
  weekday: string; start_time: string; batch: string | null; batch_type: string | null; level: number | null; level_name: string | null;
  kind: string; dates: string[]; upcoming: number; students: { id: string; code: string | null; name: string }[];
}

/** One row per weekly slot; dates sorted; students listed once, by name. Pure (tested). */
export function groupSlots(rows: SessionRow[], today: string): ClassSlot[] {
  const slots = new Map<string, ClassSlot>();
  for (const s of rows) {
    if (s.status !== 'scheduled') continue;
    const weekday = WEEKDAYS[new Date(`${s.class_date}T00:00:00Z`).getUTCDay()];
    const start = String(s.start_time).slice(0, 5);
    const key = [weekday, start, s.batch_label || '', s.batch_type || '', s.level ?? '', s.kind].join('|');
    let slot = slots.get(key);
    if (!slot) {
      slot = { weekday, start_time: start, batch: s.batch_label, batch_type: s.batch_type, level: s.level, level_name: s.level_name,
        kind: s.kind, dates: [], upcoming: 0, students: [] };
      slots.set(key, slot);
    }
    if (!slot.dates.includes(s.class_date)) slot.dates.push(s.class_date);
    if (s.class_date >= today) slot.upcoming += 1;
    for (const m of s.class_session_students || []) {
      const st = m.students;
      if (!st || slot.students.some((x) => x.id === st.id)) continue;
      slot.students.push({ id: st.id, code: st.student_code, name: st.full_name || st.student_code || 'Student' });
    }
  }
  const order = (d: string) => (WEEKDAYS.indexOf(d) + 6) % 7; // Monday first
  return [...slots.values()]
    .map((x) => ({ ...x, dates: x.dates.sort(), students: x.students.sort((a, b) => a.name.localeCompare(b.name)) }))
    .sort((a, b) => order(a.weekday) - order(b.weekday) || a.start_time.localeCompare(b.start_time) || String(a.batch).localeCompare(String(b.batch)));
}


export const coachProfileRoutes: RouteDef[] = [
  {
    method: 'GET',
    path: '/api/coaches/:id/classes',
    auth: 'staff',
    summary: 'A coach’s classes of the month by weekly slot, with batch, type, level, dates and students (names and IDs only)',
    handler: async (ctx) => {
      const id = String(ctx.params.id || '');
      if (!UUID.test(id)) throw new HttpError(400, 'Unknown coach.');
      const month = String(ctx.query.get('month') || academyToday().slice(0, 7));
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new HttpError(400, 'Month must be YYYY-MM.');
      const admin = getAdmin();
      const [eff, lv] = await Promise.all([
        admin.from('coach_level_priority_effective').select('level, rank, tier_override, effective_tier').eq('profile_id', id).order('level'),
        levelsNow(),
      ]);
      const all: any[] = eff.error
        ? ((await admin.from('coach_level_priority').select('level, rank').eq('profile_id', id).order('level')).data || []).map((x: any) => ({ ...x, tier_override: null, effective_tier: 'NORMAL' }))
        : eff.data || [];
      // The levels in use, in the Settings order (a removed level's rows stay in the database for Bring back).
      const levels = all.filter((x) => lv.inUse(x.level)).sort((a, b) => lv.order(a.level, b.level));
      const r = await admin.from('class_sessions')
        .select('id, class_date, start_time, batch_label, batch_type, level, level_name, kind, status, class_session_students(student_id, students(id, student_code, full_name))')
        .eq('coach_id', id).eq('month', month).eq('status', 'scheduled')
        .order('class_date').order('start_time');
      if (r.error) throw new HttpError(500, 'Could not load the coach’s classes.');
      const rows = (r.data || []) as unknown as SessionRow[];
      return ok({ success: true, month, total: rows.length, levels, slots: groupSlots(rows, academyToday()) });
    },
  },
];

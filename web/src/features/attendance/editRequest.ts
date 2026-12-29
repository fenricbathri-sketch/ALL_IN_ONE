/**
 * Edit of a class whose attendance request still waits for approval: the form must open with what the coach submitted.
 * A submit replaces the whole request and its class log, so a form that opened with everyone ticked and an empty log would
 * mark an absent student present and wipe the homework (found on the live site, 2026-12-29).
 */
import { fetchClassTopics, type ClassTopic } from '../../lib/curriculum';
import { getSupabase } from '../../lib/supabase';

interface Person { id: string; full_name: string; level: number }

/** Who is ticked, and who was added besides the class's own list. Without a request: everyone on the list. */
export function editedAttendance(roster: { id: string }[], request: { students: { id: string; full_name: string; level: number | null }[] } | null): { present: Set<string>; extra: Person[] } {
  if (!request) return { present: new Set(roster.map((s) => s.id)), extra: [] };
  const listed = new Set(roster.map((s) => s.id));
  return {
    present: new Set(request.students.map((s) => s.id)),
    extra: request.students.filter((s) => !listed.has(s.id)).map((s) => ({ id: s.id, full_name: s.full_name, level: s.level ?? 0 })),
  };
}

/** The coach's own class log of the request (their own rows only, by the database's rules). Throws when it cannot be read. */
export async function fetchClassLog(id: string): Promise<{ class_type: 'general' | 'demo'; homework: string; notes: string; topics: ClassTopic[] }> {
  const supabase = getSupabase();
  if (!supabase) throw new Error('Not connected to the database.');
  const [log, topics] = await Promise.all([
    supabase.from('batches').select('class_type, homework, notes').eq('id', id).single(),
    fetchClassTopics(id),
  ]);
  if (log.error || !log.data) throw new Error('Could not load the class log.');
  return { class_type: log.data.class_type === 'demo' ? 'demo' : 'general', homework: log.data.homework || '', notes: log.data.notes || '', topics };
}

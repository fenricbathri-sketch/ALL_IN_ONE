/**
 * Edit of a class whose attendance request still waits for approval: the form must open with what the coach submitted.
 * A submit replaces the whole request and its class log, so a form that opened with everyone ticked and an empty log would
 * mark an absent student present and wipe the homework (found on the live site, 2026-12-29).
 */
import { fetchClassTopics, topicPayload, type ClassTopic } from '../../lib/curriculum';
import { changedFields } from '../../lib/formChanges';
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

/** The class log as the form shows it. */
export interface FinishLog { class_type: 'general' | 'demo'; homework: string; notes: string; topics: ClassTopic[] }
export const EMPTY_LOG: FinishLog = { class_type: 'general', homework: '', notes: '', topics: [] };

/**
 * What is sent: the whole class log, and which details the coach changed since the form opened. Into a waiting request only those are saved:
 * the rest stays as it is stored, also when an Admin corrected it while this form was open, or when the form opened empty although a request
 * for the same class already waits (Log a class, same date and time). The whole is for a request that was withdrawn meanwhile: a new class
 * log begins then, and what the coach sees in the form must be in it.
 */
export function sentLog(opened: FinishLog, now: FinishLog) {
  const plain = (l: FinishLog) => ({ class_type: l.class_type, homework: l.homework, notes: l.notes, topics: topicPayload(l.topics) });
  return { ...plain(now), changed: Object.keys(changedFields({ fields: plain(opened), seen: {} }, plain(now)).fields) };
}

/** The coach's own class log of the request (their own rows only, by the database's rules). Throws when it cannot be read. */
export async function fetchClassLog(id: string): Promise<FinishLog> {
  const supabase = getSupabase();
  if (!supabase) throw new Error('Not connected to the database.');
  const [log, topics] = await Promise.all([
    supabase.from('batches').select('class_type, homework, notes').eq('id', id).single(),
    fetchClassTopics(id),
  ]);
  if (log.error || !log.data) throw new Error('Could not load the class log.');
  return { class_type: log.data.class_type === 'demo' ? 'demo' : 'general', homework: log.data.homework || '', notes: log.data.notes || '', topics };
}

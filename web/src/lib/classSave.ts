/**
 * Saving one class log (APP-01, 2026-12-23): the class row, then its students (IDs), then its "Syllabus Covered" topics.
 *
 * A class is reported as saved only when the database confirmed every part. Before, a lost connection returned the class
 * as saved and kept it only in the device's list, which the next read from the server replaced (and staff screens, which
 * keep no device list, lost it at once). Now an unconfirmed save throws SaveNotConfirmedError: the form stays open with
 * everything typed, and Save can be pressed again. The class id is chosen once per form (BatchModal), so a retry after
 * a reply that was lost after the commit updates the same class: never a second one.
 */
import type { Batch } from '../types';
import { ApiError } from './api';
import type { ClassTopic } from './curriculum';
import { to12Hour, to24Hour } from './dateUtils';
import { tidyClassName } from './studentNames';

export interface DbError { message: string; code?: string }

/** The four writes of a save, so the order and the error rules can be tested without a database (server/lib/classSave.test.ts). */
export interface ClassSaveDeps {
  update(id: string, fields: Record<string, unknown>): Promise<{ rows: number; error: DbError | null }>;
  insert(id: string, createdAt: string, fields: Record<string, unknown>): Promise<{ error: DbError | null }>;
  putStudents(id: string, studentIds: string[]): Promise<void>;
  saveTopics(id: string, topics: ClassTopic[]): Promise<string | null | undefined>;
}

/** The save could not be confirmed (no connection, or the reply was lost). It may or may not be in the database. */
export class SaveNotConfirmedError extends Error {
  readonly notConfirmed = true;
  constructor(readonly classId: string, cause?: unknown) {
    super('Not saved: there is no connection to the server, so the save could not be confirmed. Everything you typed is ' +
      'still here: press Save again when you are back online (the class will not be saved twice).');
    this.name = 'SaveNotConfirmedError';
    if (cause !== undefined) (this as any).cause = cause;
  }
}

export function isNetworkError(err: any): boolean {
  return err instanceof TypeError || /failed to fetch|fetch failed|network|load failed/i.test(String(err?.message || ''));
}

function refusal(error: DbError): Error {
  if (/active coach/i.test(error.message)) return new Error('This coach is not an active coach any more. Choose an active coach for the class.');
  if (error.code === '42501' || /permission denied/i.test(error.message)) return new Error('You do not have permission to change this class.');
  return new Error(`Could not save: ${error.message}`);
}

/**
 * Update first, insert when the class does not exist yet (the browser may not write the id column on an update), then the
 * students and the topics. Returns the topics' summary when topics were saved. Every write is safe to repeat with the same id.
 */
export async function saveClassCore(deps: ClassSaveDeps, id: string, createdAt: string, fields: Record<string, unknown>,
                                    studentIds?: string[], topics?: ClassTopic[]): Promise<{ topic?: string }> {
  const out: { topic?: string } = {};
  const step = async <T>(run: () => Promise<T>): Promise<T> => {
    try {
      return await run();
    } catch (err) {
      if (isNetworkError(err)) throw new SaveNotConfirmedError(id, err);
      throw err;
    }
  };
  const check = (error: DbError | null) => {
    if (!error) return;
    if (isNetworkError(error)) throw new SaveNotConfirmedError(id, error);
    throw refusal(error);
  };

  const first = await step(() => deps.update(id, fields));
  check(first.error);
  if (first.rows === 0) {
    const { error } = await step(() => deps.insert(id, createdAt, fields));
    if (error?.code === '23505') {
      // the same class was saved a moment ago (a second click, or a retry after a lost reply): update that one
      const again = await step(() => deps.update(id, fields));
      check(again.error);
      if (again.rows === 0) throw new Error('This class was deleted meanwhile. Nothing was saved.');
    } else {
      check(error);
    }
  }
  if (Array.isArray(studentIds)) {
    try {
      await step(() => deps.putStudents(id, studentIds));
    } catch (err: any) {
      if (err instanceof SaveNotConfirmedError) throw err;
      throw new Error(`The class was saved, but its students could not be linked: ${err?.message || 'unknown error'}. Please press Save again.`);
    }
  }
  if (topics) {
    try {
      const summary = await step(() => deps.saveTopics(id, topics));
      if (summary) out.topic = summary;
    } catch (err: any) {
      if (err instanceof SaveNotConfirmedError) throw err;
      throw new Error(`The class was saved, but its topics could not be saved: ${err?.message || 'unknown error'}. Please press Save again.`);
    }
  }
  return out;
}

// ───────────────────────────── An edited class: two people, one class (2027-01-02) ─────────────────────────────

/** What was changed on a class, and what it was when the form got it. Names as in the database, plus student_ids and topics. */
export interface ClassChange { fields: Record<string, unknown>; seen: Record<string, unknown> }

/** Belong together: one of them changed = both are sent and compared (the name is written from the students; a demo class has no homework). */
export const CLASS_GROUPS = [['start_time', 'end_time'], ['class_name', 'student_ids'], ['class_type', 'homework']];

/** Fields of a saved class the way the form writes them, so a field nobody touched is never sent. Only the fields that are given. */
export function classAsSaved(c: Partial<Batch>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const k of ['work_date', 'class_type'] as const) if (c[k] !== undefined) out[k] = c[k];
  for (const k of ['start_time', 'end_time'] as const) if (c[k] !== undefined) out[k] = to12Hour(to24Hour(c[k]));
  if (c.class_name !== undefined) out.class_name = tidyClassName(c.class_name);
  if (c.homework !== undefined) out.homework = c.class_type === 'demo' ? '' : (c.homework || '').trim();
  if (c.class_status !== undefined) out.class_status = c.class_status || 'scheduled';
  if (c.syllabus_id !== undefined) out.syllabus_id = c.syllabus_id || null;
  if (c.student_ids !== undefined) out.student_ids = [...c.student_ids].sort();
  return out;
}

/**
 * Saves an edited class: the class, its students and its topics are one step in the database (class_log_save_checked), everything or nothing.
 * It never makes a class: one that was deleted meanwhile is an error. Somebody else changed the same: ApiError "stale" with their values.
 * Returns the class as it is now, with what other people changed.
 */
export async function saveClassChange(send: (id: string, change: ClassChange) => PromiseLike<{ data: any; error: DbError | null }>,
                                      id: string, change: ClassChange): Promise<Record<string, unknown>> {
  let r: { data: any; error: DbError | null };
  try {
    r = await send(id, change);
  } catch (err) {
    if (isNetworkError(err)) throw new SaveNotConfirmedError(id, err);
    throw err;
  }
  if (r.error) {
    if (isNetworkError(r.error)) throw new SaveNotConfirmedError(id, r.error);
    throw refusal(r.error);
  }
  if (!r.data?.ok) throw new ApiError(r.data?.status ?? 400, r.data?.message || 'Could not save.', r.data?.error, r.data?.details);
  return r.data.class;
}

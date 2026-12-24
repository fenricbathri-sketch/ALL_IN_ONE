/**
 * Saving one class log (APP-01, 2026-12-23): the class row, then its students (IDs), then its "Syllabus Covered" topics.
 *
 * A class is reported as saved only when the database confirmed every part. Before, a lost connection returned the class
 * as saved and kept it only in the device's list, which the next read from the server replaced (and staff screens, which
 * keep no device list, lost it at once). Now an unconfirmed save throws SaveNotConfirmedError: the form stays open with
 * everything typed, and Save can be pressed again. The class id is chosen once per form (BatchModal), so a retry after
 * a reply that was lost after the commit updates the same class: never a second one.
 */
import type { ClassTopic } from './curriculum';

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

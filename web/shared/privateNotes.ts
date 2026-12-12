/**
 * "My notes" (owner request 2026-12-12): every signed-in person's ONE private plain-text note. The same cleaning runs in
 * the page (typing / paste), the server and the database (public.note_plain_text), so all three agree.
 */
export const NOTE_MAX_CHARS = 20_000;
/** Autosave: this long after typing stops. */
export const NOTE_SAVE_DELAY_MS = 1_000;
/** Saves allowed per person per minute (server). */
export const NOTE_SAVES_PER_MINUTE = 60;

/** Plain text: control characters removed except tab and new line; \r\n and \r become \n. */
export function cleanNote(text: string): string {
  // eslint-disable-next-line no-control-regex
  return String(text ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g, '');
}

/** Characters as the database counts them (code points, not UTF-16 units: an emoji is one). */
export const noteLength = (text: string): number => [...text].length;

export interface NoteState {
  body: string;
  version: number;
  updated_at: string | null;
}

export type NoteSaveResult =
  | { conflict: false; version: number; updated_at: string | null; unchanged: boolean; body?: undefined }
  | { conflict: true; body: string; version: number; updated_at: string | null; unchanged?: undefined };

/** Excel start (docs/PLAN_excel_start_2026-12-21.md): what the check screen and the question cards show. Never a date of birth. */
export interface WhoClass { weekday: number; start: string; coach: string | null }
/** A person of the academy, or the row of the file, as a question shows them. */
export interface Who {
  id?: string | null; name?: string; code?: string | null; levels: number[]; batch_type?: string | null; designation?: string | null;
  has_dob: boolean; classes: WhoClass[];
}
export type AnswerKind = 'same' | 'new' | 'left_out';
/** Row key → the admin's choice on the check screen; a question without one becomes a card. */
export type Answers = Record<string, { answer: AnswerKind; id?: string }>;
export interface FileNote { sheet?: string; row?: number | null; name?: string; text: string }
export interface CheckPerson { key: string; kind: 'student' | 'coach'; name: string; code: string | null; row: number | null; action: 'new' | 'same'; changes: string[] }
export interface CheckQuestion { key: string; kind: 'student' | 'coach'; name: string; why: string; person: Who; candidates: Who[]; seats: number }
export interface StartCheck {
  file_name: string; month: string | null; month_now: { locked: boolean; classes: number } | null; fingerprint: string;
  stops: FileNote[]; notes: FileNote[]; people: CheckPerson[]; questions: CheckQuestion[];
  classes: number; seats: number; not_in_file: number;
}
/** What happened to the classes after a save, an answer or "Try again". */
export interface PlaceResult { month: string | null; placed: number; left: number; published: boolean; message: string | null }
export interface QuestionCard extends Omit<CheckQuestion, 'key'> { id: string; month: string | null; file_name: string }
export interface QuestionBoard { questions: QuestionCard[]; waiting: { import_id: string; month: string; file_name: string; seats: number }[] }

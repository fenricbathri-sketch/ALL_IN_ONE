import { apiFetch } from '../../lib/api';
import type { AnswerKind, Answers, PlaceResult, QuestionBoard, StartCheck } from '../../../shared/excelStart';

export interface SaveResult { students_new: number; students_same: number; coaches_new: number; coaches_same: number; questions: number; place: PlaceResult }
export interface StartFileBody { filename: string; base64: string }

export async function readStartFile(file: File): Promise<StartFileBody> {
  if (file.size > 8 * 1024 * 1024) throw new Error('File is larger than 8 MB.');
  const buf = new Uint8Array(await file.arrayBuffer());
  let bin = '';
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return { filename: file.name, base64: btoa(bin) };
}

export const excelStartApi = {
  check: (file: StartFileBody) => apiFetch<{ check: StartCheck }>('/api/excel-start/check', { method: 'POST', body: file }).then((r) => r.check),
  save: (file: StartFileBody, fingerprint: string, answers: Answers, publish: boolean) => apiFetch<SaveResult>('/api/excel-start/save', { method: 'POST', body: { ...file, fingerprint, answers, publish } }),
  questions: () => apiFetch<QuestionBoard>('/api/excel-start/questions'),
  answer: (id: string, answer: AnswerKind, person_id: string | undefined, new_coach: boolean) =>
    apiFetch<{ notes: string[]; place: PlaceResult }>(`/api/excel-start/questions/${id}`, { method: 'POST', body: { answer, person_id, new_coach } }),
  retry: (importId: string) => apiFetch<{ place: PlaceResult }>(`/api/excel-start/${importId}/retry`, { method: 'POST' }),
  close: (importId: string) => apiFetch(`/api/excel-start/${importId}/close`, { method: 'POST' }),
};

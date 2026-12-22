/** The words of "Create batch" (Action Center, both views): a date that does not fit is left out and named (owner 2026-12-21). */
import { shortDate } from '../../absences/api';

export const batchConfirmText = (title?: string, day?: string) =>
  `${title}. One class is created on each ${day} left in the month. When the coach already teaches this level and type then, the students join that class. A date that does not fit is left out, and you see which.`;

export function batchCreatedText(res: { created_classes?: number; joined_classes?: number; left_out?: { date: string; why: string }[] }): string {
  const made = res.created_classes || 0;
  const joined = res.joined_classes || 0;
  const out = res.left_out || [];
  const parts = [made ? `${made} new class${made === 1 ? '' : 'es'}` : '', joined ? `${joined} joined` : ''].filter(Boolean).join(', ');
  return `Batch created: ${parts || '0 classes'}.${out.length ? ` Left out: ${out.map((x) => shortDate(x.date)).join(', ')} (${out[0].why.replace(/\.$/, '')}).` : ''}`;
}

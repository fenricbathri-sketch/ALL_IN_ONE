/**
 * The class list of the Coach attendance page and its drawer (brief 1.5): date, time beside it, class type, level and
 * students / batch as the coach sees them, Regular / Extra, status + the students' hint, and the admin's verify control.
 * Everything shown is the stored snapshot of the class, so a past month reads as it was.
 */
import React, { useState } from 'react';
import { Check, Trophy } from 'lucide-react';
import { Alert, Badge, BadgeTone, Button, EmptyState, Textarea, cx } from '../../components/ui';
import { displayStudentName } from '../../../shared/names';
import { COACH_ATT_STATUSES, CoachAttStatus, dayLabelOf } from '../../../shared/coachAttendance';
import { clock } from '../sessions/api';
import { StudentName } from '../students/StudentPanel';
import { coachAtt, CoachAttRow } from './api';
import { academyZone } from '../../../shared/zone';
import { levelText } from '../../../shared/levels';

export const STATUS_TONE: Record<CoachAttStatus, BadgeTone> = { PRESENT: 'success', ABSENT: 'danger', PENDING: 'warning', CANCELLED: 'neutral' };
export const STATUS_TEXT: Record<CoachAttStatus, string> = { PRESENT: 'Present', ABSENT: 'Absent / Leave', PENDING: 'Pending', CANCELLED: 'Cancelled' };

/** BREAK_HANDOVER Part 6.1: a class handed over because of the coach's own break / leave reads "Absent (Break)" / "Absent (Leave)". */
export const statusText = (r: Pick<CoachAttRow, 'status' | 'student_attendance_summary'>) => {
  const leave = r.status === 'ABSENT' ? r.student_attendance_summary?.leave : null;
  return leave === 'break' ? 'Absent (Break)' : leave === 'short_leave' ? 'Absent (Leave)' : STATUS_TEXT[r.status];
};

export const timeRange = (r: Pick<CoachAttRow, 'start_time' | 'end_time'>) =>
  r.end_time ? `${clock(r.start_time)} – ${clock(r.end_time)}` : clock(r.start_time);

export const ClassRows: React.FC<{
  rows: CoachAttRow[];
  today: string;
  onVerified: (record: CoachAttRow) => void;
  empty?: string;
}> = ({ rows, today, onVerified, empty = 'No classes' }) => {
  const [open, setOpen] = useState<string | null>(null);
  if (!rows.length) return <EmptyState compact title={empty} />;
  return (
    <ul className="divide-y divide-border">
      {rows.map((r) => (
        <Row key={r.id} r={r} today={today} open={open === r.id} onToggle={() => setOpen(open === r.id ? null : r.id)}
          onVerified={(x) => { setOpen(null); onVerified(x); }} />
      ))}
    </ul>
  );
};

const Row: React.FC<{ r: CoachAttRow; today: string; open: boolean; onToggle: () => void; onVerified: (r: CoachAttRow) => void }> = ({ r, today, open, onToggle, onVerified }) => {
  const snap = r.batch_or_student_snapshot || {};
  const students = snap.students || [];
  const title = snap.title || snap.batch_label || r.level_snapshot || 'Class';
  const hint = r.student_attendance_summary;
  // Once an admin has decided, the students' hint is only context: show the count, not the "verify" prompt.
  const hintText = [hint?.label, r.status_source === 'ADMIN_VERIFIED' ? null : hint?.hint].filter(Boolean).join(' · ');
  return (
    <li className="py-3" data-class-date={r.class_date}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1 basis-56">
          <div className="text-sm font-semibold text-fg">
            {dayLabelOf(r.class_date)}
            <span className="ml-2 font-mono font-medium text-fg-muted">{timeRange(r)}</span>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-1.5">
            {r.is_tournament && <Badge tone="warning"><Trophy className="w-3 h-3" aria-hidden /> Tournament</Badge>}
            {r.class_type_snapshot && <Badge>{r.class_type_snapshot}</Badge>}
            {r.level_snapshot && <Badge>{levelText(r.level_snapshot)}</Badge>}
            <Badge tone={r.class_origin === 'EXTRA' ? 'primary' : 'neutral'}>{r.class_origin === 'EXTRA' ? 'Extra' : 'Regular'}</Badge>
            <span className="text-sm text-fg">{title}</span>
          </div>
          <div className="mt-0.5 text-xs text-fg-muted break-words">
            {students.length
              ? students.map((s, i) => (
                  <React.Fragment key={s.id || `x${i}`}>
                    {i ? ', ' : ''}
                    {s.id ? <StudentName id={s.id}>{displayStudentName(s.name)}</StudentName> : s.name}
                    {s.makeup ? ' (C)' : ''}
                  </React.Fragment>
                ))
              : 'No students listed'}
          </div>
          {hintText && <div className="mt-0.5 text-xs text-fg-muted">{hintText}</div>}
          {r.notes && <div className="mt-0.5 text-xs text-fg">Note: {r.notes}</div>}
          {r.status_source === 'ADMIN_VERIFIED' && (
            <div className="mt-0.5 text-xs text-success-700 inline-flex items-center gap-1">
              <Check className="w-3 h-3" aria-hidden /> Verified{r.verified_by_name ? ` by ${r.verified_by_name}` : ''}
              {r.verified_at ? ` on ${new Date(r.verified_at).toLocaleDateString(undefined, { timeZone: academyZone(), day: 'numeric', month: 'short' })}` : ''}
            </div>
          )}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Badge tone={STATUS_TONE[r.status]} title={r.status === 'ABSENT' && hint?.cover_coach ? `Handed over to ${hint.cover_coach}` : undefined}>{statusText(r)}</Badge>
          <Button size="sm" aria-expanded={open} onClick={onToggle}>{open ? 'Close' : r.status_source === 'ADMIN_VERIFIED' ? 'Change' : 'Verify'}</Button>
        </div>
      </div>
      {open && <VerifyForm r={r} today={today} onVerified={onVerified} />}
    </li>
  );
};

/** One click on a status saves it (with the note), audited by the server. */
const VerifyForm: React.FC<{ r: CoachAttRow; today: string; onVerified: (r: CoachAttRow) => void }> = ({ r, today, onVerified }) => {
  const [note, setNote] = useState(r.notes || '');
  const [busy, setBusy] = useState<CoachAttStatus | null>(null);
  const [error, setError] = useState('');
  const future = r.class_date > today;
  const save = async (status: CoachAttStatus) => {
    setBusy(status);
    setError('');
    try {
      const res = await coachAtt.verify(r.id, status, note.trim());
      onVerified(res.record);
    } catch (e: any) {
      setError(e.message);
      setBusy(null);
    }
  };
  return (
    <div className="mt-2 rounded-md border border-border bg-surface-muted p-3 space-y-2">
      <Textarea rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} aria-label="Note (optional)" placeholder="Note (optional)" />
      {error && <Alert tone="danger">{error}</Alert>}
      <div className="flex flex-wrap gap-2" role="group" aria-label={`Set the status of ${dayLabelOf(r.class_date)}, ${clock(r.start_time)}`}>
        {COACH_ATT_STATUSES.map((s) => (
          <Button
            key={s}
            size="sm"
            data-verify={s}
            loading={busy === s}
            disabled={busy !== null || (s === 'PRESENT' && future)}
            className={cx(r.status === s && 'ring-2 ring-focus')}
            onClick={() => void save(s)}
          >
            {STATUS_TEXT[s]}
          </Button>
        ))}
      </div>
      {future && <p className="text-xs text-fg-muted">This class has not happened yet, so it cannot be marked Present.</p>}
    </div>
  );
};

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLiveVersion } from '../lib/useLiveVersion';
import { useSearchParams } from 'react-router-dom';
import { displayCoachName, displayStudentName } from '../../shared/names';
import { Check, CheckCheck, CheckSquare, Keyboard, MessageSquare, X } from 'lucide-react';
import { Alert, Badge, Button, Card, EmptyState, Field, Input, Modal, PageHeader, Skeleton, Tabs, Textarea, cx, RefreshButton } from '../components/ui';
import { AttendanceRequest, attendanceApi, STATUS_LABEL, STATUS_TONE } from '../features/attendance/api';
import { DirectEntry } from '../features/attendance/DirectEntry';
import { ChooseApprovers } from '../features/attendance/ChooseApprovers';
import { clock } from '../features/sessions/api';
import { addDays, todayISO } from '../features/schedule/shared';
import { StudentName, StudentNames } from '../features/students/StudentPanel';
import { BarChart, C, ChartCard, SegmentedBar } from '../components/charts';

type Tab = 'inbox' | 'direct' | 'reviewed';

/** Approvals (NAVIGATION.md → Smart approvals). */
export const ApprovalsPage: React.FC = () => {
  const [params, setParams] = useSearchParams();
  const tab = (params.get('tab') as Tab) || 'inbox';
  return (
    <>
      <PageHeader
        title="Approvals"
        icon={<CheckSquare className="w-5 h-5" />}
        description="Attendance requests from everyone who teaches. Only approved attendance counts against a student's monthly quota. Only the chosen approvers see this page."
        actions={<><RefreshButton size="md" /><ChooseApprovers /></>}
      />
      <Tabs<Tab>
        value={tab}
        onChange={(t) => setParams({ tab: t })}
        tabs={[
          { id: 'inbox', label: 'Waiting for review' },
          { id: 'direct', label: 'Record attendance directly' },
          { id: 'reviewed', label: 'Recently reviewed' },
        ]}
      />
      {tab === 'inbox' && <Inbox />}
      {tab === 'direct' && <DirectEntry />}
      {tab === 'reviewed' && <Reviewed />}
    </>
  );
};

const fmtDay = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' });

const Inbox: React.FC = () => {
  const [rows, setRows] = useState<AttendanceRequest[] | null>(null);
  const [error, setError] = useState('');
  /** Apart from `error` (a refused review): it goes away by itself when the list loads again. */
  const [loadError, setLoadError] = useState('');
  const [notice, setNotice] = useState('');
  const [focus, setFocus] = useState(0);
  const [busy, setBusy] = useState(false);
  const [rejecting, setRejecting] = useState<AttendanceRequest | null>(null);
  const cardRefs = useRef<(HTMLDivElement | null)[]>([]);
  // per request: set of student ids to REJECT, with reasons
  const [rejectSel, setRejectSel] = useState<Record<string, Record<string, string>>>({});
  // per request: the approver's note to the coach (optional; the coach reads it on My requests)
  const [replyNote, setReplyNote] = useState<Record<string, string>>({});
  /** APP-07: more pending requests than one page: the oldest are shown; the rest appear as these are reviewed. */
  const [more, setMore] = useState(false);

  const load = useCallback(() => {
    return attendanceApi
      .requests({ status: 'pending' })
      .then((r) => {
        setLoadError('');
        setMore(Boolean(r.more));
        setRows(r.requests.sort((a, b) => (a.class_date === b.class_date ? a.start_time.localeCompare(b.start_time) : a.class_date.localeCompare(b.class_date))));
      })
      .catch((e) => {
        setLoadError(e.message);
        setRows((x) => x || []); // never "Nothing waiting" because a reload failed
      });
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  // other approvers review too: the inbox follows the shared refresh check (it used to ask every 30 s)
  useLiveVersion(load, ['attendance', 'schedule', 'sessions']);

  const matching = useMemo(() => (rows || []).filter((r) => r.matches_schedule), [rows]);

  const review = useCallback(
    async (r: AttendanceRequest) => {
      const rej: Record<string, string> = rejectSel[r.id] || {};
      const missing = Object.entries(rej).filter(([, reason]) => !reason.trim());
      if (missing.length) {
        setError('Give a reason for every unticked student.');
        return;
      }
      setBusy(true);
      setError('');
      try {
        const res = await attendanceApi.review(
          r.id,
          r.students.filter((s) => !(s.id in rej)).map((s) => s.id),
          Object.entries(rej).map(([student_id, reason]) => ({ student_id, reason })),
          replyNote[r.id]?.trim() || undefined
        );
        setNotice(`${displayCoachName(r.coach_name)} · ${clock(r.start_time)}: ${STATUS_LABEL[res.status as keyof typeof STATUS_LABEL] || res.status}.${res.already_counted?.length ? ` ${res.already_counted.length} already counted (no second deduction).` : ''}`);
        load();
      } catch (e: any) {
        setError(e.message);
        load();
      } finally {
        setBusy(false);
      }
    },
    [rejectSel, replyNote, load]
  );

  // Keyboard: J / K move, A approve, R reject.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!rows?.length || (e.target as HTMLElement)?.closest('input, textarea, select, [role=dialog]')) return;
      const k = e.key.toLowerCase();
      if (k === 'j' || k === 'k') {
        e.preventDefault();
        const n = Math.max(0, Math.min(rows.length - 1, focus + (k === 'j' ? 1 : -1)));
        setFocus(n);
        cardRefs.current[n]?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      } else if (k === 'a' && rows[focus]) {
        e.preventDefault();
        review(rows[focus]);
      } else if (k === 'r' && rows[focus]) {
        e.preventDefault();
        setRejecting(rows[focus]);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [rows, focus, review]);

  if (rows === null)
    return (
      <Card>
        <Skeleton lines={6} />
      </Card>
    );

  let index = -1;
  const byDate = new Map<string, AttendanceRequest[]>();
  rows.forEach((r) => byDate.set(r.class_date, [...(byDate.get(r.class_date) || []), r]));

  return (
    <>
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <Button
          variant="primary"
          icon={<CheckCheck className="w-4 h-4" />}
          disabled={!matching.length || busy}
          onClick={async () => {
            setBusy(true);
            setError('');
            try {
              const r = await attendanceApi.approveMatching(matching.map((m) => m.id));
              setNotice(`Approved ${r.approved.length} request${r.approved.length === 1 ? ' that matches' : 's that match'} the schedule exactly.${r.skipped.length ? ` ${r.skipped.length} need individual review.` : ''}`);
              load();
            } catch (e: any) {
              setError(e.message);
            } finally {
              setBusy(false);
            }
          }}
        >
          Approve all that match the schedule ({matching.length}{more ? ' shown' : ''})
        </Button>
        {more && (
          <span className="text-xs text-fg-muted" role="status">
            More requests are waiting: the oldest {rows?.length ?? 0} are shown; newer ones appear as these are reviewed.
          </span>
        )}
        <span className="text-xs text-fg-muted inline-flex items-center gap-1">
          <Keyboard className="w-3.5 h-3.5" /> J / K move · A approve · R reject
        </span>
      </div>
      {notice && <Alert tone="success" className="mb-3">{notice}</Alert>}
      {(error || loadError) && <Alert tone="danger" className="mb-3">{error || loadError}</Alert>}
      {rows.length > 0 && <InboxCharts rows={rows} />}
      {rows.length === 0 ? (
        <Card>
          <EmptyState icon={<Check className="w-5 h-5" />} title="Nothing waiting" message="New requests appear here as coaches finish their classes." />
        </Card>
      ) : (
        <div className="space-y-5">
          {[...byDate.entries()].map(([day, list]) => (
            <section key={day}>
              <h2 className="text-sm font-semibold text-fg mb-2">{fmtDay(day)}</h2>
              <div className="space-y-2">
                {list.map((r) => {
                  index += 1;
                  const i = index;
                  const rej = rejectSel[r.id] || {};
                  return (
                    <div key={r.id} ref={(el) => { cardRefs.current[i] = el; }} onClick={() => setFocus(i)}>
                      <Card className={cx(i === focus && 'ring-2 ring-focus')}>
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <div className="text-sm font-semibold text-fg">
                              {displayCoachName(r.coach_name)} · {clock(r.start_time)} · {r.batch_label || 'Class'}
                            </div>
                            <div className="flex flex-wrap gap-1 mt-1">
                              {r.matches_schedule && <Badge tone="success">Matches the schedule</Badge>}
                              {r.flags.unscheduled && <Badge tone="warning">Not in the schedule</Badge>}
                              {r.flags.wrong_coach && <Badge tone="danger">Different coach than scheduled</Badge>}
                              {r.flags.wrong_date && <Badge tone="danger">Different date than scheduled</Badge>}
                              {r.flags.extra.length > 0 && <Badge tone="warning">{r.flags.extra.length} extra</Badge>}
                              {r.flags.absent.length > 0 && <Badge>{r.flags.absent.length} absent</Badge>}
                            </div>
                          </div>
                          <div className="flex gap-1">
                            <Button size="sm" variant="success" icon={<Check className="w-3.5 h-3.5" />} disabled={busy} onClick={() => review(r)}>
                              {Object.keys(rej).length ? 'Save decisions' : 'Approve'}
                            </Button>
                            <Button size="sm" variant="ghost" icon={<X className="w-3.5 h-3.5" />} onClick={() => setRejecting(r)}>
                              Reject
                            </Button>
                          </div>
                        </div>
                        <ul className="mt-3 space-y-1">
                          {r.students.map((s) => {
                            const isExtra = r.flags.extra.includes(s.id);
                            const rejected = s.id in rej;
                            return (
                              <li key={s.id} className="flex flex-wrap items-center gap-2 text-sm">
                                <label className="inline-flex items-center gap-2 cursor-pointer">
                                  <input
                                    type="checkbox"
                                    className="w-4 h-4 accent-[var(--cm-primary)]"
                                    checked={!rejected}
                                    onChange={() =>
                                      setRejectSel((all) => {
                                        const cur = { ...(all[r.id] || {}) };
                                        if (rejected) delete cur[s.id];
                                        else cur[s.id] = '';
                                        return { ...all, [r.id]: cur };
                                      })
                                    }
                                  />
                                  <span className={cx('text-fg', rejected && 'line-through text-fg-muted')}><StudentName id={s.id}>{displayStudentName(s.full_name)}</StudentName></span>
                                </label>
                                {isExtra && <Badge tone="warning">not on the schedule</Badge>}
                                {s.over_quota && <Badge tone="warning" title="This student already has all the month's classes. Approving is allowed: it counts as an extra class (make-up or extra given by an admin).">extra class</Badge>}
                                {rejected && (
                                  <Input
                                    className="max-w-xs h-8 py-1"
                                    placeholder="Reason (required)"
                                    value={rej[s.id]}
                                    onChange={(e) => setRejectSel((all) => ({ ...all, [r.id]: { ...(all[r.id] || {}), [s.id]: e.target.value } }))}
                                    invalid={!rej[s.id]?.trim()}
                                  />
                                )}
                              </li>
                            );
                          })}
                          {r.flags.absent.map((a) => (
                            <li key={a.id} className="text-sm text-fg-muted pl-6">
                              <StudentName id={a.id}>{displayStudentName(a.full_name)}</StudentName> <span className="text-xs">— scheduled, not marked present</span>
                            </li>
                          ))}
                        </ul>
                        <CoachNote note={r.coach_note} />
                        <div className="mt-3">
                          <label htmlFor={`reply-${r.id}`} className="block text-xs font-medium text-fg-muted mb-1">Note to the coach (optional, shown on their My requests)</label>
                          <Input
                            id={`reply-${r.id}`}
                            className="h-8 py-1"
                            maxLength={1000}
                            placeholder="Enter a note for the coach"
                            value={replyNote[r.id] || ''}
                            onChange={(e) => setReplyNote((all) => ({ ...all, [r.id]: e.target.value }))}
                          />
                        </div>
                      </Card>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
      {rejecting && (
        <RejectAll
          req={rejecting}
          onClose={() => setRejecting(null)}
          onDone={(msg) => {
            setRejecting(null);
            setNotice(msg);
            load();
          }}
        />
      )}
    </>
  );
};

/** The coach's note for the admin, written with the class (Finish class → Notes). */
const CoachNote: React.FC<{ note: string | null }> = ({ note }) =>
  note ? (
    <p className="mt-3 flex items-start gap-2 rounded-md bg-surface-muted px-3 py-2 text-sm text-fg">
      <MessageSquare className="w-4 h-4 mt-0.5 shrink-0 text-fg-muted" aria-hidden />
      <span><span className="font-medium">Coach's note:</span> {note}</span>
    </p>
  ) : null;

const RejectAll: React.FC<{ req: AttendanceRequest; onClose: () => void; onDone: (msg: string) => void }> = ({ req, onClose, onDone }) => {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <Modal
      open
      onClose={onClose}
      size="sm"
      title="Reject this request?"
      description={`${displayCoachName(req.coach_name)} · ${clock(req.start_time)} · ${req.students.length} students`}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant="danger"
            loading={busy}
            disabled={!reason.trim()}
            onClick={async () => {
              setBusy(true);
              try {
                await attendanceApi.review(req.id, [], req.students.map((s) => ({ student_id: s.id, reason: reason.trim() })));
                onDone('Request rejected. The coach sees the reason.');
              } catch (e: any) {
                setError(e.message);
              } finally {
                setBusy(false);
              }
            }}
          >
            Reject
          </Button>
        </>
      }
    >
      <Field label="Reason" htmlFor="rej-reason" required hint="Shown to the coach.">
        <Textarea id="rej-reason" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Why this class can't be approved" autoFocus />
      </Field>
      {error && <Alert tone="danger" className="mt-3">{error}</Alert>}
    </Modal>
  );
};

const Reviewed: React.FC = () => {
  const [rows, setRows] = useState<AttendanceRequest[] | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(() =>
    attendanceApi
      .requests({ status: 'all', from: addDays(todayISO(), -14) })
      .then((r) => {
        setError('');
        setRows(r.requests.filter((x) => x.status !== 'pending'));
      })
      .catch((e) => setError(e.message)), []);
  useEffect(() => {
    void load();
  }, [load]);
  useLiveVersion(load, ['attendance', 'sessions']);
  if (rows === null && error) return <Alert tone="danger">{error}</Alert>;
  if (rows === null)
    return (
      <Card>
        <Skeleton lines={5} />
      </Card>
    );
  if (!rows.length)
    return (
      <Card>
        <EmptyState title="Nothing reviewed in the last 14 days" />
      </Card>
    );
  return (
    <Card padded={false}>
      <ul className="divide-y divide-border">
        {rows.map((r) => (
          <li key={r.id} className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-sm">
            <span className="min-w-0">
              <span className="font-medium text-fg">{displayCoachName(r.coach_name)}</span> · {fmtDay(r.class_date)} · {clock(r.start_time)} · {r.batch_label || 'Class'}
              <span className="block text-xs text-fg-muted"><StudentNames people={r.students.map((s) => ({ id: s.id, label: displayStudentName(s.full_name), after: s.decision === 'rejected' ? ` ✗ ${s.reject_reason || ''}` : '' }))} /></span>
              {r.coach_note && <span className="block text-xs text-fg-muted mt-1">Coach's note: {r.coach_note}</span>}
              {r.review_note && <span className="block text-xs text-fg-muted mt-0.5">Note to the coach: {r.review_note}</span>}
            </span>
            <Badge tone={STATUS_TONE[r.status]}>{STATUS_LABEL[r.status]}</Badge>
          </li>
        ))}
      </ul>
    </Card>
  );
};

/** Inbox charts (UI_REDESIGN_PROMPT.md section 6): how old the waiting requests are, whose they are, and how many the
 * one-click approval can clear. Drawn from the same list the inbox shows, so a review elsewhere redraws them. */
const AGE_BANDS = ['Today', '1 day', '2 days', '3–6 days', '7+ days'];
const InboxCharts: React.FC<{ rows: AttendanceRequest[] }> = ({ rows }) => {
  const today = todayISO();
  const age = (d: string) => Math.max(0, Math.round((new Date(`${today}T00:00:00`).getTime() - new Date(`${d}T00:00:00`).getTime()) / 86_400_000));
  const band = (n: number) => (n === 0 ? 0 : n === 1 ? 1 : n === 2 ? 2 : n <= 6 ? 3 : 4);
  const ages = AGE_BANDS.map(() => 0);
  rows.forEach((r) => (ages[band(age(r.class_date))] += 1));
  const byCoach = new Map<string, number>();
  rows.forEach((r) => byCoach.set(displayCoachName(r.coach_name), (byCoach.get(displayCoachName(r.coach_name)) || 0) + 1));
  const coaches = [...byCoach.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
  const match = rows.filter((r) => r.matches_schedule).length;
  return (
    <div className="grid lg:grid-cols-5 gap-4 mb-4">
      <ChartCard className="lg:col-span-2" title="How long they have waited" subtitle={`${rows.length} requests, by class date`} live={['attendance']}
        table={{ columns: ['Waiting', 'Requests'], rows: AGE_BANDS.map((b, i) => [b, ages[i]]) }}>
        <BarChart height={160} ariaLabel="Waiting requests by age" data={AGE_BANDS.map((b, i) => ({ label: b, values: [ages[i]] }))}
          series={[{ key: 'n', label: 'Requests', color: C.accent }]} highlight={ages[4] ? 4 : ages[3] ? 3 : undefined} />
      </ChartCard>
      <ChartCard className="lg:col-span-3" title="Whose requests" subtitle="Top coaches by waiting requests" live={['attendance']}
        table={{ columns: ['Coach', 'Requests'], rows: coaches }}>
        <BarChart horizontal endLabels ariaLabel="Waiting requests per coach" data={coaches.map(([n, v]) => ({ label: n, values: [v] }))}
          series={[{ key: 'n', label: 'Requests', color: C.accent }]} />
        <div className="mt-4">
          <SegmentedBar ariaLabel="Requests that match the schedule" parts={[
            { key: 'm', label: 'Match the schedule (one click)', value: match, color: C.good },
            { key: 'r', label: 'Need a look', value: rows.length - match, color: C.warning },
          ]} />
        </div>
      </ChartCard>
    </div>
  );
};

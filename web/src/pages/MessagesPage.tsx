import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { PersonPicker } from '../components/people/PersonPicker';
import { useCoaches } from '../features/schedule/lookups';
import { Copy, MessageSquare, Send, Share2 } from 'lucide-react';
import { Alert, Button, Card, EmptyState, FilterBar, PageHeader, RefreshButton, Skeleton, Tabs } from '../components/ui';
import { engine } from '../features/schedule/engineApi';
import { EngineView, useEngine } from '../features/schedule/useEngine';
import { DatePicker, todayISO } from '../features/schedule/shared';
import { MonthBar } from '../features/schedule/MonthBar';
import { DispatchDialog } from '../features/schedule/DispatchDialog';
import { screenMonth } from '../lib/scheduleMonth';
import { displayCoachName } from '../../shared/names';
import { copyToClipboard, shareToWhatsApp } from '../lib/reportUtils';
import { DailyReportSection } from '../components/DailyReportSection';
import { allDaysText, buildDayMessages } from '../../shared/messages';
import { Toggle, StatCard } from '../components/ui';
import { useChangedAt } from '../lib/useLiveVersion';
import { useLatest } from '../lib/useLatest';
import { getSupabase } from '../lib/supabase';
import { NEUTRAL_THEME } from '../lib/themes';
import type { Batch, CoachDirectoryEntry } from '../types';
import { BarChart, C, ChartCard, KpiRow, StatTile } from '../components/charts';

type Tab = 'days' | 'coach' | 'academy' | 'daily';

/**
 * ONE Messages page (ARCHITECTURE §4): the engine's WhatsApp coach schedule (+ whole-academy text) and
 * the coach-workspace daily class report, each with copy / share.
 * A text never changes by itself while somebody copies it (owner 2026-12-21): the page says that something changed, and
 * Refresh loads the latest.
 */
export const MessagesPage: React.FC = () => {
  const [params, setParams] = useSearchParams();
  const tab = (params.get('tab') as Tab) || 'days';
  // One month for the three schedule texts, the same month as the Schedule pages (M0.02)
  const month = params.get('month') || screenMonth();
  const setMonth = (m: string) => setParams((p) => {
    p.set('month', m);
    return p;
  });
  return (
    <>
      <PageHeader title="Messages" icon={<MessageSquare className="w-5 h-5" />} description="Ready-to-send WhatsApp texts: coach schedules and daily class reports." actions={<RefreshButton />} />
      <Tabs<Tab>
        value={tab}
        onChange={(t) => setParams((p) => {
          p.set('tab', t);
          return p;
        })}
        tabs={[
          { id: 'days', label: 'By day' },
          { id: 'coach', label: 'Coach schedule' },
          { id: 'academy', label: 'Whole academy' },
          { id: 'daily', label: 'Daily class report' },
        ]}
      />
      {tab !== 'daily' && <MonthBar month={month} onMonth={setMonth} />}
      {tab === 'days' && <ByDay month={month} />}
      {tab === 'coach' && <CoachSchedule month={month} />}
      {tab === 'academy' && <AcademyMessage month={month} />}
      {tab === 'daily' && <DailyReport />}
    </>
  );
};

/** "The schedule changed, press Refresh" — until the text on screen was asked for after the change. */
const ChangedNote: React.FC<{ changedAt: number; loadedFrom: number; what?: string }> = ({ changedAt, loadedFrom, what = 'The schedule' }) => {
  if (!loadedFrom || changedAt <= loadedFrom) return null;
  return (
    <div className="mb-3">
      <Alert tone="warning">{what} changed. This is still the earlier text: press Refresh to load the latest.</Alert>
    </div>
  );
};

const MessageBox: React.FC<{ text: string }> = ({ text }) => {
  const [copied, setCopied] = useState(false);
  return (
    <Card>
      <div className="flex flex-wrap gap-2 mb-3">
        <Button
          icon={<Copy className="w-4 h-4" />}
          onClick={async () => {
            if (await copyToClipboard(text)) {
              setCopied(true);
              setTimeout(() => setCopied(false), 2500);
            }
          }}
        >
          {copied ? 'Copied' : 'Copy'}
        </Button>
        <Button variant="success" icon={<Send className="w-4 h-4" />} onClick={() => shareToWhatsApp(text)}>
          Share to WhatsApp
        </Button>
      </div>
      <pre className="whitespace-pre-wrap text-sm font-mono bg-surface-muted rounded-md p-3 max-h-[60vh] overflow-y-auto text-fg">{text}</pre>
    </Card>
  );
};

const CoachSchedule: React.FC<{ month: string }> = ({ month }) => {
  const coachRows = useCoaches();
  const [coach, setCoach] = useState('');
  const [dispatch, setDispatch] = useState(false);
  const { state, reload, loadedFrom } = useEngine(() => Promise.all([engine.effective(month), engine.activeSchedule(month).catch(() => null)]), [month]);
  const changedAt = useChangedAt(reload);
  // A new month: pick the coach again (their text is for one month)
  useEffect(() => setCoach(''), [month]);

  return (
    <>
    {!coach && <ChangedNote changedAt={changedAt} loadedFrom={loadedFrom} />}
    <EngineView state={state} reload={reload}>
      {([eff, active]: [any, any]) => {
        const scheduleId = active?.schedule_id || active?.schedule?.schedule_id;
        return (
          <>
            <FilterBar>
              <div className="w-72">
                <PersonPicker kind="coach" aria-label="Coach" placeholder="Choose a coach"
                  value={coachRows.find((c) => c.engine_key.toUpperCase() === coach.toUpperCase())?.profile_id || null}
                  onChange={(id) => setCoach(coachRows.find((x) => x.profile_id === id)?.engine_key || '')} />
              </div>
              {coach && scheduleId && (
                <Button variant="primary" icon={<Share2 className="w-4 h-4" />} onClick={() => setDispatch(true)}>Send… (Excel + calendar + WhatsApp)</Button>
              )}
            </FilterBar>
            <DispatchDialog open={dispatch} onClose={() => setDispatch(false)} coach={coach} scheduleId={scheduleId || null} month={month} />
            {!coach ? (
              (eff.coach_summaries || []).length ? (() => {
                const list: { coach_name: string; classes_scheduled: number }[] = [...(eff.coach_summaries || [])].sort((a: any, b: any) => b.classes_scheduled - a.classes_scheduled);
                const total = list.reduce((a, c) => a + (c.classes_scheduled || 0), 0);
                return (
                  <>
                  {/* Messages are copied or shared outside the app, so there is no "sent" count; these come from the month's schedule */}
                  <KpiRow className="mb-4">
                    <StatTile label="Coaches with classes" value={list.filter((c) => c.classes_scheduled > 0).length} hint={`of ${list.length} in the schedule`} />
                    <StatTile label="Classes this month" value={total} hint="across every coach's message" />
                    <StatTile label="Most classes" value={list[0]?.classes_scheduled ?? 0} hint={list[0] ? displayCoachName(list[0].coach_name) : undefined} />
                  </KpiRow>
                  <ChartCard title="Classes per coach this month" subtitle="Click a coach to open their message" live={['schedule']}
                    table={{ columns: ['Coach', 'Classes'], rows: list.map((c) => [displayCoachName(c.coach_name), c.classes_scheduled]) }}>
                    <BarChart horizontal endLabels ariaLabel="Classes per coach" data={list.map((c) => ({ label: displayCoachName(c.coach_name), values: [c.classes_scheduled || 0] }))}
                      series={[{ key: 'n', label: 'Classes', color: C.accent }]} onSelect={(i) => setCoach(list[i].coach_name)} />
                  </ChartCard>
                  </>
                );
              })() : (
                <Card>
                  <EmptyState title="Choose a coach" message="Their schedule for the month appears here, ready to send." />
                </Card>
              )
            ) : (
              <CoachText key={`${month} ${coach}`} month={month} coach={coach} />
            )}
          </>
        );
      }}
    </EngineView>
    </>
  );
};

/** One coach's text for the month: loaded when the coach is picked and again with Refresh (it finds the newest plan itself). */
const CoachText: React.FC<{ month: string; coach: string }> = ({ month, coach }) => {
  const { state, reload, loadedFrom } = useEngine(async () => {
    const active: any = await engine.activeSchedule(month);
    const scheduleId = active?.schedule_id || active?.schedule?.schedule_id;
    if (!scheduleId) throw new Error('No schedule for this month yet (Schedule → Month Plans).');
    const r: any = await engine.coachWhatsApp(scheduleId, coach, month);
    return String(r.message || r.text || r.whatsapp || r.whatsapp_text || '');
  }, [month, coach]);
  const changedAt = useChangedAt(reload);
  return (
    <>
      <ChangedNote changedAt={changedAt} loadedFrom={loadedFrom} />
      <EngineView state={state} reload={reload}>
        {(text: string) => (text ? <MessageBox text={text} /> : <Card><EmptyState title="No classes this month" /></Card>)}
      </EngineView>
    </>
  );
};

const AcademyMessage: React.FC<{ month: string }> = ({ month }) => {
  const { state, reload, loadedFrom } = useEngine(() => engine.effective(month), [month]);
  const changedAt = useChangedAt(reload);
  return (
    <>
      <ChangedNote changedAt={changedAt} loadedFrom={loadedFrom} />
      <EngineView state={state} reload={reload}>
        {(eff: any) => (eff.whatsapp_plain_text ? <MessageBox text={eff.whatsapp_plain_text} /> : <Card><EmptyState title="No classes this month" /></Card>)}
      </EngineView>
    </>
  );
};

/** The coach-workspace daily report, for any coach (staff can read every coach's class log). */
const DailyReport: React.FC = () => {
  const [date, setDate] = useState(todayISO());
  const [coaches, setCoaches] = useState<CoachDirectoryEntry[]>([]);
  const [coachId, setCoachId] = useState('');
  const [batches, setBatches] = useState<Batch[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    getSupabase()!
      .rpc('student_coach_directory')
      .then(({ data, error: e }) => {
        if (e) setError(e.message);
        setCoaches(((data || []) as CoachDirectoryEntry[]).filter((c) => c.active));
      });
  }, []);

  const [loadedFrom, setLoadedFrom] = useState(0);
  const latest = useLatest();
  const load = () => {
    if (!coachId) return;
    const mine = latest();
    const from = Date.now();
    return getSupabase()!
      .from('batches')
      .select('id, user_id, syllabus_id, work_date, start_time, end_time, class_name, topic, homework, class_type, class_status, notes, created_at, updated_at')
      .eq('user_id', coachId)
      .eq('work_date', date)
      .is('deleted_at', null)
      .then(({ data, error: e }) => {
        if (!mine()) return;
        setError(e?.message || '');
        if (e) return; // a refresh that failed keeps the text on screen
        setBatches((data || []) as Batch[]);
        setLoadedFrom(from);
      });
  };
  useEffect(() => {
    setBatches(null);
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coachId, date]);
  const changedAt = useChangedAt(load, ['class_logs']);

  const theme = useMemo(() => ({ name: 'Monday' as const, ...NEUTRAL_THEME }), []);
  return (
    <>
      <FilterBar>
        <DatePicker value={date} onChange={setDate} />
        <div className="w-72">
          <PersonPicker kind="coach" aria-label="Coach" placeholder="Choose a coach" value={coachId || null} onChange={(id) => setCoachId(id || '')} />
        </div>
      </FilterBar>
      {error && <Alert tone="danger">{error}</Alert>}
      {coachId && <ChangedNote changedAt={changedAt} loadedFrom={loadedFrom} what="The class log" />}
      {!coachId ? (
        <Card>
          <EmptyState title="Choose a coach" message="Their logged classes for the day become a WhatsApp report (demo classes are never included)." />
        </Card>
      ) : batches === null && error ? null : batches === null ? (
        <Card>
          <Skeleton lines={5} />
        </Card>
      ) : (
        <Card padded={false}>
          <DailyReportSection currentDateStr={date} batches={batches} theme={theme} />
        </Card>
      )}
    </>
  );
};

/** One card per date with a Copy each (the earlier scheduler's Output 1): markers C · Changed · 🏆, "Changed only", hide markers in the copy. */
const ByDay: React.FC<{ month: string }> = ({ month }) => {
  const [hide, setHide] = useState(false);
  const [changedOnly, setChangedOnly] = useState(false);
  const [copied, setCopied] = useState('');
  const { state, reload, loadedFrom } = useEngine(() => engine.effective(month), [month]);
  const changedAt = useChangedAt(reload);
  const copy = async (key: string, text: string) => {
    if (await copyToClipboard(text)) {
      setCopied(key);
      setTimeout(() => setCopied(''), 2000);
    }
  };
  return (
    <>
      <ChangedNote changedAt={changedAt} loadedFrom={loadedFrom} />
      <FilterBar>
        <Toggle checked={changedOnly} onChange={setChangedOnly} label="Changed classes only" />
        <Toggle checked={hide} onChange={setHide} label="Hide markers in copy" />
      </FilterBar>
      <EngineView state={state} reload={reload}>
        {(eff: any) => {
          const days = buildDayMessages(eff.scheduled_classes || [], { changedOnly });
          if (days.length === 0) return <Card><EmptyState title={changedOnly ? 'No changed classes this month' : 'No classes this month'} /></Card>;
          return (
            <>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-3">
                <StatCard label="Classes" value={eff.total_classes ?? 0} />
                <StatCard label="Quotas met" value={`${eff.quotas_met ?? 0} / ${eff.total_students ?? 0}`} hint={eff.quotas_completed != null ? `${eff.quotas_completed}% of classes` : undefined} />
                <StatCard label="Student seats" value={eff.student_seats ?? 0} />
                <StatCard label="Need attention" value={eff.need_attention ?? 0} />
              </div>
              <div className="flex flex-wrap gap-2 mb-3">
                <Button icon={<Copy className="w-4 h-4" />} onClick={() => copy('all', allDaysText(days, hide))}>{copied === 'all' ? 'Copied' : 'Copy the whole month'}</Button>
                <Button variant="success" icon={<Send className="w-4 h-4" />} onClick={() => shareToWhatsApp(allDaysText(days, hide))}>Share to WhatsApp</Button>
              </div>
              <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {days.map((d) => (
                  <Card key={d.date}>
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <h3 className="text-sm font-semibold">{d.heading}</h3>
                      <Button size="sm" icon={<Copy className="w-3.5 h-3.5" />} onClick={() => copy(d.date, d.text(hide))}>{copied === d.date ? 'Copied' : 'Copy'}</Button>
                    </div>
                    <ul className="text-sm space-y-0.5">
                      {d.slots.map((s) => (
                        <li key={s.time}>
                          <span className="font-medium">⏰ {s.time}</span> — {s.coaches.join(', ')}
                          {s.markers.map((m) => <span key={m} className="ml-1 text-xs rounded px-1 bg-surface-muted">{m}</span>)}
                        </li>
                      ))}
                    </ul>
                  </Card>
                ))}
              </div>
            </>
          );
        }}
      </EngineView>
    </>
  );
};

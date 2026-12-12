import React, { useMemo, useState } from 'react';
import { Activity, BadgeIndianRupee, BarChart3, CalendarClock, CheckSquare, AlertTriangle, RefreshCw, Users } from 'lucide-react';
import { Button, Card, PageHeader } from '../components/ui';
import { BarChart, C, ChartCard, Donut, Gauge, Heatmap, KpiRow, LineChart, MeterList, SegmentedBar, StatTile, slot } from '../components/charts';
import { LookPicker } from '../features/account/LookPicker';
import { SkinId, ThemePref, applyTheme, getSkin, getThemePref } from '../lib/theme';

/**
 * Development only (/__gallery, never in a production build): every chart of the kit with made-up demo numbers, under
 * every look, and a button that changes the numbers so the live glide can be checked without touching real data.
 * No real names or records here (CLAUDE.md rule 8).
 */
const rnd = (seed: number) => {
  let s = seed;
  return () => ((s = (s * 9301 + 49297) % 233280) / 233280);
};

export const ChartGallery: React.FC = () => {
  const [seed, setSeed] = useState(7);
  const [skin, setSkin] = useState<SkinId>(getSkin);
  const [mode, setMode] = useState<ThemePref>(getThemePref);
  const d = useMemo(() => {
    const r = rnd(seed);
    const days = Array.from({ length: 12 }, (_, i) => ({ label: String(i + 1), hint: `Day ${i + 1}`, values: [Math.round(20 + r() * 30), Math.round(r() * 8), Math.round(r() * 6), Math.round(r() * 4)] }));
    const coaches = ['Coach A', 'Coach B', 'Coach C', 'Coach D', 'Coach E'].map((c) => ({ label: c, values: [Math.round(10 + r() * 30), Math.round(r() * 15)] }));
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return {
      days,
      coaches,
      months,
      fees: months.map(() => Math.round(80_000 + r() * 60_000)),
      pending: months.map(() => Math.round(5_000 + r() * 25_000)),
      levels: Array.from({ length: 10 }, (_, i) => ({ label: `L${i + 1}`, values: [Math.round(4 + r() * 30)] })),
      heat: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(() => Array.from({ length: 12 }, () => Math.round(r() * r() * 9))),
      paid: Math.round(80 + r() * 40),
      unpaid: Math.round(10 + r() * 30),
      health: Math.round(40 + r() * 60),
      quota: [Math.round(r() * 12), Math.round(5 + r() * 20), Math.round(60 + r() * 80)],
      attended: months.map(() => [Math.round(4 + r() * 8), Math.round(r() * 3)]),
    };
  }, [seed]);

  return (
    <div className="min-h-screen bg-bg p-6 max-w-[1400px] mx-auto">
      <PageHeader title="Chart kit gallery" description="Development only · demo numbers · every look" actions={<Button icon={<RefreshCw className="w-4 h-4" />} onClick={() => setSeed((s) => s + 1)}>Change the numbers</Button>} actionsBeside />
      <Card className="mb-4">
        <LookPicker skin={skin} mode={mode} onChange={(k, m) => { setSkin(k); setMode(m); applyTheme(m, k); }} />
      </Card>
      <div className="flex flex-col gap-4">
        <KpiRow>
          <StatTile label="Classes today" value={d.days[11].values[0] / 4} icon={<CalendarClock className="w-3.5 h-3.5" />} hint="5 done · 7 to go" />
          <StatTile label="Attended this month" value={d.days.reduce((a, x) => a + x.values[0], 0)} icon={<Activity className="w-3.5 h-3.5" />} trend={d.days.map((x) => x.values[0])} tone="good" delta={{ value: 42, vs: 'last month' }} />
          <StatTile label="Approvals waiting" value={d.days[3].values[1]} icon={<CheckSquare className="w-3.5 h-3.5" />} tone="warning" />
          <StatTile label="Not submitted" value={d.days[2].values[3]} icon={<AlertTriangle className="w-3.5 h-3.5" />} tone="critical" delta={{ value: -2, vs: 'yesterday', upIsGood: false }} />
          <StatTile label="Fees collected" value={d.fees[11]} icon={<BadgeIndianRupee className="w-3.5 h-3.5" />} hint="₹18,400 pending" />
        </KpiRow>
        <div className="grid lg:grid-cols-3 gap-4">
          <ChartCard className="lg:col-span-2" icon={<BarChart3 className="w-4 h-4" />} title="December, day by day" subtitle="Student classes by status" live={['attendance']}
            table={{ columns: ['Day', 'Attended', 'Waiting', 'Absent', 'Not submitted'], rows: d.days.map((x) => [x.label, ...x.values]) }}>
            <BarChart stacked height={230} data={d.days} ariaLabel="Demo"
              series={[{ key: 'a', label: 'Attended', color: C.good }, { key: 'w', label: 'Waiting for approval', color: C.warning }, { key: 'b', label: 'Absent', color: C.serious }, { key: 'n', label: 'Not submitted', color: C.critical }]} />
          </ChartCard>
          <ChartCard title="Today's classes" subtitle="12 scheduled" live={['attendance']}>
            <Donut size={136} legend="below" ariaLabel="Demo" center={{ value: '5/12', label: 'done' }}
              parts={[{ key: 'a', label: 'Approved', value: 3, color: C.good }, { key: 's', label: 'Submitted', value: 2, color: C.warning }, { key: 'u', label: 'Upcoming', value: 6, color: C.muted }, { key: 'n', label: 'Not submitted', value: d.days[5].values[3] % 3, color: C.critical }]} />
          </ChartCard>
        </div>
        <div className="grid lg:grid-cols-3 gap-4">
          <ChartCard title="Month health"><div className="flex justify-center"><Gauge value={d.health} label="of 100" /></div></ChartCard>
          <ChartCard icon={<Users className="w-4 h-4" />} title="Coach load this month">
            <BarChart horizontal stacked endLabels data={d.coaches} ariaLabel="Demo" series={[{ key: 'h', label: 'Held', color: C.accent }, { key: 'l', label: 'To come', color: C.muted }]} />
          </ChartCard>
          <ChartCard title="Class quota">
            <SegmentedBar tall ariaLabel="Demo" parts={[{ key: 'z', label: 'Renewal due', value: d.quota[0], color: C.critical }, { key: 'l', label: '2 or fewer left', value: d.quota[1], color: C.warning }, { key: 'o', label: 'On track', value: d.quota[2], color: C.good }]} />
            <div className="mt-4">
              <MeterList rows={d.coaches.slice(0, 4).map((c, i) => ({ key: c.label, label: `Batch ${i + 1}`, value: c.values[1] % 8, max: 8, tone: c.values[1] % 8 >= 7 ? 'warning' : 'accent' }))} />
            </div>
          </ChartCard>
        </div>
        <div className="grid lg:grid-cols-2 gap-4">
          <ChartCard title="Fees per month" subtitle="Collected and pending">
            <LineChart labels={d.months} ariaLabel="Demo" marker={{ index: 11, label: 'Now' }} series={[{ key: 'c', label: 'Collected', color: slot(0), values: d.fees, area: true }, { key: 'p', label: 'Pending', color: slot(1), values: d.pending }]} format={(n) => `₹${Math.round(n).toLocaleString('en-IN')}`} />
          </ChartCard>
          <ChartCard title="Students by level">
            <BarChart data={d.levels} highlight={3} ariaLabel="Demo" series={[{ key: 's', label: 'Students', color: C.accent }]} reference={{ value: 18, label: 'Average' }} />
          </ChartCard>
        </div>
        <div className="grid lg:grid-cols-2 gap-4">
          <ChartCard title="Weekly load" subtitle="Classes by weekday and hour">
            <Heatmap rows={['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']} cols={Array.from({ length: 12 }, (_, i) => `${i + 9}`)} values={d.heat} ariaLabel="Demo" unit=" classes" />
          </ChartCard>
          {/* Student profile's main chart (AcademicProfileView → AttendanceTrend), same series and colours */}
          <ChartCard title="Classes attended per month" subtitle="Student profile · regular and make-up stacked" live={['attendance']}
            table={{ columns: ['Month', 'Regular', 'Make-up'], rows: d.months.map((m, i) => [m, d.attended[i][0], d.attended[i][1]]) }}>
            <BarChart stacked legend height={200} ariaLabel="Demo"
              data={d.months.map((m, i) => ({ label: m, values: d.attended[i] }))}
              series={[{ key: 'regular', label: 'Regular', color: slot(0) }, { key: 'makeup', label: 'Make-up', color: slot(1) }]} />
          </ChartCard>
        </div>
      </div>
    </div>
  );
};

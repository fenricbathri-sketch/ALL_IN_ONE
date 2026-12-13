import React, { useMemo } from 'react';
import { batchTypeName } from '../../../shared/academyConfig';
import { levelList } from '../../types';
import { BarChart, C, ChartCard, Donut, LineChart, slot } from '../../components/charts';

interface S {
  level: number;
  batch_type?: string | null;
  joining_date?: string | null;
  status: string;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * Students page charts (UI_REDESIGN_PROMPT.md section 6), from the list the page already loaded (so a coach sees only
 * what they may already see): by level (click → filter), by batch type, and joins per month over the last 12 months.
 */
export const StudentInsights: React.FC<{
  students: S[];
  tab: 'current' | 'past';
  levelNames?: Record<number, string>;
  onLevel?: (level: string) => void;
  onType?: (type: string) => void;
}> = ({ students, tab, levelNames, onLevel, onType }) => {
  const list = useMemo(() => students.filter((s) => s.status === tab), [students, tab]);
  const levels = useMemo(
    () => levelList(levelNames).map((l) => ({ label: `L${l}`, hint: `Level ${l}${levelNames?.[l] ? ` · ${levelNames[l]}` : ''}`, values: [list.filter((s) => s.level === l).length] })),
    [list, levelNames]
  );
  const types = useMemo(() => {
    const code = (t?: string | null) => (t === 'L' ? 'S' : t || '');
    const order = ['I', 'S', 'G'];
    const parts = order.map((t, i) => ({ key: t, label: batchTypeName(null, t), value: list.filter((s) => code(s.batch_type) === t).length, color: slot(i) }));
    const none = list.filter((s) => !order.includes(code(s.batch_type))).length;
    return none ? [...parts, { key: 'none', label: 'Not set', value: none, color: C.muted }] : parts;
  }, [list]);
  const joins = useMemo(() => {
    const now = new Date();
    const keys = Array.from({ length: 12 }, (_, i) => {
      const d = new Date(now.getFullYear(), now.getMonth() - 11 + i, 1);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    });
    const count = (k: string) => students.filter((s) => (s.joining_date || '').startsWith(k)).length;
    return { keys, labels: keys.map((k) => MONTHS[Number(k.slice(5)) - 1]), values: keys.map(count) };
  }, [students]);

  if (!students.length) return null;
  return (
    <div className="grid lg:grid-cols-3 gap-3">
      <ChartCard title={`${tab === 'current' ? 'Current' : 'Past'} students by level`} subtitle="Click a bar to show that level" live={['students', 'accounts']}
        table={{ columns: ['Level', 'Students'], rows: levels.map((l) => [l.hint, l.values[0]]) }}>
        <BarChart height={180} data={levels} series={[{ key: 'n', label: 'Students', color: C.accent }]} ariaLabel="Students by level" onSelect={onLevel ? (i) => onLevel(String(i + 1)) : undefined} />
      </ChartCard>
      <ChartCard title="By batch type" subtitle={`${list.length} ${tab} students`} live={['students']}
        table={{ columns: ['Batch type', 'Students'], rows: types.map((t) => [t.label, t.value]) }}>
        <Donut size={128} parts={types} ariaLabel="Students by batch type" center={{ value: String(list.length), label: 'students' }} onSelect={onType ? (k) => k !== 'none' && onType(k) : undefined} />
      </ChartCard>
      <ChartCard title="Joined per month" subtitle="New students, last 12 months" live={['students']}
        table={{ columns: ['Month', 'Joined'], rows: joins.keys.map((k, i) => [k, joins.values[i]]) }}>
        <LineChart height={180} labels={joins.labels} hints={joins.keys} series={[{ key: 'j', label: 'Joined', color: C.accent, values: joins.values, area: true }]} ariaLabel="Students joined per month, last 12 months" />
      </ChartCard>
    </div>
  );
};

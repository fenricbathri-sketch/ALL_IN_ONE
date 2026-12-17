/** One list of students of the age check: a table on a computer, cards on a phone. */
import React from 'react';
import { Column, Table } from '../../components/ui';
import { displayCoachName, displayStudentName } from '../../../shared/names';
import { AgedStudent, categoryLabel, shortDateOf } from '../../../shared/ageSegregation';
import { StudentName } from '../students/StudentPanel';
import type { AgeRosterRow } from './api';
import { levelLabel } from '../../../shared/levels';

export type Student = AgedStudent<AgeRosterRow>;

export const studentName = (s: AgeRosterRow) => displayStudentName(s.full_name, s.name_keep_exact);

export const StudentRows: React.FC<{
  rows: Student[];
  /** Show the age on the cutoff date too (it differs from today). */
  showCutoffAge: boolean;
  /** The eligibility text of one student. */
  status: (s: Student) => string;
}> = ({ rows, showCutoffAge, status }) => {
  const columns: Column<Student>[] = [
    {
      key: 'name',
      header: 'Name',
      className: 'w-[18%]',
      sortValue: (s) => studentName(s),
      render: (s) => <StudentName id={s.student_id} className="font-medium">{studentName(s)}</StudentName>,
    },
    { key: 'dob', header: 'Date of birth', className: 'w-[12%]', sortValue: (s) => s.date_of_birth, render: (s) => <span className="whitespace-nowrap">{shortDateOf(s.date_of_birth!)}</span> },
    { key: 'age', header: 'Age today', className: 'w-[9%]', align: 'right', sortValue: (s) => s.age, render: (s) => s.age },
    ...(showCutoffAge
      ? [{ key: 'cut', header: 'Age on cutoff', className: 'w-[10%]', align: 'right' as const, sortValue: (s: Student) => s.age_on_cutoff, render: (s: Student) => (s.age_on_cutoff < 0 ? 'Not born' : s.age_on_cutoff) }]
      : []),
    { key: 'level', header: 'Level', className: 'w-[8%]', sortValue: (s) => s.level, render: (s) => (s.level ? <span title={s.level_name || undefined}>{levelLabel(s.level)}</span> : '—') },
    {
      key: 'batch',
      header: 'Batch',
      className: 'w-[17%]',
      sortValue: (s) => s.batch_name || s.batch_type_name,
      render: (s) => (
        <span>
          {s.batch_name || s.batch_type_name || '—'}
          {s.batch_name && s.batch_type_name && <span className="block text-xs text-fg-muted">{s.batch_type_name}</span>}
        </span>
      ),
    },
    {
      key: 'coach',
      header: 'Coach',
      className: 'w-[14%]',
      sortValue: (s) => s.coach_name,
      render: (s) => (
        <span>
          {s.coach_name ? displayCoachName(s.coach_name) : '—'}
          {s.coach_source === 'schedule' && <span className="block text-xs text-fg-muted">from the schedule</span>}
        </span>
      ),
    },
    { key: 'status', header: 'Eligibility', className: 'w-[12%]', sortValue: (s) => s.eligible_from, render: (s) => <span className="whitespace-nowrap">{status(s)}</span> },
  ];
  return <Table columns={columns} rows={rows} rowKey={(s) => s.student_id} />;
};

export const eligibleText = (n: number | null) => (n === null ? 'No age group' : `Eligible for ${categoryLabel(n)}`);

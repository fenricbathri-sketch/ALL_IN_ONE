/** Students left out of every category because their date of birth is missing or cannot be right, each with a way to fix it. */
import React from 'react';
import { Link } from 'react-router-dom';
import { Badge, Drawer, EmptyState } from '../../components/ui';
import { DobIssue, shortDateOf } from '../../../shared/ageSegregation';
import type { AgeRosterRow } from './api';
import { studentName } from './StudentRows';
import { levelLabel } from '../../../shared/levels';

export const DobDrawer: React.FC<{ open: boolean; onClose: () => void; students: DobIssue<AgeRosterRow>[] }> = ({ open, onClose, students }) => (
  <Drawer
    open={open}
    onClose={onClose}
    size="lg"
    title="Missing or invalid date of birth"
    description="These students are in no age group until the date is corrected in Contacts."
  >
    {students.length === 0 ? (
      <EmptyState compact title="Every student has a usable date of birth" />
    ) : (
      <ul className="divide-y divide-border">
        {students.map((s) => (
          <li key={s.student_id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-sm font-medium text-fg">{studentName(s)}</p>
              <p className="text-xs text-fg-muted">
                {[s.student_code, s.level ? levelLabel(s.level) : '', s.date_of_birth ? `Saved: ${shortDateOf(s.date_of_birth)}` : ''].filter(Boolean).join(' · ')}
              </p>
            </div>
            <div className="flex items-center gap-3">
              <Badge tone="warning">{s.problem_text}</Badge>
              <Link to={`/contacts?tab=students&edit=${s.student_id}`} className="text-sm text-primary-700 underline" aria-label={`Fix the date of birth of ${studentName(s)}`}>
                Fix
              </Link>
            </div>
          </li>
        ))}
      </ul>
    )}
  </Drawer>
);

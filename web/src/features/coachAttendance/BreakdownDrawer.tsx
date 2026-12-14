/**
 * The slide-over behind the clickable attendance percentage (brief 1.5): the period's percentage and counts, six filter
 * tabs and every class with the admin's verify control. Its numbers come from the same rows as the page, so verifying a
 * class here recalculates both at once.
 */
import React, { useEffect, useState } from 'react';
import { Badge, Drawer, Tabs, PercentBadge } from '../../components/ui';
import { DrawerTab, drawerFilter, formatPct, summarize } from '../../../shared/coachAttendance';
import { ClassRows } from './ClassRows';
import type { CoachAttRow } from './api';

const EMPTY: Record<DrawerTab, string> = {
  all: 'No classes in this period',
  present: 'No class marked Present yet',
  absent: 'No absence in this period',
  pending: 'Nothing waiting to be confirmed',
  extra: 'No extra classes',
  cancelled: 'No cancelled classes',
};

export const BreakdownDrawer: React.FC<{
  open: boolean;
  onClose: () => void;
  coachName: string;
  periodLabel: string;
  rows: CoachAttRow[];
  today: string;
  onVerified: (r: CoachAttRow) => void;
}> = ({ open, onClose, coachName, periodLabel, rows, today, onVerified }) => {
  const [tab, setTab] = useState<DrawerTab>('all');
  useEffect(() => {
    if (open) setTab('all');
  }, [open]);
  const s = summarize(rows);
  const count = (t: DrawerTab) => drawerFilter(rows, t).length;
  return (
    <Drawer open={open} onClose={onClose} size="lg" title={coachName} description={periodLabel}>
      <div className="space-y-2 mb-3" data-testid="drawer-summary">
        <div className="flex flex-wrap items-center gap-2">
          <PercentBadge pct={s.attendance_pct} className="text-sm">{formatPct(s.attendance_pct)} Present</PercentBadge>
          <Badge tone={s.A_reg ? 'danger' : 'neutral'} className="text-sm">{formatPct(s.absence_pct)} Absent / Leave</Badge>
          {s.leave_days > 0 && <span className="text-xs text-fg-muted">{s.leave_days} leave day{s.leave_days === 1 ? '' : 's'}</span>}
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Badge>Present {count('present')}</Badge>
          <Badge>Absent / Leave {count('absent')}</Badge>
          <Badge>Pending {count('pending')}</Badge>
          <Badge>Cancelled {count('cancelled')}</Badge>
          <Badge tone="primary">+{s.E_total} Extra</Badge>
        </div>
        <p className="text-xs text-fg-muted">The percentage counts regular classes only: extra classes never raise or lower it.</p>
      </div>
      <Tabs<DrawerTab>
        // six tabs: wrap onto a second line instead of scrolling one of them out of sight
        className="flex-wrap overflow-visible!"
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'all', label: 'All', count: rows.length },
          { id: 'present', label: 'Present', count: count('present') },
          { id: 'absent', label: 'Absent / Leave', count: count('absent') },
          { id: 'pending', label: 'Pending', count: count('pending') },
          { id: 'extra', label: 'Extra', count: count('extra') },
          { id: 'cancelled', label: 'Cancelled', count: count('cancelled') },
        ]}
      />
      <ClassRows rows={drawerFilter(rows, tab)} today={today} onVerified={onVerified} empty={EMPTY[tab]} />
    </Drawer>
  );
};

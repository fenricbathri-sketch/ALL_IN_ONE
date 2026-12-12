import React from 'react';
import { useAuth } from '../app/AuthContext';
import { CoachToday } from '../features/today/CoachToday';
import { StaffToday } from '../features/today/StaffToday';
import { DashboardLinksRow } from '../features/home/dashboardLinks';
import { MyNotesCard } from '../features/home/MyNotesCard';

/**
 * Landing page: what needs doing now (coach: my classes; staff: the Command Center), for every role with the academy's
 * link icons at the top right of the page header and the person's own private note ("My notes") underneath (owner request 2026-12-12).
 */
export const TodayPage: React.FC = () => {
  const { isStaff } = useAuth();
  return (
    <>
      {isStaff ? <StaffToday headerRight={<DashboardLinksRow />} /> : <CoachToday headerRight={<DashboardLinksRow />} />}
      <MyNotesCard className="mt-6" />
    </>
  );
};

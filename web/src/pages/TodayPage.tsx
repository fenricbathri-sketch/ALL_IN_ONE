import React from 'react';
import { useAuth } from '../app/AuthContext';
import { CoachToday } from '../features/today/CoachToday';
import { StaffToday } from '../features/today/StaffToday';
import { DashboardLinksRow } from '../features/home/dashboardLinks';
import { MyNotesCard } from '../features/home/MyNotesCard';
import { useMinWidth } from '../hooks/useMinWidth';

/**
 * Landing page: what needs doing now (coach: my classes; staff: the Command Center), for every role with the academy's
 * link icons at the top right (phones: their own row above the greeting; wider screens: beside the title) and the person's own private note ("My notes") underneath (owner request 2026-12-12).
 */
export const TodayPage: React.FC = () => {
  const { isStaff } = useAuth();
  const wide = useMinWidth(640); // Tailwind's sm
  const links = wide ? <DashboardLinksRow /> : undefined;
  return (
    <>
      {!wide && <DashboardLinksRow className="mb-3" />}
      {isStaff ? <StaffToday headerRight={links} /> : <CoachToday headerRight={links} />}
      <MyNotesCard className="mt-6" />
    </>
  );
};

import {
  Activity, BadgeIndianRupee, BookOpen, Cake, CalendarDays, CheckSquare, ClipboardList, Contact, Home, LayoutGrid,
  MessageSquare, MoreHorizontal, NotebookPen, ScrollText, Settings, Trophy, UserCog, Users, GraduationCap, Layers, CalendarCheck, Award, CalendarOff, Smartphone, ClipboardCheck } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

/** Page lock keys (features/04 B; Settings added in Group G). */
export type LockKey = 'contacts' | 'records' | 'fees' | 'settings';
export type BadgeKey = 'approvals' | 'attention';

export interface NavItem {
  path: string;
  label: string;
  icon: LucideIcon;
  /** Matches NAVIGATION.md groups for the staff sidebar. */
  group?: 'Daily' | 'My coaching' | 'People' | 'Teaching' | 'Records' | 'System';
  lock?: LockKey;
  badge?: BadgeKey;
  /** Only shown to staff accounts that also have the Coach role. */
  coachOnly?: boolean;
  superAdminOnly?: boolean;
  /** Only while the academy has tournaments (Settings → Academy Configuration → Tournaments). */
  tournaments?: boolean;
  /** Group G: only for attendance approvers (Super Admins + the Admins a Super Admin chose). */
  approverOnly?: boolean;
}

/** Admin / Super Admin sidebar — ordered by how often the job is done (NAVIGATION.md). */
export const STAFF_NAV: NavItem[] = [
  { path: '/today', label: 'Today', icon: Home, group: 'Daily' },
  { path: '/approvals', label: 'Approvals', icon: CheckSquare, group: 'Daily', badge: 'approvals', approverOnly: true },
  { path: '/schedule', label: 'Schedule', icon: CalendarDays, group: 'Daily', badge: 'attention' },
  { path: '/messages', label: 'Messages', icon: MessageSquare, group: 'Daily' },
  // Admin + Coach and Super Admin + Coach: everything a coach has, for their own classes and students only
  { path: '/my-classes', label: 'My classes', icon: ClipboardCheck, group: 'My coaching', coachOnly: true },
  { path: '/workspace', label: 'My workspace', icon: NotebookPen, group: 'My coaching', coachOnly: true },
  { path: '/my-students', label: 'My students', icon: GraduationCap, group: 'My coaching', coachOnly: true },
  { path: '/more/schedule', label: 'My schedule', icon: LayoutGrid, group: 'My coaching', coachOnly: true },
  { path: '/more/requests', label: 'My requests', icon: CheckSquare, group: 'My coaching', coachOnly: true },
  { path: '/students', label: 'Students', icon: Users, group: 'People' },
  { path: '/coaches', label: 'Coaches', icon: UserCog, group: 'People' },
  { path: '/batches', label: 'Batches', icon: Layers, group: 'People' },
  { path: '/class-reports', label: 'Class reports', icon: ClipboardList, group: 'Teaching' },
  { path: '/curriculum', label: 'Curriculum', icon: BookOpen, group: 'Teaching' },
  { path: '/attendance', label: 'Attendance & quota', icon: Activity, group: 'Teaching' },
  { path: '/month-end', label: 'Month-end close', icon: CalendarCheck, group: 'Teaching' },
  { path: '/fees', label: 'Fees', icon: BadgeIndianRupee, group: 'Records', lock: 'fees' },
  { path: '/achievements', label: 'Achievements', icon: Trophy, group: 'Records', lock: 'records' },
  { path: '/contacts', label: 'Contacts', icon: Contact, group: 'Records', lock: 'contacts' },
  { path: '/age-groups', label: 'Tournament ages', icon: Cake, group: 'Records', lock: 'contacts', tournaments: true },
  // The family app: families, children and codes are contact data (Contacts lock); notices and posts are not
  { path: '/family-app', label: 'Mobile app', icon: Smartphone, group: 'Records', lock: 'contacts' },
  { path: '/family-notices', label: 'Family notices', icon: CalendarOff, group: 'Records' },
  { path: '/academy-achievements', label: 'Academy achievements', icon: Award, group: 'Records' },
  { path: '/audit', label: 'Audit log', icon: ScrollText, group: 'System' },
  { path: '/settings', label: 'Settings', icon: Settings, group: 'System', lock: 'settings' },
];

/** Coach navigation — bottom bar on phones, sidebar on desktop. */
export const COACH_NAV: NavItem[] = [
  { path: '/today', label: 'Today', icon: Home },
  { path: '/workspace', label: 'My workspace', icon: NotebookPen },
  { path: '/my-students', label: 'My students', icon: GraduationCap },
  { path: '/curriculum', label: 'Curriculum', icon: BookOpen },
  { path: '/more', label: 'More', icon: MoreHorizontal },
];

/** Pages reachable from the coach "More" page. */
export const COACH_MORE: { path: string; label: string; description: string; icon: LucideIcon }[] = [
  { path: '/more/requests', label: 'My requests', description: 'Attendance requests and their status', icon: CheckSquare },
  { path: '/students', label: 'All students', description: 'Everyone in the academy (view only)', icon: Users },
  { path: '/class-reports', label: 'Class reports', description: 'Weekly class reports and last-class search', icon: ClipboardList },
  { path: '/more/schedule', label: 'My schedule', description: 'Your classes this month, with calendar download', icon: LayoutGrid },
  { path: '/more/profile', label: 'Profile & password', description: 'Your details, availability and password', icon: UserCog },
];

export const STAFF_GROUPS: NonNullable<NavItem['group']>[] = ['Daily', 'My coaching', 'People', 'Teaching', 'Records', 'System'];
/** Groups that start collapsed on small screens (NAVIGATION.md). */
export const COLLAPSIBLE_GROUPS = new Set<NavItem['group']>(['Records', 'System']);

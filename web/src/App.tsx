import React from 'react';
import { BrowserRouter, Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { AuthProvider, useAuth } from './app/AuthContext';
import { AppShell } from './app/AppShell';
import { NotFoundPage, RequireApprover, RequireCoachRole, RequireStaff, RequireSuperAdmin } from './app/guards';
import { isSupabaseConfigured } from './lib/supabase';
import { LoginScreen, ChangePasswordScreen, MessageScreen } from './components/LoginScreen';
import { lazyPage } from './app/lazyPage';
import { SetupFirst } from './features/setup/SetupFirst';
/** Every page loads on first open (optimisation pass 2026-12-14): sign-in no longer downloads the whole app. */
const ClassReportsRoute = lazyPage(() => import('./pages/managerPages'), 'ClassReportsRoute');
const CoachesRoute = lazyPage(() => import('./pages/managerPages'), 'CoachesRoute');
const CurriculumRoute = lazyPage(() => import('./pages/managerPages'), 'CurriculumRoute');
const StudentsRoute = lazyPage(() => import('./pages/managerPages'), 'StudentsRoute');
const WorkspaceRoute = lazyPage(() => import('./pages/managerPages'), 'WorkspaceRoute');
const TodayPage = lazyPage(() => import('./pages/TodayPage'), 'TodayPage');
const CoachToday = lazyPage(() => import('./features/today/CoachToday'), 'CoachToday');
const ApprovalsPage = lazyPage(() => import('./pages/ApprovalsPage'), 'ApprovalsPage');
const SchedulePage = lazyPage(() => import('./pages/SchedulePage'), 'SchedulePage');
const MessagesPage = lazyPage(() => import('./pages/MessagesPage'), 'MessagesPage');
const StudentProfileRoute = lazyPage(() => import('./pages/CoachStudentPage'), 'StudentProfileRoute');
const CoachAttendancePage = lazyPage(() => import('./pages/CoachAttendancePage'), 'CoachAttendancePage');
const CoachWorkPage = lazyPage(() => import('./pages/CoachWorkPage'), 'CoachWorkPage');
const ScheduleWorkloadRedirect = lazyPage(() => import('./pages/CoachWorkPage'), 'ScheduleWorkloadRedirect');
const CoachPriorityPage = lazyPage(() => import('./pages/CoachPriorityPage'), 'CoachPriorityPage');
const BreakHandoverPage = lazyPage(() => import('./pages/BreakHandoverPage'), 'BreakHandoverPage');
const AgeSegregationPage = lazyPage(() => import('./pages/AgeSegregationPage'), 'AgeSegregationPage');
const AttendancePage = lazyPage(() => import('./pages/AttendancePage'), 'AttendancePage');
const FeesPage = lazyPage(() => import('./pages/FeesPage'), 'FeesPage');
const AchievementsPage = lazyPage(() => import('./pages/AchievementsPage'), 'AchievementsPage');
const ContactsPage = lazyPage(() => import('./pages/ContactsPage'), 'ContactsPage');
const AuditPage = lazyPage(() => import('./pages/AuditPage'), 'AuditPage');
const SettingsPage = lazyPage(() => import('./pages/SettingsPage'), 'SettingsPage');
const MyStudentsPage = lazyPage(() => import('./pages/coach/MyStudentsPage'), 'MyStudentsPage');
const MorePage = lazyPage(() => import('./pages/coach/MorePage'), 'MorePage');
const MyRequestsPage = lazyPage(() => import('./pages/coach/MyRequestsPage'), 'MyRequestsPage');
const MySchedulePage = lazyPage(() => import('./pages/coach/MySchedulePage'), 'MySchedulePage');
const ProfilePage = lazyPage(() => import('./pages/coach/ProfilePage'), 'ProfilePage');
const OwnerPinResetPage = lazyPage(() => import('./pages/PinResetPage'), 'OwnerPinResetPage');
const PinResetPage = lazyPage(() => import('./pages/PinResetPage'), 'PinResetPage');
const VerifyEmailPage = lazyPage(() => import('./pages/PinResetPage'), 'VerifyEmailPage');
const MonthEndPage = lazyPage(() => import('./pages/MonthEndPage'), 'MonthEndPage');
const SetupPage = lazyPage(() => import('./pages/SetupPage'), 'SetupPage');
const BatchesPage = lazyPage(() => import('./pages/BatchesPage'), 'BatchesPage');
/** The family app: families and codes behind the Contacts lock; the app's settings, Super Admin. */
const FamiliesPage = lazyPage(() => import('./features/family/FamiliesPage'), 'FamiliesPage');
const FamilyNoticesPage = lazyPage(() => import('./features/family/FamilyNoticesPage'), 'FamilyNoticesPage');
const FamilyAppSettingsPage = lazyPage(() => import('./features/family/FamilyAppSettingsPage'), 'FamilyAppSettingsPage');
const AcademyAchievementsPage = lazyPage(() => import('./features/achievements/AcademyAchievementsPage'), 'AcademyAchievementsPage');
/** Development only: the chart kit with demo numbers (never in a production build: import.meta.env.DEV is false there). */
const ChartGallery = import.meta.env.DEV ? React.lazy(() => import('./dev/ChartGallery').then((m) => ({ default: m.ChartGallery }))) : null;

export default function App() {
  if (!isSupabaseConfigured()) {
    return (
      <MessageScreen
        title="Not connected"
        message="The app is not connected to its database yet. The administrator must set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in the server environment."
      />
    );
  }
  return (
    <BrowserRouter>
      <AuthProvider>
        <AuthGate />
      </AuthProvider>
    </BrowserRouter>
  );
}

const AuthGate: React.FC = () => {
  const { authUserId, checkingSession, loadingProfile, profile, profileError, signOut, reloadProfile, loginNotice } = useAuth();

  if (ChartGallery && window.location.pathname === '/__gallery') return <React.Suspense fallback={null}><ChartGallery /></React.Suspense>;
  if (checkingSession || (authUserId && loadingProfile && !profile)) {
    return (
      <div className="min-h-screen bg-bg flex items-center justify-center">
        <Loader2 className="w-6 h-6 text-primary animate-spin" />
      </div>
    );
  }
  if (!authUserId) return <LoginScreen notice={loginNotice} />;
  if (profileError) return <MessageScreen title="Could not load your account" message={profileError} onSignOut={() => signOut()} />;
  if (!profile || profile.account_status !== 'active') {
    return <MessageScreen title="No access" message="This account is inactive or has not been set up by an Admin. Please contact your Admin." onSignOut={() => signOut()} />;
  }
  if (profile.must_change_password) {
    return (
      <ChangePasswordScreen
        username={profile.username}
        forced
        onDone={() => reloadProfile()}
        onCancel={() => undefined}
        onSignOut={(notice) => signOut(notice)}
      />
    );
  }
  return (
    <React.Suspense
      fallback={
        <div className="min-h-screen bg-bg flex items-center justify-center">
          <Loader2 className="w-6 h-6 text-primary animate-spin" />
        </div>
      }
    >
      <AppRoutes />
    </React.Suspense>
  );
};

const PasswordRoute: React.FC = () => {
  const { profile, reloadProfile, signOut } = useAuth();
  const navigate = useNavigate();
  return (
    <ChangePasswordScreen
      username={profile!.username}
      forced={false}
      onDone={() => {
        reloadProfile();
        navigate(-1);
      }}
      onCancel={() => navigate(-1)}
      onSignOut={(notice) => signOut(notice)}
    />
  );
};

const AppRoutes: React.FC = () => (
  <Routes>
    <Route path="/account/password" element={<PasswordRoute />} />
    <Route element={<AppShell />}>
      <Route index element={<Navigate to="/today" replace />} />
      <Route path="/today" element={<SetupFirst><TodayPage /></SetupFirst>} />
      <Route path="/setup" element={<RequireSuperAdmin><SetupPage /></RequireSuperAdmin>} />
      <Route path="/workspace" element={<RequireCoachRole><WorkspaceRoute /></RequireCoachRole>} />
      <Route path="/curriculum" element={<CurriculumRoute />} />
      <Route path="/class-reports" element={<ClassReportsRoute />} />

      {/* Staff only — these routes do not exist for coaches (the API refuses them too). */}
      <Route path="/approvals" element={<RequireApprover><ApprovalsPage /></RequireApprover>} />
      <Route path="/schedule" element={<RequireStaff><SchedulePage /></RequireStaff>} />
      {/* Part C4: Coach workload moved to Coaches → Coach work */}
      <Route path="/schedule/workload" element={<RequireStaff><ScheduleWorkloadRedirect /></RequireStaff>} />
      <Route path="/schedule/:tab" element={<RequireStaff><SchedulePage /></RequireStaff>} />
      <Route path="/messages" element={<RequireStaff><MessagesPage /></RequireStaff>} />
      {/* Coaches get the view-only list back (owner Q22): no contacts, fees or records */}
      <Route path="/students" element={<StudentsRoute />} />
      {/* Group I, I3b: coaches get the academic profile (view only); Admins keep the full 360° page */}
      <Route path="/students/:id" element={<StudentProfileRoute />} />
      <Route path="/students/:id/:tab" element={<StudentProfileRoute />} />
      <Route path="/coaches" element={<RequireStaff><CoachesRoute /></RequireStaff>} />
      {/* Group K: Admin / Super Admin only (a coach sees their own classes in My schedule) */}
      <Route path="/coaches/attendance" element={<RequireStaff><CoachAttendancePage /></RequireStaff>} />
      <Route path="/coaches/work" element={<RequireStaff><CoachWorkPage /></RequireStaff>} />
      <Route path="/coaches/priority" element={<RequireStaff><CoachPriorityPage /></RequireStaff>} />
      <Route path="/coaches/handover" element={<RequireStaff><BreakHandoverPage /></RequireStaff>} />
      <Route path="/batches" element={<RequireStaff><BatchesPage /></RequireStaff>} />
      <Route path="/attendance" element={<RequireStaff><AttendancePage /></RequireStaff>} />
      <Route path="/fees" element={<RequireStaff><FeesPage /></RequireStaff>} />
      <Route path="/achievements" element={<RequireStaff><AchievementsPage /></RequireStaff>} />
      <Route path="/contacts" element={<RequireStaff><ContactsPage /></RequireStaff>} />
      <Route path="/age-groups" element={<RequireStaff><AgeSegregationPage /></RequireStaff>} />
      <Route path="/family-app" element={<RequireStaff><FamiliesPage /></RequireStaff>} />
      <Route path="/family-app/settings" element={<RequireSuperAdmin><FamilyAppSettingsPage /></RequireSuperAdmin>} />
      <Route path="/family-notices" element={<RequireStaff><FamilyNoticesPage /></RequireStaff>} />
      <Route path="/academy-achievements" element={<RequireStaff><AcademyAchievementsPage /></RequireStaff>} />
      <Route path="/audit" element={<RequireStaff><AuditPage /></RequireStaff>} />
      <Route path="/settings" element={<RequireStaff><SettingsPage /></RequireStaff>} />
      <Route path="/settings/:tab" element={<RequireStaff><SettingsPage /></RequireStaff>} />
      <Route path="/month-end" element={<RequireStaff><MonthEndPage /></RequireStaff>} />
      <Route path="/security/reset-pin" element={<RequireSuperAdmin><PinResetPage /></RequireSuperAdmin>} />
      <Route path="/security/verify-email" element={<RequireSuperAdmin><VerifyEmailPage /></RequireSuperAdmin>} />
      <Route path="/security/reset-owner-pin" element={<RequireSuperAdmin><OwnerPinResetPage /></RequireSuperAdmin>} />

      {/* Coach pages (an Admin needs the Coach role for them; the API also scopes every answer to the signed-in coach) */}
      <Route path="/my-classes" element={<RequireCoachRole><CoachToday /></RequireCoachRole>} />
      <Route path="/my-students" element={<RequireCoachRole><MyStudentsPage /></RequireCoachRole>} />
      <Route path="/more" element={<MorePage />} />
      <Route path="/more/requests" element={<RequireCoachRole><MyRequestsPage /></RequireCoachRole>} />
      <Route path="/more/schedule" element={<RequireCoachRole><MySchedulePage /></RequireCoachRole>} />
      <Route path="/more/profile" element={<ProfilePage />} />

      <Route path="*" element={<NotFoundPage />} />
    </Route>
  </Routes>
);

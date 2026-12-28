import { rememberBranding } from '../lib/branding';
import React, { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AppSettings, CoachProfile, UserProfile, isStaffRole } from '../types';
import { getSupabase } from '../lib/supabase';
import { ApiError, fetchMyProfile, apiFetch } from '../lib/api';
import { fetchMyCoachProfile } from '../lib/coaches';
import { clearLocalCachedBatches } from '../lib/storage';
import { switchCacheOwner } from '../lib/cacheOwner';
import { useLiveVersion } from '../lib/useLiveVersion';
import { invalidateShared } from '../lib/sharedCache';
import { resetNavCounts } from './useNavCounts';
import { DEFAULT_DISPLAY, normalizeDisplay, setDisplay } from '../lib/display';
import { loadAcademyBasics } from '../features/academy/basics';
import { loadAcademyConfig } from '../features/academy/api';
import { useLevelsVersion } from '../lib/useLevels';

export interface AuthState {
  /** Changes when the academy's levels change (shared/levels.ts), so every page using useAuth is drawn again. */
  levelsVersion: number;
  authUserId: string | null;
  checkingSession: boolean;
  loadingProfile: boolean;
  profileError: string;
  profile: UserProfile | null;
  coachProfile: CoachProfile | null;
  settings: AppSettings | null;
  isStaff: boolean;
  isSuperAdmin: boolean;
  isCoach: boolean;
  /** Group G: may approve attendance (every Super Admin; an Admin only when chosen on the Approvals page). */
  canApprove: boolean;
  /** This account is the academy owner's (the first Super Admin): permanent. */
  isOwner: boolean;
  reloadProfile: () => Promise<void>;
  reloadSettings: () => Promise<void>;
  signOut: (notice?: string) => Promise<void>;
  loginNotice: string;
}

const Ctx = createContext<AuthState | null>(null);

/** What the browser may read of app_settings (every column but recovery_owner_id: migration 20261231020000). */
const APP_SETTINGS_COLUMNS = 'id, coach_can_delete_classes, coach_can_delete_month, archive_retention_days, contacts_required_enabled, '
  + 'records_required_enabled, fees_module_enabled, academy_name, accent, logo_version, updated_at';

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [authUserId, setAuthUserId] = useState<string | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [coachProfile, setCoachProfile] = useState<CoachProfile | null>(null);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [profileError, setProfileError] = useState('');
  const [loadingProfile, setLoadingProfile] = useState(false);
  const [loginNotice, setLoginNotice] = useState('');
  /** The account whose profile is on screen. */
  const loadedFor = useRef<string | null>(null);

  useEffect(() => {
    const supabase = getSupabase();
    if (!supabase) {
      setCheckingSession(false);
      return;
    }
    // SEC-01 / SEC-03: the account signed in now owns the offline copy; another account or none removes the copy of the one before
    const own = (id: string | null) => switchCacheOwner(id, clearLocalCachedBatches);
    supabase.auth.getSession().then(({ data }) => {
      own(data.session?.user.id ?? null);
      setAuthUserId(data.session?.user.id ?? null);
      setCheckingSession(false);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      own(session?.user.id ?? null);
      setAuthUserId(session?.user.id ?? null);
    });
    return () => listener.subscription.unsubscribe();
  }, []);

  const reloadSettings = useCallback(async () => {
    const supabase = getSupabase()!;
    let { data, error } = await supabase.from('app_settings').select(APP_SETTINGS_COLUMNS).eq('id', 1).maybeSingle();
    // a database that has not run every migration yet (no logo_version, say) still has the table-wide read
    if (error) ({ data } = await supabase.from('app_settings').select('*').eq('id', 1).maybeSingle());
    if (data) {
      // Which account is the owner: staff only (security sweep 2026-12-06, migration 20261231020000). Until that migration
      // has run the function is missing and the column is still readable, so read it the old way.
      let ownerId: string | null = null;
      const owner = await supabase.rpc('app_owner_id');
      if (!owner.error) {
        ownerId = (owner.data as string | null) ?? null;
      } else {
        const old = await supabase.from('app_settings').select('recovery_owner_id').eq('id', 1).maybeSingle();
        ownerId = ((old.data as any)?.recovery_owner_id as string | null) ?? null;
      }
      setSettings({ ...(data as any), recovery_owner_id: ownerId } as AppSettings);
      rememberBranding((data as any).academy_name, (data as any).accent, 'logo_version' in (data as any) ? (data as any).logo_version ?? null : undefined);
    }
  }, []);

  const loadProfile = useCallback(
    async (userId: string) => {
      setLoadingProfile(true);
      setProfileError('');
      try {
        const [p, c] = await Promise.all([fetchMyProfile(userId), fetchMyCoachProfile(userId), loadAcademyBasics()]);
        setProfile(p);
        setCoachProfile(c);
        loadedFor.current = p ? userId : null;
        if (p) {
          reloadSettings();
          // my text size and font follow my account to every device (RLS: only my own row is readable)
          void getSupabase()!
            .from('user_display_prefs')
            .select('text_size, font, bold')
            .eq('user_id', userId)
            .maybeSingle()
            .then(({ data, error }) => {
              if (!error) setDisplay(data ? normalizeDisplay(data) : DEFAULT_DISPLAY);
            });
        }
      } catch (err: any) {
        // A reload that does not answer (a Refresh or a live check while the connection is down) must not take the whole
        // app away: the loaded account stays. A refusal, or an account that was switched off, is an answer and is shown.
        const noAnswer = err instanceof ApiError && (!err.status || [408, 429].includes(err.status) || err.status >= 500);
        if (loadedFor.current !== userId || !noAnswer) setProfileError(err.message);
      } finally {
        setLoadingProfile(false);
      }
    },
    [reloadSettings]
  );

  // Someone changed an account (maybe mine: role, coaching, approver, active): reload my profile — the new account type,
  // menu and pages apply at once. The server already checks the role again on every request.
  useLiveVersion(() => {
    if (authUserId) return loadProfile(authUserId);
  }, ['accounts'], Boolean(authUserId));

  // Settings changed the levels or the curriculum (a level removed, brought back, deleted, renamed or moved): the level lists of
  // every screen follow, also those already open and after One Refresh (docs/LEVELS_CUSTOMIZABLE_PLAN_2026-12-22.md, point 5).
  // A coach may not read the whole configuration: the basics (level names, in use, order) are enough there.
  useLiveVersion(
    () => (isStaffRole(profile?.role) ? loadAcademyConfig(true).catch(() => loadAcademyBasics()) : loadAcademyBasics()),
    ['config', 'curriculum'],
    Boolean(authUserId && profile),
  );

  // Before the browser paints: with a plain effect, the first picture after the sign-in is known had no profile and nothing
  // loading yet, so "No access" flashed up
  useLayoutEffect(() => {
    // another account (or none): nothing the previous account loaded may be shown again
    invalidateShared();
    resetNavCounts();
    loadedFor.current = null;
    if (authUserId) loadProfile(authUserId);
    else {
      setProfile(null);
      setCoachProfile(null);
      setSettings(null);
    }
  }, [authUserId, loadProfile]);

  const signOut = useCallback(
    async (notice = '') => {
      if (authUserId) clearLocalCachedBatches(authUserId);
      // Revoke page-unlock sessions on the server before the token disappears.
      await apiFetch('/api/locks/revoke-all', { method: 'POST' }).catch(() => undefined);
      await getSupabase()?.auth.signOut();
      setDisplay(DEFAULT_DISPLAY); // the next person on this device starts at the normal size
      setProfile(null);
      setCoachProfile(null);
      setLoginNotice(notice);
    },
    [authUserId]
  );

  // a change of the levels draws every page again (their lists follow Settings at once, also after One Refresh)
  const levelsVersion = useLevelsVersion();
  const value = useMemo<AuthState>(
    () => ({
      levelsVersion,
      authUserId,
      checkingSession,
      loadingProfile,
      profileError,
      profile,
      coachProfile,
      settings,
      isStaff: isStaffRole(profile?.role),
      isSuperAdmin: profile?.role === 'super_admin',
      // Coaching only while the coach profile is ACTIVE: an account changed to plain Admin / Super Admin keeps its (paused)
      // coach profile and history, but is no longer a coach anywhere (nav, My Workspace, labels).
      isCoach: coachProfile?.coach_status === 'active',
      canApprove: profile?.role === 'super_admin' || (profile?.role === 'admin' && profile?.can_approve_attendance === true),
      isOwner: Boolean(profile && settings?.recovery_owner_id && profile.id === settings.recovery_owner_id),
      reloadProfile: async () => {
        if (authUserId) await loadProfile(authUserId);
      },
      reloadSettings,
      signOut,
      loginNotice,
    }),
    [authUserId, checkingSession, loadingProfile, profileError, profile, coachProfile, settings, loadProfile, reloadSettings, signOut, loginNotice, levelsVersion]
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
};

export function useAuth(): AuthState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth must be used inside <AuthProvider>.');
  return v;
}

/** For pages that only render once a profile is loaded (inside the shell). */
export function useProfile(): UserProfile {
  const { profile } = useAuth();
  if (!profile) throw new Error('No profile loaded.');
  return profile;
}

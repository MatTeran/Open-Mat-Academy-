import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Linking from 'expo-linking';
import {
  createContext,
  PropsWithChildren,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import {
  AcademyServiceError,
  fetchMyMemberships,
  joinAcademy as joinAcademyRequest,
  type JoinResult,
  type MyMembership,
} from '../../services/supabase/academies';
import { fetchGymLook, type GymLook } from '../../services/supabase/gymLook';
import { saveFamilyPlan } from '../../services/supabase/liveData';
import { forgetPlan, rememberedPlan } from '../familyPlan';
import { useAuth } from './AuthProvider';

const PENDING_LINK_KEY = '@my-gi/pending-join-link';

/**
 * ready         — signed in with an active academy (or demo/guest mode)
 * needsAcademy  — signed in, not part of any academy yet
 * pending       — joined an academy that requires approval
 * error         — memberships couldn't be loaded (offline etc.)
 */
export type MembershipGate = 'loading' | 'ready' | 'needsAcademy' | 'pending' | 'error';

export type StartTab = 'Home' | 'Schedule';

export interface PendingJoinLink {
  joinCode?: string;
  inviteToken?: string;
}

interface MembershipContextValue {
  gate: MembershipGate;
  memberships: MyMembership[];
  activeMembership: MyMembership | null;
  pendingMembership: MyMembership | null;
  /** A join code or invite opened from a link, waiting to be confirmed. */
  pendingLink: PendingJoinLink | null;
  refresh: () => Promise<void>;
  /** Quietly look again while waiting for the gym to let them in. */
  checkApproval: () => Promise<void>;
  join: (input: {
    academyId?: string;
    joinCode?: string;
    inviteToken?: string;
  }) => Promise<JoinResult>;
  dismissPendingLink: () => Promise<void>;
  /** The gym's logo, banner and address, once loaded. */
  look: GymLook | null;
  /** Just let in: show them their gym before the rest of the app. */
  welcoming: boolean;
  finishWelcome: (tab: StartTab) => void;
  /** The tab the app opens on after the welcome screen. */
  startTab: StartTab;
  /**
   * Set when the app should read and write live academy data: a real signed-in
   * account (not guest / offline demo) with an active academy membership.
   * Null means demo data.
   */
  /** Looking around the sample gym: made-up data, nothing is saved to a real gym. */
  isSample: boolean;
  liveAcademyId: string | null;
  liveUserId: string | null;
}

/** Offline demo personas get a local session that Supabase doesn't know. */
export function isLocalDemoSession(accessToken: string | null | undefined): boolean {
  return Boolean(accessToken && (accessToken.startsWith('demo-access-') || accessToken.startsWith('guest-demo')));
}

const MembershipContext = createContext<MembershipContextValue | null>(null);

/** Parses openmat://join?code=ABC123 or openmat://join?invite=TOKEN (also https links with /join). */
export function parseJoinLink(url: string | null | undefined): PendingJoinLink | null {
  if (!url) {
    return null;
  }
  try {
    const parsed = Linking.parse(url);
    const path = (parsed.hostname ?? '') + '/' + (parsed.path ?? '');
    if (!/(^|\/)join(\/|$)/i.test(path)) {
      return null;
    }
    const params = parsed.queryParams ?? {};
    const code = typeof params.code === 'string' ? params.code.trim() : '';
    const invite = typeof params.invite === 'string' ? params.invite.trim() : '';
    if (invite) {
      return { inviteToken: invite };
    }
    if (code) {
      return { joinCode: code.toUpperCase() };
    }
    return null;
  } catch {
    return null;
  }
}

/** Who's training was answered before there was a gym to save it to. */
async function sendPlan(userId: string, memberships: MyMembership[]): Promise<void> {
  const plan = await rememberedPlan(userId);
  if (!plan || memberships.length === 0) {
    return;
  }
  try {
    await saveFamilyPlan(memberships[0].academyId, plan.trains, plan.kids);
    await forgetPlan(userId);
  } catch {
    // Still on this phone; it's sent the next time the app opens.
  }
}

export function MembershipProvider({ children }: PropsWithChildren) {
  const { isAuthenticated, isGuest, isConfigured, user, session } = useAuth();
  const [memberships, setMemberships] = useState<MyMembership[]>([]);
  const [loadState, setLoadState] = useState<'idle' | 'loading' | 'loaded' | 'error' | 'skipped'>('idle');
  const [pendingLink, setPendingLink] = useState<PendingJoinLink | null>(null);
  const [look, setLook] = useState<GymLook | null>(null);
  const [welcomeTo, setWelcomeTo] = useState<string | null>(null);
  const [startTab, setStartTab] = useState<StartTab>('Home');
  // Gyms this person was waiting on, to notice when one lets them in.
  const waitingOn = useRef(new Set<string>());

  const liveMode =
    isAuthenticated && !isGuest && isConfigured && !isLocalDemoSession(session?.accessToken);

  // Remember join links even if they arrive before sign-up finishes.
  const storeLink = useCallback(async (link: PendingJoinLink | null) => {
    setPendingLink(link);
    try {
      if (link) {
        await AsyncStorage.setItem(PENDING_LINK_KEY, JSON.stringify(link));
      } else {
        await AsyncStorage.removeItem(PENDING_LINK_KEY);
      }
    } catch {
      // In-memory link still works for this session.
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const initial = parseJoinLink(await Linking.getInitialURL());
        if (initial) {
          if (mounted) {
            await storeLink(initial);
          }
          return;
        }
        const saved = await AsyncStorage.getItem(PENDING_LINK_KEY);
        if (mounted && saved) {
          setPendingLink(JSON.parse(saved) as PendingJoinLink);
        }
      } catch {
        // Ignore; links are a convenience.
      }
    })();
    const subscription = Linking.addEventListener('url', ({ url }) => {
      const link = parseJoinLink(url);
      if (link) {
        void storeLink(link);
      }
    });
    return () => {
      mounted = false;
      subscription.remove();
    };
  }, [storeLink]);

  const userId = user?.id ?? null;

  const refresh = useCallback(async () => {
    if (!liveMode) {
      setMemberships([]);
      setLoadState('skipped');
      return;
    }
    setLoadState('loading');
    try {
      const next = await fetchMyMemberships();
      if (userId) {
        await sendPlan(userId, next);
      }
      setMemberships(next);
      setLoadState('loaded');
    } catch (error) {
      if (error instanceof AcademyServiceError && error.notDeployed) {
        // Database not migrated yet: don't lock existing users out.
        setMemberships([]);
        setLoadState('skipped');
        return;
      }
      setLoadState('error');
    }
  }, [liveMode, userId]);

  // From waiting (or from no gym at all) to in: that's when the welcome shows.
  useEffect(() => {
    const letIn = memberships.find((m) => m.status === 'active' && waitingOn.current.has(m.academyId));
    waitingOn.current = new Set(memberships.filter((m) => m.status === 'pending').map((m) => m.academyId));
    if (letIn) setWelcomeTo(letIn.academyId);
  }, [memberships]);

  const checkApproval = useCallback(async () => {
    try {
      const next = await fetchMyMemberships();
      if (next.length > 0) {
        setMemberships(next);
      }
    } catch {
      // Offline: the next check will catch up.
    }
  }, []);

  useEffect(() => {
    void refresh();
    // Re-check when the signed-in user changes.
  }, [refresh, user?.id]);

  const join = useCallback(
    async (input: { academyId?: string; joinCode?: string; inviteToken?: string }) => {
      const result = await joinAcademyRequest(input);
      const already = memberships.some((m) => m.academyId === result.academyId && m.status === 'active');
      if (result.status === 'active' && !already) setWelcomeTo(result.academyId);
      await storeLink(null);
      await refresh();
      return result;
    },
    [memberships, refresh, storeLink],
  );

  const dismissPendingLink = useCallback(() => storeLink(null), [storeLink]);

  const activeMembership = memberships.find((m) => m.status === 'active') ?? null;
  const pendingMembership = memberships.find((m) => m.status === 'pending') ?? null;

  const lookFor = liveMode ? ((activeMembership ?? pendingMembership)?.academyId ?? null) : null;
  useEffect(() => {
    let mounted = true;
    setLook((current) => (current?.academyId === lookFor ? current : null));
    if (lookFor) {
      fetchGymLook({ academyId: lookFor })
        .then((next) => mounted && setLook(next))
        .catch(() => undefined); // The standard look stays.
    }
    return () => {
      mounted = false;
    };
  }, [lookFor]);

  const finishWelcome = useCallback((tab: StartTab) => {
    setStartTab(tab);
    setWelcomeTo(null);
  }, []);
  const welcoming = Boolean(welcomeTo && activeMembership?.academyId === welcomeTo);

  let gate: MembershipGate;
  if (!isAuthenticated || loadState === 'skipped') {
    gate = 'ready';
  } else if (loadState === 'idle' || loadState === 'loading') {
    gate = 'loading';
  } else if (loadState === 'error') {
    gate = 'error';
  } else if (activeMembership) {
    gate = 'ready';
  } else if (pendingMembership) {
    gate = 'pending';
  } else {
    gate = 'needsAcademy';
  }

  const liveAcademyId = liveMode && activeMembership ? activeMembership.academyId : null;
  const liveUserId = liveAcademyId ? (user?.id ?? null) : null;

  const value = useMemo<MembershipContextValue>(
    () => ({
      isSample: isAuthenticated && !liveMode,
      liveAcademyId,
      liveUserId,
      gate,
      memberships,
      activeMembership,
      pendingMembership,
      pendingLink: liveMode ? pendingLink : null,
      refresh,
      checkApproval,
      join,
      dismissPendingLink,
      look,
      welcoming,
      finishWelcome,
      startTab,
    }),
    [
      gate,
      memberships,
      activeMembership,
      pendingMembership,
      isAuthenticated,
      liveMode,
      pendingLink,
      refresh,
      checkApproval,
      join,
      dismissPendingLink,
      liveAcademyId,
      liveUserId,
      look,
      welcoming,
      finishWelcome,
      startTab,
    ],
  );

  return (
    <MembershipContext.Provider value={value}>{children}</MembershipContext.Provider>
  );
}

export function useMembership(): MembershipContextValue {
  const context = useContext(MembershipContext);
  if (!context) {
    throw new Error('useMembership must be used within MembershipProvider');
  }
  return context;
}

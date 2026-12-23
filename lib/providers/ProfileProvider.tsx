import { SAMPLE_PROMOTIONS } from '../data/sampleGym';
import AsyncStorage from '@react-native-async-storage/async-storage';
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
  DEFAULT_ATHLETE_HUB,
  formatBeltRank,
  formatMembershipPlan,
  formatStripeCount,
} from '../mocks/profile';
import {
  addLiveFamilyMember,
  fetchMyBelt,
  fetchMyFamily,
  isSavedFamilyId,
  removeLiveFamilyMember,
  updateLiveFamilyMember,
  type LiveFamilyRow,
  fetchMyPromotions,
  fetchMyRecentVisits,
  type LiveBeltRow,
  type LivePromotionRow,
  type LiveVisitRow,
} from '../../services/supabase/liveData';
import type {
  AppSettings,
  AthleteHub,
  AttendanceEntry,
  FamilyMember,
  NotificationSettings,
  PaymentMethod,
  ProfileDataStatus,
  PromotionRecord,
} from '../../types/profile';
import type { BeltRank, FamilyBelt } from '../../types/user';
import { useAuth } from './AuthProvider';
import { weekStreaks } from '../../utils/liveJourney';
import { useMembership } from './MembershipProvider';

const LIVE_CACHE_PREFIX = '@my-gi/profile-live/';

interface LiveProfileBundle {
  belt: LiveBeltRow | null;
  promotions: LivePromotionRow[];
  visits: LiveVisitRow[];
}

const BELTS: BeltRank[] = ['white', 'blue', 'purple', 'brown', 'black'];

function toBelt(value: string | null | undefined): BeltRank {
  return (BELTS as string[]).includes(value ?? '') ? (value as BeltRank) : 'white';
}

const FAMILY_BELTS: FamilyBelt[] = [...BELTS, 'grey', 'yellow', 'orange', 'green'];

function toFamilyBelt(value: string | null | undefined): FamilyBelt {
  return (FAMILY_BELTS as string[]).includes(value ?? '') ? (value as FamilyBelt) : 'white';
}

function toStripes(value: number | null | undefined): 0 | 1 | 2 | 3 | 4 {
  const n = Math.max(0, Math.min(4, Math.round(Number(value ?? 0))));
  return n as 0 | 1 | 2 | 3 | 4;
}

function familyFromRow(row: LiveFamilyRow): FamilyMember {
  return {
    id: row.id,
    fullName: row.full_name,
    relationship: row.relationship,
    belt: toFamilyBelt(row.belt),
    stripes: toStripes(row.stripes),
    membershipPlan: row.program ?? 'Kids Program',
  };
}

function familyInput(member: Partial<Omit<FamilyMember, 'id'>>) {
  return {
    fullName: member.fullName,
    relationship: member.relationship,
    belt: member.belt,
    stripes: member.stripes,
    program: member.membershipPlan === undefined ? undefined : member.membershipPlan,
  };
}

function visitDate(visit: LiveVisitRow): string {
  if (visit.checked_in_at) {
    return visit.checked_in_at;
  }
  if (visit.class) {
    const [y, m, d] = visit.class.date.split('-').map(Number);
    const [hh, mm] = visit.class.start_time.split(':').map(Number);
    return new Date(y, (m ?? 1) - 1, d ?? 1, hh || 0, mm || 0).toISOString();
  }
  return visit.created_at;
}

/** Fold live rows into the hub the Profile screens already render. */
function applyLiveBundle(
  current: AthleteHub,
  bundle: LiveProfileBundle,
  academyName: string,
): AthleteHub {
  const now = new Date();
  const recentAttendance: AttendanceEntry[] = bundle.visits.map((visit) => ({
    id: visit.id,
    date: visitDate(visit),
    classTitle: visit.class?.title ?? 'Class',
    instructor: visit.class?.instructor_name ?? '',
  }));
  const thisMonth = bundle.visits.filter((visit) => {
    const date = new Date(visitDate(visit));
    return date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth();
  });
  const belt = bundle.belt;
  return {
    ...current,
    beltProgress: {
      belt: toBelt(belt?.belt),
      stripes: toStripes(belt?.stripes),
      promotedAt:
        belt?.promotion_date ??
        belt?.time_at_belt_started_at ??
        bundle.promotions[0]?.date ??
        '',
      nextStripeHint: belt
        ? 'Your coach records stripes and belts. Keep showing up!'
        : "Your coach hasn't recorded your belt yet. Ask them at your next class.",
    },
    membership: {
      ...current.membership,
      academyName,
      memberSince: '',
    },
    paymentMethod: null,
    recentAttendance: recentAttendance.slice(0, 10),
    attendanceSummary: {
      ...current.attendanceSummary,
      monthLabel: now.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }),
      classesAttended: thisMonth.length,
      // Weeks in a row, from real check-ins.
      streakDays: weekStreaks(
        bundle.visits.flatMap((visit) =>
          visit.class ? [{ date: visit.class.date, startTime: '', isOpenMat: false }] : [],
        ),
        now,
      ).current,
      openMats: thisMonth.filter((visit) => visit.class?.is_open_mat).length,
    },
  };
}

const AVATAR_STORAGE_KEY = '@open-mat/profile-avatar-uri';
const FAMILY_STORAGE_KEY = '@open-mat/profile-family-members';

interface ProfileContextValue {
  hub: AthleteHub;
  /** 'demo' for guest/offline personas; otherwise the live academy load state. */
  dataStatus: ProfileDataStatus;
  /** True when belt and stripes come from the academy (coach-managed). */
  isLive: boolean;
  /** Coach-recorded promotions, newest first (live academy only). */
  promotions: PromotionRecord[];
  refreshLive: () => Promise<void>;
  membershipLabel: string;
  beltLabel: string;
  stripesLabel: string;
  paymentLabel: string;
  attendanceLabel: string;
  familyCountLabel: string;
  updateNotifications: (patch: Partial<NotificationSettings>) => void;
  updateSettings: (patch: Partial<AppSettings>) => void;
  setPaymentMethod: (method: PaymentMethod | null) => void;
  setBeltProgress: (belt: BeltRank, stripes: 0 | 1 | 2 | 3 | 4) => void;
  setAvatarUri: (uri: string | null) => Promise<void>;
  /** Saved to the account when signed in to a gym; throws if it can't save. */
  unlinkFamilyMember: (memberId: string) => Promise<void>;
  addFamilyMember: (member: Omit<FamilyMember, 'id'>) => Promise<void>;
  updateFamilyMember: (
    memberId: string,
    patch: Partial<Omit<FamilyMember, 'id'>>,
  ) => Promise<void>;
}

const ProfileContext = createContext<ProfileContextValue | null>(null);

export function ProfileProvider({ children }: PropsWithChildren) {
  const { user, isGuest, isConfigured } = useAuth();
  const { liveAcademyId, liveUserId, activeMembership } = useMembership();
  const isLive = Boolean(liveAcademyId && liveUserId);
  const liveAcademyName = activeMembership?.academyName ?? '';
  const [liveBundle, setLiveBundle] = useState<LiveProfileBundle | null>(null);
  const [liveStatus, setLiveStatus] = useState<ProfileDataStatus>('demo');
  // Demo family only for guest/demo mode; real accounts start with their own.
  const demoMode = isGuest || !isConfigured;
  const accountKey = user?.id ?? (isGuest ? 'guest' : 'signed-out');
  // The sample family has its own key, so phones drop older saved sample names.
  const familyKey = demoMode
    ? `${FAMILY_STORAGE_KEY}/sample-2/${accountKey}`
    : `${FAMILY_STORAGE_KEY}/${accountKey}`;
  const avatarKey = `${AVATAR_STORAGE_KEY}/${accountKey}`;

  const [hub, setHub] = useState<AthleteHub>(DEFAULT_ATHLETE_HUB);
  const [restoredKey, setRestoredKey] = useState<string | null>(null);
  const hubRef = useRef(hub);
  hubRef.current = hub;

  // Load this account's family and photo; never show another account's.
  useEffect(() => {
    let mounted = true;
    setRestoredKey(null);
    setHub((current) => ({
      ...current,
      avatarUri: null,
      familyMembers: demoMode ? DEFAULT_ATHLETE_HUB.familyMembers : [],
    }));
    async function restore() {
      try {
        const [storedFamily, storedAvatar] = await Promise.all([
          AsyncStorage.getItem(familyKey),
          AsyncStorage.getItem(avatarKey),
        ]);
        if (!mounted) {
          return;
        }
        const stored = storedFamily ? (JSON.parse(storedFamily) as FamilyMember[]) : null;
        // A real account never keeps sample relatives.
        const parsed =
          Array.isArray(stored) && !demoMode
            ? stored.filter(
                (member) =>
                  !DEFAULT_ATHLETE_HUB.familyMembers.some((demo) => demo.id === member.id),
              )
            : stored;
        setHub((current) => ({
          ...current,
          avatarUri: storedAvatar ?? current.avatarUri,
          // Saved list, plus anyone added while it was loading.
          familyMembers: Array.isArray(parsed)
            ? [
                ...parsed,
                ...current.familyMembers.filter(
                  (member) =>
                    !parsed.some((saved) => saved.id === member.id) &&
                    !DEFAULT_ATHLETE_HUB.familyMembers.some((demo) => demo.id === member.id),
                ),
              ]
            : current.familyMembers,
        }));
      } catch {
        // Keep defaults if storage is unreadable.
      } finally {
        if (mounted) {
          setRestoredKey(familyKey);
        }
      }
    }
    void restore();
    return () => {
      mounted = false;
    };
  }, [avatarKey, demoMode, familyKey]);

  // Save linked family whenever it changes (after this account's restore).
  useEffect(() => {
    if (restoredKey !== familyKey) {
      return;
    }
    AsyncStorage.setItem(familyKey, JSON.stringify(hub.familyMembers)).catch(() => {
      // Keep in-memory changes even if persistence fails.
    });
  }, [familyKey, hub.familyMembers, restoredKey]);

  const updateNotifications = useCallback(
    (patch: Partial<NotificationSettings>) => {
      setHub((current) => ({
        ...current,
        notifications: { ...current.notifications, ...patch },
      }));
    },
    [],
  );

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    setHub((current) => ({
      ...current,
      settings: { ...current.settings, ...patch },
    }));
  }, []);

  const refreshLive = useCallback(async () => {
    if (!liveAcademyId || !liveUserId) {
      return;
    }
    const cacheKey = `${LIVE_CACHE_PREFIX}${liveUserId}/${liveAcademyId}`;
    try {
      const [belt, promotions, visits] = await Promise.all([
        fetchMyBelt(liveUserId, liveAcademyId),
        fetchMyPromotions(liveUserId, liveAcademyId),
        fetchMyRecentVisits(liveUserId),
      ]);
      const bundle = { belt, promotions, visits };
      setLiveBundle(bundle);
      setLiveStatus('ready');
      AsyncStorage.setItem(cacheKey, JSON.stringify(bundle)).catch(() => undefined);
    } catch {
      // Offline: fall back to the last saved copy.
      try {
        const raw = await AsyncStorage.getItem(cacheKey);
        if (raw) {
          setLiveBundle(JSON.parse(raw) as LiveProfileBundle);
          setLiveStatus('ready');
          return;
        }
      } catch {
        // ignore
      }
      setLiveStatus('error');
    }
  }, [liveAcademyId, liveUserId]);

  useEffect(() => {
    setLiveBundle(null);
    if (!liveAcademyId || !liveUserId) {
      setLiveStatus('demo');
      return;
    }
    setLiveStatus('loading');
    void refreshLive();
  }, [liveAcademyId, liveUserId, refreshLive]);

  const setPaymentMethod = useCallback((method: PaymentMethod | null) => {
    setHub((current) => ({
      ...current,
      paymentMethod: method,
    }));
  }, []);

  const setBeltProgress = useCallback(
    (belt: BeltRank, stripes: 0 | 1 | 2 | 3 | 4) => {
      setHub((current) => ({
        ...current,
        beltProgress: {
          ...current.beltProgress,
          belt,
          stripes,
        },
      }));
    },
    [],
  );

  const setAvatarUri = useCallback(async (uri: string | null) => {
    setHub((current) => ({ ...current, avatarUri: uri }));
    try {
      if (uri) {
        await AsyncStorage.setItem(avatarKey, uri);
      } else {
        await AsyncStorage.removeItem(avatarKey);
      }
    } catch {
      // Keep in-memory photo even if persistence fails.
    }
  }, [avatarKey]);

  // Live: the account's saved family is the source of truth. Anyone added
  // on this phone before saving existed is uploaded once.
  useEffect(() => {
    if (!isLive || !liveUserId || !liveAcademyId || restoredKey !== familyKey) {
      return;
    }
    let active = true;
    (async () => {
      try {
        let rows = await fetchMyFamily(liveUserId, liveAcademyId);
        const localOnly = hubRef.current.familyMembers.filter(
          (member) =>
            !isSavedFamilyId(member.id) &&
            !rows.some((row) => row.full_name.trim() === member.fullName.trim()),
        );
        for (const member of localOnly) {
          const { fullName, relationship, belt, stripes, membershipPlan } = member;
          await addLiveFamilyMember(liveUserId, liveAcademyId, {
            fullName,
            relationship,
            belt,
            stripes,
            program: membershipPlan,
          });
        }
        if (localOnly.length > 0) {
          rows = await fetchMyFamily(liveUserId, liveAcademyId);
        }
        if (active) {
          setHub((current) => ({ ...current, familyMembers: rows.map(familyFromRow) }));
        }
      } catch {
        // Offline: keep this phone's saved copy.
      }
    })();
    return () => {
      active = false;
    };
  }, [familyKey, isLive, liveAcademyId, liveUserId, restoredKey]);

  const saveToAccount = isLive && Boolean(liveUserId && liveAcademyId);

  const unlinkFamilyMember = useCallback(
    async (memberId: string) => {
      if (saveToAccount && isSavedFamilyId(memberId)) {
        await removeLiveFamilyMember(memberId);
      }
      setHub((current) => ({
        ...current,
        familyMembers: current.familyMembers.filter((member) => member.id !== memberId),
      }));
    },
    [saveToAccount],
  );

  const addFamilyMember = useCallback(
    async (member: Omit<FamilyMember, 'id'>) => {
      if (saveToAccount && liveUserId && liveAcademyId) {
        const { fullName, relationship, belt, stripes, membershipPlan } = member;
        const row = await addLiveFamilyMember(liveUserId, liveAcademyId, {
          fullName,
          relationship,
          belt,
          stripes,
          program: membershipPlan,
        });
        setHub((current) => ({
          ...current,
          familyMembers: [...current.familyMembers, familyFromRow(row)],
        }));
        return;
      }
      setHub((current) => ({
        ...current,
        familyMembers: [
          ...current.familyMembers,
          { ...member, id: `fam-${Date.now()}-${Math.random().toString(36).slice(2, 7)}` },
        ],
      }));
    },
    [liveAcademyId, liveUserId, saveToAccount],
  );

  const updateFamilyMember = useCallback(
    async (memberId: string, patch: Partial<Omit<FamilyMember, 'id'>>) => {
      if (saveToAccount && isSavedFamilyId(memberId)) {
        await updateLiveFamilyMember(memberId, familyInput(patch));
      }
      setHub((current) => ({
        ...current,
        familyMembers: current.familyMembers.map((member) =>
          member.id === memberId ? { ...member, ...patch } : member,
        ),
      }));
    },
    [saveToAccount],
  );

  const value = useMemo<ProfileContextValue>(() => {
    const effectiveHub = isLive && liveBundle
      ? applyLiveBundle(hub, liveBundle, liveAcademyName || hub.membership.academyName)
      : isLive
        ? { ...hub, membership: { ...hub.membership, academyName: liveAcademyName || hub.membership.academyName } }
        : hub;
    const { membership, beltProgress, paymentMethod, attendanceSummary } = effectiveHub;
    const promotions: PromotionRecord[] = isLive
      ? (liveBundle?.promotions ?? []).map((row) => ({
          id: row.id,
          type: row.type,
          belt: toBelt(row.belt),
          stripes: toStripes(row.stripe),
          date: row.date,
          coachName: row.coach_name,
          notes: row.notes,
        }))
      : demoMode
        ? SAMPLE_PROMOTIONS
        : [];
    return {
      hub: effectiveHub,
      dataStatus: isLive ? liveStatus : 'demo',
      isLive,
      promotions,
      refreshLive,
      membershipLabel: `${formatMembershipPlan(membership.plan)} · ${membership.status === 'active' ? 'Active' : membership.status}`,
      beltLabel: formatBeltRank(beltProgress.belt),
      stripesLabel: formatStripeCount(beltProgress.stripes),
      paymentLabel: paymentMethod
        ? `${paymentMethod.brand} ···· ${paymentMethod.last4}`
        : 'None on file',
      attendanceLabel: `${attendanceSummary.classesAttended}/${attendanceSummary.goal} classes`,
      familyCountLabel:
        hub.familyMembers.length === 0
          ? 'None linked'
          : `${hub.familyMembers.length} linked`,
      updateNotifications,
      updateSettings,
      setPaymentMethod,
      setBeltProgress,
      setAvatarUri,
      unlinkFamilyMember,
      addFamilyMember,
      updateFamilyMember,
    };
  }, [
    hub,
    isLive,
    liveBundle,
    liveAcademyName,
    liveStatus,
    refreshLive,
    updateNotifications,
    updateSettings,
    setPaymentMethod,
    setBeltProgress,
    setAvatarUri,
    unlinkFamilyMember,
    addFamilyMember,
    updateFamilyMember,
  ]);

  return (
    <ProfileContext.Provider value={value}>{children}</ProfileContext.Provider>
  );
}

export function useProfile(): ProfileContextValue {
  const context = useContext(ProfileContext);
  if (!context) {
    throw new Error('useProfile must be used within ProfileProvider');
  }
  return context;
}

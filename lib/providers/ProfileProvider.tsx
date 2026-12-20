import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  createContext,
  PropsWithChildren,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';

import {
  DEFAULT_ATHLETE_HUB,
  formatBeltRank,
  formatMembershipPlan,
  formatStripeCount,
} from '../mocks/profile';
import type {
  AppSettings,
  AthleteHub,
  FamilyMember,
  NotificationSettings,
  PaymentMethod,
} from '../../types/profile';
import type { BeltRank } from '../../types/user';

const AVATAR_STORAGE_KEY = '@open-mat/profile-avatar-uri';
const FAMILY_STORAGE_KEY = '@open-mat/profile-family-members';

interface ProfileContextValue {
  hub: AthleteHub;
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
  unlinkFamilyMember: (memberId: string) => void;
  addFamilyMember: (member: Omit<FamilyMember, 'id'>) => void;
  updateFamilyMember: (
    memberId: string,
    patch: Partial<Omit<FamilyMember, 'id'>>,
  ) => void;
}

const ProfileContext = createContext<ProfileContextValue | null>(null);

export function ProfileProvider({ children }: PropsWithChildren) {
  const [hub, setHub] = useState<AthleteHub>(DEFAULT_ATHLETE_HUB);
  const [familyRestored, setFamilyRestored] = useState(false);

  // Restore linked family saved on this device.
  useEffect(() => {
    let mounted = true;
    async function restoreFamily() {
      try {
        const stored = await AsyncStorage.getItem(FAMILY_STORAGE_KEY);
        if (mounted && stored) {
          const parsed = JSON.parse(stored) as FamilyMember[];
          if (Array.isArray(parsed)) {
            setHub((current) => ({ ...current, familyMembers: parsed }));
          }
        }
      } catch {
        // Fall back to the default family list.
      } finally {
        if (mounted) {
          setFamilyRestored(true);
        }
      }
    }
    void restoreFamily();
    return () => {
      mounted = false;
    };
  }, []);

  // Save linked family whenever it changes (after the first restore).
  useEffect(() => {
    if (!familyRestored) {
      return;
    }
    AsyncStorage.setItem(
      FAMILY_STORAGE_KEY,
      JSON.stringify(hub.familyMembers),
    ).catch(() => {
      // Keep in-memory changes even if persistence fails.
    });
  }, [familyRestored, hub.familyMembers]);

  useEffect(() => {
    let mounted = true;

    async function restoreAvatar() {
      try {
        const stored = await AsyncStorage.getItem(AVATAR_STORAGE_KEY);
        if (!mounted || !stored) {
          return;
        }
        setHub((current) => ({ ...current, avatarUri: stored }));
      } catch {
        // Ignore restore failures; initials fallback remains.
      }
    }

    void restoreAvatar();
    return () => {
      mounted = false;
    };
  }, []);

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
        await AsyncStorage.setItem(AVATAR_STORAGE_KEY, uri);
      } else {
        await AsyncStorage.removeItem(AVATAR_STORAGE_KEY);
      }
    } catch {
      // Keep in-memory photo even if persistence fails.
    }
  }, []);

  const unlinkFamilyMember = useCallback((memberId: string) => {
    setHub((current) => ({
      ...current,
      familyMembers: current.familyMembers.filter(
        (member) => member.id !== memberId,
      ),
    }));
  }, []);

  const addFamilyMember = useCallback((member: Omit<FamilyMember, 'id'>) => {
    setHub((current) => ({
      ...current,
      familyMembers: [
        ...current.familyMembers,
        { ...member, id: `fam-${Date.now()}` },
      ],
    }));
  }, []);

  const updateFamilyMember = useCallback(
    (memberId: string, patch: Partial<Omit<FamilyMember, 'id'>>) => {
      setHub((current) => ({
        ...current,
        familyMembers: current.familyMembers.map((member) =>
          member.id === memberId ? { ...member, ...patch } : member,
        ),
      }));
    },
    [],
  );

  const value = useMemo<ProfileContextValue>(() => {
    const { membership, beltProgress, paymentMethod, attendanceSummary } = hub;
    return {
      hub,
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

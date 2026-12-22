import {
  createContext,
  PropsWithChildren,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';

import { cloneJourneyMocks } from '../mocks/journey';
import { fetchMyRecentVisits } from '../../services/supabase/liveData';
import {
  buildLiveBadges,
  buildLiveChallenges,
  buildLiveStreak,
  recentFrom,
  XP_PER_CLASS,
  type JourneyVisit,
} from '../../utils/liveJourney';
import { useMembership } from './MembershipProvider';
import { useWorkouts } from './WorkoutProvider';
import type {
  AchievementBadge,
  Challenge,
  RecentAchievement,
  TrainingStreak,
  UserGamificationProfile,
  XPActivity,
} from '../../types/journey';
import { getLevelProgress } from '../../utils/journey';

interface JourneyContextValue {
  isLoading: boolean;
  profile: UserGamificationProfile;
  streak: TrainingStreak;
  weeklyChallenges: Challenge[];
  monthlyChallenges: Challenge[];
  badges: AchievementBadge[];
  recentAchievements: RecentAchievement[];
  xpActivities: XPActivity[];
  refreshing: boolean;
  refresh: () => Promise<void>;
  getBadge: (id: string) => AchievementBadge | undefined;
  celebrateChallenge: (challengeId: string) => void;
  celebratedChallengeIds: string[];
  awardXp: (amount: number, description?: string) => void;
}

const JourneyContext = createContext<JourneyContextValue | null>(null);

async function wait(ms: number) {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

export function JourneyProvider({ children }: PropsWithChildren) {
  const { liveUserId } = useMembership();
  const { workouts } = useWorkouts();
  const [visits, setVisits] = useState<JourneyVisit[]>([]);
  const initial = cloneJourneyMocks();
  const [profile, setProfile] = useState(initial.profile);
  const [streak, setStreak] = useState(initial.streak);
  const [weeklyChallenges, setWeeklyChallenges] = useState(
    initial.weeklyChallenges,
  );
  const [monthlyChallenges, setMonthlyChallenges] = useState(
    initial.monthlyChallenges,
  );
  const [badges, setBadges] = useState(initial.badges);
  const [recentAchievements, setRecentAchievements] = useState(
    initial.recentAchievements,
  );
  const [xpActivities, setXpActivities] = useState(initial.xpActivities);
  const [isLoading, setIsLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [celebratedChallengeIds, setCelebratedChallengeIds] = useState<
    string[]
  >([]);

  const hydrate = useCallback(async () => {
    const next = cloneJourneyMocks();
    const progress = getLevelProgress(next.profile.totalXP);
    setProfile({
      ...next.profile,
      level: progress.level,
      currentLevelXP: progress.currentLevelXP,
      nextLevelXP: progress.nextLevelXP,
    });
    setStreak(next.streak);
    setWeeklyChallenges(next.weeklyChallenges);
    setMonthlyChallenges(next.monthlyChallenges);
    setBadges(next.badges);
    setRecentAchievements(next.recentAchievements);
    setXpActivities(next.xpActivities);
  }, []);

  useEffect(() => {
    let mounted = true;
    void (async () => {
      await wait(650);
      if (!mounted) {
        return;
      }
      await hydrate();
      if (mounted) {
        setIsLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [hydrate]);

  // Real members: everything below comes from their own check-ins and logs.
  const loadVisits = useCallback(async () => {
    if (!liveUserId) {
      setVisits([]);
      return;
    }
    try {
      const rows = await fetchMyRecentVisits(liveUserId, 1000);
      setVisits(
        rows.flatMap((row) =>
          row.class
            ? [
                {
                  date: row.class.date,
                  startTime: row.class.start_time.slice(0, 5).padStart(5, '0'),
                  isOpenMat: Boolean(row.class.is_open_mat),
                },
              ]
            : [],
        ),
      );
    } catch {
      // Offline: keep what we have.
    }
  }, [liveUserId]);

  useEffect(() => {
    void loadVisits();
  }, [loadVisits]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    if (liveUserId) {
      await loadVisits();
      setRefreshing(false);
      return;
    }
    await wait(700);
    await hydrate();
    setRefreshing(false);
  }, [hydrate, liveUserId, loadVisits]);

  const live = useMemo(() => {
    if (!liveUserId) {
      return null;
    }
    const now = new Date();
    const catalog = cloneJourneyMocks();
    const facts = {
      visits,
      techniques: workouts.flatMap((log) =>
        log.techniques.map((id) => ({ id, date: log.date.slice(0, 10) })),
      ),
    };
    const level = getLevelProgress(visits.length * XP_PER_CLASS);
    const liveBadges = buildLiveBadges(catalog.badges, facts);
    const liveStreak = buildLiveStreak(visits, now);
    const weekly = buildLiveChallenges(catalog.weeklyChallenges, facts, now);
    const monthly = buildLiveChallenges(catalog.monthlyChallenges, facts, now);
    return {
      profile: {
        ...catalog.profile,
        userId: liveUserId,
        level: level.level,
        totalXP: level.totalXP,
        currentLevelXP: level.currentLevelXP,
        nextLevelXP: level.nextLevelXP,
        currentStreak: liveStreak.currentStreak,
        bestStreak: liveStreak.bestStreak,
        weeklyTrainingDays: liveStreak.weeklyTrainingDays,
        unlockedBadgeIds: liveBadges.filter((badge) => badge.isUnlocked).map((badge) => badge.id),
        activeChallengeIds: [...weekly, ...monthly].map((challenge) => challenge.id),
      },
      streak: liveStreak,
      weeklyChallenges: weekly,
      monthlyChallenges: monthly,
      badges: liveBadges,
      recentAchievements: recentFrom(liveBadges),
      xpActivities: [],
    };
  }, [liveUserId, visits, workouts]);

  const shownBadges = live?.badges ?? badges;
  const getBadge = useCallback(
    (id: string) => shownBadges.find((badge) => badge.id === id),
    [shownBadges],
  );

  const celebrateChallenge = useCallback((challengeId: string) => {
    setCelebratedChallengeIds((current) =>
      current.includes(challengeId) ? current : [...current, challengeId],
    );
  }, []);

  const awardXp = useCallback((amount: number, description = 'XP earned') => {
    if (amount <= 0) {
      return;
    }
    if (liveUserId) {
      void loadVisits(); // Real XP comes from the check-in itself.
      return;
    }
    setProfile((current) => {
      const progress = getLevelProgress(current.totalXP + amount);
      return {
        ...current,
        totalXP: progress.totalXP,
        level: progress.level,
        currentLevelXP: progress.currentLevelXP,
        nextLevelXP: progress.nextLevelXP,
      };
    });
    setXpActivities((current) => [
      {
        id: `xp-${Date.now()}`,
        activityType: 'complete_class',
        description,
        xpAmount: amount,
        createdAt: new Date().toISOString(),
      },
      ...current,
    ]);
  }, [liveUserId, loadVisits]);

  const value = useMemo<JourneyContextValue>(
    () => ({
      isLoading,
      profile,
      streak,
      weeklyChallenges,
      monthlyChallenges,
      badges,
      recentAchievements,
      xpActivities,
      ...(live ?? {}),
      refreshing,
      refresh,
      getBadge,
      celebrateChallenge,
      celebratedChallengeIds,
      awardXp,
    }),
    [
      live,
      isLoading,
      profile,
      streak,
      weeklyChallenges,
      monthlyChallenges,
      badges,
      recentAchievements,
      xpActivities,
      refreshing,
      refresh,
      getBadge,
      celebrateChallenge,
      celebratedChallengeIds,
      awardXp,
    ],
  );

  return (
    <JourneyContext.Provider value={value}>{children}</JourneyContext.Provider>
  );
}

export function useJourney(): JourneyContextValue {
  const context = useContext(JourneyContext);
  if (!context) {
    throw new Error('useJourney must be used within JourneyProvider');
  }
  return context;
}

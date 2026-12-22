import {
  CompositeNavigationProp,
  useFocusEffect,
  useNavigation,
} from '@react-navigation/native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import * as Haptics from 'expo-haptics';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AccessibilityInfo, Alert, StyleSheet, View } from 'react-native';

import {
  AcademyHero,
  AcademyPulseSection,
  AchievementsBarCard,
  DashboardGrid,
  FadeIn,
  GreetingSection,
  JourneyCard,
  LocalEventsCard,
  NotificationPermissionCard,
  Screen,
  Spacer,
  TodaySchedulePeek,
  TrainingStreakCard,
  W1NextClassCard,
} from '../../components';
import {
  CHECK_IN_OPENS_MINUTES,
  useAuth,
  useMembership,
  useNotifications,
  useProfile,
  useReservations,
  useSchedule,
} from '../../hooks';
import {
  buildNextClassSummary,
  HOME_USER_SUMMARY,
} from '../../lib/mocks/home';
import { useCommunity } from '../../lib/providers/CommunityProvider';
import { fetchGymContact, type GymContact } from '../../services/supabase/liveData';
import { useJourney } from '../../lib/providers/JourneyProvider';
import { takeParentFlag } from '../../lib/onboardingIntent';
import { spacing, w1Spacing } from '../../lib/theme';
import type { HomeStackParamList, MainTabParamList } from '../../types';
import type {
  HomeUserSummary,
  NextClassReservationStatus,
} from '../../types/home';
import type { ScheduleClass } from '../../types/schedule';
import {
  formatClock,
  getClassDurationMinutes,
  getFirstName,
  getGreeting,
  getMotivationalMessage,
  nextClassCardModelFor,
  sortByStart,
} from '../../utils';

type HomeNavigation = CompositeNavigationProp<
  NativeStackNavigationProp<HomeStackParamList, 'HomeMain'>,
  BottomTabNavigationProp<MainTabParamList>
>;

const CHECK_IN_XP = 100;

function parseAcademy(membershipName?: string | null): {
  academyName: string;
  locationLabel: string;
} {
  const raw = membershipName?.trim() || 'My Gi · Central Valley';
  const [namePart, locationPart] = raw.split('·').map((part) => part.trim());
  return {
    academyName: (namePart || 'My Gi').toUpperCase(),
    locationLabel: (locationPart || 'Central Valley, California').toUpperCase(),
  };
}

function withCalifornia(locationLabel: string): string {
  if (locationLabel.includes(',')) {
    return locationLabel;
  }
  if (/california/i.test(locationLabel)) {
    return locationLabel;
  }
  return `${locationLabel}, CALIFORNIA`;
}

export function HomeScreen() {
  const { user } = useAuth();
  const { hub } = useProfile();
  const { seminars, announcements } = useCommunity();
  const { profile, streak, awardXp, badges } = useJourney();
  const {
    permissionPromptStatus,
    enableNotifications,
    deferPermissionPrompt,
    openSettings,
    unreadCount,
  } = useNotifications();
  const { isReserved, isCheckedIn, isWaitlisted, reserveClass, joinWaitlist, checkIn, undoCheckIn } = useReservations();
  const schedule = useSchedule();
  const { activeMembership, liveAcademyId } = useMembership();
  const [gym, setGym] = useState<GymContact | null>(null);
  useEffect(() => {
    let cancelled = false;
    if (!liveAcademyId) {
      setGym(null);
      return;
    }
    fetchGymContact(liveAcademyId)
      .then((contact) => {
        if (!cancelled) setGym(contact);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [liveAcademyId]);

  // Recompute the next class as time passes and whenever Home regains focus.
  const [clock, setClock] = useState(() => Date.now());
  useFocusEffect(
    useCallback(() => {
      setClock(Date.now());
      const timer = setInterval(() => setClock(Date.now()), 60_000);
      return () => clearInterval(timer);
    }, []),
  );
  // Live academy: a reserved class whose check-in is open comes first, then the next class.
  const liveNext = useMemo((): { classItem: ScheduleClass; startsAt: Date } | null => {
    if (!schedule.isLive) {
      return null;
    }
    const now = new Date(clock);
    const openReserved = schedule.classes.find((item) => {
      const startsAt = schedule.startsAtFor(item);
      const endsAt =
        startsAt.getTime() + getClassDurationMinutes(item.startTime, item.endTime) * 60_000;
      return (
        isReserved(item.id, startsAt) &&
        now.getTime() >= startsAt.getTime() - CHECK_IN_OPENS_MINUTES * 60_000 &&
        now.getTime() <= endsAt
      );
    });
    if (openReserved) {
      return { classItem: openReserved, startsAt: schedule.startsAtFor(openReserved) };
    }
    return schedule.nextClass(now);
  }, [clock, isReserved, schedule]);
  const liveAcademyName = activeMembership?.academyName ?? 'Your academy';
  const NEXT_CLASS_SUMMARY = useMemo(
    () =>
      buildNextClassSummary(
        new Date(clock),
        schedule.isLive
          ? { next: nextClassCardModelFor(liveNext, liveAcademyName), location: liveAcademyName }
          : undefined,
      ),
    [clock, liveAcademyName, liveNext, schedule.isLive],
  );
  const nextStartsAt = useMemo(
    () => new Date(NEXT_CLASS_SUMMARY.startsAt),
    [NEXT_CLASS_SUMMARY.startsAt],
  );
  const nextReserved = isReserved(NEXT_CLASS_SUMMARY.id, nextStartsAt);
  const nextWaitlisted = isWaitlisted(NEXT_CLASS_SUMMARY.id, nextStartsAt);
  const nextFull = schedule.isLive && schedule.getClassById(NEXT_CLASS_SUMMARY.id)?.spotsLeft === 0;
  const nextCheckedIn = isCheckedIn(NEXT_CLASS_SUMMARY.id, nextStartsAt);
  const checkInOpen = schedule.isLive
    ? Boolean(liveNext) &&
      clock >= nextStartsAt.getTime() - CHECK_IN_OPENS_MINUTES * 60_000
    : NEXT_CLASS_SUMMARY.status === 'soon';
  const nextClassEmptyLabel = schedule.isLive && !liveNext
    ? schedule.status === 'loading'
      ? 'Loading classes…'
      : schedule.status === 'error'
        ? "Couldn't load classes"
        : 'No upcoming classes'
    : null;
  const navigation = useNavigation<HomeNavigation>();

  // Parents said so while signing up: take them straight to adding their kids.
  useEffect(() => {
    if (!liveAcademyId) {
      return;
    }
    void takeParentFlag().then((isParent) => {
      if (isParent) {
        navigation.navigate('Profile', { screen: 'LinkedFamily', initial: false });
      }
    });
  }, [liveAcademyId, navigation]);

  const [checkInPhase, setCheckInPhase] = useState<
    'idle' | 'check_in' | 'checked_in'
  >('idle');
  const [actionLoading, setActionLoading] = useState(false);
  const [xpEarnedLabel, setXpEarnedLabel] = useState<string | null>(null);
  const [weeklyClassesCompleted, setWeeklyClassesCompleted] = useState(
    HOME_USER_SUMMARY.weeklyClassesCompleted,
  );
  const [permissionLoading, setPermissionLoading] = useState(false);
  const [permissionMessage, setPermissionMessage] = useState<string | null>(
    null,
  );

  const reservationStatus: NextClassReservationStatus = useMemo(() => {
    if (checkInPhase === 'checked_in' || nextCheckedIn) {
      return 'checked_in';
    }
    if (checkInPhase === 'check_in') {
      return 'check_in';
    }
    if (nextWaitlisted) {
      return 'waitlisted';
    }
    if (nextReserved) {
      // Check-in only opens shortly before class.
      return checkInOpen ? 'check_in' : 'reserved';
    }
    return nextFull ? 'class_full' : 'available';
  }, [checkInOpen, checkInPhase, nextCheckedIn, nextFull, nextReserved, nextWaitlisted]);

  // A new next class starts fresh.
  useEffect(() => {
    setCheckInPhase('idle');
  }, [NEXT_CLASS_SUMMARY.id, NEXT_CLASS_SUMMARY.startsAt]);

  useEffect(() => {
    if (!nextReserved && checkInPhase === 'check_in') {
      setCheckInPhase('idle');
    }
  }, [checkInPhase, nextReserved]);

  const showPermissionCard = permissionPromptStatus === 'unknown';
  const showBlockedCard = permissionPromptStatus === 'blocked';

  const { academyName, locationLabel } = useMemo(
    () =>
      schedule.isLive
        ? { academyName: liveAcademyName.toUpperCase(), locationLabel: (gym?.place ?? '').toUpperCase() }
        : parseAcademy(hub.membership.academyName),
    [gym?.place, hub.membership.academyName, liveAcademyName, schedule.isLive],
  );

  const classesThisWeek = schedule.isLive ? streak.weeklyTrainingDays : weeklyClassesCompleted;
  const journeySummary: HomeUserSummary = useMemo(
    () => ({
      firstName: getFirstName(user?.fullName),
      level: profile.level,
      currentXP: profile.currentLevelXP,
      nextLevelXP: profile.nextLevelXP,
      weeklyClassesCompleted: classesThisWeek,
      weeklyClassGoal: HOME_USER_SUMMARY.weeklyClassGoal,
      // Real members see their own numbers, even when that's zero.
      weeklyTrainingDays: streak.weeklyTrainingDays,
      currentStreak: streak.currentStreak,
      bestStreak: streak.bestStreak,
    }),
    [
      classesThisWeek,
      profile.currentLevelXP,
      profile.level,
      profile.nextLevelXP,
      streak.bestStreak,
      streak.currentStreak,
      streak.weeklyTrainingDays,
      user?.fullName,
    ],
  );

  const greeting = getGreeting();
  const firstName = getFirstName(user?.fullName);
  const motivationalMessage = getMotivationalMessage({
    weeklyClassesCompleted: classesThisWeek,
    weeklyClassGoal: HOME_USER_SUMMARY.weeklyClassGoal,
    currentStreak: journeySummary.currentStreak,
  });

  const featuredAnnouncement = announcements[0] ?? null;
  const featuredSeminar = seminars[0] ?? null;

  const announcementUnread = useMemo(() => {
    if (!featuredAnnouncement) {
      return false;
    }
    const ageMs = Date.now() - new Date(featuredAnnouncement.createdAt).getTime();
    return ageMs < 1000 * 60 * 60 * 36;
  }, [featuredAnnouncement]);

  const todayClasses = useMemo(() => sortByStart(schedule.classesOn(new Date())), [schedule]);

  const todayPeekNextLabel = useMemo(() => {
    if (todayClasses.length === 0) {
      return null;
    }
    const first = todayClasses[0];
    return `${formatClock(first.startTime)} · ${first.title}`;
  }, [todayClasses]);

  useEffect(() => {
    if (!xpEarnedLabel) {
      return;
    }
    const timer = setTimeout(() => setXpEarnedLabel(null), 2800);
    return () => clearTimeout(timer);
  }, [xpEarnedLabel]);

  const wait = (ms: number) =>
    new Promise<void>((resolve) => {
      setTimeout(resolve, ms);
    });

  const handlePrimaryClassAction = async () => {
    if (actionLoading) {
      return;
    }
    if (
      reservationStatus === 'reserved' ||
      reservationStatus === 'waitlisted' ||
      reservationStatus === 'checked_in'
    ) {
      return;
    }

    if (nextClassEmptyLabel) {
      return;
    }
    const scheduleClass = schedule.getClassById(NEXT_CLASS_SUMMARY.id);

    setActionLoading(true);
    try {
      if (reservationStatus === 'available') {
        if (scheduleClass) {
          await reserveClass(scheduleClass, nextStartsAt);
        }
        AccessibilityInfo.announceForAccessibility?.(
          `Reserved ${NEXT_CLASS_SUMMARY.title}.`,
        );
        await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
        if (checkInOpen) {
          await wait(900);
          setCheckInPhase('check_in');
          AccessibilityInfo.announceForAccessibility?.(
            `Check in is now available for ${NEXT_CLASS_SUMMARY.title}.`,
          );
        }
        return;
      }

      if (reservationStatus === 'check_in') {
        if (scheduleClass) {
          await checkIn(scheduleClass, nextStartsAt);
        } else {
          await wait(450);
        }
        setCheckInPhase('checked_in');
        setWeeklyClassesCompleted((current) =>
          Math.min(current + 1, HOME_USER_SUMMARY.weeklyClassGoal),
        );
        awardXp(CHECK_IN_XP, `Checked in · ${NEXT_CLASS_SUMMARY.title}`);
        setXpEarnedLabel(`+${CHECK_IN_XP} XP`);
        AccessibilityInfo.announceForAccessibility?.(
          `Checked in to ${NEXT_CLASS_SUMMARY.title}. Plus ${CHECK_IN_XP} XP.`,
        );
        await Haptics.notificationAsync(
          Haptics.NotificationFeedbackType.Success,
        );
        return;
      }

      if (reservationStatus === 'class_full') {
        if (scheduleClass) {
          await joinWaitlist(scheduleClass, nextStartsAt);
        }
        AccessibilityInfo.announceForAccessibility?.(
          `Joined waitlist for ${NEXT_CLASS_SUMMARY.title}.`,
        );
        await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      }
    } catch (error) {
      Alert.alert(
        reservationStatus === 'check_in' ? 'Check-in' : 'Reservation',
        error instanceof Error ? error.message : 'Something went wrong. Please try again.',
      );
    } finally {
      setActionLoading(false);
    }
  };

  return (
    <Screen scroll padded={false} flushTop contentStyle={styles.content}>
      <AcademyHero
        academyName={academyName}
        locationLabel={schedule.isLive ? locationLabel : withCalifornia(locationLabel)}
        unreadCount={unreadCount}
        onPressNotifications={() =>
          navigation.navigate('Profile', { screen: 'Notifications' })
        }
      />

      <View style={styles.body}>
        <FadeIn delay={40}>
          <GreetingSection
            greeting={greeting}
            firstName={firstName}
            message={motivationalMessage}
          />
        </FadeIn>

        <Spacer size="sm" />

        <FadeIn delay={60}>
          <View style={styles.inset}>
            <TodaySchedulePeek
              classCount={todayClasses.length}
              nextLabel={todayPeekNextLabel}
              onPress={() => navigation.navigate('Schedule')}
            />
          </View>
        </FadeIn>

        <Spacer size="md" />

        <FadeIn delay={80}>
          <DashboardGrid
            left={
              <W1NextClassCard
                nextClass={NEXT_CLASS_SUMMARY}
                address={gym?.address ?? null}
                academyName={activeMembership?.academyName ?? null}
                reservationStatus={reservationStatus}
                actionLoading={actionLoading}
                xpEarnedLabel={xpEarnedLabel}
                onPrimaryAction={() => {
                  void handlePrimaryClassAction();
                }}
                onOpenDetails={() => navigation.navigate('Schedule')}
                emptyLabel={nextClassEmptyLabel}
                onLogNotes={() =>
                  navigation.navigate('WorkoutLog', {
                    screen: 'WorkoutDetails',
                    params: { fromClassId: NEXT_CLASS_SUMMARY.id },
                    initial: false,
                  })
                }
                onUndoCheckIn={() => {
                  undoCheckIn(NEXT_CLASS_SUMMARY.id)
                    .then(() => {
                      setCheckInPhase('idle');
                      awardXp(1, 'Refresh');
                    })
                    .catch((error: unknown) =>
                      Alert.alert(
                        'Undo check-in',
                        error instanceof Error ? error.message : 'Could not undo that check-in.',
                      ),
                    );
                }}
              />
            }
            right={
              <JourneyCard
                summary={journeySummary}
                onOpenJourney={() => navigation.navigate('Journey')}
              />
            }
          />
        </FadeIn>

        {showPermissionCard || showBlockedCard ? (
          <>
            <Spacer size="md" />
            <View style={styles.inset}>
              <FadeIn delay={100}>
                <NotificationPermissionCard
                  loading={permissionLoading}
                  statusMessage={permissionMessage}
                  showOpenSettings={showBlockedCard}
                  onEnable={() => {
                    setPermissionLoading(true);
                    setPermissionMessage(null);
                    void enableNotifications()
                      .then((result) => {
                        setPermissionMessage(result.message);
                      })
                      .finally(() => setPermissionLoading(false));
                  }}
                  onNotNow={() => {
                    void deferPermissionPrompt();
                  }}
                  onOpenSettings={() => {
                    void openSettings();
                  }}
                />
              </FadeIn>
            </View>
          </>
        ) : null}

        <Spacer size="md" />

        <FadeIn delay={120}>
          <View style={styles.inset}>
            <TrainingStreakCard
              currentStreak={journeySummary.currentStreak}
              weekDays={streak.weekDays}
              unit={streak.unit}
              onPress={() => navigation.navigate('Journey')}
            />
          </View>
        </FadeIn>

        <Spacer size="md" />

        <FadeIn delay={140}>
          <View style={styles.inset}>
            <AchievementsBarCard
              badges={badges}
              onPress={() => navigation.navigate('AchievementGallery')}
            />
          </View>
        </FadeIn>

        <Spacer size="md" />

        <FadeIn delay={160}>
          <View style={styles.inset}>
            <AcademyPulseSection
              announcement={featuredAnnouncement}
              seminar={featuredSeminar}
              announcementUnread={announcementUnread}
              onSeeAll={() => navigation.navigate('Community')}
              onPressAnnouncement={() => navigation.navigate('Community')}
              onPressSeminar={() => navigation.navigate('Community')}
            />
          </View>
        </FadeIn>

        <Spacer size="md" />

        {schedule.isLive ? null : (
        <FadeIn delay={200}>
          <View style={styles.inset}>
            <LocalEventsCard
              onPress={() => navigation.navigate('LocalEvents')}
            />
          </View>
        </FadeIn>
        )}

        <View style={styles.bottomSpace} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    width: '100%',
  },
  body: {
    width: '100%',
    paddingTop: spacing.lg,
  },
  inset: {
    paddingHorizontal: w1Spacing.screenX,
  },
  bottomSpace: {
    height: 120,
  },
});

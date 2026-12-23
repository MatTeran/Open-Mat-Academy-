import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';

import {
  AttendeePickerSheet,
  Banner,
  Button,
  ClassCard,
  FadeIn,
  GymContactCard,
  SampleScanCard,
  MyClassesStrip,
  ScheduleFilterSheet,
  ScheduleViewToggle,
  ScheduleWeekGrid,
  Screen,
  Spacer,
  Text,
  WeeklyCalendar,
} from '../../components';
import {
  CLASS_LEVEL_LABELS,
  SCHEDULE_FILTERS,
  SCHEDULE_GI_FILTERS,
} from '../../lib/data/schedule';
import {
  CHECK_IN_OPENS_MINUTES,
  occurrenceKey,
  SELF_ATTENDEE_ID,
  useAppTheme,
  useProfile,
  useMembership,
  useReservations,
  useSchedule,
} from '../../hooks';
import { fontFamilies, spacing } from '../../lib/theme';
import { isSavedFamilyId } from '../../services/supabase/liveData';
import type {
  ScheduleClass,
  ScheduleFilter,
  ScheduleGiFilter,
  ScheduleViewMode,
  Weekday,
} from '../../types/schedule';
import {
  getClassDurationMinutes,
  getNextWeekAnchor,
  getThisWeekAnchor,
  getWeekDates,
  getWeekdayFromDate,
  getWeekdayLabel,
} from '../../utils/schedule';

type ListFocus = 'all' | 'mine';

function filterSummary(
  program: ScheduleFilter,
  gi: ScheduleGiFilter,
): string | null {
  const parts: string[] = [];
  if (program !== 'all') {
    parts.push(
      SCHEDULE_FILTERS.find((item) => item.key === program)?.label ??
        CLASS_LEVEL_LABELS[program],
    );
  }
  if (gi !== 'all') {
    parts.push(
      SCHEDULE_GI_FILTERS.find((item) => item.key === gi)?.label ?? gi,
    );
  }
  if (parts.length === 0) {
    return null;
  }
  return `Showing · ${parts.join(' · ')}`;
}

export function ScheduleScreen() {
  const { colors } = useAppTheme();
  const schedule = useSchedule();
  const { activeMembership } = useMembership();
  const classStartsAt = (item: ScheduleClass, dates: Record<Weekday, Date>) =>
    schedule.startsAtFor(item, dates);
  const academyLabel = schedule.isLive
    ? (activeMembership?.academyName ?? 'Your academy')
    : 'Sample gym';
  const {
    hasAnyReservation,
    isCheckedIn,
    isWaitlisted,
    joinWaitlist,
    checkIn,
    getAttendees,
    reservingKey,
    reserveClass,
    setClassAttendees,
    cancelReservation,
    upcomingReserved,
  } = useReservations();
  const { hub } = useProfile();
  const family = hub.familyMembers;
  const hasFamily = family.length > 0;

  const people = useMemo(
    () => [
      { id: SELF_ATTENDEE_ID, name: 'You' },
      ...family.map((member) => ({
        id: member.id,
        name: member.fullName,
        detail: [member.relationship, member.membershipPlan]
          .filter(Boolean)
          .join(' · '),
      })),
    ],
    [family],
  );

  const attendeeLabel = (attendeeIds: string[]): string => {
    const names = attendeeIds
      .map((id) => {
        if (id === SELF_ATTENDEE_ID) {
          return 'You';
        }
        const member = family.find((entry) => entry.id === id);
        return member ? member.fullName.split(' ')[0] : null;
      })
      .filter((name): name is string => Boolean(name));
    return names.join(' · ');
  };

  const [picker, setPicker] = useState<{ item: ScheduleClass; startsAt: Date } | null>(null);
  const [weekOffset, setWeekOffset] = useState<0 | 1>(0);

  const [viewMode, setViewMode] = useState<ScheduleViewMode>('day');
  const [selectedDay, setSelectedDay] = useState<Weekday>(
    getWeekdayFromDate(new Date()),
  );
  const [filter, setFilter] = useState<ScheduleFilter>('all');
  const [giFilter, setGiFilter] = useState<ScheduleGiFilter>('all');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [listFocus, setListFocus] = useState<ListFocus>('all');
  const [banner, setBannerMessage] = useState<string | null>(null);
  const [bannerTone, setBannerTone] = useState<'success' | 'error'>('success');
  const setBanner = (message: string | null, tone: 'success' | 'error' = 'success') => {
    setBannerTone(tone);
    setBannerMessage(message);
  };

  const weekAnchor = useMemo(
    () => (weekOffset === 0 ? getThisWeekAnchor() : getNextWeekAnchor()),
    [weekOffset],
  );
  const weekDates = useMemo(() => getWeekDates(weekAnchor), [weekAnchor]);
  const weekRangeLabel = useMemo(() => {
    const start = weekDates.mon;
    const end = weekDates.sun;
    const startText = start.toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
    });
    const endText = end.toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
    });
    return `${startText} – ${endText}`;
  }, [weekDates]);

  const dayClasses = useMemo(
    () => schedule.classesForDay(selectedDay, weekDates, filter, giFilter),
    [filter, giFilter, schedule, selectedDay, weekDates],
  );

  const weekClasses = useMemo(
    () => schedule.classesForWeek(weekDates, filter, giFilter),
    [filter, giFilter, schedule, weekDates],
  );

  const liveLoading = schedule.isLive && schedule.status === 'loading';
  const liveError = schedule.isLive && schedule.status === 'error';

  const summary = filterSummary(filter, giFilter);

  const selectedDateLabel = weekDates[selectedDay].toLocaleDateString(
    undefined,
    {
      weekday: 'long',
      month: 'short',
      day: 'numeric',
    },
  );

  const isPast = (startsAt: Date) => startsAt.getTime() <= Date.now();

  /** Spots left for this occurrence after counting this account's reservations. */
  const spotsLeftFor = (item: ScheduleClass, startsAt: Date): number | undefined => {
    if (typeof item.spotsLeft !== 'number') {
      return undefined;
    }
    // The gym's count already includes the member and any saved family. Only
    // family kept just on this phone still has to be taken off.
    const mine = getAttendees(item.id, startsAt).filter(
      (id) => !(item.date && (id === SELF_ATTENDEE_ID || isSavedFamilyId(id))),
    ).length;
    return Math.max(0, item.spotsLeft - mine);
  };

  const handleReserve = async (item: ScheduleClass) => {
    const startsAt = classStartsAt(item, weekDates);
    if (hasAnyReservation(item.id, startsAt)) {
      return;
    }
    if (isPast(startsAt)) {
      setBanner(null);
      return;
    }
    if (hasFamily) {
      setPicker({ item, startsAt });
      return;
    }
    setBanner(null);
    try {
      await reserveClass(item, startsAt);
      setBanner(`Reserved · ${item.title}`);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (error) {
      setBanner(error instanceof Error ? error.message : 'Could not reserve that class.', 'error');
    }
  };

  const handleJoinWaitlist = async (item: ScheduleClass) => {
    setBanner(null);
    try {
      const status = await joinWaitlist(item, classStartsAt(item, weekDates));
      setBanner(
        status === 'reserved'
          ? `A spot just opened. You’re in · ${item.title}`
          : `You’re on the waitlist · ${item.title}. If a spot opens, it’s yours automatically.`,
      );
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (error) {
      setBanner(error instanceof Error ? error.message : 'Could not join the waitlist.', 'error');
    }
  };

  const handleCheckIn = async (item: ScheduleClass, startsAt: Date) => {
    setBanner(null);
    try {
      await checkIn(item, startsAt);
      setBanner(`Checked in · ${item.title}`);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (error) {
      setBanner(error instanceof Error ? error.message : 'Could not check you in.', 'error');
    }
  };

  /** Check-in opens 30 minutes before class and stays open until it ends. */
  const canCheckIn = (item: ScheduleClass, startsAt: Date): boolean => {
    const now = Date.now();
    const opens = startsAt.getTime() - CHECK_IN_OPENS_MINUTES * 60_000;
    const ends = startsAt.getTime() + getClassDurationMinutes(item.startTime, item.endTime) * 60_000;
    return (
      now >= opens &&
      now <= ends &&
      getAttendees(item.id, startsAt).includes(SELF_ATTENDEE_ID) &&
      !isWaitlisted(item.id, startsAt)
    );
  };

  const confirmCancel = (item: ScheduleClass, startsAt: Date) => {
    Alert.alert('Cancel reservation?', `Remove your spot in ${item.title}?`, [
      { text: 'Keep', style: 'cancel' },
      {
        text: 'Cancel spot',
        style: 'destructive',
        onPress: () => {
          cancelReservation(item.id, startsAt)
            .then(() => {
              setBanner(`Canceled · ${item.title}`);
              void Haptics.selectionAsync();
            })
            .catch((error: unknown) => {
              setBanner(
                error instanceof Error ? error.message : 'Could not cancel that reservation.',
                'error',
              );
            });
        },
      },
    ]);
  };

  /** With family linked, edit who's going; otherwise cancel your own spot. */
  const handleManage = (item: ScheduleClass, startsAt: Date) => {
    if (hasFamily) {
      setPicker({ item, startsAt });
      return;
    }
    confirmCancel(item, startsAt);
  };

  const handlePickerConfirm = async (attendeeIds: string[]) => {
    if (!picker) {
      return;
    }
    const { item, startsAt } = picker;
    const before = getAttendees(item.id, startsAt);
    setPicker(null);
    setBanner(null);
    try {
      await setClassAttendees(item, startsAt, attendeeIds);
    } catch (error) {
      setBanner(
        error instanceof Error ? error.message : 'Could not update that reservation.',
        'error',
      );
      return;
    }
    if (attendeeIds.length === 0) {
      setBanner(`Canceled · ${item.title}`);
      void Haptics.selectionAsync();
    } else {
      setBanner(
        `${before.length === 0 ? 'Reserved' : 'Updated'} · ${item.title} · ${attendeeLabel(attendeeIds)}`,
      );
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    }
  };

  const manageLabel = hasFamily ? 'Edit' : 'Cancel';

  const openClassInDayView = (item: ScheduleClass) => {
    setSelectedDay(item.day);
    setViewMode('day');
    setListFocus('all');
  };

  return (
    <Screen scroll contentStyle={styles.content}>
      <FadeIn>
        <Text style={[styles.brand, { color: colors.goldAccent }]}>
          {academyLabel.toUpperCase()}
        </Text>
        <Text variant="hero" style={styles.hero}>
          Schedule
        </Text>
        <Text variant="bodyMuted">
          {schedule.isLive
            ? 'Reserve a spot, then check in at the gym.'
            : 'These classes aren’t real. Sign in to see your own gym’s schedule.'}
        </Text>
      </FadeIn>

      <Spacer size="md" />
      <ScheduleViewToggle value={viewMode} onChange={setViewMode} />
      <Spacer size="xs" />
      <View style={styles.weekRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Show this week"
          disabled={weekOffset === 0}
          hitSlop={10}
          onPress={() => {
            setWeekOffset(0);
            setSelectedDay(getWeekdayFromDate(new Date()));
            void Haptics.selectionAsync();
          }}
        >
          <Ionicons
            name="chevron-back"
            size={18}
            color={weekOffset === 0 ? colors.border : colors.goldAccent}
          />
        </Pressable>
        <Text variant="caption" style={{ color: colors.secondaryText }}>
          {weekOffset === 0 ? 'This week' : 'Next week'} · {weekRangeLabel}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Show next week"
          disabled={weekOffset === 1}
          hitSlop={10}
          onPress={() => {
            setWeekOffset(1);
            setSelectedDay('mon');
            void Haptics.selectionAsync();
          }}
        >
          <Ionicons
            name="chevron-forward"
            size={18}
            color={weekOffset === 1 ? colors.border : colors.goldAccent}
          />
        </Pressable>
      </View>

      {viewMode === 'day' ? (
        <>
          <Spacer size="md" />
          <WeeklyCalendar
            selected={selectedDay}
            onSelect={(day) => {
              setSelectedDay(day);
              setListFocus('all');
            }}
            weekAnchor={weekAnchor}
          />
        </>
      ) : null}

      {listFocus === 'all' && upcomingReserved.length > 0 ? (
        <>
          <Spacer size="lg" />
          <MyClassesStrip
            classes={upcomingReserved.map((entry) => ({
              ...entry,
              attendeeLabel: hasFamily
                ? attendeeLabel(entry.attendeeIds)
                : undefined,
            }))}
            actionLabel={manageLabel}
            onPressClass={(entry) => {
              setWeekOffset(
                entry.startsAt.getTime() >= getNextWeekAnchor().setHours(0, 0, 0, 0) ? 1 : 0,
              );
              setSelectedDay(entry.item.day);
              setViewMode('day');
              setListFocus('all');
            }}
            onCancel={(entry) => handleManage(entry.item, entry.startsAt)}
            onSeeAll={() => {
              setListFocus('mine');
              setViewMode('day');
              void Haptics.selectionAsync();
            }}
          />
        </>
      ) : null}

      <Spacer size="md" />
      <View style={styles.focusRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: listFocus === 'all' }}
          onPress={() => setListFocus('all')}
          style={[
            styles.focusPill,
            {
              backgroundColor:
                listFocus === 'all' ? colors.goldAccent : colors.cardBackground,
              borderColor:
                listFocus === 'all' ? colors.goldAccent : colors.border,
            },
          ]}
        >
          <Text
            style={{
              fontFamily: fontFamilies.semibold,
              fontSize: 12,
              color:
                listFocus === 'all'
                  ? colors.cardBackground
                  : colors.secondaryText,
            }}
          >
            All classes
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: listFocus === 'mine' }}
          onPress={() => setListFocus('mine')}
          style={[
            styles.focusPill,
            {
              backgroundColor:
                listFocus === 'mine' ? colors.goldAccent : colors.cardBackground,
              borderColor:
                listFocus === 'mine' ? colors.goldAccent : colors.border,
            },
          ]}
        >
          <Text
            style={{
              fontFamily: fontFamilies.semibold,
              fontSize: 12,
              color:
                listFocus === 'mine'
                  ? colors.cardBackground
                  : colors.secondaryText,
            }}
          >
            My classes
            {upcomingReserved.length > 0
              ? ` · ${upcomingReserved.length}`
              : ''}
          </Text>
        </Pressable>
      </View>

      {listFocus === 'all' ? (
        <>
          <Spacer size="md" />
          <View style={styles.tools}>
            <Text style={[styles.dateLabel, { color: colors.text }]}>
              {viewMode === 'day' ? selectedDateLabel : 'Full week'}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Open filters"
              onPress={() => setFiltersOpen(true)}
              style={[styles.filterBtn, { backgroundColor: colors.goldMuted }]}
            >
              <Ionicons name="options-outline" size={14} color={colors.goldAccent} />
              <Text
                style={{
                  color: colors.goldAccent,
                  fontFamily: fontFamilies.semibold,
                  fontSize: 12,
                }}
              >
                Filters
              </Text>
            </Pressable>
          </View>
          {summary ? (
            <Text
              variant="caption"
              style={{ color: colors.secondaryText, marginTop: 4 }}
            >
              {summary}
            </Text>
          ) : null}
        </>
      ) : null}

      {banner ? (
        <>
          <Spacer size="md" />
          <Banner tone={bannerTone} message={banner} />
        </>
      ) : null}

      <Spacer size="md" />

      {schedule.isLive && schedule.isOffline && !liveError ? (
        <>
          <Banner
            tone="info"
            message="Showing your saved schedule. We'll update it when you're back online."
          />
          <Spacer size="md" />
        </>
      ) : null}

      {listFocus === 'all' && liveLoading ? (
        <View style={styles.empty}>
          <Text variant="bodyMuted">Loading this week's classes…</Text>
        </View>
      ) : listFocus === 'all' && liveError ? (
        <View style={styles.empty}>
          <Text style={[styles.emptyTitle, { color: colors.text }]}>
            Couldn't load the schedule
          </Text>
          <Text variant="bodyMuted">
            {schedule.errorMessage ?? 'Check your connection and try again.'}
          </Text>
          <Spacer size="md" />
          <Button label="Try again" variant="secondary" onPress={() => void schedule.refresh()} />
        </View>
      ) : listFocus === 'mine' ? (
        upcomingReserved.length === 0 ? (
          <View style={styles.empty}>
            <Text style={[styles.emptyTitle, { color: colors.text }]}>
              No reservations yet
            </Text>
            <Text variant="bodyMuted">
              Reserve a class from the day list and it will show up here.
            </Text>
            <Spacer size="md" />
            <Pressable
              onPress={() => setListFocus('all')}
              style={[styles.filterBtn, { backgroundColor: colors.goldMuted }]}
            >
              <Text
                style={{
                  color: colors.goldAccent,
                  fontFamily: fontFamilies.semibold,
                  fontSize: 12,
                }}
              >
                Browse classes
              </Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.list}>
            {upcomingReserved.map(({ key, item, startsAt, attendeeIds }) => (
              <ClassCard
                key={key}
                item={item}
                dateLabel={startsAt.toLocaleDateString(undefined, {
                  weekday: 'short',
                  month: 'short',
                  day: 'numeric',
                })}
                reserved
                reservedFor={
                  hasFamily ? attendeeLabel(attendeeIds) : undefined
                }
                reservedActionLabel={manageLabel}
                onReserve={() => undefined}
                onCancel={() => handleManage(item, startsAt)}
                waitlisted={isWaitlisted(item.id, startsAt)}
                checkedIn={isCheckedIn(item.id, startsAt)}
                onCheckIn={
                  canCheckIn(item, startsAt) ? () => void handleCheckIn(item, startsAt) : undefined
                }
              />
            ))}
            <Text
              variant="caption"
              style={{
                color: colors.secondaryText,
                textAlign: 'center',
                marginTop: spacing.sm,
              }}
            >
              That’s everything on your mat.
            </Text>
          </View>
        )
      ) : viewMode === 'day' ? (
        dayClasses.length === 0 ? (
          <View style={styles.empty}>
            <Text variant="bodyMuted">
              {schedule.isLive && filter === 'all' && giFilter === 'all'
                ? `No classes on ${getWeekdayLabel(selectedDay)}.`
                : `No classes match this filter for ${getWeekdayLabel(selectedDay)}.`}
            </Text>
          </View>
        ) : (
          <View style={styles.list}>
            {dayClasses.map((item) => {
              const startsAt = classStartsAt(item, weekDates);
              const reserved = hasAnyReservation(item.id, startsAt);
              return (
                <ClassCard
                  key={item.id}
                  item={{ ...item, spotsLeft: spotsLeftFor(item, startsAt) }}
                  reserved={reserved}
                  ended={isPast(startsAt)}
                  reserving={reservingKey === occurrenceKey(item.id, startsAt)}
                  reservedFor={
                    hasFamily ? attendeeLabel(getAttendees(item.id, startsAt)) : undefined
                  }
                  reservedActionLabel={manageLabel}
                  onReserve={() => {
                    void handleReserve(item);
                  }}
                  onCancel={() => handleManage(item, startsAt)}
                  waitlisted={isWaitlisted(item.id, startsAt)}
                  onJoinWaitlist={() => void handleJoinWaitlist(item)}
                  checkedIn={isCheckedIn(item.id, startsAt)}
                  onCheckIn={
                    canCheckIn(item, startsAt) ? () => void handleCheckIn(item, startsAt) : undefined
                  }
                />
              );
            })}
          </View>
        )
      ) : (
        <>
          <Text variant="caption" style={{ color: colors.secondaryText }}>
            {weekClasses.length} class{weekClasses.length === 1 ? '' : 'es'} ·
            swipe for more days · tap a block for details
          </Text>
          <Spacer size="sm" />
          <ScheduleWeekGrid
            classes={weekClasses}
            weekDates={weekDates}
            selectedDay={selectedDay}
            onSelectDay={(day) => {
              setSelectedDay(day);
              setViewMode('day');
            }}
            onPressClass={openClassInDayView}
          />
        </>
      )}

      <View style={styles.bottomSpace} />

      <Spacer size="lg" />
      <SampleScanCard />
      <Spacer size="md" />
      <GymContactCard />

      <AttendeePickerSheet
        visible={picker !== null}
        classTitle={picker?.item.title ?? ''}
        classWhen={
          picker
            ? picker.startsAt.toLocaleDateString(undefined, {
                weekday: 'long',
                month: 'short',
                day: 'numeric',
                hour: 'numeric',
                minute: '2-digit',
              })
            : undefined
        }
        people={people}
        maxSelectable={
          picker && typeof picker.item.spotsLeft === 'number'
            ? // Spots this account already holds stay available to it.
              picker.item.spotsLeft +
              (picker.item.date
                ? getAttendees(picker.item.id, picker.startsAt).filter(
                    (id) => id === SELF_ATTENDEE_ID || isSavedFamilyId(id),
                  ).length
                : 0)
            : undefined
        }
        initialSelected={picker ? getAttendees(picker.item.id, picker.startsAt) : []}
        onConfirm={(ids) => {
          void handlePickerConfirm(ids);
        }}
        onClose={() => setPicker(null)}
      />

      <ScheduleFilterSheet
        visible={filtersOpen}
        program={filter}
        gi={giFilter}
        onChangeProgram={setFilter}
        onChangeGi={setGiFilter}
        onClose={() => setFiltersOpen(false)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  weekRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  content: {},
  brand: {
    fontFamily: fontFamilies.semibold,
    fontSize: 11,
    letterSpacing: 1.2,
  },
  hero: {
    marginTop: 2,
    marginBottom: 4,
  },
  focusRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  focusPill: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  tools: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  dateLabel: {
    fontFamily: fontFamilies.semibold,
    fontSize: 14,
    flex: 1,
  },
  filterBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  list: {
    gap: spacing.sm,
  },
  empty: {
    paddingVertical: spacing.xl,
    alignItems: 'flex-start',
  },
  emptyTitle: {
    fontFamily: fontFamilies.semibold,
    fontSize: 15,
    marginBottom: 6,
  },
  bottomSpace: {
    height: spacing.lg,
  },
});

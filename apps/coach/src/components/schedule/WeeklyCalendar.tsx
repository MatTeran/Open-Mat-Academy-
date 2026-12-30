import { Pressable, StyleSheet, View } from 'react-native';

import {
  Text,
  formatDay,
  radii,
  spacing,
  useAppTheme,
  type Weekday,
} from '@openmat/shared';

import { WEEKDAYS, getWeekDates, toISODate } from '../../utils/schedule';

/** Weekly classes are always on the schedule this far ahead. */
const WEEKS_AHEAD = 7;

interface WeeklyCalendarProps {
  selected: Weekday;
  onSelect: (day: Weekday) => void;
  weekAnchor?: Date;
  /** Weeks from now: 0 is this week. */
  week?: number;
  onWeek?: (week: number) => void;
}

export function WeeklyCalendar({
  selected,
  onSelect,
  weekAnchor = new Date(),
  week = 0,
  onWeek,
}: WeeklyCalendarProps) {
  const { colors } = useAppTheme();
  const weekDates = getWeekDates(weekAnchor);
  const todayKey = WEEKDAYS.find(
    (day) =>
      weekDates[day.key].toDateString() === new Date().toDateString(),
  )?.key;

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: colors.elevatedSurface,
          borderColor: colors.border,
        },
      ]}
    >
      <View style={styles.header}>
        <Arrow label="Earlier week" text="‹" disabled={week <= 0} onPress={() => onWeek?.(week - 1)} />
        <Text variant="subtitle">
          {week === 0
            ? 'This week'
            : week === 1
              ? 'Next week'
              : `Week of ${formatDay(toISODate(weekDates.mon)).split(', ')[1]}`}
        </Text>
        <Arrow label="Later week" text="›" disabled={week >= WEEKS_AHEAD} onPress={() => onWeek?.(week + 1)} />
      </View>
      <View style={styles.row}>
        {WEEKDAYS.map((day) => {
          const active = day.key === selected;
          const isToday = day.key === todayKey;
          const dateNumber = weekDates[day.key].getDate();

          return (
            <Pressable
              key={day.key}
              accessibilityRole="button"
              accessibilityLabel={formatDay(toISODate(weekDates[day.key]))}
              accessibilityState={{ selected: active }}
              onPress={() => onSelect(day.key)}
              style={[
                styles.day,
                active && { backgroundColor: colors.goldMuted },
              ]}
            >
              <Text
                variant="caption"
                style={{
                  color: active ? colors.goldAccent : colors.secondaryText,
                  letterSpacing: 0.3,
                }}
              >
                {day.short}
              </Text>
              <Text
                variant="subtitle"
                style={{
                  fontSize: 16,
                  color: active ? colors.goldAccent : colors.text,
                }}
              >
                {dateNumber}
              </Text>
              {isToday && !active ? (
                <View
                  style={[styles.todayDot, { backgroundColor: colors.goldAccent }]}
                />
              ) : null}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function Arrow({ label, text, disabled, onPress }: { label: string; text: string; disabled: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.arrow, { opacity: disabled ? 0.25 : 1 }]}
    >
      <Text variant="title">{text}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  arrow: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: {
    borderRadius: radii.lg,
    borderWidth: 1,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.sm,
    shadowColor: '#000000',
    shadowOpacity: 0.28,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 8 },
    elevation: 4,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.xs,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing.xxs,
  },
  day: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    paddingVertical: spacing.sm,
    borderRadius: radii.md,
    gap: 4,
  },
  todayDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    marginTop: 2,
  },
});

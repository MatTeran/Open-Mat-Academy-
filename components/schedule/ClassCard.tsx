import { Pressable, StyleSheet, View } from 'react-native';

import {
  CLASS_LEVEL_COLORS,
  CLASS_LEVEL_LABELS,
} from '../../lib/data/schedule';
import { useAppTheme } from '../../lib/providers/ThemeProvider';
import { fontFamilies, spacing, w1Shadow } from '../../lib/theme';
import type { ScheduleClass } from '../../types/schedule';
import {
  formatGiType,
  formatTimeRange,
  getClassDurationMinutes,
} from '../../utils/schedule';
import { Text } from '../ui/Text';

interface ClassCardProps {
  item: ScheduleClass;
  reserved?: boolean;
  reserving?: boolean;
  /** The class has already started or finished: can't be reserved. */
  ended?: boolean;
  /** Shown above the time, e.g. "Mon, Dec 21" (My classes list). */
  dateLabel?: string;
  /** Who holds a spot, e.g. "You · Emma". Shown when reserved. */
  reservedFor?: string;
  /** Button label while reserved (default "Cancel"). */
  reservedActionLabel?: string;
  onReserve: () => void;
  onCancel?: () => void;
  /** In line for a spot in a full class. */
  waitlisted?: boolean;
  /** Offered when the class is full. */
  onJoinWaitlist?: () => void;
  /** Set while check-in is open for a reserved class. */
  onCheckIn?: () => void;
  checkedIn?: boolean;
}

function needsDarkLabel(levelColor: string): boolean {
  return (
    levelColor === '#38BDF8' ||
    levelColor === '#2DD4BF' ||
    levelColor === '#86EFAC' ||
    levelColor === '#FDE68A' ||
    levelColor === '#FDE047' ||
    levelColor === '#E7E5E4' ||
    levelColor === '#F472B6' ||
    levelColor === '#D6A35C' ||
    levelColor === '#14B8A6' ||
    levelColor === '#FEF3C7'
  );
}

export function ClassCard({
  item,
  reserved = false,
  reserving = false,
  ended = false,
  dateLabel,
  reservedFor,
  reservedActionLabel = 'Cancel',
  onReserve,
  onCancel,
  waitlisted = false,
  onJoinWaitlist,
  onCheckIn,
  checkedIn = false,
}: ClassCardProps) {
  const { colors } = useAppTheme();
  const programColor = CLASS_LEVEL_COLORS[item.level];
  const programText = needsDarkLabel(programColor) ? '#0D0D0D' : '#FFFFFF';
  const duration = getClassDurationMinutes(item.startTime, item.endTime);

  const full = !reserved && item.spotsLeft === 0;
  return (
    <View
      style={[
        styles.card,
        w1Shadow.soft,
        {
          backgroundColor: reserved ? colors.goldTintSurface : colors.elevatedSurface,
          borderColor: reserved ? 'rgba(154,103,53,0.28)' : colors.border,
        },
      ]}
    >
      <View style={[styles.colorBar, { backgroundColor: programColor }]} />
      <View style={styles.content}>
        <View style={styles.topRow}>
          <View style={styles.copy}>
            <Text
              variant="caption"
              style={{ color: colors.goldAccent, letterSpacing: 0.4 }}
            >
              {dateLabel ? `${dateLabel} · ` : ''}
              {formatTimeRange(item.startTime, item.endTime)}
            </Text>
            <Text style={[styles.title, { color: colors.text }]}>
              {item.title}
            </Text>
            <Text variant="caption" style={{ color: colors.secondaryText }}>
              {item.instructor} · {duration} min
            </Text>
            {reserved && reservedFor ? (
              <Text
                variant="caption"
                style={{
                  color: colors.goldAccent,
                  fontFamily: fontFamilies.semibold,
                  marginTop: 6,
                }}
              >
                {waitlisted ? 'Waiting' : 'Reserved'} for {reservedFor}
              </Text>
            ) : null}
            {item.note ? (
              <Text
                variant="caption"
                style={{ color: colors.goldAccent, marginTop: 6 }}
              >
                {item.note}
              </Text>
            ) : null}
          </View>
          {typeof item.spotsLeft === 'number' && !reserved && !ended ? (
            <View
              style={[styles.spots, { backgroundColor: colors.goldMuted }]}
            >
              <Text
                variant="caption"
                style={{ color: colors.goldAccent, fontFamily: fontFamilies.semibold }}
              >
                {item.spotsLeft === 0 ? 'Full' : `${item.spotsLeft} left`}
              </Text>
            </View>
          ) : null}
        </View>

        <View style={styles.foot}>
          <View style={styles.metaRow}>
            <View
              style={[
                styles.metaChip,
                { backgroundColor: `${programColor}2E` },
              ]}
            >
              <Text
                variant="caption"
                style={{
                  color: needsDarkLabel(programColor)
                    ? programColor
                    : programText === '#FFFFFF'
                      ? programColor
                      : programText,
                  fontFamily: fontFamilies.semibold,
                }}
              >
                {CLASS_LEVEL_LABELS[item.level]}
              </Text>
            </View>
            {item.giType !== 'none' ? (
              <View
                style={[
                  styles.metaChip,
                  { backgroundColor: colors.goldMuted },
                ]}
              >
                <Text
                  variant="caption"
                  style={{
                    color: colors.goldAccent,
                    fontFamily: fontFamilies.semibold,
                  }}
                >
                  {formatGiType(item.giType)}
                </Text>
              </View>
            ) : null}
          </View>

        </View>

        <View style={styles.actions}>
          {checkedIn ? (
            <CardStatus label="✓ Checked in" />
          ) : reserved && onCheckIn ? (
            <>
              <CardButton
                label={reserving ? 'Checking in…' : 'Check in now'}
                accessibilityLabel={`Check in to ${item.title}`}
                tone="success"
                disabled={reserving}
                onPress={onCheckIn}
              />
              <CardButton
                label={reservedActionLabel}
                accessibilityLabel={`${reservedActionLabel} reservation for ${item.title}`}
                tone="quiet"
                disabled={reserving}
                onPress={() => onCancel?.()}
              />
            </>
          ) : reserved ? (
            <>
              <CardStatus label={waitlisted ? 'On the waitlist' : '✓ Reserved'} waiting={waitlisted} />
              <CardButton
                label={reserving ? '…' : reservedActionLabel}
                accessibilityLabel={`${reservedActionLabel} reservation for ${item.title}`}
                tone="quiet"
                disabled={reserving}
                onPress={() => onCancel?.()}
              />
            </>
          ) : ended ? (
            <Text variant="caption" style={{ color: colors.secondaryText }}>
              This class has started or ended
            </Text>
          ) : full ? (
            <CardButton
              label={reserving ? 'Joining…' : onJoinWaitlist ? 'Class full · Join waitlist' : 'Class full'}
              accessibilityLabel={onJoinWaitlist ? `Join the waitlist for ${item.title}` : `${item.title} is full`}
              tone="outline"
              disabled={reserving || !onJoinWaitlist}
              onPress={() => onJoinWaitlist?.()}
            />
          ) : (
            <CardButton
              label={reserving ? 'Reserving…' : 'Reserve a spot'}
              accessibilityLabel={`Reserve a spot in ${item.title}`}
              tone="primary"
              disabled={reserving}
              onPress={onReserve}
            />
          )}
        </View>
      </View>
    </View>
  );
}

function CardStatus({ label, waiting = false }: { label: string; waiting?: boolean }) {
  const { colors } = useAppTheme();
  const color = waiting ? colors.goldAccent : colors.success;
  return (
    <View style={[styles.button, styles.grow, { borderWidth: 1, borderColor: color, backgroundColor: `${color}14` }]}>
      <Text style={[styles.buttonLabel, { color: colors.text }]}>{label}</Text>
    </View>
  );
}

function CardButton({
  label,
  accessibilityLabel,
  tone,
  disabled,
  onPress,
}: {
  label: string;
  accessibilityLabel: string;
  tone: 'primary' | 'success' | 'outline' | 'quiet';
  disabled?: boolean;
  onPress: () => void;
}) {
  const { colors, isDark } = useAppTheme();
  const look = {
    primary: { backgroundColor: colors.goldAccent, borderColor: colors.goldAccent, text: isDark ? colors.primaryBackground : '#FFFFFF' },
    // Darker than the usual green so white text stays easy to read.
    success: { backgroundColor: '#15803D', borderColor: '#15803D', text: '#FFFFFF' },
    outline: { backgroundColor: 'transparent', borderColor: colors.goldAccent, text: colors.goldAccent },
    quiet: { backgroundColor: 'transparent', borderColor: colors.border, text: colors.text },
  }[tone];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: Boolean(disabled) }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        tone === 'quiet' ? styles.small : styles.grow,
        {
          backgroundColor: look.backgroundColor,
          borderColor: look.borderColor,
          borderWidth: 1,
          opacity: pressed || disabled ? 0.75 : 1,
        },
      ]}
    >
      <Text style={[styles.buttonLabel, { color: look.text }]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  colorBar: {
    width: 4,
  },
  content: {
    flex: 1,
    minWidth: 0,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.md,
    gap: spacing.sm,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  copy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  title: {
    fontFamily: fontFamilies.semibold,
    fontSize: 16,
    letterSpacing: -0.2,
    marginTop: 2,
  },
  spots: {
    borderRadius: 8,
    paddingHorizontal: spacing.sm,
    paddingVertical: 5,
  },
  foot: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    marginTop: 2,
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    flex: 1,
  },
  metaChip: {
    borderRadius: 6,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginTop: spacing.xs,
  },
  button: {
    minHeight: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  grow: {
    flex: 1,
  },
  small: {
    minWidth: 92,
  },
  buttonLabel: {
    fontFamily: fontFamilies.semibold,
    fontSize: 15,
  },
});

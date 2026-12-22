import { Ionicons } from '@expo/vector-icons';
import { Linking, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { useAppTheme } from '../../../lib/providers/ThemeProvider';
import { w1Radii } from '../../../lib/theme';
import type {
  NextClassReservationStatus,
  NextClassSummary,
} from '../../../types/home';
import { SectionLabel } from './SectionLabel';
import { StatusChip } from './StatusChip';
import { SurfaceCard } from './SurfaceCard';
import { TILE, tileType } from './tileLayout';

interface NextClassCardProps {
  nextClass: NextClassSummary;
  reservationStatus: NextClassReservationStatus;
  actionLoading?: boolean;
  xpEarnedLabel?: string | null;
  onPrimaryAction: () => void;
  onOpenDetails?: () => void;
  /** Shown instead of a class when the academy has nothing coming up. */
  emptyLabel?: string | null;
  /** Street address of the gym, for Directions and the calendar event. */
  address?: string | null;
  /** Gym name, used when there is no street address. */
  academyName?: string | null;
  /** Shown once checked in, in place of Calendar and Directions. */
  onLogNotes?: () => void;
  onUndoCheckIn?: () => void;
}

const COACH_WEB_URL =
  process.env.EXPO_PUBLIC_COACH_WEB_URL ?? 'https://my-gi-coach.vercel.app';

/** Link that opens the phone's calendar with this class filled in. */
export function calendarLinkFor(
  nextClass: NextClassSummary,
  where: string,
): string {
  const start = new Date(nextClass.startsAt);
  const end = new Date(start.getTime() + (nextClass.durationMinutes || 60) * 60_000);
  const params = new URLSearchParams({
    title: nextClass.title,
    start: start.toISOString(),
    end: end.toISOString(),
    location: where,
  });
  return `${COACH_WEB_URL}/api/calendar?${params.toString()}`;
}

/** Apple Maps on iPhone, Google Maps elsewhere, pointed at the gym. */
export function directionsLinkFor(where: string): string {
  const destination = encodeURIComponent(where);
  return Platform.OS === 'ios'
    ? `https://maps.apple.com/?daddr=${destination}`
    : `https://www.google.com/maps/dir/?api=1&destination=${destination}`;
}

function formatClassWhen(iso: string): string {
  const date = new Date(iso);
  return date.toLocaleString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function statusChipLabel(
  status: NextClassSummary['status'],
  reservation: NextClassReservationStatus,
): string {
  if (reservation === 'checked_in') return 'Checked In';
  if (reservation === 'check_in') return 'Check In';
  if (reservation === 'reserved') return 'Reserved';
  if (reservation === 'waitlisted') return 'Waiting';
  if (reservation === 'class_full') return 'Full';
  if (status === 'live') return 'Live';
  if (status === 'soon') return 'Soon';
  return 'Open';
}

function primaryLabel(
  reservation: NextClassReservationStatus,
  loading?: boolean,
): string {
  if (loading) return 'Working…';
  switch (reservation) {
    case 'available':
      return 'Reserve Spot';
    case 'reserved':
      return 'Reserved';
    case 'check_in':
      return 'Check In';
    case 'checked_in':
      return 'Checked In';
    case 'waitlisted':
      return 'On Waitlist';
    case 'class_full':
      return 'Join Waitlist';
    default:
      return 'Reserve Spot';
  }
}

/**
 * Next Class tile — locked zones match Journey for equal height + type.
 * HEADER → TITLE → META → FOOTER
 */
export function NextClassCard({
  nextClass,
  reservationStatus,
  actionLoading,
  xpEarnedLabel,
  onPrimaryAction,
  onOpenDetails,
  emptyLabel,
  address,
  academyName,
  onLogNotes,
  onUndoCheckIn,
}: NextClassCardProps) {
  const where = address?.trim() || academyName?.trim() || nextClass.location;
  const { colors, isDark } = useAppTheme();
  const empty = Boolean(emptyLabel);
  const checkedIn = !empty && reservationStatus === 'checked_in';
  const disabled = empty
    ? !onOpenDetails
    : actionLoading ||
      reservationStatus === 'reserved' ||
      reservationStatus === 'waitlisted' ||
      reservationStatus === 'checked_in';

  return (
    <SurfaceCard
      accessibilityLabel={`Next class ${nextClass.title}`}
      padded={false}
      style={styles.card}
    >
      <View style={styles.inner}>
        <View style={tileType.header}>
          <SectionLabel style={styles.sectionLabel}>Next Class</SectionLabel>
          <StatusChip
            label={empty ? 'Schedule' : statusChipLabel(nextClass.status, reservationStatus)}
          />
        </View>

        <View style={styles.body}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`View ${nextClass.title} on schedule`}
            onPress={onOpenDetails}
            disabled={!onOpenDetails}
            style={styles.titleSlot}
          >
            <Text
              style={[tileType.title, { color: colors.text }]}
              numberOfLines={TILE.titleMaxLines}
              adjustsFontSizeToFit
              minimumFontScale={0.82}
            >
              {empty ? emptyLabel : nextClass.title}
            </Text>
          </Pressable>

          <View style={styles.metaBlock}>
            {empty ? (
              <MetaRow icon="calendar-outline" text="New classes show up here" />
            ) : (
              <>
                <MetaRow
                  icon="calendar-outline"
                  text={formatClassWhen(nextClass.startsAt)}
                />
                <MetaRow
                  icon="location-outline"
                  text={`${nextClass.location} · ${nextClass.durationMinutes} min`}
                />
              </>
            )}
          </View>
        </View>

        <View style={[styles.footer, { borderTopColor: colors.border }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled }}
            disabled={disabled}
            onPress={empty ? onOpenDetails : onPrimaryAction}
            style={({ pressed }) => [
              styles.primaryBtn,
              {
                backgroundColor: checkedIn
                  ? colors.goldMuted
                  : disabled
                    ? colors.goldTintSurface
                    : colors.goldAccent,
                borderColor: colors.goldAccent,
                opacity: pressed || actionLoading ? 0.85 : 1,
              },
            ]}
          >
            {checkedIn ? (
              <View
                style={[
                  styles.checkIcon,
                  { backgroundColor: colors.goldAccent },
                ]}
              >
                <Ionicons
                  name="checkmark"
                  size={12}
                  color={colors.cardBackground}
                />
              </View>
            ) : null}
            <Text style={[tileType.cta, { color: disabled || checkedIn ? colors.goldAccent : isDark ? colors.primaryBackground : '#FFFFFF' }]}>
              {empty ? 'View Schedule' : primaryLabel(reservationStatus, actionLoading)}
            </Text>
            {xpEarnedLabel ? (
              <Text style={[styles.xpLabel, { color: colors.goldAccent }]}>
                {xpEarnedLabel}
              </Text>
            ) : null}
          </Pressable>

          {empty ? null : checkedIn && onLogNotes && onUndoCheckIn ? (
            <View style={styles.secondaryRow}>
              <SecondaryAction
                icon="create-outline"
                label="Log notes"
                accessibilityLabel={`Log notes for ${nextClass.title}`}
                onPress={onLogNotes}
              />
              <SecondaryAction
                icon="arrow-undo-outline"
                label="Undo"
                accessibilityLabel={`Undo check-in to ${nextClass.title}`}
                onPress={onUndoCheckIn}
              />
            </View>
          ) : (
            <View style={styles.secondaryRow}>
              <SecondaryAction
                icon="calendar-outline"
                label="Calendar"
                accessibilityLabel={`Add ${nextClass.title} to your calendar`}
                onPress={() => {
                  void Linking.openURL(calendarLinkFor(nextClass, where)).catch(
                    () => onOpenDetails?.(),
                  );
                }}
              />
              <SecondaryAction
                icon="navigate-outline"
                label="Directions"
                accessibilityLabel={`Directions to ${where}`}
                onPress={() => {
                  void Linking.openURL(directionsLinkFor(where)).catch(
                    () => onOpenDetails?.(),
                  );
                }}
              />
            </View>
          )}
        </View>
      </View>
    </SurfaceCard>
  );
}

function MetaRow({
  icon,
  text,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  text: string;
}) {
  const { colors } = useAppTheme();
  return (
    <View style={styles.metaRow}>
      <Ionicons name={icon} size={12} color={colors.secondaryText} />
      <Text
        style={[tileType.meta, styles.metaText, { color: colors.secondaryText }]}
        numberOfLines={1}
      >
        {text}
      </Text>
    </View>
  );
}

function SecondaryAction({
  icon,
  label,
  accessibilityLabel,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  accessibilityLabel: string;
  onPress: () => void;
}) {
  const { colors } = useAppTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={({ pressed }) => [
        styles.secondaryAction,
        {
          borderColor: colors.border,
          backgroundColor: colors.cardBackground,
          opacity: pressed ? 0.7 : 1,
        },
      ]}
    >
      <Ionicons name={icon} size={14} color={colors.goldAccent} />
      <Text
        style={[tileType.secondary, { color: colors.text }]}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.85}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flex: 1,
    height: TILE.height,
    minHeight: TILE.height,
  },
  inner: {
    flex: 1,
    padding: TILE.pad,
    justifyContent: 'space-between',
  },
  sectionLabel: {
    fontSize: 10,
    letterSpacing: 1.2,
  },
  body: {
    flex: 1,
    marginTop: 8,
    gap: TILE.bodyGap,
    justifyContent: 'flex-start',
  },
  titleSlot: {
    minHeight: TILE.titleLineHeight * TILE.titleMaxLines,
    justifyContent: 'flex-start',
  },
  metaBlock: {
    gap: TILE.metaGap,
    minHeight: TILE.metaLineHeight * 2 + TILE.metaGap,
    justifyContent: 'center',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  metaText: {
    flex: 1,
    minWidth: 0,
  },
  footer: {
    height: TILE.footerHeight,
    justifyContent: 'flex-end',
    gap: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 8,
  },
  primaryBtn: {
    height: TILE.btnHeight,
    borderRadius: w1Radii.control,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: 10,
  },
  checkIcon: {
    width: 16,
    height: 16,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  xpLabel: {
    fontFamily: tileType.meta.fontFamily,
    fontSize: 10,
  },
  secondaryRow: {
    flexDirection: 'row',
    height: TILE.secondaryHeight,
    gap: 6,
  },
  secondaryAction: {
    flex: 1,
    minWidth: 0,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: w1Radii.control,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    paddingHorizontal: 4,
  },
});

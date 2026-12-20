import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppTheme } from '../../lib/providers/ThemeProvider';
import { fontFamilies, spacing, w1Radii, w1Shadow } from '../../lib/theme';
import { Text } from '../ui/Text';

export interface AttendeeOption {
  id: string;
  name: string;
  detail?: string;
}

interface AttendeePickerSheetProps {
  visible: boolean;
  classTitle: string;
  classWhen?: string;
  people: AttendeeOption[];
  /** Who already holds a spot; empty for a new reservation. */
  initialSelected: string[];
  /** Most people that can still be added (spots left). */
  maxSelectable?: number;
  onConfirm: (attendeeIds: string[]) => void;
  onClose: () => void;
}

export function AttendeePickerSheet({
  visible,
  classTitle,
  classWhen,
  people,
  initialSelected,
  maxSelectable,
  onConfirm,
  onClose,
}: AttendeePickerSheetProps) {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  const [selected, setSelected] = useState<string[]>([]);

  // Ignore anyone no longer on the account (e.g. an unlinked family member).
  const known = initialSelected.filter((id) => people.some((person) => person.id === id));
  const editing = known.length > 0;
  // People already holding a spot don't use up new spots.
  const limit =
    typeof maxSelectable === 'number' ? maxSelectable + known.length : Number.POSITIVE_INFINITY;
  const atLimit = selected.length >= limit;

  useEffect(() => {
    if (visible) {
      setSelected(
        known.length > 0
          ? known
          : people.length > 0 && limit > 0
            ? [people[0].id]
            : [],
      );
    }
    // Only reset when the sheet opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const toggle = (id: string) => {
    if (!selected.includes(id) && atLimit) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      return;
    }
    void Haptics.selectionAsync();
    setSelected((current) =>
      current.includes(id)
        ? current.filter((value) => value !== id)
        : [...current, id],
    );
  };

  let confirmLabel: string;
  if (selected.length === 0) {
    confirmLabel = editing ? 'Cancel all spots' : 'Pick who is going';
  } else if (editing) {
    confirmLabel = 'Save';
  } else {
    confirmLabel =
      selected.length === 1 ? 'Reserve 1 spot' : `Reserve ${selected.length} spots`;
  }
  const confirmDisabled = !editing && selected.length === 0;
  const destructive = editing && selected.length === 0;

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={onClose}
    >
      <View style={styles.root} pointerEvents="box-none">
        <Pressable
          style={[styles.backdrop, { backgroundColor: colors.overlay }]}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close"
        />
        <View
          style={[
            styles.sheet,
            w1Shadow.card,
            {
              backgroundColor: colors.cardBackground,
              paddingBottom: Math.max(insets.bottom, spacing.md),
            },
          ]}
        >
          <View style={[styles.handle, { backgroundColor: colors.border }]} />
          <Text style={[styles.eyebrow, { color: colors.goldAccent }]}>
            {classWhen ? classWhen.toUpperCase() : 'RESERVE'}
          </Text>
          <Text style={[styles.title, { color: colors.text }]}>
            Who’s going?
          </Text>
          <Text variant="caption" style={{ color: colors.secondaryText }}>
            {classTitle}
          </Text>

          {Number.isFinite(limit) && atLimit ? (
            <Text variant="caption" style={{ color: colors.goldAccent, marginTop: spacing.sm }}>
              {limit === 0 ? 'This class is full.' : `Only ${limit} spot${limit === 1 ? '' : 's'} available.`}
            </Text>
          ) : null}
          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.list}
            showsVerticalScrollIndicator={false}
          >
            {people.map((person) => {
              const active = selected.includes(person.id);
              return (
                <Pressable
                  key={person.id}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: active }}
                  accessibilityLabel={person.name}
                  onPress={() => toggle(person.id)}
                  style={[
                    styles.row,
                    {
                      borderColor: active ? colors.goldAccent : colors.border,
                      backgroundColor: active
                        ? colors.goldTintSurface
                        : colors.primaryBackground,
                    },
                  ]}
                >
                  <View style={styles.rowCopy}>
                    <Text
                      style={{
                        color: colors.text,
                        fontFamily: fontFamilies.semibold,
                        fontSize: 15,
                      }}
                    >
                      {person.name}
                    </Text>
                    {person.detail ? (
                      <Text
                        variant="caption"
                        style={{ color: colors.secondaryText }}
                      >
                        {person.detail}
                      </Text>
                    ) : null}
                  </View>
                  <Ionicons
                    name={active ? 'checkmark-circle' : 'ellipse-outline'}
                    size={24}
                    color={active ? colors.goldAccent : colors.border}
                  />
                </Pressable>
              );
            })}
          </ScrollView>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={confirmLabel}
            accessibilityState={{ disabled: confirmDisabled }}
            disabled={confirmDisabled}
            onPress={() => onConfirm(selected)}
            style={({ pressed }) => [
              styles.done,
              {
                backgroundColor: destructive ? colors.error : colors.goldAccent,
                opacity: confirmDisabled ? 0.45 : pressed ? 0.85 : 1,
              },
            ]}
          >
            <Text
              style={{
                color: colors.cardBackground,
                fontFamily: fontFamilies.semibold,
                fontSize: 15,
              }}
            >
              {confirmLabel}
            </Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
  },
  sheet: {
    maxHeight: '78%',
    borderTopLeftRadius: w1Radii.card,
    borderTopRightRadius: w1Radii.card,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
  },
  handle: {
    alignSelf: 'center',
    width: 36,
    height: 4,
    borderRadius: 2,
    marginBottom: spacing.md,
  },
  eyebrow: {
    fontFamily: fontFamilies.semibold,
    fontSize: 11,
    letterSpacing: 1.4,
  },
  title: {
    fontFamily: fontFamilies.bold,
    fontSize: 24,
    letterSpacing: -0.3,
    marginTop: 4,
    marginBottom: 2,
  },
  scroll: {
    flexGrow: 0,
    marginTop: spacing.md,
  },
  list: {
    gap: spacing.sm,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
    gap: spacing.md,
  },
  rowCopy: {
    flex: 1,
    gap: 2,
  },
  done: {
    marginTop: spacing.lg,
    borderRadius: w1Radii.chip,
    alignItems: 'center',
    paddingVertical: 14,
  },
});

import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppTheme } from '../../lib/providers/ThemeProvider';
import { fontFamilies, spacing, w1Radii, w1Shadow } from '../../lib/theme';
import type { FamilyMember } from '../../types/profile';
import type { FamilyBelt } from '../../types/user';
import { Input } from '../ui/Input';
import { Text } from '../ui/Text';

export type FamilyMemberDraft = Omit<FamilyMember, 'id'>;

const RELATIONSHIPS = ['Son', 'Daughter', 'Spouse', 'Sibling', 'Other'];
const KIDS_BELTS: FamilyBelt[] = ['white', 'grey', 'yellow', 'orange', 'green'];
const ADULT_BELTS: FamilyBelt[] = ['blue', 'purple', 'brown', 'black'];
const beltName = (belt: FamilyBelt) => belt.charAt(0).toUpperCase() + belt.slice(1);
const STRIPES: FamilyMember['stripes'][] = [0, 1, 2, 3, 4];
const PROGRAMS = ['Kids Program', 'Teens Program', 'Fundamentals', 'Unlimited'];

const EMPTY_DRAFT: FamilyMemberDraft = {
  fullName: '',
  relationship: 'Son',
  belt: 'white',
  stripes: 0,
  membershipPlan: 'Kids Program',
};

interface FamilyMemberSheetProps {
  visible: boolean;
  /** Pass a member to edit; leave empty to add a new one. */
  member?: FamilyMember | null;
  onSave: (draft: FamilyMemberDraft) => void | Promise<void>;
  onRemove?: () => void;
  onClose: () => void;
}

interface ChipRowProps<T extends string | number> {
  label: string;
  options: T[];
  value: T;
  format?: (value: T) => string;
  onChange: (value: T) => void;
}

function ChipRow<T extends string | number>({
  label,
  options,
  value,
  format,
  onChange,
}: ChipRowProps<T>) {
  const { colors } = useAppTheme();
  return (
    <View style={styles.group}>
      <Text
        variant="caption"
        style={{ color: colors.secondaryText, marginBottom: spacing.sm }}
      >
        {label}
      </Text>
      <View style={styles.chips}>
        {options.map((option) => {
          const active = option === value;
          return (
            <Pressable
              key={String(option)}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              onPress={() => {
                void Haptics.selectionAsync();
                onChange(option);
              }}
              style={[
                styles.chip,
                {
                  borderColor: active ? colors.goldAccent : colors.border,
                  backgroundColor: active
                    ? colors.goldMuted
                    : colors.primaryBackground,
                },
              ]}
            >
              <Text
                variant="caption"
                style={{
                  color: active ? colors.goldAccent : colors.secondaryText,
                  fontFamily: active
                    ? fontFamilies.semibold
                    : fontFamilies.regular,
                }}
              >
                {format ? format(option) : String(option)}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function FamilyMemberSheet({
  visible,
  member,
  onSave,
  onRemove,
  onClose,
}: FamilyMemberSheetProps) {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  const [draft, setDraft] = useState<FamilyMemberDraft>(EMPTY_DRAFT);
  const [nameError, setNameError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const editing = Boolean(member);

  useEffect(() => {
    if (!visible) {
      return;
    }
    setNameError(null);
    setSaveError(null);
    setSaving(false);
    if (member) {
      const { id: _id, ...rest } = member;
      setDraft(rest);
    } else {
      setDraft(EMPTY_DRAFT);
    }
  }, [member, visible]);

  const update = (patch: Partial<FamilyMemberDraft>) =>
    setDraft((current) => ({ ...current, ...patch }));

  const handleSave = async () => {
    if (saving) {
      return;
    }
    const fullName = draft.fullName.trim();
    if (!fullName) {
      setNameError('Add a name');
      return;
    }
    setSaving(true);
    setSaveError(null);
    try {
      await onSave({ ...draft, fullName });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (error) {
      setSaveError(
        error instanceof Error && error.message
          ? error.message
          : 'Could not save. Check your connection and try again.',
      );
    } finally {
      setSaving(false);
    }
  };

  const relationshipOptions = RELATIONSHIPS.includes(draft.relationship)
    ? RELATIONSHIPS
    : [...RELATIONSHIPS, draft.relationship];
  const programOptions = PROGRAMS.includes(draft.membershipPlan)
    ? PROGRAMS
    : [...PROGRAMS, draft.membershipPlan];

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        style={styles.root}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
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
            LINKED FAMILY
          </Text>
          <Text style={[styles.title, { color: colors.text }]}>
            {editing ? 'Edit family member' : 'Add family member'}
          </Text>

          <ScrollView
            style={styles.scroll}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            <Input
              label="Full name"
              placeholder="e.g. Emma Smith"
              value={draft.fullName}
              autoCapitalize="words"
              returnKeyType="done"
              error={nameError}
              onChangeText={(fullName) => {
                setNameError(null);
                update({ fullName });
              }}
            />
            <ChipRow
              label="Relationship"
              options={relationshipOptions}
              value={draft.relationship}
              onChange={(relationship) => update({ relationship })}
            />
            <ChipRow
              label="Belt (kids)"
              options={KIDS_BELTS}
              value={draft.belt}
              format={beltName}
              onChange={(belt) => update({ belt })}
            />
            <ChipRow
              label="Belt (16 and up)"
              options={ADULT_BELTS}
              value={draft.belt}
              format={beltName}
              onChange={(belt) => update({ belt })}
            />
            <ChipRow
              label="Stripes"
              options={STRIPES}
              value={draft.stripes}
              onChange={(stripes) => update({ stripes })}
            />
            <ChipRow
              label="Program"
              options={programOptions}
              value={draft.membershipPlan}
              onChange={(membershipPlan) => update({ membershipPlan })}
            />

            {editing && onRemove ? (
              <Pressable
                accessibilityRole="button"
                onPress={onRemove}
                style={styles.remove}
                hitSlop={8}
              >
                <Text
                  variant="caption"
                  style={{ color: colors.error, fontFamily: fontFamilies.semibold }}
                >
                  Remove from my account
                </Text>
              </Pressable>
            ) : null}
          </ScrollView>

          {saveError ? (
            <Text variant="caption" style={[styles.saveError, { color: colors.error }]}>
              {saveError}
            </Text>
          ) : null}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={editing ? 'Save changes' : 'Add family member'}
            accessibilityState={{ busy: saving, disabled: saving }}
            disabled={saving}
            onPress={() => void handleSave()}
            style={({ pressed }) => [
              styles.done,
              {
                backgroundColor: colors.goldAccent,
                opacity: saving ? 0.6 : pressed ? 0.85 : 1,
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
              {saving ? 'Saving…' : editing ? 'Save changes' : 'Add to my account'}
            </Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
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
    maxHeight: '88%',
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
    marginBottom: spacing.md,
  },
  // Shrinks to fit so the Save button below always stays on screen.
  scroll: {
    flexGrow: 0,
    flexShrink: 1,
  },
  saveError: {
    marginTop: spacing.sm,
  },
  group: {
    marginTop: spacing.lg,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  chip: {
    borderWidth: 1,
    borderRadius: w1Radii.chip,
    paddingHorizontal: spacing.sm,
    paddingVertical: 8,
  },
  remove: {
    alignSelf: 'center',
    marginTop: spacing.xl,
    marginBottom: spacing.sm,
  },
  done: {
    marginTop: spacing.md,
    borderRadius: w1Radii.chip,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
  },
});

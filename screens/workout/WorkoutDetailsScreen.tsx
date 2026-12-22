import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, TextInput, View } from 'react-native';

import {
  Banner,
  Button,
  ChipSelect,
  DropdownField,
  FormSection,
  IntensitySlider,
  MoodSelector,
  PartnerInput,
  Screen,
  Spacer,
  StarRating,
  Text,
} from '../../components';
import { useAppTheme } from '../../hooks';
import {
  CLASS_TYPE_OPTIONS,
  getClassTypeLabel,
  getTechniqueLabel,
  INSTRUCTOR_OPTIONS,
  intensityCategoryToScore,
  TECHNIQUE_FILTER_OPTIONS,
  TECHNIQUE_OPTIONS,
} from '../../lib/data/workoutOptions';
import {
  createEmptyWorkoutDraft,
  recentPartnersFromWorkouts,
  recentTechniquesFromWorkouts,
} from '../../lib/mocks/workouts';
import { useSchedule } from '../../lib/providers/ScheduleProvider';
import { useWorkouts } from '../../lib/providers/WorkoutProvider';
import { fontFamilies, radii, spacing } from '../../lib/theme';
import { useThemedStyles } from '../../lib/theme/useThemedStyles';
import type { WorkoutStackParamList } from '../../types/navigation';
import type {
  GiType,
  TechniqueCategory,
  TechniqueId,
  TechniqueOutcome,
  TrainingIntensity,
  WorkoutClassType,
  WorkoutDraft,
  WorkoutMood,
} from '../../types/workout';
import { formatShortDate } from '../../utils';
import { getClassDurationMinutes } from '../../utils/schedule';

type Props = NativeStackScreenProps<WorkoutStackParamList, 'WorkoutDetails'>;

const OUTCOME_OPTIONS: Array<{ value: TechniqueOutcome; label: string }> = [
  { value: 'drilled', label: 'Drilled' },
  { value: 'tried', label: 'Tried' },
  { value: 'hit', label: 'Hit it' },
];

export function WorkoutDetailsScreen({ navigation, route }: Props) {
  const { colors } = useAppTheme();
  const { workouts, isSample, getWorkout, saveWorkout } = useWorkouts();
  const { isLive, classes, getClassById, startsAtFor } = useSchedule();
  // Real gyms offer their own coaches; the sample gym offers sample ones.
  const instructors = useMemo(
    () =>
      isLive
        ? Array.from(new Set(classes.map((item) => item.instructor).filter(Boolean))).sort()
        : [...INSTRUCTOR_OPTIONS],
    [classes, isLive],
  );
  const existing = route.params?.workoutId
    ? getWorkout(route.params.workoutId)
    : undefined;

  const initial = useMemo<WorkoutDraft>(() => {
    if (!existing) {
      const empty = createEmptyWorkoutDraft();
      const trained = route.params?.fromClassId ? getClassById(route.params.fromClassId) : undefined;
      if (trained) {
        return {
          ...empty,
          date: startsAtFor(trained).toISOString(),
          className: trained.title,
          classType: trained.level === 'open_mat' ? 'open_mat' : 'fundamentals',
          instructor: trained.instructor,
          durationMinutes: getClassDurationMinutes(trained.startTime, trained.endTime),
          giType: trained.giType === 'no_gi' ? 'no_gi' : 'gi',
        };
      }
      return isSample ? empty : { ...empty, instructor: '' };
    }
    return {
      ...existing,
      intensityScore:
        existing.intensityScore === undefined
          ? intensityCategoryToScore(existing.intensity)
          : existing.intensityScore,
    };
    // Only when the screen opens: a schedule refresh must not reset typing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [existing]);

  const [draft, setDraft] = useState<WorkoutDraft>(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [techniqueFilter, setTechniqueFilter] = useState<
    'all' | TechniqueCategory
  >('all');
  const [techniqueQuery, setTechniqueQuery] = useState('');

  const recentPartners = useMemo(
    () => recentPartnersFromWorkouts(workouts),
    [workouts],
  );
  const recentTechniques = useMemo(
    () => recentTechniquesFromWorkouts(workouts),
    [workouts],
  );

  const techniqueOptions = useMemo(() => {
    const query = techniqueQuery.trim().toLowerCase();
    return TECHNIQUE_OPTIONS.filter((option) => {
      if (techniqueFilter !== 'all' && option.category !== techniqueFilter) {
        return false;
      }
      if (!query) {
        return true;
      }
      return option.label.toLowerCase().includes(query);
    });
  }, [techniqueFilter, techniqueQuery]);

  const styles = useThemedStyles((themeColors) => ({
    content: {},
    row: {
      flexDirection: 'row' as const,
      gap: spacing.md,
    },
    half: {
      flex: 1,
    },
    numberInput: {
      minHeight: 52,
      borderRadius: radii.md,
      paddingHorizontal: spacing.md,
      backgroundColor: themeColors.secondaryBackground,
      borderWidth: 1,
      borderColor: themeColors.border,
      color: themeColors.text,
      fontFamily: fontFamilies.regular,
      fontSize: 16,
    },
    notes: {
      minHeight: 140,
      borderRadius: radii.md,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.md,
      backgroundColor: themeColors.secondaryBackground,
      borderWidth: 1,
      borderColor: themeColors.border,
      color: themeColors.text,
      fontFamily: fontFamilies.regular,
      fontSize: 16,
      lineHeight: 24,
    },
    photoPlaceholder: {
      minHeight: 120,
      borderRadius: radii.lg,
      borderWidth: 1,
      borderColor: themeColors.border,
      borderStyle: 'dashed' as const,
      backgroundColor: themeColors.secondaryBackground,
      alignItems: 'center' as const,
      justifyContent: 'center' as const,
      padding: spacing.lg,
    },
    center: {
      textAlign: 'center' as const,
    },
    bottomSpace: {
      height: spacing.xl,
    },
    chipWrap: {
      flexDirection: 'row' as const,
      flexWrap: 'wrap' as const,
      gap: spacing.xs,
    },
    outcomeRow: {
      flexDirection: 'row' as const,
      alignItems: 'center' as const,
      gap: spacing.sm,
      minHeight: 48,
    },
    outcomeLabel: {
      flex: 1,
    },
    outcomeChips: {
      flexDirection: 'row' as const,
      gap: spacing.xxs,
    },
    outcomeChip: {
      minHeight: 36,
      minWidth: 58,
      borderRadius: radii.pill,
      borderWidth: 1,
      paddingHorizontal: spacing.sm,
      alignItems: 'center' as const,
      justifyContent: 'center' as const,
    },
    quickChip: {
      borderRadius: radii.pill,
      borderWidth: 1,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.xs,
    },
  }));

  const isEditing = Boolean(existing);
  const className =
    draft.className || getClassTypeLabel(draft.classType);

  const update = <K extends keyof WorkoutDraft>(
    key: K,
    value: WorkoutDraft[K],
  ) => {
    setDraft((current) => ({ ...current, [key]: value }));
  };

  const handleSave = () => {
    setError(null);

    if (draft.durationMinutes <= 0) {
      setError('Enter a valid duration.');
      return;
    }
    if (draft.rounds <= 0) {
      setError('Enter at least one round.');
      return;
    }

    setSaving(true);
    setTimeout(() => {
      const favorite =
        draft.favoriteTechnique &&
        draft.techniques.includes(draft.favoriteTechnique)
          ? draft.favoriteTechnique
          : draft.techniques[0] ?? null;

      // Keep only tags and links that still match this log.
      const outcomes = Object.fromEntries(
        Object.entries(draft.techniqueOutcomes ?? {}).filter(([id]) =>
          draft.techniques.includes(id as TechniqueId),
        ),
      ) as WorkoutDraft['techniqueOutcomes'];
      const partnerKeys = new Set(draft.partners.map((p) => p.trim().toLowerCase()));
      const links = (draft.partnerLinks ?? []).filter((link) =>
        partnerKeys.has(link.name.trim().toLowerCase()),
      );

      saveWorkout(
        {
          ...draft,
          className,
          favoriteTechnique: favorite,
          techniqueOutcomes:
            outcomes && Object.keys(outcomes).length > 0 ? outcomes : undefined,
          partnerLinks: links.length > 0 ? links : undefined,
        },
        existing?.id,
      );
      setSaving(false);
      navigation.goBack();
    }, 400);
  };

  return (
    <Screen scroll keyboard contentStyle={styles.content}>
      <Text variant="hero">{isEditing ? 'Edit Workout' : 'New Workout'}</Text>
      <Spacer size="sm" />
      <Text variant="bodyMuted">
        {formatShortDate(draft.date)} · Capture the session while it’s fresh.
      </Text>

      {error ? (
        <>
          <Spacer size="md" />
          <Banner message={error} />
        </>
      ) : null}

      <Spacer size="xl" />

      <FormSection title="Session">
        <DropdownField
          label="Class Type"
          value={draft.classType}
          options={CLASS_TYPE_OPTIONS}
          onChange={(value: WorkoutClassType) => {
            update('classType', value);
            update('className', getClassTypeLabel(value));
          }}
        />
        <Spacer size="lg" />
        <DropdownField
          label="Instructor (optional)"
          value={draft.instructor}
          options={[
            { value: '', label: 'Not set' },
            ...Array.from(new Set([...instructors, draft.instructor].filter(Boolean))).map((name) => ({
              value: name as string,
              label: name as string,
            })),
          ]}
          onChange={(value) => update('instructor', value)}
        />
        <Spacer size="lg" />
        <ChipSelect
          label="Gi or No-Gi"
          multi={false}
          options={[
            { value: 'gi' as GiType, label: 'Gi' },
            { value: 'no_gi' as GiType, label: 'No-Gi' },
          ]}
          values={[draft.giType]}
          onChange={(values) => update('giType', values[0] ?? 'gi')}
        />
      </FormSection>

      <FormSection title="Load">
        <View style={styles.row}>
          <View style={styles.half}>
            <Text variant="label">Duration (min)</Text>
            <Spacer size="sm" />
            <TextInput
              keyboardType="number-pad"
              value={String(draft.durationMinutes)}
              onChangeText={(text) =>
                update('durationMinutes', Number(text.replace(/[^0-9]/g, '')) || 0)
              }
              placeholderTextColor={colors.secondaryText}
              style={styles.numberInput}
            />
          </View>
          <View style={styles.half}>
            <Text variant="label">Rounds</Text>
            <Spacer size="sm" />
            <TextInput
              keyboardType="number-pad"
              value={String(draft.rounds)}
              onChangeText={(text) =>
                update('rounds', Number(text.replace(/[^0-9]/g, '')) || 0)
              }
              placeholderTextColor={colors.secondaryText}
              style={styles.numberInput}
            />
          </View>
        </View>
        <Spacer size="lg" />
        <IntensitySlider
          value={
            draft.intensityScore === undefined
              ? null
              : draft.intensityScore
          }
          onChange={(score, intensity: TrainingIntensity) => {
            setDraft((current) => ({
              ...current,
              intensityScore: score,
              intensity,
            }));
          }}
          onClear={() => {
            setDraft((current) => ({
              ...current,
              intensityScore: null,
            }));
          }}
        />
      </FormSection>

      <FormSection title="Partners">
        <PartnerInput
          partners={draft.partners}
          partnerLinks={draft.partnerLinks}
          recentPartners={recentPartners}
          onChange={(partners, partnerLinks) =>
            setDraft((current) => ({ ...current, partners, partnerLinks }))
          }
        />
      </FormSection>

      <FormSection title="Techniques">
        <Text variant="label">Techniques Used</Text>
        <Spacer size="xs" />
        <Text variant="caption" muted>
          Optional · Multi-select what you practiced
        </Text>
        {recentTechniques.length > 0 ? (
          <>
            <Spacer size="sm" />
            <Text variant="caption" muted>
              Recent
            </Text>
            <Spacer size="xs" />
            <View style={styles.chipWrap}>
              {recentTechniques.map((techniqueId) => {
                const active = draft.techniques.includes(techniqueId);
                return (
                  <Pressable
                    key={techniqueId}
                    onPress={() => {
                      if (active) {
                        update(
                          'techniques',
                          draft.techniques.filter(
                            (item) => item !== techniqueId,
                          ),
                        );
                        return;
                      }
                      update('techniques', [
                        ...draft.techniques,
                        techniqueId,
                      ]);
                    }}
                    style={[
                      styles.quickChip,
                      {
                        backgroundColor: active
                          ? colors.goldMuted
                          : colors.elevatedSurface,
                        borderColor: active
                          ? colors.goldAccent
                          : colors.border,
                      },
                    ]}
                  >
                    <Text
                      variant="caption"
                      style={{
                        color: active
                          ? colors.goldAccent
                          : colors.secondaryText,
                      }}
                    >
                      {getTechniqueLabel(techniqueId)}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </>
        ) : null}
        <Spacer size="sm" />
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipWrap}
        >
          {TECHNIQUE_FILTER_OPTIONS.map((option) => {
            const active = techniqueFilter === option.value;
            return (
              <Pressable
                key={option.value}
                onPress={() =>
                  setTechniqueFilter(
                    option.value as 'all' | TechniqueCategory,
                  )
                }
                style={[
                  styles.quickChip,
                  {
                    backgroundColor: active
                      ? colors.goldAccent
                      : colors.elevatedSurface,
                    borderColor: active
                      ? colors.goldAccent
                      : colors.border,
                  },
                ]}
              >
                <Text
                  variant="caption"
                  style={{
                    color: active
                      ? colors.elevatedSurface
                      : colors.secondaryText,
                  }}
                >
                  {option.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
        <Spacer size="sm" />
        <TextInput
          value={techniqueQuery}
          onChangeText={setTechniqueQuery}
          placeholder="Search techniques"
          placeholderTextColor={colors.secondaryText}
          style={styles.numberInput}
        />
        <Spacer size="sm" />
        <ChipSelect
          label="Select techniques"
          options={techniqueOptions.map(({ value, label }) => ({
            value,
            label,
          }))}
          values={draft.techniques}
          onChange={(techniques) =>
            update('techniques', techniques as TechniqueId[])
          }
        />
        {draft.techniques.length > 0 ? (
          <>
            <Spacer size="lg" />
            <Text variant="label">How did it go?</Text>
            <Spacer size="xs" />
            <Text variant="caption" muted>
              Optional · Tap one for each technique, or skip
            </Text>
            <Spacer size="sm" />
            {draft.techniques.map((techniqueId) => {
              const current = draft.techniqueOutcomes?.[techniqueId];
              const label = getTechniqueLabel(techniqueId);
              return (
                <View key={techniqueId} style={styles.outcomeRow}>
                  <Text variant="body" style={styles.outcomeLabel} numberOfLines={1}>
                    {label}
                  </Text>
                  <View style={styles.outcomeChips}>
                    {OUTCOME_OPTIONS.map((option) => {
                      const active = current === option.value;
                      return (
                        <Pressable
                          key={option.value}
                          accessibilityRole="button"
                          accessibilityLabel={`${label}: ${option.label}`}
                          accessibilityState={{ selected: active }}
                          hitSlop={4}
                          onPress={() =>
                            setDraft((existingDraft) => {
                              const next = { ...(existingDraft.techniqueOutcomes ?? {}) };
                              if (active) {
                                delete next[techniqueId];
                              } else {
                                next[techniqueId] = option.value;
                              }
                              return { ...existingDraft, techniqueOutcomes: next };
                            })
                          }
                          style={[
                            styles.outcomeChip,
                            {
                              backgroundColor: active
                                ? colors.goldAccent
                                : colors.elevatedSurface,
                              borderColor: active ? colors.goldAccent : colors.border,
                            },
                          ]}
                        >
                          <Text
                            variant="caption"
                            style={{
                              color: active
                                ? colors.elevatedSurface
                                : colors.secondaryText,
                            }}
                          >
                            {option.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              );
            })}
            <Spacer size="lg" />
            <ChipSelect
              label="Favorite Technique"
              multi={false}
              options={TECHNIQUE_OPTIONS.filter((item) =>
                draft.techniques.includes(item.value),
              ).map(({ value, label }) => ({ value, label }))}
              values={
                draft.favoriteTechnique ? [draft.favoriteTechnique] : []
              }
              onChange={(values) =>
                update('favoriteTechnique', values[0] ?? null)
              }
            />
          </>
        ) : null}
      </FormSection>

      <FormSection title="Notes">
        <Text variant="label">Free Notes</Text>
        <Spacer size="sm" />
        <TextInput
          multiline
          textAlignVertical="top"
          value={draft.notes}
          onChangeText={(notes) => update('notes', notes)}
          placeholder="What clicked? What needs work?"
          placeholderTextColor={colors.secondaryText}
          style={styles.notes}
        />
      </FormSection>

      <FormSection title="Reflection">
        <StarRating
          value={draft.rating}
          onChange={(rating) => update('rating', rating)}
        />
        <Spacer size="lg" />
        <MoodSelector
          value={draft.mood}
          onChange={(mood: WorkoutMood) => update('mood', mood)}
        />
      </FormSection>

      <FormSection title="Photos">
        <View style={styles.photoPlaceholder}>
          <Text variant="subtitle" gold>
            Photos coming soon
          </Text>
          <Spacer size="xs" />
          <Text variant="caption" style={styles.center}>
            Attach mat photos in a future update.
          </Text>
        </View>
      </FormSection>

      <Button label="Save Workout" loading={saving} onPress={handleSave} />
      <Spacer size="sm" />
      <Button
        label="Cancel"
        variant="ghost"
        disabled={saving}
        onPress={() => navigation.goBack()}
      />

      <View style={styles.bottomSpace} />
    </Screen>
  );
}

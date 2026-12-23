import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { Button, Card, Screen, Spacer, Text } from '../../components';
import { useAppTheme } from '../../hooks';
import { formatBeltRank } from '../../lib/mocks/profile';
import { matHours, mixPercents, timeSince, usualTrainingLabel } from '../../lib/progress';
import { sampleProgress } from '../../lib/data/sampleGym';
import { useMembership } from '../../lib/providers/MembershipProvider';
import { useProfile } from '../../lib/providers/ProfileProvider';
import { fontFamilies, radii, spacing } from '../../lib/theme';
import { fetchMyProgress, type LiveProgress } from '../../services/supabase/liveData';
import type { ProfileStackParamList } from '../../types/navigation';
import type { BeltRank } from '../../types/user';

type Props = NativeStackScreenProps<ProfileStackParamList, 'MyProgress'>;

const BELTS: BeltRank[] = ['white', 'blue', 'purple', 'brown', 'black'];

/** Progress built only from check-ins and promotions, so it works from day one. */
export function MyProgressScreen({ navigation }: Props) {
  const { colors } = useAppTheme();
  const { isSample, liveAcademyId } = useMembership();
  const { hub } = useProfile();
  const [liveProgress, setProgress] = useState<LiveProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const progress = isSample ? sampleProgress(hub.beltProgress) : liveProgress;

  const load = useCallback(async () => {
    if (!liveAcademyId) {
      return;
    }
    setLoading(true);
    try {
      setProgress(await fetchMyProgress(liveAcademyId));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load your progress.');
    } finally {
      setLoading(false);
    }
  }, [liveAcademyId]);

  useEffect(() => {
    void load();
  }, [load]);

  const weeks = progress?.weeks ?? [];
  const maxWeek = Math.max(1, ...weeks.map((week) => week.classes));
  const belt = progress?.belt && (BELTS as string[]).includes(progress.belt) ? (progress.belt as BeltRank) : null;
  const usual = progress ? usualTrainingLabel(progress) : null;
  const mix = progress ? mixPercents(progress) : [];
  const atBelt = progress ? timeSince(progress.belt_since) : null;

  return (
    <Screen scroll contentStyle={styles.content}>
      <Button label="Back" variant="ghost" onPress={() => navigation.goBack()} />
      <Spacer size="md" />
      <Text variant="hero">My Progress</Text>
      <Spacer size="sm" />
      <Text variant="bodyMuted">
        Built from your check-ins — QR, coach roster or the app all count the same.
      </Text>
      <Spacer size="xl" />

      {!liveAcademyId && !isSample ? (
        <Text variant="bodyMuted">Join your gym in My Gi to see your progress here.</Text>
      ) : loading && !progress ? (
        <ActivityIndicator color={colors.goldAccent} />
      ) : error && !progress ? (
        <>
          <Text variant="bodyMuted">{error}</Text>
          <Spacer size="md" />
          <Button label="Try again" onPress={() => void load()} />
        </>
      ) : progress ? (
        <View style={styles.stack}>
          <View style={styles.row}>
            <Card style={styles.half}>
              <Text variant="caption">Mat time · {new Date().getFullYear()}</Text>
              <Text style={[styles.big, { color: colors.text }]}>{matHours(progress)} hrs</Text>
            </Card>
            <Card style={styles.half}>
              <Text variant="caption">Weekly streak</Text>
              <Text style={[styles.big, { color: colors.text }]}>
                {progress.streak_weeks} {progress.streak_weeks === 1 ? 'week' : 'weeks'}
              </Text>
            </Card>
          </View>

          <Card>
            <Text variant="caption">Classes per week · last 12 weeks</Text>
            <Spacer size="md" />
            <View
              style={styles.chart}
              accessible
              accessibilityLabel={`Classes per week, last 12 weeks: ${weeks.map((week) => week.classes).join(', ')}. This week ${weeks[weeks.length - 1]?.classes ?? 0}.`}
            >
              {weeks.map((week, index) => {
                const current = index === weeks.length - 1;
                return (
                  <View key={week.week} style={styles.barSlot}>
                    {current ? (
                      <Text variant="caption" style={{ color: colors.text }}>
                        {week.classes}
                      </Text>
                    ) : null}
                    <View
                      style={[
                        styles.bar,
                        {
                          height: Math.max(4, (week.classes / maxWeek) * 96),
                          backgroundColor: current ? colors.goldAccent : colors.goldMuted,
                          opacity: week.classes === 0 ? 0.35 : 1,
                        },
                      ]}
                    />
                  </View>
                );
              })}
            </View>
            <View style={styles.chartLabels}>
              <Text variant="caption">12 weeks ago</Text>
              <Text variant="caption">This week</Text>
            </View>
          </Card>

          {belt ? (
            <Card>
              <Text variant="caption">Belt journey</Text>
              <Text style={[styles.medium, { color: colors.text }]}>
                {formatBeltRank(belt)} · {progress.stripes ?? 0}
              </Text>
              <Text variant="bodyMuted">
                {[
                  atBelt ? `${atBelt} at ${belt}` : null,
                  progress.classes_since_promotion != null
                    ? `${progress.classes_since_promotion} classes since your last promotion`
                    : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
            </Card>
          ) : null}

          {mix.length > 0 ? (
            <Card>
              <Text variant="caption">Class mix · last 30 days</Text>
              <Spacer size="sm" />
              <View style={[styles.mixBar, { backgroundColor: colors.border }]}>
                {mix.map((item, index) => (
                  <View
                    key={item.label}
                    style={{
                      flex: item.percent,
                      backgroundColor: [colors.goldAccent, colors.text, colors.goldMuted, colors.secondaryText][index],
                    }}
                  />
                ))}
              </View>
              <Spacer size="sm" />
              <Text variant="bodyMuted">{mix.map((item) => `${item.label} ${item.percent}%`).join(' · ')}</Text>
            </Card>
          ) : null}

          {usual ? (
            <Card>
              <Text variant="caption">You usually train</Text>
              <Text style={[styles.medium, { color: colors.text }]}>{usual}</Text>
            </Card>
          ) : null}

          <Text variant="caption">
            {progress.classes_total} {progress.classes_total === 1 ? 'class' : 'classes'} at this gym on My Gi.
          </Text>
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {},
  stack: { gap: spacing.md },
  row: { flexDirection: 'row', gap: spacing.md },
  half: { flex: 1 },
  big: { fontFamily: fontFamilies.bold, fontSize: 28, marginTop: spacing.xs },
  medium: { fontFamily: fontFamilies.semibold, fontSize: 18, marginTop: spacing.xs, marginBottom: spacing.xs },
  chart: { flexDirection: 'row', alignItems: 'flex-end', height: 116, gap: 4 },
  barSlot: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', gap: 2 },
  bar: { width: '100%', borderRadius: radii.sm },
  chartLabels: { flexDirection: 'row', justifyContent: 'space-between', marginTop: spacing.xs },
  mixBar: { flexDirection: 'row', height: 12, borderRadius: 6, overflow: 'hidden' },
});

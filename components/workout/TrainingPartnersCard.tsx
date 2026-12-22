import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useAppTheme } from '../../lib/providers/ThemeProvider';
import { useWorkouts } from '../../lib/providers/WorkoutProvider';
import { fontFamilies, radii, spacing } from '../../lib/theme';
import type { PartnersInsight } from '../../types/trainingInsights';
import type { Workout } from '../../types/workout';
import type { WorkoutMetricFilter } from '../../types/workoutMetrics';
import { buildPartnerCharts, partnerKeyOf } from '../../utils/trainingCharts';
import { Card } from '../ui/Card';
import { Spacer } from '../ui/Spacer';
import { Text } from '../ui/Text';
import { ChartsViewSwitch } from './ChartsViewSwitch';
import { InsightsEmptyState } from './InsightsEmptyState';
import { PartnerAvatar } from './PartnerAvatar';
import { PartnerDetailSheet } from './PartnerDetailSheet';
import { RankedBarList } from './RankedBarList';
import { WeeklyBarChart } from './WeeklyBarChart';

interface TrainingPartnersCardProps {
  insight: PartnersInsight;
  /** Your own logs (charts are built from these only). */
  workouts?: Workout[];
  filter?: WorkoutMetricFilter;
  onLogTraining?: () => void;
}

const INITIAL_LIMIT = 5;

export function TrainingPartnersCard({
  insight,
  workouts: workoutsProp,
  filter = 'all',
  onLogTraining,
}: TrainingPartnersCardProps) {
  const { colors } = useAppTheme();
  const { workouts: allWorkouts, showCharts, partnerLinks } = useWorkouts();
  const workouts = workoutsProp ?? allWorkouts;
  const [showAll, setShowAll] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);

  const charts = useMemo(
    () => (showCharts ? buildPartnerCharts(workouts, filter) : null),
    [filter, showCharts, workouts],
  );

  const listItems = charts
    ? charts.partners.map((p) => ({ key: p.key, name: p.name, rounds: p.rounds }))
    : insight.partners.map((p) => ({ key: partnerKeyOf(p.name), name: p.name, rounds: p.rounds }));
  const visible = showAll ? listItems : listItems.slice(0, INITIAL_LIMIT);
  const hasMore = listItems.length > INITIAL_LIMIT;
  const empty = listItems.length === 0;

  return (
    <Card style={styles.card}>
      <View style={styles.header}>
        <View style={styles.headerCopy}>
          <Text variant="subtitle" accessibilityRole="header">
            Training Partners
          </Text>
          <Spacer size="xs" />
          <Text variant="caption" muted>
            {showCharts ? 'Last 8 weeks' : 'Last 30 Days'}
          </Text>
        </View>
        <ChartsViewSwitch />
      </View>

      {empty ? (
        <>
          <Spacer size="md" />
          <InsightsEmptyState
            message="Add training partners to your logs to see who you train with most."
            onLogTraining={onLogTraining}
          />
        </>
      ) : charts ? (
        <>
          <Spacer size="md" />
          <Text variant="label">Rounds per week</Text>
          <Spacer size="xs" />
          <WeeklyBarChartBlock charts={charts} />
          <Spacer size="lg" />
          <Text variant="label">Who you roll with</Text>
          <Spacer size="xs" />
          <View style={styles.partnerList}>
            {visible.map((partner) => {
              const link = partnerLinks.get(partner.key) ?? null;
              const share = Math.max(0.04, partner.rounds / Math.max(1, listItems[0]?.rounds ?? 1));
              const belt = link?.belt
                ? `${link.belt.charAt(0).toUpperCase()}${link.belt.slice(1)} belt${
                    link.stripes ? ` · ${link.stripes} stripe${link.stripes === 1 ? '' : 's'}` : ''
                  }`
                : 'Not linked';
              return (
                <Pressable
                  key={partner.key}
                  accessibilityRole="button"
                  accessibilityLabel={`${partner.name}, ${partner.rounds} round${
                    partner.rounds === 1 ? '' : 's'
                  }. Open details.`}
                  onPress={() => setSelected(partner.name)}
                  style={({ pressed }) => [
                    styles.partnerRow,
                    { borderColor: colors.border, opacity: pressed ? 0.75 : 1 },
                  ]}
                >
                  <PartnerAvatar name={partner.name} link={link} size={36} />
                  <View style={styles.partnerCopy}>
                    <Text style={[styles.partnerName, { color: colors.text }]} numberOfLines={1}>
                      {partner.name}
                    </Text>
                    <Text variant="caption" muted numberOfLines={1}>
                      {belt}
                    </Text>
                    <View style={[styles.shareTrack, { backgroundColor: colors.border }]}>
                      <View
                        style={[
                          styles.shareFill,
                          { width: `${Math.round(share * 100)}%`, backgroundColor: colors.goldAccent },
                        ]}
                      />
                    </View>
                  </View>
                  <View style={styles.rounds}>
                    <Text style={[styles.roundsValue, { color: colors.text }]}>{partner.rounds}</Text>
                    <Text variant="caption" muted>
                      round{partner.rounds === 1 ? '' : 's'}
                    </Text>
                  </View>
                  <Text style={{ color: colors.secondaryText }}>›</Text>
                </Pressable>
              );
            })}
          </View>
        </>
      ) : (
        <>
          <Spacer size="md" />
          <View accessible={false} accessibilityLabel={insight.accessibilitySummary}>
            <RankedBarList
              items={visible.map((partner) => ({
                id: partner.name,
                label: partner.name,
                value: partner.rounds,
                valueLabel: `${partner.rounds} round${partner.rounds === 1 ? '' : 's'}`,
                leading: partnerLinks.has(partner.key) ? (
                  <PartnerAvatar
                    name={partner.name}
                    link={partnerLinks.get(partner.key)}
                    size={26}
                  />
                ) : undefined,
              }))}
              onItemPress={(name) => setSelected(name)}
            />
          </View>
        </>
      )}

      {!empty && hasMore ? (
        <>
          <Spacer size="sm" />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={showAll ? 'Show fewer partners' : 'View all partners'}
            onPress={() => setShowAll((current) => !current)}
            hitSlop={10}
            style={styles.more}
          >
            <Text variant="caption" style={{ color: colors.goldAccent }}>
              {showAll ? 'Show Less' : 'View All Partners →'}
            </Text>
          </Pressable>
        </>
      ) : null}

      {!empty ? (
        <>
          <Spacer size="md" />
          <Text variant="caption" muted>
            {listItems.length} unique partner{listItems.length === 1 ? '' : 's'}
            {' · '}
            {charts ? charts.totalRounds : insight.totalRounds} total rounds
          </Text>
        </>
      ) : null}

      <PartnerDetailSheet partnerName={selected} onClose={() => setSelected(null)} />
    </Card>
  );
}

function WeeklyBarChartBlock({
  charts,
}: {
  charts: ReturnType<typeof buildPartnerCharts>;
}) {
  return (
    <WeeklyBarChart
      values={charts.weeks.map((w) => w.rounds)}
      labels={charts.weeks.map((w) => w.label)}
      accessibilityLabel={charts.accessibilitySummary}
    />
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: radii.xl,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  headerCopy: {
    flex: 1,
  },
  partnerList: {
    gap: spacing.xs,
  },
  partnerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 64,
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingVertical: spacing.xxs,
  },
  partnerCopy: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  shareTrack: {
    height: 5,
    borderRadius: 3,
    marginTop: 3,
    overflow: 'hidden',
  },
  shareFill: {
    height: 5,
    borderRadius: 3,
  },
  rounds: {
    alignItems: 'flex-end',
    minWidth: 50,
  },
  roundsValue: {
    fontFamily: fontFamilies.bold,
    fontSize: 17,
  },
  partnerName: {
    fontFamily: fontFamilies.medium,
    fontSize: 16,
  },
  more: {
    minHeight: 32,
    justifyContent: 'center',
  },
});

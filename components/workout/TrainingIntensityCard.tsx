import { StyleSheet, View } from 'react-native';

import { useAppTheme } from '../../lib/providers/ThemeProvider';
import { useWorkouts } from '../../lib/providers/WorkoutProvider';
import { radii, spacing } from '../../lib/theme';
import type { IntensityInsight } from '../../types/trainingInsights';
import { formatIntensityScore } from '../../utils/trainingInsights';
import { Card } from '../ui/Card';
import { Spacer } from '../ui/Spacer';
import { Text } from '../ui/Text';
import { ChartsViewSwitch } from './ChartsViewSwitch';
import { InsightsEmptyState } from './InsightsEmptyState';
import { IntensityTrendChart } from './IntensityTrendChart';

interface TrainingIntensityCardProps {
  insight: IntensityInsight;
  onLogTraining?: () => void;
}

export function TrainingIntensityCard({
  insight,
  onLogTraining,
}: TrainingIntensityCardProps) {
  const { colors } = useAppTheme();
  const { showCharts } = useWorkouts();
  const hasData = insight.average != null;
  const recentWeeks = insight.weeks.slice(-4).reverse();

  return (
    <Card style={styles.card}>
      <View style={styles.header}>
        <View style={styles.headerCopy}>
          <Text variant="subtitle" accessibilityRole="header">
            Training Intensity
          </Text>
          <Spacer size="xs" />
          <Text variant="caption" muted>
            {showCharts ? 'Last 12 weeks' : 'Last 4 weeks'}
          </Text>
        </View>
        <ChartsViewSwitch />
      </View>

      {!hasData ? (
        <>
          <Spacer size="md" />
          <InsightsEmptyState
            message="Rate your training intensity after each session to see how hard you’ve been training."
            onLogTraining={onLogTraining}
          />
        </>
      ) : (
        <>
          <Spacer size="md" />
          <View
            accessible
            accessibilityRole="text"
            accessibilityLabel={insight.accessibilitySummary}
          >
            <View style={styles.metricRow}>
              <View>
                <Text variant="caption" muted>
                  Average Intensity
                </Text>
                <Text
                  variant="hero"
                  style={[styles.metricValue, { color: colors.text }]}
                >
                  {formatIntensityScore(insight.average!)}
                  <Text variant="subtitle" muted>
                    {' '}
                    / 10
                  </Text>
                </Text>
              </View>
              {insight.band ? (
                <View
                  style={[
                    styles.bandChip,
                    {
                      backgroundColor: colors.goldMuted,
                      borderColor: colors.goldAccent,
                    },
                  ]}
                >
                  <Text
                    variant="caption"
                    style={{ color: colors.goldAccent }}
                  >
                    {insight.band}
                  </Text>
                  <Text variant="caption" muted>
                    Avg. {formatIntensityScore(insight.average!)}
                  </Text>
                </View>
              ) : null}
            </View>
            {insight.vsPreviousPercent != null ? (
              <>
                <Spacer size="xs" />
                <Text
                  variant="caption"
                  style={{
                    color:
                      insight.vsPreviousPercent >= 0
                        ? colors.success
                        : colors.secondaryText,
                  }}
                >
                  {insight.vsPreviousPercent >= 0 ? '+' : ''}
                  {insight.vsPreviousPercent}% vs previous 4 weeks
                </Text>
              </>
            ) : null}
          </View>
          <Spacer size="sm" />
          {showCharts ? (
            <IntensityTrendChart points={insight.weeks} />
          ) : (
            <View style={styles.weekList}>
              {recentWeeks.map((week, index) => (
                <View
                  key={week.weekStartIso}
                  accessible
                  accessibilityLabel={`${index === 0 ? 'This week' : `Week of ${week.weekStartIso}`}: ${
                    week.average != null ? `${formatIntensityScore(week.average)} out of 10` : 'no rated sessions'
                  }`}
                  style={[styles.weekRow, { borderColor: colors.border }]}
                >
                  <Text variant="body">
                    {index === 0
                      ? 'This week'
                      : `Week of ${new Date(`${week.weekStartIso}T12:00:00`).toLocaleDateString('en-US', {
                          month: 'short',
                          day: 'numeric',
                        })}`}
                  </Text>
                  <Text variant="body" muted={week.average == null}>
                    {week.average != null
                      ? `${formatIntensityScore(week.average)} / 10`
                      : 'Not rated'}
                  </Text>
                </View>
              ))}
            </View>
          )}
        </>
      )}
    </Card>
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
  weekList: {
    gap: 2,
  },
  weekRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    minHeight: 44,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  metricRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  metricValue: {
    fontSize: 34,
    lineHeight: 40,
  },
  bandChip: {
    borderRadius: radii.md,
    borderWidth: 1,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    alignItems: 'flex-end',
    gap: 2,
  },
});

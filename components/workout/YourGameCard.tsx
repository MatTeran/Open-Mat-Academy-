import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';

import { TECHNIQUE_FILTER_OPTIONS } from '../../lib/data/workoutOptions';
import { useAppTheme } from '../../lib/providers/ThemeProvider';
import { useWorkouts } from '../../lib/providers/WorkoutProvider';
import { fontFamilies, radii, spacing } from '../../lib/theme';
import type {
  TechniqueFilterId,
  TechniquesInsight,
} from '../../types/trainingInsights';
import type { TechniqueCategory, TechniqueId, Workout } from '../../types/workout';
import type { WorkoutMetricFilter } from '../../types/workoutMetrics';
import {
  buildGameCharts,
  trendSymbol,
  trendWords,
  type GameChartsData,
} from '../../utils/trainingCharts';
import { filterTechniquesByCategory } from '../../utils/trainingInsights';
import { Card } from '../ui/Card';
import { Spacer } from '../ui/Spacer';
import { Text } from '../ui/Text';
import { ChartsViewSwitch } from './ChartsViewSwitch';
import { InsightsEmptyState } from './InsightsEmptyState';
import { RankedBarList } from './RankedBarList';
import { TechniqueDetailSheet } from './TechniqueDetailSheet';
import { WeeklyBarChart } from './WeeklyBarChart';

interface YourGameCardProps {
  insight: TechniquesInsight;
  /** Your own logs (charts are built from these only). */
  workouts?: Workout[];
  filter?: WorkoutMetricFilter;
  onLogTraining?: () => void;
}

const INITIAL_LIMIT = 5;

/** Category colours for the mix bar (warm, distinct, readable on ivory and charcoal). */
const CATEGORY_COLORS: Record<TechniqueCategory, string> = {
  submission: '#9A6735',
  sweep: '#C79A5B',
  guard_pass: '#5E7D6A',
  takedown: '#4F6B8A',
  escape: '#B5574B',
  position: '#7A6A9A',
  other: '#9C978E',
};

export function YourGameCard({
  insight,
  workouts: workoutsProp,
  filter: giFilter = 'all',
  onLogTraining,
}: YourGameCardProps) {
  const { colors } = useAppTheme();
  const { workouts: allWorkouts, showCharts } = useWorkouts();
  const workouts = workoutsProp ?? allWorkouts;
  const [filter, setFilter] = useState<TechniqueFilterId>('all');
  const [showAll, setShowAll] = useState(false);
  const [selected, setSelected] = useState<TechniqueId | null>(null);
  const fade = useRef(new Animated.Value(1)).current;

  const charts = useMemo(
    () => (showCharts ? buildGameCharts(workouts, giFilter) : null),
    [giFilter, showCharts, workouts],
  );

  const filtered = useMemo(
    () => filterTechniquesByCategory(insight.techniques, filter),
    [filter, insight.techniques],
  );
  const chartRows = useMemo(
    () =>
      charts
        ? filter === 'all'
          ? charts.techniques
          : charts.techniques.filter((row) => row.category === filter)
        : [],
    [charts, filter],
  );

  const rowCount = charts ? chartRows.length : filtered.length;
  const hasMore = rowCount > INITIAL_LIMIT;
  const noData = charts ? charts.totalTechniques === 0 : insight.techniques.length === 0;

  useEffect(() => {
    let mounted = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (!mounted || reduce) {
        fade.setValue(1);
        return;
      }
      fade.setValue(0.35);
      Animated.timing(fade, {
        toValue: 1,
        duration: 220,
        useNativeDriver: true,
      }).start();
    });
    return () => {
      mounted = false;
    };
  }, [fade, filter, showCharts]);

  const categoryHighlights = insight.highlights.filter(
    (item) => filter === 'all' || item.category === filter,
  );

  return (
    <Card style={styles.card}>
      <View style={styles.header}>
        <View style={styles.headerCopy}>
          <Text variant="subtitle" accessibilityRole="header">
            Your Game
          </Text>
          <Spacer size="xs" />
          <Text variant="caption" muted>
            {showCharts ? 'Last 8 weeks' : 'Most Used Techniques · Last 30 Days'}
          </Text>
        </View>
        <ChartsViewSwitch />
      </View>

      {charts && !noData ? (
        <>
          <Spacer size="md" />
          <MixSection charts={charts} />
          {charts.blindSpot ? (
            <>
              <Spacer size="md" />
              <View
                accessible
                accessibilityLabel={`Blind spot: ${charts.blindSpot.label}. ${charts.blindSpot.tip}`}
                style={[styles.tip, { backgroundColor: colors.goldTintSurface, borderColor: colors.border }]}
              >
                <Text variant="caption" style={[styles.tipTitle, { color: colors.goldAccent }]}>
                  BLIND SPOT · {charts.blindSpot.label.toUpperCase()}
                </Text>
                <Text variant="body" style={{ color: colors.text }}>
                  {charts.blindSpot.tip}
                </Text>
              </View>
            </>
          ) : null}
          {giFilter === 'all' ? (
            <>
              <Spacer size="md" />
              <GiSplit gi={charts.gi.giSessions} noGi={charts.gi.noGiSessions} />
            </>
          ) : null}
          <Spacer size="lg" />
          <Text variant="label">Top techniques</Text>
        </>
      ) : null}

      <Spacer size="sm" />
      <View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chips}
      >
        {TECHNIQUE_FILTER_OPTIONS.map((option) => {
          const active = filter === option.value;
          return (
            <Pressable
              key={option.value}
              accessibilityRole="button"
              accessibilityLabel={`Show ${option.label}`}
              accessibilityState={{ selected: active }}
              onPress={() => {
                setFilter(option.value as TechniqueFilterId);
                setShowAll(false);
              }}
              style={[
                styles.chip,
                {
                  backgroundColor: active ? colors.goldAccent : colors.elevatedSurface,
                  borderColor: active ? colors.goldAccent : colors.border,
                },
              ]}
            >
              <Text
                variant="caption"
                style={{ color: active ? colors.elevatedSurface : colors.secondaryText }}
              >
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
      <LinearGradient
        pointerEvents="none"
        colors={[`${colors.cardBackground}00`, colors.cardBackground]}
        start={{ x: 0, y: 0.5 }}
        end={{ x: 1, y: 0.5 }}
        style={styles.chipFade}
      />
      </View>

      {noData ? (
        <>
          <Spacer size="md" />
          <InsightsEmptyState
            message="Log techniques you practice to discover the techniques shaping your game."
            onLogTraining={onLogTraining}
          />
        </>
      ) : rowCount === 0 ? (
        <>
          <Spacer size="md" />
          <InsightsEmptyState
            message={`No techniques in this category for the last ${charts ? '8 weeks' : '30 days'}.`}
          />
        </>
      ) : charts ? (
        <>
          <Spacer size="sm" />
          <Animated.View style={[styles.trendList, { opacity: fade }]}>
            {(showAll ? chartRows : chartRows.slice(0, INITIAL_LIMIT)).map((row) => (
              <Pressable
                key={row.id}
                accessibilityRole="button"
                accessibilityLabel={`${row.label}, logged ${row.count} time${
                  row.count === 1 ? '' : 's'
                } in 8 weeks, ${trendWords(row.trend)}. Open details.`}
                onPress={() => setSelected(row.id)}
                style={({ pressed }) => [
                  styles.trendRow,
                  { borderColor: colors.border, opacity: pressed ? 0.75 : 1 },
                ]}
              >
                <View style={styles.trendCopy}>
                  <Text style={[styles.trendLabel, { color: colors.text }]} numberOfLines={1}>
                    {row.label}
                  </Text>
                  <Text variant="caption" muted numberOfLines={1}>
                    {row.category === 'guard_pass'
                      ? 'Guard passing'
                      : (TECHNIQUE_FILTER_OPTIONS.find((option) => option.value === row.category)?.label ??
                        'Technique')}
                  </Text>
                </View>
                <View style={styles.spark}>
                  <WeeklyBarChart
                    values={row.weekly}
                    height={28}
                    highlightLast={false}
                    accessibilityLabel={`${row.label} weekly trend`}
                  />
                </View>
                <View style={styles.trendCount}>
                  <Text style={[styles.trendValue, { color: colors.text }]}>
                    {row.count}×{' '}
                    <Text
                      variant="caption"
                      style={{
                        color:
                          row.trend === 'up'
                            ? colors.success
                            : row.trend === 'down'
                              ? colors.error
                              : colors.secondaryText,
                      }}
                    >
                      {trendSymbol(row.trend)}
                    </Text>
                  </Text>
                </View>
                <Text style={{ color: colors.secondaryText }}>›</Text>
              </Pressable>
            ))}
          </Animated.View>
        </>
      ) : (
        <>
          <Spacer size="md" />
          <Animated.View style={{ opacity: fade }}>
            <RankedBarList
              items={(showAll ? filtered : filtered.slice(0, INITIAL_LIMIT)).map((technique) => ({
                id: technique.id,
                label: technique.label,
                value: technique.count,
                valueLabel: `${technique.count}`,
              }))}
              onItemPress={(id) => setSelected(id as TechniqueId)}
            />
          </Animated.View>
        </>
      )}

      {!noData && hasMore ? (
        <>
          <Spacer size="sm" />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={showAll ? 'Show fewer techniques' : 'View all techniques'}
            onPress={() => setShowAll((current) => !current)}
            hitSlop={10}
            style={styles.more}
          >
            <Text variant="caption" style={{ color: colors.goldAccent }}>
              {showAll ? 'Show Less' : 'View All Techniques →'}
            </Text>
          </Pressable>
        </>
      ) : null}

      {!charts && !noData && categoryHighlights.length > 0 ? (
        <>
          <Spacer size="md" />
          <View style={styles.highlights}>
            {categoryHighlights.map((item) => (
              <View key={item.category} style={styles.highlightRow}>
                <Text variant="caption" muted>
                  {item.label}
                </Text>
                <Text variant="body">{item.techniqueLabel}</Text>
              </View>
            ))}
          </View>
        </>
      ) : null}

      <TechniqueDetailSheet techniqueId={selected} onClose={() => setSelected(null)} />
    </Card>
  );
}

function MixSection({ charts }: { charts: GameChartsData }) {
  const { colors } = useAppTheme();
  const parts = charts.mix.filter((item) => item.count > 0);
  return (
    <View>
      <Text variant="label">Where your training goes</Text>
      <Spacer size="xs" />
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel={`Where your training goes: ${parts
          .map((item) => `${item.label} ${item.percent} percent`)
          .join(', ')}.`}
        style={[styles.mixBar, { backgroundColor: colors.border }]}
      >
        {parts.map((item) => (
          <View
            key={item.category}
            style={{ flex: item.count, backgroundColor: CATEGORY_COLORS[item.category] }}
          />
        ))}
      </View>
      <Spacer size="sm" />
      <View style={styles.legend} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        {charts.mix.map((item) => (
          <View key={item.category} style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: CATEGORY_COLORS[item.category] }]} />
            <Text variant="caption" style={{ color: colors.text }}>
              {item.label}
            </Text>
            <Text variant="caption" muted>
              {item.percent}%
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

function GiSplit({ gi, noGi }: { gi: number; noGi: number }) {
  const { colors } = useAppTheme();
  const total = gi + noGi;
  if (total === 0) {
    return null;
  }
  const giPercent = Math.round((gi / total) * 100);
  return (
    <View
      accessible
      accessibilityLabel={`Gi ${gi} sessions, ${giPercent} percent. No-Gi ${noGi} sessions, ${
        100 - giPercent
      } percent.`}
    >
      <Text variant="label">Gi vs No-Gi</Text>
      <Spacer size="xs" />
      <View style={[styles.splitBar, { backgroundColor: colors.border }]}>
        {gi > 0 ? <View style={{ flex: gi, backgroundColor: colors.goldAccent }} /> : null}
        {noGi > 0 ? <View style={{ flex: noGi, backgroundColor: '#4F6B8A' }} /> : null}
      </View>
      <Spacer size="xs" />
      <View style={styles.splitLabels}>
        <Text variant="caption" style={{ color: colors.text }}>
          Gi · {gi} session{gi === 1 ? '' : 's'} ({giPercent}%)
        </Text>
        <Text variant="caption" style={{ color: colors.text }}>
          No-Gi · {noGi} ({100 - giPercent}%)
        </Text>
      </View>
    </View>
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
  chips: {
    gap: spacing.xs,
    paddingRight: 40,
  },
  chipFade: {
    position: 'absolute',
    right: 0,
    top: 0,
    bottom: 0,
    width: 40,
  },
  chip: {
    borderWidth: 1,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.md,
    minHeight: 36,
    justifyContent: 'center',
  },
  highlights: {
    gap: spacing.sm,
  },
  highlightRow: {
    gap: 2,
  },
  mixBar: {
    flexDirection: 'row',
    height: 16,
    borderRadius: radii.pill,
    overflow: 'hidden',
    gap: 2,
  },
  legend: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: spacing.md,
    rowGap: spacing.xxs,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  legendDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  tip: {
    borderRadius: 14,
    borderWidth: 1,
    padding: spacing.md,
    gap: 4,
  },
  tipTitle: {
    letterSpacing: 1,
    fontFamily: fontFamilies.semibold,
  },
  splitBar: {
    flexDirection: 'row',
    height: 12,
    borderRadius: radii.pill,
    overflow: 'hidden',
  },
  splitLabels: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  trendList: {
    gap: spacing.xxs,
  },
  trendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 56,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  trendCopy: {
    flex: 1,
    gap: 2,
  },
  trendLabel: {
    fontFamily: fontFamilies.medium,
    fontSize: 16,
  },
  trendCount: {
    minWidth: 48,
    alignItems: 'flex-end',
  },
  trendValue: {
    fontFamily: fontFamilies.bold,
    fontSize: 15,
  },
  spark: {
    width: 84,
  },
  more: {
    minHeight: 32,
    justifyContent: 'center',
  },
});

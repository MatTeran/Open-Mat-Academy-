import { StyleSheet, View } from 'react-native';

import { useAppTheme } from '../../lib/providers/ThemeProvider';
import { fontFamilies, spacing } from '../../lib/theme';
import { Text } from '../ui/Text';

interface WeeklyBarChartProps {
  values: number[];
  /** Axis labels, one per bar. Omit for a mini chart. */
  labels?: string[];
  height?: number;
  /** Highlight the last bar (this week). Every bar shows its count. */
  highlightLast?: boolean;
  /** Spoken summary for screen readers. */
  accessibilityLabel: string;
  unit?: string;
}

/** Simple bar chart drawn with Views (no extra dependencies). */
export function WeeklyBarChart({
  values,
  labels,
  height = 120,
  highlightLast = true,
  accessibilityLabel,
  unit,
}: WeeklyBarChartProps) {
  const { colors } = useAppTheme();
  const max = Math.max(...values, 1);
  const mini = !labels;
  const lastIndex = values.length - 1;

  return (
    <View accessible accessibilityRole="image" accessibilityLabel={accessibilityLabel}>
      <View style={[styles.bars, { height, gap: mini ? 3 : spacing.xs }]}>
        {values.map((value, index) => {
          const isLast = highlightLast && index === lastIndex;
          const barHeight = value > 0 ? Math.max(4, (value / max) * (height - (mini ? 0 : 22))) : 2;
          return (
            <View key={index} style={styles.column}>
              {!mini ? (
                <Text style={[styles.count, { color: isLast ? colors.goldAccent : colors.secondaryText }]}>
                  {value}
                  {unit ? ` ${unit}` : ''}
                </Text>
              ) : null}
              <View
                style={{
                  width: '100%',
                  height: barHeight,
                  borderRadius: mini ? 2 : 6,
                  // Empty weeks are a flat grey baseline.
                  backgroundColor: value > 0 ? colors.goldAccent : colors.border,
                  opacity: isLast || mini || value === 0 ? 1 : 0.45,
                }}
              />
            </View>
          );
        })}
      </View>
      {labels ? (
        <View style={[styles.labels, { gap: spacing.xs }]}>
          {labels.map((label, index) => (
            <View key={`${label}-${index}`} style={styles.axisSlot}>
            <Text
              numberOfLines={1}
              style={[
                styles.axis,
                {
                  color:
                    highlightLast && index === lastIndex
                      ? colors.goldAccent
                      : colors.secondaryText,
                },
              ]}
            >
              {highlightLast && index === lastIndex ? 'Now' : index % 2 === 1 ? label : ''}
            </Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  bars: {
    flexDirection: 'row',
    alignItems: 'flex-end',
  },
  column: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 4,
  },
  count: {
    fontFamily: fontFamilies.bold,
    fontSize: 13,
  },
  labels: {
    flexDirection: 'row',
    marginTop: 6,
  },
  axisSlot: {
    flex: 1,
    alignItems: 'center',
  },
  axis: {
    // Wider than its bar: the labels either side are blank.
    width: 64,
    maxWidth: 64,
    flexShrink: 0,
    textAlign: 'center',
    fontFamily: fontFamilies.medium,
    fontSize: 10,
  },
});

import * as Haptics from 'expo-haptics';
import { Pressable, StyleSheet, View } from 'react-native';

import { useAppTheme } from '../../lib/providers/ThemeProvider';
import { useWorkouts } from '../../lib/providers/WorkoutProvider';
import { fontFamilies, spacing, w1Radii } from '../../lib/theme';
import { Text } from '../ui/Text';

/**
 * List / Charts switch shown on Training Insights cards. It flips the one
 * app-wide "Show charts" setting, so every insights card follows along.
 */
export function ChartsViewSwitch() {
  const { colors } = useAppTheme();
  const { showCharts, setShowCharts } = useWorkouts();

  const options: Array<{ value: boolean; label: string }> = [
    { value: false, label: 'List' },
    { value: true, label: 'Charts' },
  ];

  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel="Show insights as a list or as charts"
      style={[
        styles.track,
        { backgroundColor: colors.secondaryBackground, borderColor: colors.border },
      ]}
    >
      {options.map((option) => {
        const active = option.value === showCharts;
        return (
          <Pressable
            key={option.label}
            accessibilityRole="radio"
            accessibilityState={{ selected: active, checked: active }}
            accessibilityLabel={option.value ? 'Show charts' : 'Show list'}
            hitSlop={6}
            onPress={() => {
              if (active) {
                return;
              }
              void Haptics.selectionAsync();
              setShowCharts(option.value);
            }}
            style={[
              styles.option,
              active && { backgroundColor: colors.goldAccent },
            ]}
          >
            <Text
              style={[
                styles.label,
                { color: active ? colors.elevatedSurface : colors.secondaryText },
              ]}
            >
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    flexDirection: 'row',
    borderRadius: w1Radii.chip,
    borderWidth: 1,
    padding: 3,
  },
  option: {
    minHeight: 36,
    minWidth: 64,
    paddingHorizontal: spacing.sm,
    borderRadius: w1Radii.chip,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontFamily: fontFamilies.semibold,
    fontSize: 14,
  },
});

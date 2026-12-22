import { Pressable, StyleSheet, View } from 'react-native';

import { beltLabel, type GymMate } from '../../lib/data/gymMates';
import { useAppTheme } from '../../lib/providers/ThemeProvider';
import { fontFamilies, spacing, w1Radii } from '../../lib/theme';
import { Text } from '../ui/Text';
import { PartnerAvatar } from './PartnerAvatar';

interface GymMateRowProps {
  mate: GymMate;
  onPress: () => void;
  /** Spoken action, e.g. "Add" or "Link to". */
  actionLabel: string;
}

/** One gym-mate suggestion: photo/initials in belt colour, name, belt. */
export function GymMateRow({ mate, onPress, actionLabel }: GymMateRowProps) {
  const { colors } = useAppTheme();
  const belt = beltLabel(mate.belt, mate.stripes);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${actionLabel} ${mate.name}, ${belt}`}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        {
          backgroundColor: pressed ? colors.goldMuted : colors.elevatedSurface,
          borderColor: colors.border,
        },
      ]}
    >
      <PartnerAvatar name={mate.name} link={mate} size={36} />
      <View style={styles.copy}>
        <Text style={[styles.name, { color: colors.text }]} numberOfLines={1}>
          {mate.name}
        </Text>
        <Text variant="caption" muted numberOfLines={1}>
          {belt}
        </Text>
      </View>
      <Text style={[styles.plus, { color: colors.goldAccent }]}>+</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 56,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: w1Radii.control,
    borderWidth: 1,
  },
  copy: {
    flex: 1,
    gap: 2,
  },
  name: {
    fontFamily: fontFamilies.semibold,
    fontSize: 16,
  },
  plus: {
    fontFamily: fontFamilies.bold,
    fontSize: 22,
    paddingHorizontal: spacing.xs,
  },
});

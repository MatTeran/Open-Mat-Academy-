import { StyleSheet, View } from 'react-native';

import { useAppTheme } from '../../lib/providers/ThemeProvider';
import { fontFamilies, spacing } from '../../lib/theme';
import type { GymWeekClass } from '../../services/supabase/liveData';
import { Text } from '../ui/Text';

function when(iso: string): string {
  const at = new Date(iso);
  const day = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const away = Math.round((day(at) - day(new Date())) / 86_400_000);
  const name = away === 0 ? 'Today' : away === 1 ? 'Tomorrow' : at.toLocaleDateString([], { weekday: 'long' });
  return `${name}, ${at.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
}

/** Classes coming up, to read rather than tap: plain rows in one card. */
export function WeekList({ week, limit }: { week: GymWeekClass[]; limit?: number }) {
  const { colors } = useAppTheme();
  if (week.length === 0) {
    return <Text variant="bodyMuted">No classes are on the schedule yet. Check back soon.</Text>;
  }
  return (
    <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.secondaryBackground }]}>
      {week.slice(0, limit).map((item, index) => (
        <View
          key={item.id}
          style={[styles.row, index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.secondaryText }]}
        >
          <Text style={[styles.title, { color: colors.text }]}>{item.title}</Text>
          <Text variant="bodyMuted">{when(item.starts_at)}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 18, paddingHorizontal: spacing.lg },
  row: { paddingVertical: spacing.md, gap: 2 },
  title: { fontFamily: fontFamilies.semibold, fontSize: 17, lineHeight: 23 },
});

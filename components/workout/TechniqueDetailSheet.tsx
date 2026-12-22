import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { useAppTheme } from '../../lib/providers/ThemeProvider';
import { useWorkouts } from '../../lib/providers/WorkoutProvider';
import { fontFamilies, spacing } from '../../lib/theme';
import type { TechniqueId } from '../../types/workout';
import {
  buildTechniqueDetail,
  formatShortDay,
  SUCCESS_MIN_MARKED,
} from '../../utils/trainingCharts';
import { Spacer } from '../ui/Spacer';
import { Text } from '../ui/Text';
import { InsightSheet, insightSheetStyles } from './InsightSheet';
import { PartnerAvatar } from './PartnerAvatar';

interface TechniqueDetailSheetProps {
  techniqueId: TechniqueId | null;
  onClose: () => void;
}

function Metric({ label, value }: { label: string; value: string }) {
  const { colors } = useAppTheme();
  return (
    <View
      accessible
      accessibilityLabel={`${label}: ${value}`}
      style={[
        insightSheetStyles.metric,
        { borderColor: colors.border, backgroundColor: colors.elevatedSurface },
      ]}
    >
      <Text variant="caption" muted>
        {label}
      </Text>
      <Text style={[styles.metricValue, { color: colors.text }]}>{value}</Text>
    </View>
  );
}

export function TechniqueDetailSheet({ techniqueId, onClose }: TechniqueDetailSheetProps) {
  const { colors } = useAppTheme();
  const { workouts } = useWorkouts();
  const detail = useMemo(
    () => (techniqueId ? buildTechniqueDetail(workouts, techniqueId) : null),
    [techniqueId, workouts],
  );

  if (!detail) {
    return null;
  }

  return (
    <InsightSheet visible={techniqueId != null} onClose={onClose}>
      <Text variant="subtitle" accessibilityRole="header">
        {detail.label}
      </Text>
      <Spacer size="xxs" />
      <Text variant="caption" muted>
        From your own training logs only · last logged {formatShortDay(detail.lastLoggedIso)}
      </Text>

      <Spacer size="md" />
      <View style={insightSheetStyles.metricGrid}>
        <Metric label="Sessions logged" value={`${detail.sessions}`} />
        {detail.markedCount > 0 ? (
          <>
            <Metric label="Hit it" value={`${detail.hit}`} />
            <Metric label="Tried it" value={`${detail.tried}`} />
            <Metric label="Drilled" value={`${detail.drilled}`} />
          </>
        ) : null}
      </View>

      <Spacer size="md" />
      {detail.successPercent != null ? (
        <View
          accessible
          accessibilityLabel={`Success rate ${detail.successPercent} percent: you hit it ${detail.hit} of ${
            detail.hit + detail.tried
          } times you went for it.`}
          style={[styles.success, { backgroundColor: colors.goldMuted }]}
        >
          <Text style={[styles.successValue, { color: colors.goldAccent }]}>
            {detail.successPercent}%
          </Text>
          <Text variant="caption" style={{ color: colors.text }}>
            Hit it {detail.hit} of {detail.hit + detail.tried} times you went for it in a roll.
          </Text>
        </View>
      ) : (
        <Text variant="caption" muted>
          Tip: when you log this technique, tap “Tried” or “Hit it”. After{' '}
          {SUCCESS_MIN_MARKED} tries you’ll see how often it works for you.
        </Text>
      )}

      {detail.topPartners.length > 0 ? (
        <>
          <Spacer size="lg" />
          <Text variant="label">Most often logged with</Text>
          <Spacer size="xs" />
          <View style={styles.partners}>
            {detail.topPartners.map((partner) => (
              <View
                key={partner.name}
                accessible
                accessibilityLabel={`${partner.name}, ${partner.sessions} session${
                  partner.sessions === 1 ? '' : 's'
                }`}
                style={styles.partnerRow}
              >
                <PartnerAvatar name={partner.name} link={partner.link} size={32} />
                <Text style={[styles.partnerName, { color: colors.text }]} numberOfLines={1}>
                  {partner.name}
                </Text>
                <Text variant="caption" muted>
                  {partner.sessions} session{partner.sessions === 1 ? '' : 's'}
                </Text>
              </View>
            ))}
          </View>
        </>
      ) : null}
    </InsightSheet>
  );
}

const styles = StyleSheet.create({
  metricValue: {
    fontFamily: fontFamilies.semibold,
    fontSize: 18,
  },
  success: {
    borderRadius: 14,
    padding: spacing.md,
    gap: 4,
  },
  successValue: {
    fontFamily: fontFamilies.bold,
    fontSize: 28,
  },
  partners: {
    gap: spacing.xs,
  },
  partnerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 44,
  },
  partnerName: {
    flex: 1,
    fontFamily: fontFamilies.medium,
    fontSize: 16,
  },
});

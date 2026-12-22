import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useGymPartnerSearch } from '../../hooks/useGymPartnerSearch';
import { beltLabel, normalizeBelt } from '../../lib/data/gymMates';
import { useAppTheme } from '../../lib/providers/ThemeProvider';
import { useWorkouts } from '../../lib/providers/WorkoutProvider';
import { fontFamilies, spacing } from '../../lib/theme';
import { buildPartnerDetail, formatShortDay } from '../../utils/trainingCharts';
import { formatIntensityScore } from '../../utils/trainingInsights';
import { Input } from '../ui/Input';
import { Spacer } from '../ui/Spacer';
import { Text } from '../ui/Text';
import { GymMateRow } from './GymMateRow';
import { InsightSheet, insightSheetStyles } from './InsightSheet';
import { PartnerAvatar } from './PartnerAvatar';
import { WeeklyBarChart } from './WeeklyBarChart';

interface PartnerDetailSheetProps {
  /** Partner name as logged; null hides the sheet. */
  partnerName: string | null;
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
      <Text style={[styles.metricValue, { color: colors.text }]} numberOfLines={2}>
        {value}
      </Text>
    </View>
  );
}

/** Link a free-typed partner name to a gym-mate with one tap. */
function LinkPartnerSection({ name }: { name: string }) {
  const { colors } = useAppTheme();
  const { linkPartner } = useWorkouts();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState(name.split(/\s+/)[0] ?? name);
  const { results, loading, error, demo } = useGymPartnerSearch(query, open);

  if (!open) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Link ${name} to a gym-mate on My Gi`}
        onPress={() => setOpen(true)}
        style={({ pressed }) => [
          styles.linkButton,
          {
            borderColor: colors.goldAccent,
            backgroundColor: pressed ? colors.goldMuted : 'transparent',
          },
        ]}
      >
        <Text style={[styles.linkText, { color: colors.goldAccent }]}>
          Link to a gym-mate on My Gi
        </Text>
      </Pressable>
    );
  }

  return (
    <View>
      <Text variant="label">Who is {name}?</Text>
      <Spacer size="xxs" />
      <Text variant="caption" muted>
        Tap a gym-mate to link all your rounds with {name}.
        {demo ? ' (Demo gym)' : ''}
      </Text>
      <Spacer size="sm" />
      <Input
        placeholder="Search your gym"
        value={query}
        onChangeText={setQuery}
        accessibilityLabel="Search your gym for this partner"
        autoCorrect={false}
      />
      <Spacer size="sm" />
      {loading ? (
        <Text variant="caption" muted>
          Searching…
        </Text>
      ) : error ? (
        <Text variant="caption" style={{ color: colors.error }}>
          {error}
        </Text>
      ) : results.length === 0 && query.trim() ? (
        <Text variant="caption" muted>
          No gym-mates match “{query.trim()}”.
        </Text>
      ) : null}
      <View style={styles.results}>
        {results.slice(0, 6).map((mate) => (
          <GymMateRow
            key={mate.userId}
            mate={mate}
            actionLabel="Link to"
            onPress={() => {
              linkPartner(name, mate);
              setOpen(false);
            }}
          />
        ))}
      </View>
    </View>
  );
}

export function PartnerDetailSheet({ partnerName, onClose }: PartnerDetailSheetProps) {
  const { colors } = useAppTheme();
  const { workouts, unlinkPartner } = useWorkouts();

  const detail = useMemo(
    () => (partnerName ? buildPartnerDetail(workouts, partnerName) : null),
    [partnerName, workouts],
  );

  if (!detail) {
    return null;
  }

  const weekTotal = detail.weekly.reduce((s, v) => s + v, 0);

  return (
    <InsightSheet visible={partnerName != null} onClose={onClose}>
      <View style={styles.header}>
        <PartnerAvatar name={detail.name} link={detail.link} size={52} />
        <View style={styles.headerCopy}>
          <Text variant="subtitle" accessibilityRole="header">
            {detail.name}
          </Text>
          <Text variant="caption" muted>
            {detail.link
              ? beltLabel(normalizeBelt(detail.link.belt), detail.link.stripes)
              : 'Not linked to a gym-mate'}
          </Text>
        </View>
      </View>
      <Spacer size="xs" />
      <Text variant="caption" muted>
        From your own training logs only.
      </Text>

      <Spacer size="md" />
      <View style={insightSheetStyles.metricGrid}>
        <Metric label="Rounds together" value={`${detail.rounds}`} />
        <Metric label="Sessions together" value={`${detail.sessions}`} />
        <Metric
          label="Average intensity"
          value={
            detail.averageIntensity != null
              ? `${formatIntensityScore(detail.averageIntensity)} / 10`
              : 'Not rated'
          }
        />
        <Metric
          label="Most-logged technique"
          value={detail.mostLoggedTechniqueLabel ?? '—'}
        />
      </View>

      <Spacer size="md" />
      <Text variant="label">Rounds with {detail.name} · last 8 weeks</Text>
      <Spacer size="xs" />
      <WeeklyBarChart
        values={detail.weekly}
        labels={detail.weekLabels}
        height={84}
        accessibilityLabel={`${weekTotal} rounds with ${detail.name} in the last 8 weeks, ${
          detail.weekly[detail.weekly.length - 1] ?? 0
        } this week.`}
      />

      <Spacer size="md" />
      <View accessible style={styles.lastRow}>
        <Text variant="caption" muted>
          Last rolled
        </Text>
        <Text variant="body">
          {formatShortDay(detail.lastRolledIso)}
          {detail.lastRolledClass ? ` · ${detail.lastRolledClass}` : ''}
        </Text>
      </View>

      <Spacer size="lg" />
      {detail.link ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Unlink ${detail.name} from their My Gi profile`}
          onPress={() => unlinkPartner(detail.name)}
          hitSlop={8}
          style={styles.unlink}
        >
          <Text variant="caption" muted>
            Not the right person? Unlink
          </Text>
        </Pressable>
      ) : (
        <LinkPartnerSection key={detail.key} name={detail.name} />
      )}
    </InsightSheet>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  headerCopy: {
    flex: 1,
    gap: 2,
  },
  metricValue: {
    fontFamily: fontFamilies.semibold,
    fontSize: 18,
  },
  lastRow: {
    gap: 2,
  },
  linkButton: {
    minHeight: 48,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
  },
  linkText: {
    fontFamily: fontFamilies.semibold,
    fontSize: 15,
  },
  results: {
    gap: spacing.xs,
  },
  unlink: {
    alignSelf: 'center',
    minHeight: 44,
    justifyContent: 'center',
  },
});

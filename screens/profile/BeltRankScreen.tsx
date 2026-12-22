import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Pressable, View, type TextStyle, type ViewStyle } from 'react-native';

import {
  BeltBadge,
  Button,
  Card,
  Screen,
  Spacer,
  Text,
} from '../../components';
import { formatBeltRank, formatStripeCount } from '../../lib/mocks/profile';
import { useProfile } from '../../lib/providers/ProfileProvider';
import { radii, spacing } from '../../lib/theme';
import { useThemedStyles } from '../../lib/theme/useThemedStyles';
import type { ProfileStackParamList } from '../../types/navigation';
import type { BeltRank } from '../../types/user';
import { formatShortDate, fromDateKey } from '../../utils';

type Props = NativeStackScreenProps<ProfileStackParamList, 'BeltRank'>;

const BELTS: BeltRank[] = ['white', 'blue', 'purple', 'brown', 'black'];
const STRIPES: Array<0 | 1 | 2 | 3 | 4> = [0, 1, 2, 3, 4];

export function BeltRankScreen({ navigation }: Props) {
  const { hub, setBeltProgress, isLive, dataStatus, promotions, refreshLive } = useProfile();
  const { belt, stripes, promotedAt, nextStripeHint } = hub.beltProgress;

  const styles = useThemedStyles((colors) => ({
    content: {},
    chipRow: {
      flexDirection: 'row' as const,
      flexWrap: 'wrap' as const,
      gap: spacing.sm,
    },
    chip: {
      borderRadius: radii.pill,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.secondaryBackground,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.xs,
    },
    chipSelected: {
      borderColor: colors.goldAccent,
      backgroundColor: colors.goldMuted,
    },
    chipTextSelected: {
      color: colors.goldAccent,
    },
  }));

  return (
    <Screen scroll contentStyle={styles.content}>
      <Button label="Back" variant="ghost" onPress={() => navigation.goBack()} />
      <Spacer size="md" />
      <Text variant="hero">Belt Rank</Text>
      <Spacer size="sm" />
      <Text variant="bodyMuted">
        {isLive ? 'Your rank as recorded by your coaches.' : 'Track rank and stripes on the mat.'}
      </Text>

      <Spacer size="xl" />

      <Card>
        <BeltBadge belt={belt} stripes={stripes} size="lg" />
        <Spacer size="md" />
        <Text variant="subtitle">
          {formatBeltRank(belt)} · {formatStripeCount(stripes)}
        </Text>
        <Spacer size="xs" />
        {promotedAt ? (
          <Text variant="caption">
            Last promotion · {formatPromotionDate(promotedAt)}
          </Text>
        ) : null}
        <Spacer size="md" />
        <Text variant="bodyMuted">{nextStripeHint}</Text>
      </Card>

      {isLive ? (
        <>
          <Spacer size="xl" />
          <Text variant="subtitle">Promotion history</Text>
          <Spacer size="sm" />
          {dataStatus === 'loading' ? (
            <Text variant="bodyMuted">Loading your promotions…</Text>
          ) : dataStatus === 'error' ? (
            <>
              <Text variant="bodyMuted">
                Couldn't load your belt history. Check your connection.
              </Text>
              <Spacer size="sm" />
              <Button label="Try again" variant="secondary" onPress={() => void refreshLive()} />
            </>
          ) : promotions.length === 0 ? (
            <Text variant="bodyMuted">
              No promotions recorded yet. They show up here when your coach adds them.
            </Text>
          ) : (
            promotions.map((promotion) => (
              <Card key={promotion.id} style={{ marginBottom: spacing.sm }}>
                <Text variant="subtitle">
                  {promotion.type === 'belt'
                    ? `${formatBeltRank(promotion.belt)} belt`
                    : `${formatBeltRank(promotion.belt)} · ${formatStripeCount(promotion.stripes)}`}
                </Text>
                <Spacer size="xs" />
                <Text variant="caption">
                  {formatPromotionDate(promotion.date)}
                  {promotion.coachName ? ` · ${promotion.coachName}` : ''}
                </Text>
                {promotion.notes ? (
                  <>
                    <Spacer size="xs" />
                    <Text variant="bodyMuted">{promotion.notes}</Text>
                  </>
                ) : null}
              </Card>
            ))
          )}
        </>
      ) : (
        <DemoBeltEditor
          belt={belt}
          stripes={stripes}
          styles={styles}
          onChange={setBeltProgress}
        />
      )}
    </Screen>
  );
}

type EditorStyles = {
  chipRow: ViewStyle;
  chip: ViewStyle;
  chipSelected: ViewStyle;
  chipTextSelected: TextStyle;
};

/** Dates like 2026-12-01 are calendar days, not UTC midnight. */
function formatPromotionDate(value: string): string {
  return formatShortDate(/^\d{4}-\d{2}-\d{2}$/.test(value) ? fromDateKey(value).toISOString() : value);
}

/** Demo-only editor: live ranks are set by coaches. */
function DemoBeltEditor({
  belt,
  stripes,
  styles,
  onChange,
}: {
  belt: BeltRank;
  stripes: 0 | 1 | 2 | 3 | 4;
  styles: EditorStyles;
  onChange: (belt: BeltRank, stripes: 0 | 1 | 2 | 3 | 4) => void;
}) {
  const setBeltProgress = onChange;
  return (
    <>
      <Spacer size="xl" />

      <Text variant="subtitle">Belt</Text>
      <Spacer size="sm" />
      <View style={styles.chipRow}>
        {BELTS.map((option) => {
          const selected = option === belt;
          return (
            <Pressable
              key={option}
              onPress={() => setBeltProgress(option, stripes)}
              style={[styles.chip, selected && styles.chipSelected]}
            >
              <Text
                variant="caption"
                style={selected ? styles.chipTextSelected : undefined}
              >
                {formatBeltRank(option)}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <Spacer size="xl" />

      <Text variant="subtitle">Stripes</Text>
      <Spacer size="sm" />
      <View style={styles.chipRow}>
        {STRIPES.map((option) => {
          const selected = option === stripes;
          return (
            <Pressable
              key={option}
              onPress={() => setBeltProgress(belt, option)}
              style={[styles.chip, selected && styles.chipSelected]}
            >
              <Text
                variant="caption"
                style={selected ? styles.chipTextSelected : undefined}
              >
                {option}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <Spacer size="lg" />
      <Text variant="caption">
        Demo mode: in your academy, coaches record your belt and stripes.
      </Text>
    </>
  );
}

import { useState } from 'react';
import { Pressable, StyleSheet } from 'react-native';

import {
  Banner,
  Button,
  Screen,
  Spacer,
  Text,
  formatDay,
  radii,
  spacing,
  useAppTheme,
} from '@openmat/shared';

export interface WeeklyChoiceProps {
  title: string;
  subtitle: string;
  date: string;
  oneNote: string;
  allNote: string;
  keepLabel: string;
  /** Leave out when the class doesn't repeat. */
  onAll?: () => Promise<void>;
  onOne: () => Promise<void>;
  onKeep: () => void;
}

/** "Just this day, or every class from now on?" */
export function WeeklyChoice({ title, subtitle, date, oneNote, allNote, keepLabel, onOne, onAll, onKeep }: WeeklyChoiceProps) {
  const { colors } = useAppTheme();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (action: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'That didn’t save. Please try again.');
      setBusy(false);
    }
  };

  const option = (label: string, note: string, action: () => Promise<void>) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={busy}
      onPress={() => void run(action)}
      style={[styles.option, { backgroundColor: colors.cardBackground, borderColor: colors.border, opacity: busy ? 0.6 : 1 }]}
    >
      <Text variant="subtitle">{label}</Text>
      <Text variant="body" muted>
        {note}
      </Text>
    </Pressable>
  );

  return (
    <Screen scroll>
      <Text variant="title">{title}</Text>
      <Spacer size="xs" />
      <Text variant="body" muted>
        {subtitle}
      </Text>
      <Spacer size="lg" />
      {error ? (
        <>
          <Banner message={error} />
          <Spacer size="md" />
        </>
      ) : null}
      {option(`Just ${formatDay(date)}`, oneNote, onOne)}
      {onAll ? (
        <>
          <Spacer size="sm" />
          {option(`Every class from ${formatDay(date).split(', ')[1]} on`, allNote, onAll)}
        </>
      ) : null}
      <Spacer size="xl" />
      <Button label={keepLabel} variant="secondary" disabled={busy} onPress={onKeep} />
      <Spacer size="xl" />
    </Screen>
  );
}

const styles = StyleSheet.create({
  option: {
    borderWidth: 1,
    borderRadius: radii.lg,
    padding: spacing.lg,
    gap: 4,
  },
});

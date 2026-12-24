import { useNavigation } from '@react-navigation/native';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Banner, Button, Input, Screen, Spacer, Text, radii, spacing, useAppTheme } from '@openmat/shared';

import { fetchCoachPin, saveCoachPin } from '../../lib/live/kiosk';
import { sampleCoachPin, saveSampleCoachPin } from '../../lib/mocks/sampleKiosk';
import { useCoachData } from '../../lib/providers/CoachDataProvider';

const LOCK_STEPS = [
  'On the iPad, open Settings, then Accessibility, then Guided Access. Turn it on and set a passcode.',
  'Come back here and tap Start check-in.',
  'Press the top button three times (the Home button on older iPads), then tap Start.',
];

/** Choose the PIN that gets a coach back out, then start. */
export function KioskSetupScreen() {
  const { colors } = useAppTheme();
  const navigation = useNavigation();
  const { isSample, isLive, liveAcademy } = useCoachData();
  const academyId = liveAcademy?.academyId ?? null;
  const [coachPin, setCoachPin] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (isSample) {
      setCoachPin(sampleCoachPin());
      setLoaded(true);
      return;
    }
    if (!academyId) return;
    let active = true;
    fetchCoachPin(academyId)
      .then((saved) => {
        if (!active) return;
        setCoachPin(saved ?? '');
        setError(null);
        setLoaded(true);
      })
      .catch((err: unknown) => active && setError(err instanceof Error ? err.message : 'Could not load your settings.'));
    return () => {
      active = false;
    };
  }, [academyId, attempt, isSample]);

  if (!isSample && (!isLive || !academyId)) {
    return (
      <Screen>
        <Text variant="title">Sign in to your gym</Text>
        <Text variant="body" muted>
          iPad check-in works once you’re signed in as a coach at a gym on My Gi.
        </Text>
      </Screen>
    );
  }

  const start = async () => {
    if (!/^[0-9]{4}$/.test(coachPin)) {
      setError('Choose a coach PIN with 4 numbers.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      if (isSample || !academyId) {
        saveSampleCoachPin(coachPin);
      } else {
        await saveCoachPin(academyId, coachPin);
      }
      (navigation as unknown as { navigate: (route: 'Kiosk', params: { coachPin: string }) => void }).navigate('Kiosk', { coachPin });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen scroll keyboard flushTop>
      <Text variant="body" muted>
        Leave an iPad by the door. Students tap their name and they’re checked in, no PIN and no phone. It works for
        every class on your schedule and switches by itself.
      </Text>

      <Spacer size="lg" />
      <Input
        label="Coach PIN"
        placeholder="4 numbers"
        value={coachPin}
        onChangeText={(next) => setCoachPin(next.replace(/[^0-9]/g, '').slice(0, 4))}
        keyboardType="number-pad"
        maxLength={4}
      />
      <Spacer size="xs" />
      <Text variant="caption" muted>
        Only coaches use this, to leave the check-in screen. Every coach at your gym uses the same one.
      </Text>

      {error ? (
        <>
          <Spacer size="md" />
          <Banner tone="error" message={error} />
        </>
      ) : null}

      <Spacer size="lg" />
      {loaded || !error ? (
        <Button label="Start check-in" loading={saving} disabled={!loaded} onPress={() => void start()} />
      ) : (
        <Button label="Try again" onPress={() => setAttempt((value) => value + 1)} />
      )}

      <Spacer size="xl" />
      <View style={[styles.lock, { borderColor: colors.border }]}>
        <Text variant="subtitle">Keep the iPad on this screen</Text>
        <Text variant="body" muted>
          The coach PIN keeps students out of the rest of this app. To stop them closing the app too:
        </Text>
        {LOCK_STEPS.map((step, index) => (
          <View key={step} style={styles.step}>
            <Text variant="body">{index + 1}.</Text>
            <Text variant="body" style={styles.choiceText}>
              {step}
            </Text>
          </View>
        ))}
        <Text variant="body" muted>
          To unlock it, press the button three times again and enter the passcode.
        </Text>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  choiceText: { flex: 1, gap: 2 },
  lock: { borderWidth: 1, borderRadius: radii.lg, padding: spacing.md, gap: spacing.sm },
  step: { flexDirection: 'row', gap: spacing.sm },
});

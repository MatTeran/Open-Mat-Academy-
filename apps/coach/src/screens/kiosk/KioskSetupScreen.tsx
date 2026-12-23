import { useNavigation } from '@react-navigation/native';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Banner, Button, Input, Screen, Spacer, Text, radii, spacing, useAppTheme } from '@openmat/shared';

import { fetchKioskSettings, saveKioskSettings } from '../../lib/live/kiosk';
import { sampleSettings, saveSampleSettings } from '../../lib/mocks/sampleKiosk';
import { useCoachData } from '../../lib/providers/CoachDataProvider';

const NAME_CHOICES = [
  { needsPin: false, title: 'Tap your name', body: 'Fastest. You can see who’s on the mat.' },
  { needsPin: true, title: 'Tap your name, then enter your PIN', body: 'Stops students checking in for each other.' },
];

const LOCK_STEPS = [
  'On the iPad, open Settings, then Accessibility, then Guided Access. Turn it on and set a passcode.',
  'Come back here and tap Start check-in.',
  'Press the top button three times (the Home button on older iPads), then tap Start.',
];

/** Choose how names work and the PIN that gets a coach back out, then start. */
export function KioskSetupScreen() {
  const { colors } = useAppTheme();
  const navigation = useNavigation();
  const { isSample, isLive, liveAcademy } = useCoachData();
  const academyId = liveAcademy?.academyId ?? null;
  const [needsPin, setNeedsPin] = useState(false);
  const [coachPin, setCoachPin] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (isSample) {
      setNeedsPin(sampleSettings().name_needs_pin);
      setCoachPin(sampleSettings().coach_pin ?? '');
      setLoaded(true);
      return;
    }
    if (!academyId) return;
    let active = true;
    fetchKioskSettings(academyId)
      .then((settings) => {
        if (!active) return;
        setNeedsPin(settings.name_needs_pin);
        setCoachPin(settings.coach_pin ?? '');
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
        saveSampleSettings({ name_needs_pin: needsPin, coach_pin: coachPin });
      } else {
        await saveKioskSettings(academyId, { nameNeedsPin: needsPin, coachPin });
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
        Leave an iPad at the front desk so students can check in without a phone. It works for every class on your
        schedule and switches by itself.
      </Text>

      <Spacer size="lg" />
      <Text variant="subtitle">When someone uses their name</Text>
      <Spacer size="sm" />
      <View style={styles.choices} accessibilityRole="radiogroup">
        {NAME_CHOICES.map((choice) => {
          const on = choice.needsPin === needsPin;
          return (
            <Pressable
              key={choice.title}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              accessibilityLabel={choice.title}
              onPress={() => setNeedsPin(choice.needsPin)}
            >
              <View style={[styles.choice, { backgroundColor: colors.cardBackground, borderColor: on ? colors.text : colors.border }]}>
                <View style={[styles.radio, { borderColor: on ? colors.text : colors.secondaryText, borderWidth: on ? 7 : 2 }]} />
                <View style={styles.choiceText}>
                  <Text variant="subtitle">{choice.title}</Text>
                  <Text variant="body" muted>
                    {choice.body}
                  </Text>
                </View>
              </View>
            </Pressable>
          );
        })}
      </View>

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
        You’ll need it to leave the check-in screen. Every coach at your gym uses the same one.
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
  choices: { gap: spacing.sm },
  choice: { flexDirection: 'row', gap: spacing.md, borderWidth: 2, borderRadius: radii.lg, padding: spacing.md },
  choiceText: { flex: 1, gap: 2 },
  radio: { width: 22, height: 22, borderRadius: 11, marginTop: 2 },
  lock: { borderWidth: 1, borderRadius: radii.lg, padding: spacing.md, gap: spacing.sm },
  step: { flexDirection: 'row', gap: spacing.sm },
});

import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect, useState } from 'react';
import { ActivityIndicator, BackHandler, Pressable, StyleSheet, View } from 'react-native';

import { Banner, Button, Card, Input, Screen, Spacer, Text, radii, spacing, useAppTheme, useAuth } from '@openmat/shared';

import { SAMPLE_DELETE_INFO, deleteAccount, deleteAccountInfo, type DeleteAccountInfo } from '../../lib/live/deleteAccount';
import type { MoreStackParamList } from '../../navigation/types';

type Props = NativeStackScreenProps<MoreStackParamList, 'DeleteAccount'>;

type Step = { name: 'explain' | 'confirm' | 'done' } | { name: 'gym'; index: number; picking: boolean };

/** Owners choose what happens to their gym first. The sample gym only pretends. */
export function DeleteAccountScreen({ navigation }: Props) {
  const { colors } = useAppTheme();
  const { user, isGuest, signOut } = useAuth();
  const [step, setStep] = useState<Step>({ name: 'explain' });
  const [info, setInfo] = useState<DeleteAccountInfo | null>(isGuest ? SAMPLE_DELETE_INFO : null);
  const [choices, setChoices] = useState<Record<string, string>>({});
  const [typed, setTyped] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [email] = useState(user?.email ?? '');

  const check = () => {
    if (isGuest) return;
    setProblem(null);
    deleteAccountInfo()
      .then(setInfo)
      .catch((error: unknown) => setProblem(error instanceof Error ? error.message : 'Please try again.'));
  };
  useEffect(check, [isGuest]);

  const locked = busy || step.name === 'done';
  useEffect(() => {
    navigation.setOptions({ gestureEnabled: !locked, headerBackVisible: !locked, headerLeft: locked ? () => null : undefined });
    if (!locked) return undefined;
    const back = BackHandler.addEventListener('hardwareBackPress', () => true);
    return () => back.remove();
  }, [locked, navigation]);

  const gyms = info?.gyms ?? [];
  const keep = () => navigation.goBack();
  const next = (index: number) =>
    setStep(index < gyms.length ? { name: 'gym', index, picking: false } : { name: 'confirm' });
  const choose = (gym: string, choice: string, index: number) => {
    setChoices((current) => ({ ...current, [gym]: choice }));
    next(index + 1);
  };

  const error = problem ? (
    <>
      <Banner message={problem} />
      <Spacer size="md" />
    </>
  ) : null;

  if (step.name === 'done') {
    return (
      <Screen scroll flushTop>
        <Text variant="hero">{isGuest ? 'That’s how it works' : 'Your account is deleted'}</Text>
        <Spacer size="sm" />
        <Text variant="body" muted>
          {isGuest
            ? 'This is the sample gym, so nothing was deleted.'
            : `We sent a confirmation to ${email}. Backup copies clear within 30 days.`}
        </Text>
        <Spacer size="xl" />
        <Button label="Done" onPress={() => (isGuest ? navigation.popToTop() : void signOut())} />
      </Screen>
    );
  }

  if (step.name === 'confirm') {
    const closing = gyms.filter((gym) => choices[gym.id] === 'close').map((gym) => gym.name);
    const handed = gyms.filter((gym) => choices[gym.id] && choices[gym.id] !== 'close');
    return (
      <Screen scroll keyboard flushTop>
        <Text variant="hero">Last step</Text>
        <Spacer size="sm" />
        <Text variant="body" muted>
          Your account will be deleted right away. You can’t undo this, and we can’t bring it back.
        </Text>
        {closing.length || handed.length ? <Spacer size="md" /> : null}
        {closing.map((name) => (
          <Text key={name} variant="subtitle">
            {name} closes for every student and coach.
          </Text>
        ))}
        {handed.map((gym) => (
          <Text key={gym.id} variant="subtitle">
            {gym.coaches.find((coach) => coach.id === choices[gym.id])?.name} becomes the owner of {gym.name}.
          </Text>
        ))}
        <Spacer size="lg" />
        {error}
        <Input
          label="Type DELETE to confirm"
          value={typed}
          onChangeText={setTyped}
          autoCapitalize="characters"
          autoCorrect={false}
          editable={!busy}
        />
        <Spacer size="lg" />
        <Button
          label="Delete forever"
          variant="danger"
          loading={busy}
          disabled={busy || typed.trim().toUpperCase() !== 'DELETE'}
          onPress={() => {
            if (isGuest) {
              setStep({ name: 'done' });
              return;
            }
            setBusy(true);
            setProblem(null);
            deleteAccount(choices)
              .then(() => setStep({ name: 'done' }))
              .catch((err: unknown) => setProblem(err instanceof Error ? err.message : 'Please try again.'))
              .finally(() => setBusy(false));
          }}
        />
        <Spacer size="sm" />
        <Button label="Cancel" variant="secondary" disabled={busy} onPress={keep} />
      </Screen>
    );
  }

  if (step.name === 'gym') {
    const gym = gyms[step.index];
    return (
      <Screen scroll flushTop>
        <Text variant="hero">You own {gym.name}</Text>
        <Spacer size="sm" />
        <Text variant="body" muted>
          {step.picking ? 'Who takes over?' : 'Before we delete your account, choose what happens to your gym.'}
        </Text>
        <Spacer size="lg" />
        {step.picking ? (
          <View style={styles.list}>
            {gym.coaches.map((coach) => (
              <Pressable
                key={coach.id}
                accessibilityRole="button"
                accessibilityLabel={`Hand the gym to ${coach.name}`}
                onPress={() => choose(gym.id, coach.id, step.index)}
              >
                <View style={[styles.row, { borderColor: colors.border, backgroundColor: colors.cardBackground }]}>
                  <Text variant="subtitle">{coach.name}</Text>
                </View>
              </Pressable>
            ))}
            <Button label="Back" variant="ghost" onPress={() => setStep({ ...step, picking: false })} />
          </View>
        ) : (
          <View style={styles.list}>
            <Card>
              <Text variant="subtitle">Hand it to another coach</Text>
              <Text variant="body" muted>
                {gym.coaches.length
                  ? 'They become the owner. Students and classes stay as they are.'
                  : 'You don’t have another coach yet. Invite one first if you want your gym to stay open.'}
              </Text>
              {gym.coaches.length ? (
                <>
                  <Spacer size="md" />
                  <Button label="Choose a coach" onPress={() => setStep({ ...step, picking: true })} />
                </>
              ) : null}
            </Card>
            <Card>
              <Text variant="subtitle">Close the gym</Text>
              <Text variant="body" muted>
                We email your {gym.students === 1 ? 'student' : `${gym.students} students`} and end your My Gi plan. The gym’s
                records are deleted after 90 days.
              </Text>
              <Spacer size="md" />
              <Button label="Close the gym and delete" variant="danger" onPress={() => choose(gym.id, 'close', step.index)} />
            </Card>
            <Button label="Keep my account" variant="secondary" onPress={keep} />
          </View>
        )}
      </Screen>
    );
  }

  return (
    <Screen scroll flushTop>
      <Text variant="hero">Delete your account?</Text>
      <Spacer size="lg" />
      {info?.my_gi_admin ? (
        <>
          <Banner message="You help run My Gi. Another My Gi admin has to remove that first." />
          <Spacer size="md" />
        </>
      ) : null}
      {error}
      <Card>
        <Text variant="subtitle">This deletes</Text>
        {['Your name, email and photo', 'Your access to the gym', 'Your student account in My Gi, if you use the same email'].map(
          (line) => (
            <Text key={line} variant="body">
              • {line}
            </Text>
          ),
        )}
        <Spacer size="md" />
        <Text variant="subtitle">Your gym keeps</Text>
        {['Classes you taught and belts you gave, marked “Former coach”', 'Notes about students, without your name'].map((line) => (
          <Text key={line} variant="body">
            • {line}
          </Text>
        ))}
      </Card>
      <Spacer size="md" />
      <Text variant="body" muted>
        Only leaving this gym? Ask the owner to remove you instead. Your account stays.
      </Text>
      <Spacer size="xl" />
      <Button label="Keep my account" onPress={keep} />
      <Spacer size="sm" />
      {problem ? (
        <Button label="Try again" variant="secondary" onPress={check} />
      ) : !info ? (
        <ActivityIndicator color={colors.goldAccent} />
      ) : info.my_gi_admin ? null : (
        <Button label="Continue to delete" variant="danger" onPress={() => next(0)} />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing.md },
  row: { minHeight: 64, borderWidth: 1, borderRadius: radii.lg, paddingHorizontal: spacing.md, justifyContent: 'center' },
});

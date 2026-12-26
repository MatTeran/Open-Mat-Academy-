import { Ionicons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect, useState } from 'react';
import { ActivityIndicator, BackHandler, StyleSheet, View } from 'react-native';

import { AuthScreen, Banner, Button, Input, Spacer, Text } from '../../components';
import { useAppTheme, useAuth } from '../../hooks';
import { fontFamilies, spacing } from '../../lib/theme';
import { deleteAccount, deleteAccountInfo } from '../../services/deleteAccount';
import type { ProfileStackParamList } from '../../types/navigation';

type Props = NativeStackScreenProps<ProfileStackParamList, 'DeleteAccount'>;

const DELETED = [
  'Your name, email and photo',
  'Your classes, check-ins and training log',
  'Your belt history and coach notes',
  'Kids you added to your account',
];

/** What goes, what the gym keeps, one last check, then done. The sample gym only pretends. */
export function DeleteAccountScreen({ navigation }: Props) {
  const { colors } = useAppTheme();
  const { user, isGuest, signOut } = useAuth();
  const [step, setStep] = useState<'explain' | 'confirm' | 'done'>('explain');
  const [blocked, setBlocked] = useState<string | null>(null);
  const [ready, setReady] = useState(isGuest);
  const [problem, setProblem] = useState<string | null>(null);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [email] = useState(user?.email ?? '');

  const check = () => {
    if (isGuest) return;
    setProblem(null);
    deleteAccountInfo()
      .then((info) => {
        if (info.my_gi_admin) {
          setBlocked('You help run My Gi. Another My Gi admin has to remove that first.');
        } else if (info.gyms.length > 0) {
          setBlocked(`You own ${info.gyms[0].name}. Delete your account in the My Gi Coach app, under More, so you can choose what happens to your gym.`);
        }
        setReady(true);
      })
      .catch((error: unknown) => setProblem(error instanceof Error ? error.message : 'Please try again.'));
  };
  useEffect(check, [isGuest]);

  // Once it's gone there's nothing to go back to.
  useEffect(() => {
    if (step !== 'done' && !busy) return undefined;
    navigation.setOptions({ gestureEnabled: false });
    const back = BackHandler.addEventListener('hardwareBackPress', () => true);
    return () => back.remove();
  }, [busy, navigation, step]);

  if (step === 'done') {
    return (
      <AuthScreen
        title={isGuest ? 'That’s how it works' : 'Your account is deleted'}
        subtitle={
          isGuest
            ? 'This is the sample gym, so nothing was deleted.'
            : `We sent a confirmation to ${email}. Backup copies clear within 30 days.`
        }
        footer={<Button label="Done" onPress={() => (isGuest ? navigation.popToTop() : void signOut())} />}
      >
        {isGuest ? null : (
          <Text variant="body">Thanks for training with us. You can join again any time with a new account.</Text>
        )}
      </AuthScreen>
    );
  }

  if (step === 'confirm') {
    const right = typed.trim().toUpperCase() === 'DELETE';
    return (
      <AuthScreen
        title="Last step"
        subtitle="Your account will be deleted right away. You can’t undo this, and we can’t bring it back."
        onBack={busy ? undefined : () => setStep('explain')}
        footer={
          <View>
            <Button
              label="Delete forever"
              variant="danger"
              loading={busy}
              disabled={!right || busy}
              onPress={() => {
                if (isGuest) {
                  setStep('done');
                  return;
                }
                setBusy(true);
                setProblem(null);
                deleteAccount()
                  .then(() => setStep('done'))
                  .catch((error: unknown) => setProblem(error instanceof Error ? error.message : 'Please try again.'))
                  .finally(() => setBusy(false));
              }}
            />
            <Spacer size="sm" />
            <Button label="Cancel" variant="secondary" disabled={busy} onPress={() => navigation.goBack()} />
          </View>
        }
      >
        {problem ? (
          <>
            <Banner message={problem} />
            <Spacer size="md" />
          </>
        ) : null}
        <Input
          label="Type DELETE to confirm"
          value={typed}
          onChangeText={setTyped}
          autoCapitalize="characters"
          autoCorrect={false}
          editable={!busy}
        />
      </AuthScreen>
    );
  }

  return (
    <AuthScreen
      title="Delete your account?"
      subtitle="Here’s what happens."
      onBack={() => navigation.goBack()}
      footer={
        <View>
          <Button label="Keep my account" onPress={() => navigation.goBack()} />
          <Spacer size="sm" />
          {problem ? (
            <Button label="Try again" variant="secondary" onPress={check} />
          ) : blocked ? null : ready ? (
            <Button label="Continue to delete" variant="danger" onPress={() => setStep('confirm')} />
          ) : (
            <ActivityIndicator color={colors.goldAccent} />
          )}
        </View>
      }
    >
      {problem ?? blocked ? (
        <>
          <Banner message={problem ?? blocked ?? ''} />
          <Spacer size="md" />
        </>
      ) : null}
      <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.secondaryBackground }]}>
        <Text style={[styles.title, { color: colors.text }]}>This deletes</Text>
        {DELETED.map((line) => (
          <View key={line} style={styles.line}>
            <Ionicons name="close" size={20} color={colors.error} />
            <Text variant="body" style={styles.flex}>
              {line}
            </Text>
          </View>
        ))}
        <Text style={[styles.title, styles.next, { color: colors.text }]}>Your gym keeps</Text>
        <View style={styles.line}>
          <Ionicons name="checkmark" size={20} color={colors.secondaryText} />
          <Text variant="body" style={styles.flex}>
            Class head counts, without your name
          </Text>
        </View>
      </View>
      <Spacer size="md" />
      <Text variant="body" style={styles.strong}>
        This doesn’t stop your gym dues.
      </Text>
      <Text variant="bodyMuted">Talk to your gym to cancel your membership.</Text>
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 18, padding: spacing.lg, gap: spacing.sm },
  title: { fontFamily: fontFamilies.semibold, fontSize: 19, lineHeight: 25 },
  next: { marginTop: spacing.sm },
  line: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start' },
  flex: { flex: 1 },
  strong: { fontFamily: fontFamilies.semibold },
});

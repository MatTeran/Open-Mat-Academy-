import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, AppState, StyleSheet, View } from 'react-native';

import { AuthScreen, Banner, Button, ChoiceField, Input, Screen, Spacer, Text } from '../../components';
import { useAppTheme } from '../../hooks';
import { radii, spacing } from '../../lib/theme';
import {
  askParent,
  clearParentRequest,
  parentStatus,
  savedParentRequest,
  type ParentRequest,
} from '../../services/parentPermission';
import type { AgeAnswer } from '../../types';
import { getEmailError } from '../../utils';
import { ageGroupFor, birthYears, MONTHS } from '../../utils/age';

interface AgeGateProps {
  onDone: (age: AgeAnswer) => void | Promise<void>;
  exitLabel: string;
  onExit: () => void;
  onBack?: () => void;
}

type Step = 'loading' | 'ask' | 'parent' | 'waiting' | 'child';

const CHECK_EVERY_MS = 5000;

/**
 * "When were you born?" Adults go straight on. Teens need a parent's yes by
 * email. Under 13s are told how a parent can add them. The birthday itself is
 * never saved or sent.
 */
export function AgeGate({ onDone, exitLabel, onExit, onBack }: AgeGateProps) {
  const { colors } = useAppTheme();
  const [step, setStep] = useState<Step>('loading');
  const [month, setMonth] = useState<number | null>(null);
  const [year, setYear] = useState<number | null>(null);
  const [email, setEmail] = useState('');
  const [request, setRequest] = useState<ParentRequest | null>(null);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const months = useMemo(() => MONTHS.map((label, index) => ({ label, value: index + 1 })), []);
  const years = useMemo(() => birthYears().map((value) => ({ label: String(value), value })), []);

  // A teen who closed the app comes back to where they left off.
  useEffect(() => {
    let mounted = true;
    void savedParentRequest().then((saved) => {
      if (!mounted) return;
      setRequest(saved);
      setStep(saved ? 'waiting' : 'ask');
    });
    return () => {
      mounted = false;
    };
  }, []);

  const finish = useCallback(
    async (age: AgeAnswer) => {
      setBusy(true);
      setError(null);
      try {
        await onDone(age);
      } catch {
        setError('That didn’t save. Please try again.');
      } finally {
        setBusy(false);
      }
    },
    [onDone],
  );

  const check = useCallback(async () => {
    if (!request) return;
    let status;
    try {
      status = await parentStatus(request.secret);
    } catch {
      return; // Offline: the next check will catch up.
    }
    if (status === 'approved') {
      await finish({ ageGroup: 'teen', parentPermission: request.secret });
    } else if (status === 'expired') {
      await clearParentRequest();
      setRequest(null);
      setEmail(request.email);
      setError('That link has expired. Send your parent a new one.');
      setStep('parent');
    }
  }, [finish, request]);

  // One check at a time, and straight away when they come back to the app.
  useEffect(() => {
    if (step !== 'waiting') return undefined;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const loop = async () => {
      await check();
      if (!stopped) timer = setTimeout(() => void loop(), CHECK_EVERY_MS);
    };
    void loop();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void check();
    });
    return () => {
      stopped = true;
      clearTimeout(timer);
      subscription.remove();
    };
  }, [check, step]);

  const send = async (address: string, again = false) => {
    setTried(true);
    setError(null);
    setNotice(null);
    if (getEmailError(address)) return;
    setBusy(true);
    try {
      setRequest(await askParent(address));
      setStep('waiting');
      if (again) setNotice('Sent. Only the newest link is needed.');
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const problem = error ? (
    <>
      <Banner message={error} />
      <Spacer size="md" />
    </>
  ) : null;

  if (step === 'loading') {
    return (
      <Screen contentStyle={styles.loading}>
        <ActivityIndicator color={colors.goldAccent} />
      </Screen>
    );
  }

  if (step === 'child') {
    return (
      <AuthScreen
        title="A parent can add you"
        onBack={() => setStep('ask')}
        subtitle="You’re not old enough for your own account yet, but you can still be on My Gi."
        footer={
          <View>
            <Button
              label="A parent is here now"
              onPress={() => {
                setMonth(null);
                setYear(null);
                setTried(false);
                setStep('ask');
              }}
            />
            <Button label={exitLabel} variant="ghost" onPress={onExit} />
          </View>
        }
      >
        {[
          'Ask a parent to make their own My Gi account.',
          'They pick “I’m a parent” or “We train as a family”, then type your name.',
          'They can book your classes and follow your belts.',
        ].map((line, index) => (
          <View key={line} style={styles.step}>
            <Text variant="body" gold>
              {index + 1}.
            </Text>
            <Text variant="body" style={styles.stepText}>
              {line}
            </Text>
          </View>
        ))}
      </AuthScreen>
    );
  }

  if (step === 'parent') {
    return (
      <AuthScreen
        title="Get a parent’s OK"
        subtitle="You need a parent or guardian’s permission to use My Gi. Hand them your phone for this part."
        onBack={() => {
          setError(null);
          setTried(false);
          setStep('ask');
        }}
        footer={<Button label="Send the link" loading={busy} onPress={() => void send(email)} />}
      >
        {problem}
        <View style={[styles.card, { backgroundColor: colors.secondaryBackground, borderColor: colors.border }]}>
          <Text variant="body">For the parent or guardian</Text>
          <Input
            label="Your email"
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            value={email}
            onChangeText={setEmail}
            error={tried ? getEmailError(email) : null}
            placeholder="parent@email.com"
            editable={!busy}
            returnKeyType="send"
            onSubmitEditing={() => void send(email)}
            style={{ backgroundColor: colors.primaryBackground }}
          />
          <Text variant="bodyMuted">We’ll email you a link. The account starts working once you say yes.</Text>
        </View>
      </AuthScreen>
    );
  }

  if (step === 'waiting' && request) {
    return (
      <AuthScreen
        title="Waiting for their OK"
        subtitle={`We emailed ${request.email}. Once they say yes, you can finish making your account.`}
        footer={
          <View>
            <Button
              label="Send it again"
              variant="secondary"
              loading={busy}
              onPress={() => void send(request.email, true)}
            />
            <Button
              label="Use a different email"
              variant="ghost"
              disabled={busy}
              onPress={() => {
                void clearParentRequest();
                setRequest(null);
                setEmail('');
                setTried(false);
                setError(null);
                setNotice(null);
                setStep('parent');
              }}
            />
            <Button label={exitLabel} variant="ghost" disabled={busy} onPress={onExit} />
          </View>
        }
      >
        {problem}
        {notice ? (
          <>
            <Banner tone="success" message={notice} />
            <Spacer size="md" />
          </>
        ) : null}
        <Text variant="bodyMuted">
          Nothing there? Ask them to check their Promotions and spam folders. This screen moves on by itself.
        </Text>
      </AuthScreen>
    );
  }

  const unanswered = month === null || year === null;
  return (
    <AuthScreen
      title="When were you born?"
      subtitle="We ask everyone before they make an account."
      onBack={onBack}
      footer={
        <View>
          <Button
            label="Continue"
            loading={busy}
            onPress={() => {
              setTried(true);
              if (month === null || year === null) return;
              const group = ageGroupFor(month, year);
              setTried(false);
              setError(null);
              if (group === 'adult') void finish({ ageGroup: 'adult' });
              else setStep(group === 'teen' ? 'parent' : 'child');
            }}
          />
          <Button label={exitLabel} variant="ghost" disabled={busy} onPress={onExit} />
        </View>
      }
    >
      {problem}
      <View style={styles.fields}>
        <ChoiceField
          label="Month"
          placeholder="Choose"
          options={months}
          value={month}
          onChange={setMonth}
          error={tried && month === null}
        />
        <ChoiceField
          label="Year"
          placeholder="Choose"
          options={years}
          value={year}
          onChange={setYear}
          error={tried && year === null}
        />
      </View>
      <Spacer size="md" />
      {tried && unanswered ? (
        <Text variant="body" accessibilityLiveRegion="polite" style={{ color: colors.error }}>
          Choose a month and a year.
        </Text>
      ) : null}
      <Text variant="bodyMuted">We don’t keep your birthday. We only save whether you’re an adult or a teen.</Text>
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  fields: { flexDirection: 'row', gap: spacing.sm },
  card: { borderWidth: 1, borderRadius: radii.lg, padding: spacing.lg, gap: spacing.md },
  step: { flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.md },
  stepText: { flex: 1 },
});

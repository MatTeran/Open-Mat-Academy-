import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AuthScreen, Banner, Button, CODE_LENGTH, CodeField, Spacer, Text } from '../../components';
import { useAppTheme } from '../../hooks';
import { fontFamilies, spacing } from '../../lib/theme';

interface CodeStepProps {
  email: string;
  /** Signing in: there may be no account, so offer to make one. */
  onMakeAccount?: () => void;
  onBack: () => void;
  onResend: () => Promise<void>;
  onVerify: (code: string) => Promise<void>;
}

/** The email service sends one code a minute to each person. */
const RESEND_SECONDS = 60;

export function CodeStep({ email, onMakeAccount, onBack, onResend, onVerify }: CodeStepProps) {
  const { colors } = useAppTheme();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [wait, setWait] = useState(RESEND_SECONDS);

  useEffect(() => {
    if (wait <= 0) return undefined;
    const timer = setTimeout(() => setWait((value) => value - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  const verify = async (value: string) => {
    if (busy) return;
    if (value.length < CODE_LENGTH) {
      setError('Type all 6 numbers.');
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await onVerify(value);
      // The app moves on by itself once they're signed in.
    } catch (problem) {
      setCode('');
      setError(problem instanceof Error ? problem.message : 'That didn’t work. Please try again.');
      setBusy(false);
    }
  };

  const resend = async () => {
    setSending(true);
    setError(null);
    setNotice(null);
    try {
      await onResend();
      setCode('');
      setWait(RESEND_SECONDS);
      setNotice('Sent. Use the numbers in the newest email.');
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'That didn’t send. Please try again.');
    } finally {
      setSending(false);
    }
  };

  return (
    <AuthScreen
      title="Type the code"
      subtitle={onMakeAccount ? 'If you have an account, 6 numbers are on the way to' : 'We sent 6 numbers to'}
      onBack={onBack}
      footer={
        <View>
          {onMakeAccount ? (
            <>
              <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.secondaryBackground }]}>
                <Text style={[styles.newHere, { color: colors.text }]}>New to My Gi?</Text>
                <Text variant="bodyMuted">You need an account before we can send a code.</Text>
                <Button label="Make an account" variant="secondary" disabled={busy} onPress={onMakeAccount} />
              </View>
              <Spacer size="md" />
            </>
          ) : null}
          <Button label="Continue" loading={busy} onPress={() => void verify(code)} />
        </View>
      }
    >
      <View style={[styles.card, styles.email, { borderColor: colors.border, backgroundColor: colors.secondaryBackground }]}>
        <Text style={[styles.address, { color: colors.text }]}>{email}</Text>
        <Button label="Wrong email? Fix it" variant="secondary" disabled={busy} onPress={onBack} />
      </View>
      {error ? (
        <>
          <Banner message={error} />
          <Spacer size="md" />
        </>
      ) : null}
      {notice ? (
        <>
          <Banner tone="success" message={notice} />
          <Spacer size="md" />
        </>
      ) : null}
      <CodeField
        value={code}
        error={Boolean(error)}
        disabled={busy}
        onChange={(next) => {
          setCode(next);
          setError(null);
          if (next.length === CODE_LENGTH) void verify(next);
        }}
      />
      <Spacer size="md" />
      <Text variant="bodyMuted">Not there? Check the email above for typos, then look in Promotions and spam.</Text>
      <Spacer size="lg" />
      <View>
        <Button
          label={wait > 0 ? `Send a new code in ${wait}s` : 'Send a new code'}
          variant="secondary"
          loading={sending}
          disabled={busy || wait > 0}
          onPress={() => void resend()}
        />
      </View>
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 18, padding: spacing.lg, gap: spacing.md },
  email: { marginBottom: spacing.lg },
  address: { fontFamily: fontFamilies.semibold, fontSize: 21, lineHeight: 28 },
  newHere: { fontFamily: fontFamilies.semibold, fontSize: 19, lineHeight: 25 },
});

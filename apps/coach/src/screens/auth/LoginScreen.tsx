import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  Banner,
  Button,
  CODE_LENGTH,
  CodeField,
  Input,
  Screen,
  Spacer,
  Text,
  useAuth,
  spacing,
} from '@openmat/shared';

import type { AuthStackParamList } from '../../navigation/types';

type Props = NativeStackScreenProps<AuthStackParamList, 'Login'>;

/** The email service sends one code a minute to each person. */
const RESEND_SECONDS = 60;

export function LoginScreen(_props: Props) {
  const { signIn, continueAsGuest, sendCode, verifyCode } = useAuth();
  const [usePassword, setUsePassword] = useState(false);
  const [codeSent, setCodeSent] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [wait, setWait] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [guestLoading, setGuestLoading] = useState(false);

  useEffect(() => {
    if (wait <= 0) return undefined;
    const timer = setTimeout(() => setWait((value) => value - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  const run = async (action: () => Promise<void>) => {
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      await action();
    } catch (err) {
      setCode('');
      setError(err instanceof Error ? err.message : 'That didn’t work. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const send = () =>
    run(async () => {
      await sendCode(email);
      setCode('');
      setWait(RESEND_SECONDS);
      if (codeSent) setNotice('Sent. Use the numbers in the newest email.');
      setCodeSent(true);
    });

  const verify = (value: string) => {
    if (value.length < CODE_LENGTH) {
      setError('Type all 6 numbers.');
      return;
    }
    void run(() => verifyCode(email, value));
  };

  const onGuest = async () => {
    setError(null);
    setGuestLoading(true);
    try {
      await continueAsGuest();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to continue.');
    } finally {
      setGuestLoading(false);
    }
  };

  const messages = (
    <>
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
    </>
  );

  if (codeSent) {
    const back = () => {
      setCodeSent(false);
      setCode('');
      setError(null);
      setNotice(null);
    };
    return (
      <Screen scroll keyboard>
        <Button label="Back" variant="ghost" fullWidth={false} style={styles.back} onPress={back} />
        <Spacer size="md" />
        <Text variant="hero">Type the code</Text>
        <Spacer size="sm" />
        <Text variant="body" muted>
          If {email.trim()} belongs to a coach, we just sent it 6 numbers.
        </Text>
        <Spacer size="lg" />
        {messages}
        <CodeField
          value={code}
          error={Boolean(error)}
          disabled={loading}
          onChange={(next) => {
            setCode(next);
            setError(null);
            if (next.length === CODE_LENGTH) verify(next);
          }}
        />
        <Spacer size="md" />
        <Text variant="body" muted>
          Not there? Check your Promotions and spam folders.
        </Text>
        <Spacer size="lg" />
        <Button label="Continue" loading={loading} onPress={() => verify(code)} />
        <Spacer size="sm" />
        <Button label="Wrong email? Fix it" variant="secondary" disabled={loading} onPress={back} />
        <Spacer size="sm" />
        <Button
          label={wait > 0 ? `Send a new code in ${wait}s` : 'Send a new code'}
          variant="secondary"
          disabled={loading || wait > 0}
          onPress={() => void send()}
        />
      </Screen>
    );
  }

  return (
    <Screen scroll keyboard>
      <View style={styles.hero}>
        <Text variant="brand" gold>
          MY GI
        </Text>
        <Text variant="hero">Coach</Text>
        <Text variant="body" muted>
          Sign in to run your gym.
        </Text>
      </View>

      <Spacer size="xl" />
      {messages}
      <Input
        label="Email"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        keyboardType="email-address"
        value={email}
        onChangeText={setEmail}
        placeholder="coach@yourgym.com"
      />
      {usePassword ? (
        <>
          <Spacer size="md" />
          <Input
            label="Password"
            secureTextEntry
            value={password}
            onChangeText={setPassword}
            placeholder="Your password"
          />
        </>
      ) : null}
      <Spacer size="lg" />
      {usePassword ? (
        <Button
          label="Sign in"
          loading={loading}
          onPress={() => void run(() => signIn({ email, password }))}
          disabled={!email || !password}
        />
      ) : (
        <Button
          label="Email me a code"
          loading={loading}
          onPress={() => void send()}
          disabled={!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())}
        />
      )}
      <Spacer size="sm" />
      <Button
        label={usePassword ? 'Email me a code instead' : 'Use my password'}
        variant="ghost"
        onPress={() => {
          setError(null);
          setUsePassword((value) => !value);
        }}
      />
      <Spacer size="sm" />
      <Button
        label="Look around with a sample gym"
        variant="secondary"
        loading={guestLoading}
        onPress={() => void onGuest()}
      />
      <Spacer size="xs" />
      <Text variant="caption" muted style={styles.hint}>
        The sample gym isn’t real. Sign in to run your own.
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: {
    marginTop: spacing.xl,
    gap: spacing.sm,
  },
  back: {
    alignSelf: 'flex-start',
  },
  hint: {
    textAlign: 'center',
  },
});

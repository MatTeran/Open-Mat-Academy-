import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  Banner,
  Button,
  Input,
  Screen,
  Spacer,
  Text,
  useAuth,
  spacing,
} from '@openmat/shared';

import type { AuthStackParamList } from '../../navigation/types';

type Props = NativeStackScreenProps<AuthStackParamList, 'Login'>;

export function LoginScreen(_props: Props) {
  const { signIn, continueAsGuest, sendSignInLink } = useAuth();
  const [usePassword, setUsePassword] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [guestLoading, setGuestLoading] = useState(false);

  const onSubmit = async () => {
    setError(null);
    setLoading(true);
    try {
      await signIn({ email, password });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setLoading(false);
    }
  };

  const onSendLink = async () => {
    setError(null);
    setLoading(true);
    try {
      await sendSignInLink(email);
      setSentTo(email.trim());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'We couldn’t send the email. Please try again.');
    } finally {
      setLoading(false);
    }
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

  return (
    <Screen scroll keyboard>
      <View style={styles.hero}>
        <Text variant="brand" gold>
          MY GI
        </Text>
        <Text variant="hero">Coach</Text>
        <Text variant="body" muted>
          Calm operations for your academy floor.
        </Text>
      </View>

      <Spacer size="xl" />

      {error ? (
        <>
          <Banner message={error} />
          <Spacer size="md" />
        </>
      ) : null}

      {sentTo ? (
        <View style={styles.sent}>
          <Text variant="title">Check your email</Text>
          <Text variant="body" muted>
            If {sentTo} belongs to a coach, we just sent a sign-in link. Open it on this phone and it brings you right
            back here, signed in.
          </Text>
          <Text variant="caption" muted>
            Can’t find it? Check your spam or junk folder.
          </Text>
          <Button label="Use a different email" variant="secondary" onPress={() => setSentTo(null)} />
        </View>
      ) : (
        <>
          <Input
            label="Email"
            autoCapitalize="none"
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
            <Button label="Sign In" loading={loading} onPress={onSubmit} disabled={!email || !password} />
          ) : (
            <Button
              label="Email me a sign-in link"
              loading={loading}
              onPress={onSendLink}
              disabled={!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())}
            />
          )}
          <Spacer size="sm" />
          <Button
            label={usePassword ? 'Email me a link instead' : 'Use my password'}
            variant="ghost"
            onPress={() => {
              setError(null);
              setUsePassword((value) => !value);
            }}
          />
        </>
      )}
      <Spacer size="sm" />
      <Button
        label="Look around with a sample gym"
        variant="secondary"
        loading={guestLoading}
        onPress={onGuest}
      />
      <Spacer size="xs" />
      <Text variant="caption" muted style={styles.hint}>
        Sign in to run your own gym. The sample gym isn’t real.
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: {
    marginTop: spacing.xl,
    gap: spacing.sm,
  },
  sent: {
    gap: spacing.md,
  },
  hint: {
    textAlign: 'center',
  },
});

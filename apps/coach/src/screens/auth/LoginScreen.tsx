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
  const { signIn, continueAsGuest } = useAuth();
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

      <Input
        label="Email"
        autoCapitalize="none"
        keyboardType="email-address"
        value={email}
        onChangeText={setEmail}
        placeholder="coach@yourgym.com"
      />
      <Spacer size="md" />
      <Input
        label="Password"
        secureTextEntry
        value={password}
        onChangeText={setPassword}
        placeholder="Your password"
      />
      <Spacer size="lg" />
      <Button
        label="Sign In"
        loading={loading}
        onPress={onSubmit}
        disabled={!email || !password}
      />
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
  hint: {
    textAlign: 'center',
  },
});

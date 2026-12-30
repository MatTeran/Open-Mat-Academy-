import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AuthScreen, Banner, Button, Input, Spacer, Text } from '../../components';
import { useAuth } from '../../hooks';
import { APP_NAME } from '../../lib/constants';
import { spacing } from '../../lib/theme';
import type { AuthStackParamList } from '../../types';
import { getAuthErrorMessage, getEmailError, getPasswordError } from '../../utils';
import { CodeStep } from './CodeStep';

type Props = NativeStackScreenProps<AuthStackParamList, 'Login'>;

export function LoginScreen({ navigation }: Props) {
  const { signIn, sendCode, verifyCode, continueAsGuest } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [usePassword, setUsePassword] = useState(false);
  const [codeSent, setCodeSent] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [guestLoading, setGuestLoading] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const emailError = submitted ? getEmailError(email) : null;
  const passwordError = submitted && usePassword ? getPasswordError(password) : null;
  const busy = loading || guestLoading;

  if (codeSent) {
    return (
      <CodeStep
        email={email.trim()}
        onMakeAccount={() => {
          setCodeSent(false);
          navigation.navigate('Register', { email: email.trim() });
        }}
        onBack={() => setCodeSent(false)}
        onResend={() => sendCode(email)}
        onVerify={(code) => verifyCode(email, code)}
      />
    );
  }

  const submit = async () => {
    setSubmitted(true);
    setFormError(null);
    if (getEmailError(email) || (usePassword && getPasswordError(password))) {
      return;
    }
    setLoading(true);
    try {
      if (usePassword) {
        await signIn({ email, password });
      } else {
        await sendCode(email);
        setCodeSent(true);
      }
    } catch (error) {
      setFormError(usePassword ? getAuthErrorMessage(error) : error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleGuest = async () => {
    setFormError(null);
    setGuestLoading(true);
    try {
      await continueAsGuest();
    } catch (error) {
      setFormError(getAuthErrorMessage(error));
    } finally {
      setGuestLoading(false);
    }
  };

  return (
    <AuthScreen
      title={APP_NAME.toUpperCase()}
      subtitle="Sign in to your gym."
      brand
      footer={
        <View>
          <Button
            label={usePassword ? 'Sign in' : 'Email me a code'}
            loading={loading}
            disabled={busy}
            onPress={() => void submit()}
          />
          <Spacer size="sm" />
          <Button
            label="New here? Make an account"
            variant="secondary"
            disabled={busy}
            onPress={() => navigation.navigate('Register')}
          />
          <Spacer size="sm" />
          <Button
            label="Look around with a sample gym"
            variant="ghost"
            loading={guestLoading}
            disabled={busy}
            onPress={() => {
              void handleGuest();
            }}
            accessibilityHint="Opens My Gi with sample data. Nothing you do is saved to a real gym."
          />
          <Button
            label={usePassword ? 'Email me a code instead' : 'Use my password'}
            variant="ghost"
            disabled={busy}
            onPress={() => {
              setFormError(null);
              setSubmitted(false);
              setUsePassword((value) => !value);
            }}
          />
        </View>
      }
    >
      {formError ? (
        <>
          <Banner message={formError} />
          <Spacer size="md" />
        </>
      ) : null}

      <View style={styles.form}>
        <Input
          label="Email"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
          keyboardType="email-address"
          textContentType="emailAddress"
          value={email}
          onChangeText={setEmail}
          error={emailError}
          placeholder="you@email.com"
          editable={!busy}
          returnKeyType={usePassword ? 'next' : 'send'}
          onSubmitEditing={() => !usePassword && void submit()}
        />
        {usePassword ? (
          <>
            <Spacer size="md" />
            <Input
              label="Password"
              secureTextEntry
              autoComplete="password"
              textContentType="password"
              value={password}
              onChangeText={setPassword}
              error={passwordError}
              placeholder="Your password"
              editable={!busy}
              returnKeyType="done"
              onSubmitEditing={() => void submit()}
            />
          </>
        ) : (
          <>
            <Spacer size="sm" />
            <Text variant="bodyMuted">We’ll send you 6 numbers to type in. No password needed.</Text>
          </>
        )}
      </View>
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  form: {
    marginBottom: spacing.md,
  },
});

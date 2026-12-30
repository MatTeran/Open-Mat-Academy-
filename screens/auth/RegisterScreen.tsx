import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AuthScreen, Banner, Button, Input, Spacer } from '../../components';
import { useAuth } from '../../hooks';
import { spacing } from '../../lib/theme';
import { clearParentRequest } from '../../services/parentPermission';
import type { AgeAnswer, AuthStackParamList } from '../../types';
import { getEmailError, getNameError } from '../../utils';
import { AgeGate } from './AgeGate';
import { CodeStep } from './CodeStep';

type Props = NativeStackScreenProps<AuthStackParamList, 'Register'>;

/** Age, then name and email, then a code from that email. No password. */
export function RegisterScreen({ navigation, route }: Props) {
  const { sendCode, verifyCode } = useAuth();
  const [age, setAge] = useState<AgeAnswer | null>(null);
  const [fullName, setFullName] = useState('');
  const typed = route.params?.email;
  const [email, setEmail] = useState(typed ?? '');
  // Coming from the sign-in screen brings the email along.
  useEffect(() => {
    if (typed) setEmail(typed);
  }, [typed]);
  const [codeSent, setCodeSent] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const toSignIn = () => navigation.navigate('Login');

  // Everyone answers this before making an account.
  if (!age) {
    return <AgeGate onDone={setAge} onBack={toSignIn} exitLabel="I already have an account" onExit={toSignIn} />;
  }

  const profile = { fullName, age };

  if (codeSent) {
    return (
      <CodeStep
        email={email.trim()}
        onBack={() => setCodeSent(false)}
        onResend={() => sendCode(email, profile)}
        onVerify={async (code) => {
          await verifyCode(email, code, profile);
          await clearParentRequest();
        }}
      />
    );
  }

  const send = async () => {
    setSubmitted(true);
    setFormError(null);
    if (getNameError(fullName) || getEmailError(email)) {
      return;
    }
    setLoading(true);
    try {
      await sendCode(email, profile);
      setCodeSent(true);
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthScreen
      title="Make your account"
      subtitle="No password to make up or remember."
      onBack={() => (age.ageGroup === 'teen' ? toSignIn() : setAge(null))}
      footer={
        <View>
          <Button label="Email me a code" loading={loading} onPress={() => void send()} />
          <Spacer size="sm" />
          <Button label="I already have an account" variant="ghost" disabled={loading} onPress={toSignIn} />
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
          label="Your name"
          autoCapitalize="words"
          autoComplete="name"
          textContentType="name"
          value={fullName}
          onChangeText={setFullName}
          error={submitted ? getNameError(fullName) : null}
          placeholder="First and last name"
          editable={!loading}
          returnKeyType="next"
        />
        <Spacer size="md" />
        <Input
          label="Your email"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
          keyboardType="email-address"
          textContentType="emailAddress"
          value={email}
          onChangeText={setEmail}
          error={submitted ? getEmailError(email) : null}
          placeholder="you@email.com"
          editable={!loading}
          returnKeyType="send"
          onSubmitEditing={() => void send()}
        />
      </View>
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  form: {
    marginBottom: spacing.md,
  },
});

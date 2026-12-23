import * as Linking from 'expo-linking';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, View } from 'react-native';

import { parseSignInLink, spacing, Text, useAppTheme, useAuth } from '@openmat/shared';

/** Finishes emailed sign-in links, whether the app was closed or already open. */
export function SignInLinkHandler() {
  const { colors } = useAppTheme();
  const { finishSignInLink, isAuthenticated, isGuest, isLoading } = useAuth();
  const [waiting, setWaiting] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const used = useRef(new Set<string>());

  useEffect(() => {
    const receive = (url: string | null) => {
      const token = parseSignInLink(url);
      if (token && !used.current.has(token)) {
        used.current.add(token);
        setWaiting(token);
      }
    };
    Linking.getInitialURL().then(receive).catch(() => undefined);
    const subscription = Linking.addEventListener('url', ({ url }) => receive(url));
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    // Wait for the saved sign-in to load, so it can't overwrite the new one.
    if (!waiting || isLoading) {
      return;
    }
    setWaiting(null);
    if (isAuthenticated && !isGuest) {
      return; // Already signed in.
    }
    setWorking(true);
    finishSignInLink(waiting)
      .catch((error: unknown) => {
        Alert.alert(
          'Couldn’t sign you in',
          error instanceof Error ? error.message : 'Send yourself a new link and try again.',
        );
      })
      .finally(() => setWorking(false));
  }, [finishSignInLink, isAuthenticated, isGuest, isLoading, waiting]);

  if (!working) {
    return null;
  }
  return (
    <View style={[StyleSheet.absoluteFill, styles.cover, { backgroundColor: colors.primaryBackground }]}>
      <ActivityIndicator color={colors.goldAccent} />
      <Text variant="body">Signing you in…</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  cover: { alignItems: 'center', justifyContent: 'center', gap: spacing.md },
});

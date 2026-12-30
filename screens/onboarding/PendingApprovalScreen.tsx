import { useEffect, useState } from 'react';
import { AppState, StyleSheet, View } from 'react-native';

import { AuthScreen, Banner, Button, GymHeader, Input, Screen, Spacer, Text, WeekList } from '../../components';
import { useAuth } from '../../hooks';
import { useMembership } from '../../lib/providers/MembershipProvider';
import { useAppTheme } from '../../lib/providers/ThemeProvider';
import { fontFamilies, spacing } from '../../lib/theme';
import { fetchGymWeek, type GymWeekClass } from '../../services/supabase/liveData';

const CHECK_EVERY_MS = 15_000;

/**
 * Shown while the gym hasn't let them in yet. Says so plainly, lets them look
 * around, and moves on by itself. Also covers memberships that couldn't be
 * loaded (gate === 'error').
 */
export function PendingApprovalScreen() {
  const { colors } = useAppTheme();
  const { signOut, user } = useAuth();
  const { gate, pendingMembership, refresh, checkApproval, join, look } = useMembership();
  const [checking, setChecking] = useState(false);
  const [week, setWeek] = useState<GymWeekClass[] | null>(null);
  const [code, setCode] = useState('');
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isError = gate === 'error';
  const academyId = pendingMembership?.academyId;
  // A coach meets teens who join on their own, so a code wouldn't help them.
  const canUseCode = user?.ageGroup !== 'teen';

  useEffect(() => {
    if (isError) return undefined;
    const timer = setInterval(() => void checkApproval(), CHECK_EVERY_MS);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void checkApproval();
    });
    return () => {
      clearInterval(timer);
      subscription.remove();
    };
  }, [checkApproval, isError]);

  useEffect(() => {
    let mounted = true;
    if (academyId) {
      fetchGymWeek(academyId)
        .then((next) => mounted && setWeek(next))
        .catch(() => undefined);
    }
    return () => {
      mounted = false;
    };
  }, [academyId]);

  if (isError) {
    return (
      <AuthScreen
        title="Can’t reach My Gi"
        subtitle="We couldn’t load your gym. Check your connection and try again."
        footer={
          <View>
            <Button
              label="Try again"
              loading={checking}
              onPress={() => {
                setChecking(true);
                void refresh().finally(() => setChecking(false));
              }}
            />
            <Spacer size="sm" />
            <Button label="Sign out" variant="ghost" disabled={checking} onPress={() => void signOut()} />
          </View>
        }
      >
        <Banner tone="info" message="Your account is fine. This is usually a connection problem." />
      </AuthScreen>
    );
  }

  const joinWithCode = async () => {
    setJoining(true);
    setError(null);
    try {
      await join({ joinCode: code });
      // The app moves on by itself.
    } catch {
      setError('That code didn’t work. Check it with the front desk and try again.');
      setJoining(false);
    }
  };

  return (
    <Screen scroll flushTop padded={false} keyboard>
      <GymHeader look={look ?? { name: pendingMembership?.academyName ?? 'Your gym', place: null, logoUrl: null, bannerUrl: null }} />
      <View style={styles.body}>
        <View style={[styles.card, { borderColor: colors.goldAccent, backgroundColor: colors.goldTintSurface }]}>
          <Text accessibilityRole="header" style={[styles.heading, { color: colors.text }]}>
            Waiting for your gym to say yes
          </Text>
          <Text variant="body">You can book as soon as a coach lets you in. This screen moves on by itself.</Text>
        </View>

        {canUseCode ? (
          <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.secondaryBackground }]}>
            <Text style={[styles.heading, { color: colors.text }]}>Don’t want to wait?</Text>
            <Text variant="body">Ask the front desk for the gym’s code. It lets you straight in.</Text>
            {error ? <Banner message={error} /> : null}
            <Input
              label="Gym code"
              placeholder="6 letters and numbers"
              value={code}
              onChangeText={(text) => {
                setCode(text.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12));
                setError(null);
              }}
              autoCapitalize="characters"
              autoCorrect={false}
              editable={!joining}
              returnKeyType="go"
              onSubmitEditing={() => code.length >= 4 && void joinWithCode()}
            />
            <Button label="Use this code" loading={joining} disabled={code.length < 4} onPress={() => void joinWithCode()} />
          </View>
        ) : null}

        {week ? (
          <View>
            <Text style={[styles.heading, { color: colors.text }]}>This week’s classes</Text>
            <Spacer size="sm" />
            <WeekList week={week} />
          </View>
        ) : null}

        <Button label="Sign out" variant="ghost" onPress={() => void signOut()} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: spacing.lg, paddingTop: spacing.lg, paddingBottom: spacing.xl, gap: spacing.lg },
  card: { borderWidth: 1, borderRadius: 18, padding: spacing.lg, gap: spacing.md },
  heading: { fontFamily: fontFamilies.semibold, fontSize: 19, lineHeight: 25 },
});

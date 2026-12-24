import { useEffect, useState } from 'react';
import { AppState, StyleSheet, View } from 'react-native';

import { AuthScreen, Banner, Button, Spacer, Text } from '../../components';
import { useAuth } from '../../hooks';
import { useMembership } from '../../lib/providers/MembershipProvider';
import { useAppTheme } from '../../lib/providers/ThemeProvider';
import { fontFamilies, spacing } from '../../lib/theme';
import { fetchGymWeek, type GymWeekClass } from '../../services/supabase/liveData';

const CHECK_EVERY_MS = 15_000;

const STEPS = [
  'Find the iPad by the door.',
  'Tap your name. That’s it.',
  'Got your phone? Scan the code to check in the whole family.',
];

/**
 * "You're all set": shown while the gym hasn't let them in yet. Moves on by
 * itself. Also covers memberships that couldn't be loaded (gate === 'error').
 */
export function PendingApprovalScreen() {
  const { colors } = useAppTheme();
  const { signOut, user } = useAuth();
  const { gate, pendingMembership, refresh, checkApproval } = useMembership();
  const [checking, setChecking] = useState(false);
  const [week, setWeek] = useState<GymWeekClass[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const isError = gate === 'error';
  const gym = pendingMembership?.academyName ?? 'Your gym';
  const firstName = user?.fullName?.trim().split(/\s+/)[0];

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

  if (week) {
    return (
      <AuthScreen title="This week" subtitle={gym} onBack={() => setWeek(null)}>
        {week.length === 0 ? (
          <Text variant="bodyMuted">No classes are on the schedule yet. Check back soon.</Text>
        ) : (
          <View style={styles.list}>
            {week.map((item) => {
              const at = new Date(item.starts_at);
              return (
                <View key={item.id} style={[styles.card, { borderColor: colors.border, backgroundColor: colors.secondaryBackground }]}>
                  <Text style={[styles.title, { color: colors.text }]}>{item.title}</Text>
                  <Text variant="bodyMuted">
                    {at.toLocaleDateString([], { weekday: 'long' })},{' '}
                    {at.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
                  </Text>
                </View>
              );
            })}
          </View>
        )}
      </AuthScreen>
    );
  }

  const look = async () => {
    if (!pendingMembership) return;
    setChecking(true);
    setError(null);
    try {
      setWeek(await fetchGymWeek(pendingMembership.academyId));
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Please try again.');
    } finally {
      setChecking(false);
    }
  };

  return (
    <AuthScreen
      title={firstName ? `You’re all set, ${firstName}` : 'You’re all set'}
      subtitle={`We’ve told ${gym} you’re here. A coach will let you in soon, and this screen moves on by itself.`}
      footer={
        <View>
          <Button label="Look at the schedule" loading={checking} onPress={() => void look()} />
          <Spacer size="sm" />
          <Button label="Sign out" variant="ghost" disabled={checking} onPress={() => void signOut()} />
        </View>
      }
    >
      {error ? (
        <>
          <Banner message={error} />
          <Spacer size="md" />
        </>
      ) : null}
      <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.secondaryBackground }]}>
        <Text style={[styles.title, { color: colors.text }]}>When you get to class</Text>
        {STEPS.map((step, index) => (
          <View key={step} style={styles.step}>
            <View style={[styles.number, { backgroundColor: colors.goldTintSurface }]}>
              <Text style={[styles.numberText, { color: colors.goldAccent }]}>{index + 1}</Text>
            </View>
            <Text variant="body" style={styles.flex}>
              {step}
            </Text>
          </View>
        ))}
      </View>
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing.sm },
  card: { borderWidth: 1, borderRadius: 18, padding: spacing.lg, gap: spacing.md },
  title: { fontFamily: fontFamilies.semibold, fontSize: 19, lineHeight: 25 },
  step: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  number: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  numberText: { fontFamily: fontFamilies.semibold, fontSize: 16, lineHeight: 22 },
  flex: { flex: 1 },
});

import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AuthScreen, Banner, Button, Spacer, Text } from '../../components';
import { useAuth } from '../../hooks';
import { useMembership } from '../../lib/providers/MembershipProvider';
import { useAppTheme } from '../../lib/providers/ThemeProvider';
import { spacing } from '../../lib/theme';

/**
 * Shown while the member's only academy hasn't approved them yet,
 * or when memberships couldn't be loaded (gate === 'error').
 */
export function PendingApprovalScreen() {
  const { colors } = useAppTheme();
  const { signOut } = useAuth();
  const { gate, pendingMembership, refresh } = useMembership();
  const [checking, setChecking] = useState(false);

  const isError = gate === 'error';

  const check = async () => {
    setChecking(true);
    try {
      await refresh();
    } finally {
      setChecking(false);
    }
  };

  return (
    <AuthScreen
      title={isError ? 'Can’t reach My Gi' : 'Almost there'}
      subtitle={
        isError
          ? 'We couldn’t load your gym. Check your connection and try again.'
          : `${pendingMembership?.academyName ?? 'Your gym'} approves new members before they get full access. We’ll let you in as soon as a coach approves you.`
      }
      footer={
        <View>
          <Button
            label={isError ? 'Try again' : 'Check again'}
            loading={checking}
            onPress={() => void check()}
          />
          <Spacer size="sm" />
          <Button label="Sign out" variant="ghost" disabled={checking} onPress={() => void signOut()} />
        </View>
      }
    >
      {!isError ? (
        <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.secondaryBackground }]}>
          <Text variant="caption" style={{ color: colors.goldAccent }}>
            WAITING FOR APPROVAL
          </Text>
          <Spacer size="xs" />
          <Text variant="bodyMuted">
            Tip: say hi to a coach at your next class and they can approve you right from the Coach app.
          </Text>
        </View>
      ) : (
        <Banner tone="info" message="Your account is fine. This is usually a connection problem." />
      )}
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderRadius: 18,
    padding: spacing.lg,
  },
});

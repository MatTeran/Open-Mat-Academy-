import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Share, StyleSheet, View, useWindowDimensions } from 'react-native';

import { Banner, Button, Card, Screen, Spacer, Text, spacing, useAppTheme } from '@openmat/shared';

import { QrCode } from '../../components/QrCode';
import { fetchJoinCode, joinLink, newJoinCode } from '../../lib/live/gymLook';
import { useCoachData } from '../../lib/providers/CoachDataProvider';

const SAMPLE_CODE = 'SAMPLE';

/** One code or link that lets students in without approving each one. */
export function InviteStudentsScreen() {
  const { colors } = useAppTheme();
  const { width } = useWindowDimensions();
  const { isSample, liveAcademy } = useCoachData();
  const academyId = isSample ? null : (liveAcademy?.academyId ?? null);
  const canReset = isSample || ['owner', 'manager', 'admin'].includes(liveAcademy?.role ?? '');
  const [code, setCode] = useState<string | null>(isSample ? SAMPLE_CODE : null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!academyId) return;
    try {
      setCode(await fetchJoinCode(academyId));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Please try again.');
    }
  }, [academyId]);

  useEffect(() => {
    void load();
  }, [load]);

  const send = () => {
    if (!code) return;
    const gym = liveAcademy?.academyName ?? 'our gym';
    Share.share({ message: `Join ${gym} on My Gi. Tap this link to get the app and join: ${joinLink(code)}` }).catch(() => undefined);
  };

  const reset = () =>
    Alert.alert('Make a new code?', 'The old code, link and any printed signs stop working. Students who already joined stay.', [
      { text: 'Keep this code', style: 'cancel' },
      {
        text: 'Make a new code',
        style: 'destructive',
        onPress: () => {
          if (!academyId) return;
          setBusy(true);
          newJoinCode(academyId)
            .then((next) => {
              setCode(next);
              setError(null);
            })
            .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Please try again.'))
            .finally(() => setBusy(false));
        },
      },
    ]);

  return (
    <Screen scroll flushTop>
      <Text variant="body" muted>
        Anyone with this code or link joins right away. You only approve teens who sign up on their own.
      </Text>
      <Spacer size="lg" />
      {error ? (
        <>
          <Banner tone="error" message={error} />
          <Spacer size="md" />
        </>
      ) : null}
      {code ? (
        <>
          <View style={styles.qr} accessibilityLabel="QR code to join your gym">
            <QrCode value={joinLink(code)} size={Math.min(width * 0.6, 280)} />
          </View>
          <Text variant="title" style={styles.code} accessibilityLabel={`Code ${code.split('').join(' ')}`}>
            {code.length === 6 ? `${code.slice(0, 3)} ${code.slice(3)}` : code}
          </Text>
          <Spacer size="md" />
          <Button label="Send the link" onPress={send} />
          <Spacer size="sm" />
          <Text variant="body" muted>
            To print a sign for your front desk, open coach.my-gi.app on a computer and tap Add members.
          </Text>
          {canReset ? (
            <>
              <Spacer size="xl" />
              <Card>
                <Text variant="subtitle">Shared too far?</Text>
                <Text variant="body" muted>
                  Make a new code. The old one stops working.
                </Text>
                <Spacer size="sm" />
                <Button label="Make a new code" variant="secondary" loading={busy} onPress={reset} />
              </Card>
            </>
          ) : null}
        </>
      ) : error ? (
        <Button label="Try again" onPress={() => void load()} />
      ) : (
        <ActivityIndicator color={colors.goldAccent} />
      )}
      <Spacer size="xl" />
    </Screen>
  );
}

const styles = StyleSheet.create({
  qr: { alignSelf: 'center', backgroundColor: '#FFFFFF', borderRadius: 20, padding: spacing.md },
  code: { textAlign: 'center', letterSpacing: 4, marginTop: spacing.md },
});

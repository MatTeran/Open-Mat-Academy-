import { Ionicons } from '@expo/vector-icons';
import * as Linking from 'expo-linking';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, View } from 'react-native';

import { onSampleScan, SAMPLE_CHECK_IN_TOKEN, sampleProgress } from '../../lib/data/sampleGym';
import { useAuth } from '../../lib/providers/AuthProvider';
import { openLogForClass } from '../../lib/notifications';
import { useMembership } from '../../lib/providers/MembershipProvider';
import { useJourney } from '../../lib/providers/JourneyProvider';
import { useProfile } from '../../lib/providers/ProfileProvider';
import { useReservations } from '../../lib/providers/ReservationProvider';
import { useSchedule } from '../../lib/providers/ScheduleProvider';
import { useAppTheme } from '../../lib/providers/ThemeProvider';
import { fontFamilies, spacing } from '../../lib/theme';
import { parseCheckInLink, qrCheckIn, type QrCheckInResult } from '../../services/supabase/liveData';
import { Text } from '../ui/Text';

type State =
  | { kind: 'idle' }
  | { kind: 'working' }
  | { kind: 'done'; result: QrCheckInResult }
  | { kind: 'undone' }
  | { kind: 'error'; message: string };

function classTime(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

/**
 * Handles the front-desk QR code: the phone camera opens My Gi with the code,
 * and this checks the member in (or offers to join the gym).
 */
export function QrCheckInHandler() {
  const { colors } = useAppTheme();
  const { isAuthenticated, isGuest } = useAuth();
  const { liveUserId, isSample } = useMembership();
  const { hub } = useProfile();
  const { nextClass } = useSchedule();
  const { checkIn: reserveCheckIn, refreshReservations, undoCheckIn } = useReservations();
  const { refresh: refreshJourney } = useJourney();
  const [undoing, setUndoing] = useState(false);
  const [state, setState] = useState<State>({ kind: 'idle' });
  const signedIn = isAuthenticated && !isGuest;

  const handled = useRef(new Set<string>());
  const pending = useRef<string | null>(null);
  const latestSample = useRef<() => Promise<void>>(async () => undefined);

  const checkIn = useCallback(
    async (token: string) => {
      setState({ kind: 'working' });
      try {
        const result = await qrCheckIn(token);
        setState({ kind: 'done', result });
        if (result.status === 'checked_in') {
          void refreshReservations();
          void refreshJourney();
        }
      } catch (error) {
        setState({
          kind: 'error',
          message: error instanceof Error && error.message ? error.message : 'Could not check you in. Try again.',
        });
      }
    },
    [refreshJourney, refreshReservations],
  );

  // The sample gym's code: shows the real screens, records nothing anywhere real.
  const sampleCheckIn = useCallback(async () => {
    if (!isSample) {
      setState({
        kind: 'error',
        message: 'That’s the sample gym’s code. Scan the one at your own gym to check in.',
      });
      return;
    }
    const next = nextClass();
    if (!next) {
      setState({ kind: 'error', message: 'The sample gym has no classes coming up.' });
      return;
    }
    setState({ kind: 'working' });
    try {
      await reserveCheckIn(next.classItem, next.startsAt, { sampleScan: true });
      setState({
        kind: 'done',
        result: {
          status: 'checked_in',
          academy_id: 'sample',
          academy_name: hub.membership.academyName,
          class_id: next.classItem.id,
          class_title: next.classItem.title,
          starts_at: next.startsAt.toISOString(),
          progress: sampleProgress(hub.beltProgress),
        },
      });
    } catch (error) {
      setState({
        kind: 'error',
        message: error instanceof Error && error.message ? error.message : 'Could not check you in. Try again.',
      });
    }
  }, [hub, isSample, nextClass, reserveCheckIn]);

  latestSample.current = sampleCheckIn;

  useEffect(() => onSampleScan(() => void sampleCheckIn()), [sampleCheckIn]);

  const receive = useCallback(
    (url: string | null) => {
      const token = parseCheckInLink(url);
      if (token === SAMPLE_CHECK_IN_TOKEN) {
        // Same code every time, so it can be scanned again.
        if (isAuthenticated) {
          void latestSample.current();
        } else {
          pending.current = token;
        }
        return;
      }
      if (!token || handled.current.has(token)) {
        return;
      }
      handled.current.add(token);
      if (signedIn) {
        void checkIn(token);
      } else {
        pending.current = token; // Finish once sign-in is restored or completed.
      }
    },
    [checkIn, isAuthenticated, signedIn],
  );

  const latestReceive = useRef(receive);
  latestReceive.current = receive;
  useEffect(() => {
    void Linking.getInitialURL().then((url) => latestReceive.current(url));
    const subscription = Linking.addEventListener('url', ({ url }) => latestReceive.current(url));
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (isAuthenticated && pending.current === SAMPLE_CHECK_IN_TOKEN) {
      pending.current = null;
      void latestSample.current();
      return;
    }
    if (signedIn && pending.current) {
      const token = pending.current;
      pending.current = null;
      void checkIn(token);
    }
  }, [checkIn, isAuthenticated, signedIn, liveUserId]);

  const close = () => setState({ kind: 'idle' });

  const undo = async (classId: string) => {
    setUndoing(true);
    try {
      await undoCheckIn(classId);
      void refreshJourney();
      setState({ kind: 'undone' });
    } catch (error) {
      setState({
        kind: 'error',
        message: error instanceof Error && error.message ? error.message : 'Could not undo that check-in.',
      });
    } finally {
      setUndoing(false);
    }
  };

  const joinGym = (code: string | null) => {
    close();
    if (code) {
      void Linking.openURL(`openmat://join?code=${encodeURIComponent(code)}`);
    }
  };

  const visible = state.kind !== 'idle';
  const result = state.kind === 'done' ? state.result : null;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={close}>
      <View style={[styles.backdrop, { backgroundColor: colors.overlay }]}>
        <View style={[styles.card, { backgroundColor: colors.cardBackground, borderColor: colors.border }]}>
          {state.kind === 'working' ? (
            <View style={styles.center}>
              <ActivityIndicator color={colors.goldAccent} />
              <Text style={[styles.title, { color: colors.text }]}>Checking you in…</Text>
            </View>
          ) : null}

          {state.kind === 'error' ? (
            <View style={styles.center}>
              <Ionicons name="alert-circle" size={44} color={colors.error} />
              <Text style={[styles.title, { color: colors.text }]}>That didn’t work</Text>
              <Text variant="bodyMuted" style={styles.centerText}>
                {state.message}
              </Text>
            </View>
          ) : null}

          {state.kind === 'undone' ? (
            <View style={styles.center}>
              <Text style={[styles.title, { color: colors.text }]}>Check-in undone</Text>
              <Text variant="bodyMuted" style={styles.centerText}>
                Scan the screen again when you’re ready to train.
              </Text>
            </View>
          ) : null}

          {result?.status === 'checked_in' ? (
            <View style={styles.center}>
              <Ionicons name="checkmark-circle" size={52} color={colors.success} />
              <Text style={[styles.title, { color: colors.text }]}>You’re checked in</Text>
              <Text variant="bodyMuted" style={styles.centerText}>
                {result.class_title} · {classTime(result.starts_at)}
                {'\n'}
                {result.academy_name}
              </Text>
              <View style={styles.stats}>
                <Stat value={result.progress.streak_weeks} label={result.progress.streak_weeks === 1 ? 'week in a row' : 'weeks in a row'} />
                <Stat value={result.progress.classes_this_month} label="classes this month" />
              </View>
              {result.progress.classes_since_promotion != null ? (
                <Text variant="caption" style={styles.centerText}>
                  {result.progress.classes_since_promotion} classes since your last promotion.
                </Text>
              ) : null}
            </View>
          ) : null}

          {result?.status === 'join' ? (
            <View style={styles.center}>
              <Ionicons name="people-circle" size={52} color={colors.goldAccent} />
              <Text style={[styles.title, { color: colors.text }]}>Join {result.academy_name}</Text>
              <Text variant="bodyMuted" style={styles.centerText}>
                {result.join_code
                  ? 'You’re not a member of this gym on My Gi yet. Join now, then scan again to check in.'
                  : 'You’re not a member of this gym on My Gi yet. Ask the front desk for an invite.'}
              </Text>
            </View>
          ) : null}

          {state.kind !== 'working' ? (
            <View style={styles.actions}>
              {result?.status === 'join' && result.join_code ? (
                <PrimaryButton label={`Join ${result.academy_name}`} onPress={() => joinGym(result.join_code)} />
              ) : null}
              <PrimaryButton
                label={result?.status === 'join' && result.join_code ? 'Not now' : 'Done'}
                ghost={result?.status === 'join' && Boolean(result.join_code)}
                onPress={close}
              />
              {result?.status === 'checked_in' ? (
                <>
                  <PrimaryButton
                    label="Log notes for this class"
                    ghost
                    onPress={() => {
                      close();
                      openLogForClass(result.class_id);
                    }}
                  />
                  <Pressable
                    accessibilityRole="button"
                    disabled={undoing}
                    onPress={() => void undo(result.class_id)}
                    style={styles.undo}
                  >
                    <Text variant="caption" style={{ color: colors.secondaryText }}>
                      {undoing ? 'Undoing…' : 'Checked in by mistake? Undo'}
                    </Text>
                  </Pressable>
                </>
              ) : null}
            </View>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

function Stat({ value, label }: { value: number; label: string }) {
  const { colors } = useAppTheme();
  return (
    <View style={styles.stat}>
      <Text style={[styles.statValue, { color: colors.text }]}>{value}</Text>
      <Text variant="caption" style={styles.centerText}>
        {label}
      </Text>
    </View>
  );
}

function PrimaryButton({ label, onPress, ghost }: { label: string; onPress: () => void; ghost?: boolean }) {
  const { colors } = useAppTheme();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        ghost
          ? { borderWidth: 1, borderColor: colors.border }
          : { backgroundColor: colors.goldAccent },
        { opacity: pressed ? 0.85 : 1 },
      ]}
    >
      <Text
        style={{
          color: ghost ? colors.text : colors.cardBackground,
          fontFamily: fontFamilies.semibold,
          fontSize: 16,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'center', padding: spacing.lg },
  card: { borderRadius: 24, borderWidth: 1, padding: spacing.lg },
  center: { alignItems: 'center', gap: spacing.sm },
  centerText: { textAlign: 'center' },
  title: { fontFamily: fontFamilies.bold, fontSize: 24, textAlign: 'center', marginTop: spacing.xs },
  stats: { flexDirection: 'row', gap: spacing.md, marginTop: spacing.md, marginBottom: spacing.xs },
  stat: { flex: 1, alignItems: 'center' },
  statValue: { fontFamily: fontFamilies.bold, fontSize: 34 },
  actions: { marginTop: spacing.lg, gap: spacing.sm },
  undo: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  button: { minHeight: 52, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
});

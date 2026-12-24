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
import {
  checkInPeople,
  parseCheckInLink,
  scanCheckIn,
  undoPeople,
  type FamilyCheckIn,
  type QrCheckInResult,
  type ScanChoice,
} from '../../services/supabase/liveData';
import { Text } from '../ui/Text';

type State =
  | { kind: 'idle' }
  | { kind: 'working' }
  | { kind: 'done'; result: QrCheckInResult }
  | { kind: 'choose'; choice: ScanChoice; chosen: string[]; busy: boolean; error: string | null }
  | { kind: 'family'; result: FamilyCheckIn }
  | { kind: 'waiting'; gym: string }
  | { kind: 'undone' }
  | { kind: 'error'; message: string };

const SAMPLE_YOU = 'you';

/** "Emma and Leo" */
function listNames(names: string[]): string {
  return names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** Whoever booked. If nobody did, the kids: a parent scanning is usually dropping them off. */
function likelyHere(choice: ScanChoice): string[] {
  const free = choice.people.filter((person) => !person.here);
  const booked = free.filter((person) => person.booked);
  return (booked.length ? booked : free.filter((person) => !person.is_you)).map((person) => person.id);
}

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
  const { liveUserId, isSample, memberships } = useMembership();
  const { hub } = useProfile();
  const { nextClass } = useSchedule();
  const { checkIn: reserveCheckIn, refreshReservations, undoCheckIn } = useReservations();
  const { refresh: refreshJourney } = useJourney();
  const [undoing, setUndoing] = useState(false);
  const [state, setState] = useState<State>({ kind: 'idle' });
  const signedIn = isAuthenticated && !isGuest;

  const membershipsRef = useRef(memberships);
  membershipsRef.current = memberships;
  const handled = useRef(new Set<string>());
  const pending = useRef<string | null>(null);
  const latestSample = useRef<() => Promise<void>>(async () => undefined);

  const checkIn = useCallback(
    async (token: string) => {
      setState({ kind: 'working' });
      try {
        const result = await scanCheckIn(token);
        if (result.status === 'choose') {
          setState({ kind: 'choose', choice: result, chosen: likelyHere(result), busy: false, error: null });
          return;
        }
        if (
          result.status === 'join' &&
          membershipsRef.current.some((item) => item.academyId === result.academy_id && item.status === 'pending')
        ) {
          setState({ kind: 'waiting', gym: result.academy_name });
          return;
        }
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
    if (hub.familyMembers.length > 0) {
      const choice: ScanChoice = {
        status: 'choose',
        academy_id: 'sample',
        academy_name: hub.membership.academyName,
        class_id: next.classItem.id,
        class_title: next.classItem.title,
        starts_at: next.startsAt.toISOString(),
        pass: SAMPLE_CHECK_IN_TOKEN,
        people: [
          ...hub.familyMembers.map((person) => ({
            id: person.id,
            name: person.fullName.split(' ')[0],
            is_you: false,
            here: false,
            booked: false,
          })),
          { id: SAMPLE_YOU, name: 'You', is_you: true, here: false, booked: false },
        ],
      };
      setState({ kind: 'choose', choice, chosen: likelyHere(choice), busy: false, error: null });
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
      // The sample family loads a moment after the sample gym opens.
      setTimeout(() => void latestSample.current(), 600);
      return;
    }
    if (signedIn && pending.current) {
      const token = pending.current;
      pending.current = null;
      void checkIn(token);
    }
  }, [checkIn, isAuthenticated, signedIn, liveUserId]);

  const close = () => {
    // "Not now" on the list: the same code can be scanned again.
    if (state.kind === 'choose' || state.kind === 'error') handled.current.clear();
    setState({ kind: 'idle' });
  };

  const toggle = (id: string) =>
    setState((current) =>
      current.kind === 'choose'
        ? {
            ...current,
            error: null,
            chosen: current.chosen.includes(id) ? current.chosen.filter((item) => item !== id) : [...current.chosen, id],
          }
        : current,
    );

  const checkInChosen = async () => {
    if (state.kind !== 'choose' || state.busy) return;
    const { choice, chosen } = state;
    setState({ ...state, busy: true, error: null });
    try {
      let family: FamilyCheckIn;
      if (choice.academy_id === 'sample') {
        const next = nextClass();
        if (chosen.includes(SAMPLE_YOU) && next) {
          await reserveCheckIn(next.classItem, next.startsAt, { sampleScan: true });
        }
        family = {
          status: 'family_checked_in',
          names: choice.people.filter((person) => chosen.includes(person.id)).map((person) => person.name),
          undo: [],
          class_id: choice.class_id,
          class_title: choice.class_title,
          starts_at: choice.starts_at,
          includes_you: chosen.includes(SAMPLE_YOU),
        };
      } else {
        family = await checkInPeople(choice.pass, chosen);
        void refreshReservations();
        void refreshJourney();
      }
      setState({ kind: 'family', result: family });
    } catch (error) {
      setState({
        kind: 'choose',
        choice,
        chosen,
        busy: false,
        error: error instanceof Error && error.message ? error.message : 'That didn’t work. Please try again.',
      });
    }
  };

  const undoFamily = async (result: FamilyCheckIn) => {
    setUndoing(true);
    try {
      if (result.undo.length > 0) {
        await undoPeople(result.undo);
        void refreshReservations();
        void refreshJourney();
      } else if (result.includes_you) {
        await undoCheckIn(result.class_id);
      }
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

          {state.kind === 'waiting' ? (
            <View style={styles.center}>
              <Ionicons name="time" size={48} color={colors.goldAccent} />
              <Text style={[styles.title, { color: colors.text }]}>Say hi to a coach</Text>
              <Text variant="bodyMuted" style={styles.centerText}>
                {state.gym} hasn’t let you in yet. A coach can do it with one tap, then scan again.
              </Text>
            </View>
          ) : null}

          {state.kind === 'choose' ? (
            <View style={styles.choose}>
              <View>
                <Text style={[styles.title, { color: colors.text }]}>
                  {state.choice.people.every((person) => person.here) ? 'You’re all checked in' : 'Who’s here?'}
                </Text>
                <Text variant="bodyMuted" style={styles.centerText}>
                  {state.choice.class_title}, {classTime(state.choice.starts_at)}
                </Text>
              </View>
              {state.choice.people.map((person) => {
                const on = person.here || state.chosen.includes(person.id);
                return (
                  <Pressable
                    key={person.id}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: on, disabled: person.here }}
                    accessibilityLabel={person.name}
                    disabled={person.here || state.busy}
                    onPress={() => toggle(person.id)}
                  >
                    <View
                      style={[
                        styles.person,
                        {
                          backgroundColor: on ? colors.goldTintSurface : colors.secondaryBackground,
                          borderColor: on ? colors.goldAccent : colors.border,
                          borderWidth: on ? 2 : 1,
                        },
                      ]}
                    >
                      <Text style={[styles.personName, { color: colors.text }]}>
                        {person.name}
                        {person.is_you && person.name !== 'You' ? ' (you)' : ''}
                      </Text>
                      <Text variant="body" style={{ color: on ? colors.text : colors.secondaryText }}>
                        {person.here ? 'Checked in' : on ? 'Here' : 'Not today'}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
              {state.error ? (
                <Text variant="body" accessibilityLiveRegion="polite" style={[styles.centerText, { color: colors.error }]}>
                  {state.error}
                </Text>
              ) : null}
            </View>
          ) : null}

          {state.kind === 'family' ? (
            <View style={styles.center}>
              <Ionicons name="checkmark-circle" size={52} color={colors.success} />
              <Text style={[styles.title, { color: colors.text }]}>
                {listNames(state.result.names)} {state.result.names.length > 1 || state.result.names[0] === 'You' ? 'are' : 'is'} checked in
              </Text>
              <Text variant="bodyMuted" style={styles.centerText}>
                {state.result.class_title}, {classTime(state.result.starts_at)}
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

          {state.kind === 'choose' ? (
            <View style={styles.actions}>
              {state.choice.people.some((person) => !person.here) ? (
                <PrimaryButton
                  label={
                    state.busy
                      ? 'Checking in…'
                      : state.chosen.length
                        ? `Check in ${listNames(
                            state.choice.people
                              .filter((person) => state.chosen.includes(person.id))
                              .map((person) => (person.is_you ? 'me' : person.name)),
                          )}`
                        : 'Tap who’s here'
                  }
                  disabled={state.busy || state.chosen.length === 0}
                  onPress={() => void checkInChosen()}
                />
              ) : null}
              <PrimaryButton
                label={state.choice.people.every((person) => person.here) ? 'Done' : 'Not now'}
                ghost
                disabled={state.busy}
                onPress={close}
              />
            </View>
          ) : state.kind !== 'working' ? (
            <View style={styles.actions}>
              {result?.status === 'join' && result.join_code ? (
                <PrimaryButton label={`Join ${result.academy_name}`} onPress={() => joinGym(result.join_code)} />
              ) : null}
              <PrimaryButton
                label={result?.status === 'join' && result.join_code ? 'Not now' : 'Done'}
                ghost={result?.status === 'join' && Boolean(result.join_code)}
                onPress={close}
              />
              {state.kind === 'family' ? (
                <Pressable
                  accessibilityRole="button"
                  disabled={undoing}
                  onPress={() => void undoFamily(state.result)}
                  style={styles.undo}
                >
                  <Text variant="caption" style={{ color: colors.secondaryText }}>
                    {undoing ? 'Undoing…' : 'Checked in by mistake? Undo'}
                  </Text>
                </Pressable>
              ) : null}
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

function PrimaryButton({
  label,
  onPress,
  ghost,
  disabled,
}: {
  label: string;
  onPress: () => void;
  ghost?: boolean;
  disabled?: boolean;
}) {
  const { colors } = useAppTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: Boolean(disabled) }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        ghost
          ? { borderWidth: 1, borderColor: colors.border }
          : { backgroundColor: colors.goldAccent },
        { opacity: disabled ? 0.55 : pressed ? 0.85 : 1 },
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
  choose: { gap: spacing.sm },
  person: {
    minHeight: 68,
    borderRadius: 18,
    paddingHorizontal: 20,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  personName: { fontFamily: fontFamilies.semibold, fontSize: 20, lineHeight: 26, flexShrink: 1 },
  undo: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  button: { minHeight: 52, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
});

import { useNavigation, useRoute } from '@react-navigation/native';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';

import { Button, Text, fontFamilies, useAppTheme } from '@openmat/shared';

import { QrCode } from '../../components/QrCode';
import { checkInUrl } from '../../lib/live/frontDesk';
import {
  liveKiosk,
  type KioskClasses,
  type KioskFamilyPerson,
  type KioskName,
  type KioskRequest,
  type KioskResult,
} from '../../lib/live/kiosk';
import { sampleKiosk } from '../../lib/mocks/sampleKiosk';
import { useCoachData } from '../../lib/providers/CoachDataProvider';
import { Keypad } from './Keypad';
import { NameSearch } from './NameSearch';

type Done = Extract<KioskResult, { status: 'checked_in' }>;
type PickClass = Extract<KioskResult, { status: 'pick_class' }>;

type View_ =
  | { name: 'start' }
  | { name: 'pin'; person: KioskName }
  | { name: 'family'; pin: string; people: KioskFamilyPerson[]; chosen: string[] }
  | { name: 'pickClass'; request: KioskRequest; classes: PickClass['classes'] }
  | { name: 'done'; result: Done }
  | { name: 'exit' };

const START: View_ = { name: 'start' };
/** A code is good for 30–60 seconds, so an old one comes off the screen. */
const STALE_MS = 45_000;
const REFRESH_MS = 10_000;
const DONE_MS = 5_000;
const IDLE_MS = 30_000;
const MAX_MISSES = 5;
const PAUSE_MS = 20_000;

function clock(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

function list(names: string[]): string {
  return names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/**
 * The front-desk iPad: scan the code, enter a PIN, or tap your name.
 * Shows every class open for check-in. Leaving it needs the coach PIN.
 */
export function KioskScreen() {
  const { colors } = useAppTheme();
  const navigation = useNavigation();
  const { coachPin } = (useRoute().params ?? { coachPin: '' }) as { coachPin: string };
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const coach = useCoachData();
  const { isSample, liveAcademy, loadAttendanceForClass } = coach;
  const academyId = liveAcademy?.academyId ?? null;

  const coachRef = useRef(coach);
  coachRef.current = coach;
  const api = useMemo(
    () =>
      isSample || !academyId
        ? sampleKiosk(() => ({
            members: coachRef.current.members,
            classes: coachRef.current.classes,
            attendance: coachRef.current.attendance,
            checkIn: coachRef.current.checkIn,
            undo: (id) => coachRef.current.updateAttendanceStatus(id, 'reserved'),
          }))
        : liveKiosk(academyId),
    [academyId, isSample],
  );

  const [desk, setDesk] = useState<{ data: KioskClasses; at: number } | null>(null);
  const [offline, setOffline] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [view, setView] = useState<View_>(START);
  const [mode, setMode] = useState<'pin' | 'name'>('pin');
  const [pin, setPin] = useState('');
  const [query, setQuery] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [misses, setMisses] = useState(0);
  const [pausedUntil, setPausedUntil] = useState(0);
  const [qrClass, setQrClass] = useState<string | null>(null);

  // The iPad stays on, and Android's Back button doesn't leave.
  useEffect(() => {
    activateKeepAwakeAsync('kiosk').catch(() => undefined);
    const back = BackHandler.addEventListener('hardwareBackPress', () => true);
    return () => {
      back.remove();
      Promise.resolve(deactivateKeepAwake('kiosk')).catch(() => undefined);
    };
  }, []);

  const load = useCallback(async () => {
    try {
      setDesk({ data: await api.classes(), at: Date.now() });
      setOffline(false);
    } catch {
      setOffline(true);
    }
  }, [api]);

  useEffect(() => {
    void load();
    const refresh = setInterval(() => void load(), REFRESH_MS);
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      clearInterval(refresh);
      clearInterval(tick);
    };
  }, [load]);

  const reset = useCallback(() => {
    setView(START);
    setMode('pin');
    setPin('');
    setQuery('');
    setMessage(null);
  }, []);

  // Clears itself for the next person, and if someone walks away halfway.
  useEffect(() => {
    if (view.name === 'start' && !pin && !query && mode === 'pin' && !message) return undefined;
    const wait = setTimeout(reset, view.name === 'done' ? DONE_MS : IDLE_MS);
    return () => clearTimeout(wait);
  }, [message, mode, pin, query, reset, view]);

  const send = async (request: KioskRequest, person?: KioskName) => {
    setBusy(true);
    setMessage(null);
    try {
      const result = await api.checkIn(request);
      setPin('');
      if (result.status === 'no_match') {
        const next = misses + 1;
        setMisses(next >= MAX_MISSES ? 0 : next);
        if (next >= MAX_MISSES) setPausedUntil(Date.now() + PAUSE_MS);
        setMessage('That PIN didn’t match. Try again or ask a coach.');
        return;
      }
      setMisses(0);
      switch (result.status) {
        case 'need_pin':
          if (person) setView({ name: 'pin', person });
          break;
        case 'family':
          setView({
            name: 'family',
            pin: request.pin ?? '',
            people: result.people,
            chosen: result.people.filter((item) => !item.is_parent).map((item) => item.id),
          });
          break;
        case 'pick_class':
          setView({ name: 'pickClass', request, classes: result.classes });
          break;
        case 'no_class':
          setView(START);
          setMessage('No class is open for check-in right now.');
          void load();
          break;
        case 'checked_in':
          setView({ name: 'done', result });
          break;
      }
    } catch (err) {
      setPin('');
      setMessage(err instanceof Error ? err.message : 'That didn’t work. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const enterPin = (next: string, person?: KioskName) => {
    setPin(next);
    setMessage(null);
    if (next.length === 4) {
      void send(person ? { pin: next, kind: person.kind, id: person.id } : { pin: next });
    }
  };

  const undo = async (ids: string[]) => {
    setBusy(true);
    try {
      await api.undo(ids);
      reset();
    } catch {
      reset();
      setMessage('Couldn’t undo that. Please tell your coach.');
    } finally {
      setBusy(false);
    }
  };

  const leave = () => {
    if (!isSample) {
      // Bring the roster up to date for the coach.
      for (const item of desk?.data.classes ?? []) void loadAttendanceForClass(item.id);
    }
    navigation.goBack();
  };

  const wide = width >= 900;
  const paused = pausedUntil > now;
  const classes = desk?.data.classes ?? [];
  const shown = classes.find((item) => item.id === qrClass) ?? classes[0] ?? null;
  const fresh = desk ? now - desk.at < STALE_MS : false;
  const keyHeight = Math.max(58, Math.min(80, Math.round((height - 440) / 4.6)));
  const find = api.find;

  const frame = (children: React.ReactNode) => (
    <ScrollView
      style={{ backgroundColor: colors.primaryBackground }}
      contentContainerStyle={[
        styles.center,
        { minHeight: height, paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 },
      ]}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.narrow}>{children}</View>
    </ScrollView>
  );

  const note = (text: string | null, tone: 'plain' | 'error' = 'plain') => (
    <Text variant="body" accessibilityLiveRegion="polite" style={[styles.note, { color: tone === 'error' ? colors.error : colors.secondaryText }]}>
      {text}
    </Text>
  );
  const pinNote = paused
    ? note(`Too many tries. Wait ${Math.max(1, Math.ceil((pausedUntil - now) / 1000))} seconds or ask a coach.`, 'error')
    : message
      ? note(message, 'error')
      : null;

  if (view.name === 'done') {
    const { names, already, undo: ids, class_title, starts_at, classes_this_month: month } = view.result;
    return frame(
      <>
        <Svg width={112} height={112} viewBox="0 0 120 120" style={styles.tick}>
          <Circle cx={60} cy={60} r={60} fill={colors.success} />
          <Path d="M36 62l17 17 32-36" fill="none" stroke="#06210F" strokeWidth={10} strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
        <Text accessibilityLiveRegion="assertive" style={[styles.hero, styles.centerText]}>
          {list(names)} {names.length > 1 ? 'are' : 'is'} {already ? 'already ' : ''}checked in
        </Text>
        <Text style={[styles.big, styles.centerText]} muted>
          {class_title}, {clock(starts_at)}
          {month ? `\n${month} ${month === 1 ? 'class' : 'classes'} this month` : ''}
        </Text>
        <Button label="Next person" onPress={reset} />
        {ids.length > 0 ? <Button label="Not you? Undo" variant="secondary" loading={busy} onPress={() => void undo(ids)} /> : null}
      </>,
    );
  }

  if (view.name === 'family') {
    return frame(
      <>
        <Text style={[styles.hero, styles.centerText]}>Who’s training?</Text>
        {view.people.map((person) => {
          const on = view.chosen.includes(person.id);
          return (
            <Pressable
              key={person.id}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              accessibilityLabel={person.name}
              onPress={() =>
                setView({ ...view, chosen: on ? view.chosen.filter((id) => id !== person.id) : [...view.chosen, person.id] })
              }
            >
              <View style={[styles.option, { backgroundColor: on ? colors.text : colors.elevatedSurface }]}>
                <Text style={[styles.optionTitle, { color: on ? colors.primaryBackground : colors.text }]}>{person.name}</Text>
                <Text variant="body" style={{ color: on ? colors.primaryBackground : colors.text }}>
                  {on ? 'Training' : 'Not today'}
                </Text>
              </View>
            </Pressable>
          );
        })}
        {message ? note(message, 'error') : null}
        <Button
          label={view.chosen.length ? `Check in ${view.chosen.length}` : 'Pick someone'}
          disabled={view.chosen.length === 0}
          loading={busy}
          onPress={() => void send({ pin: view.pin, people: view.chosen })}
        />
        <Button label="Cancel" variant="secondary" onPress={reset} />
      </>,
    );
  }

  if (view.name === 'pickClass') {
    return frame(
      <>
        <Text style={[styles.hero, styles.centerText]}>Which class?</Text>
        {view.classes.map((item) => (
          <Pressable
            key={item.id}
            accessibilityRole="button"
            accessibilityLabel={`${item.title}, ${clock(item.starts_at)}`}
            disabled={busy}
            onPress={() => void send({ ...view.request, classId: item.id })}
          >
            {({ pressed }) => (
              <View style={[styles.option, { backgroundColor: pressed ? colors.goldMuted : colors.elevatedSurface }]}>
                <View style={styles.flex}>
                  <Text style={styles.optionTitle}>{item.title}</Text>
                  <Text variant="body" muted>
                    {clock(item.starts_at)}
                    {item.instructor_name ? ` with ${item.instructor_name}` : ''}
                  </Text>
                </View>
              </View>
            )}
          </Pressable>
        ))}
        {message ? note(message, 'error') : null}
        <Button label="Cancel" variant="secondary" onPress={reset} />
      </>,
    );
  }

  if (view.name === 'exit' || view.name === 'pin') {
    const person = view.name === 'pin' ? view.person : null;
    return frame(
      <View style={[styles.panel, { backgroundColor: colors.elevatedSurface }]}>
        <Text style={[styles.big, styles.centerText, styles.strong]}>{person ? `Enter your PIN, ${person.name}` : 'Coach PIN'}</Text>
        {pinNote ?? note(person ? 'A parent’s PIN works too.' : 'This keeps students out of the rest of the app.')}
        <Keypad
          value={pin}
          keyHeight={keyHeight}
          disabled={busy || paused}
          onChange={(next) => {
            if (person) {
              enterPin(next, person);
              return;
            }
            setMessage(null);
            if (next.length < 4) {
              setPin(next);
            } else if (next === coachPin) {
              leave();
            } else {
              setPin('');
              const count = misses + 1;
              setMisses(count >= MAX_MISSES ? 0 : count);
              if (count >= MAX_MISSES) setPausedUntil(Date.now() + PAUSE_MS);
              setMessage('That isn’t the coach PIN.');
            }
          }}
        />
        <Button label="Back to check-in" variant="ghost" onPress={reset} />
      </View>,
    );
  }

  const tabs: { key: 'pin' | 'name'; label: string }[] = [
    { key: 'pin', label: 'PIN' },
    { key: 'name', label: 'My name' },
  ];

  return (
    <ScrollView
      style={{ backgroundColor: colors.primaryBackground }}
      contentContainerStyle={[
        styles.page,
        wide && styles.pageWide,
        {
          minHeight: height,
          paddingTop: insets.top + 24,
          paddingBottom: insets.bottom + 24,
          paddingLeft: insets.left + (wide ? 32 : 20),
          paddingRight: insets.right + (wide ? 32 : 20),
        },
      ]}
      keyboardShouldPersistTaps="handled"
    >
      <View style={[styles.left, wide && styles.leftWide]}>
        <View style={styles.heading}>
          <Text variant="body" muted>
            {desk?.data.academy_name ?? liveAcademy?.academyName ?? ''}
          </Text>
          {shown ? (
            <>
              <Text style={styles.hero}>{shown.title}</Text>
              <Text style={styles.big} muted>
                {clock(shown.starts_at)} – {clock(shown.ends_at)}
                {shown.instructor_name ? ` with ${shown.instructor_name}` : ''}
              </Text>
            </>
          ) : desk ? (
            <>
              <Text style={styles.hero}>{desk.data.next ? `Next: ${desk.data.next.title}` : 'No classes coming up'}</Text>
              {desk.data.next ? (
                <Text style={styles.big} muted>
                  {new Date(desk.data.next.starts_at).toLocaleDateString([], { weekday: 'long' })} at {clock(desk.data.next.starts_at)}
                </Text>
              ) : null}
            </>
          ) : null}
          {classes.length > 1 ? (
            <View style={styles.chips}>
              {classes.map((item) => {
                const on = item.id === shown?.id;
                return (
                  <Pressable
                    key={item.id}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                    accessibilityLabel={`Show the code for ${item.title}`}
                    onPress={() => setQrClass(item.id)}
                  >
                    <View style={[styles.chip, { borderColor: on ? colors.text : colors.border, backgroundColor: on ? colors.text : 'transparent' }]}>
                      <Text variant="body" style={{ color: on ? colors.primaryBackground : colors.text }}>
                        {item.title}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          ) : null}
        </View>

        {shown && fresh && width >= 600 ? (
          <View style={styles.qr}>
            <View style={styles.qrCard}>
              <QrCode value={checkInUrl(shown.token)} size={wide ? Math.min(300, height * 0.38) : 200} />
            </View>
            <Text style={[styles.big, styles.strong]}>Scan with your phone camera</Text>
          </View>
        ) : null}
        {offline ? note(fresh ? null : 'No connection. Check the Wi-Fi. This screen fixes itself once it’s back.', 'error') : null}
        {wide ? <Button label="Coaches: leave this screen" variant="ghost" fullWidth={false} style={styles.leave} onPress={() => { reset(); setView({ name: 'exit' }); }} /> : null}
      </View>

      {shown ? (
        <View style={[styles.panel, wide && styles.panelWide, { backgroundColor: colors.elevatedSurface }]}>
          <Text style={[styles.big, styles.strong]}>No phone? Check in here</Text>
          <View style={[styles.tabs, { backgroundColor: colors.primaryBackground }]}>
            {tabs.map((tab) => {
              const on = tab.key === mode;
              return (
                <Pressable
                  key={tab.key}
                  style={styles.flex}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={tab.label}
                  onPress={() => {
                    setMode(tab.key);
                    setPin('');
                    setQuery('');
                    setMessage(null);
                  }}
                >
                  <View style={[styles.tab, { backgroundColor: on ? colors.text : 'transparent' }]}>
                    <Text style={[styles.tabLabel, { color: on ? colors.primaryBackground : colors.text }]}>{tab.label}</Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
          {mode === 'pin' ? (
            <>
              {pinNote ?? note('Enter your 4-digit PIN')}
              <Keypad value={pin} onChange={(next) => enterPin(next)} disabled={busy || paused} keyHeight={keyHeight} />
              {note('Your PIN is in the My Gi app, under Profile.')}
            </>
          ) : (
            <>
              {message ? note(message, 'error') : null}
              <NameSearch
                query={query}
                onQuery={setQuery}
                find={find}
                busy={busy}
                onPick={(person) => void send({ kind: person.kind, id: person.id }, person)}
              />
            </>
          )}
        </View>
      ) : (
        <View style={[styles.panel, wide && styles.panelWide, styles.closed, { backgroundColor: colors.elevatedSurface }]}>
          <Text style={[styles.big, styles.strong, styles.centerText]}>
            {desk ? 'Check-in isn’t open yet' : 'Getting today’s classes…'}
          </Text>
          {desk ? (
            <Text variant="body" muted style={styles.centerText}>
              {desk.data.next ? `It opens at ${clock(desk.data.next.opens_at)}, 30 minutes before class. ` : ''}This screen switches on by itself.
            </Text>
          ) : null}
        </View>
      )}
      {wide ? null : <Button label="Coaches: leave this screen" variant="ghost" onPress={() => { reset(); setView({ name: 'exit' }); }} />}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { gap: 24, alignItems: 'stretch' },
  pageWide: { flexDirection: 'row', gap: 40 },
  center: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20 },
  narrow: { width: '100%', maxWidth: 560, gap: 14 },
  left: { gap: 20 },
  leftWide: { flex: 1, justifyContent: 'space-between' },
  heading: { gap: 6 },
  hero: { fontFamily: fontFamilies.display, fontSize: 38, lineHeight: 46 },
  big: { fontSize: 21 },
  strong: { fontWeight: '600' },
  centerText: { textAlign: 'center' },
  note: { textAlign: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingTop: 8 },
  chip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 18, minHeight: 46, justifyContent: 'center' },
  qr: { gap: 14, alignItems: 'flex-start' },
  qrCard: { backgroundColor: '#FFFFFF', borderRadius: 26, padding: 14 },
  leave: { alignSelf: 'flex-start' },
  panel: { borderRadius: 28, padding: 24, gap: 18 },
  panelWide: { width: '50%', maxWidth: 600 },
  closed: { justifyContent: 'center', minHeight: 220 },
  tabs: { flexDirection: 'row', gap: 6, borderRadius: 18, padding: 6 },
  tab: { minHeight: 50, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  tabLabel: { fontSize: 18, fontWeight: '600' },
  flex: { flex: 1 },
  option: {
    minHeight: 78,
    borderRadius: 20,
    paddingHorizontal: 22,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  optionTitle: { fontSize: 22, fontWeight: '600' },
  tick: { alignSelf: 'center' },
});

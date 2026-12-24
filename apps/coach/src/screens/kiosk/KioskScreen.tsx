import { useNavigation, useRoute } from '@react-navigation/native';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';

import { Text, fontFamilies, useAppTheme } from '@openmat/shared';

import { QrCode } from '../../components/QrCode';
import { checkInUrl } from '../../lib/live/frontDesk';
import {
  liveKiosk,
  type KioskClass,
  type KioskClasses,
  type KioskName,
  type KioskPerson,
} from '../../lib/live/kiosk';
import { sampleKiosk } from '../../lib/mocks/sampleKiosk';
import { gymInitials } from '../../lib/names';
import { useCoachData } from '../../lib/providers/CoachDataProvider';
import { Keypad } from './Keypad';
import { NameSearch } from './NameSearch';

type Who = Pick<KioskName, 'kind' | 'id'>;
/** Everyone checked in so far this turn, so a family can keep going. */
interface Done {
  names: string[];
  undo: string[];
  already: boolean;
  more: KioskName[];
}

type View_ =
  | { name: 'home' | 'find' | 'guest' | 'exit' }
  | { name: 'pickClass'; person: Who; classes: Pick<KioskClass, 'id' | 'title' | 'starts_at' | 'instructor_name'>[]; before: Done | null }
  | { name: 'done'; done: Done };

const HOME: View_ = { name: 'home' };
/** A code is good for 30–60 seconds, so an old one comes off the screen. */
const STALE_MS = 45_000;
const REFRESH_MS = 10_000;
const DONE_MS = 5_000;
/** Longer when there's a brother or sister to tap. */
const FAMILY_MS = 15_000;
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
 * The iPad by the door: tap your name and you're checked in. No PIN. People who
 * didn't book find their name, and phones can scan the code. Only leaving this
 * screen needs a PIN, and that one is the coach's.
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

  const [desk, setDesk] = useState<{ data: KioskClasses; people: KioskPerson[]; at: number } | null>(null);
  const [offline, setOffline] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [view, setView] = useState<View_>(HOME);
  const [query, setQuery] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [tapped, setTapped] = useState<string | null>(null);
  const [pin, setPin] = useState('');
  const [misses, setMisses] = useState(0);
  const [pausedUntil, setPausedUntil] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);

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
      const [data, people] = await Promise.all([api.classes(), api.people()]);
      setDesk({ data, people, at: Date.now() });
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

  const go = useCallback((next: View_) => {
    setView(next);
    setPin('');
    setQuery('');
    setMessage(null);
  }, []);
  const home = useCallback(() => go(HOME), [go]);

  // Clears itself for the next person, and if someone walks away halfway.
  useEffect(() => {
    if (view.name === 'home' && !message) return undefined;
    const wait = setTimeout(
      home,
      view.name === 'done' ? (view.done.more.length ? FAMILY_MS : DONE_MS) : view.name === 'guest' ? 8_000 : IDLE_MS,
    );
    return () => clearTimeout(wait);
  }, [home, message, pin, query, view]);

  const classes = desk?.data.classes ?? [];
  const shown = classes.find((item) => item.id === picked) ?? classes[0] ?? null;

  const tap = async (person: Who, classId: string | undefined, before: Done | null = null) => {
    if (busy) return;
    setBusy(true);
    setTapped(person.id);
    setMessage(null);
    try {
      const result = await api.tap({ kind: person.kind, id: person.id, classId });
      switch (result.status) {
        case 'checked_in':
          go({
            name: 'done',
            done: {
              names: [...(before?.names ?? []), ...result.names],
              undo: [...(before?.undo ?? []), ...result.undo],
              already: result.already && !before,
              more: result.more,
            },
          });
          void load();
          break;
        case 'pick_class':
          go({ name: 'pickClass', person, classes: result.classes, before });
          break;
        case 'no_class':
          home();
          setMessage('No class is open for check-in right now.');
          void load();
          break;
        default:
          setMessage('That didn’t work. Please ask a coach.');
      }
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'That didn’t work. Please try again.');
    } finally {
      setBusy(false);
      setTapped(null);
    }
  };

  const undo = async (ids: string[]) => {
    setBusy(true);
    try {
      await api.undo(ids);
      home();
      void load();
    } catch {
      home();
      setMessage('Couldn’t undo that. Please tell your coach.');
    } finally {
      setBusy(false);
    }
  };

  const leave = () => {
    if (!isSample) {
      // Bring the roster up to date for the coach.
      for (const item of classes) void loadAttendanceForClass(item.id);
    }
    navigation.goBack();
  };

  const wide = width >= 900;
  const phone = width < 600;
  const paused = pausedUntil > now;
  const fresh = desk ? now - desk.at < STALE_MS : false;
  const people = (desk?.people ?? []).filter((person) => person.class_id === shown?.id);
  const gym = desk?.data.academy_name ?? liveAcademy?.academyName ?? '';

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

  const problem = message ? (
    <Text accessibilityLiveRegion="polite" style={[styles.big, styles.centerText, { color: colors.error }]}>
      {message}
    </Text>
  ) : null;

  if (view.name === 'done' || view.name === 'guest') {
    const done = view.name === 'done' ? view.done : null;
    return frame(
      <>
        <Svg width={phone ? 104 : 148} height={phone ? 104 : 148} viewBox="0 0 120 120" style={styles.tick}>
          <Circle cx={60} cy={60} r={60} fill={colors.success} />
          <Path d="M36 62l17 17 32-36" fill="none" stroke="#06210F" strokeWidth={10} strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
        <Text accessibilityLiveRegion="assertive" style={[phone ? styles.hero : styles.heroBig, styles.centerText]}>
          {done ? `Hi ${list(done.names)}!` : 'Welcome!'}
        </Text>
        <Text style={[styles.bigger, styles.centerText]} muted>
          {!done
            ? 'Glad you came. Say hi to a coach and they’ll get you started.'
            : done.already
              ? 'You’re already checked in. Have a great class.'
              : 'You’re checked in. Have a great class.'}
        </Text>
        {done && done.more.length > 0 ? (
          <View style={styles.more}>
            <Text style={[styles.bigger, styles.strong, styles.centerText]}>Anyone else here?</Text>
            {done.more.map((person) => (
              <Row
                key={person.id}
                title={person.name}
                note={tapped === person.id ? 'Checking in…' : 'Tap to check in'}
                label={`Check in ${person.name}`}
                disabled={busy}
                onPress={() => void tap(person, classes.length > 1 ? undefined : shown?.id, done)}
              />
            ))}
          </View>
        ) : null}
        {problem}
        <View style={styles.more}>
          <Big label="Done" onPress={home} />
          {done && done.undo.length > 0 ? (
            <Big label="Oops, that’s not me" quiet disabled={busy} onPress={() => void undo(done.undo)} />
          ) : null}
        </View>
      </>,
    );
  }

  if (view.name === 'pickClass') {
    return frame(
      <>
        <Text style={[styles.hero, styles.centerText]}>Which class?</Text>
        {view.classes.map((item) => (
          <Row
            key={item.id}
            title={item.title}
            note={clock(item.starts_at)}
            label={`${item.title}, ${clock(item.starts_at)}`}
            disabled={busy}
            onPress={() => void tap(view.person, item.id, view.before)}
          />
        ))}
        {problem}
        <Big label="Back" quiet onPress={home} />
      </>,
    );
  }

  if (view.name === 'exit') {
    return frame(
      <View style={[styles.panel, { backgroundColor: colors.elevatedSurface }]}>
        <Text style={[styles.bigger, styles.centerText, styles.strong]}>Coach PIN</Text>
        <Text variant="body" accessibilityLiveRegion="polite" muted={!message && !paused} style={[styles.centerText, message || paused ? { color: colors.error } : null]}>
          {paused
            ? `Too many tries. Wait ${Math.max(1, Math.ceil((pausedUntil - now) / 1000))} seconds.`
            : (message ?? 'Only coaches need this. Students just tap their name.')}
        </Text>
        <Keypad
          value={pin}
          keyHeight={Math.max(58, Math.min(80, Math.round((height - 440) / 4.6)))}
          disabled={paused}
          onChange={(next) => {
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
        <Big label="Back to check-in" quiet onPress={home} />
      </View>,
    );
  }

  const pad = {
    paddingTop: insets.top + (phone ? 12 : 28),
    paddingBottom: insets.bottom + (phone ? 12 : 24),
    paddingLeft: insets.left + (phone ? 16 : 32),
    paddingRight: insets.right + (phone ? 16 : 32),
  };

  if (view.name === 'find') {
    return (
      <View style={[styles.page, pad, { backgroundColor: colors.primaryBackground }]}>
        <View style={[styles.findBox, wide && styles.findWide]}>
          <View style={styles.findHead}>
            <Big label="Back" quiet onPress={home} />
            <Text style={phone ? styles.big : styles.hero}>Find your name</Text>
          </View>
          <Text style={styles.big} muted>
            Didn’t book? No problem, you can still train.
          </Text>
          {problem}
          <NameSearch
            query={query}
            onQuery={setQuery}
            find={api.find}
            busy={busy}
            keyHeight={phone || height < 900 ? 52 : 74}
            onPick={(person) => void tap(person, undefined)}
          />
        </View>
      </View>
    );
  }

  const header = (
    <View style={styles.header}>
      {gym ? (
        <View style={[styles.logo, { backgroundColor: colors.text }]} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
          <Text style={[styles.logoText, { color: colors.primaryBackground }]} numberOfLines={1}>
            {gymInitials(gym)}
          </Text>
        </View>
      ) : null}
      <View style={styles.flex}>
        <Text style={[styles.big, styles.strong]} numberOfLines={1}>
          {gym}
        </Text>
        {shown ? (
          <Text style={styles.sub} muted numberOfLines={2}>
            {shown.title}, {clock(shown.starts_at)}
          </Text>
        ) : null}
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Coaches: leave this screen"
        hitSlop={8}
        style={styles.coaches}
        onPress={() => go({ name: 'exit' })}
      >
        <Text style={styles.sub} muted>
          Coaches
        </Text>
      </Pressable>
    </View>
  );

  const connection =
    offline && !fresh ? (
      <Text style={[styles.sub, { color: colors.error }]}>
        No connection. Check the Wi-Fi. This screen fixes itself once it’s back.
      </Text>
    ) : null;

  if (!shown) {
    return (
      <View style={[styles.page, pad, { backgroundColor: colors.primaryBackground }]}>
        {header}
        <View style={styles.closed}>
          <Text style={[phone ? styles.hero : styles.heroBig, styles.centerText]}>
            {desk ? 'Check-in isn’t open yet' : 'Getting today’s classes…'}
          </Text>
          {desk?.data.next ? (
            <Text style={[styles.bigger, styles.centerText]} muted>
              Next: {desk.data.next.title},{' '}
              {new Date(desk.data.next.starts_at).toLocaleDateString([], { weekday: 'long' })} at {clock(desk.data.next.starts_at)}.{'\n'}
              Check-in opens at {clock(desk.data.next.opens_at)}.
            </Text>
          ) : null}
          {desk ? (
            <Text style={[styles.big, styles.centerText]} muted>
              This screen switches on by itself.
            </Text>
          ) : null}
          {problem}
          {connection}
        </View>
      </View>
    );
  }

  const chips =
    classes.length > 1 ? (
      <View style={styles.chips}>
        {classes.map((item) => {
          const on = item.id === shown.id;
          return (
            <Pressable
              key={item.id}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              accessibilityLabel={`Show names for ${item.title}`}
              onPress={() => setPicked(item.id)}
            >
              <View style={[styles.chip, { borderColor: on ? colors.text : colors.border, backgroundColor: on ? colors.text : 'transparent' }]}>
                <Text style={[styles.sub, { color: on ? colors.primaryBackground : colors.text }]}>
                  {item.title}, {clock(item.starts_at)}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </View>
    ) : null;

  const tiles = (
    <ScrollView style={styles.flex} contentContainerStyle={styles.tiles}>
      {people.length === 0 ? (
        <Text style={[styles.bigger, styles.empty]} muted>
          Nobody booked this class. Tap “I’m not on the list” to check in.
        </Text>
      ) : (
        people.map((person) => (
          <Pressable
            key={person.id}
            style={phone ? styles.tileFull : styles.tileHalf}
            accessibilityRole="button"
            accessibilityState={{ disabled: person.here }}
            accessibilityLabel={`${person.name}${person.note ? `, ${person.note}` : ''}${person.here ? ', already here' : ''}`}
            disabled={person.here || busy}
            onPress={() => void tap(person, shown.id)}
          >
            {({ pressed }) => (
              <View
                style={[
                  styles.tile,
                  phone && styles.tilePhone,
                  {
                    backgroundColor: person.here ? '#0F2417' : pressed || tapped === person.id ? colors.goldMuted : colors.elevatedSurface,
                  },
                ]}
              >
                <View style={[styles.circle, { backgroundColor: person.here ? colors.success : colors.text }]}>
                  <Text style={[styles.initial, { color: person.here ? '#06210F' : colors.primaryBackground }]}>
                    {person.here ? '✓' : person.name[0]?.toUpperCase()}
                  </Text>
                </View>
                <View style={styles.flex}>
                  <Text style={styles.tileName} numberOfLines={1}>
                    {person.name}
                  </Text>
                  {person.here ? (
                    <Text style={[styles.sub, { color: '#7BE0A0' }]}>Here</Text>
                  ) : person.note ? (
                    <Text style={styles.sub} muted>
                      {person.note}
                    </Text>
                  ) : null}
                </View>
              </View>
            )}
          </Pressable>
        ))
      )}
    </ScrollView>
  );

  const other = (
    <View style={[styles.other, phone && styles.otherPhone]}>
      <View style={styles.flexButton}>
        <Big label="I’m not on the list" onPress={() => go({ name: 'find' })} />
      </View>
      <View style={styles.flexButton}>
        <Big label="First time here?" quiet onPress={() => go({ name: 'guest' })} />
      </View>
    </View>
  );

  const code =
    fresh && !phone ? (
      <View style={[styles.code, wide && styles.codeWide, { backgroundColor: colors.elevatedSurface }]}>
        <View style={styles.qrCard}>
          <QrCode value={checkInUrl(shown.token)} size={wide ? Math.min(260, height * 0.34) : 176} />
        </View>
        <View style={wide ? null : styles.flex}>
          <Text style={[styles.bigger, styles.strong]}>Or scan with your phone</Text>
          <Text style={styles.big} muted>
            Parents can check in everyone at once.
          </Text>
        </View>
      </View>
    ) : null;

  return (
    <View style={[styles.page, pad, { backgroundColor: colors.primaryBackground }]}>
      {header}
      {chips}
      <View style={[styles.flex, styles.gap, wide && styles.columns]}>
        <View style={[styles.flex, styles.gap]}>
          <Text style={phone ? styles.hero : styles.heroBig}>Tap your name</Text>
          {problem}
          {connection}
          {tiles}
          {other}
        </View>
        {code}
      </View>
    </View>
  );
}

/** A button a kid can hit from a step away. */
function Big({ label, quiet = false, disabled = false, onPress }: { label: string; quiet?: boolean; disabled?: boolean; onPress: () => void }) {
  const { colors } = useAppTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={onPress}>
      {({ pressed }) => (
        <View style={[styles.bigButton, { backgroundColor: quiet ? colors.goldMuted : colors.text, opacity: pressed || disabled ? 0.7 : 1 }]}>
          <Text style={[styles.big, styles.strong, styles.centerText, { color: quiet ? colors.text : colors.primaryBackground }]}>{label}</Text>
        </View>
      )}
    </Pressable>
  );
}

/** A wide button with a name and what tapping it does. */
function Row({
  title,
  note,
  label,
  disabled,
  onPress,
}: {
  title: string;
  note: string;
  label: string;
  disabled: boolean;
  onPress: () => void;
}) {
  const { colors } = useAppTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={onPress}>
      {({ pressed }) => (
        <View style={[styles.option, { backgroundColor: pressed ? colors.goldMuted : colors.elevatedSurface }]}>
          <Text style={[styles.tileName, styles.shrink]}>{title}</Text>
          <Text style={styles.sub} muted>
            {note}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, gap: 20 },
  gap: { gap: 20 },
  columns: { flexDirection: 'row', gap: 32 },
  center: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20 },
  narrow: { width: '100%', maxWidth: 560, gap: 18 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  logo: { minWidth: 68, height: 68, borderRadius: 18, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center' },
  logoText: { fontFamily: fontFamilies.display, fontSize: 24, lineHeight: 32 },
  coaches: { minHeight: 52, justifyContent: 'center', paddingLeft: 12 },
  heroBig: { fontFamily: fontFamilies.display, fontSize: 54, lineHeight: 64 },
  hero: { fontFamily: fontFamilies.display, fontSize: 36, lineHeight: 44 },
  bigger: { fontSize: 25, lineHeight: 34 },
  big: { fontSize: 21, lineHeight: 29 },
  sub: { fontSize: 18, lineHeight: 25 },
  strong: { fontWeight: '600' },
  centerText: { textAlign: 'center' },
  empty: { padding: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  chip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 18, minHeight: 50, justifyContent: 'center' },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 14 },
  tileHalf: { width: '49%' },
  tileFull: { width: '100%' },
  tile: { height: 100, borderRadius: 24, paddingHorizontal: 18, flexDirection: 'row', alignItems: 'center', gap: 16 },
  tilePhone: { height: 80 },
  circle: { width: 58, height: 58, borderRadius: 29, alignItems: 'center', justifyContent: 'center' },
  initial: { fontSize: 27, lineHeight: 34, fontWeight: '600' },
  tileName: { fontSize: 26, lineHeight: 33, fontWeight: '600' },
  other: { flexDirection: 'row', gap: 14 },
  otherPhone: { gap: 10 },
  flexButton: { flexGrow: 1, flexShrink: 1, flexBasis: 0 },
  code: { borderRadius: 28, padding: 20, flexDirection: 'row', alignItems: 'center', gap: 24 },
  codeWide: { flexDirection: 'column', alignItems: 'flex-start', justifyContent: 'center', width: 330 },
  qrCard: { backgroundColor: '#FFFFFF', borderRadius: 20, padding: 12 },
  closed: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 18 },
  more: { gap: 12, marginTop: 8 },
  panel: { borderRadius: 28, padding: 24, gap: 18 },
  findBox: { flex: 1, gap: 16 },
  findWide: { width: '100%', maxWidth: 860, alignSelf: 'center' },
  findHead: { flexDirection: 'row', alignItems: 'center', gap: 18 },
  flex: { flex: 1 },
  shrink: { flexShrink: 1 },
  option: {
    minHeight: 84,
    borderRadius: 22,
    paddingHorizontal: 24,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  bigButton: { minHeight: 70, borderRadius: 20, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center' },
  tick: { alignSelf: 'center' },
});

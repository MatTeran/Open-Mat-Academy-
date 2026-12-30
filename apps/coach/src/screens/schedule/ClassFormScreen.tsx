import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import {
  Banner,
  Button,
  CLASS_LEVEL_LABELS,
  Card,
  Input,
  Screen,
  Spacer,
  Text,
  WEEK_DAYS,
  addDaysToKey,
  formatDay,
  listDays,
  parseDay,
  radii,
  spacing,
  useAppTheme,
  useAuth,
  weekDayOf,
  type ClassAudience,
  type ClassLevel,
  type CoachClass,
  type CreateClassInput,
  type GiType,
} from '@openmat/shared';

import { localDateKey } from '../../lib/live/coachLive';
import { useCoachData } from '../../lib/providers/CoachDataProvider';
import type { DashboardStackParamList, ScheduleStackParamList } from '../../navigation/types';
import { formatClock, parseClock } from '../../utils/clock';
import { WeeklyChoice } from './WeeklyChoice';

type Props =
  | NativeStackScreenProps<ScheduleStackParamList, 'ClassForm'>
  | NativeStackScreenProps<DashboardStackParamList, 'ClassForm'>;

const LEVELS = Object.entries(CLASS_LEVEL_LABELS) as [ClassLevel, string][];
const AUDIENCES: [ClassAudience, string][] = [
  ['adults', 'Adults'],
  ['kids', 'Kids'],
  ['all', 'Everyone'],
];
const GI_TYPES: [GiType, string][] = [
  ['gi', 'Gi'],
  ['no_gi', 'No-Gi'],
  ['gi_no_gi', 'Gi or No-Gi'],
  ['none', 'Neither'],
];

export function ClassFormScreen({ navigation, route }: Props) {
  const { user } = useAuth();
  const { isSample, getClass, createClass, createWeeklyClass, updateClass, updateClassesFrom } = useCoachData();
  // Kept from when the screen opened: saving can reload the schedule underneath.
  const [existing] = useState(() => (route.params?.classId ? getClass(route.params.classId) : undefined));
  const today = localDateKey();

  const [title, setTitle] = useState(existing?.title ?? '');
  const [startTime, setStartTime] = useState(formatClock(existing?.startTime ?? '18:00'));
  const [endTime, setEndTime] = useState(formatClock(existing?.endTime ?? '19:00'));
  const [instructorName, setInstructorName] = useState(
    existing?.instructorName ?? (isSample ? 'Coach Rivera' : (user?.fullName ?? '')),
  );
  const [weekly, setWeekly] = useState(true);
  const [days, setDays] = useState<number[]>([]);
  const [date, setDate] = useState(formatDay(existing?.date ?? today));
  const [capacity, setCapacity] = useState(String(existing?.capacity ?? 20));
  const [level, setLevel] = useState<ClassLevel>(existing?.level ?? 'adult_bjj');
  const [audience, setAudience] = useState<ClassAudience>(existing?.audience ?? 'adults');
  const [giType, setGiType] = useState<GiType>(existing?.giType ?? 'gi');
  const [showMore, setShowMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [added, setAdded] = useState<CoachClass[] | null>(null);
  const [asking, setAsking] = useState<CreateClassInput | null>(null);

  const repeats = !existing && weekly;

  // The message goes away as soon as they fix something.
  useEffect(() => setError(null), [title, startTime, endTime, instructorName, weekly, days, date, capacity]);
  // An untouched day keeps its exact date, even one in the past.
  const day = existing && date === formatDay(existing.date) ? existing.date : parseDay(date, today);

  /** The class as typed, or what's wrong with it. */
  const read = (): CreateClassInput | string => {
    const start = parseClock(startTime);
    const end = parseClock(endTime);
    if (!title.trim()) return 'Give the class a name.';
    if (!start || !end) return 'Type the start and end like 5:30 PM.';
    if (end <= start) return 'The class has to end after it starts.';
    if (!instructorName.trim()) return 'Who’s teaching?';
    if (repeats && days.length === 0) return 'Pick at least one day.';
    if (!repeats && !day) return 'Type the day like Jan 14.';
    if (!repeats && day && day < today && day !== existing?.date) return 'That day has already passed.';
    if (!/^\d+$/.test(capacity.trim()) || Number(capacity) <= 0) return 'Class size has to be a number above zero.';
    const now = new Date();
    const clock = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    return {
      title: title.trim(),
      // A class that already ended today starts repeating tomorrow.
      date: repeats ? (end <= clock ? addDaysToKey(today, 1) : today) : (day as string),
      startTime: start,
      endTime: end,
      instructorName: instructorName.trim(),
      giType,
      level,
      audience,
      capacity: Number(capacity),
      isOpenMat: level === 'open_mat',
      isSeminar: level === 'seminar',
      recurrence: 'none',
    };
  };

  /** Only what the coach changed, so other days keep their own edits. */
  const changes = (input: CreateClassInput) =>
    Object.fromEntries(
      Object.entries(input).filter(
        ([key, value]) => key !== 'recurrence' && value !== existing?.[key as keyof CoachClass],
      ),
    ) as Partial<CreateClassInput>;

  const onSave = async () => {
    const input = read();
    if (typeof input === 'string') {
      setError(input);
      return;
    }
    setError(null);
    if (existing && Object.keys(changes(input)).length === 0) {
      navigation.goBack();
      return;
    }
    // Moving one class to another day is always just that class.
    if (existing?.seriesId && input.date === existing.date) {
      setAsking(input);
      return;
    }
    setLoading(true);
    try {
      if (existing) {
        await updateClass(existing.id, changes(input));
        navigation.goBack();
      } else {
        setAdded(repeats ? await createWeeklyClass(input, days) : [await createClass(input)]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'That didn’t save. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  if (asking && existing) {
    return (
      <WeeklyChoice
        title="Change which classes?"
        subtitle={`${existing.title}, ${formatClock(existing.startTime)}`}
        date={existing.date}
        oneNote="The other days stay the same."
        allNote="This one and every one after it."
        keepLabel="Don’t change anything"
        onOne={async () => {
          await updateClass(existing.id, changes(asking));
          navigation.goBack();
        }}
        onAll={async () => {
          await updateClassesFrom(existing.id, changes(asking));
          navigation.goBack();
        }}
        onKeep={() => navigation.goBack()}
      />
    );
  }

  if (added) {
    return (
      <Screen scroll>
        <Text variant="title">Added to your schedule</Text>
        <Spacer size="xs" />
        <Text variant="body" muted>
          {repeats ? `Every ${listDays(days)}, ${startTime}.` : `${formatDay(added[0].date)}, ${startTime}.`}
        </Text>
        <Spacer size="lg" />
        {repeats ? (
          <>
            <Text variant="subtitle">Coming up</Text>
            <Spacer size="sm" />
          </>
        ) : null}
        {added.slice(0, 4).map((item) => (
          <View key={item.id}>
            <Card elevated>
              <Text variant="subtitle">{item.title}</Text>
              <Text variant="caption" muted>
                {formatDay(item.date)}, {formatClock(item.startTime)}
              </Text>
            </Card>
            <Spacer size="sm" />
          </View>
        ))}
        {repeats ? (
          <Text variant="body" muted>
            Need a day off? Tap that class in your schedule.
          </Text>
        ) : null}
        <Spacer size="xl" />
        <Button label="Done" onPress={() => navigation.goBack()} />
        <Spacer size="sm" />
        <Button
          label="Add another class"
          variant="secondary"
          onPress={() => {
            setAdded(null);
            setTitle('');
            setDays([]);
          }}
        />
        <Spacer size="xl" />
      </Screen>
    );
  }

  return (
    <Screen scroll keyboard>
      <Text variant="title">{existing ? 'Change class' : 'New class'}</Text>
      <Spacer size="lg" />

      <Input label="Class name" placeholder="Kids Jiu Jitsu" value={title} onChangeText={setTitle} />
      <Spacer size="md" />
      <View style={styles.pair}>
        <View style={styles.half}>
          <Input label="Starts" value={startTime} onChangeText={setStartTime} />
        </View>
        <View style={styles.half}>
          <Input label="Ends" value={endTime} onChangeText={setEndTime} />
        </View>
      </View>
      <Spacer size="md" />
      <Input label="Coach" value={instructorName} onChangeText={setInstructorName} />

      {!existing ? (
        <>
          <Spacer size="lg" />
          <Text variant="subtitle">How often?</Text>
          <Spacer size="sm" />
          <View style={styles.pair}>
            <Choice wide label="Every week" active={weekly} onPress={() => setWeekly(true)} />
            <Choice wide label="Just once" active={!weekly} onPress={() => setWeekly(false)} />
          </View>
        </>
      ) : null}

      <Spacer size="lg" />
      {repeats ? (
        <>
          <Text variant="subtitle">Which days?</Text>
          <Spacer size="sm" />
          <View style={styles.week}>
            {WEEK_DAYS.map((name, index) => {
              const number = index + 1;
              const active = days.includes(number);
              return (
                <Choice
                  key={name}
                  wide
                  label={name.slice(0, 3)}
                  spoken={name}
                  active={active}
                  onPress={() => setDays(active ? days.filter((item) => item !== number) : [...days, number])}
                />
              );
            })}
          </View>
          <Spacer size="md" />
          <Card>
            <Text variant="subtitle">{days.length ? `Every ${listDays(days)}` : 'Pick at least one day'}</Text>
            <Text variant="caption" muted>
              It stays on your schedule until you stop it.
            </Text>
          </Card>
        </>
      ) : (
        <>
          <Input label="Which day?" placeholder="Jan 14" value={date} onChangeText={setDate} />
          <Spacer size="xs" />
          <Text variant="caption" muted>
            {day ? `${WEEK_DAYS[weekDayOf(day) - 1]}, ${formatDay(day).split(', ')[1]}` : 'Type it like Jan 14.'}
          </Text>
        </>
      )}

      <Spacer size="lg" />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="More options"
        accessibilityState={{ expanded: showMore }}
        onPress={() => setShowMore(!showMore)}
        style={styles.more}
      >
        <Text variant="subtitle" style={styles.underline}>
          {showMore ? 'Fewer options' : 'More options'}
        </Text>
        {!showMore ? (
          <Text variant="caption" muted>
            {[
              `${capacity} spots`,
              CLASS_LEVEL_LABELS[level],
              AUDIENCES.find(([key]) => key === audience)?.[1],
              GI_TYPES.find(([key]) => key === giType)?.[1],
            ].join(', ')}
          </Text>
        ) : null}
      </Pressable>
      {showMore ? (
        <>
          <Spacer size="md" />
          <Input label="How many can come?" keyboardType="number-pad" value={capacity} onChangeText={setCapacity} />
          <Options label="What kind of class?" options={LEVELS} value={level} onChange={setLevel} />
          <Options label="Who’s it for?" options={AUDIENCES} value={audience} onChange={setAudience} />
          <Options label="Gi or No-Gi?" options={GI_TYPES} value={giType} onChange={setGiType} />
        </>
      ) : null}

      <Spacer size="xl" />
      {error ? (
        <>
          <Banner message={error} />
          <Spacer size="md" />
        </>
      ) : null}
      <Button label={existing ? 'Save changes' : 'Add class'} loading={loading} onPress={() => void onSave()} />
      <Spacer size="xl" />
    </Screen>
  );
}

function Options<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: [T, string][];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <>
      <Spacer size="md" />
      <Text variant="label">{label}</Text>
      <Spacer size="xs" />
      <View style={styles.chips}>
        {options.map(([key, name]) => (
          <Choice key={key} label={name} active={key === value} onPress={() => onChange(key)} />
        ))}
      </View>
    </>
  );
}

function Choice({
  label,
  spoken,
  active,
  wide,
  onPress,
}: {
  label: string;
  spoken?: string;
  active: boolean;
  wide?: boolean;
  onPress: () => void;
}) {
  const { colors } = useAppTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={spoken ?? label}
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={[
        styles.choice,
        wide ? styles.wide : styles.chip,
        {
          backgroundColor: active ? colors.goldAccent : colors.cardBackground,
          borderColor: active ? colors.goldAccent : colors.border,
        },
      ]}
    >
      <Text variant="body" numberOfLines={1} style={{ color: active ? colors.primaryBackground : colors.text }}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pair: { flexDirection: 'row', gap: spacing.sm },
  half: { flex: 1 },
  week: { flexDirection: 'row', gap: 6 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  choice: { borderWidth: 1, borderRadius: radii.md, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  wide: { flex: 1 },
  chip: { paddingHorizontal: spacing.md },
  more: { minHeight: 44, justifyContent: 'center', gap: 2 },
  underline: { textDecorationLine: 'underline' },
});

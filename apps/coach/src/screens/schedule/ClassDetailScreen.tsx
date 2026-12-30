import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  Button,
  Card,
  Screen,
  Spacer,
  Text,
  formatDay,
  spacing,
  useAppTheme,
} from '@openmat/shared';

import { SectionHeader, StatusPill } from '../../components/ui/Motion';
import { formatClock, formatTimeRange } from '../../utils/schedule';
import { useCoachData } from '../../lib/providers/CoachDataProvider';
import type { ScheduleStackParamList } from '../../navigation/types';
import { WeeklyChoice } from './WeeklyChoice';

type Props = NativeStackScreenProps<ScheduleStackParamList, 'ClassDetail'>;

export function ClassDetailScreen({ navigation, route }: Props) {
  const { colors } = useAppTheme();
  const {
    getClass,
    getAttendanceForClass,
    loadAttendanceForClass,
    cancelClass,
    duplicateClass,
    stopClassesFrom,
  } = useCoachData();
  const [cancelling, setCancelling] = useState(false);

  useEffect(() => {
    void loadAttendanceForClass(route.params.classId);
  }, [loadAttendanceForClass, route.params.classId]);

  const classItem = getClass(route.params.classId);
  const roster = getAttendanceForClass(route.params.classId);

  if (!classItem) {
    return (
      <Screen>
        <Text variant="title">Class not found</Text>
      </Screen>
    );
  }

  if (cancelling) {
    const booked = classItem.reservedCount;
    return (
      <WeeklyChoice
        title={classItem.seriesId ? 'Cancel which classes?' : 'Cancel this class?'}
        subtitle={`${classItem.title}, ${formatClock(classItem.startTime)}`}
        date={classItem.date}
        oneNote={
          booked
            ? `${booked} ${booked === 1 ? 'student' : 'students'} booked. It will say Cancelled in their app.`
            : 'Nobody has booked this one yet.'
        }
        allNote="Takes it off your schedule. Past attendance is kept."
        keepLabel="Keep the class"
        onOne={async () => {
          await cancelClass(classItem.id);
          setCancelling(false);
        }}
        onAll={
          classItem.seriesId
            ? async () => {
                await stopClassesFrom(classItem.id);
                navigation.popToTop();
              }
            : undefined
        }
        onKeep={() => setCancelling(false)}
      />
    );
  }

  const reserved = roster.filter((item) => item.status === 'reserved');
  const waitlist = roster.filter((item) => item.status === 'waitlist');
  const checkedIn = roster.filter(
    (item) =>
      item.status === 'present' ||
      item.status === 'late' ||
      item.status === 'visitor' ||
      item.status === 'walk_in',
  );
  const attendancePercent =
    roster.length === 0
      ? 0
      : Math.round((checkedIn.length / Math.max(roster.length, 1)) * 100);

  return (
    <Screen scroll>
      <Text variant="hero">{classItem.title}</Text>
      <Spacer size="xs" />
      <Text variant="body" muted>
        {formatDay(classItem.date)} · {classItem.seriesId ? 'Every week · ' : ''}
        {formatTimeRange(classItem.startTime, classItem.endTime)}
      </Text>
      <Spacer size="sm" />
      <View style={styles.pills}>
        <StatusPill
          label={classItem.status}
          color={
            classItem.status === 'cancelled' ? colors.error : colors.success
          }
        />
        <StatusPill
          label={
            classItem.giType === 'gi'
              ? 'Gi'
              : classItem.giType === 'no_gi'
                ? 'No-Gi'
                : classItem.giType === 'gi_no_gi'
                  ? 'Gi / No-Gi'
                  : 'Open format'
          }
          color={colors.info}
        />
        <StatusPill label={classItem.audience} color={colors.highlightGold} />
        {classItem.isOpenMat ? (
          <StatusPill label="Open Mat" color={colors.warning} />
        ) : null}
        {classItem.isSeminar ? (
          <StatusPill label="Seminar" color="#A78BFA" />
        ) : null}
      </View>

      <Spacer size="lg" />
      <Card elevated>
        <View style={styles.stats}>
          <Stat label="Capacity" value={String(classItem.capacity)} />
          <Stat label="Reserved" value={String(classItem.reservedCount)} />
          <Stat label="Checked In" value={String(checkedIn.length)} />
          <Stat label="Waitlist" value={String(waitlist.length)} />
          <Stat label="Attendance" value={`${attendancePercent}%`} />
          <Stat label="Instructor" value={classItem.instructorName} />
        </View>
      </Card>

      <Spacer size="lg" />
      <SectionHeader title="Roster" />
      <Card>
        <Text variant="subtitle">Reservations ({reserved.length})</Text>
        <Spacer size="xs" />
        {reserved.length === 0 ? (
          <Text variant="caption" muted>
            No reservations yet.
          </Text>
        ) : (
          reserved.map((item) => (
            <Text key={item.id} variant="body">
              {item.memberName}
            </Text>
          ))
        )}
        <Spacer size="md" />
        <Text variant="subtitle">Waitlist ({waitlist.length})</Text>
        <Spacer size="xs" />
        {waitlist.length === 0 ? (
          <Text variant="caption" muted>
            Waitlist empty.
          </Text>
        ) : (
          waitlist.map((item) => (
            <Text key={item.id} variant="body">
              {item.memberName}
            </Text>
          ))
        )}
        <Spacer size="md" />
        <Text variant="subtitle">Checked In ({checkedIn.length})</Text>
        <Spacer size="xs" />
        {checkedIn.length === 0 ? (
          <Text variant="caption" muted>
            No check-ins yet.
          </Text>
        ) : (
          checkedIn.map((item) => (
            <Text key={item.id} variant="body">
              {item.memberName} · {item.status}
            </Text>
          ))
        )}
      </Card>

      <Spacer size="lg" />
      <Button
        label="Start check-in"
        onPress={() =>
          navigation.navigate('CheckIn', { classId: classItem.id })
        }
      />
      <Spacer size="sm" />
      <Button
        label="Change class"
        variant="secondary"
        onPress={() =>
          navigation.navigate('ClassForm', { classId: classItem.id })
        }
      />
      <Spacer size="sm" />
      <Button
        label="Copy class"
        variant="outlineGold"
        onPress={async () => {
          const copy = await duplicateClass(classItem.id);
          if (copy) {
            navigation.replace('ClassDetail', { classId: copy.id });
          }
        }}
      />
      <Spacer size="sm" />
      <Button
        label="Cancel class"
        variant="ghost"
        disabled={classItem.status === 'cancelled'}
        onPress={() => setCancelling(true)}
      />
      <Spacer size="xl" />
    </Screen>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <Text variant="caption" muted>
        {label}
      </Text>
      <Text variant="subtitle">{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pills: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  stats: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
  },
  stat: {
    width: '45%',
    gap: 4,
  },
});

import type { NavigationProp } from '@react-navigation/native';
import { useNavigation } from '@react-navigation/native';
import { useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, View } from 'react-native';

import { Banner, Button, Card, Screen, Spacer, Text, spacing, useAppTheme } from '@openmat/shared';

import type { RecentStudent } from '../../lib/live/gymLook';
import {
  aboutRecent,
  aboutStudent,
  useNewStudents,
  useRecentStudents,
  type NewStudent,
} from '../../lib/live/newStudents';

/** One tap lets someone in, kids included. */
export function NewStudentsScreen() {
  const { colors } = useAppTheme();
  const { students, error, load, review } = useNewStudents();
  const { recent, load: loadRecent, remove } = useRecentStudents();
  const navigation = useNavigation<NavigationProp<{ InviteStudents: undefined }>>();
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const answer = async (student: NewStudent, letIn: boolean) => {
    setBusy(student.membership_id);
    setProblem(null);
    try {
      await review(student, letIn);
      if (letIn) void loadRecent();
    } catch (err) {
      setProblem(err instanceof Error ? err.message : 'Please try again.');
    } finally {
      setBusy(null);
    }
  };

  // Teens are left out: a coach looks at each of them.
  const grownUps = (students ?? []).filter((student) => !student.teen);
  const letAllIn = async () => {
    setBusy('all');
    setProblem(null);
    try {
      for (const student of grownUps) await review(student, true);
    } catch (err) {
      setProblem(err instanceof Error ? err.message : 'Please try again.');
    } finally {
      setBusy(null);
      void loadRecent();
    }
  };

  const takeOff = (student: RecentStudent) =>
    Alert.alert(
      `Remove ${student.name}?`,
      'They and their kids lose access, and any classes they booked are freed up. If they used your code, make a new one so they can’t use it again.',
      [
        { text: 'Go back', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: () => {
            setBusy(student.membership_id);
            setProblem(null);
            remove(student)
              .catch((err: unknown) => setProblem(err instanceof Error ? err.message : 'Please try again.'))
              .finally(() => setBusy(null));
          },
        },
      ],
    );

  const turnAway = (student: NewStudent) =>
    Alert.alert(`${student.name} isn’t a student?`, 'They’ll be taken off this list. They can ask to join again.', [
      { text: 'Go back', style: 'cancel' },
      { text: 'Not a student', style: 'destructive', onPress: () => void answer(student, false) },
    ]);

  return (
    <Screen scroll flushTop>
      <Text variant="body" muted>
        Only let in people you know. Their kids come in with them.
      </Text>
      <Spacer size="lg" />
      {(problem ?? error) ? (
        <>
          <Banner tone="error" message={problem ?? error ?? ''} />
          <Spacer size="md" />
        </>
      ) : null}
      {students === null ? (
        error ? (
          <Button label="Try again" onPress={() => void load()} />
        ) : (
          <ActivityIndicator color={colors.goldAccent} />
        )
      ) : students.length === 0 ? (
        <Text variant="subtitle">Nobody is waiting. You’re all caught up.</Text>
      ) : (
        <View style={styles.list}>
          {grownUps.length > 1 && grownUps.length < (students?.length ?? 0) ? (
            <Text variant="body" muted>
              Teens who signed up on their own aren’t included. Look at each one below.
            </Text>
          ) : null}
          {grownUps.length > 1 ? (
            <Button
              label={grownUps.length === 2 ? 'Let both in' : `Let all ${grownUps.length} in`}
              loading={busy === 'all'}
              disabled={busy !== null}
              onPress={() => void letAllIn()}
            />
          ) : null}
          {students.map((student) => (
            <Card key={student.membership_id}>
              <Text variant="subtitle">{student.name}</Text>
              <Text variant="body" muted>
                {aboutStudent(student)}
              </Text>
              {student.email ? (
                <Text variant="body" muted>
                  {student.email}
                </Text>
              ) : null}
              <Spacer size="md" />
              <Button
                label="Let them in"
                accessibilityLabel={`Let ${student.name} in`}
                loading={busy === student.membership_id}
                disabled={busy !== null}
                onPress={() => void answer(student, true)}
              />
              <Spacer size="xs" />
              <Button
                label="Not a student"
                accessibilityLabel={`${student.name} is not a student`}
                variant="ghost"
                disabled={busy !== null}
                onPress={() => turnAway(student)}
              />
            </Card>
          ))}
        </View>
      )}

      {recent.length > 0 ? (
        <>
          <Spacer size="xl" />
          <Text variant="subtitle">Joined this week</Text>
          <Spacer size="sm" />
          <View style={styles.list}>
            {recent.map((student) => (
              <Card key={student.membership_id}>
                <Text variant="subtitle">{student.name}</Text>
                <Text variant="body" muted>
                  {aboutRecent(student)}
                </Text>
                <Spacer size="xs" />
                <Button
                  label="Remove"
                  accessibilityLabel={`Remove ${student.name}`}
                  variant="ghost"
                  loading={busy === student.membership_id}
                  disabled={busy !== null}
                  onPress={() => takeOff(student)}
                />
              </Card>
            ))}
          </View>
        </>
      ) : null}

      <Spacer size="xl" />
      <Text variant="body" muted>
        Tired of approving people? Share your code and students join by themselves.
      </Text>
      <Spacer size="sm" />
      <Button label="Invite students" variant="secondary" onPress={() => navigation.navigate('InviteStudents')} />
      <Spacer size="xl" />
    </Screen>
  );
}

const styles = StyleSheet.create({ list: { gap: spacing.md } });

import { useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, View } from 'react-native';

import { Banner, Button, Card, Screen, Spacer, Text, spacing, useAppTheme } from '@openmat/shared';

import { aboutStudent, useNewStudents, type NewStudent } from '../../lib/live/newStudents';

/** One tap lets someone in, kids included. */
export function NewStudentsScreen() {
  const { colors } = useAppTheme();
  const { students, error, load, review } = useNewStudents();
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const answer = async (student: NewStudent, letIn: boolean) => {
    setBusy(student.membership_id);
    setProblem(null);
    try {
      await review(student, letIn);
    } catch (err) {
      setProblem(err instanceof Error ? err.message : 'Please try again.');
    } finally {
      setBusy(null);
    }
  };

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
    </Screen>
  );
}

const styles = StyleSheet.create({ list: { gap: spacing.md } });

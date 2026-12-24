import { StyleSheet, View } from 'react-native';

import { Button, Card, Spacer, Text } from '@openmat/shared';

import { useNewStudents } from '../../lib/live/newStudents';

/** Only shows when someone is waiting to be let in. */
export function NewStudentsCard({ onOpen }: { onOpen: () => void }) {
  const { students } = useNewStudents();
  if (!students?.length) {
    return null;
  }
  const one = students.length === 1;
  return (
    <>
      <Card elevated>
        <View style={styles.copy}>
          <Text variant="subtitle">
            {one ? '1 new student is waiting' : `${students.length} new students are waiting`}
          </Text>
          <Text variant="body" muted>
            {students.slice(0, 3).map((item) => item.name).join(', ')}
            {students.length > 3 ? ` and ${students.length - 3} more` : ''}
          </Text>
          <Button label={one ? 'Let them in' : 'See who’s waiting'} onPress={onOpen} />
        </View>
      </Card>
      <Spacer size="lg" />
    </>
  );
}

const styles = StyleSheet.create({ copy: { gap: 12 } });

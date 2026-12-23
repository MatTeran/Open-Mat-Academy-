import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, Card, Spacer, Text, spacing } from '@openmat/shared';

import { fetchStudentPins, newStudentPin, type CheckInPin } from '../../lib/live/kiosk';
import { newSamplePin, samplePins } from '../../lib/mocks/sampleKiosk';
import { useCoachData } from '../../lib/providers/CoachDataProvider';
import { SectionHeader } from '../ui/Motion';

/** A student's front-desk PIN, and their kids', for when they forget it. */
export function CheckInPinCard({ memberId, memberName }: { memberId: string; memberName: string }) {
  const { isSample, liveAcademy, members } = useCoachData();
  const academyId = liveAcademy?.academyId ?? null;
  const [people, setPeople] = useState<CheckInPin[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (isSample) {
      setPeople(samplePins({ id: memberId, fullName: memberName }, Math.max(0, members.findIndex((item) => item.id === memberId))));
      return;
    }
    if (!academyId) return;
    try {
      setPeople(await fetchStudentPins(academyId, memberId));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load the PIN.');
    }
  }, [academyId, isSample, memberId, memberName, members]);

  useEffect(() => {
    void load();
  }, [load]);

  const replace = async (person: CheckInPin) => {
    setBusy(person.id);
    setError(null);
    try {
      const pin = isSample || !academyId ? newSamplePin(person.id) : await newStudentPin(academyId, person);
      setPeople((current) => (current ?? []).map((item) => (item.id === person.id ? { ...item, pin } : item)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not change the PIN.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card>
      <SectionHeader title="Check-in PIN" />
      <Text variant="caption" muted>
        For the front-desk iPad. A new PIN works right away and shows in the student’s app.
      </Text>
      {(people ?? []).map((person) => (
        <View key={person.id} style={styles.person}>
          <View style={styles.row}>
            <Text variant="subtitle" style={styles.name}>
              {person.name}
            </Text>
            <Text style={styles.pin} accessibilityLabel={`PIN ${person.pin.split('').join(' ')}`}>
              {person.pin}
            </Text>
          </View>
          <Button
            label={`Give ${person.name.split(' ')[0]} a new PIN`}
            variant="secondary"
            loading={busy === person.id}
            onPress={() => void replace(person)}
          />
        </View>
      ))}
      {people && people.length === 0 ? (
        <Text variant="caption" muted>
          They’ll get a PIN once you approve them.
        </Text>
      ) : null}
      {error ? (
        <>
          <Spacer size="sm" />
          <Text variant="caption">{error}</Text>
        </>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  person: { marginTop: spacing.md, gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  name: { flex: 1 },
  pin: { fontSize: 28, fontWeight: '700', letterSpacing: 4 },
});

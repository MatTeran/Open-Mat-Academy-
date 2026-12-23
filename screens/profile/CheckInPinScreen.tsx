import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { Button, Card, Input, Screen, Spacer, Text } from '../../components';
import { useAppTheme } from '../../hooks';
import { useMembership } from '../../lib/providers/MembershipProvider';
import { useProfile } from '../../lib/providers/ProfileProvider';
import { spacing } from '../../lib/theme';
import { fetchMyCheckInPins, saveMyCheckInPin, type CheckInPin } from '../../services/supabase/liveData';
import type { ProfileStackParamList } from '../../types/navigation';

type Props = NativeStackScreenProps<ProfileStackParamList, 'CheckInPin'>;

const SAMPLE_PINS = ['5678', '1234', '4071', '6392', '8257'];

/** PINs for the front-desk iPad: yours, and one for each person on your account. */
export function CheckInPinScreen({ navigation }: Props) {
  const { colors } = useAppTheme();
  const { isSample, liveAcademyId } = useMembership();
  const { hub } = useProfile();
  const [people, setPeople] = useState<CheckInPin[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (isSample) {
      setPeople([
        { kind: 'member', id: 'me', name: 'You', pin: SAMPLE_PINS[0] },
        ...hub.familyMembers.map((member, index) => ({
          kind: 'family' as const,
          id: member.id,
          name: member.fullName,
          pin: SAMPLE_PINS[index + 1] ?? String(2017 + index * 1123).slice(-4),
        })),
      ]);
      return;
    }
    if (!liveAcademyId) {
      return;
    }
    setError(null);
    try {
      setPeople(await fetchMyCheckInPins(liveAcademyId));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load your PIN.');
    }
  }, [hub.familyMembers, isSample, liveAcademyId]);

  useEffect(() => {
    void load();
  }, [load]);

  const open = (person: CheckInPin) => {
    setEditing(person.id);
    setDraft('');
    setEditError(null);
  };

  const save = async (person: CheckInPin) => {
    if (!/^[0-9]{4}$/.test(draft)) {
      setEditError('A PIN is 4 numbers.');
      return;
    }
    setSaving(true);
    setEditError(null);
    try {
      if (isSample || !liveAcademyId) {
        setPeople((current) => (current ?? []).map((item) => (item.id === person.id ? { ...item, pin: draft } : item)));
      } else {
        setPeople(await saveMyCheckInPin(liveAcademyId, person, draft));
      }
      setEditing(null);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Could not save. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const hasFamily = (people?.length ?? 0) > 1;

  return (
    <Screen scroll>
      <Button label="Back" variant="ghost" onPress={() => navigation.goBack()} />
      <Spacer size="md" />
      <Text variant="hero">Check-in PIN</Text>
      <Spacer size="sm" />
      <Text variant="bodyMuted">
        No phone at the gym? Enter {hasFamily ? 'one of these' : 'this'} on the iPad at the front desk.
      </Text>
      <Spacer size="xl" />

      {!isSample && !liveAcademyId ? (
        <Text variant="bodyMuted">You’ll get a PIN once your gym approves you.</Text>
      ) : error ? (
        <>
          <Text variant="bodyMuted">{error}</Text>
          <Spacer size="md" />
          <Button label="Try again" onPress={() => void load()} />
        </>
      ) : !people ? (
        <ActivityIndicator color={colors.goldAccent} />
      ) : (
        <View style={styles.list}>
          {people.map((person) => (
            <Card key={person.id}>
              <View style={styles.row}>
                <View style={styles.name}>
                  <Text variant="subtitle">{person.kind === 'member' ? 'You' : person.name}</Text>
                  <Text variant="caption">
                    {person.kind === 'family'
                      ? `Checks in ${person.name.split(' ')[0]} only`
                      : hasFamily
                        ? 'Shows your whole family'
                        : 'Checks you in'}
                  </Text>
                </View>
                <Text
                  style={[styles.pin, { color: colors.text }]}
                  accessibilityLabel={`PIN ${person.pin.split('').join(' ')}`}
                >
                  {person.pin}
                </Text>
              </View>
              <Spacer size="md" />
              {editing === person.id ? (
                <View style={styles.list}>
                  <Input
                    label="New PIN"
                    placeholder="4 numbers"
                    value={draft}
                    onChangeText={(next) => {
                      setDraft(next.replace(/[^0-9]/g, '').slice(0, 4));
                      setEditError(null);
                    }}
                    keyboardType="number-pad"
                    maxLength={4}
                    autoFocus
                    error={editError}
                  />
                  <Button label="Save PIN" loading={saving} onPress={() => void save(person)} />
                  <Button label="Cancel" variant="ghost" onPress={() => setEditing(null)} />
                </View>
              ) : (
                <Button
                  label="Change PIN"
                  variant="secondary"
                  accessibilityLabel={person.kind === 'member' ? 'Change your PIN' : `Change ${person.name}’s PIN`}
                  onPress={() => open(person)}
                />
              )}
            </Card>
          ))}
        </View>
      )}

      <Spacer size="lg" />
      <Text variant="caption">
        {hasFamily ? 'Kids can use their own PIN, so you don’t have to be there. ' : ''}
        A PIN only checks you in to class. It can’t sign anyone in to your account.
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
  name: { flex: 1, gap: 2 },
  pin: { fontSize: 30, fontWeight: '700', letterSpacing: 4 },
});

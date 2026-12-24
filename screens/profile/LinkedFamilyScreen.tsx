import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect, useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';

import {
  Button,
  FamilyMemberCard,
  FamilyMemberSheet,
  Screen,
  SettingToggleRow,
  Spacer,
  Text,
} from '../../components';
import type { FamilyMemberDraft } from '../../components';
import { useMembership } from '../../lib/providers/MembershipProvider';
import { useProfile } from '../../lib/providers/ProfileProvider';
import { useReservations } from '../../lib/providers/ReservationProvider';
import { spacing } from '../../lib/theme';
import { fetchTrains, saveFamilyPlan } from '../../services/supabase/liveData';
import type { ProfileStackParamList } from '../../types/navigation';
import type { FamilyMember } from '../../types/profile';

type Props = NativeStackScreenProps<ProfileStackParamList, 'LinkedFamily'>;

export function LinkedFamilyScreen({ navigation }: Props) {
  const { hub, unlinkFamilyMember, addFamilyMember, updateFamilyMember } =
    useProfile();
  const { removeAttendeeEverywhere } = useReservations();

  const { liveAcademyId, liveUserId } = useMembership();
  const [trains, setTrains] = useState(true);

  useEffect(() => {
    if (!liveUserId) return;
    fetchTrains(liveUserId).then(setTrains).catch(() => undefined);
  }, [liveUserId]);

  const changeTrains = async (next: boolean) => {
    setTrains(next);
    if (!liveAcademyId) return;
    try {
      await saveFamilyPlan(liveAcademyId, next, []);
    } catch {
      setTrains(!next);
      Alert.alert('That didn’t save', 'Check your connection and try again.');
    }
  };

  const [sheetOpen, setSheetOpen] = useState(false);
  const [editing, setEditing] = useState<FamilyMember | null>(null);

  const openAdd = () => {
    setEditing(null);
    setSheetOpen(true);
  };

  const openEdit = (member: FamilyMember) => {
    setEditing(member);
    setSheetOpen(true);
  };

  const closeSheet = () => {
    setSheetOpen(false);
    setEditing(null);
  };

  // Throws if it can't save; the sheet stays open and shows why.
  const handleSave = async (draft: FamilyMemberDraft) => {
    if (editing) {
      await updateFamilyMember(editing.id, draft);
    } else {
      await addFamilyMember(draft);
    }
    closeSheet();
  };

  const confirmUnlink = (member: FamilyMember) => {
    Alert.alert(
      `Unlink ${member.fullName}?`,
      'They will be removed from your account, along with any classes you reserved for them.',
      [
        { text: 'Keep', style: 'cancel' },
        {
          text: 'Unlink',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              try {
                await removeAttendeeEverywhere(member.id);
                await unlinkFamilyMember(member.id);
                closeSheet();
              } catch {
                Alert.alert('Could not remove', 'Check your connection and try again.');
              }
            })();
          },
        },
      ],
    );
  };

  return (
    <Screen scroll contentStyle={styles.content}>
      <Button label="Back" variant="ghost" onPress={() => navigation.goBack()} />
      <Spacer size="md" />
      <Text variant="hero">Linked Family</Text>
      <Spacer size="sm" />
      <Text variant="bodyMuted">
        Manage family members under your membership. You can reserve classes
        for them from the Schedule tab.
      </Text>

      <Spacer size="lg" />
      <SettingToggleRow
        label="I train too"
        description="Turn this off if you only bring your kids. You won’t show up on the check-in iPad."
        value={trains}
        onValueChange={(next) => void changeTrains(next)}
      />
      <Spacer size="lg" />

      {hub.familyMembers.length === 0 ? (
        <Text variant="bodyMuted">No family members linked yet.</Text>
      ) : (
        <View style={styles.list}>
          {hub.familyMembers.map((member) => (
            <FamilyMemberCard
              key={member.id}
              member={member}
              onEdit={() => openEdit(member)}
              onUnlink={() => confirmUnlink(member)}
            />
          ))}
        </View>
      )}

      <Spacer size="xl" />
      <Button label="Add family member" onPress={openAdd} />
      <Spacer size="md" />
      <Text variant="caption">
        Saved to your account, so they show on any phone you sign in on.
        Your gym's coaches see them on the class roster.
      </Text>

      <FamilyMemberSheet
        visible={sheetOpen}
        member={editing}
        onSave={handleSave}
        onRemove={editing ? () => confirmUnlink(editing) : undefined}
        onClose={closeSheet}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {},
  list: {
    gap: spacing.md,
  },
});

import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Alert, Linking, Platform, Pressable, StyleSheet, View } from 'react-native';

import { SAMPLE_GYM_CONTACT } from '../../lib/data/sampleGym';
import { useMembership } from '../../lib/providers/MembershipProvider';
import { useAppTheme } from '../../lib/providers/ThemeProvider';
import { fontFamilies, spacing } from '../../lib/theme';
import { fetchGymContact, type GymContact } from '../../services/supabase/liveData';
import { directionsLinkFor } from '../home/w1/NextClassCard';
import { Text } from '../ui/Text';

/** Call, text, email or get directions to the member's gym. */
export function GymContactCard() {
  const { colors } = useAppTheme();
  const { isSample, liveAcademyId, activeMembership } = useMembership();
  const [liveContact, setContact] = useState<GymContact | null>(null);

  useEffect(() => {
    let active = true;
    setContact(null);
    if (liveAcademyId) {
      fetchGymContact(liveAcademyId)
        .then((value) => active && setContact(value))
        .catch(() => undefined);
    }
    return () => {
      active = false;
    };
  }, [liveAcademyId]);

  const contact = isSample ? SAMPLE_GYM_CONTACT : liveContact;
  const phone = contact?.phone?.replace(/[^\d+]/g, '') ?? '';
  const actions = [
    phone ? { icon: 'call' as const, label: 'Call', url: `tel:${phone}` } : null,
    phone ? { icon: 'chatbubble-ellipses' as const, label: 'Text', url: `sms:${phone}` } : null,
    contact?.email ? { icon: 'mail' as const, label: 'Email', url: `mailto:${contact.email}` } : null,
    contact?.address
      ? { icon: 'navigate' as const, label: 'Directions', url: directionsLinkFor(contact.address) }
      : null,
  ].filter((item): item is NonNullable<typeof item> => Boolean(item));

  if (actions.length === 0) {
    return null;
  }

  return (
    <View style={[styles.card, { backgroundColor: colors.elevatedSurface, borderColor: colors.border }]}>
      <Text variant="caption" style={{ color: colors.goldAccent, fontFamily: fontFamilies.semibold }}>
        CONTACT THE GYM
      </Text>
      <Text style={[styles.name, { color: colors.text }]}>
        {activeMembership?.academyName ?? contact?.name}
      </Text>
      {contact?.address ? (
        <Text variant="caption" style={{ color: colors.secondaryText }}>
          {contact.address}
        </Text>
      ) : null}
      <View style={styles.row}>
        {actions.map((action) => (
          <Pressable
            key={action.label}
            accessibilityRole="button"
            accessibilityLabel={`${action.label} ${activeMembership?.academyName ?? 'the gym'}`}
            onPress={() => {
              if (isSample) {
                Alert.alert(action.label, 'This is a sample gym. At your own gym, this reaches the front desk.');
                return;
              }
              void Linking.openURL(action.url).catch(() => undefined);
            }}
            style={({ pressed }) => [
              styles.action,
              { backgroundColor: colors.goldMuted, opacity: pressed ? 0.75 : 1 },
            ]}
          >
            <Ionicons name={action.icon} size={18} color={colors.goldAccent} />
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit={Platform.OS !== 'web'}
              style={{ color: colors.goldAccent, fontFamily: fontFamilies.semibold, fontSize: 12 }}
            >
              {action.label}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 18, borderWidth: StyleSheet.hairlineWidth, padding: spacing.md, gap: 4 },
  name: { fontFamily: fontFamilies.semibold, fontSize: 17 },
  row: { flexDirection: 'row', gap: spacing.xs, marginTop: spacing.sm },
  action: { flex: 1, minHeight: 52, borderRadius: 12, alignItems: 'center', justifyContent: 'center', gap: 4 },
});

import { useEffect, useState } from 'react';
import { Linking, Platform, StyleSheet, View } from 'react-native';

import { Button, GymHeader, Screen, Spacer, Text, WeekList } from '../../components';
import { useAuth } from '../../hooks';
import { useMembership } from '../../lib/providers/MembershipProvider';
import { useAppTheme } from '../../lib/providers/ThemeProvider';
import { fontFamilies, spacing } from '../../lib/theme';
import { fetchGymWeek, type GymWeekClass } from '../../services/supabase/liveData';

export function directionsUrl(place: string): string {
  const query = encodeURIComponent(place);
  return Platform.OS === 'ios' ? `https://maps.apple.com/?q=${query}` : `https://www.google.com/maps/search/?api=1&query=${query}`;
}

/** The first thing someone sees once they're in: their gym, not ours. Shown once. */
export function GymWelcomeScreen() {
  const { colors } = useAppTheme();
  const { user } = useAuth();
  const { activeMembership, look, finishWelcome } = useMembership();
  const [week, setWeek] = useState<GymWeekClass[] | null>(null);
  const academyId = activeMembership?.academyId;
  const firstName = user?.fullName?.trim().split(/\s+/)[0];
  const place = [look?.address, look?.place].filter(Boolean).join(', ');

  useEffect(() => {
    let mounted = true;
    if (academyId) {
      fetchGymWeek(academyId)
        .then((next) => mounted && setWeek(next))
        .catch(() => undefined); // The schedule tab shows the problem, if there is one.
    }
    return () => {
      mounted = false;
    };
  }, [academyId]);

  return (
    <Screen scroll flushTop padded={false}>
      <GymHeader look={look ?? { name: activeMembership?.academyName ?? '', place: null, logoUrl: null, bannerUrl: null }} />
      <View style={styles.body}>
        <Text style={[styles.heading, { color: colors.text }]}>
          {firstName ? `Welcome, ${firstName}` : 'Welcome'}
        </Text>
        <Text variant="body">{look?.welcomeMessage ?? 'You’re in. Pick your first class.'}</Text>
        <Spacer size="lg" />
        <Button label="Pick a class" onPress={() => finishWelcome('Schedule')} />
        <Spacer size="sm" />
        <Button label="Go to my home screen" variant="secondary" onPress={() => finishWelcome('Home')} />

        {week && week.length > 0 ? (
          <>
            <Spacer size="xl" />
            <Text style={[styles.heading, { color: colors.text }]}>Coming up</Text>
            <WeekList week={week} limit={3} />
          </>
        ) : null}

        {look && (look.coaches.length > 0 || place) ? (
          <>
            <Spacer size="xl" />
            <Text style={[styles.heading, { color: colors.text }]}>Your gym</Text>
            <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.secondaryBackground }]}>
              {look.coaches.length > 0 ? (
                <View>
                  <Text variant="bodyMuted">{look.coaches.length === 1 ? 'Your coach' : 'Your coaches'}</Text>
                  <Text style={[styles.strong, { color: colors.text }]}>{look.coaches.join(', ')}</Text>
                </View>
              ) : null}
              {place ? (
                <View>
                  <Text variant="bodyMuted">Where</Text>
                  <Text style={[styles.strong, { color: colors.text }]}>{place}</Text>
                </View>
              ) : null}
              {look.address ? (
                <Button
                  label="Get directions"
                  variant="secondary"
                  onPress={() => void Linking.openURL(directionsUrl(place)).catch(() => undefined)}
                />
              ) : null}
            </View>
          </>
        ) : null}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: spacing.lg, paddingTop: spacing.lg, paddingBottom: spacing.xl },
  heading: { fontFamily: fontFamilies.semibold, fontSize: 20, lineHeight: 27, marginBottom: spacing.sm },
  card: { borderWidth: 1, borderRadius: 18, padding: spacing.lg, gap: spacing.md },
  strong: { fontFamily: fontFamilies.semibold, fontSize: 17, lineHeight: 23 },
});

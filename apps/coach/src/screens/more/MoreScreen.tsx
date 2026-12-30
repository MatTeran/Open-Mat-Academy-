import type { CompositeNavigationProp } from '@react-navigation/native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Linking, Pressable, StyleSheet, View } from 'react-native';

import {
  Button,
  Card,
  IconBadge,
  Screen,
  Spacer,
  Text,
  radii,
  spacing,
  useAppTheme,
  useAuth,
  type IconName,
} from '@openmat/shared';

import { FadeInItem } from '../../components/ui/Motion';
import { useCoachData } from '../../lib/providers/CoachDataProvider';
import type {
  MainTabParamList,
  MoreStackParamList,
} from '../../navigation/types';

type Nav = CompositeNavigationProp<
  NativeStackNavigationProp<MoreStackParamList, 'MoreHome'>,
  BottomTabNavigationProp<MainTabParamList>
>;

interface Props {
  navigation: Nav;
}

const LINKS: Array<{
  title: string;
  subtitle: string;
  icon: IconName;
  tint: string;
  onPress: (navigation: Nav) => void;
}> = [
  {
    title: 'Your gym’s page',
    subtitle: 'Your logo, banner and welcome',
    icon: 'image-outline',
    tint: '#C4A06A',
    onPress: (navigation) => navigation.navigate('GymPage'),
  },
  {
    title: 'Invite students',
    subtitle: 'A code or link that lets them straight in',
    icon: 'person-add-outline',
    tint: '#22C55E',
    onPress: (navigation) => navigation.navigate('InviteStudents'),
  },
  {
    title: 'Announcements',
    subtitle: 'Post news to your students',
    icon: 'megaphone-outline',
    tint: '#F5F5F5',
    onPress: (navigation) => navigation.navigate('Announcements'),
  },
  {
    title: 'Check-in',
    subtitle: 'Mark who’s here, iPad and QR code',
    icon: 'qr-code-outline',
    tint: '#38BDF8',
    onPress: (navigation) =>
      navigation.navigate('Dashboard', {
        screen: 'CheckIn',
        params: undefined,
      }),
  },
  {
    title: 'Classes',
    subtitle: 'Your weekly schedule',
    icon: 'calendar-outline',
    tint: '#FFFFFF',
    onPress: (navigation) =>
      (navigation.navigate as (name: string) => void)('Schedule'),
  },
  {
    title: 'Members',
    subtitle: 'Belts, stripes and private notes',
    icon: 'people-outline',
    tint: '#22C55E',
    onPress: (navigation) =>
      (navigation.navigate as (name: string) => void)('Members'),
  },
];

/** Shown in the sample gym only, so nobody expects them on day one. */
const COMING_SOON = ['Techniques', 'Challenges', 'Badges', 'Gym events', 'Photos and videos', 'Student progress'];

export function MoreScreen({ navigation }: Props) {
  const { colors } = useAppTheme();
  const { user, signOut, isGuest } = useAuth();
  const { isSample } = useCoachData();

  return (
    <Screen scroll>
      <Text variant="hero">More</Text>
      <Text variant="body" muted>
        Your gym’s tools and your account
      </Text>

      <Spacer size="lg" />
      <Card elevated>
        <Text variant="subtitle">{user?.fullName ?? 'Coach'}</Text>
        <Text variant="caption" muted>
          {user?.email}
          {isGuest ? ' · Sample gym' : ''}
        </Text>
      </Card>

      <Spacer size="lg" />
      <View style={styles.list}>
        {LINKS.map((link, index) => (
          <FadeInItem key={link.title} index={index}>
            <Pressable
              onPress={() => link.onPress(navigation)}
              style={[
                styles.row,
                {
                  backgroundColor: colors.cardBackground,
                  borderColor: colors.border,
                },
              ]}
            >
              <IconBadge name={link.icon} tint={link.tint} />
              <View style={styles.copy}>
                <Text variant="subtitle">{link.title}</Text>
                <Text variant="caption" muted>
                  {link.subtitle}
                </Text>
              </View>
            </Pressable>
          </FadeInItem>
        ))}
      </View>

      {isSample ? (
        <>
          <Spacer size="xl" />
          <Text variant="subtitle">What’s next</Text>
          <Spacer size="sm" />
          <Card>
            {COMING_SOON.map((name, index) => (
              <View key={name} style={[styles.soon, index ? { borderTopWidth: 1, borderTopColor: colors.border } : null]}>
                <Text variant="body">{name}</Text>
                <Text variant="caption" muted>
                  Coming soon
                </Text>
              </View>
            ))}
          </Card>
        </>
      ) : null}

      <Spacer size="xl" />
      <Text variant="subtitle">Help and privacy</Text>
      <Spacer size="sm" />
      <Button
        label="Get help"
        variant="secondary"
        onPress={() => void Linking.openURL('mailto:valley.mat1@gmail.com').catch(() => undefined)}
      />
      <Spacer size="sm" />
      <Button
        label="Privacy policy"
        variant="secondary"
        onPress={() => void Linking.openURL('https://my-gi.app/privacy').catch(() => undefined)}
      />
      <Spacer size="xl" />
      <Button label="Sign Out" variant="secondary" onPress={() => signOut()} />
      <Spacer size="sm" />
      <Button label="Delete my account" variant="ghost" onPress={() => navigation.navigate('DeleteAccount')} />
      <Spacer size="xl" />
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: {
    gap: spacing.sm,
  },
  row: {
    borderWidth: 1,
    borderRadius: radii.lg,
    padding: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  soon: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    paddingVertical: spacing.sm,
  },
  copy: {
    flex: 1,
    gap: 2,
  },
});

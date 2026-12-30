import { getFocusedRouteNameFromRoute } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

import { useAppTheme } from '@openmat/shared';

import { AnnouncementFormScreen } from '../screens/announcements/AnnouncementFormScreen';
import { AnnouncementsScreen } from '../screens/announcements/AnnouncementsScreen';
import { GymPageScreen } from '../screens/gym/GymPageScreen';
import { InviteStudentsScreen } from '../screens/gym/InviteStudentsScreen';
import { DeleteAccountScreen } from '../screens/more/DeleteAccountScreen';
import { MoreScreen } from '../screens/more/MoreScreen';
import { coachStackScreenOptions } from './stackScreenOptions';
import type { MoreStackParamList } from './types';

/**
 * Only tools that work for a real gym are listed here. Techniques, Challenges,
 * Achievements, Events, Media, Member Journey, Notifications and the in-app
 * Command Center still show made-up content, so nothing opens them yet.
 */
const Stack = createNativeStackNavigator<MoreStackParamList>();

export function MoreNavigator() {
  const { colors } = useAppTheme();

  return (
    <Stack.Navigator screenOptions={coachStackScreenOptions(colors)}>
      <Stack.Screen
        name="MoreHome"
        component={MoreScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="InviteStudents"
        component={InviteStudentsScreen}
        options={{ title: 'Invite students' }}
      />
      <Stack.Screen
        name="GymPage"
        component={GymPageScreen}
        options={{ title: 'Your gym’s page' }}
      />
      <Stack.Screen
        name="DeleteAccount"
        component={DeleteAccountScreen}
        options={{ title: '' }}
      />
      <Stack.Screen
        name="Announcements"
        component={AnnouncementsScreen}
        options={{ title: 'Announcements' }}
      />
      <Stack.Screen
        name="AnnouncementForm"
        component={AnnouncementFormScreen}
        options={{ title: 'Announcement' }}
      />
    </Stack.Navigator>
  );
}

export function shouldHideMoreTabBar(route: object) {
  const routeName = getFocusedRouteNameFromRoute(route as never) ?? 'MoreHome';
  return routeName !== 'MoreHome';
}

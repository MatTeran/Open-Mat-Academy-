import { getFocusedRouteNameFromRoute } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

import { useAppTheme } from '@openmat/shared';

import { CheckInScreen } from '../screens/checkin/CheckInScreen';
import { FrontDeskScreen } from '../screens/frontdesk/FrontDeskScreen';
import { TvSetupScreen } from '../screens/frontdesk/TvSetupScreen';
import { KioskScreen } from '../screens/kiosk/KioskScreen';
import { KioskSetupScreen } from '../screens/kiosk/KioskSetupScreen';
import { ClassDetailScreen } from '../screens/schedule/ClassDetailScreen';
import { ClassFormScreen } from '../screens/schedule/ClassFormScreen';
import { ScheduleScreen } from '../screens/schedule/ScheduleScreen';
import { coachStackScreenOptions } from './stackScreenOptions';
import type { ScheduleStackParamList } from './types';

const Stack = createNativeStackNavigator<ScheduleStackParamList>();

export function ScheduleNavigator() {
  const { colors } = useAppTheme();

  return (
    <Stack.Navigator screenOptions={coachStackScreenOptions(colors)}>
      <Stack.Screen
        name="ScheduleHome"
        component={ScheduleScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="ClassDetail"
        component={ClassDetailScreen}
        options={{ title: 'Class' }}
      />
      <Stack.Screen
        name="ClassForm"
        component={ClassFormScreen}
        options={{ title: 'Edit Class' }}
      />
      <Stack.Screen
        name="CheckIn"
        component={CheckInScreen}
        options={{ title: 'Digital Check-In' }}
      />
      <Stack.Screen
        name="FrontDesk"
        component={FrontDeskScreen}
        options={{ title: 'Front desk QR', orientation: 'all' }}
      />
      <Stack.Screen
        name="TvSetup"
        component={TvSetupScreen}
        options={{ title: 'Show on a TV' }}
      />
      <Stack.Screen
        name="KioskSetup"
        component={KioskSetupScreen}
        options={{ title: 'iPad check-in' }}
      />
      <Stack.Screen
        name="Kiosk"
        component={KioskScreen}
        options={{ headerShown: false, gestureEnabled: false, orientation: 'all' }}
      />
    </Stack.Navigator>
  );
}

export function shouldHideScheduleTabBar(route: object) {
  const routeName = getFocusedRouteNameFromRoute(route as never) ?? 'ScheduleHome';
  return routeName !== 'ScheduleHome';
}

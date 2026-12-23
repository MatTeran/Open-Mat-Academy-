import type { ThemeColors } from '@openmat/shared';
import { fontFamilies } from '@openmat/shared';
import type { NativeStackNavigationOptions } from '@react-navigation/native-stack';
import { Platform } from 'react-native';

import { HeaderBackButton } from './HeaderBackButton';

/** Phones stay upright everywhere except the front-desk QR screen. iPads always turn. */
export const uprightOnPhones: NativeStackNavigationOptions =
  Platform.OS === 'ios' && Platform.isPad ? {} : { orientation: 'portrait_up' };

/** Shared native-stack chrome for Coach nested screens, with a visible Back control. */
export function coachStackScreenOptions(
  colors: ThemeColors,
): NativeStackNavigationOptions {
  return {
    ...uprightOnPhones,
    headerStyle: { backgroundColor: colors.primaryBackground },
    headerTintColor: colors.goldAccent,
    headerTitleStyle: {
      fontFamily: fontFamilies.semibold,
      color: colors.text,
    },
    headerShadowVisible: false,
    contentStyle: { backgroundColor: colors.primaryBackground },
    headerLeft: () => <HeaderBackButton />,
  };
}

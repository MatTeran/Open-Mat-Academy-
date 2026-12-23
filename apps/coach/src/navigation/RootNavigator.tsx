import {
  DarkTheme,
  NavigationContainer,
  Theme as NavTheme,
} from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { ActivityIndicator, View } from 'react-native';

import { Button, Screen, Spacer, Text, useAuth, useAppTheme } from '@openmat/shared';

import { useCoachData } from '../lib/providers/CoachDataProvider';

import { HeaderBackButton } from './HeaderBackButton';
import { CreateSheetScreen } from '../screens/create/CreateSheetScreen';
import { AuthNavigator } from './AuthNavigator';
import { MainTabNavigator } from './MainTabNavigator';
import { uprightOnPhones } from './stackScreenOptions';
import type { RootStackParamList } from './types';

const Stack = createNativeStackNavigator<RootStackParamList>();

/** Shown before the coach tools when the academy can't be opened yet. */
function CoachAccessGate() {
  const { colors } = useAppTheme();
  const { signOut } = useAuth();
  const { accessStatus, accessMessage, retryAccess } = useCoachData();

  if (accessStatus === 'loading') {
    return (
      <View
        style={{
          flex: 1,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: colors.primaryBackground,
        }}
      >
        <ActivityIndicator color={colors.goldAccent} />
        <Spacer size="sm" />
        <Text variant="caption" muted>
          Opening your academy…
        </Text>
      </View>
    );
  }

  return (
    <Screen>
      <Spacer size="xl" />
      <Text variant="hero">
        {accessStatus === 'none' ? 'No coach access yet' : "Can't reach your academy"}
      </Text>
      <Spacer size="sm" />
      <Text variant="body" muted>
        {accessMessage ?? 'Check your internet connection and try again.'}
      </Text>
      <Spacer size="lg" />
      <Button label="Try again" onPress={() => void retryAccess()} />
      <Spacer size="sm" />
      <Button label="Sign out" variant="ghost" onPress={() => void signOut()} />
    </Screen>
  );
}

export function RootNavigator() {
  const { colors, typography } = useAppTheme();
  const { isAuthenticated, isLoading } = useAuth();
  const { accessStatus } = useCoachData();
  const gated =
    accessStatus === 'loading' || accessStatus === 'none' || accessStatus === 'error';

  const navTheme: NavTheme = {
    ...DarkTheme,
    colors: {
      ...DarkTheme.colors,
      background: colors.primaryBackground,
      card: colors.primaryBackground,
      text: colors.text,
      border: colors.border,
      primary: colors.goldAccent,
      notification: colors.highlightGold,
    },
    fonts: {
      regular: {
        fontFamily: typography.body.fontFamily ?? 'System',
        fontWeight: '400',
      },
      medium: {
        fontFamily: typography.subtitle.fontFamily ?? 'System',
        fontWeight: '500',
      },
      bold: {
        fontFamily: typography.title.fontFamily ?? 'System',
        fontWeight: '700',
      },
      heavy: {
        fontFamily: typography.hero.fontFamily ?? 'System',
        fontWeight: '800',
      },
    },
  };

  if (isLoading) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.primaryBackground }} />
    );
  }

  if (isAuthenticated && gated) {
    return <CoachAccessGate />;
  }

  return (
    <NavigationContainer theme={navTheme}>
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        {isAuthenticated ? (
          <>
            <Stack.Screen name="Main" component={MainTabNavigator} />
            <Stack.Screen
              name="CreateModal"
              component={CreateSheetScreen}
              options={{
                ...uprightOnPhones,
                presentation: 'modal',
                headerShown: true,
                title: 'Create',
                headerStyle: { backgroundColor: colors.elevatedSurface },
                headerTintColor: colors.goldAccent,
                headerTitleStyle: { color: colors.text },
                headerShadowVisible: false,
                headerLeft: () => <HeaderBackButton label="Close" />,
              }}
            />
          </>
        ) : (
          <Stack.Screen name="Auth" component={AuthNavigator} options={uprightOnPhones} />
        )}
      </Stack.Navigator>
    </NavigationContainer>
  );
}

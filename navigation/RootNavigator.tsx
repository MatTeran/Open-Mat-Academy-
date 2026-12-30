import {
  DarkTheme,
  DefaultTheme,
  NavigationContainer,
} from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { NotificationHost, Text } from '../components';
import { useAuth, useAppTheme, useMembership } from '../hooks';
import { APP_NAME } from '../lib/constants';
import {
  navigationRef,
  setNavigationReady,
} from '../lib/notifications';
import { spacing } from '../lib/theme';
import { AgeGateScreen, GymWelcomeScreen, JoinAcademyScreen, PendingApprovalScreen } from '../screens';
import { AuthNavigator } from './AuthNavigator';
import { MainTabNavigator } from './MainTabNavigator';
import type { RootStackParamList } from './types';

const Stack = createNativeStackNavigator<RootStackParamList>();

/**
 * Top-level navigator: Auth stack vs Main tabs from persisted Supabase session.
 */
export function RootNavigator() {
  const { isAuthenticated, isLoading, user } = useAuth();
  const { gate, pendingLink, isSample, welcoming } = useMembership();
  const { colors, isDark } = useAppTheme();

  const navigationTheme = {
    ...(isDark ? DarkTheme : DefaultTheme),
    colors: {
      ...(isDark ? DarkTheme.colors : DefaultTheme.colors),
      background: colors.primaryBackground,
      card: colors.primaryBackground,
      primary: colors.goldAccent,
      text: colors.text,
      border: colors.border,
      notification: colors.goldAccent,
    },
  };

  if (isLoading || (isAuthenticated && gate === 'loading')) {
    return (
      <View
        style={[styles.boot, { backgroundColor: colors.primaryBackground }]}
      >
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <Text variant="brand" gold>
          {APP_NAME.toUpperCase()}
        </Text>
        <ActivityIndicator
          color={colors.goldAccent}
          style={styles.spinner}
        />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.primaryBackground }}>
      <NavigationContainer
        ref={navigationRef}
        theme={navigationTheme}
        onReady={() => setNavigationReady(true)}
      >
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <Stack.Navigator
          screenOptions={{ headerShown: false, animation: 'fade' }}
        >
          {!isAuthenticated ? null : (gate === 'needsAcademy' || pendingLink) && !isSample && !user?.ageGroup ? (
            // Accounts made before the age question answer it before joining a gym.
            <Stack.Screen name="AgeGate" component={AgeGateScreen} />
          ) : gate === 'needsAcademy' || pendingLink ? (
            // New members pick their gym; a join link can also land here.
            <Stack.Screen name="JoinAcademy" component={JoinAcademyScreen} />
          ) : gate === 'pending' || gate === 'error' ? (
            <Stack.Screen name="PendingApproval" component={PendingApprovalScreen} />
          ) : welcoming ? (
            <Stack.Screen name="GymWelcome" component={GymWelcomeScreen} />
          ) : (
            <Stack.Screen name="Main" component={MainTabNavigator} />
          )}
          {isAuthenticated ? null : (
            <Stack.Screen name="Auth" component={AuthNavigator} />
          )}
        </Stack.Navigator>
      </NavigationContainer>
      {isAuthenticated && gate === 'ready' && !pendingLink && !welcoming ? <NotificationHost /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  boot: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.lg,
  },
  spinner: {
    marginTop: spacing.sm,
  },
});

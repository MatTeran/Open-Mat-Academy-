import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect, useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';

import {
  AppearanceSelector,
  Button,
  Card,
  ProfileMenuGroup,
  ProfileMenuRow,
  Screen,
  SettingToggleRow,
  Spacer,
  Text,
} from '../../components';
import { useAppTheme } from '../../hooks';
import { HELP_EMAIL, PRIVACY_URL } from '../../lib/constants';
import { useMembership } from '../../lib/providers/MembershipProvider';
import { useProfile } from '../../lib/providers/ProfileProvider';
import { useWorkouts } from '../../lib/providers/WorkoutProvider';
import {
  fetchPartnerDiscoverable,
  setPartnerDiscoverable,
} from '../../services/supabase/trainingPartners';
import { radii, spacing } from '../../lib/theme';
import type { ProfileStackParamList } from '../../types/navigation';
import type { MeasurementUnits } from '../../types/profile';

type Props = NativeStackScreenProps<ProfileStackParamList, 'Settings'>;

const UNITS: MeasurementUnits[] = ['imperial', 'metric'];

/**
 * "Let training partners find me": saved on the member's account so gym-mates
 * can (or can't) link their logged rolls to them. On by default.
 */
function usePartnerDiscoverable() {
  const { liveUserId } = useMembership();
  const [value, setValue] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setError(null);
    if (!liveUserId) {
      setValue(true);
      return;
    }
    fetchPartnerDiscoverable(liveUserId)
      .then((next) => {
        if (active) {
          setValue(next);
        }
      })
      .catch((err: unknown) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Could not load this setting.');
        }
      });
    return () => {
      active = false;
    };
  }, [liveUserId]);

  const update = (next: boolean) => {
    if (!liveUserId) {
      setValue(next);
      return;
    }
    const previous = value;
    setValue(next);
    setSaving(true);
    setError(null);
    setPartnerDiscoverable(next)
      .then(setValue)
      .catch((err: unknown) => {
        setValue(previous);
        setError(err instanceof Error ? err.message : 'Could not save. Please try again.');
      })
      .finally(() => setSaving(false));
  };

  return { value, update, saving, error, live: Boolean(liveUserId) };
}

export function SettingsScreen({ navigation }: Props) {
  const { hub, updateSettings } = useProfile();
  const { settings } = hub;
  const { colors, preference, setPreference, colorScheme } = useAppTheme();
  const { showCharts, setShowCharts } = useWorkouts();
  const discoverable = usePartnerDiscoverable();

  return (
    <Screen scroll contentStyle={styles.content}>
      <Button label="Back" variant="ghost" onPress={() => navigation.goBack()} />
      <Spacer size="md" />
      <Text variant="hero">Settings</Text>
      <Spacer size="sm" />
      <Text variant="bodyMuted">App preferences for your account.</Text>

      <Spacer size="xl" />

      <Text variant="subtitle">Appearance</Text>
      <Spacer size="xs" />
      <Text variant="caption" style={{ color: colors.secondaryText }}>
        Currently using {colorScheme === 'dark' ? 'Dark' : 'Light'} mode
        {preference === 'system' ? ' (from device)' : ''}.
      </Text>
      <Spacer size="sm" />
      <AppearanceSelector
        value={preference}
        onChange={(next) => {
          void setPreference(next);
        }}
      />

      <Spacer size="xl" />

      <Card>
        <SettingToggleRow
          label="Check-in reminders"
          description="Nudge before your next reserved class."
          value={settings.checkInReminders}
          onValueChange={(checkInReminders) =>
            updateSettings({ checkInReminders })
          }
        />
        <View
          style={[styles.divider, { backgroundColor: colors.border }]}
        />
        <SettingToggleRow
          label="Share activity"
          description="Show recent training in Community highlights."
          value={settings.shareActivity}
          onValueChange={(shareActivity) => updateSettings({ shareActivity })}
        />
      </Card>

      <Spacer size="xl" />
      <Text variant="subtitle">Training insights</Text>
      <Spacer size="sm" />
      <Card>
        <SettingToggleRow
          label="Show charts"
          description="Show Your Game, Training Partners and Intensity as charts instead of lists. Built only from your own logs."
          value={showCharts}
          onValueChange={setShowCharts}
        />
        <View
          style={[styles.divider, { backgroundColor: colors.border }]}
        />
        <SettingToggleRow
          label="Let training partners find me"
          description={
            discoverable.live
              ? 'Gym-mates can pick you when they log a roll. They see only your name, photo and belt — never your logs.'
              : 'Gym-mates can pick you when they log a roll. Saved once you sign in to your gym.'
          }
          value={discoverable.value}
          onValueChange={(next) => {
            if (!discoverable.saving) {
              discoverable.update(next);
            }
          }}
        />
        {discoverable.error ? (
          <Text variant="caption" style={{ color: colors.error }}>
            {discoverable.error}
          </Text>
        ) : null}
      </Card>

      <Spacer size="xl" />
      <Text variant="subtitle">Units</Text>
      <Spacer size="sm" />
      <View style={styles.chipRow}>
        {UNITS.map((option) => {
          const selected = option === settings.units;
          return (
            <Pressable
              key={option}
              onPress={() => updateSettings({ units: option })}
              style={({ pressed }) => [pressed && styles.pressed]}
            >
              <View
                style={[
                  styles.chip,
                  {
                    borderColor: selected ? colors.goldAccent : colors.border,
                    backgroundColor: selected
                      ? colors.goldMuted
                      : colors.secondaryBackground,
                  },
                ]}
              >
                <Text
                  variant="caption"
                  style={{
                    color: selected ? colors.goldAccent : colors.text,
                  }}
                >
                  {option === 'imperial' ? 'Imperial' : 'Metric'}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </View>

      <Spacer size="xl" />
      <Text variant="subtitle">Help and privacy</Text>
      <Spacer size="sm" />
      <ProfileMenuGroup>
        <ProfileMenuRow
          icon="help-circle-outline"
          label="Get help"
          value={HELP_EMAIL}
          onPress={() => void Linking.openURL(`mailto:${HELP_EMAIL}`).catch(() => undefined)}
          showDivider
        />
        <ProfileMenuRow
          icon="lock-closed-outline"
          label="Privacy policy"
          onPress={() => void Linking.openURL(PRIVACY_URL).catch(() => undefined)}
        />
      </ProfileMenuGroup>

      <Spacer size="xl" />
      <Text variant="subtitle">Account</Text>
      <Spacer size="sm" />
      <ProfileMenuGroup>
        <ProfileMenuRow
          icon="trash-outline"
          label="Delete my account"
          onPress={() => navigation.navigate('DeleteAccount')}
        />
      </ProfileMenuGroup>
      <Spacer size="xl" />
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {},
  divider: {
    height: 1,
    marginVertical: spacing.xs,
  },
  chipRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  chip: {
    borderRadius: radii.pill,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  pressed: {
    opacity: 0.9,
  },
});

import * as ImagePicker from 'expo-image-picker';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Image, StyleSheet, View } from 'react-native';

import { Banner, Button, Input, Screen, Spacer, Text, spacing, useAppTheme } from '@openmat/shared';

import { GymLogo } from '../../components/GymLogo';
import { fetchLook, saveLookPicture, saveWelcome, type GymLook } from '../../lib/live/gymLook';
import { useCoachData } from '../../lib/providers/CoachDataProvider';

const LOGO = 88;

/** The gym's own logo, banner and welcome: what new students see first. */
export function GymPageScreen() {
  const { colors } = useAppTheme();
  const { isSample, liveAcademy } = useCoachData();
  const academyId = isSample ? null : (liveAcademy?.academyId ?? null);
  const canChange = isSample || ['owner', 'manager', 'admin'].includes(liveAcademy?.role ?? '');
  const [look, setLook] = useState<GymLook | null>(
    isSample ? { name: 'Valley Jiu Jitsu', place: 'Stockton, CA', logoUrl: null, bannerUrl: null, welcomeMessage: '' } : null,
  );
  const [welcome, setWelcome] = useState('');
  const [busy, setBusy] = useState<'logo' | 'banner' | 'welcome' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!academyId) return;
    try {
      const next = await fetchLook(academyId);
      setLook(next);
      setWelcome(next.welcomeMessage);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Please try again.');
    }
  }, [academyId]);

  useEffect(() => {
    void load();
  }, [load]);

  const pick = async (kind: 'logo' | 'banner') => {
    setError(null);
    setSaved(null);
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        // The phone's own square cropper: drag and pinch until the logo fits.
        allowsEditing: kind === 'logo',
        aspect: [1, 1],
        quality: 0.7,
        exif: false,
      });
      const picture = result.canceled ? null : result.assets[0];
      if (!picture) return;
      // Show it right away; the upload follows.
      setLook((current) => current && { ...current, [kind === 'logo' ? 'logoUrl' : 'bannerUrl']: picture.uri });
      if (!academyId) return;
      setBusy(kind);
      await saveLookPicture(academyId, kind, picture);
      setSaved(kind === 'logo' ? 'Your new logo is up.' : 'Your new banner is up.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Please try another picture.');
      void fetchLook(academyId ?? '').then(setLook).catch(() => undefined);
    } finally {
      setBusy(null);
    }
  };

  const save = async () => {
    setError(null);
    setSaved(null);
    if (!academyId) {
      setSaved('Saved.');
      return;
    }
    setBusy('welcome');
    try {
      await saveWelcome(academyId, welcome);
      setSaved('Saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Please try again.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <Screen scroll flushTop keyboard>
      <Text variant="body" muted>
        This is what new students see first.
      </Text>
      <Spacer size="md" />
      {error ? (
        <>
          <Banner tone="error" message={error} />
          <Spacer size="md" />
        </>
      ) : null}
      {saved ? (
        <>
          <Banner tone="success" message={saved} />
          <Spacer size="md" />
        </>
      ) : null}
      {!look ? (
        error ? <Button label="Try again" onPress={() => void load()} /> : <ActivityIndicator color={colors.goldAccent} />
      ) : (
        <>
          <View style={[styles.preview, { backgroundColor: colors.cardBackground, borderColor: colors.border }]}>
            {look.bannerUrl ? (
              <Image source={{ uri: look.bannerUrl }} style={styles.banner} resizeMode="cover" accessibilityLabel="Your banner" />
            ) : (
              <View style={[styles.banner, styles.empty, { backgroundColor: colors.goldTintSurface }]}>
                <Text variant="body" muted>
                  Your banner goes here
                </Text>
              </View>
            )}
            <View style={styles.under}>
              <View style={[styles.ring, { backgroundColor: colors.cardBackground }]}>
                <GymLogo name={look.name} url={look.logoUrl} size={LOGO} />
              </View>
              <Text variant="subtitle">{look.name}</Text>
              {look.place ? (
                <Text variant="body" muted>
                  {look.place}
                </Text>
              ) : null}
            </View>
          </View>
          <Spacer size="md" />
          {canChange ? (
            <>
              <Button
                label={look.logoUrl ? 'Change logo' : 'Add your logo'}
                loading={busy === 'logo'}
                disabled={busy !== null}
                onPress={() => void pick('logo')}
              />
              <Spacer size="sm" />
              <Button
                label={look.bannerUrl ? 'Change banner' : 'Add a banner'}
                variant="secondary"
                loading={busy === 'banner'}
                disabled={busy !== null}
                onPress={() => void pick('banner')}
              />
              <Spacer size="sm" />
              <Text variant="body" muted>
                A wide photo of your mats works best. Use photos you have permission to share, especially of kids.
              </Text>
              <Spacer size="lg" />
              <Input
                label="Welcome message"
                placeholder="Glad you’re here. Pick a first class."
                value={welcome}
                maxLength={140}
                onChangeText={setWelcome}
              />
              <Spacer size="sm" />
              <Button
                label="Save message"
                variant="secondary"
                loading={busy === 'welcome'}
                disabled={busy !== null || (!isSample && welcome.trim() === look.welcomeMessage)}
                onPress={() => void save()}
              />
            </>
          ) : (
            <Text variant="body" muted>
              Only the owner or a manager can change this.
            </Text>
          )}
        </>
      )}
      <Spacer size="xl" />
    </Screen>
  );
}

const styles = StyleSheet.create({
  preview: { borderWidth: 1, borderRadius: 18, overflow: 'hidden' },
  banner: { width: '100%', height: 150 },
  empty: { alignItems: 'center', justifyContent: 'center' },
  under: { paddingHorizontal: spacing.md, paddingBottom: spacing.md },
  ring: { alignSelf: 'flex-start', marginTop: -(LOGO / 2) - 4, padding: 4, borderRadius: LOGO, marginBottom: 6 },
});

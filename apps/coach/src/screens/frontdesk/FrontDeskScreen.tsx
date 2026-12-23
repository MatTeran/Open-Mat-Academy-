import { useNavigation } from '@react-navigation/native';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import { Platform, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, Text, spacing, useAppTheme } from '@openmat/shared';

import { QrCode } from '../../components/QrCode';
import { checkInUrl, fetchFrontDesk, type FrontDeskData } from '../../lib/live/frontDesk';
import { shortName } from '../../lib/names';
import { sampleFrontDesk } from '../../lib/mocks/sampleFrontDesk';
import { useCoachData } from '../../lib/providers/CoachDataProvider';

function clock(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

/**
 * Prop the phone or iPad up at the door: members scan with their phone
 * camera to check in. Follows the schedule and switches classes by itself.
 */
export function FrontDeskScreen() {
  // The code stays up without changing the phone's settings.
  useEffect(() => {
    activateKeepAwakeAsync('front-desk').catch(() => undefined);
    return () => {
      Promise.resolve(deactivateKeepAwake('front-desk')).catch(() => undefined);
    };
  }, []);
  const { colors } = useAppTheme();
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const { attendance, checkIn, classes, isLive, isSample, liveAcademy, members } = useCoachData();
  const [liveData, setData] = useState<FrontDeskData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(30);
  const academyId = liveAcademy?.academyId ?? null;
  // Recomputed every second by the timer below.
  const data = isSample ? sampleFrontDesk(classes, attendance) : liveData;

  const load = useCallback(async () => {
    if (!academyId) return;
    try {
      const next = await fetchFrontDesk(academyId);
      setData(next);
      setSecondsLeft(Math.max(1, Number(next.seconds_left ?? 30)));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load check-in.');
    }
  }, [academyId]);

  useEffect(() => {
    void load();
    const poll = setInterval(() => void load(), 5000);
    return () => clearInterval(poll);
  }, [load]);

  useEffect(() => {
    const tick = setTimeout(() => {
      if (secondsLeft <= 1 && !isSample) {
        void load();
      } else {
        setSecondsLeft((value) => (value <= 1 ? 30 : value - 1));
      }
    }, 1000);
    return () => clearTimeout(tick);
  }, [isSample, load, secondsLeft]);

  const landscape = width > height;
  // A phone turned sideways (or mirrored to a TV) shows only the code and the class.
  const phoneSideways = landscape && !(Platform.OS === 'ios' && Platform.isPad) && height < 600;
  useLayoutEffect(() => {
    navigation.setOptions({ headerShown: !phoneSideways });
  }, [navigation, phoneSideways]);
  const qrSize = Math.min(landscape ? height * (phoneSideways ? 0.66 : 0.62) : width * 0.72, 520);
  const cls = data?.class ?? null;
  const open = Boolean(data?.open && data.token);

  const here = new Set((data?.arrivals ?? []).map((item) => item.name));
  const nextStudent = members.find((member) => !here.has(member.fullName));

  if (!isSample && (!isLive || !academyId)) {
    return (
      <View style={[styles.center, { backgroundColor: colors.primaryBackground }]}>
        <Text variant="title">Sign in to your gym</Text>
        <Text variant="body" muted style={styles.centerText}>
          The front-desk QR code works once you’re signed in as a coach at a gym on My Gi.
        </Text>
      </View>
    );
  }

  return (
    <ScrollView
      style={{ backgroundColor: colors.primaryBackground }}
      contentContainerStyle={[
        styles.content,
        landscape && styles.contentLandscape,
        { paddingBottom: insets.bottom + spacing.lg },
        phoneSideways && { paddingLeft: insets.left + spacing.lg, paddingRight: insets.right + spacing.lg },
      ]}
    >
      <View style={[styles.info, landscape && styles.infoLandscape]}>
        <Text variant="caption" muted>
          {(data?.academy_name ?? liveAcademy?.academyName ?? '').toUpperCase()}
        </Text>
        {cls ? (
          <>
            <Text style={[styles.title, { color: colors.text }]}>{cls.title}</Text>
            <Text variant="body" muted>
              {clock(cls.starts_at)} – {clock(cls.ends_at)}
              {cls.instructor_name ? ` · ${cls.instructor_name}` : ''}
            </Text>
            {open ? (
              <View style={styles.counts}>
                <Text style={[styles.count, { color: colors.text }]}>{data?.checked_in ?? 0}</Text>
                <Text variant="body" muted>
                  checked in{data?.reserved ? ` · ${data.reserved} more reserved` : ''}
                </Text>
                {(data?.arrivals ?? []).length > 0 ? (
                  <View style={styles.arrivals}>
                    <Text variant="caption" muted>
                      JUST ARRIVED
                    </Text>
                    {(data?.arrivals ?? []).slice(0, 4).map((item) => (
                      <Text key={`${item.name}-${item.at}`} variant="body">
                        {shortName(item.name)} · {clock(item.at)}
                      </Text>
                    ))}
                  </View>
                ) : null}
              </View>
            ) : (
              <Text variant="body" muted style={styles.gap}>
                Check-in opens at {clock(cls.opens_at)}. This screen switches on by itself.
              </Text>
            )}
          </>
        ) : (
          <>
            <Text style={[styles.title, { color: colors.text }]}>No more classes today</Text>
            <Text variant="body" muted>
              This screen picks up the next class on its own.
            </Text>
          </>
        )}
        {error ? (
          <Text variant="body" style={[styles.gap, { color: colors.error }]}>
            {error}
          </Text>
        ) : null}
      </View>

      {open && data?.token ? (
        <View style={styles.qrBlock}>
          <View style={styles.qrCard}>
            <QrCode value={checkInUrl(data.token)} size={qrSize} />
          </View>
          <Text style={[styles.scan, { color: colors.text }]}>Scan with your phone camera</Text>
          <Text variant="body" muted>
            Opens My Gi and checks you in
          </Text>
          {isSample && !phoneSideways ? (
            <View style={styles.sample}>
              <Text variant="caption" muted style={styles.centerText}>
                Sample gym: the code is always on so you can try it. At your gym it turns on 30 minutes before class.
              </Text>
              {nextStudent && cls ? (
                <Button
                  label="Pretend a student scanned it"
                  variant="secondary"
                  onPress={() =>
                    void checkIn({
                      classId: cls.id,
                      memberId: nextStudent.id,
                      memberName: nextStudent.fullName,
                      status: 'present',
                    })
                  }
                />
              ) : null}
            </View>
          ) : null}
        </View>
      ) : null}
      {phoneSideways ? null : (
        <Button
          label="Show on a TV"
          variant="ghost"
          onPress={() => (navigation as { navigate: (route: 'TvSetup') => void }).navigate('TvSetup')}
        />
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl, gap: spacing.sm },
  centerText: { textAlign: 'center' },
  content: { padding: spacing.lg, gap: spacing.xl },
  contentLandscape: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', minHeight: '100%' },
  info: { gap: spacing.xs },
  infoLandscape: { flex: 1 },
  title: { fontSize: 34, fontWeight: '700', letterSpacing: -0.5 },
  counts: { marginTop: spacing.lg },
  count: { fontSize: 56, fontWeight: '700' },
  arrivals: { marginTop: spacing.md, gap: 4 },
  gap: { marginTop: spacing.md },
  qrBlock: { alignItems: 'center' },
  qrCard: { backgroundColor: '#FFFFFF', borderRadius: 24, padding: 16 },
  sample: { marginTop: spacing.lg, gap: spacing.md, alignSelf: 'stretch' },
  scan: { marginTop: spacing.md, fontSize: 22, fontWeight: '600' },
});

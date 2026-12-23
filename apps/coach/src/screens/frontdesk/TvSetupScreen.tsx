import { ScrollView, Share, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, Text, spacing, useAppTheme } from '@openmat/shared';

import { COACH_WEB_URL } from '../../lib/live/frontDesk';

const ADDRESS = COACH_WEB_URL.replace(/^https?:\/\//, '');

const STEPS = [
  { title: 'Plug a laptop into the TV', body: 'Any laptop or small computer with a web browser works.' },
  { title: `Go to ${ADDRESS}`, body: 'Sign in with the same email you use in this app.' },
  { title: 'Tap Check-In', body: 'Then tap “Open front-desk QR screen.”' },
  { title: 'Tap Full screen', body: 'Leave it up all day. It moves to the next class by itself.' },
];

/** Plain steps for putting the check-in code on a TV or laptop. */
export function TvSetupScreen() {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();

  return (
    <ScrollView
      style={{ backgroundColor: colors.primaryBackground }}
      contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + spacing.xl }]}
    >
      <Text variant="title">Show the code on a TV</Text>
      {STEPS.map((step, index) => (
        <View key={step.title} style={styles.step}>
          <View style={[styles.number, { borderColor: colors.border }]}>
            <Text variant="subtitle">{index + 1}</Text>
          </View>
          <View style={styles.stepText}>
            <Text variant="subtitle">{step.title}</Text>
            <Text variant="body" muted>
              {step.body}
            </Text>
          </View>
        </View>
      ))}
      <Button
        label="Send the link to my laptop"
        onPress={() => {
          Share.share({ message: COACH_WEB_URL }).catch(() => undefined);
        }}
      />
      <View style={[styles.other, { borderColor: colors.border }]}>
        <Text variant="subtitle">Using an iPad instead?</Text>
        <Text variant="body" muted>
          Open this app on the iPad, go to the QR code and turn it sideways. The screen stays on while the code is
          showing, so just keep it plugged in.
        </Text>
      </View>
      <Text variant="body" muted>
        Before your first class, stand where students will stand and scan it once to make sure it’s big enough.
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.lg, gap: spacing.lg },
  step: { flexDirection: 'row', gap: spacing.md },
  stepText: { flex: 1, gap: 2 },
  number: { width: 36, height: 36, borderRadius: 18, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  other: { borderWidth: 1, borderRadius: 18, padding: spacing.md, gap: spacing.xs },
});

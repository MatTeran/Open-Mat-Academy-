import { StyleSheet, View } from 'react-native';

import { scanSampleCode } from '../../lib/data/sampleGym';
import { useMembership } from '../../lib/providers/MembershipProvider';
import { useAppTheme } from '../../lib/providers/ThemeProvider';
import { fontFamilies, spacing } from '../../lib/theme';
import { Button } from '../ui/Button';
import { Text } from '../ui/Text';

/** Sample gym only: shows what scanning the front-desk code does, on one phone. */
export function SampleScanCard() {
  const { colors } = useAppTheme();
  const { isSample } = useMembership();
  if (!isSample) {
    return null;
  }
  return (
    <View style={[styles.card, { backgroundColor: colors.elevatedSurface, borderColor: colors.border }]}>
      <Text variant="caption" style={{ color: colors.goldAccent, fontFamily: fontFamilies.semibold }}>
        SAMPLE GYM
      </Text>
      <Text style={[styles.title, { color: colors.text }]}>See QR check-in work</Text>
      <Text variant="caption" style={{ color: colors.secondaryText }}>
        At a real gym you scan the code by the door with your phone camera. Tap to see what happens next.
      </Text>
      <View style={styles.button}>
        <Button label="Try QR check-in" onPress={scanSampleCode} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 18, borderWidth: StyleSheet.hairlineWidth, padding: spacing.md, gap: 4 },
  title: { fontFamily: fontFamilies.semibold, fontSize: 17 },
  button: { marginTop: spacing.sm },
});

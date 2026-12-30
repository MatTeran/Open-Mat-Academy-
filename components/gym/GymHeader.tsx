import { useEffect, useState } from 'react';
import { Image, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppTheme } from '../../lib/providers/ThemeProvider';
import { fontFamilies, spacing } from '../../lib/theme';
import type { GymLook } from '../../services/supabase/gymLook';
import { Text } from '../ui/Text';
import { GymLogo } from './GymLogo';

const stockBanner = require('../../assets/home-hero.jpg');
const LOGO = 92;

/** The gym's banner, edge to edge, with its logo and name. */
export function GymHeader({ look }: { look: Pick<GymLook, 'name' | 'place' | 'logoUrl' | 'bannerUrl'> }) {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [look.bannerUrl]);
  const height = Math.min(260, width * 0.45) + insets.top;

  return (
    <View>
      <Image
        source={look.bannerUrl && !broken ? { uri: look.bannerUrl } : stockBanner}
        style={{ width: '100%', height }}
        resizeMode="cover"
        accessible={false}
        onError={() => setBroken(true)}
      />
      <View style={styles.below}>
        <View style={[styles.ring, { backgroundColor: colors.primaryBackground }]}>
          <GymLogo name={look.name} url={look.logoUrl} size={LOGO} />
        </View>
        <Text accessibilityRole="header" style={[styles.name, { color: colors.text }]}>
          {look.name}
        </Text>
        {look.place ? <Text variant="bodyMuted">{look.place}</Text> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  below: { paddingHorizontal: spacing.lg },
  ring: {
    alignSelf: 'flex-start',
    marginTop: -(LOGO / 2) - 4,
    marginLeft: -4,
    marginBottom: spacing.sm,
    padding: 4,
    borderRadius: LOGO,
  },
  name: { fontFamily: fontFamilies.bold, fontSize: 26, lineHeight: 32 },
});

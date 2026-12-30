import { useEffect, useState } from 'react';
import { Image, StyleSheet, Text as PlainText, View } from 'react-native';

import { useAppTheme } from '../../lib/providers/ThemeProvider';
import { fontFamilies } from '../../lib/theme';

/** "Valley Mat Club" → "VM", "209 Jiu Jitsu" → "209" */
export function gymInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const first = words[0] ?? '';
  if (/^\d{2,3}$/.test(first)) return first;
  return words.slice(0, 2).map((word) => word[0]).join('').toUpperCase();
}

/** A gym's round logo. Its initials stand in until it adds one. */
export function GymLogo({ name, url, size = 92 }: { name: string; url: string | null; size?: number }) {
  const { colors } = useAppTheme();
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [url]);
  const round = { width: size, height: size, borderRadius: size / 2 };
  if (url && !broken) {
    return (
      <Image
        source={{ uri: url }}
        style={round}
        accessibilityLabel={`${name} logo`}
        onError={() => setBroken(true)}
      />
    );
  }
  return (
    <View style={[round, styles.initials, { backgroundColor: colors.goldTintSurface, borderColor: colors.goldAccent }]}>
      <PlainText
        allowFontScaling={false}
        style={{ color: colors.goldAccent, fontFamily: fontFamilies.bold, fontSize: size * 0.32 }}
      >
        {gymInitials(name)}
      </PlainText>
    </View>
  );
}

const styles = StyleSheet.create({
  initials: { alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
});

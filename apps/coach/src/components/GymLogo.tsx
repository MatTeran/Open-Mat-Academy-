import { useEffect, useState } from 'react';
import { Image, StyleSheet, Text as PlainText, View } from 'react-native';

import { fontFamilies, useAppTheme } from '@openmat/shared';

import { gymInitials } from '../lib/names';

/** The gym's round logo. Its initials stand in until it adds one. */
export function GymLogo({ name, url, size }: { name: string; url: string | null; size: number }) {
  const { colors } = useAppTheme();
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [url]);
  const round = { width: size, height: size, borderRadius: size / 2 };
  if (url && !broken) {
    return <Image source={{ uri: url }} style={round} accessibilityLabel={`${name} logo`} onError={() => setBroken(true)} />;
  }
  return (
    <View style={[round, styles.initials, { backgroundColor: colors.text }]}>
      <PlainText
        allowFontScaling={false}
        numberOfLines={1}
        style={{ color: colors.primaryBackground, fontFamily: fontFamilies.display, fontSize: size * 0.32 }}
      >
        {gymInitials(name)}
      </PlainText>
    </View>
  );
}

const styles = StyleSheet.create({ initials: { alignItems: 'center', justifyContent: 'center' } });

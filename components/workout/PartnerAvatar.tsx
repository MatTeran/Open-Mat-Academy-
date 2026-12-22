import { Image, StyleSheet, View } from 'react-native';

import { normalizeBelt, PARTNER_BELT_COLORS, partnerInitials } from '../../lib/data/gymMates';
import { useAppTheme } from '../../lib/providers/ThemeProvider';
import { fontFamilies } from '../../lib/theme';
import type { PartnerLink } from '../../types/workout';
import { Text } from '../ui/Text';

interface PartnerAvatarProps {
  name: string;
  /** Linked gym-mate (photo / belt). Free-typed names show plain initials. */
  link?: Pick<PartnerLink, 'belt' | 'avatarUrl'> | null;
  size?: number;
}

/**
 * Round partner avatar: the gym-mate's photo or initials, ringed in their
 * belt colour. Decorative — the name next to it carries the meaning.
 */
export function PartnerAvatar({ name, link, size = 32 }: PartnerAvatarProps) {
  const { colors } = useAppTheme();
  const linked = Boolean(link);
  const belt = PARTNER_BELT_COLORS[normalizeBelt(link?.belt)];
  const ring = linked ? belt.fill : colors.border;
  const fill = linked ? belt.fill : colors.elevatedSurface;
  const textColor = linked ? belt.text : colors.secondaryText;

  return (
    <View
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={[
        styles.ring,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          borderColor: linked && belt.fill === PARTNER_BELT_COLORS.white.fill ? colors.border : ring,
          backgroundColor: fill,
        },
      ]}
    >
      {link?.avatarUrl ? (
        <Image
          source={{ uri: link.avatarUrl }}
          style={{
            width: size - 4,
            height: size - 4,
            borderRadius: (size - 4) / 2,
          }}
        />
      ) : (
        <Text
          style={{
            color: textColor,
            fontFamily: fontFamilies.semibold,
            fontSize: Math.max(10, Math.round(size * 0.38)),
          }}
        >
          {partnerInitials(name)}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  ring: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    overflow: 'hidden',
  },
});

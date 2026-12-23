import {
  StyleSheet,
  Text as RNText,
  TextProps as RNTextProps,
  type TextStyle,
} from 'react-native';

import { useAppTheme } from '../../lib/providers/ThemeProvider';
import type { TypographyVariant } from '../../lib/theme';

export interface AppTextProps extends RNTextProps {
  variant?: TypographyVariant;
  muted?: boolean;
  gold?: boolean;
}

/**
 * Brand-aware text primitive. Prefer this over raw RN Text.
 */
export function Text({
  variant = 'body',
  muted = false,
  gold = false,
  style,
  ...rest
}: AppTextProps) {
  const { typography, colors } = useAppTheme();
  // Bigger text needs a taller line, or phones slice the tops off the letters.
  const base: TextStyle = typography[variant];
  const custom = StyleSheet.flatten(style);
  const fitted =
    base.lineHeight && custom?.fontSize && !custom.lineHeight
      ? Math.round(custom.fontSize * 1.25)
      : 0;

  return (
    <RNText
      style={[
        base,
        fitted > (base.lineHeight ?? 0) && { lineHeight: fitted },
        muted && { color: colors.secondaryText },
        gold && { color: colors.goldAccent },
        style,
      ]}
      {...rest}
    />
  );
}

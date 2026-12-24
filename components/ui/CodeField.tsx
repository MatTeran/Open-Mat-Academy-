import { useRef, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { useAppTheme } from '../../lib/providers/ThemeProvider';
import { fontFamilies, radii } from '../../lib/theme';
import { Text } from './Text';

export const CODE_LENGTH = 6;

interface CodeFieldProps {
  value: string;
  onChange: (next: string) => void;
  error?: boolean;
  disabled?: boolean;
}

/** Six boxes for a code from an email. One real text box sits on top, so pasting and autofill work. */
export function CodeField({ value, onChange, error, disabled }: CodeFieldProps) {
  const { colors } = useAppTheme();
  const input = useRef<TextInput>(null);
  const [focused, setFocused] = useState(false);
  return (
    <Pressable accessible={false} onPress={() => input.current?.focus()}>
      <View style={styles.row} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        {Array.from({ length: CODE_LENGTH }, (_, index) => {
          const active = focused && index === Math.min(value.length, CODE_LENGTH - 1);
          return (
            <View
              key={index}
              style={[
                styles.box,
                {
                  backgroundColor: colors.secondaryBackground,
                  borderColor: error ? colors.error : active ? colors.goldAccent : colors.border,
                  borderWidth: active ? 2 : 1,
                },
              ]}
            >
              <Text style={[styles.digit, { color: colors.text }]}>{value[index] ?? ''}</Text>
            </View>
          );
        })}
      </View>
      <TextInput
        ref={input}
        accessibilityLabel="6-digit code"
        value={value}
        onChangeText={(next) => onChange(next.replace(/\D/g, '').slice(0, CODE_LENGTH))}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        editable={!disabled}
        autoFocus
        keyboardType="number-pad"
        autoComplete="one-time-code"
        textContentType="oneTimeCode"
        caretHidden
        style={styles.input}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 8 },
  box: { flex: 1, height: 62, borderRadius: radii.md, alignItems: 'center', justifyContent: 'center' },
  digit: { fontFamily: fontFamilies.semibold, fontSize: 28, lineHeight: 36 },
  input: { ...StyleSheet.absoluteFillObject, opacity: 0.02, fontSize: 28 },
});

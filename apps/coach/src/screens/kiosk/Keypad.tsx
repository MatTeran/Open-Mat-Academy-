import { Pressable, StyleSheet, View } from 'react-native';

import { Text, useAppTheme } from '@openmat/shared';

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'Delete'];

/** Four dots and a big number pad. Calls onChange with up to four digits. */
export function Keypad({
  value,
  onChange,
  disabled = false,
  keyHeight = 78,
}: {
  value: string;
  onChange: (next: string) => void;
  disabled?: boolean;
  keyHeight?: number;
}) {
  const { colors } = useAppTheme();
  return (
    <View style={styles.wrap}>
      <View style={styles.dots} accessible accessibilityLabel={`${value.length} of 4 numbers entered`}>
        {[0, 1, 2, 3].map((index) => (
          <View
            key={index}
            style={[
              styles.dot,
              { borderColor: colors.secondaryText, backgroundColor: index < value.length ? colors.text : 'transparent' },
            ]}
          />
        ))}
      </View>
      <View style={styles.pad}>
        {KEYS.map((key, index) =>
          key === '' ? (
            <View key={index} style={styles.cell} />
          ) : (
            <View key={index} style={styles.cell}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={key === 'Delete' ? 'Delete number' : key}
                disabled={disabled}
                onPress={() => onChange(key === 'Delete' ? value.slice(0, -1) : (value + key).slice(0, 4))}
              >
                {({ pressed }) => (
                  <View
                    style={[
                      styles.key,
                      {
                        height: keyHeight,
                        backgroundColor:
                          key === 'Delete' ? 'transparent' : pressed ? colors.secondaryText : colors.goldMuted,
                        opacity: disabled ? 0.4 : 1,
                      },
                    ]}
                  >
                    <Text style={key === 'Delete' ? styles.deleteLabel : styles.keyLabel}>{key}</Text>
                  </View>
                )}
              </Pressable>
            </View>
          ),
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 18 },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 22 },
  dot: { width: 22, height: 22, borderRadius: 11, borderWidth: 2 },
  pad: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -6, rowGap: 12 },
  cell: { width: '33.333%', paddingHorizontal: 6 },
  key: { borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  keyLabel: { fontSize: 30, fontWeight: '500' },
  deleteLabel: { fontSize: 18, fontWeight: '600' },
});

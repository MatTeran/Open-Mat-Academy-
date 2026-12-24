import { useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppTheme } from '../../lib/providers/ThemeProvider';
import { radii, spacing } from '../../lib/theme';
import { Button } from './Button';
import { Text } from './Text';

interface ChoiceFieldProps {
  label: string;
  /** Shown until something is chosen. */
  placeholder: string;
  options: { label: string; value: number }[];
  value: number | null;
  onChange: (value: number) => void;
  error?: boolean;
}

/** A field that opens a list to pick one answer from. */
export function ChoiceField({ label, placeholder, options, value, onChange, error = false }: ChoiceFieldProps) {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const chosen = options.find((option) => option.value === value)?.label;

  return (
    <View style={styles.wrapper}>
      <Text variant="label" style={styles.label}>
        {label}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}, ${chosen ?? 'not chosen'}`}
        onPress={() => setOpen(true)}
        style={[
          styles.field,
          { backgroundColor: colors.secondaryBackground, borderColor: error ? colors.error : colors.border },
        ]}
      >
        <Text variant="body" numberOfLines={1} style={chosen ? null : { color: colors.secondaryText }}>
          {chosen ?? placeholder}
        </Text>
      </Pressable>
      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <View style={styles.backdrop}>
          <Pressable
            style={StyleSheet.absoluteFill}
            accessibilityRole="button"
            accessibilityLabel="Close list"
            onPress={() => setOpen(false)}
          />
          <View
            style={[
              styles.sheet,
              { backgroundColor: colors.primaryBackground, paddingBottom: insets.bottom + spacing.sm },
            ]}
          >
            <FlatList
              data={options}
              keyExtractor={(option) => String(option.value)}
              initialNumToRender={20}
              renderItem={({ item }) => (
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected: item.value === value }}
                  onPress={() => {
                    onChange(item.value);
                    setOpen(false);
                  }}
                  style={[styles.row, { borderBottomColor: colors.border }]}
                >
                  <Text variant="body" gold={item.value === value}>
                    {item.label}
                  </Text>
                </Pressable>
              )}
            />
            <Button label="Cancel" variant="ghost" onPress={() => setOpen(false)} />
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { flex: 1, gap: spacing.xs },
  label: { marginLeft: spacing.xxs },
  field: {
    minHeight: 52,
    borderRadius: radii.md,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    justifyContent: 'center',
  },
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0, 0, 0, 0.45)' },
  sheet: {
    maxHeight: '70%',
    borderTopLeftRadius: radii.xl,
    borderTopRightRadius: radii.xl,
    paddingTop: spacing.md,
    paddingHorizontal: spacing.lg,
  },
  row: { minHeight: 52, justifyContent: 'center', borderBottomWidth: StyleSheet.hairlineWidth },
});

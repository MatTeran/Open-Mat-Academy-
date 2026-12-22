import type { PropsWithChildren } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppTheme } from '../../lib/providers/ThemeProvider';
import { spacing, w1Radii } from '../../lib/theme';
import { Button } from '../ui/Button';
import { Spacer } from '../ui/Spacer';

interface InsightSheetProps {
  visible: boolean;
  onClose: () => void;
}

/** Bottom sheet used by the Training Insights detail views. */
export function InsightSheet({ visible, onClose, children }: PropsWithChildren<InsightSheetProps>) {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable
        style={[styles.backdrop, { backgroundColor: colors.overlay }]}
        onPress={onClose}
        accessibilityLabel="Close"
        accessibilityRole="button"
      >
        <Pressable
          style={[
            styles.sheet,
            {
              backgroundColor: colors.cardBackground,
              paddingBottom: Math.max(insets.bottom, spacing.lg),
            },
          ]}
          onPress={(event) => event.stopPropagation()}
          accessible={false}
        >
          <View style={[styles.handle, { backgroundColor: colors.border }]} />
          <ScrollView bounces={false} showsVerticalScrollIndicator={false}>
            {children}
            <Spacer size="lg" />
            <Button label="Close" variant="ghost" onPress={onClose} />
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

export const insightSheetStyles = StyleSheet.create({
  metricGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  metric: {
    flexBasis: '47%',
    flexGrow: 1,
    borderRadius: 14,
    borderWidth: 1,
    padding: spacing.sm,
    gap: 2,
  },
});

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheet: {
    maxHeight: '88%',
    borderTopLeftRadius: w1Radii.card,
    borderTopRightRadius: w1Radii.card,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
  },
  handle: {
    alignSelf: 'center',
    width: 36,
    height: 4,
    borderRadius: 2,
    marginBottom: spacing.md,
  },
});

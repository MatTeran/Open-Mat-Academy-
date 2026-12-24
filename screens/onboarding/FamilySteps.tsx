import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';

import { AuthScreen, Button, Input, Spacer, Text } from '../../components';
import type { FamilyPlan } from '../../lib/familyPlan';
import { useAppTheme } from '../../lib/providers/ThemeProvider';
import { fontFamilies, spacing } from '../../lib/theme';

export type Who = 'me' | 'both' | 'kids';

type Choice = { key: Who | 'gym'; icon: keyof typeof Ionicons.glyphMap; title: string; body: string };

const CHOICES: Choice[] = [
  { key: 'me', icon: 'body', title: 'I train', body: 'Book classes, check in and follow my belt.' },
  { key: 'both', icon: 'people', title: 'We train as a family', body: 'My kids and I all train, on one account.' },
  { key: 'kids', icon: 'happy', title: 'I’m a parent', body: 'I bring my kids. I don’t train myself.' },
  { key: 'gym', icon: 'business', title: 'I run a gym', body: 'Set up my gym on the My Gi website.' },
];

export function WhoStep({
  onPick,
  onSignOut,
  gymSignupUrl,
}: {
  onPick: (who: Who) => void;
  onSignOut: () => void;
  gymSignupUrl: string;
}) {
  const { colors } = useAppTheme();
  return (
    <AuthScreen
      title="What brings you to My Gi?"
      subtitle="You can change this later in Profile."
      footer={
        <Button label="Sign out" variant="ghost" onPress={onSignOut} />
      }
    >
      <View style={styles.list}>
        {CHOICES.map((item) => (
          <Pressable
            key={item.key}
            accessibilityRole="button"
            accessibilityLabel={`${item.title}. ${item.body}`}
            onPress={() => {
              void Haptics.selectionAsync();
              if (item.key === 'gym') void Linking.openURL(gymSignupUrl);
              else onPick(item.key);
            }}
          >
            {({ pressed }) => (
              <View
                style={[
                  styles.row,
                  { borderColor: colors.border, backgroundColor: colors.secondaryBackground, opacity: pressed ? 0.8 : 1 },
                ]}
              >
                <View style={[styles.icon, { backgroundColor: colors.goldTintSurface }]}>
                  <Ionicons name={item.icon} size={26} color={colors.goldAccent} />
                </View>
                <View style={styles.copy}>
                  <Text style={[styles.title, { color: colors.text }]}>{item.title}</Text>
                  <Text variant="bodyMuted">{item.body}</Text>
                </View>
                <Ionicons name="chevron-forward" size={20} color={colors.secondaryText} />
              </View>
            )}
          </Pressable>
        ))}
      </View>
    </AuthScreen>
  );
}

const MAX_KIDS = 12;

export function KidsStep({
  initial,
  trains,
  onBack,
  onDone,
}: {
  initial: string[];
  trains: boolean;
  onBack: () => void;
  onDone: (plan: FamilyPlan) => void;
}) {
  const [names, setNames] = useState<string[]>(initial.length ? initial : ['']);
  const [tried, setTried] = useState(false);
  const kids = names.map((name) => name.trim()).filter(Boolean);
  const set = (index: number, value: string) => setNames((list) => list.map((name, i) => (i === index ? value : name)));

  return (
    <AuthScreen
      title="Add your kids"
      subtitle="Just a name. Their coach can fill in the rest."
      onBack={onBack}
      footer={
        <Button
          label="Done"
          onPress={() => {
            setTried(true);
            if (kids.length) onDone({ trains, kids });
          }}
        />
      }
    >
      <View style={styles.list}>
        {names.map((name, index) => (
          <Input
            key={index}
            label={index === 0 ? 'Child’s first and last name' : `Child ${index + 1}`}
            value={name}
            onChangeText={(value) => set(index, value)}
            autoCapitalize="words"
            autoCorrect={false}
            maxLength={80}
            placeholder="First and last name"
            error={tried && index === 0 && !kids.length ? 'Type your child’s name.' : null}
          />
        ))}
      </View>
      {names.length < MAX_KIDS ? (
        <>
          <Spacer size="md" />
          <Button label="Add another child" variant="secondary" onPress={() => setNames((list) => [...list, ''])} />
        </>
      ) : null}
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing.md },
  row: {
    minHeight: 84,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderWidth: 1,
    borderRadius: 18,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
  },
  icon: { width: 52, height: 52, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  copy: { flex: 1, gap: 2 },
  title: { fontFamily: fontFamilies.semibold, fontSize: 19, lineHeight: 25 },
});

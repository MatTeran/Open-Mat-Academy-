import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Text, useAppTheme } from '@openmat/shared';

import type { KioskName } from '../../lib/live/kiosk';

const ROWS = ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'];

/**
 * Type a few letters, tap your name. Has its own keyboard so the iPad's never
 * covers the names or suggests what the last person typed.
 */
export function NameSearch({
  query,
  onQuery,
  find,
  onPick,
  busy,
  keyHeight = 50,
}: {
  query: string;
  onQuery: (next: string) => void;
  find: (query: string) => Promise<KioskName[]>;
  onPick: (person: KioskName) => void;
  busy: boolean;
  keyHeight?: number;
}) {
  const { colors } = useAppTheme();
  const [found, setFound] = useState<{ query: string; people: KioskName[]; error?: string } | null>(null);
  const ready = query.trim().length >= 2;

  useEffect(() => {
    if (!ready) {
      setFound(null);
      return;
    }
    let active = true;
    const wait = setTimeout(() => {
      find(query)
        .then((people) => active && setFound({ query, people }))
        .catch((err: unknown) => active && setFound({ query, people: [], error: err instanceof Error ? err.message : 'Please try again.' }));
    }, 150);
    return () => {
      active = false;
      clearTimeout(wait);
    };
  }, [find, query, ready]);

  const people = ready ? (found?.people ?? []) : [];
  const hint = !ready
    ? 'Type two letters.'
    : found?.error
      ? found.error
      : found?.query === query && people.length === 0
        ? 'Can’t find you? Ask a coach and they’ll add you.'
        : null;

  const keyStyle = (pressed: boolean) => [styles.key, { height: keyHeight, backgroundColor: pressed ? colors.secondaryText : colors.goldMuted }];

  return (
    <View style={styles.wrap}>
      <View style={[styles.field, { borderColor: colors.secondaryText }]} accessible accessibilityLabel={`Name: ${query || 'empty'}`}>
        <Text style={styles.fieldText} muted={!query} numberOfLines={1}>
          {query || 'Type your first or last name'}
        </Text>
      </View>
      <View style={styles.people}>
        {people.map((person) => (
          <Pressable
            key={person.id}
            accessibilityRole="button"
            accessibilityLabel={`Check in ${person.name}${person.note ? `, ${person.note}` : ''}`}
            disabled={busy}
            onPress={() => onPick(person)}
          >
            {({ pressed }) => (
              <View style={[styles.person, { backgroundColor: pressed ? colors.secondaryText : colors.goldMuted }]}>
                <Text style={styles.personName}>{person.name}</Text>
                <Text variant="body" muted>
                  {person.note ?? 'Tap to check in'}
                </Text>
              </View>
            )}
          </Pressable>
        ))}
        {hint ? (
          <Text variant="body" muted style={styles.hint}>
            {hint}
          </Text>
        ) : null}
      </View>
      <View style={styles.keyboard}>
        {ROWS.map((row, index) => (
          <View key={row} style={[styles.row, index === 1 && styles.rowInset]}>
            {row.split('').map((letter) => (
              <Pressable
                key={letter}
                style={styles.letterCell}
                accessibilityRole="button"
                accessibilityLabel={letter}
                onPress={() => onQuery((query + (query && !query.endsWith(' ') ? letter.toLowerCase() : letter)).slice(0, 24))}
              >
                {({ pressed }) => (
                  <View style={keyStyle(pressed)}>
                    <Text style={styles.letter}>{letter}</Text>
                  </View>
                )}
              </Pressable>
            ))}
            {index === 2 ? (
              <>
                <Pressable
                  style={styles.wideCell}
                  accessibilityRole="button"
                  accessibilityLabel="Space"
                  onPress={() => onQuery(query && !query.endsWith(' ') ? `${query} ` : query)}
                >
                  {({ pressed }) => (
                    <View style={keyStyle(pressed)}>
                      <Text style={styles.word}>Space</Text>
                    </View>
                  )}
                </Pressable>
                <Pressable
                  style={styles.wideCell}
                  accessibilityRole="button"
                  accessibilityLabel="Delete letter"
                  onPress={() => onQuery(query.slice(0, -1))}
                >
                  {({ pressed }) => (
                    <View style={keyStyle(pressed)}>
                      <Text style={styles.word}>Delete</Text>
                    </View>
                  )}
                </Pressable>
              </>
            ) : null}
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 14, flex: 1 },
  field: { height: 58, borderWidth: 2, borderRadius: 16, justifyContent: 'center', paddingHorizontal: 18 },
  fieldText: { fontSize: 22 },
  people: { minHeight: 264, flexGrow: 1, gap: 8 },
  person: {
    height: 60,
    borderRadius: 16,
    paddingHorizontal: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  personName: { fontSize: 21, fontWeight: '600' },
  hint: { padding: 6 },
  keyboard: { gap: 7 },
  row: { flexDirection: 'row', gap: 5 },
  rowInset: { paddingHorizontal: '5%' },
  letterCell: { flex: 1 },
  wideCell: { flex: 2 },
  key: { borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  letter: { fontSize: 20, fontWeight: '500' },
  word: { fontSize: 16, fontWeight: '500' },
});

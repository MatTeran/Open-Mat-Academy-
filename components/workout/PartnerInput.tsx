import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useGymPartnerSearch } from '../../hooks/useGymPartnerSearch';
import { gymMateToLink, type GymMate } from '../../lib/data/gymMates';
import { SUGGESTED_PARTNERS } from '../../lib/data/workoutOptions';
import { useAppTheme } from '../../lib/providers/ThemeProvider';
import { useWorkouts } from '../../lib/providers/WorkoutProvider';
import { fontFamilies, radii, spacing, w1Radii } from '../../lib/theme';
import type { PartnerLink } from '../../types/workout';
import { Input } from '../ui/Input';
import { Spacer } from '../ui/Spacer';
import { Text } from '../ui/Text';
import { GymMateRow } from './GymMateRow';
import { PartnerAvatar } from './PartnerAvatar';

interface PartnerInputProps {
  partners: string[];
  /** Gym-mate links for this log (optional; free-typed names have none). */
  partnerLinks?: PartnerLink[];
  onChange: (partners: string[], partnerLinks: PartnerLink[]) => void;
  recentPartners?: string[];
}

const key = (value: string) => value.trim().toLowerCase();

export function PartnerInput({
  partners,
  partnerLinks = [],
  onChange,
  recentPartners = [],
}: PartnerInputProps) {
  const { colors } = useAppTheme();
  const { partnerLinks: knownLinks } = useWorkouts();
  const [name, setName] = useState('');
  const typed = name.trim();
  const { results, loading, error, demo } = useGymPartnerSearch(typed);

  const linkByName = useMemo(() => {
    const map = new Map<string, PartnerLink>();
    for (const link of partnerLinks) {
      map.set(key(link.name), link);
    }
    return map;
  }, [partnerLinks]);

  const selectedKeys = useMemo(() => new Set(partners.map(key)), [partners]);
  const selectedIds = useMemo(
    () => new Set(partnerLinks.map((link) => link.userId)),
    [partnerLinks],
  );

  const suggestions = useMemo(() => {
    const ordered: string[] = [];
    const pushUnique = (value: string) => {
      const k = key(value);
      if (selectedKeys.has(k) || ordered.some((item) => key(item) === k)) {
        return;
      }
      ordered.push(value);
    };
    recentPartners.forEach(pushUnique);
    SUGGESTED_PARTNERS.forEach(pushUnique);
    return ordered.slice(0, 8);
  }, [recentPartners, selectedKeys]);

  const filteredSuggestions = typed
    ? suggestions.filter((item) => key(item).includes(key(typed)))
    : suggestions;
  const gymMates = results.filter((mate) => !selectedIds.has(mate.userId)).slice(0, 5);

  const addName = (raw: string, link?: PartnerLink | null) => {
    const trimmed = raw.trim();
    if (!trimmed) {
      return;
    }
    setName('');
    if (selectedKeys.has(key(trimmed))) {
      return;
    }
    // Re-use a link you made before for the same name.
    const resolved = link ?? knownLinks.get(key(trimmed)) ?? null;
    const nextLinks = resolved
      ? [...partnerLinks.filter((item) => key(item.name) !== key(trimmed)), { ...resolved, name: trimmed }]
      : partnerLinks;
    onChange([...partners, trimmed], nextLinks);
  };

  const addGymMate = (mate: GymMate) => {
    if (selectedIds.has(mate.userId)) {
      setName('');
      return;
    }
    addName(mate.name, gymMateToLink(mate));
  };

  const removePartner = (partner: string) => {
    onChange(
      partners.filter((item) => item !== partner),
      partnerLinks.filter((link) => key(link.name) !== key(partner)),
    );
  };

  return (
    <View>
      <Text variant="label">Training Partners</Text>
      <Spacer size="xs" />
      <Text variant="caption" muted>
        Optional · Type a name to find people from your gym
      </Text>
      <Spacer size="sm" />
      <Input
        placeholder="Who did you roll with?"
        value={name}
        onChangeText={setName}
        onSubmitEditing={() => addName(name)}
        returnKeyType="done"
        autoCorrect={false}
        accessibilityLabel="Training partner name"
      />

      {typed ? (
        <>
          <Spacer size="sm" />
          <Text variant="caption" muted>
            {demo ? 'From your gym (demo)' : 'From your gym'}
          </Text>
          <Spacer size="xs" />
          <View style={styles.list}>
            {loading && gymMates.length === 0 ? (
              <Text variant="caption" muted>
                Searching your gym…
              </Text>
            ) : null}
            {error ? (
              <Text variant="caption" muted>
                {error}
              </Text>
            ) : null}
            {gymMates.map((mate) => (
              <GymMateRow
                key={mate.userId}
                mate={mate}
                actionLabel="Add"
                onPress={() => addGymMate(mate)}
              />
            ))}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Just use ${typed}, a visitor or someone not on My Gi`}
              onPress={() => addName(typed)}
              style={({ pressed }) => [
                styles.justUse,
                {
                  borderColor: colors.border,
                  backgroundColor: pressed ? colors.goldMuted : 'transparent',
                },
              ]}
            >
              <Text style={[styles.justUseTitle, { color: colors.text }]} numberOfLines={1}>
                Just use “{typed}”
              </Text>
              <Text variant="caption" muted>
                A visitor or someone not on My Gi
              </Text>
            </Pressable>
          </View>
        </>
      ) : null}

      {filteredSuggestions.length > 0 ? (
        <>
          <Spacer size="sm" />
          <Text variant="caption" muted>
            {recentPartners.length > 0 ? 'Recent & suggested' : 'Suggested'}
          </Text>
          <Spacer size="xs" />
          <View style={styles.wrap}>
            {filteredSuggestions.map((partner) => {
              const link = knownLinks.get(key(partner));
              return (
                <Pressable
                  key={partner}
                  accessibilityRole="button"
                  accessibilityLabel={`Add ${partner}`}
                  onPress={() => addName(partner)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: colors.elevatedSurface,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  {link ? <PartnerAvatar name={partner} link={link} size={22} /> : null}
                  <Text variant="caption" style={{ color: colors.secondaryText }}>
                    + {partner}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </>
      ) : null}

      {partners.length > 0 ? (
        <>
          <Spacer size="md" />
          <View style={styles.wrap}>
            {partners.map((partner) => {
              const link = linkByName.get(key(partner)) ?? null;
              return (
                <Pressable
                  key={partner}
                  onPress={() => removePartner(partner)}
                  accessibilityRole="button"
                  accessibilityLabel={`Remove ${partner}`}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: colors.goldMuted,
                      borderColor: colors.goldAccent,
                    },
                  ]}
                >
                  {link ? <PartnerAvatar name={partner} link={link} size={22} /> : null}
                  <Text variant="caption" style={{ color: colors.goldAccent }}>
                    {partner}  ×
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  list: {
    gap: spacing.xs,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 36,
    borderRadius: radii.pill,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xxs,
  },
  justUse: {
    minHeight: 56,
    borderRadius: w1Radii.control,
    borderWidth: 1,
    borderStyle: 'dashed',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    justifyContent: 'center',
    gap: 2,
  },
  justUseTitle: {
    fontFamily: fontFamilies.semibold,
    fontSize: 16,
  },
});

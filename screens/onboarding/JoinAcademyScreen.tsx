import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Pressable,
  Share,
  StyleSheet,
  View,
} from 'react-native';

import { AuthScreen, Banner, Button, Input, Spacer, Text } from '../../components';
import { useAuth } from '../../hooks';
import { useMembership } from '../../lib/providers/MembershipProvider';
import { useAppTheme } from '../../lib/providers/ThemeProvider';
import { COACH_WEB_URL } from '../../lib/constants';
import { setParentFlag } from '../../lib/onboardingIntent';
import { fontFamilies, spacing } from '../../lib/theme';
import {
  previewAcademyJoin,
  searchAcademies,
  type AcademyListing,
} from '../../services/supabase/academies';

type Mode = 'search' | 'code';
type Intent = 'train' | 'parent' | 'owner';

const INTENTS: { key: Intent; icon: keyof typeof Ionicons.glyphMap; title: string; body: string }[] = [
  { key: 'train', icon: 'body', title: 'I train', body: 'Reserve classes, check in and track your progress.' },
  { key: 'parent', icon: 'people', title: 'I’m a parent', body: 'Book classes for your kids and follow their belts.' },
  { key: 'owner', icon: 'business', title: 'I run a gym', body: 'Set up your gym on My Gi. Free for 30 days.' },
];

/** Web page where a gym owner signs up, with the gym's name filled in. */
function gymSignupLink(name?: string): string {
  const gym = name?.trim();
  return `${COACH_WEB_URL}/start${gym ? `?gym=${encodeURIComponent(gym.slice(0, 80))}` : ''}`;
}

function placeLabel(listing: AcademyListing): string {
  return [listing.city, listing.state].filter(Boolean).join(', ');
}

function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return 'Something went wrong. Check your connection and try again.';
}

/**
 * Shown after sign-up until the member belongs to an academy, and whenever
 * they open a join link (openmat://join?code=… or ?invite=…).
 */
export function JoinAcademyScreen() {
  const { colors } = useAppTheme();
  const { signOut } = useAuth();
  const { gate, pendingLink, join, dismissPendingLink } = useMembership();

  const [intent, setIntent] = useState<Intent | null>(null);
  const [mode, setMode] = useState<Mode>('search');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<AcademyListing[]>([]);
  const [searching, setSearching] = useState(false);
  const [code, setCode] = useState('');
  const [selected, setSelected] = useState<AcademyListing | null>(null);
  const [linkPreview, setLinkPreview] = useState<AcademyListing | null>(null);
  const [linkLoading, setLinkLoading] = useState(false);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const searchSeq = useRef(0);

  const alreadyMember = gate === 'ready';

  // Look up the academy behind a join link.
  useEffect(() => {
    let active = true;
    if (!pendingLink) {
      setLinkPreview(null);
      return;
    }
    setLinkLoading(true);
    setError(null);
    previewAcademyJoin(pendingLink)
      .then((preview) => {
        if (!active) {
          return;
        }
        setLinkPreview(preview);
        if (!preview) {
          setError(
            pendingLink.inviteToken
              ? 'This invite link has expired or was already used. Ask your gym for a new one, or find your gym below.'
              : 'That join code didn’t match a gym. Check it and try again.',
          );
        }
      })
      .catch((err) => active && setError(errorMessage(err)))
      .finally(() => active && setLinkLoading(false));
    return () => {
      active = false;
    };
  }, [pendingLink]);

  // Debounced search.
  const runSearch = useCallback(async (text: string) => {
    const seq = ++searchSeq.current;
    setSearching(true);
    try {
      const found = await searchAcademies(text);
      if (seq === searchSeq.current) {
        setResults(found);
      }
    } catch (err) {
      if (seq === searchSeq.current) {
        setError(errorMessage(err));
      }
    } finally {
      if (seq === searchSeq.current) {
        setSearching(false);
      }
    }
  }, []);

  useEffect(() => {
    if (mode !== 'search') {
      return;
    }
    const handle = setTimeout(() => {
      void runSearch(query);
    }, 300);
    return () => clearTimeout(handle);
  }, [mode, query, runSearch]);

  const doJoin = async (input: { academyId?: string; joinCode?: string; inviteToken?: string }) => {
    if (joining) {
      return;
    }
    setJoining(true);
    setError(null);
    try {
      await join(input);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      // The navigator moves on automatically (Home, or "waiting for approval").
    } catch (err) {
      setError(errorMessage(err));
      setJoining(false);
    }
  };

  const inviteMyGym = async () => {
    const gym = query.trim();
    try {
      await Share.share({
        message: `Hi coach! I’d love to use My Gi at ${gym || 'our gym'} to reserve classes, check in and track my progress. Setting up the gym takes a few minutes and is free for 30 days: ${gymSignupLink(gym)}`,
      });
    } catch {
      // Closed the share sheet.
    }
  };

  const choosing = !alreadyMember && !pendingLink && intent === null;

  const linkCard = pendingLink ? (
    <View
      style={[styles.card, { borderColor: colors.goldAccent, backgroundColor: colors.goldTintSurface }]}
    >
      {linkLoading ? (
        <ActivityIndicator color={colors.goldAccent} />
      ) : linkPreview ? (
        <>
          <Text variant="caption" style={{ color: colors.goldAccent, fontFamily: fontFamilies.semibold }}>
            {pendingLink.inviteToken ? 'YOU’RE INVITED' : 'JOIN CODE'}
          </Text>
          <Text style={[styles.cardTitle, { color: colors.text }]}>{linkPreview.academyName}</Text>
          {placeLabel(linkPreview) ? (
            <Text variant="caption" style={{ color: colors.secondaryText }}>
              {placeLabel(linkPreview)}
            </Text>
          ) : null}
          {linkPreview.requiresApproval ? (
            <Text variant="caption" style={{ color: colors.secondaryText, marginTop: spacing.xs }}>
              The gym approves new members before they get full access.
            </Text>
          ) : null}
          <Spacer size="md" />
          <Button
            label={`Join ${linkPreview.academyName}`}
            loading={joining}
            onPress={() => void doJoin(pendingLink)}
          />
        </>
      ) : null}
      <Spacer size="sm" />
      <Button
        label={alreadyMember ? 'Not now' : 'Find my gym another way'}
        variant="ghost"
        disabled={joining}
        onPress={() => void dismissPendingLink()}
      />
    </View>
  ) : null;

  return (
    <AuthScreen
      title={alreadyMember ? 'Join another gym' : choosing ? 'What brings you here?' : 'Find your gym'}
      subtitle={
        alreadyMember
          ? 'You opened a join link for another academy.'
          : choosing
            ? 'We’ll take you to the right place.'
            : intent === 'parent'
              ? 'Join your kids’ gym. You’ll add your kids right after.'
              : 'Join your gym to see its schedule, reserve classes and track your progress.'
      }
      footer={
        alreadyMember ? null : (
          <Button label="Sign out" variant="ghost" disabled={joining} onPress={() => void signOut()} />
        )
      }
    >
      {error ? (
        <>
          <Banner message={error} />
          <Spacer size="md" />
        </>
      ) : null}

      {linkCard}

      {choosing ? (
        <View style={styles.list}>
          {INTENTS.map((item) => (
            <Pressable
              key={item.key}
              accessibilityRole="button"
              accessibilityLabel={`${item.title}. ${item.body}`}
              onPress={() => {
                void Haptics.selectionAsync();
                if (item.key === 'owner') {
                  void Linking.openURL(gymSignupLink());
                  return;
                }
                void setParentFlag(item.key === 'parent');
                setIntent(item.key);
              }}
              style={[styles.row, styles.intent, { borderColor: colors.border, backgroundColor: colors.secondaryBackground }]}
            >
              <Ionicons name={item.icon} size={26} color={colors.goldAccent} />
              <View style={styles.rowCopy}>
                <Text style={{ color: colors.text, fontFamily: fontFamilies.semibold, fontSize: 17 }}>
                  {item.title}
                </Text>
                <Text variant="caption" style={{ color: colors.secondaryText }}>
                  {item.body}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color={colors.secondaryText} />
            </Pressable>
          ))}
        </View>
      ) : null}

      {!pendingLink && !choosing ? (
        <>
          <View style={styles.segment}>
            {(['search', 'code'] as Mode[]).map((value) => {
              const active = mode === value;
              return (
                <Pressable
                  key={value}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                  onPress={() => {
                    setMode(value);
                    setError(null);
                    setSelected(null);
                  }}
                  style={[
                    styles.segmentItem,
                    {
                      backgroundColor: active ? colors.goldMuted : 'transparent',
                      borderColor: active ? colors.goldAccent : colors.border,
                    },
                  ]}
                >
                  <Text
                    variant="caption"
                    style={{
                      color: active ? colors.goldAccent : colors.secondaryText,
                      fontFamily: active ? fontFamilies.semibold : fontFamilies.regular,
                    }}
                  >
                    {value === 'search' ? 'Search' : 'I have a code'}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <Spacer size="lg" />

          {mode === 'search' ? (
            <>
              <Input
                label="Gym name or city"
                placeholder="e.g. Open Mat or Tracy"
                value={query}
                onChangeText={(text) => {
                  setQuery(text);
                  setSelected(null);
                }}
                autoCapitalize="words"
                returnKeyType="search"
              />
              <Spacer size="md" />
              {searching && results.length === 0 ? (
                <ActivityIndicator color={colors.goldAccent} />
              ) : results.length === 0 ? (
                <Text variant="bodyMuted">
                  No gyms found. Try another name, or ask your gym for its join code.
                </Text>
              ) : (
                <View style={styles.list}>
                  {results.map((listing) => {
                    const active = selected?.academyId === listing.academyId;
                    return (
                      <Pressable
                        key={listing.academyId}
                        accessibilityRole="button"
                        accessibilityState={{ selected: active }}
                        onPress={() => {
                          void Haptics.selectionAsync();
                          setSelected(listing);
                        }}
                        style={[
                          styles.row,
                          {
                            borderColor: active ? colors.goldAccent : colors.border,
                            backgroundColor: active ? colors.goldTintSurface : colors.secondaryBackground,
                          },
                        ]}
                      >
                        <View style={styles.rowCopy}>
                          <Text style={{ color: colors.text, fontFamily: fontFamilies.semibold, fontSize: 15 }}>
                            {listing.academyName}
                          </Text>
                          {placeLabel(listing) ? (
                            <Text variant="caption" style={{ color: colors.secondaryText }}>
                              {placeLabel(listing)}
                              {listing.requiresApproval ? ' · approval required' : ''}
                            </Text>
                          ) : null}
                        </View>
                        <Ionicons
                          name={active ? 'checkmark-circle' : 'chevron-forward'}
                          size={22}
                          color={active ? colors.goldAccent : colors.secondaryText}
                        />
                      </Pressable>
                    );
                  })}
                </View>
              )}
              {!searching && query.trim().length >= 2 && !selected ? (
                <>
                  <Spacer size="lg" />
                  <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.secondaryBackground }]}>
                    <Text style={{ color: colors.text, fontFamily: fontFamilies.semibold, fontSize: 16 }}>
                      Don’t see your gym?
                    </Text>
                    <Spacer size="xs" />
                    <Text variant="caption" style={{ color: colors.secondaryText }}>
                      It may not be on My Gi yet. Send your coach a link. Setting up takes a few minutes.
                    </Text>
                    <Spacer size="md" />
                    <Button label="Invite my gym" variant="outlineGold" onPress={() => void inviteMyGym()} />
                  </View>
                </>
              ) : null}
              {selected ? (
                <>
                  <Spacer size="lg" />
                  <Button
                    label={`Join ${selected.academyName}`}
                    loading={joining}
                    onPress={() => void doJoin({ academyId: selected.academyId })}
                  />
                </>
              ) : null}
            </>
          ) : (
            <>
              <Input
                label="Join code"
                placeholder="6 characters, e.g. K7M2QX"
                value={code}
                onChangeText={(text) => setCode(text.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12))}
                autoCapitalize="characters"
                autoCorrect={false}
                returnKeyType="go"
                onSubmitEditing={() => code.length >= 4 && void doJoin({ joinCode: code })}
              />
              <Spacer size="sm" />
              <Text variant="caption" style={{ color: colors.secondaryText }}>
                Your gym can find its code in the Coach app or Coach Web.
              </Text>
              <Spacer size="lg" />
              <Button
                label="Join gym"
                loading={joining}
                disabled={code.length < 4}
                onPress={() => void doJoin({ joinCode: code })}
              />
            </>
          )}
        </>
      ) : null}
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderRadius: 18,
    padding: spacing.lg,
    marginBottom: spacing.lg,
  },
  cardTitle: {
    fontFamily: fontFamilies.bold,
    fontSize: 22,
    marginTop: 4,
  },
  segment: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  segmentItem: {
    flex: 1,
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 999,
    paddingVertical: 10,
  },
  list: {
    gap: spacing.sm,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
  },
  intent: {
    minHeight: 76,
  },
  rowCopy: {
    flex: 1,
    gap: 2,
  },
});

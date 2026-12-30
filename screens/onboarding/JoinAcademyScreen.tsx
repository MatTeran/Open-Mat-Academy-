import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  Share,
  StyleSheet,
  View,
} from 'react-native';

import { AuthScreen, Banner, Button, GymLogo, Input, Spacer, Text } from '../../components';
import { useAuth } from '../../hooks';
import { useMembership } from '../../lib/providers/MembershipProvider';
import { useAppTheme } from '../../lib/providers/ThemeProvider';
import { COACH_WEB_URL } from '../../lib/constants';
import { rememberedPlan, rememberPlan, type FamilyPlan } from '../../lib/familyPlan';
import { fontFamilies, spacing } from '../../lib/theme';
import {
  searchAcademies,
  type AcademyListing,
} from '../../services/supabase/academies';
import { fetchGymLook, type GymLook } from '../../services/supabase/gymLook';
import { KidsStep, WhoStep } from './FamilySteps';

type Mode = 'search' | 'code';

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
  const { signOut, user } = useAuth();
  const { gate, pendingLink, join, dismissPendingLink } = useMembership();

  const [step, setStep] = useState<'loading' | 'who' | 'kids' | 'gym'>('loading');
  const [plan, setPlan] = useState<FamilyPlan>({ trains: true, kids: [] });
  const [mode, setMode] = useState<Mode>('search');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<AcademyListing[]>([]);
  const [searching, setSearching] = useState(false);
  const [code, setCode] = useState('');
  const [selected, setSelected] = useState<AcademyListing | null>(null);
  const [linkPreview, setLinkPreview] = useState<GymLook | null>(null);
  const [linkLoading, setLinkLoading] = useState(false);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const searchSeq = useRef(0);

  const alreadyMember = gate === 'ready';
  // Teens join for themselves, so there's nothing to ask.
  const skipWho = alreadyMember || gate === 'pending' || user?.ageGroup === 'teen';
  const userId = user?.id ?? null;

  // Someone who closed the app halfway keeps their answers.
  useEffect(() => {
    let active = true;
    if (skipWho || !userId) {
      setStep('gym');
      return undefined;
    }
    void rememberedPlan(userId).then((saved) => {
      if (!active) return;
      if (saved) setPlan(saved);
      setStep(saved ? 'gym' : 'who');
    });
    return () => {
      active = false;
    };
  }, [skipWho, userId]);

  const choosePlan = (next: FamilyPlan) => {
    setPlan(next);
    if (userId) void rememberPlan(userId, next);
    setStep('gym');
  };

  // Look up the academy behind a join link.
  useEffect(() => {
    let active = true;
    if (!pendingLink) {
      setLinkPreview(null);
      return;
    }
    setLinkLoading(true);
    setError(null);
    fetchGymLook(pendingLink)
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


  const linkCard = pendingLink ? (
    <View
      style={[styles.card, { borderColor: colors.goldAccent, backgroundColor: colors.goldTintSurface }]}
    >
      {linkLoading ? (
        <ActivityIndicator color={colors.goldAccent} />
      ) : linkPreview ? (
        <>
          <View style={styles.linkGym}>
            <GymLogo name={linkPreview.name} url={linkPreview.logoUrl} size={104} />
            <Text style={[styles.cardTitle, { color: colors.text }]}>{linkPreview.name}</Text>
            {linkPreview.place ? <Text variant="bodyMuted">{linkPreview.place}</Text> : null}
            <Text variant="body" style={styles.center}>
              {linkPreview.waits
                ? 'A coach will say yes before you can book.'
                : 'You’re using the gym’s own link, so you can start right away.'}
            </Text>
          </View>
          <Spacer size="md" />
          <Button
            label={`Join ${linkPreview.name}`}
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

  if (step === 'loading') {
    return (
      <AuthScreen title="" subtitle="">
        <ActivityIndicator color={colors.goldAccent} />
      </AuthScreen>
    );
  }

  if (step === 'who') {
    return (
      <WhoStep
        gymSignupUrl={gymSignupLink()}
        onSignOut={() => void signOut()}
        onPick={(who) => {
          if (who === 'me') {
            choosePlan({ trains: true, kids: [] });
          } else {
            setPlan((current) => ({ ...current, trains: who === 'both' }));
            setStep('kids');
          }
        }}
      />
    );
  }

  if (step === 'kids') {
    return <KidsStep initial={plan.kids} trains={plan.trains} onBack={() => setStep('who')} onDone={choosePlan} />;
  }

  return (
    <AuthScreen
      title={alreadyMember ? 'Join another gym' : 'Find your gym'}
      onBack={skipWho || joining ? undefined : () => setStep(plan.kids.length ? 'kids' : 'who')}
      subtitle={
        alreadyMember
          ? 'You opened a join link for another academy.'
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

      {!pendingLink ? (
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
                placeholder="e.g. Valley Jiu Jitsu or Stockton"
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
                              {listing.requiresApproval ? ' · a coach says yes first' : ''}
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
                Ask the front desk. The code lets you straight in.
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
  linkGym: { alignItems: 'center', gap: spacing.xs },
  center: { textAlign: 'center' },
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
  rowCopy: {
    flex: 1,
    gap: 2,
  },
});

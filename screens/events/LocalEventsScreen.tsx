import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Pressable,
  RefreshControl,
  StyleSheet,
  View,
} from 'react-native';

import {
  Banner,
  Button,
  FadeIn,
  LocalEventCard,
  LocalEventSection,
  Screen,
  Spacer,
  Text,
} from '../../components';
import { useAppTheme } from '../../hooks';
import { spacing } from '../../lib/theme';
import {
  filterLocalEvents,
  getExternalSearchLinks,
  searchLocalEvents,
} from '../../services/events/localEventsSearch';
import type { LocalEvent, LocalEventFilter } from '../../types/localEvents';
import type { HomeStackParamList } from '../../types/navigation';

type Props = NativeStackScreenProps<HomeStackParamList, 'LocalEvents'>;

type ViewMode = 'browse' | LocalEventFilter;

const DISTANCES = [50, 100, 250];

export function LocalEventsScreen({ navigation }: Props) {
  const { colors } = useAppTheme();
  const [viewMode, setViewMode] = useState<ViewMode>('browse');
  const [miles, setMiles] = useState(100);

  const query = useQuery({
    queryKey: ['local-events'],
    queryFn: () => searchLocalEvents({ radiusMiles: 250 }),
    // The list changes slowly, and it's a big download.
    staleTime: 60 * 60 * 1000,
  });

  const allEvents = useMemo(
    () => (query.data?.events ?? []).filter((event) => event.distanceMiles <= miles),
    [miles, query.data],
  );
  const seminars = useMemo(
    () => filterLocalEvents(allEvents, 'seminar'),
    [allEvents],
  );
  const tournaments = useMemo(
    () => filterLocalEvents(allEvents, 'tournament'),
    [allEvents],
  );

  const locationLabel = query.data?.location.label ?? 'you';
  const externalLinks = getExternalSearchLinks(locationLabel);

  const openUrl = async (url: string) => {
    try {
      await Linking.openURL(url);
    } catch {
      // Ignore if the device cannot open the URL.
    }
  };

  const openEvent = (event: LocalEvent) => {
    void openUrl(event.url);
  };

  const listEvents =
    viewMode === 'seminar'
      ? seminars
      : viewMode === 'tournament'
        ? tournaments
        : allEvents;

  const listTitle =
    viewMode === 'seminar'
      ? 'Seminars near you'
      : viewMode === 'tournament'
        ? 'Tournaments near you'
        : 'All nearby events';

  return (
    <Screen
      scroll
      contentStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={query.isRefetching}
          onRefresh={() => {
            void query.refetch();
          }}
          tintColor={colors.goldAccent}
        />
      }
    >
      <Button
        label="Back"
        variant="ghost"
        onPress={() => {
          if (viewMode !== 'browse') {
            setViewMode('browse');
            return;
          }
          navigation.goBack();
        }}
      />
      <Spacer size="md" />

      <FadeIn>
        <Text variant="hero">Local Events</Text>
        <Spacer size="sm" />
        <Text variant="bodyMuted">
          Jiu Jitsu tournaments and seminars near {locationLabel}, soonest first.
        </Text>
      </FadeIn>

      <Spacer size="md" />

      {query.data?.usedFallback ? (
        <>
          <Banner
            tone="info"
            message={
              query.data.permission === 'denied'
                ? 'Location is off, so these are near Tracy, CA. Turn it on to see what’s near you.'
                : 'We couldn’t find where you are, so these are near Tracy, CA. Pull down to try again.'
            }
          />
          {query.data.permission === 'denied' ? (
            <>
              <Spacer size="sm" />
              <Button label="Turn on location" variant="secondary" onPress={() => void Linking.openSettings().catch(() => undefined)} />
            </>
          ) : null}
          <Spacer size="md" />
        </>
      ) : null}

      {query.isError ? (
        <>
          <Banner message="We couldn’t load events just now. Pull down to try again, or search the web below." />
          <Spacer size="md" />
        </>
      ) : null}

      {query.data ? (
        <>
          <Spacer size="sm" />
          <View style={styles.links}>
            {DISTANCES.map((distance) => {
              const on = distance === miles;
              return (
                <Pressable
                  key={distance}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  onPress={() => setMiles(distance)}
                  style={[
                    styles.linkChip,
                    styles.distance,
                    { borderColor: colors.goldAccent, backgroundColor: on ? colors.goldAccent : 'transparent' },
                  ]}
                >
                  <Text style={{ color: on ? colors.primaryBackground : colors.goldAccent }}>{distance} miles</Text>
                </Pressable>
              );
            })}
          </View>
          <Spacer size="lg" />
        </>
      ) : null}

      {query.isLoading ? (
        <View style={styles.loading}>
          <ActivityIndicator color={colors.goldAccent} />
          <Spacer size="sm" />
          <Text variant="caption" style={{ color: colors.secondaryText }}>
            Looking for events near {locationLabel}…
          </Text>
        </View>
      ) : viewMode === 'browse' ? (
        <FadeIn delay={40}>
          <LocalEventSection
            title="Seminars near you"
            icon="pricetag-outline"
            events={seminars}
            onPressEvent={openEvent}
            onViewAll={() => setViewMode('seminar')}
            emptyMessage="No seminars this close right now. Try a longer distance."
          />

          <Spacer size="xl" />

          <LocalEventSection
            title="Tournaments near you"
            icon="trophy-outline"
            events={tournaments}
            onPressEvent={openEvent}
            onViewAll={() => setViewMode('tournament')}
            emptyMessage="No tournaments this close right now. Try a longer distance."
          />
        </FadeIn>
      ) : (
        <FadeIn delay={40}>
          <Text variant="subtitle">{listTitle}</Text>
          <Spacer size="xs" />
          <Text variant="caption" style={{ color: colors.secondaryText }}>
            {listEvents.length} event{listEvents.length === 1 ? '' : 's'} within
            {miles} miles
          </Text>
          <Spacer size="md" />
          <View style={styles.fullList}>
            {listEvents.map((event) => (
              <LocalEventCard
                key={event.id}
                event={event}
                width="100%"
                onPress={() => openEvent(event)}
              />
            ))}
          </View>
        </FadeIn>
      )}

      <Spacer size="xl" />
      <Text variant="subtitle">Search online</Text>
      <Spacer size="xs" />
      <Text variant="caption" style={{ color: colors.secondaryText }}>
        Events come from Smoothcomp. Search there or on the web for more.
      </Text>
      <Spacer size="sm" />
      <View style={styles.links}>
        {externalLinks.map((link) => (
          <Pressable
            key={link.label}
            onPress={() => {
              void openUrl(link.url);
            }}
            style={({ pressed }) => [pressed && styles.pressed]}
          >
            <View
              style={[
                styles.linkChip,
                {
                  borderColor: colors.goldAccent,
                  backgroundColor: colors.goldMuted,
                },
              ]}
            >
              <Text variant="caption" style={{ color: colors.goldAccent }}>
                {link.label}
              </Text>
            </View>
          </Pressable>
        ))}
      </View>

      <View style={styles.bottomSpace} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  distance: { minHeight: 44, justifyContent: 'center' },
  content: {
    width: '100%',
  },
  loading: {
    minHeight: 180,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fullList: {
    width: '100%',
    gap: spacing.md,
  },
  links: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  linkChip: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  pressed: {
    opacity: 0.88,
  },
  bottomSpace: {
    height: spacing.xxl,
  },
});

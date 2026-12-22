import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import type { CompositeNavigationProp } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  AchievementsBarCard,
  Button,
  FadeIn,
  FloatingActionButton,
  LogSegmentControl,
  Screen,
  Spacer,
  StreaksMiniCard,
  Text,
  TrainingInsightsSection,
  TrainingLogMiniCard,
  WorkoutCard,
  WorkoutProgressCard,
} from '../../components';
import { useJourney } from '../../lib/providers/JourneyProvider';
import { useWorkouts } from '../../lib/providers/WorkoutProvider';
import { spacing } from '../../lib/theme';
import type { MainTabParamList, WorkoutStackParamList } from '../../types';
import type {
  LogTabSegment,
  WorkoutMetricFilter,
} from '../../types/workoutMetrics';
import { buildTrainingInsights } from '../../utils/trainingInsights';
import { buildWorkoutProgressMetrics } from '../../utils/workoutMetrics';

type Props = NativeStackScreenProps<WorkoutStackParamList, 'WorkoutList'>;
type LogNavigation = CompositeNavigationProp<
  Props['navigation'],
  BottomTabNavigationProp<MainTabParamList>
>;

export function WorkoutLogListScreen({ navigation }: Props) {
  const tabNavigation = navigation as LogNavigation;
  const { workouts, isSample, unsavedCount } = useWorkouts();
  const { badges } = useJourney();
  const [segment, setSegment] = useState<LogTabSegment>('progress');
  const [filter, setFilter] = useState<WorkoutMetricFilter>('all');

  const metrics = useMemo(
    () => buildWorkoutProgressMetrics(workouts, filter, new Date(), isSample),
    [workouts, filter, isSample],
  );

  const insights = useMemo(
    () => buildTrainingInsights(workouts, filter),
    [workouts, filter],
  );

  const openJourney = () => {
    tabNavigation.navigate('Home', { screen: 'Journey' });
  };

  const openAchievements = () => {
    tabNavigation.navigate('Home', { screen: 'AchievementGallery' });
  };

  const openSessions = () => {
    setSegment('sessions');
  };

  const createNewLog = () => {
    navigation.navigate('WorkoutDetails', {});
  };

  return (
    <View style={styles.root}>
      <Screen scroll contentStyle={styles.content}>
        <FadeIn>
          <View style={styles.headerRow}>
            <View style={styles.headerCopy}>
              <Text variant="hero">Workout Log</Text>
              <Spacer size="sm" />
              <Text variant="bodyMuted">
                {isSample
                  ? 'Sample logs. Sign in to keep your own.'
                  : unsavedCount > 0
                    ? 'Saved on this phone. We’ll save it to your account when you’re online.'
                    : 'Track mat time, rounds, and every session.'}
              </Text>
            </View>
            <Button
              label="New Log"
              variant="primaryGold"
              fullWidth={false}
              onPress={createNewLog}
              accessibilityLabel="Create a new training log"
            />
          </View>
        </FadeIn>

        <Spacer size="lg" />
        <LogSegmentControl value={segment} onChange={setSegment} />
        <Spacer size="lg" />

        {segment === 'progress' ? (
          <FadeIn delay={40}>
            <WorkoutProgressCard
              metrics={metrics}
              filter={filter}
              onFilterChange={setFilter}
              onSeeMore={openJourney}
            />

            <Spacer size="md" />
            <AchievementsBarCard
              badges={badges}
              onPress={openAchievements}
            />

            <Spacer size="lg" />
            <TrainingInsightsSection
              insights={insights}
              workouts={workouts}
              filter={filter}
              onLogTraining={createNewLog}
            />

            <Spacer size="md" />
            <View style={styles.miniRow}>
              <View style={styles.miniCol}>
                <StreaksMiniCard
                  weeklyStreak={metrics.weeklyStreak}
                  onPress={openJourney}
                />
              </View>
              <View style={styles.miniCol}>
                <TrainingLogMiniCard
                  thisWeekDays={metrics.thisWeekDays}
                  lastWeekDays={metrics.lastWeekDays}
                  onPress={openSessions}
                />
              </View>
            </View>
          </FadeIn>
        ) : workouts.length === 0 ? (
          <FadeIn delay={80}>
            <View style={styles.empty}>
              <Text variant="subtitle" gold>
                No sessions yet
              </Text>
              <Spacer size="xs" />
              <Text variant="bodyMuted" style={styles.center}>
                Tap New Log to record your first training session.
              </Text>
              <Spacer size="md" />
              <Button
                label="Create New Log"
                variant="outlineGold"
                onPress={createNewLog}
                accessibilityLabel="Create a new training log"
              />
            </View>
          </FadeIn>
        ) : (
          <View style={styles.list}>
            {workouts.map((workout, index) => (
              <FadeIn key={workout.id} delay={60 + index * 50}>
                <WorkoutCard
                  workout={workout}
                  onPress={() =>
                    navigation.navigate('WorkoutDetails', {
                      workoutId: workout.id,
                    })
                  }
                />
              </FadeIn>
            ))}
          </View>
        )}

        <View style={styles.bottomSpace} />
      </Screen>

      <FloatingActionButton onPress={createNewLog} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  content: {},
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
  },
  headerCopy: {
    flex: 1,
  },
  miniRow: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  miniCol: {
    flex: 1,
  },
  list: {
    gap: spacing.md,
  },
  empty: {
    minHeight: 200,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
  },
  center: {
    textAlign: 'center',
  },
  bottomSpace: {
    height: 120,
  },
});

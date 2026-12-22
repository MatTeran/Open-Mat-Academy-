import { StyleSheet, View } from 'react-native';

import { spacing } from '../../lib/theme';
import type { TrainingInsights } from '../../types/trainingInsights';
import type { Workout } from '../../types/workout';
import type { WorkoutMetricFilter } from '../../types/workoutMetrics';
import { Spacer } from '../ui/Spacer';
import { Text } from '../ui/Text';
import { TrainingIntensityCard } from './TrainingIntensityCard';
import { TrainingPartnersCard } from './TrainingPartnersCard';
import { YourGameCard } from './YourGameCard';

interface TrainingInsightsSectionProps {
  insights: TrainingInsights;
  /** Your own logs, used for the optional charts. */
  workouts?: Workout[];
  filter?: WorkoutMetricFilter;
  onLogTraining?: () => void;
}

export function TrainingInsightsSection({
  insights,
  workouts,
  filter = 'all',
  onLogTraining,
}: TrainingInsightsSectionProps) {
  return (
    <View style={styles.section}>
      <Text variant="caption" muted style={styles.sectionLabel}>
        TRAINING INSIGHTS
      </Text>
      <Spacer size="sm" />
      <TrainingIntensityCard
        insight={insights.intensity}
        onLogTraining={onLogTraining}
      />
      <Spacer size="md" />
      <TrainingPartnersCard
        insight={insights.partners}
        workouts={workouts}
        filter={filter}
        onLogTraining={onLogTraining}
      />
      <Spacer size="md" />
      <YourGameCard
        insight={insights.techniques}
        workouts={workouts}
        filter={filter}
        onLogTraining={onLogTraining}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    width: '100%',
  },
  sectionLabel: {
    letterSpacing: 1.1,
  },
});

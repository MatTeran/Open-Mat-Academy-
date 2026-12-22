import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  createContext,
  PropsWithChildren,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';

import { gymMateToLink, type GymMate } from '../data/gymMates';
import { INITIAL_WORKOUTS } from '../mocks/workouts';
import type { PartnerLink, Workout, WorkoutDraft } from '../../types/workout';
import { useAuth } from './AuthProvider';

interface WorkoutContextValue {
  workouts: Workout[];
  getWorkout: (id: string) => Workout | undefined;
  saveWorkout: (draft: WorkoutDraft, id?: string) => Workout;
  deleteWorkout: (id: string) => void;
  /**
   * App-wide "Show charts" setting for Training Insights (Intensity,
   * Training Partners, Your Game). Saved per account; off by default.
   */
  showCharts: boolean;
  setShowCharts: (value: boolean) => void;
  /** Latest gym-mate link for each logged partner name (lower-case key). */
  partnerLinks: Map<string, PartnerLink>;
  /** Link every log of a free-typed partner name to a real gym-mate. */
  linkPartner: (name: string, mate: GymMate) => void;
  /** Remove the gym-mate link from every log of this partner name. */
  unlinkPartner: (name: string) => void;
}

const WorkoutContext = createContext<WorkoutContextValue | null>(null);

const SHOW_CHARTS_KEY = 'mygi.training.showCharts.v1';

function partnerKey(name: string): string {
  return name.trim().toLowerCase();
}

export function WorkoutProvider({ children }: PropsWithChildren) {
  const { user } = useAuth();
  const [workouts, setWorkouts] = useState<Workout[]>(INITIAL_WORKOUTS);
  const [showCharts, setShowChartsState] = useState(false);
  const storageKey = `${SHOW_CHARTS_KEY}:${user?.id ?? 'guest'}`;

  // Load this account's chart preference; never carry another account's.
  useEffect(() => {
    let active = true;
    setShowChartsState(false);
    AsyncStorage.getItem(storageKey)
      .then((raw) => {
        if (active && raw != null) {
          setShowChartsState(raw === '1');
        }
      })
      .catch(() => {
        // Default (off) if storage is unreadable.
      });
    return () => {
      active = false;
    };
  }, [storageKey]);

  const setShowCharts = useCallback(
    (value: boolean) => {
      setShowChartsState(value);
      AsyncStorage.setItem(storageKey, value ? '1' : '0').catch(() => {
        // Keep the in-memory choice if saving fails.
      });
    },
    [storageKey],
  );

  const getWorkout = useCallback(
    (id: string) => workouts.find((item) => item.id === id),
    [workouts],
  );

  const saveWorkout = useCallback((draft: WorkoutDraft, id?: string) => {
    if (id) {
      const updated: Workout = { ...draft, id };
      setWorkouts((current) =>
        current.map((item) => (item.id === id ? updated : item)),
      );
      return updated;
    }

    const created: Workout = {
      ...draft,
      id: `w-${Date.now()}`,
    };
    setWorkouts((current) => [created, ...current]);
    return created;
  }, []);

  const deleteWorkout = useCallback((id: string) => {
    setWorkouts((current) => current.filter((item) => item.id !== id));
  }, []);

  const linkPartner = useCallback((name: string, mate: GymMate) => {
    const key = partnerKey(name);
    if (!key) {
      return;
    }
    setWorkouts((current) =>
      current.map((workout) => {
        const match = workout.partners.find((item) => partnerKey(item) === key);
        if (!match) {
          return workout;
        }
        const others = (workout.partnerLinks ?? []).filter(
          (link) => partnerKey(link.name) !== key,
        );
        return {
          ...workout,
          partnerLinks: [...others, gymMateToLink(mate, match)],
        };
      }),
    );
  }, []);

  const unlinkPartner = useCallback((name: string) => {
    const key = partnerKey(name);
    setWorkouts((current) =>
      current.map((workout) => {
        if (!workout.partnerLinks?.some((link) => partnerKey(link.name) === key)) {
          return workout;
        }
        return {
          ...workout,
          partnerLinks: (workout.partnerLinks ?? []).filter(
            (link) => partnerKey(link.name) !== key,
          ),
        };
      }),
    );
  }, []);

  const partnerLinks = useMemo(() => {
    const map = new Map<string, PartnerLink>();
    // Newest log wins: walk oldest → newest.
    const ordered = [...workouts].sort(
      (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime(),
    );
    for (const workout of ordered) {
      for (const link of workout.partnerLinks ?? []) {
        map.set(partnerKey(link.name), link);
      }
    }
    return map;
  }, [workouts]);

  const value = useMemo(
    () => ({
      workouts,
      getWorkout,
      saveWorkout,
      deleteWorkout,
      showCharts,
      setShowCharts,
      partnerLinks,
      linkPartner,
      unlinkPartner,
    }),
    [
      deleteWorkout,
      getWorkout,
      linkPartner,
      partnerLinks,
      saveWorkout,
      setShowCharts,
      showCharts,
      unlinkPartner,
      workouts,
    ],
  );

  return (
    <WorkoutContext.Provider value={value}>{children}</WorkoutContext.Provider>
  );
}

export function useWorkouts(): WorkoutContextValue {
  const context = useContext(WorkoutContext);
  if (!context) {
    throw new Error('useWorkouts must be used within WorkoutProvider.');
  }
  return context;
}

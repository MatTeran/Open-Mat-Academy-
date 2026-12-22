import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  createContext,
  PropsWithChildren,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState } from 'react-native';

import { gymMateToLink, type GymMate } from '../data/gymMates';
import { INITIAL_WORKOUTS } from '../mocks/workouts';
import type { PartnerLink, Workout, WorkoutDraft } from '../../types/workout';
import {
  deleteTrainingLogs,
  fetchTrainingLogs,
  saveTrainingLogs,
} from '../../services/supabase/liveData';
import {
  EMPTY_LOG_STATE,
  mergeLogs,
  parseLogState,
  withDeleted,
  withSaved,
  type LocalLogState,
} from '../../utils/trainingLogSync';
import { useAuth } from './AuthProvider';
import { isLocalDemoSession } from './MembershipProvider';

interface WorkoutContextValue {
  workouts: Workout[];
  /** True for guests: these are sample logs, not the person's own. */
  isSample: boolean;
  /** Logs saved on this phone but not on the account yet (e.g. offline). */
  unsavedCount: number;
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

const LOGS_KEY = '@my-gi/training-logs/';
const SAMPLE_STATE: LocalLogState = { logs: INITIAL_WORKOUTS, dirty: [], deleted: [] };

export function WorkoutProvider({ children }: PropsWithChildren) {
  const { user, session, isGuest, isConfigured } = useAuth();
  // Real accounts only ever see their own logs. Samples are for guests.
  const accountId =
    user && !isGuest && isConfigured && !isLocalDemoSession(session?.accessToken) ? user.id : null;
  const isSample = !accountId;

  const [state, setState] = useState<LocalLogState>(accountId ? EMPTY_LOG_STATE : SAMPLE_STATE);
  const latest = useRef(state);
  const accountRef = useRef(accountId);
  const syncing = useRef(false);
  const syncAgain = useRef(false);
  const workouts = state.logs;

  /** Keep memory and this phone's saved copy in step. */
  const commit = useCallback((next: LocalLogState) => {
    latest.current = next;
    setState(next);
    const id = accountRef.current;
    if (id) {
      AsyncStorage.setItem(`${LOGS_KEY}${id}`, JSON.stringify(next)).catch(() => {
        // Still in memory; the account copy is saved separately.
      });
    }
  }, []);

  /** Send changes to the account, then read back what the account has. */
  const sync = useCallback(async () => {
    const id = accountRef.current;
    if (!id) {
      return;
    }
    if (syncing.current) {
      syncAgain.current = true;
      return;
    }
    syncing.current = true;
    try {
      do {
        syncAgain.current = false;
        const sent = latest.current;
        const outgoing = sent.logs.filter((log) => sent.dirty.includes(log.id));
        await saveTrainingLogs(id, outgoing);
        await deleteTrainingLogs(id, sent.deleted);
        const remote = await fetchTrainingLogs(id);
        if (accountRef.current !== id) {
          return; // Signed out or switched account meanwhile.
        }
        const now = latest.current;
        const sentById = new Map(outgoing.map((log) => [log.id, log]));
        const remaining: LocalLogState = {
          logs: now.logs,
          // Edited again while saving? Then it still needs saving.
          dirty: now.dirty.filter((item) => sentById.get(item) !== now.logs.find((log) => log.id === item)),
          deleted: now.deleted.filter((item) => !sent.deleted.includes(item)),
        };
        commit({ ...remaining, logs: mergeLogs(remaining, remote) });
      } while (syncAgain.current);
    } catch {
      // Offline or not turned on yet: changes stay on this phone and are
      // sent next time the app opens or something else is logged.
    } finally {
      syncing.current = false;
    }
  }, [commit]);

  useEffect(() => {
    accountRef.current = accountId;
    if (!accountId) {
      latest.current = SAMPLE_STATE;
      setState(SAMPLE_STATE);
      return;
    }
    let active = true;
    latest.current = EMPTY_LOG_STATE;
    setState(EMPTY_LOG_STATE);
    void (async () => {
      let saved = EMPTY_LOG_STATE;
      try {
        saved = parseLogState(await AsyncStorage.getItem(`${LOGS_KEY}${accountId}`));
      } catch {
        // Start from the account copy.
      }
      if (!active) {
        return;
      }
      // Keep anything logged while the saved copy was loading.
      const typed = latest.current;
      commit(typed.dirty.length > 0 ? withSaved(saved, typed.logs) : saved);
      await sync();
    })();
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'active') {
        void sync();
      }
    });
    return () => {
      active = false;
      subscription.remove();
    };
  }, [accountId, commit, sync]);

  const change = useCallback(
    (logs: Workout[]) => {
      if (logs.length === 0) {
        return;
      }
      commit(withSaved(latest.current, logs));
      void sync();
    },
    [commit, sync],
  );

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

  const saveWorkout = useCallback(
    (draft: WorkoutDraft, id?: string) => {
      const saved: Workout = {
        ...draft,
        id: id ?? `w-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      };
      change([saved]);
      return saved;
    },
    [change],
  );

  const deleteWorkout = useCallback(
    (id: string) => {
      commit(withDeleted(latest.current, id));
      void sync();
    },
    [commit, sync],
  );

  const linkPartner = useCallback(
    (name: string, mate: GymMate) => {
      const key = partnerKey(name);
      if (!key) {
        return;
      }
      change(
        latest.current.logs.flatMap((workout) => {
          const match = workout.partners.find((item) => partnerKey(item) === key);
          if (!match) {
            return [];
          }
          const others = (workout.partnerLinks ?? []).filter((link) => partnerKey(link.name) !== key);
          return [{ ...workout, partnerLinks: [...others, gymMateToLink(mate, match)] }];
        }),
      );
    },
    [change],
  );

  const unlinkPartner = useCallback(
    (name: string) => {
      const key = partnerKey(name);
      change(
        latest.current.logs
          .filter((workout) => workout.partnerLinks?.some((link) => partnerKey(link.name) === key))
          .map((workout) => ({
            ...workout,
            partnerLinks: (workout.partnerLinks ?? []).filter((link) => partnerKey(link.name) !== key),
          })),
      );
    },
    [change],
  );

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
      isSample,
      unsavedCount: accountId ? state.dirty.length + state.deleted.length : 0,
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
      accountId,
      deleteWorkout,
      getWorkout,
      isSample,
      linkPartner,
      partnerLinks,
      saveWorkout,
      setShowCharts,
      showCharts,
      state.deleted.length,
      state.dirty.length,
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

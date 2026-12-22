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

import { WEEKLY_SCHEDULE } from '../data/schedule';
import { fetchAcademyClasses, type LiveClassRow } from '../../services/supabase/liveData';
import type {
  GiType,
  ScheduleClass,
  ScheduleFilter,
  ScheduleGiFilter,
  Weekday,
} from '../../types/schedule';
import {
  filterScheduleClasses,
  fromDateKey,
  getClassesForDay,
  getClassesForWeek,
  getClassStartsAt,
  getNextLiveClass,
  getNextScheduledClass,
  getThisWeekAnchor,
  getWeekdayFromDate,
  isClassLevel,
  sortByStart,
  toDateKey,
} from '../../utils/schedule';
import { useMembership } from './MembershipProvider';

const CACHE_PREFIX = '@my-gi/schedule-cache/';
/** Refresh live classes this often while the app is open. */
const REFRESH_MS = 5 * 60 * 1000;
/** Days of classes to load: this week, next week, plus a week of lookahead. */
const WINDOW_DAYS = 21;

export type ScheduleStatus = 'loading' | 'ready' | 'error';

interface ScheduleContextValue {
  /** True when classes come from the member's academy (not the demo flyer). */
  isLive: boolean;
  /** Live: every loaded class meeting. Demo: the weekly flyer. */
  classes: ScheduleClass[];
  status: ScheduleStatus;
  /** Friendly message when the latest refresh failed. */
  errorMessage: string | null;
  /** True when showing saved classes because the latest refresh failed. */
  isOffline: boolean;
  refresh: () => Promise<void>;
  getClassById: (id: string) => ScheduleClass | undefined;
  classesForDay: (
    day: Weekday,
    weekDates: Record<Weekday, Date>,
    filter?: ScheduleFilter,
    giFilter?: ScheduleGiFilter,
  ) => ScheduleClass[];
  classesForWeek: (
    weekDates: Record<Weekday, Date>,
    filter?: ScheduleFilter,
    giFilter?: ScheduleGiFilter,
  ) => ScheduleClass[];
  /** When this class meets (live: its date; demo: its weekday in `weekDates`). */
  startsAtFor: (item: ScheduleClass, weekDates?: Record<Weekday, Date>) => Date;
  /** Classes meeting on a calendar day. */
  classesOn: (date: Date) => ScheduleClass[];
  nextClass: (now?: Date) => { classItem: ScheduleClass; startsAt: Date } | null;
}

const ScheduleContext = createContext<ScheduleContextValue | null>(null);

const GI_TYPES: GiType[] = ['gi', 'no_gi', 'gi_no_gi', 'none'];

function hhmm(value: string): string {
  // Accept "6:00", "06:00" or "06:00:00".
  const [hours = '0', minutes = '0'] = value.split(':');
  return `${hours.padStart(2, '0')}:${minutes.padStart(2, '0').slice(0, 2)}`;
}

export function mapLiveClass(row: LiveClassRow): ScheduleClass {
  const level = isClassLevel(row.level)
    ? row.level
    : row.is_open_mat
      ? 'open_mat'
      : 'adult_bjj';
  const giType = (GI_TYPES as string[]).includes(row.gi_type)
    ? (row.gi_type as GiType)
    : 'gi';
  const taken = Number(row.reserved_count ?? 0) + Number(row.checked_in_count ?? 0);
  return {
    id: row.id,
    day: getWeekdayFromDate(fromDateKey(row.date)),
    date: row.date,
    title: row.title,
    subtitle: row.description ?? undefined,
    startTime: hhmm(row.start_time),
    endTime: hhmm(row.end_time),
    instructor: row.instructor_name,
    giType,
    level,
    capacity: row.capacity,
    spotsLeft: Math.max(0, Number(row.capacity ?? 0) - taken),
  };
}

function weekKeys(weekDates: Record<Weekday, Date>): Set<string> {
  return new Set(Object.values(weekDates).map((date) => toDateKey(date)));
}

export function ScheduleProvider({ children }: PropsWithChildren) {
  const { liveAcademyId } = useMembership();
  const isLive = Boolean(liveAcademyId);

  const [liveClasses, setLiveClasses] = useState<ScheduleClass[]>([]);
  const [status, setStatus] = useState<ScheduleStatus>(isLive ? 'loading' : 'ready');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isOffline, setIsOffline] = useState(false);
  const academyRef = useRef<string | null>(liveAcademyId);
  academyRef.current = liveAcademyId;

  const refresh = useCallback(async () => {
    const academyId = academyRef.current;
    if (!academyId) {
      return;
    }
    const from = getThisWeekAnchor();
    const to = new Date(from);
    to.setDate(from.getDate() + WINDOW_DAYS);
    try {
      const rows = await fetchAcademyClasses(academyId, toDateKey(from), toDateKey(to));
      if (academyRef.current !== academyId) {
        return;
      }
      const mapped = sortByStart(rows.map(mapLiveClass));
      setLiveClasses(mapped);
      setStatus('ready');
      setErrorMessage(null);
      setIsOffline(false);
      AsyncStorage.setItem(`${CACHE_PREFIX}${academyId}`, JSON.stringify(mapped)).catch(
        () => undefined,
      );
    } catch (error) {
      if (academyRef.current !== academyId) {
        return;
      }
      setErrorMessage(
        error instanceof Error ? error.message : 'Could not load the class schedule.',
      );
      setIsOffline(true);
      setStatus((current) => (current === 'loading' ? 'error' : current));
    }
  }, []);

  // Load saved classes first (instant + offline), then fetch fresh ones.
  useEffect(() => {
    let active = true;
    setLiveClasses([]);
    setErrorMessage(null);
    setIsOffline(false);
    if (!liveAcademyId) {
      setStatus('ready');
      return;
    }
    setStatus('loading');
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(`${CACHE_PREFIX}${liveAcademyId}`);
        if (active && raw) {
          const cached = JSON.parse(raw) as ScheduleClass[];
          if (Array.isArray(cached) && cached.length > 0) {
            setLiveClasses(cached);
            setStatus('ready');
          }
        }
      } catch {
        // No cache; wait for the network.
      }
      if (active) {
        await refresh();
      }
    })();
    return () => {
      active = false;
    };
  }, [liveAcademyId, refresh]);

  useEffect(() => {
    if (!liveAcademyId) {
      return;
    }
    const timer = setInterval(() => void refresh(), REFRESH_MS);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void refresh();
      }
    });
    return () => {
      clearInterval(timer);
      subscription.remove();
    };
  }, [liveAcademyId, refresh]);

  const byId = useMemo(() => {
    const map = new Map<string, ScheduleClass>();
    for (const item of isLive ? liveClasses : WEEKLY_SCHEDULE) {
      map.set(item.id, item);
    }
    return map;
  }, [isLive, liveClasses]);

  const getClassById = useCallback((id: string) => byId.get(id), [byId]);

  const classesForDay = useCallback(
    (
      day: Weekday,
      weekDates: Record<Weekday, Date>,
      filter: ScheduleFilter = 'all',
      giFilter: ScheduleGiFilter = 'all',
    ) => {
      if (!isLive) {
        return getClassesForDay(day, filter, giFilter);
      }
      const key = toDateKey(weekDates[day]);
      return filterScheduleClasses(
        liveClasses.filter((item) => item.date === key),
        filter,
        giFilter,
      );
    },
    [isLive, liveClasses],
  );

  const classesForWeek = useCallback(
    (
      weekDates: Record<Weekday, Date>,
      filter: ScheduleFilter = 'all',
      giFilter: ScheduleGiFilter = 'all',
    ) => {
      if (!isLive) {
        return getClassesForWeek(filter, giFilter);
      }
      const keys = weekKeys(weekDates);
      return filterScheduleClasses(
        liveClasses.filter((item) => item.date && keys.has(item.date)),
        filter,
        giFilter,
      );
    },
    [isLive, liveClasses],
  );

  const startsAtFor = useCallback(
    (item: ScheduleClass, weekDates?: Record<Weekday, Date>) =>
      getClassStartsAt(item, weekDates),
    [],
  );

  const classesOn = useCallback(
    (date: Date) => {
      if (!isLive) {
        return getClassesForDay(getWeekdayFromDate(date), 'all');
      }
      const key = toDateKey(date);
      return liveClasses.filter((item) => item.date === key);
    },
    [isLive, liveClasses],
  );

  const nextClass = useCallback(
    (now = new Date()) => (isLive ? getNextLiveClass(liveClasses, now) : getNextScheduledClass(now)),
    [isLive, liveClasses],
  );

  const value = useMemo<ScheduleContextValue>(
    () => ({
      isLive,
      classes: isLive ? liveClasses : WEEKLY_SCHEDULE,
      status,
      errorMessage,
      isOffline,
      refresh,
      getClassById,
      classesForDay,
      classesForWeek,
      startsAtFor,
      classesOn,
      nextClass,
    }),
    [
      isLive,
      liveClasses,
      status,
      errorMessage,
      isOffline,
      refresh,
      getClassById,
      classesForDay,
      classesForWeek,
      startsAtFor,
      classesOn,
      nextClass,
    ],
  );

  return <ScheduleContext.Provider value={value}>{children}</ScheduleContext.Provider>;
}

export function useSchedule(): ScheduleContextValue {
  const context = useContext(ScheduleContext);
  if (!context) {
    throw new Error('useSchedule must be used within ScheduleProvider');
  }
  return context;
}

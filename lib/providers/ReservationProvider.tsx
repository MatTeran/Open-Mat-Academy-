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

import {
  cancelClassReminder,
  scheduleClassReminder,
} from '../notifications';
import type { ScheduleClass } from '../../types/schedule';
import { getScheduleClassById } from '../../utils/schedule';
import { useAuth } from './AuthProvider';

/** The signed-in member reserves as "self"; linked family use their family member id. */
export const SELF_ATTENDEE_ID = 'self';

const STORAGE_PREFIX = '@my-gi/reservations/';
/** Keep past reservations around briefly (for check-in), then drop them. */
const KEEP_PAST_MS = 6 * 60 * 60 * 1000;

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

/** A class happens every week, so a reservation is for one class on one date. */
export function occurrenceKey(classId: string, startsAt: Date): string {
  return `${classId}@${startsAt.getFullYear()}-${pad(startsAt.getMonth() + 1)}-${pad(startsAt.getDate())}`;
}

interface ReservationEntry {
  classId: string;
  /** ISO start time of this occurrence. */
  startsAt: string;
  attendeeIds: string[];
}

type ReservationMap = Record<string, ReservationEntry>;

export interface UpcomingReservation {
  key: string;
  item: ScheduleClass;
  startsAt: Date;
  attendeeIds: string[];
}

export class ReservationError extends Error {}

interface ReservationContextValue {
  /** Occurrence keys with at least one attendee. */
  reservedKeys: string[];
  /** Occurrence key currently being reserved, if any. */
  reservingKey: string | null;
  /** True if `attendeeId` (default: the member) holds a spot in this class occurrence. */
  isReserved: (classId: string, startsAt: Date, attendeeId?: string) => boolean;
  /** True if anyone on the account holds a spot in this class occurrence. */
  hasAnyReservation: (classId: string, startsAt: Date) => boolean;
  getAttendees: (classId: string, startsAt: Date) => string[];
  reserveClass: (item: ScheduleClass, startsAt: Date, attendeeId?: string) => Promise<void>;
  /** Replace the full set of attendees for one occurrence (empty set cancels). */
  setClassAttendees: (item: ScheduleClass, startsAt: Date, attendeeIds: string[]) => Promise<void>;
  /** Cancel one attendee, or everyone on the account when omitted. */
  cancelReservation: (classId: string, startsAt: Date, attendeeId?: string) => Promise<void>;
  /** Remove a person (e.g. an unlinked family member) from every reservation. */
  removeAttendeeEverywhere: (attendeeId: string) => Promise<void>;
  upcomingReserved: UpcomingReservation[];
}

const ReservationContext = createContext<ReservationContextValue | null>(null);

function prune(map: ReservationMap, now = Date.now()): ReservationMap {
  const next: ReservationMap = {};
  for (const [key, entry] of Object.entries(map)) {
    if (
      entry.attendeeIds.length > 0 &&
      new Date(entry.startsAt).getTime() >= now - KEEP_PAST_MS &&
      getScheduleClassById(entry.classId)
    ) {
      next[key] = entry;
    }
  }
  return next;
}

export function ReservationProvider({ children }: PropsWithChildren) {
  const { user, isGuest } = useAuth();
  const storageKey = `${STORAGE_PREFIX}${user?.id ?? (isGuest ? 'guest' : 'signed-out')}`;

  const [reservations, setReservations] = useState<ReservationMap>({});
  const [reservingKey, setReservingKey] = useState<string | null>(null);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  // Latest state for async callbacks, so quick taps never work from stale data.
  const latest = useRef<ReservationMap>({});
  const inFlight = useRef(new Set<string>());

  const commit = useCallback((updater: (current: ReservationMap) => ReservationMap) => {
    const next = updater(latest.current);
    latest.current = next;
    setReservations(next);
    return next;
  }, []);

  // Load this account's reservations; never show another account's.
  useEffect(() => {
    let active = true;
    latest.current = {};
    setReservations({});
    setLoadedKey(null);
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(storageKey);
        if (active && raw) {
          const restored = prune(JSON.parse(raw) as ReservationMap);
          latest.current = restored;
          setReservations(restored);
        }
      } catch {
        // Start empty if storage is unreadable.
      } finally {
        if (active) {
          setLoadedKey(storageKey);
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [storageKey]);

  useEffect(() => {
    if (loadedKey !== storageKey) {
      return;
    }
    AsyncStorage.setItem(storageKey, JSON.stringify(reservations)).catch(() => {
      // Keep in-memory reservations if persistence fails.
    });
  }, [loadedKey, reservations, storageKey]);

  const getAttendees = useCallback(
    (classId: string, startsAt: Date) =>
      reservations[occurrenceKey(classId, startsAt)]?.attendeeIds ?? [],
    [reservations],
  );

  const isReserved = useCallback(
    (classId: string, startsAt: Date, attendeeId: string = SELF_ATTENDEE_ID) =>
      getAttendees(classId, startsAt).includes(attendeeId),
    [getAttendees],
  );

  const hasAnyReservation = useCallback(
    (classId: string, startsAt: Date) => getAttendees(classId, startsAt).length > 0,
    [getAttendees],
  );

  const setClassAttendees = useCallback(
    async (item: ScheduleClass, startsAt: Date, attendeeIds: string[]) => {
      const key = occurrenceKey(item.id, startsAt);
      if (inFlight.current.has(key)) {
        return; // Ignore double taps while a change is saving.
      }
      const next = Array.from(new Set(attendeeIds));
      const before = latest.current[key]?.attendeeIds ?? [];
      const adding = next.some((id) => !before.includes(id));

      if (adding && startsAt.getTime() <= Date.now()) {
        throw new ReservationError('This class has already started.');
      }

      inFlight.current.add(key);
      try {
        if (adding) {
          setReservingKey(key);
          await new Promise<void>((resolve) => {
            setTimeout(resolve, 420);
          });
        }

        commit((current) => {
          const copy = { ...current };
          if (next.length === 0) {
            delete copy[key];
          } else {
            copy[key] = { classId: item.id, startsAt: startsAt.toISOString(), attendeeIds: next };
          }
          return copy;
        });

        // One reminder per class occurrence, whoever on the account is going.
        if (next.length === 0 && before.length > 0) {
          await cancelClassReminder(key);
        } else if (next.length > 0 && before.length === 0) {
          await scheduleClassReminder({ classId: key, classTitle: item.title, startsAt });
          // Cancelled while the reminder was being scheduled.
          if (!latest.current[key]) {
            await cancelClassReminder(key);
          }
        }
      } finally {
        inFlight.current.delete(key);
        setReservingKey((current) => (current === key ? null : current));
      }
    },
    [commit],
  );

  const reserveClass = useCallback(
    async (item: ScheduleClass, startsAt: Date, attendeeId: string = SELF_ATTENDEE_ID) => {
      const before = latest.current[occurrenceKey(item.id, startsAt)]?.attendeeIds ?? [];
      if (before.includes(attendeeId)) {
        return;
      }
      await setClassAttendees(item, startsAt, [...before, attendeeId]);
    },
    [setClassAttendees],
  );

  const cancelReservation = useCallback(
    async (classId: string, startsAt: Date, attendeeId?: string) => {
      const item = getScheduleClassById(classId);
      if (!item) {
        return;
      }
      const before = latest.current[occurrenceKey(classId, startsAt)]?.attendeeIds ?? [];
      const next = attendeeId ? before.filter((id) => id !== attendeeId) : [];
      await setClassAttendees(item, startsAt, next);
    },
    [setClassAttendees],
  );

  const removeAttendeeEverywhere = useCallback(
    async (attendeeId: string) => {
      const emptied: string[] = [];
      commit((current) => {
        const copy: ReservationMap = {};
        for (const [key, entry] of Object.entries(current)) {
          const ids = entry.attendeeIds.filter((id) => id !== attendeeId);
          if (ids.length > 0) {
            copy[key] = { ...entry, attendeeIds: ids };
          } else if (entry.attendeeIds.length > 0) {
            emptied.push(key);
          }
        }
        return copy;
      });
      await Promise.all(emptied.map((key) => cancelClassReminder(key)));
    },
    [commit],
  );

  const upcomingReserved = useMemo(() => {
    const now = Date.now();
    return Object.entries(reservations)
      .map(([key, entry]): UpcomingReservation | null => {
        const item = getScheduleClassById(entry.classId);
        if (!item || entry.attendeeIds.length === 0) {
          return null;
        }
        return { key, item, startsAt: new Date(entry.startsAt), attendeeIds: entry.attendeeIds };
      })
      .filter((entry): entry is UpcomingReservation => {
        return Boolean(entry) && entry!.startsAt.getTime() >= now - 60_000;
      })
      .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  }, [reservations]);

  const reservedKeys = useMemo(() => Object.keys(reservations), [reservations]);

  const value = useMemo(
    () => ({
      reservedKeys,
      reservingKey,
      isReserved,
      hasAnyReservation,
      getAttendees,
      reserveClass,
      setClassAttendees,
      cancelReservation,
      removeAttendeeEverywhere,
      upcomingReserved,
    }),
    [
      reservedKeys,
      reservingKey,
      isReserved,
      hasAnyReservation,
      getAttendees,
      reserveClass,
      setClassAttendees,
      cancelReservation,
      removeAttendeeEverywhere,
      upcomingReserved,
    ],
  );

  return (
    <ReservationContext.Provider value={value}>
      {children}
    </ReservationContext.Provider>
  );
}

export function useReservations(): ReservationContextValue {
  const context = useContext(ReservationContext);
  if (!context) {
    throw new Error('useReservations must be used within ReservationProvider');
  }
  return context;
}

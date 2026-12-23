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
import {
  cancelForFamily,
  cancelLiveReservation,
  fetchFamilyAttendance,
  checkInLiveClass,
  fetchMyAttendance,
  isSavedFamilyId,
  joinClassWaitlist,
  reserveForFamily,
  reserveLiveClass,
  undoLiveCheckIn,
} from '../../services/supabase/liveData';
import type { ScheduleClass } from '../../types/schedule';
import { useAuth } from './AuthProvider';
import { useMembership } from './MembershipProvider';
import { useSchedule } from './ScheduleProvider';

/** The signed-in member reserves as "self"; linked family use their family member id. */
export const SELF_ATTENDEE_ID = 'self';

const STORAGE_PREFIX = '@my-gi/reservations/';
/** Keep past reservations around briefly (for check-in), then drop them. */
const KEEP_PAST_MS = 6 * 60 * 60 * 1000;
/** Check-in opens this many minutes before class (the server enforces it too). */
export const CHECK_IN_OPENS_MINUTES = 30;

const CHECKED_IN_STATUSES = new Set(['present', 'late', 'walk_in', 'visitor']);
const HOLDS_SPOT_STATUSES = new Set(['reserved', 'waitlist', ...CHECKED_IN_STATUSES]);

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
  /** The member has checked in to this class. */
  checkedIn?: boolean;
  /** The member is in line for a spot, not holding one. */
  waitlisted?: boolean;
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
  /** True when reservations are saved to the academy (not just this phone). */
  isLive: boolean;
  /** Occurrence keys with at least one attendee. */
  reservedKeys: string[];
  /** Occurrence key currently being reserved, if any. */
  reservingKey: string | null;
  /** True if `attendeeId` (default: the member) holds a spot in this class occurrence. */
  isReserved: (classId: string, startsAt: Date, attendeeId?: string) => boolean;
  /** True if anyone on the account holds a spot in this class occurrence. */
  hasAnyReservation: (classId: string, startsAt: Date) => boolean;
  /** True if the member has checked in to this class occurrence. */
  isCheckedIn: (classId: string, startsAt: Date) => boolean;
  /** True if the member is on the waitlist for this class occurrence. */
  isWaitlisted: (classId: string, startsAt: Date) => boolean;
  /** Get in line for a full class. The first in line gets the next open spot. */
  joinWaitlist: (item: ScheduleClass, startsAt: Date) => Promise<'reserved' | 'waitlist'>;
  /** Take back a check-in made by mistake. */
  undoCheckIn: (classId: string) => Promise<void>;
  getAttendees: (classId: string, startsAt: Date) => string[];
  reserveClass: (item: ScheduleClass, startsAt: Date, attendeeId?: string) => Promise<void>;
  /** Replace the full set of attendees for one occurrence (empty set cancels). */
  setClassAttendees: (item: ScheduleClass, startsAt: Date, attendeeIds: string[]) => Promise<void>;
  /** Cancel one attendee, or everyone on the account when omitted. */
  cancelReservation: (classId: string, startsAt: Date, attendeeId?: string) => Promise<void>;
  /** Check the member in (opens 30 minutes before class). */
  checkIn: (item: ScheduleClass, startsAt: Date, options?: { sampleScan?: boolean }) => Promise<void>;
  /** Remove a person (e.g. an unlinked family member) from every reservation. */
  removeAttendeeEverywhere: (attendeeId: string) => Promise<void>;
  /** Reload this member's reservations from the academy. */
  refreshReservations: () => Promise<void>;
  upcomingReserved: UpcomingReservation[];
}

const ReservationContext = createContext<ReservationContextValue | null>(null);

function prune(map: ReservationMap, now = Date.now()): ReservationMap {
  const next: ReservationMap = {};
  for (const [key, entry] of Object.entries(map)) {
    if (
      entry.attendeeIds.length > 0 &&
      new Date(entry.startsAt).getTime() >= now - KEEP_PAST_MS
    ) {
      next[key] = entry;
    }
  }
  return next;
}

function messageOf(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

export function ReservationProvider({ children }: PropsWithChildren) {
  const { user, isGuest } = useAuth();
  const { liveUserId } = useMembership();
  const schedule = useSchedule();
  const { isLive, getClassById, classes, startsAtFor, refresh: refreshSchedule } = schedule;
  const storageKey = `${STORAGE_PREFIX}${user?.id ?? (isGuest ? 'guest' : 'signed-out')}${
    isLive ? '/live' : ''
  }`;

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

  // Load this account's saved reservations; never show another account's.
  // Live accounts use this only as an offline copy until the academy answers.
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

  // Live: the academy's attendance rows are the source of truth for "self".
  const refreshReservations = useCallback(async () => {
    if (!isLive || !liveUserId || loadedKey !== storageKey) {
      return;
    }
    const liveClasses = classes.filter((item) => Boolean(item.date));
    if (liveClasses.length === 0) {
      return;
    }
    let rows: Awaited<ReturnType<typeof fetchMyAttendance>>;
    let familyRows: Awaited<ReturnType<typeof fetchFamilyAttendance>> = [];
    let familyLive = true;
    const classIds = liveClasses.map((item) => item.id);
    try {
      rows = await fetchMyAttendance(liveUserId, classIds);
    } catch {
      return; // Offline: keep the saved copy.
    }
    try {
      familyRows = await fetchFamilyAttendance(liveUserId, classIds);
    } catch {
      familyLive = false; // Family saving not available yet: keep the saved copy.
    }
    const byClass = new Map(rows.map((row) => [row.class_id, row]));
    const familyByClass = new Map<string, string[]>();
    for (const row of familyRows) {
      if (HOLDS_SPOT_STATUSES.has(row.status)) {
        familyByClass.set(row.class_id, [...(familyByClass.get(row.class_id) ?? []), row.family_member_id]);
      }
    }
    commit((current) => {
      const copy: ReservationMap = { ...current };
      for (const item of liveClasses) {
        const startsAt = startsAtFor(item);
        const key = occurrenceKey(item.id, startsAt);
        if (inFlight.current.has(key)) {
          continue; // A change is saving; don't fight it.
        }
        const row = byClass.get(item.id);
        // Family saved to the account come from the gym; local-only ones stay.
        const kept = (copy[key]?.attendeeIds ?? []).filter(
          (id) => id !== SELF_ATTENDEE_ID && !(familyLive && isSavedFamilyId(id)),
        );
        const others = familyLive
          ? [...kept, ...(familyByClass.get(item.id) ?? [])]
          : kept;
        const holdsSpot = Boolean(row && HOLDS_SPOT_STATUSES.has(row.status));
        const attendeeIds = holdsSpot ? [SELF_ATTENDEE_ID, ...others] : others;
        if (attendeeIds.length === 0) {
          delete copy[key];
        } else {
          copy[key] = {
            classId: item.id,
            startsAt: startsAt.toISOString(),
            attendeeIds,
            checkedIn: Boolean(row && CHECKED_IN_STATUSES.has(row.status)),
            waitlisted: row?.status === 'waitlist',
          };
        }
      }
      return copy;
    });
  }, [classes, commit, isLive, liveUserId, loadedKey, startsAtFor, storageKey]);

  useEffect(() => {
    void refreshReservations();
  }, [refreshReservations]);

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

  const isCheckedIn = useCallback(
    (classId: string, startsAt: Date) =>
      Boolean(reservations[occurrenceKey(classId, startsAt)]?.checkedIn),
    [reservations],
  );

  const isWaitlisted = useCallback(
    (classId: string, startsAt: Date) =>
      Boolean(reservations[occurrenceKey(classId, startsAt)]?.waitlisted),
    [reservations],
  );

  const joinWaitlist = useCallback(
    async (item: ScheduleClass, startsAt: Date): Promise<'reserved' | 'waitlist'> => {
      const key = occurrenceKey(item.id, startsAt);
      if (inFlight.current.has(key)) {
        return 'waitlist';
      }
      inFlight.current.add(key);
      setReservingKey(key);
      try {
        let status: 'reserved' | 'waitlist' = 'waitlist';
        if (isLive && item.date) {
          try {
            const row = await joinClassWaitlist(item.id);
            status = row?.status === 'waitlist' ? 'waitlist' : 'reserved';
          } catch (error) {
            throw new ReservationError(messageOf(error, 'Could not join the waitlist.'));
          }
        }
        commit((current) => ({
          ...current,
          [key]: {
            classId: item.id,
            startsAt: startsAt.toISOString(),
            attendeeIds: Array.from(new Set([SELF_ATTENDEE_ID, ...(current[key]?.attendeeIds ?? [])])),
            waitlisted: status === 'waitlist',
          },
        }));
        if (isLive) {
          void refreshSchedule();
        }
        return status;
      } finally {
        inFlight.current.delete(key);
        setReservingKey((current) => (current === key ? null : current));
      }
    },
    [commit, isLive, refreshSchedule],
  );

  const undoCheckIn = useCallback(
    async (classId: string) => {
      if (isLive) {
        try {
          await undoLiveCheckIn(classId);
        } catch (error) {
          throw new ReservationError(messageOf(error, 'Could not undo that check-in.'));
        }
      }
      commit((current) => {
        const copy = { ...current };
        for (const [key, entry] of Object.entries(current)) {
          if (entry.classId === classId && entry.checkedIn) {
            copy[key] = { ...entry, checkedIn: false };
          }
        }
        return copy;
      });
      if (isLive) {
        void refreshSchedule(); // Reservations follow from the refreshed classes.
      }
    },
    [commit, isLive, refreshSchedule],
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
      const selfAdded = next.includes(SELF_ATTENDEE_ID) && !before.includes(SELF_ATTENDEE_ID);
      const selfRemoved = !next.includes(SELF_ATTENDEE_ID) && before.includes(SELF_ATTENDEE_ID);

      if (adding && startsAt.getTime() <= Date.now()) {
        throw new ReservationError('This class has already started.');
      }
      if (selfRemoved && latest.current[key]?.checkedIn) {
        throw new ReservationError('You already checked in to this class.');
      }

      inFlight.current.add(key);
      try {
        if (adding) {
          setReservingKey(key);
        }
        if (isLive && item.date) {
          // Save the member's own spot with the academy first.
          try {
            if (selfAdded) {
              await reserveLiveClass(item.id);
            } else if (selfRemoved) {
              await cancelLiveReservation(item.id);
            }
            // Family members saved to the account hold real spots too.
            for (const id of next) {
              if (id !== SELF_ATTENDEE_ID && !before.includes(id) && isSavedFamilyId(id)) {
                await reserveForFamily(item.id, id);
              }
            }
            for (const id of before) {
              if (id !== SELF_ATTENDEE_ID && !next.includes(id) && isSavedFamilyId(id)) {
                await cancelForFamily(item.id, id);
              }
            }
          } catch (error) {
            throw new ReservationError(
              messageOf(
                error,
                adding ? 'Could not reserve that class.' : 'Could not cancel that reservation.',
              ),
            );
          }
        } else if (adding) {
          await new Promise<void>((resolve) => {
            setTimeout(resolve, 420);
          });
        }

        commit((current) => {
          const copy = { ...current };
          if (next.length === 0) {
            delete copy[key];
          } else {
            copy[key] = {
              classId: item.id,
              startsAt: startsAt.toISOString(),
              attendeeIds: next,
              checkedIn: current[key]?.checkedIn,
              waitlisted: Boolean(current[key]?.waitlisted) && next.includes(SELF_ATTENDEE_ID),
            };
          }
          return copy;
        });

        if (isLive && (selfAdded || selfRemoved || next.length !== before.length)) {
          void refreshSchedule(); // Update spots left.
        }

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
    [commit, isLive, refreshSchedule],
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
      const item = getClassById(classId);
      if (!item) {
        return;
      }
      const before = latest.current[occurrenceKey(classId, startsAt)]?.attendeeIds ?? [];
      const next = attendeeId ? before.filter((id) => id !== attendeeId) : [];
      await setClassAttendees(item, startsAt, next);
    },
    [getClassById, setClassAttendees],
  );

  const checkIn = useCallback(
    async (item: ScheduleClass, startsAt: Date, options?: { sampleScan?: boolean }) => {
      const key = occurrenceKey(item.id, startsAt);
      if (latest.current[key]?.checkedIn) {
        return;
      }
      const opensAt = startsAt.getTime() - CHECK_IN_OPENS_MINUTES * 60_000;
      // The sample gym's code can be tried at any time of day.
      if (Date.now() < opensAt && (isLive || !options?.sampleScan)) {
        throw new ReservationError(
          `Check-in opens ${CHECK_IN_OPENS_MINUTES} minutes before class.`,
        );
      }
      if (inFlight.current.has(key)) {
        return;
      }
      inFlight.current.add(key);
      try {
        if (isLive && item.date) {
          try {
            await checkInLiveClass(item.id);
          } catch (error) {
            throw new ReservationError(messageOf(error, 'Could not check you in.'));
          }
          void refreshSchedule();
        }
        commit((current) => {
          const existing = current[key];
          const attendeeIds = existing?.attendeeIds.includes(SELF_ATTENDEE_ID)
            ? existing.attendeeIds
            : [SELF_ATTENDEE_ID, ...(existing?.attendeeIds ?? [])];
          return {
            ...current,
            [key]: {
              classId: item.id,
              startsAt: startsAt.toISOString(),
              attendeeIds,
              checkedIn: true,
            },
          };
        });
      } finally {
        inFlight.current.delete(key);
      }
    },
    [commit, isLive, refreshSchedule],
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
        const item = getClassById(entry.classId);
        if (!item || entry.attendeeIds.length === 0) {
          return null;
        }
        return { key, item, startsAt: new Date(entry.startsAt), attendeeIds: entry.attendeeIds };
      })
      .filter((entry): entry is UpcomingReservation => {
        return Boolean(entry) && entry!.startsAt.getTime() >= now - 60_000;
      })
      .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  }, [getClassById, reservations]);

  const reservedKeys = useMemo(() => Object.keys(reservations), [reservations]);

  const value = useMemo(
    () => ({
      isLive,
      reservedKeys,
      reservingKey,
      isReserved,
      hasAnyReservation,
      isCheckedIn,
      isWaitlisted,
      joinWaitlist,
      undoCheckIn,
      getAttendees,
      reserveClass,
      setClassAttendees,
      cancelReservation,
      checkIn,
      removeAttendeeEverywhere,
      refreshReservations,
      upcomingReserved,
    }),
    [
      isLive,
      reservedKeys,
      reservingKey,
      isReserved,
      hasAnyReservation,
      isCheckedIn,
      isWaitlisted,
      joinWaitlist,
      undoCheckIn,
      getAttendees,
      reserveClass,
      setClassAttendees,
      cancelReservation,
      checkIn,
      removeAttendeeEverywhere,
      refreshReservations,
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

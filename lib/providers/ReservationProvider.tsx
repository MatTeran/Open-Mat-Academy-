import {
  createContext,
  PropsWithChildren,
  useCallback,
  useContext,
  useMemo,
  useState,
} from 'react';

import {
  cancelClassReminder,
  scheduleClassReminder,
} from '../notifications';
import type { ScheduleClass } from '../../types/schedule';
import {
  getScheduleClassById,
  getThisWeekAnchor,
  getWeekDates,
} from '../../utils/schedule';
import type { Weekday } from '../../types/schedule';

/** The signed-in member reserves as "self"; linked family use their family member id. */
export const SELF_ATTENDEE_ID = 'self';

export interface ReservedClassEntry {
  classId: string;
  title: string;
  reservedAt: string;
}

export interface UpcomingReservation {
  item: ScheduleClass;
  startsAt: Date;
  attendeeIds: string[];
}

interface ReservationContextValue {
  /** Class ids with at least one attendee reserved. */
  reservedIds: string[];
  reservingId: string | null;
  /** True if `attendeeId` (default: the member) holds a spot in the class. */
  isReserved: (classId: string, attendeeId?: string) => boolean;
  /** True if anyone on the account holds a spot in the class. */
  hasAnyReservation: (classId: string) => boolean;
  getAttendees: (classId: string) => string[];
  reserveClass: (
    item: ScheduleClass,
    startsAt: Date,
    attendeeId?: string,
  ) => Promise<void>;
  /** Replace the full set of attendees for a class (empty set cancels). */
  setClassAttendees: (
    item: ScheduleClass,
    startsAt: Date,
    attendeeIds: string[],
  ) => Promise<void>;
  /** Cancel one attendee, or everyone on the account when omitted. */
  cancelReservation: (classId: string, attendeeId?: string) => Promise<void>;
  upcomingReserved: UpcomingReservation[];
}

const ReservationContext = createContext<ReservationContextValue | null>(null);

function classStartsAt(
  item: ScheduleClass,
  weekDates: Record<Weekday, Date>,
): Date {
  const dayDate = new Date(weekDates[item.day]);
  const [hours, minutes] = item.startTime.split(':').map(Number);
  dayDate.setHours(hours, minutes, 0, 0);
  return dayDate;
}

export function ReservationProvider({ children }: PropsWithChildren) {
  const [attendeesByClass, setAttendeesByClass] = useState<
    Record<string, string[]>
  >({});
  const [reservingId, setReservingId] = useState<string | null>(null);

  const weekDates = useMemo(
    () => getWeekDates(getThisWeekAnchor()),
    [],
  );

  const reservedIds = useMemo(
    () =>
      Object.keys(attendeesByClass).filter(
        (classId) => (attendeesByClass[classId]?.length ?? 0) > 0,
      ),
    [attendeesByClass],
  );

  const getAttendees = useCallback(
    (classId: string) => attendeesByClass[classId] ?? [],
    [attendeesByClass],
  );

  const isReserved = useCallback(
    (classId: string, attendeeId: string = SELF_ATTENDEE_ID) =>
      (attendeesByClass[classId] ?? []).includes(attendeeId),
    [attendeesByClass],
  );

  const hasAnyReservation = useCallback(
    (classId: string) => (attendeesByClass[classId]?.length ?? 0) > 0,
    [attendeesByClass],
  );

  const setClassAttendees = useCallback(
    async (item: ScheduleClass, startsAt: Date, attendeeIds: string[]) => {
      const next = Array.from(new Set(attendeeIds));
      const before = attendeesByClass[item.id] ?? [];
      const adding = next.some((id) => !before.includes(id));

      if (adding) {
        setReservingId(item.id);
        await new Promise<void>((resolve) => {
          setTimeout(resolve, 420);
        });
      }

      setAttendeesByClass((current) => {
        const copy = { ...current };
        if (next.length === 0) {
          delete copy[item.id];
        } else {
          copy[item.id] = next;
        }
        return copy;
      });
      setReservingId(null);

      // One reminder per class, whoever on the account is going.
      if (next.length === 0 && before.length > 0) {
        await cancelClassReminder(item.id);
      } else if (next.length > 0 && before.length === 0) {
        void scheduleClassReminder({
          classId: item.id,
          classTitle: item.title,
          startsAt,
        });
      }
    },
    [attendeesByClass],
  );

  const reserveClass = useCallback(
    async (
      item: ScheduleClass,
      startsAt: Date,
      attendeeId: string = SELF_ATTENDEE_ID,
    ) => {
      const before = attendeesByClass[item.id] ?? [];
      if (before.includes(attendeeId)) {
        return;
      }
      await setClassAttendees(item, startsAt, [...before, attendeeId]);
    },
    [attendeesByClass, setClassAttendees],
  );

  const cancelReservation = useCallback(
    async (classId: string, attendeeId?: string) => {
      const before = attendeesByClass[classId] ?? [];
      const next = attendeeId
        ? before.filter((id) => id !== attendeeId)
        : [];
      setAttendeesByClass((current) => {
        const copy = { ...current };
        if (next.length === 0) {
          delete copy[classId];
        } else {
          copy[classId] = next;
        }
        return copy;
      });
      if (next.length === 0 && before.length > 0) {
        await cancelClassReminder(classId);
      }
    },
    [attendeesByClass],
  );

  const upcomingReserved = useMemo(() => {
    const now = Date.now();
    return reservedIds
      .map((id): UpcomingReservation | null => {
        const item = getScheduleClassById(id);
        if (!item) {
          return null;
        }
        const startsAt = classStartsAt(item, weekDates);
        return { item, startsAt, attendeeIds: attendeesByClass[id] ?? [] };
      })
      .filter((entry): entry is UpcomingReservation => {
        return Boolean(entry) && entry!.startsAt.getTime() >= now - 60_000;
      })
      .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  }, [attendeesByClass, reservedIds, weekDates]);

  const value = useMemo(
    () => ({
      reservedIds,
      reservingId,
      isReserved,
      hasAnyReservation,
      getAttendees,
      reserveClass,
      setClassAttendees,
      cancelReservation,
      upcomingReserved,
    }),
    [
      reservedIds,
      reservingId,
      isReserved,
      hasAnyReservation,
      getAttendees,
      reserveClass,
      setClassAttendees,
      cancelReservation,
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

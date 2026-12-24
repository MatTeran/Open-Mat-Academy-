import type { AttendanceRecord, CoachClass } from '@openmat/shared';

import type { KioskApi, KioskName, KioskResult } from '../live/kiosk';
import { shortName } from '../names';
import { sampleFrontDesk } from './sampleFrontDesk';

interface SamplePerson {
  id: string;
  fullName: string;
  parentId?: string;
  /** On the gym's member list, not only in this demo. */
  onRoster?: boolean;
}

const FAMILY: SamplePerson[] = [
  { id: 'sample-sarah', fullName: 'Sarah Smith' },
  { id: 'sample-emma', fullName: 'Emma Smith', parentId: 'sample-sarah' },
  { id: 'sample-leo', fullName: 'Leo Smith', parentId: 'sample-sarah' },
];
/** Booked into every sample class, so there's always a family to try. */
const BOOKED = ['Emma Smith', 'Leo Smith'];
const HERE = ['present', 'late', 'visitor', 'walk_in'];

// Kept while the app is open, like the rest of the sample gym.
let coachPin = '';
export const sampleCoachPin = (): string => coachPin;
export function saveSampleCoachPin(next: string): void {
  coachPin = next;
}

interface SampleGym {
  members: { id: string; fullName: string }[];
  classes: CoachClass[];
  attendance: AttendanceRecord[];
  checkIn: (input: { classId: string; memberId?: string; memberName: string; status: 'present' }) => Promise<AttendanceRecord>;
  undo: (id: string) => Promise<unknown>;
}

const asName = (person: SamplePerson): KioskName => ({
  kind: person.parentId ? 'family' : 'member',
  id: person.id,
  name: shortName(person.fullName),
});

/** The sample gym's front desk: same screens and answers, made-up people. */
export function sampleKiosk(gym: () => SampleGym): KioskApi {
  const people = (): SamplePerson[] => {
    const known: SamplePerson[] = [...gym().members.map((member) => ({ ...member, onRoster: true })), ...FAMILY];
    // Some sample bookings are for people who aren't on the member list.
    for (const record of gym().attendance) {
      if (!known.some((person) => person.fullName === record.memberName)) {
        known.push({ id: `sample-${record.memberName}`, fullName: record.memberName });
      }
    }
    return known;
  };
  const classNow = () => sampleFrontDesk(gym().classes, gym().attendance);
  const isHere = (classId: string, fullName: string) =>
    gym().attendance.some(
      (record) => record.classId === classId && record.memberName === fullName && HERE.includes(record.status),
    );

  return {
    classes: async () => {
      const desk = classNow();
      return {
        academy_name: desk.academy_name,
        classes: desk.class && desk.token ? [{ ...desk.class, token: desk.token }] : [],
        next: null,
      };
    },
    people: async () => {
      const classId = classNow().class?.id;
      if (!classId) {
        return [];
      }
      const booked = new Set([
        ...BOOKED,
        ...gym()
          .attendance.filter((record) => record.classId === classId && ['reserved', ...HERE].includes(record.status))
          .map((record) => record.memberName),
      ]);
      return people()
        .filter((person) => booked.has(person.fullName))
        .sort((a, b) => a.fullName.localeCompare(b.fullName))
        .map((person) => ({ ...asName(person), class_id: classId, here: isHere(classId, person.fullName) }));
    },
    find: async (query) => {
      const needle = query.trim().toLowerCase();
      if (needle.length < 2) {
        return [];
      }
      return people()
        .filter((person) =>
          [person.fullName, ...person.fullName.split(/\s+/)].some((word) => word.toLowerCase().startsWith(needle)),
        )
        .sort((a, b) => a.fullName.localeCompare(b.fullName))
        .slice(0, 4)
        .map(asName);
    },
    tap: async ({ id }): Promise<KioskResult> => {
      const person = people().find((item) => item.id === id);
      const classId = classNow().class?.id;
      if (!person) {
        return { status: 'no_match' };
      }
      if (!classId) {
        return { status: 'no_class' };
      }
      const already = isHere(classId, person.fullName);
      const undo: string[] = [];
      if (!already) {
        const record = await gym().checkIn({
          classId,
          memberId: person.onRoster ? person.id : undefined,
          memberName: person.fullName,
          status: 'present',
        });
        undo.push(record.id);
      }
      const root = person.parentId ?? person.id;
      return {
        status: 'checked_in',
        names: [person.fullName.split(' ')[0]],
        already,
        undo,
        more: people()
          .filter((item) => (item.id === root || item.parentId === root) && item.id !== id && !isHere(classId, item.fullName))
          .map(asName),
      };
    },
    undo: async (ids) => {
      for (const id of ids) {
        await gym().undo(id);
      }
    },
  };
}

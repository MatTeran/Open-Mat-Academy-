import type { AttendanceRecord, CoachClass } from '@openmat/shared';

import { shortName } from '../live/frontDesk';
import type { CheckInPin, KioskApi, KioskRequest, KioskResult, KioskSettings } from '../live/kiosk';
import { sampleFrontDesk } from './sampleFrontDesk';

interface SamplePerson {
  id: string;
  fullName: string;
  parentId?: string;
  pin: string;
  /** On the gym's member list, not only in this demo. */
  onRoster?: boolean;
}

const FAMILY: SamplePerson[] = [
  { id: 'sample-sarah', fullName: 'Sarah Smith', pin: '5678' },
  { id: 'sample-emma', fullName: 'Emma Smith', parentId: 'sample-sarah', pin: '1234' },
  { id: 'sample-chris', fullName: 'Chris Smith', parentId: 'sample-sarah', pin: '4071' },
];

// Kept while the app is open, like the rest of the sample gym.
let settings: KioskSettings = { name_needs_pin: false, coach_pin: null };
const pins = new Map<string, string>();

export const sampleSettings = (): KioskSettings => settings;
export function saveSampleSettings(next: KioskSettings): void {
  settings = next;
}

export function samplePins(member: { id: string; fullName: string }, index = 0): CheckInPin[] {
  return [{ kind: 'member', id: member.id, name: member.fullName, pin: pins.get(member.id) ?? String(2017 + index * 1123).slice(-4) }];
}
export function newSamplePin(id: string): string {
  const next = String(1000 + Math.floor(Math.random() * 9000));
  pins.set(id, next);
  return next;
}

interface SampleGym {
  members: { id: string; fullName: string }[];
  classes: CoachClass[];
  attendance: AttendanceRecord[];
  checkIn: (input: { classId: string; memberId?: string; memberName: string; status: 'present' }) => Promise<AttendanceRecord>;
  undo: (id: string) => Promise<unknown>;
}

/** The sample gym's front desk: same screens and answers, made-up people. */
export function sampleKiosk(gym: () => SampleGym): KioskApi {
  const people = (): SamplePerson[] => [
    ...gym().members.map((member, index) => ({ ...member, pin: samplePins(member, index)[0].pin, onRoster: true })),
    ...FAMILY,
  ];

  const finish = async (ids: string[]): Promise<KioskResult> => {
    const { classes, attendance, checkIn } = gym();
    const desk = sampleFrontDesk(classes, attendance);
    if (!desk.class) {
      return { status: 'no_class' };
    }
    const classId = desk.class.id;
    const chosen = people().filter((person) => ids.includes(person.id));
    const undo: string[] = [];
    for (const person of chosen) {
      const here = attendance.some(
        (record) =>
          record.classId === classId &&
          record.memberName === person.fullName &&
          ['present', 'late', 'visitor', 'walk_in'].includes(record.status),
      );
      if (!here) {
        const record = await checkIn({
          classId,
          memberId: person.onRoster ? person.id : undefined,
          memberName: person.fullName,
          status: 'present',
        });
        undo.push(record.id);
      }
    }
    return {
      status: 'checked_in',
      names: chosen.map((person) => person.fullName.split(' ')[0]),
      already: undo.length === 0,
      undo,
      class_title: desk.class.title,
      starts_at: desk.class.starts_at,
      classes_this_month: chosen.length === 1 ? 8 : null,
    };
  };

  return {
    classes: async () => {
      const desk = sampleFrontDesk(gym().classes, gym().attendance);
      return {
        academy_name: desk.academy_name,
        classes: desk.class && desk.token ? [{ ...desk.class, token: desk.token }] : [],
        next: null,
      };
    },
    find: async (query) => {
      const needle = query.trim().toLowerCase();
      if (needle.length < 2) {
        return [];
      }
      return people()
        .filter((person) => person.fullName.toLowerCase().split(/\s+/).some((word) => word.startsWith(needle)))
        .sort((a, b) => a.fullName.localeCompare(b.fullName))
        .slice(0, 4)
        .map((person) => ({ kind: person.parentId ? 'family' : 'member', id: person.id, name: shortName(person.fullName), note: null }));
    },
    checkIn: async (request: KioskRequest) => {
      const all = people();
      const owner = request.pin ? all.find((person) => person.pin === request.pin) : undefined;
      if (request.pin && !owner) {
        return { status: 'no_match' };
      }
      if (request.id) {
        const person = all.find((item) => item.id === request.id);
        if (!person) {
          return { status: 'no_match' };
        }
        if (settings.name_needs_pin) {
          if (!owner) {
            return { status: 'need_pin' };
          }
          if (owner.id !== person.id && owner.id !== person.parentId) {
            return { status: 'no_match' };
          }
        }
        return finish([person.id]);
      }
      if (!owner) {
        return { status: 'no_match' };
      }
      const kids = all.filter((person) => person.parentId === owner.id);
      if (request.people) {
        const allowed = request.people.filter((id) => id === owner.id || kids.some((kid) => kid.id === id));
        return allowed.length ? finish(allowed) : { status: 'no_match' };
      }
      if (kids.length) {
        return {
          status: 'family',
          people: [...kids, owner].map((person) => ({
            id: person.id,
            name: shortName(person.fullName),
            is_parent: person.id === owner.id,
          })),
        };
      }
      return finish([owner.id]);
    },
    undo: async (ids) => {
      for (const id of ids) {
        await gym().undo(id);
      }
    },
  };
}

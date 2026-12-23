import type { AttendanceRecord, CoachClass } from '@openmat/shared';

import type { FrontDeskData } from '../live/frontDesk';

const HERE = ['present', 'late', 'visitor', 'walk_in'];

function startsAt(item: CoachClass, time = item.startTime): Date {
  return new Date(`${item.date}T${time}:00`);
}

/**
 * Sample gym: the same screen from made-up classes. Its code is always on, and
 * the Member app only accepts it in the sample gym, so it can't check in anyone real.
 */
export function sampleFrontDesk(
  classes: CoachClass[],
  attendance: AttendanceRecord[],
  now = new Date(),
): FrontDeskData {
  const active = classes
    .filter((item) => item.status !== 'cancelled')
    .sort((a, b) => startsAt(a).getTime() - startsAt(b).getTime());
  const item =
    active.find((candidate) => startsAt(candidate, candidate.endTime).getTime() > now.getTime()) ??
    active[active.length - 1];
  if (!item) {
    return { academy_name: 'Sample gym', class: null };
  }
  const roster = attendance.filter((record) => record.classId === item.id);
  const here = roster.filter((record) => HERE.includes(record.status));
  const start = startsAt(item);
  return {
    academy_name: 'Sample gym',
    open: true,
    seconds_left: 30 - (Math.floor(now.getTime() / 1000) % 30),
    token: `sample?n=${Math.floor(now.getTime() / 30_000)}`,
    checked_in: here.length,
    reserved: roster.filter((record) => record.status === 'reserved').length,
    arrivals: here
      .map((record) => ({ name: record.memberName, at: record.checkedInAt ?? record.updatedAt }))
      .sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime()),
    class: {
      id: item.id,
      title: item.title,
      starts_at: start.toISOString(),
      ends_at: startsAt(item, item.endTime).toISOString(),
      opens_at: new Date(start.getTime() - 30 * 60_000).toISOString(),
      instructor_name: item.instructorName,
    },
  };
}

import { getSupabaseClient, type AttendanceRecord, type CoachClass } from '@openmat/shared';

export const COACH_WEB_URL = process.env.EXPO_PUBLIC_COACH_WEB_URL ?? 'https://my-gi-coach.vercel.app';

export interface FrontDeskData {
  academy_name: string | null;
  open?: boolean;
  seconds_left?: number;
  token?: string | null;
  checked_in?: number;
  reserved?: number;
  arrivals?: { name: string; at: string }[];
  class: {
    id: string;
    title: string;
    starts_at: string;
    ends_at: string;
    opens_at: string;
    instructor_name: string | null;
  } | null;
}

/** The class open for check-in now (or next), with a fresh 30-second code. */
export async function fetchFrontDesk(academyId: string): Promise<FrontDeskData> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Not connected to your gym.');
  }
  const { data, error } = await supabase.rpc('coach_front_desk', { p_academy_id: academyId });
  if (error) {
    throw new Error(/failed to fetch|network/i.test(error.message) ? 'No connection. Retrying…' : 'Could not load check-in.');
  }
  return data as FrontDeskData;
}

export function checkInUrl(token: string): string {
  return `${COACH_WEB_URL}/c/${token}`;
}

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

/** "Priya Patel" → "Priya P." — the screen faces the room, so no full names. */
export function shortName(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'Member';
  if (parts.length === 1) return parts[0];
  return `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.`;
}

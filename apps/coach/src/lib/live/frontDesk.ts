import { getSupabaseClient } from '@openmat/shared';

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

/** "Priya Patel" → "Priya P." — the screen faces the room, so no full names. */
export function shortName(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'Member';
  if (parts.length === 1) return parts[0];
  return `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.`;
}

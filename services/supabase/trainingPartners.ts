import { getSupabaseClient } from './client';
import { LiveDataError } from './liveData';

/**
 * Training partner links (live accounts only).
 * The search returns only name, photo, belt and stripes of gym-mates at the
 * member's own academy who allow it. Training logs never leave the device.
 */

function requireClient() {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new LiveDataError('Supabase is not configured.');
  }
  return supabase;
}

/** Turn database errors into short, friendly messages. */
function friendly(error: { message?: string; code?: string } | null): LiveDataError {
  const message = error?.message ?? '';
  if (/failed to fetch|network|timed out/i.test(message)) {
    return new LiveDataError('No connection. Check your internet and try again.');
  }
  if (error?.code === 'PGRST202' || error?.code === '42883' || error?.code === '42P01' || error?.code === 'PGRST205') {
    // The academy's database hasn't been updated for this feature yet.
    return new LiveDataError('Finding gym-mates is not turned on for your academy yet.');
  }
  if (error?.code === '42501') {
    return new LiveDataError('You can only find partners at your own gym.');
  }
  return new LiveDataError(message || 'Something went wrong. Please try again.');
}

export interface LiveGymPartnerRow {
  user_id: string;
  display_name: string;
  avatar_url: string | null;
  belt: string | null;
  stripes: number | null;
}

export async function searchGymPartners(
  academyId: string,
  query: string,
): Promise<LiveGymPartnerRow[]> {
  const supabase = requireClient();
  const { data, error } = await supabase.rpc('member_list_gym_partners', {
    p_academy_id: academyId,
    p_query: query.trim().slice(0, 60),
  });
  if (error) {
    throw friendly(error);
  }
  return (data ?? []) as LiveGymPartnerRow[];
}

/** Missing row means the default: discoverable. */
export async function fetchPartnerDiscoverable(userId: string): Promise<boolean> {
  const supabase = requireClient();
  const { data, error } = await supabase
    .from('member_settings')
    .select('partner_discoverable')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) {
    throw friendly(error);
  }
  const row = data as { partner_discoverable?: boolean } | null;
  return row?.partner_discoverable ?? true;
}

export async function setPartnerDiscoverable(value: boolean): Promise<boolean> {
  const supabase = requireClient();
  const { data, error } = await supabase.rpc('member_set_partner_discoverable', {
    p_value: value,
  });
  if (error) {
    throw friendly(error);
  }
  return typeof data === 'boolean' ? data : value;
}

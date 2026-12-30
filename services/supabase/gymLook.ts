import { getSupabaseClient } from './client';

/** How a gym presents itself: what new students see first. */
export interface GymLook {
  academyId: string;
  name: string;
  address: string | null;
  /** "Stockton, CA" */
  place: string | null;
  logoUrl: string | null;
  bannerUrl: string | null;
  welcomeMessage: string | null;
  coaches: string[];
  /** This person still needs a coach to say yes after using the code. */
  waits: boolean;
}

type LookRow = {
  academy_id: string;
  name: string;
  address: string | null;
  city: string | null;
  state: string | null;
  logo_path: string | null;
  banner_path: string | null;
  welcome_message: string | null;
  waits: boolean | null;
  coaches: string[] | null;
};

/** Ask by gym (once you've joined), or by its code or an invite. Null if there's no such gym. */
export async function fetchGymLook(by: {
  academyId?: string;
  joinCode?: string;
  inviteToken?: string;
}): Promise<GymLook | null> {
  const supabase = getSupabaseClient();
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('gym_look', {
    p_academy_id: by.academyId ?? null,
    p_join_code: by.joinCode ?? null,
    p_invite_token: by.inviteToken ?? null,
  });
  if (error) {
    throw new Error('We couldn’t load your gym. Check your connection and try again.');
  }
  const row = data as LookRow | null;
  if (!row?.name) return null;
  const url = (path: string | null) =>
    path ? supabase.storage.from('gym-look').getPublicUrl(path).data.publicUrl : null;
  return {
    academyId: row.academy_id,
    name: row.name,
    address: row.address,
    place: [row.city, row.state].filter(Boolean).join(', ') || null,
    logoUrl: url(row.logo_path),
    bannerUrl: url(row.banner_path),
    welcomeMessage: row.welcome_message,
    coaches: row.coaches ?? [],
    waits: Boolean(row.waits),
  };
}

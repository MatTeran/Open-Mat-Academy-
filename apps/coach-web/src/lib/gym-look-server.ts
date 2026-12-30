import { isDemoMode, type CoachSession } from '@/lib/auth/permissions';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export interface GymLookNow {
  name: string;
  place: string;
  logoUrl: string | null;
  bannerUrl: string | null;
  welcome: string;
}

/** How the gym looks today. Falls back to just its name. */
export async function getGymLook(session: CoachSession): Promise<GymLookNow> {
  const blank = { name: session.academyName, place: '', logoUrl: null, bannerUrl: null, welcome: '' };
  if (isDemoMode()) return blank;
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.rpc('gym_look', { p_academy_id: session.academyId });
  const row = data as Record<'name' | 'city' | 'state' | 'logo_path' | 'banner_path' | 'welcome_message', string | null> | null;
  if (!row) return blank;
  const url = (path: string | null) => (path ? supabase.storage.from('gym-look').getPublicUrl(path).data.publicUrl : null);
  return {
    name: row.name ?? session.academyName,
    place: [row.city, row.state].filter(Boolean).join(', '),
    logoUrl: url(row.logo_path),
    bannerUrl: url(row.banner_path),
    welcome: row.welcome_message ?? '',
  };
}

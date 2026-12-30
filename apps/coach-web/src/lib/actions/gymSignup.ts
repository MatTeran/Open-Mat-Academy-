'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

import { isDemoMode } from '@/lib/auth/permissions';
import { ACADEMY_COOKIE } from '@/lib/auth/session';
import { siteOrigin } from '@/lib/gym-access/origin';
import { cleanLine, startPath } from '@/lib/gym-signup';
import { createSupabaseServerClient } from '@/lib/supabase/server';

function withParam(path: string, key: string, value: string): string {
  return `${path}${path.includes('?') ? '&' : '?'}${key}=${encodeURIComponent(value)}`;
}

/** Step 1: email the owner a link that creates their account and signs them in. */
export async function startGymSignup(formData: FormData) {
  const gym = cleanLine(formData.get('gym'), 80);
  const name = cleanLine(formData.get('name'), 80);
  const email = cleanLine(formData.get('email'), 200).toLowerCase();
  const path = startPath(gym);
  if (gym.length < 2 || name.length < 2) redirect(withParam(path, 'error', 'missing'));
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) redirect(withParam(path, 'error', 'email'));
  if (isDemoMode()) redirect(withParam(path, 'sent', email));

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: {
      shouldCreateUser: true,
      data: { full_name: name, staff: true },
      emailRedirectTo: `${await siteOrigin()}/auth/callback?next=${encodeURIComponent(path)}`,
    },
  });
  if (error) {
    redirect(withParam(path, 'error', /rate|too many|seconds/i.test(error.message) ? 'wait' : 'send'));
  }
  redirect(withParam(path, 'sent', email));
}

/** Step 2: signed in. Create the gym and make this person its owner. */
export async function createGym(formData: FormData) {
  const gym = cleanLine(formData.get('gym'), 80);
  const path = startPath(gym);
  if (gym.length < 2) redirect(withParam(path, 'error', 'missing'));
  if (isDemoMode()) redirect('/start/look?code=DEMO42');

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc('register_my_gym', {
    p_gym_name: gym,
    p_address: cleanLine(formData.get('address'), 160) || null,
    p_city: cleanLine(formData.get('city'), 80) || null,
    p_state: cleanLine(formData.get('state'), 40) || null,
    p_postal_code: cleanLine(formData.get('zip'), 20) || null,
    p_phone: cleanLine(formData.get('phone'), 30) || null,
    p_timezone: cleanLine(formData.get('timezone'), 60) || 'America/Los_Angeles',
  });
  if (error) {
    // Messages we wrote for people (P0001) are safe to show as they are.
    redirect(withParam(path, error.code === 'P0001' ? 'message' : 'error', error.code === 'P0001' ? error.message : 'create'));
  }
  const result = data as { academy_id: string; join_code: string };
  const jar = await cookies();
  jar.set(ACADEMY_COOKIE, result.academy_id, { httpOnly: true, sameSite: 'lax', path: '/' });
  redirect(`/start/look?code=${encodeURIComponent(result.join_code)}`);
}

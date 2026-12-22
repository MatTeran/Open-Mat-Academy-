'use server';

import { headers } from 'next/headers';
import { redirect } from 'next/navigation';

import { createSupabaseServerClient } from '@/lib/supabase/server';

import { isDemoMode } from './permissions';

async function siteOrigin(): Promise<string> {
  const h = await headers();
  const host = h.get('x-forwarded-host') ?? h.get('host') ?? 'localhost:3000';
  const proto = h.get('x-forwarded-proto') ?? (host.startsWith('localhost') ? 'http' : 'https');
  return `${proto}://${host}`;
}

/** Emails a password-reset link. Always reports "sent" so emails can't be probed. */
export async function requestPasswordReset(formData: FormData) {
  if (isDemoMode()) redirect('/login');
  const email = String(formData.get('email') ?? '').trim();
  if (!email) redirect('/forgot-password?error=missing');

  const supabase = await createSupabaseServerClient();
  await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${await siteOrigin()}/auth/callback?next=/reset-password`,
  });
  redirect('/forgot-password?sent=1');
}

/** Sets a new password for the user who arrived from the reset email. */
export async function setNewPassword(formData: FormData) {
  if (isDemoMode()) redirect('/login');
  const password = String(formData.get('password') ?? '');
  const confirm = String(formData.get('confirm') ?? '');
  if (password.length < 8) redirect('/reset-password?error=short');
  if (password !== confirm) redirect('/reset-password?error=mismatch');

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login?error=link_expired');

  const { error } = await supabase.auth.updateUser({ password });
  if (error) redirect('/reset-password?error=failed');

  const { data: admin } = await supabase
    .from('platform_admins')
    .select('user_id')
    .eq('user_id', user.id)
    .maybeSingle();
  if (!admin) {
    await supabase.auth.signOut();
    redirect('/login?error=not_platform_admin');
  }
  redirect('/overview');
}

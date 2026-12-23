'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

import { createSupabaseServerClient } from '@/lib/supabase/server';

import { cleanTokenHash, linkTarget, linkType, passwordProblem, type LinkSource } from './confirmLink';

/** Set only by a password-reset link, so an open session alone can't change a password. */
const RESET_COOKIE = 'my-gi-reset';
const SOURCES: LinkSource[] = ['member-app', 'coach-app', 'web'];

export async function finishEmailLink(formData: FormData) {
  const tokenHash = cleanTokenHash(String(formData.get('token_hash') ?? ''));
  const type = linkType(String(formData.get('type') ?? ''));
  const to = String(formData.get('to') ?? '').slice(0, 1000);
  const { source, next } = linkTarget(to);
  const failed = `/auth/confirm?error=expired&type=${type}&to=${encodeURIComponent(to)}`;
  if (!tokenHash) redirect(failed);

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
  if (error) redirect(failed);

  if (type === 'recovery') {
    const jar = await cookies();
    jar.set(RESET_COOKIE, source, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/auth',
      maxAge: 15 * 60,
    });
    redirect('/auth/new-password');
  }
  if (source === 'member-app' || source === 'coach-app') {
    // They sign in inside the app; don't leave them signed in on this website.
    await supabase.auth.signOut({ scope: 'local' });
    redirect(`/auth/done?from=${source}&did=confirmed`);
  }
  redirect(next);
}

export async function resetSource(): Promise<LinkSource | null> {
  const value = (await cookies()).get(RESET_COOKIE)?.value;
  return SOURCES.find((item) => item === value) ?? null;
}

export async function saveNewPassword(formData: FormData) {
  const source = await resetSource();
  if (!source) redirect('/auth/confirm?error=expired&type=recovery');
  const password = String(formData.get('password') ?? '');
  const problem = passwordProblem(password, String(formData.get('again') ?? ''));
  if (problem) redirect(`/auth/new-password?error=${problem}`);

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    const kind = /different from the old/i.test(error.message)
      ? 'same'
      : /weak|pwned|should contain|at least/i.test(error.message)
        ? 'weak'
        : 'save';
    redirect(`/auth/new-password?error=${kind}`);
  }
  const jar = await cookies();
  jar.set(RESET_COOKIE, '', { path: '/auth', maxAge: 0 });
  await supabase.auth.signOut({ scope: 'local' });
  redirect(`/auth/done?from=${source}&did=password`);
}

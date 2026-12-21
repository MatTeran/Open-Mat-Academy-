'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

import { isDemoMode } from '@/lib/auth/permissions';
import { ACADEMY_COOKIE, SESSION_COOKIE } from '@/lib/auth/session';
import { siteOrigin } from '@/lib/gym-access/origin';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export async function demoSignIn() {
  if (!isDemoMode()) {
    redirect('/login');
  }
  const jar = await cookies();
  jar.set(SESSION_COOKIE, '1', {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
  });
  redirect('/command-center');
}

export async function demoSignOut() {
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
  jar.delete(ACADEMY_COOKIE);
  if (!isDemoMode()) {
    try {
      const supabase = await createSupabaseServerClient();
      await supabase.auth.signOut();
    } catch {
      // Already signed out or not configured.
    }
  }
  redirect('/login');
}

/** Email + password sign-in. */
export async function liveSignIn(formData: FormData) {
  const email = String(formData.get('email') ?? '').trim();
  const password = String(formData.get('password') ?? '');
  if (!email || !password) {
    redirect('/login?error=missing');
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    redirect(`/login?error=auth&email=${encodeURIComponent(email)}`);
  }
  redirect('/command-center');
}

/** "Email me a sign-in link" — no password to remember. */
export async function sendSignInLink(formData: FormData) {
  const email = String(formData.get('email') ?? '').trim();
  if (!email || !email.includes('@')) {
    redirect('/login?error=missing&mode=link');
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: {
      // Coach Web never creates accounts; gyms invite coaches first.
      shouldCreateUser: false,
      emailRedirectTo: `${await siteOrigin()}/auth/callback`,
    },
  });
  // Same message whether or not the email exists (don't reveal accounts).
  if (error && !/not found|signups not allowed/i.test(error.message)) {
    redirect(`/login?error=link_failed&mode=link&email=${encodeURIComponent(email)}`);
  }
  redirect(`/login?sent=1&email=${encodeURIComponent(email)}`);
}

/** Coaches with several gyms switch which one they're looking at. */
export async function switchAcademy(formData: FormData) {
  const academyId = String(formData.get('academyId') ?? '');
  const jar = await cookies();
  if (academyId) {
    jar.set(ACADEMY_COOKIE, academyId, { httpOnly: true, sameSite: 'lax', path: '/' });
  }
  redirect('/command-center');
}

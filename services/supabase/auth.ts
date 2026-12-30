import type { Session, User } from '@supabase/supabase-js';

import type {
  AgeAnswer,
  AuthCredentials,
  AuthSession,
  AuthUser,
  NewProfile,
} from '../../types';
import { getSupabaseClient } from './client';

export class AuthServiceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AuthServiceError';
  }
}

function requireClient() {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new AuthServiceError(
      'Supabase is not configured. Add EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY.',
    );
  }
  return supabase;
}

export function mapAuthUser(user: User | null | undefined): AuthUser | null {
  if (!user) {
    return null;
  }

  const fullName =
    typeof user.user_metadata?.full_name === 'string'
      ? user.user_metadata.full_name
      : null;

  const ageGroup = user.user_metadata?.age_group;

  return {
    id: user.id,
    email: user.email ?? '',
    fullName,
    ageGroup: ageGroup === 'adult' || ageGroup === 'teen' ? ageGroup : undefined,
  };
}

export function mapAuthSession(session: Session | null): AuthSession | null {
  if (!session) {
    return null;
  }

  return {
    accessToken: session.access_token,
    refreshToken: session.refresh_token,
    userId: session.user.id,
    expiresAt: session.expires_at ?? 0,
  };
}

export async function getSession(): Promise<{
  session: AuthSession | null;
  user: AuthUser | null;
}> {
  const supabase = requireClient();
  const { data, error } = await supabase.auth.getSession();

  if (error) {
    throw new AuthServiceError(error.message);
  }

  return {
    session: mapAuthSession(data.session),
    user: mapAuthUser(data.session?.user),
  };
}

export function onAuthStateChange(
  callback: (payload: {
    session: AuthSession | null;
    user: AuthUser | null;
  }) => void,
) {
  const supabase = requireClient();

  const {
    data: { subscription },
  } = supabase.auth.onAuthStateChange((_event, session) => {
    callback({
      session: mapAuthSession(session),
      user: mapAuthUser(session?.user),
    });
  });

  return () => {
    subscription.unsubscribe();
  };
}

export async function signInWithEmail({
  email,
  password,
}: AuthCredentials): Promise<{ session: AuthSession; user: AuthUser }> {
  const supabase = requireClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email: email.trim().toLowerCase(),
    password,
  });

  if (error || !data.session || !data.user) {
    throw new AuthServiceError(error?.message ?? 'Unable to sign in.');
  }

  return {
    session: mapAuthSession(data.session)!,
    user: mapAuthUser(data.user)!,
  };
}

/** The database reads these when someone joins a gym. */
function ageData(age: AgeAnswer) {
  return age.ageGroup === 'teen'
    ? { age_group: 'teen', parent_permission: age.parentPermission }
    : { age_group: 'adult' };
}

/** For accounts made before the age question existed. */
export async function saveAgeAnswer(age: AgeAnswer): Promise<AuthUser | null> {
  const { data, error } = await requireClient().auth.updateUser({ data: ageData(age) });
  if (error) {
    throw new AuthServiceError(error.message);
  }
  return mapAuthUser(data.user);
}

/** Tells the email template to send only the 6 numbers, no link. */
const CODE_EMAIL = 'openmat://code';

/**
 * Emails a 6-digit code. With `profile`, makes the account if there isn't one;
 * without it, says nothing about whether the account exists.
 */
export async function sendCode(email: string, profile?: NewProfile): Promise<void> {
  const { error } = await requireClient().auth.signInWithOtp({
    email: email.trim().toLowerCase(),
    options: {
      shouldCreateUser: Boolean(profile),
      emailRedirectTo: CODE_EMAIL,
      ...(profile ? { data: { full_name: profile.fullName.trim(), ...ageData(profile.age) } } : {}),
    },
  });
  // Signing in with an email we don't know: say nothing about who has an
  // account. The code screen offers to make one. Signing up, it's a real failure.
  if (!error || (!profile && /not found|signups not allowed/i.test(error.message))) {
    return;
  }
  // "You can only request this after 42 seconds": the last code is still good.
  if (/after \d+ second/i.test(error.message)) {
    return;
  }
  throw new AuthServiceError(
    /invalid|validate/i.test(error.message)
      ? 'That email doesn’t look right. Check it and try again.'
      : /rate|too many/i.test(error.message)
        ? 'Lots of people are signing in right now. Wait a few minutes, then try again.'
        : /failed to fetch|network/i.test(error.message)
          ? 'No connection. Check your internet and try again.'
          : 'We couldn’t send the code just now. Please try again.',
  );
}

export async function verifyCode(
  email: string,
  code: string,
  profile?: NewProfile,
): Promise<{ session: AuthSession; user: AuthUser }> {
  const supabase = requireClient();
  const { data, error } = await supabase.auth.verifyOtp({
    email: email.trim().toLowerCase(),
    token: code,
    type: 'email',
  });
  if (error || !data.session || !data.user) {
    throw new AuthServiceError(
      /failed to fetch|network/i.test(error?.message ?? '')
        ? 'No connection. Check your internet and try again.'
        : 'That code didn’t work. Use the newest email, or send a new code.',
    );
  }
  let user = mapAuthUser(data.user)!;
  // An older account that never got its name or age: use what they just typed.
  if (profile && (!user.fullName || !user.ageGroup)) {
    const updated = await supabase.auth.updateUser({
      data: {
        ...(user.fullName ? {} : { full_name: profile.fullName.trim() }),
        ...(user.ageGroup ? {} : ageData(profile.age)),
      },
    });
    user = mapAuthUser(updated.data.user) ?? user;
  }
  return { session: mapAuthSession(data.session)!, user };
}

export async function signOut(): Promise<void> {
  const supabase = requireClient();
  const { error } = await supabase.auth.signOut();
  if (error) {
    throw new AuthServiceError(error.message);
  }
}

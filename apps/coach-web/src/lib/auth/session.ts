import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

import { canCoachAtAcademy, resolveAcademySessionContext } from '@openmat/shared/auth/membership';
import type { AcademyMembership, AuthUser } from '@openmat/shared/types';

import { createSupabaseServerClient } from '@/lib/supabase/server';

import {
  canAccessCoachWeb,
  getDemoSession,
  isDemoMode,
  type CoachSession,
} from './permissions';

const SESSION_COOKIE = 'openmat-coach-web-session';
/** Which academy a coach with several gyms is looking at. */
export const ACADEMY_COOKIE = 'my-gi-coach-academy';

type MembershipRow = {
  id: string;
  academy_id: string;
  user_id: string;
  role: AcademyMembership['role'];
  status: string | null;
  created_at: string;
  academies: { name: string | null } | { name: string | null }[] | null;
};

function academyNameOf(row: MembershipRow): string {
  const academy = Array.isArray(row.academies) ? row.academies[0] : row.academies;
  return academy?.name ?? 'Your academy';
}

/** Live session from Supabase auth + active coach-tier academy memberships. */
async function getLiveCoachSession(): Promise<CoachSession | null> {
  let supabase;
  try {
    supabase = await createSupabaseServerClient();
  } catch {
    return null; // Supabase not configured: fail closed.
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return null;
  }

  const { data, error } = await supabase
    .from('academy_memberships')
    .select('id, academy_id, user_id, role, status, created_at, academies(name)')
    .eq('user_id', user.id);
  if (error || !data) {
    return null;
  }

  const rows = (data as MembershipRow[]).filter((row) => (row.status ?? 'active') === 'active');
  const memberships: AcademyMembership[] = rows.map((row) => ({
    id: row.id,
    academyId: row.academy_id,
    userId: row.user_id,
    role: row.role,
    createdAt: row.created_at,
  }));
  const academyNames = Object.fromEntries(rows.map((row) => [row.academy_id, academyNameOf(row)]));

  const coachAcademies = memberships.filter((m) => canCoachAtAcademy(memberships, m.academyId));
  if (coachAcademies.length === 0) {
    return null;
  }

  const jar = await cookies();
  const wanted = jar.get(ACADEMY_COOKIE)?.value;
  const preferredAcademyId = coachAcademies.some((m) => m.academyId === wanted)
    ? wanted
    : coachAcademies[0].academyId;

  const context = resolveAcademySessionContext({
    memberships,
    academyNames,
    preferredAcademyId,
  });
  if (!context.academyId || !canCoachAtAcademy(memberships, context.academyId)) {
    return null;
  }

  const metadata = (user.user_metadata ?? {}) as Record<string, unknown>;
  const authUser: AuthUser = {
    id: user.id,
    email: user.email ?? '',
    fullName: typeof metadata.full_name === 'string' ? metadata.full_name : null,
    role: context.membershipRole,
  };

  return {
    user: authUser,
    academyId: context.academyId,
    academyName: context.academyName,
    organizationId: context.organizationId,
    locationId: context.locationId,
    memberships,
    membershipRole: context.membershipRole,
    context,
  };
}

/** Signed in with Supabase, but not a coach anywhere (for a friendly message). */
export async function getSignedInNonCoachEmail(): Promise<string | null> {
  if (isDemoMode()) {
    return null;
  }
  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return null;
    }
    return (await getLiveCoachSession()) ? null : (user.email ?? 'this account');
  } catch {
    return null;
  }
}

/**
 * Server-side session resolver.
 * Demo mode uses a signed-in coach cookie; live mode uses Supabase auth and
 * the user's active coach-tier academy memberships.
 */
export async function getCoachSession(): Promise<CoachSession | null> {
  if (isDemoMode()) {
    const jar = await cookies();
    const flag = jar.get(SESSION_COOKIE)?.value;
    if (flag !== '1') {
      return null;
    }
    return getDemoSession();
  }

  return getLiveCoachSession();
}

export async function requireCoachSession(): Promise<CoachSession> {
  const session = await getCoachSession();
  if (!session || !canAccessCoachWeb(session.user)) {
    redirect('/login');
  }
  return session;
}

export function memberBlockedMessage(user: AuthUser | null): string {
  if (!user) {
    return 'Sign in with a coach, manager, or owner account.';
  }
  if (user.role === 'member') {
    return 'Member accounts cannot access the Coach Web Dashboard.';
  }
  return 'Your role is not authorized for Coach Web.';
}

export { SESSION_COOKIE };

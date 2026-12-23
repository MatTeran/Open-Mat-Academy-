import { canManageAcademy } from '@openmat/shared/auth/membership';

import { isDemoMode, type CoachSession } from '@/lib/auth/permissions';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export interface StaffMember {
  membershipId: string;
  name: string;
  email: string | null;
  role: string;
}
export interface StaffInvite {
  id: string;
  token: string;
  email: string;
  expiresAt: string;
}
export interface NewCoachInvite {
  token: string;
  email: string;
  gym: string;
  inviter: string | null;
}

/** Sample gym only. On globalThis because Next.js loads pages and actions separately. */
const store = globalThis as typeof globalThis & { __mygiDemoStaff?: { invites: StaffInvite[] } };
const demo = (store.__mygiDemoStaff ??= { invites: [] });

function assertManager(session: CoachSession) {
  if (!canManageAcademy(session.memberships, session.academyId)) {
    throw new Error('Only an owner or manager can do this.');
  }
}

export function roleLabel(role: string): string {
  return role === 'owner' ? 'Owner' : role === 'manager' || role === 'admin' ? 'Manager' : role === 'coach' ? 'Coach' : 'Staff';
}

export async function getStaff(session: CoachSession): Promise<{ staff: StaffMember[]; invites: StaffInvite[] }> {
  if (isDemoMode()) {
    return {
      staff: [
        { membershipId: 'demo-owner', name: session.user.fullName ?? 'Owner', email: session.user.email, role: 'owner' },
        { membershipId: 'demo-coach', name: 'Coach Silva', email: 'silva@example.com', role: 'coach' },
      ],
      invites: [...demo.invites],
    };
  }
  const supabase = await createSupabaseServerClient();
  const [staff, invites] = await Promise.all([
    supabase.rpc('list_academy_staff', { p_academy_id: session.academyId }),
    supabase
      .from('academy_invites')
      .select('id, token, email, expires_at')
      .eq('academy_id', session.academyId)
      .eq('role', 'coach')
      .is('used_at', null)
      .is('revoked_at', null)
      .gt('expires_at', new Date().toISOString())
      .order('created_at', { ascending: false }),
  ]);
  if (staff.error) throw new Error(staff.error.message);
  if (invites.error) throw new Error(invites.error.message);
  return {
    staff: (staff.data as { membership_id: string; full_name: string | null; email: string | null; role: string }[]).map(
      (row) => ({
        membershipId: row.membership_id,
        name: row.full_name ?? row.email ?? 'Coach',
        email: row.email,
        role: row.role,
      }),
    ),
    invites: (invites.data as { id: string; token: string; email: string | null; expires_at: string }[]).map((row) => ({
      id: row.id,
      token: row.token,
      email: row.email ?? '',
      expiresAt: row.expires_at,
    })),
  };
}

/** `message` is safe to show: it was written for people. */
export async function createCoachInvite(
  session: CoachSession,
  email: string,
): Promise<{ invite: NewCoachInvite } | { message: string }> {
  assertManager(session);
  if (isDemoMode()) {
    const token = crypto.randomUUID().replace(/-/g, '');
    demo.invites = [
      { id: token, token, email, expiresAt: new Date(Date.now() + 7 * 86_400_000).toISOString() },
      ...demo.invites.filter((item) => item.email !== email),
    ];
    return { invite: { token, email, gym: session.academyName, inviter: session.user.fullName ?? null } };
  }
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc('create_coach_invite', { p_academy_id: session.academyId, p_email: email });
  if (error) {
    return { message: error.code === 'P0001' ? error.message : 'We couldn’t make that invite just now. Please try again.' };
  }
  return { invite: data as NewCoachInvite };
}

export async function cancelCoachInvite(session: CoachSession, id: string): Promise<void> {
  assertManager(session);
  if (isDemoMode()) {
    demo.invites = demo.invites.filter((item) => item.id !== id);
    return;
  }
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from('academy_invites')
    .update({ revoked_at: new Date().toISOString() })
    .eq('id', id)
    .eq('academy_id', session.academyId)
    .eq('role', 'coach');
  if (error) throw new Error(error.message);
}

export async function removeCoach(session: CoachSession, membershipId: string): Promise<void> {
  assertManager(session);
  if (isDemoMode()) return;
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc('remove_academy_coach', { p_membership_id: membershipId });
  if (error) throw new Error(error.message);
}

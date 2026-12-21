import { canManageAcademy } from '@openmat/shared/auth/membership';

import { isDemoMode, type CoachSession } from '@/lib/auth/permissions';
import { createSupabaseServerClient } from '@/lib/supabase/server';

import {
  demoCreateInvite,
  demoNewCode,
  demoOverview,
  demoReview,
  demoSetApproval,
} from './demoStore';
import type { GymAccessOverview, PendingMember } from './types';

export function canManageGym(session: CoachSession): boolean {
  return canManageAcademy(session.memberships, session.academyId);
}

/** Display name for someone who joined: their name, else their email, else a placeholder. */
export function displayName(name: string | null | undefined, email: string | null | undefined): string {
  const trimmed = name?.trim();
  if (trimmed) return trimmed;
  if (email) return email;
  return 'New member';
}

export async function getGymAccess(session: CoachSession): Promise<GymAccessOverview> {
  const canManage = canManageGym(session);
  if (isDemoMode()) {
    return demoOverview(session.academyId, canManage);
  }

  const supabase = await createSupabaseServerClient();
  const [settings, pending, invites] = await Promise.all([
    supabase.rpc('academy_join_settings', { p_academy_id: session.academyId }),
    supabase.rpc('list_pending_academy_members', { p_academy_id: session.academyId }),
    supabase
      .from('academy_invites')
      .select('token, email, created_at, expires_at, used_at')
      .eq('academy_id', session.academyId)
      .is('revoked_at', null)
      .order('created_at', { ascending: false })
      .limit(10),
  ]);
  if (settings.error) {
    throw new Error(settings.error.message);
  }
  const row = (settings.data as Array<{ join_code: string; requires_approval: boolean }> | null)?.[0];

  return {
    joinCode: row?.join_code ?? '',
    requiresApproval: Boolean(row?.requires_approval),
    canManage,
    pending: (
      (pending.data ?? []) as Array<{
        membership_id: string;
        full_name: string | null;
        email: string | null;
        requested_at: string;
      }>
    ).map((p) => ({
      membershipId: p.membership_id,
      name: displayName(p.full_name, p.email),
      email: p.email,
      requestedAt: p.requested_at,
    })),
    invites: (
      (invites.data ?? []) as Array<{
        token: string;
        email: string | null;
        created_at: string;
        expires_at: string;
        used_at: string | null;
      }>
    ).map((i) => ({
      token: i.token,
      email: i.email,
      createdAt: i.created_at,
      expiresAt: i.expires_at,
      used: Boolean(i.used_at),
    })),
  };
}

export async function reviewMember(
  session: CoachSession,
  membershipId: string,
  approve: boolean,
): Promise<PendingMember | null> {
  if (isDemoMode()) {
    return demoReview(session.academyId, membershipId);
  }
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc('review_academy_member', {
    p_membership_id: membershipId,
    p_approve: approve,
  });
  if (error) throw new Error(error.message);
  return null;
}

export async function setApprovalRequired(session: CoachSession, required: boolean): Promise<void> {
  if (!canManageGym(session)) throw new Error('Only an owner or manager can change this.');
  if (isDemoMode()) {
    demoSetApproval(session.academyId, required);
    return;
  }
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc('set_academy_member_approval', {
    p_academy_id: session.academyId,
    p_required: required,
  });
  if (error) throw new Error(error.message);
}

export async function makeNewJoinCode(session: CoachSession): Promise<string> {
  if (!canManageGym(session)) throw new Error('Only an owner or manager can make a new code.');
  if (isDemoMode()) {
    return demoNewCode(session.academyId);
  }
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc('regenerate_academy_join_code', {
    p_academy_id: session.academyId,
  });
  if (error) throw new Error(error.message);
  return String(data);
}

export async function createInvite(session: CoachSession, email: string | null): Promise<string> {
  if (isDemoMode()) {
    return demoCreateInvite(session.academyId, email);
  }
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from('academy_invites')
    .insert({
      academy_id: session.academyId,
      email,
      role: 'member',
      created_by: session.user.id,
    })
    .select('token')
    .single();
  if (error) throw new Error(error.message);
  return (data as { token: string }).token;
}

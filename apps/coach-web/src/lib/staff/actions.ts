'use server';

import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

import { recordAudit, type AuditAction } from '@/lib/audit';
import { isDemoMode } from '@/lib/auth/permissions';
import { ACADEMY_COOKIE, requireCoachSession } from '@/lib/auth/session';
import { coachInviteHtml, coachInviteSubject, coachInviteText } from '@/lib/email/coachInvite';
import { sendEmail } from '@/lib/email/send';
import { siteOrigin } from '@/lib/gym-access/origin';
import { cleanLine } from '@/lib/gym-signup';
import { createSupabaseServerClient } from '@/lib/supabase/server';

import { cancelCoachInvite, createCoachInvite, removeCoach } from './service';

const PAGE = '/settings/staff';

async function audit(action: AuditAction, targetId: string, next: Record<string, unknown>) {
  const session = await requireCoachSession();
  await recordAudit({
    academyId: session.academyId,
    actorId: session.user.id,
    actorName: session.user.fullName ?? session.user.email,
    action,
    targetType: 'academy_staff',
    targetId,
    previous: null,
    next,
  });
}

export async function inviteCoachAction(formData: FormData) {
  const session = await requireCoachSession();
  const email = cleanLine(formData.get('email'), 200).toLowerCase();
  const result = await createCoachInvite(session, email);
  if ('message' in result) redirect(`${PAGE}?message=${encodeURIComponent(result.message)}`);

  const { invite } = result;
  const content = {
    gym: invite.gym,
    inviter: invite.inviter,
    link: `${await siteOrigin()}/coach-invite?token=${invite.token}`,
  };
  const sent = await sendEmail({
    to: invite.email,
    subject: coachInviteSubject(content),
    html: coachInviteHtml(content),
    text: coachInviteText(content),
  });
  await audit('staff.coach_invited', invite.token.slice(0, 8), { email: invite.email });
  revalidatePath(PAGE);
  redirect(`${PAGE}?${sent ? 'sent' : 'share'}=${encodeURIComponent(invite.email)}`);
}

export async function cancelInviteAction(formData: FormData) {
  const session = await requireCoachSession();
  const id = String(formData.get('id') ?? '');
  await cancelCoachInvite(session, id);
  await audit('staff.invite_cancelled', id.slice(0, 8), {});
  revalidatePath(PAGE);
  redirect(`${PAGE}?done=cancelled`);
}

export async function removeCoachAction(formData: FormData) {
  const session = await requireCoachSession();
  const membershipId = String(formData.get('membershipId') ?? '');
  await removeCoach(session, membershipId);
  await audit('staff.coach_removed', membershipId, {});
  revalidatePath(PAGE);
  redirect(`${PAGE}?done=removed`);
}

/** Invite page, signed out: email the invited address a link that creates the account. */
export async function startCoachJoin(formData: FormData) {
  const token = String(formData.get('token') ?? '').replace(/[^a-f0-9]/g, '').slice(0, 64);
  const name = cleanLine(formData.get('name'), 80);
  const page = `/coach-invite?token=${token}`;
  if (name.length < 2) redirect(`${page}&error=name`);
  if (isDemoMode()) redirect(`${page}&sent=1`);

  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.rpc('preview_coach_invite', { p_token: token });
  const email = (data as { email: string }[] | null)?.[0]?.email;
  if (!email) redirect(page);
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: {
      shouldCreateUser: true,
      data: { full_name: name, staff: true },
      emailRedirectTo: `${await siteOrigin()}/auth/callback?next=${encodeURIComponent(page)}`,
    },
  });
  if (error) redirect(`${page}&error=${/rate|too many|seconds/i.test(error.message) ? 'wait' : 'send'}`);
  redirect(`${page}&sent=1`);
}

/** Invite page, signed in: become a coach at that gym. */
export async function acceptCoachInvite(formData: FormData) {
  const token = String(formData.get('token') ?? '').replace(/[^a-f0-9]/g, '').slice(0, 64);
  if (isDemoMode()) redirect('/coach-invite/welcome');
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc('accept_coach_invite', { p_token: token });
  if (error) {
    const text = error.code === 'P0001' ? error.message : 'That didn’t work just now. Please try again.';
    redirect(`/coach-invite?token=${token}&message=${encodeURIComponent(text)}`);
  }
  (await cookies()).set(ACADEMY_COOKIE, String(data), { httpOnly: true, sameSite: 'lax', path: '/' });
  redirect('/coach-invite/welcome');
}

export async function switchEmail(formData: FormData) {
  const token = String(formData.get('token') ?? '').replace(/[^a-f0-9]/g, '').slice(0, 64);
  if (!isDemoMode()) {
    const supabase = await createSupabaseServerClient();
    await supabase.auth.signOut({ scope: 'local' });
  }
  redirect(`/coach-invite?token=${token}`);
}

'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';

import { recordAudit } from '@/lib/audit';
import { requireCoachSession } from '@/lib/auth/session';

import { siteOrigin } from './origin';

import {
  createInvite,
  makeNewJoinCode,
  reviewMember,
  setApprovalRequired,
} from './service';

const PAGE = '/members/add';

export async function approveMemberAction(formData: FormData) {
  const session = await requireCoachSession();
  const membershipId = String(formData.get('membershipId') ?? '');
  const name = String(formData.get('name') ?? 'Member');
  await reviewMember(session, membershipId, true);
  await recordAudit({
    academyId: session.academyId,
    actorId: session.user.id,
    actorName: session.user.fullName ?? session.user.email,
    action: 'member.approved',
    targetType: 'academy_membership',
    targetId: membershipId,
    previous: null,
    next: { name },
  });
  revalidatePath('/', 'layout');
  redirect(`${PAGE}?done=approved&name=${encodeURIComponent(name)}`);
}

export async function declineMemberAction(formData: FormData) {
  const session = await requireCoachSession();
  const membershipId = String(formData.get('membershipId') ?? '');
  const name = String(formData.get('name') ?? 'Member');
  await reviewMember(session, membershipId, false);
  await recordAudit({
    academyId: session.academyId,
    actorId: session.user.id,
    actorName: session.user.fullName ?? session.user.email,
    action: 'member.declined',
    targetType: 'academy_membership',
    targetId: membershipId,
    previous: null,
    next: { name },
  });
  revalidatePath('/', 'layout');
  redirect(`${PAGE}?done=declined&name=${encodeURIComponent(name)}`);
}

export async function setApprovalAction(formData: FormData) {
  const session = await requireCoachSession();
  const required = formData.get('required') === 'yes';
  await setApprovalRequired(session, required);
  await recordAudit({
    academyId: session.academyId,
    actorId: session.user.id,
    actorName: session.user.fullName ?? session.user.email,
    action: 'academy.member_approval_changed',
    targetType: 'academy',
    targetId: session.academyId,
    previous: null,
    next: { required },
  });
  revalidatePath(PAGE);
  redirect(`${PAGE}?done=${required ? 'approval_on' : 'approval_off'}#settings`);
}

export async function newCodeAction() {
  const session = await requireCoachSession();
  await makeNewJoinCode(session);
  await recordAudit({
    academyId: session.academyId,
    actorId: session.user.id,
    actorName: session.user.fullName ?? session.user.email,
    action: 'academy.join_code_rotated',
    targetType: 'academy',
    targetId: session.academyId,
    previous: null,
    next: {},
  });
  revalidatePath(PAGE);
  redirect(`${PAGE}?done=new_code#code`);
}

export async function createInviteAction(formData: FormData) {
  const session = await requireCoachSession();
  const raw = String(formData.get('email') ?? '').trim();
  const email = raw && raw.includes('@') ? raw : null;
  const token = await createInvite(session, email);
  await recordAudit({
    academyId: session.academyId,
    actorId: session.user.id,
    actorName: session.user.fullName ?? session.user.email,
    action: 'member.invite_created',
    targetType: 'academy_invite',
    targetId: token.slice(0, 8),
    previous: null,
    next: { email },
  });
  revalidatePath(PAGE);
  redirect(
    `${PAGE}?invite=${encodeURIComponent(token)}${
      email ? `&email=${encodeURIComponent(email)}` : ''
    }#invite`,
  );
}

'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';

import { requirePlatformSession } from '@/lib/auth/session';
import { isDemoMode } from '@/lib/auth/permissions';
import { friendlyError } from '@/lib/services/ops';
import { createSupabaseServerClient } from '@/lib/supabase/server';

function str(formData: FormData, key: string): string {
  return String(formData.get(key) ?? '').trim();
}

/** Writers are superadmin/ops. Support is read-only. */
async function writer() {
  const session = await requirePlatformSession();
  if (isDemoMode()) {
    throw new Error('Changes are disabled in demo mode.');
  }
  if (!session.canMutateTenants) {
    throw new Error('Your Command Center role is read-only.');
  }
  const supabase = await createSupabaseServerClient();
  return { session, supabase };
}

async function audit(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  session: Awaited<ReturnType<typeof requirePlatformSession>>,
  action: string,
  target: { type: string; id: string; academyId?: string | null },
  metadata: Record<string, unknown> = {},
) {
  await supabase.from('platform_audit_logs').insert({
    actor_user_id: session.user.id,
    actor_platform_role: session.platformRole,
    action,
    target_type: target.type,
    target_id: target.id,
    academy_id: target.academyId ?? null,
    metadata,
  });
}

function back(path: string, params: Record<string, string>): never {
  const q = new URLSearchParams(params).toString();
  redirect(`${path}${q ? `?${q}` : ''}`);
}

// ---------------------------------------------------------------------------
// Platform admins
// ---------------------------------------------------------------------------
export async function setPlatformAdminAction(formData: FormData) {
  const { supabase } = await writer();
  const email = str(formData, 'email');
  const role = str(formData, 'role') || 'support';
  if (!email) back('/platform-admins', { error: 'Enter an email address.' });
  const { data, error } = await supabase.rpc('platform_set_admin', { p_email: email, p_role: role });
  if (error) back('/platform-admins', { error: friendlyError(error.message) });
  if (data === 'no_account') {
    back('/platform-admins', {
      error: `${email} doesn't have a My Gi account yet. Ask them to sign up first (or add them in Supabase → Authentication → Users), then try again.`,
    });
  }
  revalidatePath('/platform-admins');
  back('/platform-admins', { ok: `${email} is now ${role}.` });
}

export async function removePlatformAdminAction(formData: FormData) {
  const { supabase } = await writer();
  const userId = str(formData, 'userId');
  const { error } = await supabase.rpc('platform_remove_admin', { p_user_id: userId });
  if (error) back('/platform-admins', { error: friendlyError(error.message) });
  revalidatePath('/platform-admins');
  back('/platform-admins', { ok: 'Removed.' });
}

// ---------------------------------------------------------------------------
// Plans & subscriptions
// ---------------------------------------------------------------------------
export async function updatePlanAction(formData: FormData) {
  const { supabase, session } = await writer();
  const id = str(formData, 'id');
  const priceText = str(formData, 'price').replace(/[$,]/g, '');
  const price = priceText === '' ? null : Math.round(Number(priceText) * 100);
  if (price != null && (!Number.isFinite(price) || price < 0)) {
    back('/plans', { error: 'Price must be a number like 99 or 99.00.' });
  }
  const isActive = formData.get('isActive') === 'on';
  const { error } = await supabase
    .from('platform_plans')
    .update({ monthly_price_cents: price, is_active: isActive, updated_at: new Date().toISOString() })
    .eq('id', id);
  if (error) back('/plans', { error: friendlyError(error.message) });
  await audit(supabase, session, 'plan.update', { type: 'plan', id }, { monthly_price_cents: price, is_active: isActive });
  revalidatePath('/plans');
  back('/plans', { ok: 'Plan saved.' });
}

export async function updateSubscriptionAction(formData: FormData) {
  const { supabase, session } = await writer();
  const academyId = str(formData, 'academyId');
  const planId = str(formData, 'planId');
  const status = str(formData, 'status');
  const extendDays = Number(str(formData, 'extendTrialDays') || '0');

  const { data: current } = await supabase
    .from('academy_subscriptions')
    .select('trial_ends_at')
    .eq('academy_id', academyId)
    .maybeSingle();

  const { data: plan } = await supabase
    .from('platform_plans')
    .select('monthly_price_cents, billing_interval')
    .eq('id', planId)
    .maybeSingle();

  const patch: Record<string, unknown> = {
    academy_id: academyId,
    plan_id: planId,
    status,
    billing_interval: plan?.billing_interval === 'none' ? null : plan?.billing_interval ?? 'monthly',
    mrr_cents: status === 'active' || status === 'trial' ? plan?.monthly_price_cents ?? null : 0,
    updated_at: new Date().toISOString(),
  };
  if (extendDays > 0) {
    const base = current?.trial_ends_at ? new Date(current.trial_ends_at) : new Date();
    const from = base.getTime() < Date.now() ? new Date() : base;
    patch.trial_ends_at = new Date(from.getTime() + extendDays * 86400000).toISOString();
  }
  const { error } = await supabase.from('academy_subscriptions').upsert(patch, { onConflict: 'academy_id' });
  if (error) back('/subscriptions', { error: friendlyError(error.message) });
  await audit(supabase, session, 'subscription.update', { type: 'academy', id: academyId, academyId }, { planId, status, extendDays });
  revalidatePath('/subscriptions');
  back('/subscriptions', { ok: 'Subscription updated.' });
}

// ---------------------------------------------------------------------------
// Support
// ---------------------------------------------------------------------------
export async function createSupportCaseAction(formData: FormData) {
  const { supabase, session } = await writer();
  const academyId = str(formData, 'academyId');
  const subject = str(formData, 'subject');
  const priority = str(formData, 'priority') || 'medium';
  const note = str(formData, 'note');
  if (!academyId || !subject) back('/support', { error: 'Pick a gym and write a short subject.' });
  const { data, error } = await supabase
    .from('academy_support_cases')
    .insert({ academy_id: academyId, subject, priority, status: 'open', assigned_platform_admin: session.user.id })
    .select('id')
    .single();
  if (error) back('/support', { error: friendlyError(error.message) });
  if (note) {
    await supabase.from('academy_support_notes').insert({
      academy_id: academyId,
      case_id: data!.id,
      author_user_id: session.user.id,
      body: note,
    });
  }
  await audit(supabase, session, 'support.create', { type: 'support_case', id: data!.id, academyId });
  revalidatePath('/support');
  back('/support', { case: data!.id, ok: 'Case opened.' });
}

export async function addSupportNoteAction(formData: FormData) {
  const { supabase, session } = await writer();
  const caseId = str(formData, 'caseId');
  const academyId = str(formData, 'academyId');
  const body = str(formData, 'body');
  const status = str(formData, 'status');
  if (body) {
    const { error } = await supabase.from('academy_support_notes').insert({
      academy_id: academyId,
      case_id: caseId,
      author_user_id: session.user.id,
      body,
    });
    if (error) back('/support', { case: caseId, error: friendlyError(error.message) });
  }
  if (status) {
    await supabase
      .from('academy_support_cases')
      .update({ status, updated_at: new Date().toISOString() })
      .eq('id', caseId);
  }
  await audit(supabase, session, 'support.update', { type: 'support_case', id: caseId, academyId }, { status: status || null });
  revalidatePath('/support');
  back('/support', { case: caseId, ok: 'Saved.' });
}

// ---------------------------------------------------------------------------
// Notifications
// ---------------------------------------------------------------------------
export async function createNotificationAction(formData: FormData) {
  const { supabase, session } = await writer();
  const title = str(formData, 'title');
  if (!title) back('/notifications', { error: 'Add a title.' });
  const academyId = str(formData, 'academyId') || null;
  const { error } = await supabase.from('platform_notifications').insert({
    title,
    body: str(formData, 'body') || null,
    severity: str(formData, 'severity') || 'info',
    academy_id: academyId,
  });
  if (error) back('/notifications', { error: friendlyError(error.message) });
  await audit(supabase, session, 'notification.create', { type: 'notification', id: title, academyId });
  revalidatePath('/notifications');
  back('/notifications', { ok: 'Notification added.' });
}

export async function markNotificationsReadAction(formData: FormData) {
  const { supabase } = await writer();
  const id = str(formData, 'id');
  const q = supabase.from('platform_notifications').update({ is_read: true });
  const { error } = id ? await q.eq('id', id) : await q.eq('is_read', false);
  if (error) back('/notifications', { error: friendlyError(error.message) });
  revalidatePath('/notifications');
  back('/notifications', {});
}

// ---------------------------------------------------------------------------
// Features
// ---------------------------------------------------------------------------
export async function setFeatureStateAction(formData: FormData) {
  const { supabase, session } = await writer();
  const id = str(formData, 'id');
  const state = str(formData, 'state');
  const { error } = await supabase
    .from('platform_features')
    .update({ global_state: state, updated_at: new Date().toISOString() })
    .eq('id', id);
  if (error) back('/features', { error: friendlyError(error.message) });
  await audit(supabase, session, 'feature.set_global', { type: 'feature', id }, { state });
  revalidatePath('/features');
  back('/features', { ok: 'Feature updated.' });
}

export async function setFeatureOverrideAction(formData: FormData) {
  const { supabase, session } = await writer();
  const featureId = str(formData, 'featureId');
  const academyId = str(formData, 'academyId');
  const mode = str(formData, 'mode'); // on | off | default
  if (!featureId || !academyId) back('/features', { error: 'Pick a feature and a gym.' });
  const { error } =
    mode === 'default'
      ? await supabase.from('academy_feature_overrides').delete().eq('feature_id', featureId).eq('academy_id', academyId)
      : await supabase
          .from('academy_feature_overrides')
          .upsert({ feature_id: featureId, academy_id: academyId, enabled: mode === 'on' }, { onConflict: 'academy_id,feature_id' });
  if (error) back('/features', { error: friendlyError(error.message) });
  await audit(supabase, session, 'feature.override', { type: 'feature', id: featureId, academyId }, { mode });
  revalidatePath('/features');
  back('/features', { ok: 'Override saved.' });
}

// ---------------------------------------------------------------------------
// Content (gym announcements)
// ---------------------------------------------------------------------------
export async function archiveAnnouncementAction(formData: FormData) {
  const { supabase, session } = await writer();
  const id = str(formData, 'id');
  const academyId = str(formData, 'academyId');
  const { error } = await supabase
    .from('announcements')
    .update({ status: 'archived', updated_at: new Date().toISOString() })
    .eq('id', id);
  if (error) back('/content', { error: friendlyError(error.message) });
  await audit(supabase, session, 'announcement.archive', { type: 'announcement', id, academyId });
  revalidatePath('/content');
  back('/content', { ok: 'Announcement archived. It no longer shows in the apps.' });
}

// ---------------------------------------------------------------------------
// Settings: change my password
// ---------------------------------------------------------------------------
export async function changeMyPasswordAction(formData: FormData) {
  await requirePlatformSession();
  if (isDemoMode()) back('/settings', { error: 'Disabled in demo mode.' });
  const password = String(formData.get('password') ?? '');
  const confirm = String(formData.get('confirm') ?? '');
  if (password.length < 8) back('/settings', { error: 'Use at least 8 characters.' });
  if (password !== confirm) back('/settings', { error: 'The two passwords don’t match.' });
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.updateUser({ password });
  if (error) back('/settings', { error: friendlyError(error.message) });
  back('/settings', { ok: 'Password changed.' });
}

// ---------------------------------------------------------------------------
// New gyms that signed themselves up
// ---------------------------------------------------------------------------
export async function reviewGymListingAction(formData: FormData) {
  const { session, supabase } = await writer();
  const academyId = str(formData, 'academyId');
  const approve = str(formData, 'decision') === 'approve';
  const { error } = await supabase.rpc('platform_review_gym_listing', {
    p_academy_id: academyId,
    p_approve: approve,
  });
  if (error) back('/onboarding', { error: friendlyError(error.message) });
  await audit(supabase, session, approve ? 'gym_listing_approved' : 'gym_listing_declined', {
    type: 'academy',
    id: academyId,
    academyId,
  });
  revalidatePath('/onboarding');
  back('/onboarding', { ok: approve ? 'Gym approved. It now shows in the app’s gym search.' : 'Gym kept out of search. Its join code still works.' });
}

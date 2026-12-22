import { isDemoMode } from '@/lib/auth/permissions';
import { createSupabaseServerClient } from '@/lib/supabase/server';

/** Live-data reads for Command Center pages. Demo mode returns empty data. */

export type UserMembership = {
  academy_id: string;
  academy_name: string;
  role: string;
  status: string;
  belt: string | null;
  stripes: number | null;
};

export type DirectoryUser = {
  id: string;
  email: string;
  fullName: string;
  createdAt: string;
  lastSignInAt: string | null;
  isSample: boolean;
  platformRole: string | null;
  memberships: UserMembership[];
};

export type DirectoryCoach = {
  id: string;
  userId: string;
  email: string;
  fullName: string;
  academyId: string;
  academyName: string;
  role: string;
  status: string;
  belt: string | null;
  stripes: number | null;
  classesNext30: number;
  classesLast30: number;
  isSample: boolean;
};

export type PlatformAdminRow = {
  id: string;
  email: string;
  fullName: string;
  role: string;
  createdAt: string;
  lastSignInAt: string | null;
};

export type SearchHit = { id: string; kind: string; title: string; subtitle: string; href: string };

export type AcademyStats = {
  id: string;
  name: string;
  status: string;
  createdAt: string;
  planId: string | null;
  subscriptionStatus: string | null;
  onboardingStatus: string | null;
  onboardingPercent: number | null;
  members: number;
  coaches: number;
  pending: number;
  classesLast30: number;
  classesNext30: number;
  checkinsLast30: number;
  checkinsPrev30: number;
  activeMembers30: number;
  lastCheckinAt: string | null;
};

export type DailyCheckins = { day: string; checkins: number; activeMembers: number };

export type Result<T> = { ok: true; data: T } | { ok: false; error: string };

async function rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<Result<T>> {
  if (isDemoMode()) return { ok: true, data: [] as unknown as T };
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc(fn, args);
  if (error) return { ok: false, error: friendlyError(error.message) };
  return { ok: true, data: (data ?? []) as T };
}

export function friendlyError(message: string): string {
  if (/could not find the function|does not exist/i.test(message)) {
    return 'This section needs the latest database update. Run the "Database: apply updates to LIVE" workflow.';
  }
  if (/not authorized|permission|42501/i.test(message)) {
    return 'Your Command Center role is not allowed to do this.';
  }
  return message;
}

const n = (v: unknown) => Number(v ?? 0);
const s = (v: unknown) => (v == null ? '' : String(v));
const sn = (v: unknown) => (v == null ? null : String(v));

export async function listUsers(): Promise<Result<DirectoryUser[]>> {
  const r = await rpc<Record<string, unknown>[]>('platform_list_users');
  if (!r.ok) return r;
  return {
    ok: true,
    data: r.data.map((row) => ({
      id: s(row.user_id),
      email: s(row.email),
      fullName: s(row.full_name),
      createdAt: s(row.created_at),
      lastSignInAt: sn(row.last_sign_in_at),
      isSample: Boolean(row.is_sample),
      platformRole: sn(row.platform_role),
      memberships: (row.memberships as UserMembership[]) ?? [],
    })),
  };
}

export async function listCoaches(): Promise<Result<DirectoryCoach[]>> {
  const r = await rpc<Record<string, unknown>[]>('platform_list_coaches');
  if (!r.ok) return r;
  return {
    ok: true,
    data: r.data.map((row) => ({
      id: s(row.membership_id),
      userId: s(row.user_id),
      email: s(row.email),
      fullName: s(row.full_name),
      academyId: s(row.academy_id),
      academyName: s(row.academy_name),
      role: s(row.role),
      status: s(row.status),
      belt: sn(row.belt),
      stripes: row.stripes == null ? null : n(row.stripes),
      classesNext30: n(row.classes_next_30),
      classesLast30: n(row.classes_last_30),
      isSample: Boolean(row.is_sample),
    })),
  };
}

export async function listPlatformAdmins(): Promise<Result<PlatformAdminRow[]>> {
  const r = await rpc<Record<string, unknown>[]>('platform_list_admins');
  if (!r.ok) return r;
  return {
    ok: true,
    data: r.data.map((row) => ({
      id: s(row.user_id),
      email: s(row.email),
      fullName: s(row.full_name),
      role: s(row.role),
      createdAt: s(row.created_at),
      lastSignInAt: sn(row.last_sign_in_at),
    })),
  };
}

export async function searchPlatform(query: string): Promise<Result<SearchHit[]>> {
  if (query.trim().length < 2) return { ok: true, data: [] };
  const r = await rpc<Record<string, unknown>[]>('platform_search', { p_query: query });
  if (!r.ok) return r;
  return {
    ok: true,
    data: r.data.map((row, i) => ({
      id: `${s(row.kind)}-${s(row.id)}-${i}`,
      kind: s(row.kind),
      title: s(row.title),
      subtitle: s(row.subtitle),
      href: s(row.href),
    })),
  };
}

export async function academyStats(): Promise<Result<AcademyStats[]>> {
  const r = await rpc<Record<string, unknown>[]>('platform_academy_stats');
  if (!r.ok) return r;
  return {
    ok: true,
    data: r.data.map((row) => ({
      id: s(row.academy_id),
      name: s(row.academy_name),
      status: s(row.status),
      createdAt: s(row.created_at),
      planId: sn(row.plan_id),
      subscriptionStatus: sn(row.subscription_status),
      onboardingStatus: sn(row.onboarding_status),
      onboardingPercent: row.onboarding_percent == null ? null : n(row.onboarding_percent),
      members: n(row.members),
      coaches: n(row.coaches),
      pending: n(row.pending),
      classesLast30: n(row.classes_last_30),
      classesNext30: n(row.classes_next_30),
      checkinsLast30: n(row.checkins_last_30),
      checkinsPrev30: n(row.checkins_prev_30),
      activeMembers30: n(row.active_members_30),
      lastCheckinAt: sn(row.last_checkin_at),
    })),
  };
}

export async function dailyCheckins(days = 30): Promise<Result<DailyCheckins[]>> {
  const r = await rpc<Record<string, unknown>[]>('platform_daily_checkins', { p_days: days });
  if (!r.ok) return r;
  return {
    ok: true,
    data: r.data.map((row) => ({
      day: s(row.day),
      checkins: n(row.checkins),
      activeMembers: n(row.active_members),
    })),
  };
}

export async function systemHealth(): Promise<Result<Record<string, unknown>>> {
  if (isDemoMode()) return { ok: true, data: {} };
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc('platform_system_health');
  if (error) return { ok: false, error: friendlyError(error.message) };
  return { ok: true, data: (data ?? {}) as Record<string, unknown> };
}

/** Generic table read for platform tables with platform-admin RLS. */
export async function readTable<T = Record<string, unknown>>(
  table: string,
  options: { select?: string; order?: string; ascending?: boolean; limit?: number } = {},
): Promise<Result<T[]>> {
  if (isDemoMode()) return { ok: true, data: [] };
  const supabase = await createSupabaseServerClient();
  let q = supabase.from(table).select(options.select ?? '*');
  if (options.order) q = q.order(options.order, { ascending: options.ascending ?? false });
  if (options.limit) q = q.limit(options.limit);
  const { data, error } = await q;
  if (error) return { ok: false, error: friendlyError(error.message) };
  return { ok: true, data: (data ?? []) as T[] };
}

// ---- Health score for an academy (0–100) and a plain-English label --------
export function academyHealth(a: AcademyStats): { score: number; label: 'healthy' | 'watch' | 'at_risk' } {
  let score = 0;
  const perMember = a.members > 0 ? a.checkinsLast30 / a.members : 0;
  score += Math.min(35, perMember * 7); // ~5 visits/member/month = full marks
  score += a.members > 0 ? Math.min(25, (a.activeMembers30 / a.members) * 25) : 0;
  score += Math.min(15, a.classesNext30 / 2); // schedule published ahead
  score += a.coaches > 0 ? 10 : 0;
  score += a.onboardingPercent != null ? (a.onboardingPercent / 100) * 10 : 0;
  score += a.checkinsPrev30 === 0 ? (a.checkinsLast30 > 0 ? 5 : 0) : a.checkinsLast30 >= a.checkinsPrev30 * 0.9 ? 5 : 0;
  const rounded = Math.round(Math.min(100, score));
  return { score: rounded, label: rounded >= 70 ? 'healthy' : rounded >= 40 ? 'watch' : 'at_risk' };
}

export function formatDate(value: string | null | undefined, withTime = false): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    ...(withTime ? { hour: 'numeric', minute: '2-digit' } : {}),
    timeZone: 'America/Los_Angeles',
  });
}

export function money(cents: number | null | undefined): string {
  if (cents == null) return '—';
  return `$${(cents / 100).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
}

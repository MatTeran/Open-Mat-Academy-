/**
 * Pure helpers that turn live Supabase rows into the shapes the Coach Web
 * pages already render. No server imports here, so they are unit-testable.
 */
import type {
  AcademyPulseMetric,
  BeltRank,
  BeltStripeCount,
  CoachMemberListItem,
  CoachMemberProfile,
  MemberDevelopmentRecord,
  MembershipStatus,
  PromotionHistoryEntry,
} from '@openmat/shared/types';

export const DEFAULT_TIME_ZONE = 'America/Los_Angeles';

const BELTS: readonly BeltRank[] = ['white', 'blue', 'purple', 'brown', 'black'];

/** Columns returned by public.coach_list_academy_members(p_academy_id). */
export interface AcademyMemberRow {
  user_id: string;
  full_name: string | null;
  email: string | null;
  role: string | null;
  membership_status: string | null;
  joined_at: string | null;
  belt: string | null;
  stripes: number | null;
  last_attended_at: string | null;
}

export function toBelt(value: unknown): BeltRank {
  return BELTS.includes(value as BeltRank) ? (value as BeltRank) : 'white';
}

export function toStripes(value: unknown): BeltStripeCount {
  const n = Math.trunc(Number(value));
  if (!Number.isFinite(n) || n < 0) {
    return 0;
  }
  return Math.min(4, n) as BeltStripeCount;
}

/** Academy membership status → the member status the UI knows. */
export function toMembershipStatus(value: string | null | undefined): MembershipStatus {
  switch ((value ?? 'active').toLowerCase()) {
    case 'active':
      return 'active';
    case 'paused':
    case 'suspended':
      return 'paused';
    case 'past_due':
      return 'past_due';
    default:
      return 'canceled';
  }
}

/** People still waiting for approval are not on the roster yet. */
export function isRosterRow(row: AcademyMemberRow): boolean {
  return (row.membership_status ?? 'active').toLowerCase() !== 'pending';
}

export function mapAcademyMemberRow(
  row: AcademyMemberRow,
  academyName: string,
): CoachMemberProfile {
  const email = row.email ?? '';
  const fullName = row.full_name?.trim() || email.split('@')[0] || 'Member';
  const belt = toBelt(row.belt);
  const stripes = toStripes(row.stripes);
  const joined = (row.joined_at ?? '').slice(0, 10);
  const lastAttended = row.last_attended_at ? row.last_attended_at.slice(0, 10) : null;

  return {
    id: String(row.user_id),
    fullName,
    email,
    phone: null,
    avatarUrl: null,
    belt,
    stripes,
    membershipPlan: 'unlimited',
    membershipStatus: toMembershipStatus(row.membership_status),
    academyName,
    journey: {
      belt,
      stripes,
      memberSince: joined || '—',
      totalClasses: 0,
      levelLabel: '',
      nextMilestone: '',
    },
    achievements: [],
    emergencyContact: null,
    waivers: [],
    coachNotes: [],
    competitionHistory: [],
    recentClasses: lastAttended
      ? [{ id: 'last-attended', title: 'Last class', date: lastAttended, status: 'present' }]
      : [],
    trainingStats: {
      classesThisMonth: 0,
      classesThisYear: 0,
      openMatsThisMonth: 0,
      attendanceRate: 0,
      currentStreakDays: 0,
      favoriteClassType: '',
    },
    isFirstTimer: false,
    createdAt: row.joined_at ?? '',
  };
}

export function toMemberListItem(profile: CoachMemberProfile): CoachMemberListItem {
  return {
    id: profile.id,
    fullName: profile.fullName,
    email: profile.email,
    avatarUrl: profile.avatarUrl,
    belt: profile.belt,
    stripes: profile.stripes,
    membershipStatus: profile.membershipStatus,
    lastAttendedAt: profile.recentClasses[0]?.date ?? null,
  };
}

/** Case-insensitive name / email search, sorted by name. */
export function filterMemberProfiles(
  profiles: CoachMemberProfile[],
  query?: string | null,
): CoachMemberProfile[] {
  const needle = query?.trim().toLowerCase() ?? '';
  return profiles
    .filter(
      (profile) =>
        !needle ||
        profile.fullName.toLowerCase().includes(needle) ||
        profile.email.toLowerCase().includes(needle),
    )
    .sort((a, b) => a.fullName.localeCompare(b.fullName));
}

export function mapDevelopmentRow(row: Record<string, unknown>): MemberDevelopmentRecord {
  return {
    id: String(row.id ?? ''),
    memberId: String(row.member_id),
    academyId: String(row.academy_id),
    belt: toBelt(row.belt),
    stripes: toStripes(row.stripes),
    promotionDate: (row.promotion_date as string | null) ?? null,
    promotedById: (row.promoted_by_id as string | null) ?? null,
    promotedByName: (row.promoted_by_name as string | null) ?? null,
    timeAtBeltStartedAt: String(row.time_at_belt_started_at ?? row.created_at ?? new Date().toISOString()),
    updatedAt: String(row.updated_at ?? new Date().toISOString()),
  };
}

/** A member with no belt record yet starts as a white belt, no stripes. */
export function defaultDevelopmentRecord(
  memberId: string,
  academyId: string,
  startedAt: string,
): MemberDevelopmentRecord {
  return {
    id: '',
    memberId,
    academyId,
    belt: 'white',
    stripes: 0,
    promotionDate: null,
    promotedById: null,
    promotedByName: null,
    timeAtBeltStartedAt: startedAt,
    updatedAt: startedAt,
  };
}

export function mapPromotionRow(row: Record<string, unknown>): PromotionHistoryEntry {
  return {
    id: String(row.id),
    memberId: String(row.member_id),
    type: row.type === 'belt' ? 'belt' : 'stripe',
    belt: toBelt(row.belt),
    stripe: toStripes(row.stripe),
    date: String(row.date),
    coachId: String(row.coach_id ?? ''),
    coachName: String(row.coach_name ?? 'Coach'),
    notes: (row.notes as string | null) ?? null,
    academyId: String(row.academy_id),
    createdAt: String(row.created_at ?? ''),
  };
}

/** Today's date (YYYY-MM-DD) as the gym's wall clock sees it. */
export function todayInTimeZone(timeZone: string | null | undefined, now = new Date()): string {
  const format = (zone: string) =>
    new Intl.DateTimeFormat('en-CA', {
      timeZone: zone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now);
  try {
    return format(timeZone || DEFAULT_TIME_ZONE);
  } catch {
    return format(DEFAULT_TIME_ZONE);
  }
}

/** Shift a YYYY-MM-DD date by whole days. */
export function addDaysISO(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T12:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export interface LivePulseInput {
  classesToday: number;
  checkedInToday: number;
  reservedToday: number;
  activeMembers: number;
}

/** Real, cheap figures for the Command Center pulse row. */
export function buildLivePulse(input: LivePulseInput): AcademyPulseMetric[] {
  return [
    {
      id: 'classes-today',
      label: "Today's classes",
      value: String(input.classesToday),
      icon: 'calendar',
      tint: '#38BDF8',
    },
    {
      id: 'checked-in-today',
      label: 'Checked in today',
      value: String(input.checkedInToday),
      icon: 'checkmark-done',
      tint: '#22C55E',
    },
    {
      id: 'reserved-today',
      label: 'Reserved today',
      value: String(input.reservedToday),
      icon: 'bookmark',
      tint: '#F59E0B',
    },
    {
      id: 'active-members',
      label: 'Active members',
      value: String(input.activeMembers),
      icon: 'people',
      tint: '#A78BFA',
    },
  ];
}

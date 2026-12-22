import {
  formatTimeAtBelt,
  getSupabaseClient,
  type AcademyRoleAssignment,
  type AcademyRoleKey,
  type BeltRank,
  type BeltStripeCount,
  type CoachMemberListItem,
  type CoachMemberProfile,
  type CoachNotesRepository,
  type CompetitionProfile,
  type MemberDevelopmentAuthor,
  type MemberDevelopmentBundle,
  type MemberDevelopmentRecord,
  type MemberDevelopmentRepository,
  type PromotionHistoryEntry,
} from '@openmat/shared';

/**
 * Live academy data for the Coach app. Every query is limited by row-level
 * security to academies where the signed-in user is an active coach.
 */

const COACH_ROLES = ['owner', 'manager', 'coach', 'staff', 'admin'];
const BELTS: BeltRank[] = ['white', 'blue', 'purple', 'brown', 'black'];

export interface CoachAcademy {
  academyId: string;
  academyName: string;
  role: string;
}

function client() {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase is not configured.');
  }
  return supabase;
}

function friendly(error: { message?: string; code?: string } | null, fallback: string): Error {
  const message = error?.message ?? '';
  if (error?.code === 'PGRST202' || error?.code === '42883') {
    return new Error('This needs a database update before it works. Ask your platform admin.');
  }
  if (/failed to fetch|network|timed out/i.test(message)) {
    return new Error('No connection. Check your internet and try again.');
  }
  if (/row-level security|permission denied/i.test(message)) {
    return new Error('You do not have permission to do that at this academy.');
  }
  return new Error(message || fallback);
}

function toBelt(value: unknown): BeltRank {
  return (BELTS as string[]).includes(String(value)) ? (value as BeltRank) : 'white';
}

function toStripes(value: unknown): BeltStripeCount {
  const n = Math.max(0, Math.min(4, Math.round(Number(value ?? 0))));
  return n as BeltStripeCount;
}

/** Local calendar date as YYYY-MM-DD (not UTC). */
export function localDateKey(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(
    date.getDate(),
  ).padStart(2, '0')}`;
}

/** Academies where this account can coach (active memberships only). */
export async function fetchCoachAcademies(): Promise<CoachAcademy[]> {
  const { data, error } = await client().rpc('my_academy_memberships');
  if (error) {
    throw friendly(error, 'Could not load your academies.');
  }
  return ((data ?? []) as Array<{
    academy_id: string;
    academy_name: string;
    role: string;
    membership_status: string;
  }>)
    .filter((row) => row.membership_status === 'active' && COACH_ROLES.includes(row.role))
    .map((row) => ({
      academyId: row.academy_id,
      academyName: row.academy_name,
      role: row.role,
    }));
}

export async function fetchAcademyMembers(academyId: string): Promise<CoachMemberListItem[]> {
  const { data, error } = await client().rpc('coach_list_academy_members', {
    p_academy_id: academyId,
  });
  if (error) {
    throw friendly(error, 'Could not load members.');
  }
  return ((data ?? []) as Array<{
    user_id: string;
    full_name: string | null;
    email: string | null;
    membership_status: string;
    belt: string | null;
    stripes: number | null;
    last_attended_at: string | null;
  }>).map((row) => ({
    id: row.user_id,
    fullName: row.full_name || row.email || 'Member',
    email: row.email ?? '',
    avatarUrl: null,
    belt: toBelt(row.belt),
    stripes: toStripes(row.stripes),
    // Pending members are waiting for approval.
    membershipStatus: row.membership_status === 'active' ? 'active' : 'paused',
    lastAttendedAt: row.last_attended_at,
  }));
}

/** Build the profile the member detail screen expects from live rows. */
export async function fetchLiveMemberProfile(
  member: CoachMemberListItem,
  academyName: string,
): Promise<CoachMemberProfile> {
  const { data } = await client()
    .from('attendance')
    .select('id,status,checked_in_at,created_at,class:coach_classes(title,date,is_open_mat)')
    .eq('member_id', member.id)
    .in('status', ['present', 'late', 'walk_in'])
    .order('created_at', { ascending: false })
    .limit(200);
  const visits = ((data ?? []) as unknown[]).map((row) => {
    const value = row as {
      id: string;
      status: string;
      created_at: string;
      class: { title: string; date: string; is_open_mat: boolean } | Array<{
        title: string;
        date: string;
        is_open_mat: boolean;
      }> | null;
    };
    const cls = Array.isArray(value.class) ? value.class[0] : value.class;
    return {
      id: value.id,
      status: value.status,
      title: cls?.title ?? 'Class',
      date: cls?.date ?? value.created_at.slice(0, 10),
      isOpenMat: Boolean(cls?.is_open_mat),
    };
  });
  visits.sort((a, b) => b.date.localeCompare(a.date));
  const month = localDateKey().slice(0, 7);
  const year = month.slice(0, 4);
  const thisMonth = visits.filter((visit) => visit.date.startsWith(month));
  return {
    id: member.id,
    fullName: member.fullName,
    email: member.email,
    phone: null,
    avatarUrl: null,
    belt: member.belt,
    stripes: member.stripes,
    membershipPlan: 'unlimited',
    membershipStatus: member.membershipStatus,
    academyName,
    journey: {
      belt: member.belt,
      stripes: member.stripes,
      memberSince: '',
      totalClasses: visits.length,
      levelLabel: `${visits.length} classes`,
      nextMilestone: '',
    },
    achievements: [],
    emergencyContact: null,
    waivers: [],
    coachNotes: [],
    competitionHistory: [],
    recentClasses: visits.slice(0, 8).map((visit) => ({
      id: visit.id,
      title: visit.title,
      date: visit.date,
      status: visit.status,
    })),
    trainingStats: {
      classesThisMonth: thisMonth.length,
      classesThisYear: visits.filter((visit) => visit.date.startsWith(year)).length,
      openMatsThisMonth: thisMonth.filter((visit) => visit.isOpenMat).length,
      attendanceRate: 0,
      currentStreakDays: 0,
      favoriteClassType: '',
    },
    isFirstTimer: visits.length <= 1,
    createdAt: '',
  };
}

// ---------------------------------------------------------------------------
// Belts, promotions, competition profile, academy roles
// ---------------------------------------------------------------------------

function mapDevelopment(row: Record<string, unknown>): MemberDevelopmentRecord {
  return {
    id: String(row.id),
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

function mapPromotion(row: Record<string, unknown>): PromotionHistoryEntry {
  return {
    id: String(row.id),
    memberId: String(row.member_id),
    type: row.type === 'belt' ? 'belt' : 'stripe',
    belt: toBelt(row.belt),
    stripe: toStripes(row.stripe),
    date: String(row.date),
    coachId: String(row.coach_id),
    coachName: String(row.coach_name ?? ''),
    notes: (row.notes as string | null) ?? null,
    academyId: String(row.academy_id),
    createdAt: String(row.created_at),
  };
}

function mapCompetition(row: Record<string, unknown>): CompetitionProfile {
  return {
    id: String(row.id),
    memberId: String(row.member_id),
    preferredRuleSet: row.preferred_rule_set as CompetitionProfile['preferredRuleSet'],
    division: row.division as CompetitionProfile['division'],
    weightClass: String(row.weight_class ?? ''),
    preferredWeightKg:
      row.preferred_weight_kg === null || row.preferred_weight_kg === undefined
        ? null
        : Number(row.preferred_weight_kg),
    teamStatus: row.team_status as CompetitionProfile['teamStatus'],
    experience: row.experience as CompetitionProfile['experience'],
    eligibilityNotes: (row.eligibility_notes as string | null) ?? null,
    updatedAt: String(row.updated_at),
  };
}

function mapRole(row: Record<string, unknown>): AcademyRoleAssignment {
  return {
    id: String(row.id),
    memberId: String(row.member_id),
    role: row.role as AcademyRoleKey,
    academyId: String(row.academy_id),
    assignedAt: String(row.assigned_at),
    assignedById: String(row.assigned_by_id),
    assignedByName: String(row.assigned_by_name ?? ''),
  };
}

export function createLiveMemberDevelopmentRepository(
  academyId: string,
  notesRepo: CoachNotesRepository,
): MemberDevelopmentRepository {
  const load = async (memberId: string): Promise<MemberDevelopmentBundle> => {
    const supabase = client();
    const [dev, history, competition, roles, visits, notes] = await Promise.all([
      supabase
        .from('member_development')
        .select('*')
        .eq('member_id', memberId)
        .eq('academy_id', academyId)
        .maybeSingle(),
      supabase
        .from('promotion_history')
        .select('*')
        .eq('member_id', memberId)
        .eq('academy_id', academyId)
        .order('date', { ascending: false })
        .order('created_at', { ascending: false }),
      supabase.from('competition_profiles').select('*').eq('member_id', memberId).maybeSingle(),
      supabase
        .from('academy_roles')
        .select('*')
        .eq('member_id', memberId)
        .eq('academy_id', academyId),
      supabase
        .from('attendance')
        .select('id', { count: 'exact', head: true })
        .eq('member_id', memberId)
        .in('status', ['present', 'late', 'walk_in']),
      notesRepo.listByMember(memberId, undefined, academyId),
    ]);
    if (dev.error) {
      throw friendly(dev.error, 'Could not load belt record.');
    }
    if (history.error) {
      throw friendly(history.error, 'Could not load promotions.');
    }
    const now = new Date().toISOString();
    // No record yet: start everyone at white belt until a coach records otherwise.
    const development: MemberDevelopmentRecord = dev.data
      ? mapDevelopment(dev.data as Record<string, unknown>)
      : {
          id: '',
          memberId,
          academyId,
          belt: 'white',
          stripes: 0,
          promotionDate: null,
          promotedById: null,
          promotedByName: null,
          timeAtBeltStartedAt: now,
          updatedAt: now,
        };
    return {
      development,
      history: ((history.data ?? []) as Record<string, unknown>[]).map(mapPromotion),
      competition: competition.data
        ? mapCompetition(competition.data as Record<string, unknown>)
        : null,
      roles: ((roles.data ?? []) as Record<string, unknown>[]).map(mapRole),
      notes,
      summary: {
        belt: development.belt,
        stripes: development.stripes,
        classesAttended: visits.count ?? 0,
        attendancePercent: 0,
        currentStreakDays: 0,
        weeklyGoal: 3,
        weeklyGoalProgress: 0,
        achievementsCount: 0,
        competitionMedals: 0,
        academyJoinDate: development.timeAtBeltStartedAt.slice(0, 10),
        timeAtCurrentBeltLabel: formatTimeAtBelt(development.timeAtBeltStartedAt),
      },
    };
  };

  const record = async (
    memberId: string,
    entry: {
      type: 'stripe' | 'belt';
      belt: BeltRank;
      stripes: BeltStripeCount;
      date: string;
      notes?: string | null;
      timeAtBeltStartedAt?: string;
    },
    author: MemberDevelopmentAuthor,
  ) => {
    const supabase = client();
    const history = await supabase.from('promotion_history').insert({
      member_id: memberId,
      academy_id: academyId,
      type: entry.type,
      belt: entry.belt,
      stripe: entry.stripes,
      date: entry.date,
      coach_id: author.id,
      coach_name: author.name,
      notes: entry.notes?.trim() || null,
    });
    if (history.error) {
      throw friendly(history.error, 'Could not save the promotion.');
    }
    const payload: Record<string, unknown> = {
      member_id: memberId,
      academy_id: academyId,
      belt: entry.belt,
      stripes: entry.stripes,
      promotion_date: entry.date,
      promoted_by_id: author.id,
      promoted_by_name: author.name,
      updated_at: new Date().toISOString(),
    };
    if (entry.timeAtBeltStartedAt) {
      payload.time_at_belt_started_at = entry.timeAtBeltStartedAt;
    }
    const dev = await supabase
      .from('member_development')
      .upsert(payload, { onConflict: 'member_id,academy_id' });
    if (dev.error) {
      throw friendly(dev.error, 'Could not update the belt record.');
    }
    return load(memberId);
  };

  return {
    getByMemberId: (memberId) => load(memberId),

    async addStripe(input, author) {
      const current = await load(input.memberId);
      if (current.development.stripes !== input.fromStripe) {
        throw new Error('Stripes changed since you opened this. Go back and try again.');
      }
      if (input.toStripe <= input.fromStripe || input.toStripe > 4) {
        throw new Error('Pick a higher stripe (up to 4).');
      }
      return record(
        input.memberId,
        {
          type: 'stripe',
          belt: current.development.belt,
          stripes: input.toStripe,
          date: input.date,
          notes: input.notes,
          // A record created by this stripe keeps today as the belt start.
          timeAtBeltStartedAt: current.development.id
            ? undefined
            : `${input.date}T12:00:00.000Z`,
        },
        { ...author, academyId },
      );
    },

    async promoteBelt(input, author) {
      const current = await load(input.memberId);
      if (current.development.belt !== input.fromBelt) {
        throw new Error('Belt changed since you opened this. Go back and try again.');
      }
      if (input.toBelt === input.fromBelt) {
        throw new Error('Pick a different belt.');
      }
      return record(
        input.memberId,
        {
          type: 'belt',
          belt: input.toBelt,
          stripes: 0,
          date: input.date,
          notes: input.notes,
          timeAtBeltStartedAt: `${input.date}T12:00:00.000Z`,
        },
        { ...author, academyId },
      );
    },

    async updateCompetitionProfile(input) {
      const { data, error } = await client()
        .from('competition_profiles')
        .upsert(
          {
            member_id: input.memberId,
            preferred_rule_set: input.preferredRuleSet,
            division: input.division,
            weight_class: input.weightClass.trim(),
            preferred_weight_kg: input.preferredWeightKg,
            team_status: input.teamStatus,
            experience: input.experience,
            eligibility_notes: input.eligibilityNotes?.trim() || null,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'member_id' },
        )
        .select('*')
        .single();
      if (error) {
        throw friendly(error, 'Could not save the competition profile.');
      }
      return mapCompetition(data as Record<string, unknown>);
    },

    async setAcademyRoles(input, author) {
      const supabase = client();
      const removed = await supabase
        .from('academy_roles')
        .delete()
        .eq('member_id', input.memberId)
        .eq('academy_id', academyId);
      if (removed.error) {
        throw friendly(removed.error, 'Could not update roles.');
      }
      const unique = Array.from(new Set(input.roles));
      if (unique.length === 0) {
        return [];
      }
      const { data, error } = await supabase
        .from('academy_roles')
        .insert(
          unique.map((role) => ({
            member_id: input.memberId,
            academy_id: academyId,
            role,
            assigned_by_id: author.id,
            assigned_by_name: author.name,
          })),
        )
        .select('*');
      if (error) {
        throw friendly(error, 'Could not update roles.');
      }
      return ((data ?? []) as Record<string, unknown>[]).map(mapRole);
    },
  };
}

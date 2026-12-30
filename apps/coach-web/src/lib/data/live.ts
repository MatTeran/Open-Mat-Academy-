/**
 * Live (Supabase) repositories for Coach Web.
 *
 * Every repository here is built per request around the signed-in coach's
 * cookie-authenticated Supabase client, and every list is scoped to the
 * coach's current academy. Row-level security is still the real gate; the
 * academy checks here just keep pages from showing another gym's rows.
 */
import type {
  AnnouncementsRepository,
  ClassesRepository,
  CoachNotesRepository,
  MemberDevelopmentRepository,
  MembersRepository,
} from '@openmat/shared/services';
import {
  formatTimeAtBelt,
  type CoachMemberProfile,
  type MemberDevelopmentBundle,
  type MemberDevelopmentRecord,
} from '@openmat/shared/types';

import type { createSupabaseServerClient } from '@/lib/supabase/server';

import {
  DEFAULT_TIME_ZONE,
  defaultDevelopmentRecord,
  filterMemberProfiles,
  isRosterRow,
  mapAcademyMemberRow,
  mapDevelopmentRow,
  mapPromotionRow,
  toMemberListItem,
  type AcademyMemberRow,
} from './live-mapping';

export type ServerSupabase = Awaited<ReturnType<typeof createSupabaseServerClient>>;

const ATTENDED = ['present', 'late', 'walk_in', 'visitor'];

/** The gym's time zone: its location, else its primary location, else LA. */
export async function loadAcademyTimeZone(
  supabase: ServerSupabase,
  academyId: string,
  locationId: string | null,
): Promise<string> {
  try {
    let id = locationId;
    if (!id) {
      const { data } = await supabase
        .from('academies')
        .select('primary_location_id')
        .eq('id', academyId)
        .maybeSingle();
      id = (data?.primary_location_id as string | null | undefined) ?? null;
    }
    let query = supabase.from('locations').select('timezone').eq('academy_id', academyId);
    query = id ? query.eq('id', id) : query.eq('is_active', true);
    const { data } = await query.limit(1).maybeSingle();
    const zone = (data?.timezone as string | null | undefined) ?? null;
    return zone || DEFAULT_TIME_ZONE;
  } catch {
    return DEFAULT_TIME_ZONE;
  }
}

/** Classes repository that only ever sees this academy's classes. */
export function scopeClassesToAcademy(
  inner: ClassesRepository,
  academyId: string,
): ClassesRepository {
  const getById = async (id: string) => {
    const item = await inner.getById(id);
    return item && item.academyId === academyId ? item : null;
  };
  return {
    list: async (params) =>
      (await inner.list({ ...params, academyId })).filter((item) => item.academyId === academyId),
    getById,
    create: (input, meta) => inner.create(input, { ...meta, academyId }),
    async update(id, input) {
      return (await getById(id)) ? inner.update(id, input) : null;
    },
    async cancel(id) {
      return (await getById(id)) ? inner.cancel(id) : null;
    },
    async duplicate(id, date) {
      return (await getById(id)) ? inner.duplicate(id, date) : null;
    },
    createWeekly: (input, days, meta) => inner.createWeekly(input, days, { ...meta, academyId }),
    async updateFrom(id, input) {
      if (await getById(id)) await inner.updateFrom(id, input);
    },
    async stopFrom(id) {
      if (await getById(id)) await inner.stopFrom(id);
    },
    keepGoing: () => inner.keepGoing(academyId),
  };
}

/** Announcements repository that only ever sees this academy's posts. */
export function scopeAnnouncementsToAcademy(
  inner: AnnouncementsRepository,
  academyId: string,
): AnnouncementsRepository {
  const getById = async (id: string) => {
    const item = await inner.getById(id);
    return item && item.academyId === academyId ? item : null;
  };
  return {
    list: async () =>
      (await inner.list(academyId)).filter((item) => item.academyId === academyId),
    getById,
    create: (input, author) => inner.create(input, { ...author, academyId }),
    async update(id, input) {
      return (await getById(id)) ? inner.update(id, input) : null;
    },
    async publish(id) {
      return (await getById(id)) ? inner.publish(id) : null;
    },
  };
}

/** Members of this academy, from coach_list_academy_members (coaches only). */
export function createLiveMembersRepository(
  supabase: ServerSupabase,
  academyId: string,
  academyName: string,
): MembersRepository {
  let roster: Promise<CoachMemberProfile[]> | null = null;

  const loadRoster = () => {
    if (!roster) {
      roster = (async () => {
        const { data, error } = await supabase.rpc('coach_list_academy_members', {
          p_academy_id: academyId,
        });
        if (error) {
          throw new Error(`Could not load members: ${error.message}`);
        }
        return ((data ?? []) as AcademyMemberRow[])
          .filter(isRosterRow)
          .map((row) => mapAcademyMemberRow(row, academyName));
      })();
    }
    return roster;
  };

  return {
    async list(query) {
      return filterMemberProfiles(await loadRoster(), query).map(toMemberListItem);
    },
    async search(query) {
      return filterMemberProfiles(await loadRoster(), query).map(toMemberListItem);
    },
    async getById(id) {
      const profile = (await loadRoster()).find((item) => item.id === id);
      if (!profile) {
        return null;
      }
      // Real attendance for this one member at this academy.
      const { data, count, error } = await supabase
        .from('attendance')
        .select('id, status, checked_in_at, created_at, coach_classes!inner(id, title, date, academy_id)', {
          count: 'exact',
        })
        .eq('member_id', id)
        .eq('coach_classes.academy_id', academyId)
        .in('status', ATTENDED)
        .order('created_at', { ascending: false })
        .limit(10);
      if (error) {
        return profile;
      }
      const recentClasses = (data ?? []).map((row) => {
        const raw = (row as Record<string, unknown>).coach_classes;
        const cls = (Array.isArray(raw) ? raw[0] : raw) as Record<string, unknown> | null;
        return {
          id: String(cls?.id ?? row.id),
          title: String(cls?.title ?? 'Class'),
          date: String(cls?.date ?? String(row.created_at ?? '').slice(0, 10)),
          status: String(row.status),
        };
      });
      const total = count ?? recentClasses.length;
      return {
        ...profile,
        recentClasses: recentClasses.length > 0 ? recentClasses : profile.recentClasses,
        journey: { ...profile.journey, totalClasses: total },
        trainingStats: { ...profile.trainingStats, classesThisYear: total },
      };
    },
  };
}

/**
 * Belts, stripes and promotion history from member_development and
 * promotion_history. Competition profiles and academy roles are not on the
 * web yet, so they come back empty.
 */
export function createLiveMemberDevelopmentRepository(
  supabase: ServerSupabase,
  academyId: string,
  notesRepo: CoachNotesRepository,
): MemberDevelopmentRepository {
  const readRecord = async (memberId: string): Promise<MemberDevelopmentRecord | null> => {
    const { data, error } = await supabase
      .from('member_development')
      .select('*')
      .eq('member_id', memberId)
      .eq('academy_id', academyId)
      .maybeSingle();
    if (error) {
      throw new Error(`Could not load belt record: ${error.message}`);
    }
    return data ? mapDevelopmentRow(data as Record<string, unknown>) : null;
  };

  const loadBundle = async (memberId: string): Promise<MemberDevelopmentBundle> => {
    const development =
      (await readRecord(memberId)) ??
      defaultDevelopmentRecord(memberId, academyId, new Date().toISOString());
    const [historyResult, notes] = await Promise.all([
      supabase
        .from('promotion_history')
        .select('*')
        .eq('member_id', memberId)
        .eq('academy_id', academyId)
        .order('date', { ascending: false })
        .order('created_at', { ascending: false }),
      notesRepo.listByMember(memberId, undefined, academyId).catch(() => []),
    ]);
    const history = (historyResult.data ?? []).map((row) =>
      mapPromotionRow(row as Record<string, unknown>),
    );
    return {
      development,
      history,
      competition: null,
      roles: [],
      notes,
      summary: {
        belt: development.belt,
        stripes: development.stripes,
        classesAttended: 0,
        attendancePercent: 0,
        currentStreakDays: 0,
        weeklyGoal: 3,
        weeklyGoalProgress: 0,
        achievementsCount: 0,
        competitionMedals: 0,
        academyJoinDate: development.timeAtBeltStartedAt.slice(0, 10),
        timeAtCurrentBeltLabel: development.id
          ? formatTimeAtBelt(development.timeAtBeltStartedAt)
          : '—',
      },
    };
  };

  const saveRecord = async (
    memberId: string,
    patch: Record<string, unknown>,
  ) => {
    const { error } = await supabase.from('member_development').upsert(
      {
        member_id: memberId,
        academy_id: academyId,
        updated_at: new Date().toISOString(),
        ...patch,
      },
      { onConflict: 'member_id,academy_id' },
    );
    if (error) {
      throw new Error(`Could not save the belt record: ${error.message}`);
    }
  };

  const addHistory = async (row: Record<string, unknown>) => {
    const { error } = await supabase
      .from('promotion_history')
      .insert({ ...row, academy_id: academyId });
    if (error) {
      throw new Error(`Could not save promotion history: ${error.message}`);
    }
  };

  return {
    getByMemberId: (memberId) => loadBundle(memberId),

    async addStripe(input, author) {
      const current =
        (await readRecord(input.memberId)) ??
        defaultDevelopmentRecord(input.memberId, academyId, new Date().toISOString());
      if (input.toStripe <= current.stripes || input.toStripe > 4) {
        throw new Error('Pick a stripe higher than the current one (max 4).');
      }
      if (current.stripes !== input.fromStripe) {
        throw new Error('This member’s stripes changed. Reload and try again.');
      }
      await saveRecord(input.memberId, {
        belt: current.belt,
        stripes: input.toStripe,
        promotion_date: input.date,
        promoted_by_id: author.id,
        promoted_by_name: author.name,
        time_at_belt_started_at: current.timeAtBeltStartedAt,
      });
      await addHistory({
        member_id: input.memberId,
        type: 'stripe',
        belt: current.belt,
        stripe: input.toStripe,
        date: input.date,
        coach_id: author.id,
        coach_name: author.name,
        notes: input.notes?.trim() || null,
      });
      return loadBundle(input.memberId);
    },

    async promoteBelt(input, author) {
      const current =
        (await readRecord(input.memberId)) ??
        defaultDevelopmentRecord(input.memberId, academyId, new Date().toISOString());
      if (current.belt !== input.fromBelt) {
        throw new Error('This member’s belt changed. Reload and try again.');
      }
      if (input.toBelt === current.belt) {
        throw new Error('Pick a different belt.');
      }
      await saveRecord(input.memberId, {
        belt: input.toBelt,
        stripes: 0,
        promotion_date: input.date,
        promoted_by_id: author.id,
        promoted_by_name: author.name,
        time_at_belt_started_at: `${input.date}T12:00:00.000Z`,
      });
      await addHistory({
        member_id: input.memberId,
        type: 'belt',
        belt: input.toBelt,
        stripe: 0,
        date: input.date,
        coach_id: author.id,
        coach_name: author.name,
        notes: input.notes?.trim() || null,
      });
      return loadBundle(input.memberId);
    },

    async updateCompetitionProfile() {
      throw new Error('Competition profiles are not available on the web yet.');
    },

    async setAcademyRoles() {
      throw new Error('Academy roles are not available on the web yet.');
    },
  };
}

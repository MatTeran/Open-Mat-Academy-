import { cache } from 'react';

import {
  createMemoryAnnouncementsRepository,
  createMemoryAttendanceRepository,
  createMemoryClassesRepository,
  createMemoryCoachNotesRepository,
  createMemoryCommandCenterRepository,
  createMemoryMemberDevelopmentRepository,
  createMemoryMembersRepository,
  createSupabaseAnnouncementsRepository,
  createSupabaseAttendanceRepository,
  createSupabaseClassesRepository,
  createSupabaseCoachNotesRepository,
  type AnnouncementsRepository,
  type AttendanceRepository,
  type ClassesRepository,
  type CoachNotesRepository,
  type CommandCenterRepository,
  type MemberDevelopmentRepository,
  type MembersRepository,
  type SupabaseClientGetter,
} from '@openmat/shared/services';
import type {
  AttendanceRecord,
  CoachAnnouncement,
  CoachClass,
  CoachMemberProfile,
  CommandCenterData,
  MemberDevelopmentRecord,
  PromotionHistoryEntry,
  CompetitionProfile,
  AcademyRoleAssignment,
} from '@openmat/shared/types';

import { isDemoMode, type CoachSession } from '@/lib/auth/permissions';
import { requireCoachSession } from '@/lib/auth/session';
import { createSupabaseServerClient } from '@/lib/supabase/server';

import { webFixtures } from './fixtures';
import {
  createLiveMemberDevelopmentRepository,
  createLiveMembersRepository,
  loadAcademyTimeZone,
  scopeAnnouncementsToAcademy,
  scopeClassesToAcademy,
} from './live';
import { DEFAULT_TIME_ZONE, buildLivePulse, todayInTimeZone } from './live-mapping';

export interface CoachWebData {
  /** demo = in-memory fixtures; live = the gym's real Supabase data. */
  mode: 'demo' | 'live';
  academyId: string;
  timeZone: string;
  /** Today's date (YYYY-MM-DD) in the gym's time zone. */
  today: string;
  members: MembersRepository;
  classes: ClassesRepository;
  attendance: AttendanceRepository;
  announcements: AnnouncementsRepository;
  commandCenter: CommandCenterRepository;
  development: MemberDevelopmentRepository;
  notes: CoachNotesRepository;
}

type DemoLayer = Omit<CoachWebData, 'today'>;

let demoSingleton: DemoLayer | null = null;

/** Demo only: one in-memory store per server process, seeded from fixtures. */
function demoLayer(): DemoLayer {
  if (!demoSingleton) {
    const notesRepo = createMemoryCoachNotesRepository(
      webFixtures.members.flatMap((member) => member.coachNotes),
    );
    demoSingleton = {
      mode: 'demo',
      academyId: webFixtures.academyId,
      timeZone: DEFAULT_TIME_ZONE,
      members: createMemoryMembersRepository(webFixtures.members),
      classes: createMemoryClassesRepository(webFixtures.classes),
      attendance: createMemoryAttendanceRepository(webFixtures.attendance),
      announcements: createMemoryAnnouncementsRepository(webFixtures.announcements),
      commandCenter: createMemoryCommandCenterRepository(webFixtures.commandCenter),
      development: createMemoryMemberDevelopmentRepository(
        {
          development: webFixtures.development,
          history: webFixtures.promotionHistory,
          competition: webFixtures.competitionProfiles,
          roles: webFixtures.academyRoles,
          summaries: webFixtures.developmentSummaries,
        },
        notesRepo,
      ),
      notes: notesRepo,
    };
  }
  return demoSingleton;
}

/**
 * Data layer for one request. Live mode builds fresh repositories around the
 * signed-in coach's own (cookie) Supabase client — never a shared client —
 * and scopes everything to the coach's current academy.
 */
export async function getCoachWebDataFor(session: CoachSession): Promise<CoachWebData> {
  if (isDemoMode()) {
    const layer = demoLayer();
    return { ...layer, today: todayInTimeZone(layer.timeZone) };
  }

  const supabase = await createSupabaseServerClient();
  const getClient: SupabaseClientGetter = () =>
    supabase as unknown as ReturnType<SupabaseClientGetter>;
  const academyId = session.academyId;
  const timeZone = await loadAcademyTimeZone(supabase, academyId, session.locationId);
  const today = todayInTimeZone(timeZone);

  const classes = scopeClassesToAcademy(createSupabaseClassesRepository(getClient), academyId);
  const notes = createSupabaseCoachNotesRepository(getClient);
  const members = createLiveMembersRepository(supabase, academyId, session.academyName);

  const commandCenter: CommandCenterRepository = {
    async getCommandCenter(): Promise<CommandCenterData> {
      const [todays, roster] = await Promise.all([
        classes.list({ date: today }),
        members.list(),
      ]);
      const running = todays.filter((item) => item.status !== 'cancelled');
      return {
        pulse: buildLivePulse({
          classesToday: running.length,
          checkedInToday: running.reduce((sum, item) => sum + item.checkedInCount, 0),
          reservedToday: running.reduce((sum, item) => sum + item.reservedCount, 0),
          activeMembers: roster.filter((item) => item.membershipStatus === 'active').length,
        }),
        // Only real numbers for a live gym: the demo-only panels stay empty.
        attention: [],
        momentum: [],
        liveFeed: [],
        upcoming: [],
        quickCommands: webFixtures.commandCenter.quickCommands,
        aiInsights: [],
        snapshots: [],
        pulseInsights: [],
      };
    },
  };

  return {
    mode: 'live',
    academyId,
    timeZone,
    today,
    members,
    classes,
    attendance: createSupabaseAttendanceRepository(getClient),
    announcements: scopeAnnouncementsToAcademy(
      createSupabaseAnnouncementsRepository(getClient),
      academyId,
    ),
    commandCenter,
    development: createLiveMemberDevelopmentRepository(supabase, academyId, notes),
    notes,
  };
}

/** Signed-in coach's data layer (deduplicated within one render). */
export const getCoachWebData = cache(async (): Promise<CoachWebData> => {
  const session = await requireCoachSession();
  return getCoachWebDataFor(session);
});

export type {
  AttendanceRecord,
  CoachAnnouncement,
  CoachClass,
  CoachMemberProfile,
  CommandCenterData,
  MemberDevelopmentRecord,
  PromotionHistoryEntry,
  CompetitionProfile,
  AcademyRoleAssignment,
};

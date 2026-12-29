import {
  createContext,
  PropsWithChildren,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import {
  createMemoryAnnouncementsRepository,
  createMemoryAttendanceRepository,
  createMemoryClassesRepository,
  createMemoryCoachNotesRepository,
  createMemoryMembersRepository,
  createSupabaseAnnouncementsRepository,
  createSupabaseAttendanceRepository,
  createSupabaseClassesRepository,
  createSupabaseCoachNotesRepository,
  useAuth,
  type AnnouncementsRepository,
  type AttendanceRecord,
  type AttendanceRepository,
  type CheckInInput,
  type ClassesRepository,
  type CoachAnnouncement,
  type CoachClass,
  type CoachMemberListItem,
  type CoachMemberProfile,
  type CoachNote,
  type CoachNotesRepository,
  type CreateAnnouncementInput,
  type CreateClassInput,
  type CreateCoachNoteInput,
  type DashboardOverview,
  type UpdateAnnouncementInput,
  type UpdateClassInput,
} from '@openmat/shared';

import {
  fetchAcademyMembers,
  fetchCoachAcademies,
  fetchLiveMemberProfile,
  localDateKey,
  type CoachAcademy,
} from '../live/coachLive';
import {
  buildDashboardOverview,
  COACH_ACADEMY_ID,
  COACH_LOCATION_ID,
  MOCK_ANNOUNCEMENTS,
  MOCK_ATTENDANCE,
  MOCK_CLASSES,
  MOCK_MEMBERS,
  QUICK_ACTIONS,
  QUICK_CARDS,
  CREATE_SHEET_ACTIONS,
  MOCK_ACTIVITY,
} from '../mocks/coachData';

/**
 * demo    — guest / offline demo accounts: sample data
 * loading — checking which academy this coach belongs to
 * ready   — live academy data
 * none    — signed in, but not an active coach at any academy
 * error   — couldn't reach the academy (offline etc.)
 */
export type CoachAccessStatus = 'demo' | 'loading' | 'ready' | 'none' | 'error';

interface CoachDataContextValue {
  /** True when showing the coach's real academy (not sample data). */
  isLive: boolean;
  /** Looking around the sample gym: made-up data, nothing reaches a real gym. */
  isSample: boolean;
  accessStatus: CoachAccessStatus;
  accessMessage: string | null;
  /** The academy being managed (live only). */
  liveAcademy: CoachAcademy | null;
  /** Friendly message when the latest data load failed. */
  loadError: string | null;
  isLoadingData: boolean;
  retryAccess: () => Promise<void>;
  classes: CoachClass[];
  announcements: CoachAnnouncement[];
  members: CoachMemberListItem[];
  attendance: AttendanceRecord[];
  overview: DashboardOverview;
  quickCards: typeof QUICK_CARDS;
  quickActions: typeof QUICK_ACTIONS;
  createActions: typeof CREATE_SHEET_ACTIONS;
  activity: typeof MOCK_ACTIVITY;
  refresh: () => Promise<void>;
  getClass: (id: string) => CoachClass | undefined;
  getMember: (id: string) => Promise<CoachMemberProfile | null>;
  searchMembers: (query: string) => Promise<CoachMemberListItem[]>;
  getAttendanceForClass: (classId: string) => AttendanceRecord[];
  /** Load the latest roster for one class from the academy. */
  loadAttendanceForClass: (classId: string) => Promise<void>;
  createClass: (input: CreateClassInput) => Promise<CoachClass>;
  updateClass: (id: string, input: UpdateClassInput) => Promise<CoachClass | null>;
  cancelClass: (id: string) => Promise<CoachClass | null>;
  duplicateClass: (id: string, date?: string) => Promise<CoachClass | null>;
  /** One class on several days (1 = Monday), every week until it's stopped. */
  createWeeklyClass: (input: CreateClassInput, days: number[]) => Promise<CoachClass[]>;
  /** This class and every later one of the same weekly class. */
  updateClassesFrom: (id: string, input: UpdateClassInput) => Promise<void>;
  stopClassesFrom: (id: string) => Promise<void>;
  checkIn: (input: CheckInInput) => Promise<AttendanceRecord>;
  updateAttendanceStatus: (
    id: string,
    status: AttendanceRecord['status'],
  ) => Promise<AttendanceRecord | null>;
  createAnnouncement: (
    input: CreateAnnouncementInput,
  ) => Promise<CoachAnnouncement>;
  updateAnnouncement: (
    id: string,
    input: UpdateAnnouncementInput,
  ) => Promise<CoachAnnouncement | null>;
  publishAnnouncement: (id: string) => Promise<CoachAnnouncement | null>;
  addCoachNote: (input: CreateCoachNoteInput) => Promise<CoachNote>;
  syncMemberRank: (
    memberId: string,
    belt: CoachMemberProfile['belt'],
    stripes: CoachMemberProfile['stripes'],
  ) => void;
}

const CoachDataContext = createContext<CoachDataContextValue | null>(null);

const CHECKED_IN = new Set(['present', 'late', 'visitor', 'walk_in']);

/** Offline demo personas get a local session that Supabase doesn't know. */
function isLocalDemoSession(accessToken: string | null | undefined): boolean {
  return Boolean(
    accessToken && (accessToken.startsWith('demo-access-') || accessToken.startsWith('guest-demo')),
  );
}

/** Database errors aren't always `Error`s; give screens a readable message. */
function toFriendlyError(error: unknown): Error {
  const message =
    error && typeof error === 'object' && 'message' in error
      ? String((error as { message?: unknown }).message ?? '')
      : '';
  if (/failed to fetch|network|timed out/i.test(message)) {
    return new Error('No connection. Check your internet and try again.');
  }
  if (/row-level security|permission denied/i.test(message)) {
    return new Error('You do not have permission to do that at this academy.');
  }
  return error instanceof Error ? error : new Error(message || 'Something went wrong. Please try again.');
}

function friendly<A extends unknown[], R>(fn: (...args: A) => Promise<R>) {
  return async (...args: A): Promise<R> => {
    try {
      return await fn(...args);
    } catch (error) {
      throw toFriendlyError(error);
    }
  };
}

function addDays(date: Date, days: number): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

function liveOverview(
  classes: CoachClass[],
  attendance: AttendanceRecord[],
  fullName?: string | null,
): DashboardOverview {
  const base = buildDashboardOverview([], [], fullName);
  const today = localDateKey();
  const todays = classes.filter((item) => item.date === today && item.status !== 'cancelled');
  const ids = new Set(todays.map((item) => item.id));
  const todaysAttendance = attendance.filter((item) => ids.has(item.classId));
  return {
    ...base,
    todaysClasses: todays.length,
    reservations: todays.reduce((sum, item) => sum + item.reservedCount, 0),
    checkedIn: todaysAttendance.length
      ? todaysAttendance.filter((item) => CHECKED_IN.has(item.status)).length
      : todays.reduce((sum, item) => sum + item.checkedInCount, 0),
    waitlist: todays.reduce((sum, item) => sum + item.waitlistCount, 0),
    firstTimeVisitors: todays.reduce((sum, item) => sum + item.firstTimeVisitorCount, 0),
  };
}

function replaceClassAttendance(
  current: AttendanceRecord[],
  classId: string,
  rows: AttendanceRecord[],
): AttendanceRecord[] {
  return [...current.filter((item) => item.classId !== classId), ...rows];
}

export function CoachDataProvider({ children }: PropsWithChildren) {
  const { user, isGuest, isConfigured, isAuthenticated, session } = useAuth();
  const wantsLive =
    isAuthenticated && !isGuest && isConfigured && !isLocalDemoSession(session?.accessToken);
  const isSample = isAuthenticated && !wantsLive;

  const [accessStatus, setAccessStatus] = useState<CoachAccessStatus>(
    wantsLive ? 'loading' : 'demo',
  );
  const [accessMessage, setAccessMessage] = useState<string | null>(null);
  const [liveAcademy, setLiveAcademy] = useState<CoachAcademy | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isLoadingData, setIsLoadingData] = useState(false);
  const isLive = accessStatus === 'ready' && Boolean(liveAcademy);

  const [classes, setClasses] = useState<CoachClass[]>(MOCK_CLASSES);
  const [announcements, setAnnouncements] =
    useState<CoachAnnouncement[]>(MOCK_ANNOUNCEMENTS);
  const [attendance, setAttendance] =
    useState<AttendanceRecord[]>(MOCK_ATTENDANCE);
  const [memberProfiles, setMemberProfiles] =
    useState<CoachMemberProfile[]>(MOCK_MEMBERS);
  const [liveMembers, setLiveMembers] = useState<CoachMemberListItem[]>([]);

  // Demo repositories hold sample data in memory; live ones talk to the academy.
  const demoRepos = useMemo(
    () => ({
      classes: createMemoryClassesRepository(MOCK_CLASSES),
      attendance: createMemoryAttendanceRepository(MOCK_ATTENDANCE),
      announcements: createMemoryAnnouncementsRepository(MOCK_ANNOUNCEMENTS),
      members: createMemoryMembersRepository(MOCK_MEMBERS),
      notes: createMemoryCoachNotesRepository(
        MOCK_MEMBERS.flatMap((member) => member.coachNotes),
      ),
    }),
    [],
  );
  const liveRepos = useMemo(
    () => ({
      classes: createSupabaseClassesRepository(),
      attendance: createSupabaseAttendanceRepository(),
      announcements: createSupabaseAnnouncementsRepository(),
      notes: createSupabaseCoachNotesRepository(),
    }),
    [],
  );
  const classesRepo: ClassesRepository = isLive ? liveRepos.classes : demoRepos.classes;
  const attendanceRepo: AttendanceRepository = isLive
    ? liveRepos.attendance
    : demoRepos.attendance;
  const announcementsRepo: AnnouncementsRepository = isLive
    ? liveRepos.announcements
    : demoRepos.announcements;
  const notesRepo: CoachNotesRepository = isLive ? liveRepos.notes : demoRepos.notes;
  const academyId = liveAcademy?.academyId ?? COACH_ACADEMY_ID;

  const academyRef = useRef<string | null>(null);
  academyRef.current = isLive ? (liveAcademy?.academyId ?? null) : null;

  // Which academy does this coach run?
  const resolveAccess = useCallback(async () => {
    if (!wantsLive) {
      setAccessStatus('demo');
      setLiveAcademy(null);
      setAccessMessage(null);
      return;
    }
    setAccessStatus('loading');
    setAccessMessage(null);
    try {
      const academies = await fetchCoachAcademies();
      if (academies.length === 0) {
        setLiveAcademy(null);
        setAccessStatus('none');
        setAccessMessage(
          'This account is not a coach at any academy yet. Ask your gym owner to add you as a coach, then try again.',
        );
        return;
      }
      setLiveAcademy(academies[0]);
      setAccessStatus('ready');
    } catch (error) {
      setLiveAcademy(null);
      setAccessStatus('error');
      setAccessMessage(
        error instanceof Error ? error.message : 'Could not reach your academy.',
      );
    }
  }, [wantsLive]);

  useEffect(() => {
    void resolveAccess();
  }, [resolveAccess, user?.id]);

  // Swap between sample data and the live academy.
  useEffect(() => {
    if (accessStatus === 'demo') {
      setClasses(MOCK_CLASSES);
      setAnnouncements(MOCK_ANNOUNCEMENTS);
      setAttendance(MOCK_ATTENDANCE);
      setMemberProfiles(MOCK_MEMBERS);
      setLiveMembers([]);
    } else {
      setClasses([]);
      setAnnouncements([]);
      setAttendance([]);
      setMemberProfiles([]);
      setLiveMembers([]);
    }
    setLoadError(null);
  }, [accessStatus, liveAcademy?.academyId]);

  const refresh = useCallback(async () => {
    if (!isLive || !liveAcademy) {
      const [nextClasses, nextAnnouncements] = await Promise.all([
        demoRepos.classes.list(),
        demoRepos.announcements.list(COACH_ACADEMY_ID),
      ]);
      setClasses(nextClasses);
      setAnnouncements(nextAnnouncements);
      return;
    }
    const id = liveAcademy.academyId;
    setIsLoadingData(true);
    try {
      // Weekly classes stay 8 weeks ahead. If this fails, the schedule still loads.
      await liveRepos.classes.keepGoing(id).catch(() => undefined);
      const today = new Date();
      const [nextClasses, nextAnnouncements, nextMembers] = await Promise.all([
        liveRepos.classes.list({
          academyId: id,
          from: localDateKey(addDays(today, -14)),
          to: localDateKey(addDays(today, 56)),
        }),
        liveRepos.announcements.list(id),
        fetchAcademyMembers(id),
      ]);
      if (academyRef.current !== id) {
        return;
      }
      const sorted = [...nextClasses].sort((a, b) =>
        `${a.date}${a.startTime}`.localeCompare(`${b.date}${b.startTime}`),
      );
      setClasses(sorted);
      setAnnouncements(nextAnnouncements);
      setLiveMembers(nextMembers);
      // Today's rosters for the dashboard.
      const todayKey = localDateKey();
      const todays = sorted.filter((item) => item.date === todayKey);
      const rosters = await Promise.all(
        todays.map((item) => liveRepos.attendance.listByClass(item.id)),
      );
      if (academyRef.current === id) {
        setAttendance(rosters.flat());
        setLoadError(null);
      }
    } catch (error) {
      if (academyRef.current === id) {
        setLoadError(
          error instanceof Error ? error.message : 'Could not load academy data.',
        );
      }
    } finally {
      setIsLoadingData(false);
    }
  }, [demoRepos, isLive, liveAcademy, liveRepos]);

  useEffect(() => {
    if (isLive) {
      void refresh();
    }
    // Load once per academy; screens call refresh for pull-to-refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLive, liveAcademy?.academyId]);

  const overview = useMemo(
    () =>
      isLive
        ? liveOverview(classes, attendance, user?.fullName)
        : buildDashboardOverview(classes, attendance, user?.fullName),
    [attendance, classes, isLive, user?.fullName],
  );

  const members = useMemo<CoachMemberListItem[]>(
    () =>
      isLive
        ? liveMembers
        : memberProfiles.map((profile) => ({
            id: profile.id,
            fullName: profile.fullName,
            email: profile.email,
            avatarUrl: profile.avatarUrl,
            belt: profile.belt,
            stripes: profile.stripes,
            membershipStatus: profile.membershipStatus,
            lastAttendedAt: profile.recentClasses[0]?.date ?? null,
          })),
    [isLive, liveMembers, memberProfiles],
  );

  const quickCards = useMemo(
    () =>
      QUICK_CARDS.map((card) => {
        if (card.id === 'todaysClasses') {
          return { ...card, value: String(overview.todaysClasses) };
        }
        if (card.id === 'attendance') {
          return { ...card, value: String(overview.checkedIn) };
        }
        if (card.id === 'announcements') {
          return {
            ...card,
            value: String(
              announcements.filter((item) => item.status === 'published').length,
            ),
          };
        }
        return card;
      }),
    [announcements, overview.checkedIn, overview.todaysClasses],
  );

  const getClass = useCallback(
    (id: string) => classes.find((item) => item.id === id),
    [classes],
  );

  const getMember = useCallback(
    async (id: string) => {
      if (isLive && liveAcademy) {
        const member = liveMembers.find((item) => item.id === id);
        if (!member) {
          return null;
        }
        const [profile, notes] = await Promise.all([
          fetchLiveMemberProfile(member, liveAcademy.academyName),
          liveRepos.notes.listByMember(id, undefined, liveAcademy.academyId),
        ]);
        return { ...profile, coachNotes: notes };
      }
      const profile = await demoRepos.members.getById(id);
      if (!profile) {
        return null;
      }
      const notes = await demoRepos.notes.listByMember(id);
      return { ...profile, coachNotes: notes };
    },
    [demoRepos, isLive, liveAcademy, liveMembers, liveRepos],
  );

  const searchMembers = useCallback(
    async (query: string) => {
      if (isLive) {
        const needle = query.trim().toLowerCase();
        return liveMembers.filter(
          (member) =>
            !needle ||
            member.fullName.toLowerCase().includes(needle) ||
            member.email.toLowerCase().includes(needle),
        );
      }
      return demoRepos.members.search(query);
    },
    [demoRepos, isLive, liveMembers],
  );

  const getAttendanceForClass = useCallback(
    (classId: string) => attendance.filter((item) => item.classId === classId),
    [attendance],
  );

  const syncClassCounts = useCallback(async (classId: string) => {
    if (!academyRef.current) {
      return;
    }
    try {
      const fresh = await liveRepos.classes.getById(classId);
      if (fresh) {
        setClasses((current) => current.map((item) => (item.id === classId ? fresh : item)));
      }
    } catch {
      // Counts refresh on the next pull-to-refresh.
    }
  }, [liveRepos]);

  const loadAttendanceForClass = useCallback(
    async (classId: string) => {
      if (!isLive || !classId) {
        return;
      }
      try {
        const rows = await liveRepos.attendance.listByClass(classId);
        setAttendance((current) => replaceClassAttendance(current, classId, rows));
        setLoadError(null);
      } catch (error) {
        setLoadError(error instanceof Error ? error.message : 'Could not load the roster.');
      }
    },
    [isLive, liveRepos],
  );

  const createClass = useCallback(
    async (input: CreateClassInput) => {
      const created = await classesRepo.create(input, {
        instructorId: user?.id ?? 'guest-coach-user',
        academyId,
        locationId: isLive ? null : COACH_LOCATION_ID,
      });
      setClasses((current) => [...current, created]);
      return created;
    },
    [academyId, classesRepo, isLive, user?.id],
  );

  const updateClass = useCallback(
    async (id: string, input: UpdateClassInput) => {
      const updated = await classesRepo.update(id, input);
      if (updated) {
        setClasses((current) =>
          current.map((item) => (item.id === id ? updated : item)),
        );
      }
      return updated;
    },
    [classesRepo],
  );

  const cancelClass = useCallback(
    async (id: string) => {
      const cancelled = await classesRepo.cancel(id);
      if (cancelled) {
        setClasses((current) =>
          current.map((item) => (item.id === id ? cancelled : item)),
        );
      }
      return cancelled;
    },
    [classesRepo],
  );

  const duplicateClass = useCallback(
    async (id: string, date?: string) => {
      const duplicated = await classesRepo.duplicate(id, date);
      if (duplicated) {
        setClasses((current) => [...current, duplicated]);
      }
      return duplicated;
    },
    [classesRepo],
  );

  const createWeeklyClass = useCallback(
    async (input: CreateClassInput, days: number[]) => {
      const added = await classesRepo.createWeekly(input, days, {
        instructorId: user?.id ?? 'guest-coach-user',
        academyId,
        locationId: isLive ? null : COACH_LOCATION_ID,
      });
      setClasses((current) => [...current, ...added]);
      return added;
    },
    [academyId, classesRepo, isLive, user?.id],
  );

  const updateClassesFrom = useCallback(
    async (id: string, input: UpdateClassInput) => {
      await classesRepo.updateFrom(id, input);
      await refresh();
    },
    [classesRepo, refresh],
  );

  const stopClassesFrom = useCallback(
    async (id: string) => {
      await classesRepo.stopFrom(id);
      await refresh();
    },
    [classesRepo, refresh],
  );

  const updateAttendanceStatus = useCallback(
    async (id: string, status: AttendanceRecord['status']) => {
      const updated = await attendanceRepo.updateStatus(id, status);
      if (updated) {
        setAttendance((current) =>
          current.map((item) => (item.id === id ? updated : item)),
        );
        if (isLive) {
          void syncClassCounts(updated.classId);
        }
      }
      return updated;
    },
    [attendanceRepo, isLive, syncClassCounts],
  );

  const checkIn = useCallback(
    async (input: CheckInInput) => {
      // A member who reserved already has a row: mark it instead of adding another.
      if (isLive && input.memberId) {
        const existing = attendance.find(
          (item) => item.classId === input.classId && item.memberId === input.memberId,
        );
        if (existing) {
          const updated = await updateAttendanceStatus(existing.id, input.status);
          if (updated) {
            return updated;
          }
        }
      }
      const record = await attendanceRepo.checkIn(input);
      setAttendance((current) => {
        const index = current.findIndex((item) => item.id === record.id);
        if (index >= 0) {
          return [
            ...current.slice(0, index),
            record,
            ...current.slice(index + 1),
          ];
        }
        const byMember = current.findIndex(
          (item) =>
            item.classId === input.classId &&
            ((input.memberId && item.memberId === input.memberId) ||
              item.memberName.toLowerCase() === input.memberName.toLowerCase()),
        );
        if (byMember >= 0) {
          return [
            ...current.slice(0, byMember),
            record,
            ...current.slice(byMember + 1),
          ];
        }
        return [...current, record];
      });
      if (isLive) {
        void syncClassCounts(input.classId);
      } else {
        setClasses((current) =>
          current.map((item) =>
            item.id === input.classId
              ? {
                  ...item,
                  checkedInCount: item.checkedInCount + 1,
                  firstTimeVisitorCount:
                    item.firstTimeVisitorCount + (input.isFirstVisit ? 1 : 0),
                }
              : item,
          ),
        );
      }
      return record;
    },
    [attendance, attendanceRepo, isLive, syncClassCounts, updateAttendanceStatus],
  );

  const createAnnouncement = useCallback(
    async (input: CreateAnnouncementInput) => {
      const created = await announcementsRepo.create(input, {
        id: user?.id ?? 'guest-coach-user',
        name: user?.fullName ?? 'Coach',
        academyId,
      });
      setAnnouncements((current) => [created, ...current]);
      return created;
    },
    [academyId, announcementsRepo, user?.fullName, user?.id],
  );

  const updateAnnouncement = useCallback(
    async (id: string, input: UpdateAnnouncementInput) => {
      const updated = await announcementsRepo.update(id, input);
      if (updated) {
        setAnnouncements((current) =>
          current.map((item) => (item.id === id ? updated : item)),
        );
      }
      return updated;
    },
    [announcementsRepo],
  );

  const publishAnnouncement = useCallback(
    async (id: string) => {
      const published = await announcementsRepo.publish(id);
      if (published) {
        setAnnouncements((current) =>
          current.map((item) => (item.id === id ? published : item)),
        );
      }
      return published;
    },
    [announcementsRepo],
  );

  const addCoachNote = useCallback(
    async (input: CreateCoachNoteInput) => {
      const note = await notesRepo.create(input, {
        id: user?.id ?? 'guest-coach-user',
        name: user?.fullName ?? 'Coach',
        academyId,
      });
      setMemberProfiles((current) =>
        current.map((profile) =>
          profile.id === input.memberId
            ? { ...profile, coachNotes: [note, ...profile.coachNotes] }
            : profile,
        ),
      );
      return note;
    },
    [academyId, notesRepo, user?.fullName, user?.id],
  );

  const syncMemberRank = useCallback(
    (
      memberId: string,
      belt: CoachMemberProfile['belt'],
      stripes: CoachMemberProfile['stripes'],
    ) => {
      setMemberProfiles((current) =>
        current.map((profile) =>
          profile.id === memberId
            ? {
                ...profile,
                belt,
                stripes,
                journey: { ...profile.journey, belt, stripes },
              }
            : profile,
        ),
      );
      setLiveMembers((current) =>
        current.map((member) =>
          member.id === memberId ? { ...member, belt, stripes } : member,
        ),
      );
    },
    [],
  );

  const value = useMemo<CoachDataContextValue>(
    () => ({
      isLive,
      isSample,
      accessStatus,
      accessMessage,
      liveAcademy,
      loadError,
      isLoadingData,
      retryAccess: resolveAccess,
      classes,
      announcements,
      members,
      attendance,
      overview,
      quickCards,
      quickActions: QUICK_ACTIONS,
      createActions: CREATE_SHEET_ACTIONS,
      activity: isLive ? [] : MOCK_ACTIVITY,
      refresh,
      getClass,
      getMember,
      searchMembers,
      getAttendanceForClass,
      loadAttendanceForClass,
      createClass: friendly(createClass),
      updateClass: friendly(updateClass),
      cancelClass: friendly(cancelClass),
      duplicateClass: friendly(duplicateClass),
      createWeeklyClass: friendly(createWeeklyClass),
      updateClassesFrom: friendly(updateClassesFrom),
      stopClassesFrom: friendly(stopClassesFrom),
      checkIn: friendly(checkIn),
      updateAttendanceStatus: friendly(updateAttendanceStatus),
      createAnnouncement: friendly(createAnnouncement),
      updateAnnouncement: friendly(updateAnnouncement),
      publishAnnouncement: friendly(publishAnnouncement),
      addCoachNote: friendly(addCoachNote),
      syncMemberRank,
    }),
    [
      accessMessage,
      accessStatus,
      addCoachNote,
      announcements,
      attendance,
      cancelClass,
      checkIn,
      classes,
      createAnnouncement,
      createClass,
      duplicateClass,
      createWeeklyClass,
      updateClassesFrom,
      stopClassesFrom,
      getAttendanceForClass,
      getClass,
      getMember,
      isLive,
      isSample,
      isLoadingData,
      liveAcademy,
      loadAttendanceForClass,
      loadError,
      members,
      overview,
      publishAnnouncement,
      quickCards,
      refresh,
      resolveAccess,
      searchMembers,
      syncMemberRank,
      updateAnnouncement,
      updateAttendanceStatus,
      updateClass,
    ],
  );

  return (
    <CoachDataContext.Provider value={value}>
      {children}
    </CoachDataContext.Provider>
  );
}

export function useCoachData(): CoachDataContextValue {
  const context = useContext(CoachDataContext);
  if (!context) {
    throw new Error('useCoachData must be used within CoachDataProvider');
  }
  return context;
}

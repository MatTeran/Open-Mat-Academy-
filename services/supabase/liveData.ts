import { SAMPLE_CHECK_IN_TOKEN } from '../../lib/data/sampleGym';
import type { Workout } from '../../types/workout';
import { getSupabaseClient } from './client';

/**
 * Live academy data for the Member app (schedule, reservations, belt,
 * announcements). Row-level security limits every query to the signed-in
 * member's own academy and own records.
 */

export class LiveDataError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LiveDataError';
  }
}

function requireClient() {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new LiveDataError('Supabase is not configured.');
  }
  return supabase;
}

/** Turn database errors into short, friendly messages. */
function friendly(error: { message?: string; code?: string } | null): LiveDataError {
  const message = error?.message ?? '';
  if (/failed to fetch|network|timed out/i.test(message)) {
    return new LiveDataError('No connection. Check your internet and try again.');
  }
  if (error?.code === 'PGRST202' || error?.code === '42883') {
    // The academy's database hasn't been updated for this feature yet.
    return new LiveDataError('This isn’t turned on for your gym yet.');
  }
  if (error?.code === 'P0001' && message) {
    // Messages raised by our own functions are already written for members.
    return new LiveDataError(message);
  }
  if (error?.code === '42501') {
    return new LiveDataError('You do not have access to that class.');
  }
  return new LiveDataError(message || 'Something went wrong. Please try again.');
}

export interface LiveClassRow {
  id: string;
  title: string;
  description: string | null;
  date: string;
  start_time: string;
  end_time: string;
  instructor_name: string;
  gi_type: string;
  level: string;
  audience: string;
  capacity: number;
  reserved_count: number;
  checked_in_count: number;
  status: string;
  is_open_mat: boolean;
  location_id: string | null;
}

export interface LiveAttendanceRow {
  id: string;
  class_id: string;
  status: string;
  checked_in_at: string | null;
}

export async function fetchAcademyClasses(
  academyId: string,
  fromDate: string,
  toDate: string,
): Promise<LiveClassRow[]> {
  const supabase = requireClient();
  const { data, error } = await supabase
    .from('coach_classes')
    .select(
      'id,title,description,date,start_time,end_time,instructor_name,gi_type,level,audience,capacity,reserved_count,checked_in_count,status,is_open_mat,location_id',
    )
    .eq('academy_id', academyId)
    .gte('date', fromDate)
    .lte('date', toDate)
    .neq('status', 'cancelled')
    .order('date')
    .order('start_time');
  if (error) {
    throw friendly(error);
  }
  return (data ?? []) as LiveClassRow[];
}

/** The member's own attendance rows for the given classes. */
export async function fetchMyAttendance(
  userId: string,
  classIds: string[],
): Promise<LiveAttendanceRow[]> {
  if (classIds.length === 0) {
    return [];
  }
  const supabase = requireClient();
  const rows: LiveAttendanceRow[] = [];
  // Keep URLs short: query in chunks.
  for (let index = 0; index < classIds.length; index += 80) {
    const chunk = classIds.slice(index, index + 80);
    const { data, error } = await supabase
      .from('attendance')
      .select('id,class_id,status,checked_in_at')
      .eq('member_id', userId)
      .in('class_id', chunk);
    if (error) {
      throw friendly(error);
    }
    rows.push(...((data ?? []) as LiveAttendanceRow[]));
  }
  return rows;
}

export async function reserveLiveClass(classId: string): Promise<LiveAttendanceRow | null> {
  const supabase = requireClient();
  const { data, error } = await supabase.rpc('member_reserve_class', {
    p_class_id: classId,
  });
  if (error) {
    throw friendly(error);
  }
  const rows = (Array.isArray(data) ? data : data ? [data] : []) as LiveAttendanceRow[];
  return rows[0] ?? null;
}

export async function cancelLiveReservation(classId: string): Promise<void> {
  const supabase = requireClient();
  const { error } = await supabase.rpc('member_cancel_reservation', {
    p_class_id: classId,
  });
  if (error) {
    throw friendly(error);
  }
}

export async function checkInLiveClass(classId: string): Promise<LiveAttendanceRow | null> {
  const supabase = requireClient();
  const { data, error } = await supabase.rpc('member_check_in', {
    p_class_id: classId,
  });
  if (error) {
    throw friendly(error);
  }
  const rows = (Array.isArray(data) ? data : data ? [data] : []) as LiveAttendanceRow[];
  return rows[0] ?? null;
}

export interface LiveBeltRow {
  belt: string;
  stripes: number;
  promotion_date: string | null;
  promoted_by_name: string | null;
  time_at_belt_started_at: string | null;
}

export interface LivePromotionRow {
  id: string;
  type: 'stripe' | 'belt';
  belt: string;
  stripe: number;
  date: string;
  coach_name: string;
  notes: string | null;
}

export async function fetchMyBelt(
  userId: string,
  academyId: string,
): Promise<LiveBeltRow | null> {
  const supabase = requireClient();
  const { data, error } = await supabase
    .from('member_development')
    .select('belt,stripes,promotion_date,promoted_by_name,time_at_belt_started_at')
    .eq('member_id', userId)
    .eq('academy_id', academyId)
    .maybeSingle();
  if (error) {
    throw friendly(error);
  }
  return (data as LiveBeltRow | null) ?? null;
}

export async function fetchMyPromotions(
  userId: string,
  academyId: string,
): Promise<LivePromotionRow[]> {
  const supabase = requireClient();
  const { data, error } = await supabase
    .from('promotion_history')
    .select('id,type,belt,stripe,date,coach_name,notes')
    .eq('member_id', userId)
    .eq('academy_id', academyId)
    .order('date', { ascending: false })
    .order('created_at', { ascending: false });
  if (error) {
    throw friendly(error);
  }
  return (data ?? []) as LivePromotionRow[];
}

export interface LiveVisitRow {
  id: string;
  checked_in_at: string | null;
  created_at: string;
  class: {
    title: string;
    instructor_name: string;
    date: string;
    start_time: string;
    is_open_mat: boolean;
  } | null;
}

/** The member's most recent check-ins (newest first). */
export async function fetchMyRecentVisits(
  userId: string,
  limit = 40,
): Promise<LiveVisitRow[]> {
  const supabase = requireClient();
  const { data, error } = await supabase
    .from('attendance')
    .select(
      'id,checked_in_at,created_at,class:coach_classes(title,instructor_name,date,start_time,is_open_mat)',
    )
    .eq('member_id', userId)
    .in('status', ['present', 'late', 'walk_in'])
    .order('checked_in_at', { ascending: false, nullsFirst: false })
    .limit(limit);
  if (error) {
    throw friendly(error);
  }
  return ((data ?? []) as unknown[]).map((row) => {
    const value = row as LiveVisitRow & { class: LiveVisitRow['class'] | LiveVisitRow['class'][] };
    return {
      ...value,
      class: Array.isArray(value.class) ? (value.class[0] ?? null) : value.class,
    };
  });
}

export interface LiveAnnouncementRow {
  id: string;
  title: string;
  body: string;
  author_name: string;
  published_at: string | null;
  created_at: string;
  category: string;
}

export async function fetchPublishedAnnouncements(
  academyId: string,
): Promise<LiveAnnouncementRow[]> {
  const supabase = requireClient();
  const { data, error } = await supabase
    .from('announcements')
    .select('id,title,body,author_name,published_at,created_at,category')
    .eq('academy_id', academyId)
    .eq('status', 'published')
    .order('published_at', { ascending: false, nullsFirst: false })
    .limit(50);
  if (error) {
    throw friendly(error);
  }
  return (data ?? []) as LiveAnnouncementRow[];
}

export interface GymContact {
  name: string;
  /** "1209 Sample Ave, Modesto, CA 95354" */
  address: string | null;
  /** "Modesto, CA" */
  place: string | null;
  phone: string | null;
  email: string | null;
}

/** How to reach the gym (its main location), or null. */
export async function fetchGymContact(academyId: string): Promise<GymContact | null> {
  const supabase = requireClient();
  const { data, error } = await supabase
    .from('locations')
    .select('name,address_line_1,city,state,postal_code,phone,email,is_active')
    .eq('academy_id', academyId)
    .order('is_active', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error || !data) {
    return null;
  }
  const row = data as Record<string, string | null>;
  const text = (value: string | null | undefined) => value?.trim() || null;
  const join = (parts: (string | null)[], by: string) => parts.filter(Boolean).join(by) || null;
  const cityLine = join([text(row.city), join([text(row.state), text(row.postal_code)], ' ')], ', ');
  return {
    name: text(row.name) ?? 'Your gym',
    address: join([text(row.address_line_1), cityLine], ', '),
    place: join([text(row.city), text(row.state)], ', '),
    phone: text(row.phone),
    email: text(row.email),
  };
}

// ---------------------------------------------------------------------------
// Waitlist, undo check-in, training logs.

export async function joinClassWaitlist(classId: string): Promise<LiveAttendanceRow | null> {
  const supabase = requireClient();
  const { data, error } = await supabase.rpc('member_join_waitlist', { p_class_id: classId });
  if (error) {
    throw friendly(error);
  }
  const rows = (Array.isArray(data) ? data : data ? [data] : []) as LiveAttendanceRow[];
  return rows[0] ?? null;
}

export async function undoLiveCheckIn(classId: string): Promise<void> {
  const supabase = requireClient();
  const { error } = await supabase.rpc('member_undo_check_in', { p_class_id: classId });
  if (error) {
    throw friendly(error);
  }
}

export async function fetchTrainingLogs(userId: string): Promise<Workout[]> {
  const supabase = requireClient();
  const logs: Workout[] = [];
  const page = 500;
  for (let from = 0; ; from += page) {
    const { data, error } = await supabase
      .from('training_logs')
      .select('id,data')
      .eq('user_id', userId)
      .order('trained_on', { ascending: false })
      .order('id')
      .range(from, from + page - 1);
    if (error) {
      throw friendly(error);
    }
    const rows = (data ?? []) as { id: string; data: Workout }[];
    logs.push(...rows.map((row) => ({ ...row.data, id: row.id })));
    if (rows.length < page) {
      return logs;
    }
  }
}

export async function saveTrainingLogs(userId: string, logs: Workout[]): Promise<void> {
  if (logs.length === 0) {
    return;
  }
  const supabase = requireClient();
  const { error } = await supabase.from('training_logs').upsert(
    logs.map((log) => {
      const day = new Date(log.date);
      const pad = (value: number) => String(value).padStart(2, '0');
      return {
        user_id: userId,
        id: log.id,
        trained_on: `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`,
        data: log,
        updated_at: new Date().toISOString(),
      };
    }),
    { onConflict: 'user_id,id' },
  );
  if (error) {
    throw friendly(error);
  }
}

export async function deleteTrainingLogs(userId: string, ids: string[]): Promise<void> {
  if (ids.length === 0) {
    return;
  }
  const supabase = requireClient();
  const { error } = await supabase.from('training_logs').delete().eq('user_id', userId).in('id', ids);
  if (error) {
    throw friendly(error);
  }
}

// ---------------------------------------------------------------------------
// Family members saved to the parent's account (children, dependants).

export interface LiveFamilyRow {
  id: string;
  full_name: string;
  relationship: string;
  belt: string;
  stripes: number;
  program: string | null;
}

const FAMILY_COLUMNS = 'id,full_name,relationship,belt,stripes,program';

export async function fetchMyFamily(userId: string, academyId: string): Promise<LiveFamilyRow[]> {
  const supabase = requireClient();
  const { data, error } = await supabase
    .from('family_members')
    .select(FAMILY_COLUMNS)
    .eq('parent_user_id', userId)
    .eq('academy_id', academyId)
    .order('created_at', { ascending: true });
  if (error) {
    throw friendly(error);
  }
  return (data ?? []) as LiveFamilyRow[];
}

export interface LiveFamilyInput {
  fullName: string;
  relationship: string;
  belt: string;
  stripes: number;
  program: string | null;
}

function familyColumns(input: Partial<LiveFamilyInput>) {
  const row: Record<string, unknown> = {};
  if (input.fullName !== undefined) row.full_name = input.fullName.trim();
  if (input.relationship !== undefined) row.relationship = input.relationship.trim() || 'child';
  if (input.belt !== undefined) row.belt = input.belt;
  if (input.stripes !== undefined) row.stripes = input.stripes;
  if (input.program !== undefined) row.program = input.program?.trim() || null;
  return row;
}

export async function addLiveFamilyMember(
  userId: string,
  academyId: string,
  input: LiveFamilyInput,
): Promise<LiveFamilyRow> {
  const supabase = requireClient();
  const { data, error } = await supabase
    .from('family_members')
    .insert({ parent_user_id: userId, academy_id: academyId, ...familyColumns(input) })
    .select(FAMILY_COLUMNS)
    .single();
  if (error) {
    throw friendly(error);
  }
  return data as LiveFamilyRow;
}

export async function updateLiveFamilyMember(
  id: string,
  patch: Partial<LiveFamilyInput>,
): Promise<void> {
  const supabase = requireClient();
  const { error } = await supabase.from('family_members').update(familyColumns(patch)).eq('id', id);
  if (error) {
    throw friendly(error);
  }
}

export async function removeLiveFamilyMember(id: string): Promise<void> {
  const supabase = requireClient();
  const { error } = await supabase.from('family_members').delete().eq('id', id);
  if (error) {
    throw friendly(error);
  }
}

export interface LiveFamilyAttendanceRow extends LiveAttendanceRow {
  family_member_id: string;
}

export async function fetchFamilyAttendance(
  userId: string,
  classIds: string[],
): Promise<LiveFamilyAttendanceRow[]> {
  if (classIds.length === 0) {
    return [];
  }
  const supabase = requireClient();
  const rows: LiveFamilyAttendanceRow[] = [];
  for (let index = 0; index < classIds.length; index += 80) {
    const chunk = classIds.slice(index, index + 80);
    const { data, error } = await supabase
      .from('attendance')
      .select('id,class_id,status,checked_in_at,family_member_id,family_members!inner(parent_user_id)')
      .eq('family_members.parent_user_id', userId)
      .in('class_id', chunk);
    if (error) {
      throw friendly(error);
    }
    rows.push(...((data ?? []) as LiveFamilyAttendanceRow[]));
  }
  return rows;
}

export async function reserveForFamily(classId: string, familyMemberId: string): Promise<void> {
  const supabase = requireClient();
  const { error } = await supabase.rpc('member_reserve_for_family', {
    p_class_id: classId,
    p_family_member_id: familyMemberId,
  });
  if (error) {
    throw friendly(error);
  }
}

export async function cancelForFamily(classId: string, familyMemberId: string): Promise<void> {
  const supabase = requireClient();
  const { error } = await supabase.rpc('member_cancel_for_family', {
    p_class_id: classId,
    p_family_member_id: familyMemberId,
  });
  if (error) {
    throw friendly(error);
  }
}

/** Family ids saved in the database are UUIDs; local-only ones are not. */
export function isSavedFamilyId(id: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
}

// ---------------------------------------------------------------------------
// QR check-in and My Progress (built from check-ins and promotions).

export interface LiveProgress {
  streak_weeks: number;
  classes_total: number;
  classes_this_month: number;
  mat_minutes_year: number;
  classes_since_promotion: number | null;
  last_promotion: string | null;
  belt: string | null;
  stripes: number | null;
  belt_since: string | null;
  weeks: { week: string; classes: number }[] | null;
  mix_30: { gi: number; no_gi: number; open_mat: number; other: number };
  usual: { dow: number; part: 'morning' | 'afternoon' | 'evening'; open_mat: boolean; count: number }[];
}

export async function fetchMyProgress(academyId: string): Promise<LiveProgress> {
  const supabase = requireClient();
  const { data, error } = await supabase.rpc('member_progress', { p_academy_id: academyId });
  if (error) {
    throw friendly(error);
  }
  return data as LiveProgress;
}

export type QrCheckInResult =
  | {
      status: 'checked_in';
      academy_id: string;
      academy_name: string;
      class_id: string;
      class_title: string;
      starts_at: string;
      progress: LiveProgress;
    }
  | { status: 'join'; academy_id: string; academy_name: string; join_code: string | null };

export interface ScanPerson {
  id: string;
  name: string;
  is_you: boolean;
  here: boolean;
  booked: boolean;
}

/** A parent scanned: pick who's here. The pass is good for a few minutes. */
export interface ScanChoice {
  status: 'choose';
  academy_id: string;
  academy_name: string;
  class_id: string;
  class_title: string;
  starts_at: string;
  pass: string;
  people: ScanPerson[];
}

export interface FamilyCheckIn {
  status: 'family_checked_in';
  names: string[];
  undo: string[];
  class_id: string;
  class_title: string;
  starts_at: string;
  includes_you: boolean;
}

export async function scanCheckIn(token: string): Promise<QrCheckInResult | ScanChoice> {
  const { data, error } = await requireClient().rpc('member_scan', { p_token: token });
  if (error) {
    throw friendly(error);
  }
  return data as QrCheckInResult | ScanChoice;
}

export async function checkInPeople(pass: string, people: string[]): Promise<FamilyCheckIn> {
  const { data, error } = await requireClient().rpc('member_check_in_people', { p_pass: pass, p_people: people });
  if (error) {
    throw friendly(error);
  }
  return data as FamilyCheckIn;
}

export async function undoPeople(ids: string[]): Promise<void> {
  const { error } = await requireClient().rpc('member_undo_people', { p_ids: ids });
  if (error) {
    throw friendly(error);
  }
}

// ---------------------------------------------------------------------------
// Who's training: just me, me and my kids, or just my kids.

export async function saveFamilyPlan(academyId: string, trains: boolean, kids: string[]): Promise<void> {
  const { error } = await requireClient().rpc('save_family_plan', {
    p_academy_id: academyId,
    p_trains: trains,
    p_kids: kids,
  });
  if (error) {
    throw friendly(error);
  }
}

/** False for a parent who only brings their kids. */
export async function fetchTrains(userId: string): Promise<boolean> {
  const { data, error } = await requireClient()
    .from('member_settings')
    .select('trains')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) {
    throw friendly(error);
  }
  return (data as { trains: boolean } | null)?.trains ?? true;
}

export interface GymWeekClass {
  id: string;
  title: string;
  starts_at: string;
}

/** Class names and times for the next 7 days, even while waiting to be let in. */
export async function fetchGymWeek(academyId: string): Promise<GymWeekClass[]> {
  const { data, error } = await requireClient().rpc('gym_week', { p_academy_id: academyId });
  if (error) {
    throw friendly(error);
  }
  return (data ?? []) as GymWeekClass[];
}

/** Reads a check-in code from openmat://checkin?t=… or https://…/c/<code>. */
export function parseCheckInLink(url: string | null | undefined): string | null {
  if (!url) {
    return null;
  }
  const token = /[?&]t=([^&#]+)/.exec(url)?.[1] ?? /\/c\/([^/?#]+)/.exec(url)?.[1] ?? null;
  if (!token) {
    return null;
  }
  const decoded = decodeURIComponent(token);
  if (!/^openmat:\/\/checkin/i.test(url) && !/\/c\//.test(url)) {
    return null;
  }
  if (decoded === SAMPLE_CHECK_IN_TOKEN) {
    return decoded;
  }
  return /^[0-9a-f-]{36}\.[0-9]{1,12}\.[0-9a-f]{20}$/i.test(decoded) ? decoded : null;
}

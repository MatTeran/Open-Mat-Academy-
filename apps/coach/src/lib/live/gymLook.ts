import { getSupabaseClient } from '@openmat/shared';

import { COACH_WEB_URL } from './frontDesk';

export interface GymLook {
  name: string;
  place: string | null;
  logoUrl: string | null;
  bannerUrl: string | null;
  welcomeMessage: string;
}

export interface RecentStudent {
  membership_id: string;
  name: string;
  joined_via: string | null;
  kids: string[];
}

const BUCKET = 'gym-look';
const MAX_BYTES = 5 * 1024 * 1024;
const TYPES: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

function client() {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error('Not connected to your gym.');
  return supabase;
}

/** Messages the database wrote for people (P0001) are shown as they are. */
function say(error: { code?: string; message: string }, fallback: string): Error {
  return new Error(error.code === 'P0001' ? error.message : fallback);
}

export async function fetchLook(academyId: string): Promise<GymLook> {
  const supabase = client();
  const { data, error } = await supabase.rpc('gym_look', { p_academy_id: academyId });
  if (error || !data) throw new Error('Couldn’t load your gym’s page. Check your connection.');
  const row = data as Record<'name' | 'city' | 'state' | 'logo_path' | 'banner_path' | 'welcome_message', string | null>;
  const url = (path: string | null) => (path ? supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl : null);
  return {
    name: row.name ?? '',
    place: [row.city, row.state].filter(Boolean).join(', ') || null,
    logoUrl: url(row.logo_path),
    bannerUrl: url(row.banner_path),
    welcomeMessage: row.welcome_message ?? '',
  };
}

/** Puts a picture up for everyone at the gym. A new name each time, so phones don't show the old one. */
export async function saveLookPicture(
  academyId: string,
  kind: 'logo' | 'banner',
  picture: { uri: string; mimeType?: string | null },
): Promise<void> {
  const supabase = client();
  const bytes = await (await fetch(picture.uri)).arrayBuffer();
  const type = picture.mimeType && TYPES[picture.mimeType] ? picture.mimeType : 'image/jpeg';
  if (bytes.byteLength > MAX_BYTES) throw new Error('That picture is too big. Try a smaller one or a screenshot of it.');
  const path = `${academyId}/${kind}-${Date.now()}.${TYPES[type]}`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, bytes, { contentType: type });
  if (error) throw new Error('That picture didn’t upload. Check your connection and try again.');
  const { error: problem } = await supabase.rpc('set_gym_look', {
    p_academy_id: academyId,
    [kind === 'logo' ? 'p_logo_path' : 'p_banner_path']: path,
  });
  if (problem) throw say(problem, 'That didn’t save. Please try again.');
}

export async function saveWelcome(academyId: string, message: string): Promise<void> {
  const { error } = await client().rpc('set_gym_look', { p_academy_id: academyId, p_welcome: message });
  if (error) throw say(error, 'That didn’t save. Check your connection and try again.');
}

export function joinLink(code: string): string {
  return `${COACH_WEB_URL}/join?code=${encodeURIComponent(code)}`;
}

export async function fetchJoinCode(academyId: string): Promise<string> {
  const { data, error } = await client().rpc('academy_join_settings', { p_academy_id: academyId });
  const code = (data as { join_code: string }[] | null)?.[0]?.join_code;
  if (error || !code) throw new Error('Couldn’t load your code. Check your connection.');
  return code;
}

export async function newJoinCode(academyId: string): Promise<string> {
  const { data, error } = await client().rpc('regenerate_academy_join_code', { p_academy_id: academyId });
  if (error || !data) throw new Error('Couldn’t make a new code. Please try again.');
  return String(data);
}

export async function fetchRecentStudents(academyId: string): Promise<RecentStudent[]> {
  const { data, error } = await client().rpc('list_recent_students', { p_academy_id: academyId });
  if (error) throw new Error('Couldn’t load who joined this week.');
  return (data ?? []) as RecentStudent[];
}

export async function removeRecentStudent(membershipId: string): Promise<void> {
  const { error } = await client().rpc('remove_recent_student', { p_membership_id: membershipId });
  if (error) throw say(error, 'That didn’t work. Check your connection and try again.');
}

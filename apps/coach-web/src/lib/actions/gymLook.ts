'use server';

import { revalidatePath } from 'next/cache';

import { canManageAcademy } from '@openmat/shared/auth/membership';

import { isDemoMode } from '@/lib/auth/permissions';
import { requireCoachSession } from '@/lib/auth/session';
import { isJpeg, MAX_PICTURE_BYTES } from '@/lib/gym-look';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export interface SavedLook {
  error?: string;
}

/** Saves the logo, banner and welcome message. Pictures arrive already cropped and shrunk. */
export async function saveGymLook(formData: FormData): Promise<SavedLook> {
  const session = await requireCoachSession();
  if (!canManageAcademy(session.memberships, session.academyId)) {
    return { error: 'Only the owner or a manager can change this.' };
  }
  const welcome = String(formData.get('welcome') ?? '').replace(/\s+/g, ' ').trim();
  if (welcome.length > 140) return { error: 'Keep the welcome message under 140 letters.' };

  const pictures: { kind: 'logo' | 'banner'; bytes: Uint8Array }[] = [];
  for (const kind of ['logo', 'banner'] as const) {
    const file = formData.get(kind);
    if (!(file instanceof File) || file.size === 0) continue;
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (bytes.length > MAX_PICTURE_BYTES || !isJpeg(bytes)) {
      return { error: 'That picture didn’t work. Please try another one.' };
    }
    pictures.push({ kind, bytes });
  }
  if (isDemoMode()) return {};

  const supabase = await createSupabaseServerClient();
  const paths: Partial<Record<'logo' | 'banner', string>> = {};
  for (const { kind, bytes } of pictures) {
    const path = `${session.academyId}/${kind}-${Date.now()}.jpg`;
    const { error } = await supabase.storage.from('gym-look').upload(path, bytes, { contentType: 'image/jpeg' });
    if (error) return { error: 'That picture didn’t upload. Please try again.' };
    paths[kind] = path;
  }
  const { error } = await supabase.rpc('set_gym_look', {
    p_academy_id: session.academyId,
    p_logo_path: paths.logo ?? null,
    p_banner_path: paths.banner ?? null,
    p_welcome: welcome,
  });
  if (error) return { error: error.code === 'P0001' ? error.message : 'That didn’t save. Please try again.' };
  revalidatePath('/settings/branding');
  return {};
}

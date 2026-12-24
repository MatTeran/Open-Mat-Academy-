'use server';

import { redirect } from 'next/navigation';

import { isDemoMode } from '@/lib/auth/permissions';
import { cleanToken } from '@/lib/parentToken';
import { createSupabaseServerClient } from '@/lib/supabase/server';

/** The parent's yes. Only a tap on the button counts, never just opening the link. */
export async function sayYes(formData: FormData) {
  const token = cleanToken(formData.get('token'));
  if (!token) redirect('/parent-ok');
  if (formData.get('guardian') !== 'on') redirect(`/parent-ok?token=${token}&error=guardian`);
  let ok = isDemoMode();
  if (!ok) {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.rpc('answer_parent_permission', { p_token: token, p_approve: true });
    if (error) redirect(`/parent-ok?token=${token}&error=save`);
    ok = data === true;
  }
  redirect(ok ? '/parent-ok?done=1' : '/parent-ok');
}

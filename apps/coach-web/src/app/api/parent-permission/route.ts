import { NextResponse } from 'next/server';

import { PARENT_SUBJECT, parentPermissionHtml, parentPermissionText } from '@/lib/email/parentPermission';
import { sendEmail } from '@/lib/email/send';
import { siteOrigin } from '@/lib/gym-access/origin';
import { fingerprint, newToken } from '@/lib/parentToken';
import { createSupabaseServerClient } from '@/lib/supabase/server';

const TRY_AGAIN = 'We couldn’t send the email just now. Please try again in a few minutes.';
const say = (message: string, status: number) => NextResponse.json({ message }, { status });

/**
 * The My Gi app asks us to email a teen's parent. The link goes only to the
 * parent. The app gets a separate secret that can check the answer, not give it.
 * The database limits how often one address, and everyone together, can be emailed.
 */
export async function POST(request: Request) {
  let email = '';
  try {
    const body = (await request.json()) as { email?: unknown };
    email = typeof body.email === 'string' ? body.email.trim().toLowerCase().slice(0, 201) : '';
  } catch {
    return say(TRY_AGAIN, 400);
  }

  const secret = newToken();
  const approve = newToken();
  try {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.rpc('request_parent_permission', {
      p_email: email,
      p_secret_hash: fingerprint(secret),
      p_approve_hash: fingerprint(approve),
    });
    // P0001 messages are written for people to read.
    if (error) return error.code === 'P0001' ? say(error.message, 400) : say(TRY_AGAIN, 502);
  } catch {
    return say(TRY_AGAIN, 503);
  }

  const link = `${await siteOrigin()}/parent-ok?token=${approve}`;
  const sent = await sendEmail({
    to: email,
    subject: PARENT_SUBJECT,
    html: parentPermissionHtml(link),
    text: parentPermissionText(link),
  });
  if (!sent) return say(TRY_AGAIN, 502);
  return NextResponse.json({ secret }, { headers: { 'cache-control': 'no-store' } });
}

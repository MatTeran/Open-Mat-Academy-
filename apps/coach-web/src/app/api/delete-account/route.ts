import { createClient } from '@supabase/supabase-js';
import { after, NextResponse } from 'next/server';

import { accountDeletedEmail, gymClosedEmail, newOwnerEmail } from '@/lib/email/accountDeleted';
import { sendEmail } from '@/lib/email/send';
import { getSupabasePublicEnv } from '@/lib/supabase/env';

export const maxDuration = 300;

const TRY_AGAIN = 'We couldn’t delete your account just now. Nothing was deleted. Please try again.';
const say = (message: string, status: number) => NextResponse.json({ message }, { status });

interface Deleted {
  email: string | null;
  new_owners: { email: string | null; gym: string }[];
  closed: { gym: string; emails: string[] }[];
}

/**
 * The apps call this with the person's own sign-in. The database does all the
 * deleting, as that person and only for that person. Then we email whoever needs to know.
 */
export async function POST(request: Request) {
  const token = /^Bearer (\S+)$/.exec(request.headers.get('authorization') ?? '')?.[1];
  if (!token) return say('Sign in again, then try once more.', 401);

  const gyms: Record<string, string> = {};
  try {
    const body = (await request.json()) as { gyms?: unknown };
    for (const [id, choice] of Object.entries((body.gyms ?? {}) as Record<string, unknown>)) {
      if (typeof choice === 'string') gyms[id] = choice;
    }
  } catch {
    return say(TRY_AGAIN, 400);
  }

  let result: Deleted;
  try {
    const { url, anonKey } = getSupabasePublicEnv();
    const supabase = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: `Bearer ${token}` } },
    });
    const { data, error } = await supabase.rpc('delete_my_account', { p_gyms: gyms });
    // P0001 messages are written for people to read.
    if (error) {
      if (error.code === 'P0001') return say(error.message, 400);
      return /jwt/i.test(error.message) ? say('Sign in again, then try once more.', 401) : say(TRY_AGAIN, 502);
    }
    result = data as Deleted;
  } catch {
    return say(TRY_AGAIN, 503);
  }

  after(async () => {
    if (result.email) await sendEmail({ to: result.email, ...accountDeletedEmail() });
    for (const owner of result.new_owners) {
      if (owner.email) await sendEmail({ to: owner.email, ...newOwnerEmail(owner.gym) });
    }
    for (const { gym, emails } of result.closed) {
      for (const to of emails) {
        await sendEmail({ to, ...gymClosedEmail(gym) });
        // The email service takes two a second.
        await new Promise((resolve) => setTimeout(resolve, 600));
      }
    }
  });
  return NextResponse.json({ deleted: true }, { headers: { 'cache-control': 'no-store' } });
}

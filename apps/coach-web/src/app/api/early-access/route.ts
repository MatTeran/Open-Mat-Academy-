import { NextResponse } from 'next/server';

import { earlyAccessEmail, SIGNUP_INBOX, type EarlyAccessSignup } from '@/lib/email/earlyAccess';
import { sendEmail } from '@/lib/email/send';
import { createSupabaseServerClient } from '@/lib/supabase/server';

/** The website (apps/website) lives on its own address, so its browser requests need permission. */
const WEBSITES = ['https://my-gi.app', 'https://www.my-gi.app', 'https://my-gi-website-my-gi.vercel.app'];
const TRY_AGAIN = 'We couldn’t save that just now. Please try again in a few minutes.';

function headers(request: Request): Record<string, string> {
  const origin = request.headers.get('origin') ?? '';
  return {
    'cache-control': 'no-store',
    vary: 'origin',
    ...(WEBSITES.includes(origin)
      ? {
          'access-control-allow-origin': origin,
          'access-control-allow-methods': 'POST',
          'access-control-allow-headers': 'content-type',
        }
      : {}),
  };
}

const text = (value: unknown, max: number) =>
  typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';

export function OPTIONS(request: Request) {
  return new Response(null, { status: 204, headers: headers(request) });
}

/** Saves someone to the early access list, then lets us know by email. */
export async function POST(request: Request) {
  const say = (body: object, status = 200) => NextResponse.json(body, { status, headers: headers(request) });

  let input: Record<string, unknown>;
  try {
    input = ((await request.json()) ?? {}) as Record<string, unknown>;
  } catch {
    return say({ message: TRY_AGAIN }, 400);
  }
  // People never see this field. Bots fill it in.
  if (text(input.website, 10)) return say({ ok: true });

  const person: EarlyAccessSignup = {
    name: text(input.name, 101),
    email: text(input.email, 201).toLowerCase(),
    gym: text(input.gym, 161),
    role: input.role === 'parent' ? 'parent' : 'student',
    gymOnMyGi: input.gymOnMyGi === 'yes' || input.gymOnMyGi === 'no' ? input.gymOnMyGi : 'unsure',
    hasIphone: input.hasIphone === true,
  };
  try {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.rpc('join_early_access', {
      p_name: person.name,
      p_email: person.email,
      p_gym: person.gym,
      p_role: person.role,
      p_gym_on_my_gi: person.gymOnMyGi,
      p_has_iphone: person.hasIphone,
    });
    // P0001 messages are written for people to read.
    if (error) {
      return error.code === 'P0001' ? say({ message: error.message }, 400) : say({ message: TRY_AGAIN }, 502);
    }
  } catch {
    return say({ message: TRY_AGAIN }, 503);
  }

  // They're saved either way, so a missed notice isn't their problem.
  const sent = await sendEmail({ to: SIGNUP_INBOX, reply_to: person.email, ...earlyAccessEmail(person) });
  if (!sent) console.error('Early access sign-up saved, but the notice was not sent.');
  return say({ ok: true });
}

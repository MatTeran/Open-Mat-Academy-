import { NextResponse, type NextRequest } from 'next/server';

import { createSupabaseServerClient } from '@/lib/supabase/server';

/** Finishes "email me a sign-in link" (and invite emails) and opens the dashboard. */
export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  const tokenHash = url.searchParams.get('token_hash');
  const type = url.searchParams.get('type');

  try {
    const supabase = await createSupabaseServerClient();
    if (code) {
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (error) throw error;
    } else if (tokenHash && type) {
      const { error } = await supabase.auth.verifyOtp({
        token_hash: tokenHash,
        type: type as 'magiclink' | 'email' | 'invite' | 'recovery' | 'signup',
      });
      if (error) throw error;
    } else {
      throw new Error('missing code');
    }
  } catch {
    return NextResponse.redirect(new URL('/login?error=link_expired&mode=link', url.origin));
  }

  return NextResponse.redirect(new URL('/command-center', url.origin));
}

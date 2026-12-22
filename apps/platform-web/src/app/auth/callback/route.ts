import { NextResponse, type NextRequest } from 'next/server';

import { createSupabaseServerClient } from '@/lib/supabase/server';

const ALLOWED_NEXT = new Set(['/reset-password', '/overview']);

/** Finishes password-reset (and other emailed) links, then continues. */
export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  const tokenHash = url.searchParams.get('token_hash');
  const type = url.searchParams.get('type');
  const nextParam = url.searchParams.get('next') ?? '/overview';
  const next = ALLOWED_NEXT.has(nextParam) ? nextParam : '/overview';

  try {
    const supabase = await createSupabaseServerClient();
    if (code) {
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (error) throw error;
    } else if (tokenHash && type) {
      const { error } = await supabase.auth.verifyOtp({
        token_hash: tokenHash,
        type: type as 'recovery' | 'magiclink' | 'email' | 'invite' | 'signup',
      });
      if (error) throw error;
    } else {
      throw new Error('missing code');
    }
  } catch {
    return NextResponse.redirect(new URL('/login?error=link_expired', url.origin));
  }
  return NextResponse.redirect(new URL(next, url.origin));
}

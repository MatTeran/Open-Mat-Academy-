import { NextResponse } from 'next/server';

import { cleanToken } from '@/lib/parentToken';
import { createSupabaseServerClient } from '@/lib/supabase/server';

/** Has the parent said yes yet? Asked by the teen's phone, with its own secret. */
export async function POST(request: Request) {
  let secret: string | null = null;
  try {
    secret = cleanToken(((await request.json()) as { secret?: unknown }).secret);
  } catch {
    // Handled below.
  }
  if (!secret) return NextResponse.json({ status: 'expired' });
  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.rpc('parent_permission_status', { p_secret: secret });
    if (error) throw error;
    return NextResponse.json({ status: data }, { headers: { 'cache-control': 'no-store' } });
  } catch {
    return NextResponse.json({ message: 'Try again in a moment.' }, { status: 502 });
  }
}

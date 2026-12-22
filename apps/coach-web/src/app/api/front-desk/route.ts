import { NextResponse } from 'next/server';
import QRCode from 'qrcode';

import { getCoachSession } from '@/lib/auth/session';
import { shortName, type FrontDeskState } from '@/lib/front-desk';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

type DeskRow = {
  academy_name: string | null;
  open?: boolean;
  seconds_left?: number;
  token?: string | null;
  checked_in?: number;
  reserved?: number;
  arrivals?: { name: string; at: string }[];
  class: {
    id: string;
    title: string;
    starts_at: string;
    ends_at: string;
    opens_at: string;
    instructor_name: string | null;
  } | null;
};

/** The class open for check-in right now, with a fresh QR code. Coaches only. */
export async function GET(request: Request) {
  const session = await getCoachSession();
  if (!session) {
    return NextResponse.json({ error: 'Sign in again.' }, { status: 401 });
  }
  let row: DeskRow;
  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.rpc('coach_front_desk', { p_academy_id: session.academyId });
    if (error) {
      return NextResponse.json({ error: 'Could not load check-in. Try again in a moment.' }, { status: 502 });
    }
    row = data as DeskRow;
  } catch {
    return NextResponse.json({ error: 'Check-in is not set up for this gym yet.' }, { status: 503 });
  }

  const origin = new URL(request.url).origin;
  const checkInUrl = row.token ? `${origin}/c/${row.token}` : null;
  const qrSvg = checkInUrl
    ? await QRCode.toString(checkInUrl, {
        type: 'svg',
        margin: 1,
        errorCorrectionLevel: 'M',
        color: { dark: '#000000', light: '#FFFFFF' },
      })
    : null;

  const state: FrontDeskState = {
    academyName: row.academy_name ?? session.academyName,
    open: Boolean(row.open),
    secondsLeft: Math.max(1, Math.min(30, Number(row.seconds_left ?? 30))),
    checkInUrl,
    qrSvg,
    checkedIn: Number(row.checked_in ?? 0),
    reserved: Number(row.reserved ?? 0),
    arrivals: (row.arrivals ?? []).map((item) => ({ name: shortName(item.name ?? ''), at: item.at })),
    class: row.class
      ? {
          id: row.class.id,
          title: row.class.title,
          startsAt: row.class.starts_at,
          endsAt: row.class.ends_at,
          opensAt: row.class.opens_at,
          instructorName: row.class.instructor_name,
        }
      : null,
  };
  return NextResponse.json(state, { headers: { 'cache-control': 'no-store' } });
}

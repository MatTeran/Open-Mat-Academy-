import { NextResponse, type NextRequest } from 'next/server';

import { buildIcs } from '@/lib/calendar/ics';

/**
 * Turns a class into a calendar file. The My Gi app opens this link so the
 * phone offers "Add to Calendar" with the class's date, time and gym address.
 * Public and read-only: it only echoes the values in the link, nothing stored.
 */

function clean(value: string | null, max: number): string {
  return (value ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);
}

export function GET(request: NextRequest) {
  const params = new URL(request.url).searchParams;
  const title = clean(params.get('title'), 120) || 'Jiu Jitsu class';
  const location = clean(params.get('location'), 200);
  const start = new Date(params.get('start') ?? '');
  const end = new Date(params.get('end') ?? '');
  const valid =
    !Number.isNaN(start.getTime()) &&
    !Number.isNaN(end.getTime()) &&
    end.getTime() > start.getTime() &&
    end.getTime() - start.getTime() <= 12 * 3600_000;
  if (!valid) {
    return new NextResponse('That class link is missing its time.', { status: 400 });
  }
  const uid = `${start.getTime()}-${title.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}`;
  const body = buildIcs({ title, start, end, location, uid });
  return new NextResponse(body, {
    headers: {
      'content-type': 'text/calendar; charset=utf-8',
      'content-disposition': 'inline; filename="my-gi-class.ics"',
      'cache-control': 'public, max-age=300',
    },
  });
}

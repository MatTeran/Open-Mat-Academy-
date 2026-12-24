import { NextResponse, type NextRequest } from 'next/server';

import { publicSiteRedirect } from '@/lib/publicSite';
import { updateSession } from '@/lib/supabase/middleware';

export async function middleware(request: NextRequest) {
  const elsewhere = publicSiteRedirect(request.headers.get('host'), request.nextUrl.pathname, request.nextUrl.search);
  if (elsewhere) return NextResponse.redirect(elsewhere, 307);
  // Public page: no sign-in to refresh.
  if (request.nextUrl.pathname === '/privacy') return NextResponse.next();
  return updateSession(request);
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};

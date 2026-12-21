import { headers } from 'next/headers';

/** Public URL of this Coach Web deployment (for links people open on phones). */
export async function siteOrigin(): Promise<string> {
  const configured = process.env.NEXT_PUBLIC_COACH_WEB_URL;
  if (configured) return configured.replace(/\/$/, '');
  const h = await headers();
  const host = h.get('x-forwarded-host') ?? h.get('host') ?? 'localhost:3000';
  const proto = h.get('x-forwarded-proto') ?? (host.startsWith('localhost') ? 'http' : 'https');
  return `${proto}://${host}`;
}

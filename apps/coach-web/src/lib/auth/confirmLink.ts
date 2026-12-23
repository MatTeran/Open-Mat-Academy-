import { safeNext } from '@/lib/gym-signup';

export type LinkType = 'email' | 'recovery';
/** Where the person came from, so they're sent back to the right place. */
export type LinkSource = 'member-app' | 'coach-app' | 'command-center' | 'web';

const ADMIN_ORIGINS = ['https://admin.my-gi.app', 'https://my-gi-command-center.vercel.app'];

export function linkType(value: string | null | undefined): LinkType {
  return value === 'recovery' ? 'recovery' : 'email';
}

/** Link codes are letters, numbers, - and _ only. */
export function cleanTokenHash(value: string | null | undefined): string | null {
  return value && /^[A-Za-z0-9_-]{16,200}$/.test(value) ? value : null;
}

/** `to` comes from the email link, so only addresses we know mean anything. */
export function linkTarget(to: string | null | undefined): { source: LinkSource; next: string } {
  const value = to ?? '';
  if (/^openmat-coach:\/\//.test(value)) return { source: 'coach-app', next: '/command-center' };
  if (/^openmat:\/\//.test(value)) return { source: 'member-app', next: '/command-center' };
  try {
    const url = new URL(value);
    if (ADMIN_ORIGINS.includes(url.origin)) return { source: 'command-center', next: '/overview' };
    return { source: 'web', next: safeNext(url.searchParams.get('next')) };
  } catch {
    return { source: 'web', next: '/command-center' };
  }
}

/** The Command Center finishes its own links, because its sign-in lives on its own address. */
export function commandCenterLink(tokenHash: string, type: LinkType): string {
  const next = type === 'recovery' ? '/reset-password' : '/overview';
  return `${ADMIN_ORIGINS[0]}/auth/callback?token_hash=${encodeURIComponent(tokenHash)}&type=${type}&next=${encodeURIComponent(next)}`;
}

export const APP_LINKS: Partial<Record<LinkSource, { href: string; label: string }>> = {
  'member-app': { href: 'openmat://', label: 'Open My Gi' },
  'coach-app': { href: 'openmat-coach://', label: 'Open My Gi Coach' },
};

/** Opens the Coach app already signed in. The app finishes the link, not this page. */
export function coachAppSignInLink(tokenHash: string): string {
  return `openmat-coach://sign-in?token_hash=${encodeURIComponent(tokenHash)}`;
}

export function isPhone(userAgent: string | null): boolean {
  return /iPhone|iPad|iPod|Android/i.test(userAgent ?? '');
}

export function passwordProblem(password: string, again: string): 'short' | 'match' | null {
  if (password.length < 8) return 'short';
  return password === again ? null : 'match';
}

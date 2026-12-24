import type { AuthSession, AuthUser } from '../../types';

/**
 * Offline demo accounts for friend walkthroughs.
 * Works without Supabase — email/password sign-in maps to these personas.
 */
export interface DemoAccount {
  email: string;
  password: string;
  user: AuthUser;
  label: string;
  app: 'member' | 'coach' | 'both';
}

export const DEMO_PASSWORD = 'demo1234';

export const DEMO_ACCOUNTS: DemoAccount[] = [
  {
    email: 'alex@my-gi.demo',
    password: DEMO_PASSWORD,
    label: 'Member — Alex Chen (Blue 2)',
    app: 'member',
    user: {
      id: 'member-1',
      email: 'alex@my-gi.demo',
      fullName: 'Alex Chen',
    },
  },
  {
    email: 'jordan@my-gi.demo',
    password: DEMO_PASSWORD,
    label: 'Member — Jordan Lee (White 4)',
    app: 'member',
    user: {
      id: 'member-2',
      email: 'jordan@my-gi.demo',
      fullName: 'Jordan Lee',
    },
  },
  {
    email: 'sam@my-gi.demo',
    password: DEMO_PASSWORD,
    label: 'Member — Sam Ortiz (Purple 1)',
    app: 'member',
    user: {
      id: 'member-3',
      email: 'sam@my-gi.demo',
      fullName: 'Sam Ortiz',
    },
  },
];

export function findDemoAccount(email: string, password: string): DemoAccount | null {
  const normalized = email.trim().toLowerCase();
  return (
    DEMO_ACCOUNTS.find(
      (account) => account.email === normalized && account.password === password,
    ) ?? null
  );
}

export function createDemoSession(userId: string): AuthSession {
  return {
    accessToken: `demo-access-${userId}`,
    refreshToken: `demo-refresh-${userId}`,
    userId,
    expiresAt: Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 30,
  };
}

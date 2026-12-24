import type { AuthSession, AuthUser, UserRole } from '../types';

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
      role: 'member',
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
      role: 'member',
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
      role: 'member',
    },
  },
  {
    email: 'coach@my-gi.demo',
    password: DEMO_PASSWORD,
    label: 'Coach — Coach Rivera',
    app: 'coach',
    user: {
      id: 'guest-coach-user',
      email: 'coach@my-gi.demo',
      fullName: 'Coach Rivera',
      role: 'coach',
    },
  },
  {
    email: 'owner@my-gi.demo',
    password: DEMO_PASSWORD,
    label: 'Owner — Chris Smith',
    app: 'coach',
    user: {
      id: 'owner-1',
      email: 'owner@my-gi.demo',
      fullName: 'Chris Smith',
      role: 'owner',
    },
  },
];

export function findDemoAccount(
  email: string,
  password: string,
  appRole?: Extract<UserRole, 'member' | 'coach'>,
): DemoAccount | null {
  const normalized = email.trim().toLowerCase();
  const match = DEMO_ACCOUNTS.find(
    (account) =>
      account.email === normalized && account.password === password,
  );
  if (!match) {
    return null;
  }
  if (appRole === 'member' && match.app === 'coach') {
    return null;
  }
  if (appRole === 'coach' && match.app === 'member') {
    return null;
  }
  return match;
}

export function createDemoSession(userId: string): AuthSession {
  return {
    accessToken: `demo-access-${userId}`,
    refreshToken: `demo-refresh-${userId}`,
    userId,
    expiresAt: Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 30,
  };
}

export const DEMO_HINT_MEMBER =
  'Demo: alex@my-gi.demo / demo1234 (or Continue as Guest)';
export const DEMO_HINT_COACH =
  'Demo: coach@my-gi.demo / demo1234 (or Continue as Coach Guest)';

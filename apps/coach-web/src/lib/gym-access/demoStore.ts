import type { GymAccessOverview, InviteSummary, PendingMember } from './types';

/** Demo-only, process-local state so the page works without Supabase. */
interface DemoGym {
  joinCode: string;
  requiresApproval: boolean;
  pending: PendingMember[];
  invites: InviteSummary[];
}

const gyms = new Map<string, DemoGym>();

const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export function makeJoinCode(random: () => number = Math.random): string {
  let code = '';
  for (let i = 0; i < 6; i += 1) {
    code += CODE_ALPHABET[Math.floor(random() * CODE_ALPHABET.length)];
  }
  return code;
}

function gym(academyId: string): DemoGym {
  let current = gyms.get(academyId);
  if (!current) {
    const now = Date.now();
    current = {
      joinCode: 'K7M2QX',
      requiresApproval: true,
      pending: [
        {
          membershipId: 'demo-pending-1',
          name: 'Jordan Reyes',
          email: 'jordan.reyes@example.com',
          requestedAt: new Date(now - 2 * 60 * 60 * 1000).toISOString(),
        },
        {
          membershipId: 'demo-pending-2',
          name: 'Ava Thompson',
          email: 'ava.t@example.com',
          requestedAt: new Date(now - 26 * 60 * 60 * 1000).toISOString(),
        },
      ],
      invites: [],
    };
    gyms.set(academyId, current);
  }
  return current;
}

export function demoOverview(academyId: string, canManage: boolean): GymAccessOverview {
  const g = gym(academyId);
  return {
    joinCode: g.joinCode,
    requiresApproval: g.requiresApproval,
    canManage,
    pending: [...g.pending],
    invites: [...g.invites],
  };
}

export function demoReview(academyId: string, membershipId: string): PendingMember | null {
  const g = gym(academyId);
  const person = g.pending.find((p) => p.membershipId === membershipId) ?? null;
  g.pending = g.pending.filter((p) => p.membershipId !== membershipId);
  return person;
}

export function demoSetApproval(academyId: string, required: boolean): void {
  gym(academyId).requiresApproval = required;
}

export function demoNewCode(academyId: string): string {
  const code = makeJoinCode();
  gym(academyId).joinCode = code;
  return code;
}

export function demoCreateInvite(academyId: string, email: string | null): string {
  const token = crypto.randomUUID().replace(/-/g, '');
  const now = new Date();
  gym(academyId).invites.unshift({
    token,
    email,
    createdAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString(),
    used: false,
  });
  return token;
}

/** Test helper. */
export function resetDemoGyms(): void {
  gyms.clear();
}

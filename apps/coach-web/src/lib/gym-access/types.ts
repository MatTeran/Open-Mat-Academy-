export interface PendingMember {
  membershipId: string;
  name: string;
  email: string | null;
  requestedAt: string;
}

export interface InviteSummary {
  token: string;
  email: string | null;
  createdAt: string;
  expiresAt: string;
  used: boolean;
}

export interface GymAccessOverview {
  joinCode: string;
  requiresApproval: boolean;
  /** Owners/managers can change settings and make a new code. */
  canManage: boolean;
  pending: PendingMember[];
  invites: InviteSummary[];
}

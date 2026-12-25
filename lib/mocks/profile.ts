import type { AthleteHub } from '../../types/profile';

export const DEFAULT_ATHLETE_HUB: AthleteHub = {
  avatarUri: null,
  beltProgress: {
    belt: 'white',
    stripes: 2,
    promotedAt: '2026-03-01T00:00:00.000Z',
    nextStripeHint: 'Keep consistent mat time — next stripe review in ~8 weeks.',
  },
  membership: {
    plan: 'unlimited',
    status: 'active',
    academyName: 'My Gi · Central Valley',
    memberSince: '2024-03-01T00:00:00.000Z',
    renewsOn: '2026-08-01T00:00:00.000Z',
    priceLabel: '$179 / month',
  },
  paymentMethod: {
    id: 'pm-1',
    brand: 'Visa',
    last4: '4242',
    expMonth: 9,
    expYear: 2028,
    isDefault: true,
  },
  attendanceSummary: {
    monthLabel: 'July 2026',
    classesAttended: 14,
    openMats: 3,
    goal: 16,
    streakDays: 5,
  },
  recentAttendance: [
    {
      id: 'att-1',
      date: '2026-07-24T18:30:00.000Z',
      classTitle: 'Advanced Gi',
      instructor: 'Coach Rivera',
    },
    {
      id: 'att-2',
      date: '2026-07-22T19:00:00.000Z',
      classTitle: 'Fundamentals',
      instructor: 'Coach Ana',
    },
    {
      id: 'att-3',
      date: '2026-07-21T17:00:00.000Z',
      classTitle: 'Open Mat',
      instructor: 'Self-directed',
    },
    {
      id: 'att-4',
      date: '2026-07-19T10:00:00.000Z',
      classTitle: 'Competition Class',
      instructor: 'Coach Rivera',
    },
    {
      id: 'att-5',
      date: '2026-07-17T18:30:00.000Z',
      classTitle: 'No-Gi Intermediate',
      instructor: 'Coach Luis',
    },
  ],
  notifications: {
    classReminders: true,
    academyAnnouncements: true,
    birthdayAlerts: true,
    paymentReminders: true,
    teamChat: false,
  },
  settings: {
    checkInReminders: true,
    shareActivity: false,
    units: 'imperial',
  },
  familyMembers: [
    {
      id: 'fam-1',
      fullName: 'Emma Smith',
      relationship: 'Daughter',
      belt: 'white',
      stripes: 3,
      membershipPlan: 'Kids Program',
    },
    {
      id: 'fam-2',
      fullName: 'Sarah Smith',
      relationship: 'Spouse',
      belt: 'white',
      stripes: 1,
      membershipPlan: 'Fundamentals',
    },
  ],
};

export function formatMembershipPlan(plan: AthleteHub['membership']['plan']): string {
  switch (plan) {
    case 'unlimited':
      return 'Unlimited';
    case 'fundamentals':
      return 'Fundamentals';
    case 'kids':
      return 'Kids';
    case 'drop_in':
      return 'Drop-in';
    default:
      return plan;
  }
}

export function formatMembershipStatus(
  status: AthleteHub['membership']['status'],
): string {
  switch (status) {
    case 'active':
      return 'Active';
    case 'past_due':
      return 'Past due';
    case 'paused':
      return 'Paused';
    case 'canceled':
      return 'Canceled';
    default:
      return status;
  }
}

export function formatBeltRank(belt: AthleteHub['beltProgress']['belt']): string {
  return `${belt.charAt(0).toUpperCase()}${belt.slice(1)}`;
}

export function formatStripeCount(stripes: number): string {
  if (stripes === 0) {
    return 'No stripes';
  }
  return `${stripes} stripe${stripes === 1 ? '' : 's'}`;
}

/** Human time since promotion / time-at-rank start (e.g. "5 Months"). */
export function formatTimeAtRank(startedAt: string, now = new Date()): string {
  const start = new Date(startedAt);
  if (Number.isNaN(start.getTime())) {
    return '—';
  }
  const ms = Math.max(0, now.getTime() - start.getTime());
  const days = Math.floor(ms / (1000 * 60 * 60 * 24));
  if (days < 30) {
    return `${days} Day${days === 1 ? '' : 's'}`;
  }
  const months = Math.floor(days / 30);
  if (months < 12) {
    return `${months} Month${months === 1 ? '' : 's'}`;
  }
  const years = Math.floor(months / 12);
  const rem = months % 12;
  if (rem === 0) {
    return `${years} Year${years === 1 ? '' : 's'}`;
  }
  return `${years}y ${rem}mo`;
}

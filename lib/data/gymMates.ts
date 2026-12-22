import type { PartnerBelt, PartnerLink } from '../../types/workout';

/** A gym-mate who can be linked to a logged roll. */
export interface GymMate {
  userId: string;
  name: string;
  avatarUrl: string | null;
  belt: PartnerBelt;
  stripes: number;
}

/** Belt colours for partner avatars (fill + readable text on top). */
export const PARTNER_BELT_COLORS: Record<PartnerBelt, { fill: string; text: string }> = {
  white: { fill: '#F2F0EA', text: '#20201E' },
  grey: { fill: '#8E8E8E', text: '#FFFFFF' },
  yellow: { fill: '#E5B800', text: '#20201E' },
  orange: { fill: '#E06C1B', text: '#FFFFFF' },
  green: { fill: '#2E8B4E', text: '#FFFFFF' },
  blue: { fill: '#1D4ED8', text: '#FFFFFF' },
  purple: { fill: '#7C3AED', text: '#FFFFFF' },
  brown: { fill: '#78350F', text: '#FFFFFF' },
  black: { fill: '#111111', text: '#FFFFFF' },
};

const BELTS = Object.keys(PARTNER_BELT_COLORS) as PartnerBelt[];

export function normalizeBelt(value: string | null | undefined): PartnerBelt {
  const key = (value ?? '').toLowerCase() as PartnerBelt;
  return BELTS.includes(key) ? key : 'white';
}

export function beltLabel(belt: PartnerBelt, stripes?: number | null): string {
  const name = `${belt.charAt(0).toUpperCase()}${belt.slice(1)} belt`;
  const count = stripes ?? 0;
  if (count <= 0) {
    return name;
  }
  return `${name} · ${count} stripe${count === 1 ? '' : 's'}`;
}

export function partnerInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    return '?';
  }
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function gymMateToLink(mate: GymMate, name = mate.name): PartnerLink {
  return {
    name,
    userId: mate.userId,
    belt: mate.belt,
    stripes: mate.stripes,
    avatarUrl: mate.avatarUrl,
  };
}

/**
 * Demo / guest gym-mates (no real accounts). Used only for suggestions in
 * demo mode so the linking flow can be tried without a live academy.
 */
export const DEMO_GYM_MATES: GymMate[] = [
  { userId: 'demo-mate-marco', name: 'Marco Reyes', avatarUrl: null, belt: 'purple', stripes: 2 },
  { userId: 'demo-mate-james', name: 'James Carter', avatarUrl: null, belt: 'blue', stripes: 3 },
  { userId: 'demo-mate-chris', name: 'Chris Nakamura', avatarUrl: null, belt: 'white', stripes: 4 },
  { userId: 'demo-mate-david', name: 'David Okafor', avatarUrl: null, belt: 'brown', stripes: 1 },
  { userId: 'demo-mate-jordan', name: 'Jordan Silva', avatarUrl: null, belt: 'blue', stripes: 1 },
  { userId: 'demo-mate-alex', name: 'Alex Kim', avatarUrl: null, belt: 'purple', stripes: 0 },
  { userId: 'demo-mate-sam', name: 'Sam Ortiz', avatarUrl: null, belt: 'blue', stripes: 2 },
  { userId: 'demo-mate-diego', name: 'Diego Alvarez', avatarUrl: null, belt: 'purple', stripes: 3 },
  { userId: 'demo-mate-maya', name: 'Maya Brooks', avatarUrl: null, belt: 'white', stripes: 2 },
  { userId: 'demo-mate-riley', name: 'Riley Quinn', avatarUrl: null, belt: 'white', stripes: 0 },
];

export function searchDemoGymMates(query: string): GymMate[] {
  const q = query.trim().toLowerCase();
  const matches = q
    ? DEMO_GYM_MATES.filter((mate) => mate.name.toLowerCase().includes(q))
    : DEMO_GYM_MATES;
  return [...matches]
    .sort((a, b) => {
      const aStarts = a.name.toLowerCase().startsWith(q) ? 0 : 1;
      const bStarts = b.name.toLowerCase().startsWith(q) ? 0 : 1;
      return aStarts - bStarts || a.name.localeCompare(b.name);
    })
    .slice(0, 20);
}

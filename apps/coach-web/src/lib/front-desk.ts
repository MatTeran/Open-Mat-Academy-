/** Front-desk check-in screen: shared shapes and small helpers. */

export interface FrontDeskArrival {
  name: string;
  at: string;
}

export interface FrontDeskState {
  academyName: string;
  open: boolean;
  secondsLeft: number;
  checkInUrl: string | null;
  qrSvg: string | null;
  checkedIn: number;
  reserved: number;
  arrivals: FrontDeskArrival[];
  class: {
    id: string;
    title: string;
    startsAt: string;
    endsAt: string;
    opensAt: string;
    instructorName: string | null;
  } | null;
}

/** "Priya Patel" → "Priya P." — the screen is public, so no full names. */
export function shortName(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    return 'Member';
  }
  if (parts.length === 1) {
    return parts[0];
  }
  return `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.`;
}

/** The sample gym's code. The app only accepts it while looking around the sample gym. */
export const SAMPLE_CHECK_IN_TOKEN = 'sample';

/** Tokens look like <class uuid>.<window>.<signature>. */
export function isCheckInToken(value: string): boolean {
  return value === SAMPLE_CHECK_IN_TOKEN || /^[0-9a-f-]{36}\.[0-9]{1,12}\.[0-9a-f]{20}$/i.test(value);
}

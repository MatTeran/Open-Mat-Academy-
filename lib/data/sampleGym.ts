import type { GymContact, LiveProgress } from '../../services/supabase/liveData';
import type { BeltProgress, PromotionRecord } from '../../types/profile';

/**
 * Made-up data for "Look around with a sample gym", so every feature can be
 * shown without a real gym. Never used for a signed-in account.
 */

/** The code shown by the Coach app's sample front desk. Never checks in a real member. */
export const SAMPLE_CHECK_IN_TOKEN = 'sample';

export const SAMPLE_GYM_CONTACT: GymContact = {
  name: 'Sample gym',
  address: '100 Sample Street, Tracy, CA',
  place: 'Tracy, CA',
  phone: '(209) 555-0142',
  email: 'hello@samplegym.example',
};

const WEEK_MS = 7 * 86_400_000;
const SAMPLE_WEEKS = [3, 2, 0, 3, 4, 3, 2, 4, 3, 3, 4, 2];

export function sampleProgress(belt: BeltProgress, now = new Date()): LiveProgress {
  const weeksSince = (from: Date) =>
    Math.max(0, Math.floor((now.getTime() - from.getTime()) / WEEK_MS));
  const yearWeeks = weeksSince(new Date(now.getFullYear(), 0, 1)) + 1;
  const sincePromotion = belt.promotedAt ? weeksSince(new Date(belt.promotedAt)) * 3 : 0;
  return {
    streak_weeks: 9,
    classes_total: sincePromotion + 148,
    classes_this_month: 11,
    mat_minutes_year: yearWeeks * 3 * 75,
    classes_since_promotion: sincePromotion,
    last_promotion: belt.promotedAt ?? null,
    belt: belt.belt,
    stripes: belt.stripes,
    belt_since: '2024-03-01T00:00:00.000Z',
    weeks: SAMPLE_WEEKS.map((classes, index) => ({
      week: new Date(now.getTime() - (SAMPLE_WEEKS.length - 1 - index) * WEEK_MS).toISOString().slice(0, 10),
      classes,
    })),
    mix_30: { gi: 7, no_gi: 3, open_mat: 2, other: 0 },
    usual: [
      { dow: 2, part: 'evening', open_mat: false, count: 9 },
      { dow: 4, part: 'evening', open_mat: false, count: 8 },
      { dow: 6, part: 'morning', open_mat: true, count: 5 },
    ],
  };
}

export const SAMPLE_PROMOTIONS: PromotionRecord[] = [
  {
    id: 'sample-promo-2',
    type: 'stripe',
    belt: 'white',
    stripes: 2,
    date: '2026-03-01T12:00:00.000Z',
    coachName: 'Coach Rivera',
    notes: 'Guard retention is really coming along. Keep showing up.',
  },
  {
    id: 'sample-promo-1',
    type: 'stripe',
    belt: 'white',
    stripes: 1,
    date: '2025-02-15T12:00:00.000Z',
    coachName: 'Coach Silva',
    notes: null,
  },
];

const scanListeners = new Set<() => void>();

/** Acts as if the member had just scanned the sample front-desk code. */
export function scanSampleCode(): void {
  scanListeners.forEach((listener) => listener());
}

export function onSampleScan(listener: () => void): () => void {
  scanListeners.add(listener);
  return () => {
    scanListeners.delete(listener);
  };
}

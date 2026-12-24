import type { AgeAnswer } from '../types';

export const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

/**
 * We ask for a month, not a day, so someone counts as a year older once their
 * birth month is over. Month is 1 to 12.
 */
export function ageGroupFor(month: number, year: number, now = new Date()): AgeAnswer['ageGroup'] | 'child' {
  const age = now.getFullYear() - year - (now.getMonth() + 1 > month ? 0 : 1);
  return age >= 18 ? 'adult' : age >= 13 ? 'teen' : 'child';
}

/** This year first, back 100 years. */
export function birthYears(now = new Date()): number[] {
  return Array.from({ length: 101 }, (_, index) => now.getFullYear() - index);
}

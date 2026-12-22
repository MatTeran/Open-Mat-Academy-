import type { LiveProgress } from '../services/supabase/liveData';

const DAYS = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function matHours(progress: LiveProgress): number {
  return Math.round((progress.mat_minutes_year ?? 0) / 60);
}

/** "Tue & Thu evenings · Sat open mat" from the member's most common slots. */
export function usualTrainingLabel(progress: LiveProgress): string | null {
  const slots = progress.usual ?? [];
  if (slots.length === 0) {
    return null;
  }
  const groups = new Map<string, number[]>();
  for (const slot of slots) {
    const key = slot.open_mat ? 'open mat' : `${slot.part}s`;
    groups.set(key, [...(groups.get(key) ?? []), slot.dow]);
  }
  return Array.from(groups.entries())
    .map(([key, days]) => `${days.sort().map((d) => DAYS[d] ?? '').join(' & ')} ${key}`)
    .join(' · ');
}

/** Whole months (or weeks, when short) since a date. */
export function timeSince(iso: string | null, now = new Date()): string | null {
  if (!iso) {
    return null;
  }
  const start = new Date(iso);
  if (Number.isNaN(start.getTime())) {
    return null;
  }
  const months =
    (now.getFullYear() - start.getFullYear()) * 12 + (now.getMonth() - start.getMonth()) -
    (now.getDate() < start.getDate() ? 1 : 0);
  if (months >= 1) {
    return months === 1 ? '1 month' : `${months} months`;
  }
  const weeks = Math.max(0, Math.floor((now.getTime() - start.getTime()) / (7 * 86400000)));
  return weeks === 1 ? '1 week' : `${weeks} weeks`;
}

export function mixPercents(progress: LiveProgress): { label: string; percent: number }[] {
  const mix = progress.mix_30 ?? { gi: 0, no_gi: 0, open_mat: 0, other: 0 };
  const total = mix.gi + mix.no_gi + mix.open_mat + mix.other;
  if (total === 0) {
    return [];
  }
  return [
    { label: 'Gi', percent: mix.gi },
    { label: 'No-Gi', percent: mix.no_gi },
    { label: 'Open mat', percent: mix.open_mat },
    { label: 'Other', percent: mix.other },
  ]
    .filter((item) => item.percent > 0)
    .map((item) => ({ ...item, percent: Math.round((item.percent / total) * 100) }));
}

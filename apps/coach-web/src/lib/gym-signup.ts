/** Shared, testable bits of the "Add your gym" sign-up. */

export const US_TIMEZONES = [
  { value: 'America/Los_Angeles', label: 'Pacific' },
  { value: 'America/Denver', label: 'Mountain' },
  { value: 'America/Phoenix', label: 'Arizona' },
  { value: 'America/Chicago', label: 'Central' },
  { value: 'America/New_York', label: 'Eastern' },
  { value: 'America/Anchorage', label: 'Alaska' },
  { value: 'Pacific/Honolulu', label: 'Hawaii' },
] as const;

/** One tidy line, no control characters, never longer than `max`. */
export function cleanLine(value: unknown, max: number): string {
  return String(value ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

/** Where a sign-in link may send someone. Only our own pages, never elsewhere. */
export function safeNext(value: string | null | undefined): string {
  if (value && /^\/start(\?[A-Za-z0-9=&%+._~-]*)?$/.test(value)) {
    return value;
  }
  if (value && /^\/coach-invite\?token=[a-f0-9]{16,64}$/.test(value)) {
    return value;
  }
  return '/command-center';
}

export function startPath(gym: string): string {
  const name = cleanLine(gym, 80);
  return name ? `/start?gym=${encodeURIComponent(name).replace(/'/g, '%27').replace(/[()!*]/g, '')}` : '/start';
}

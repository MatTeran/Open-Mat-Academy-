/** Days of the week as the database counts them: 1 = Monday … 7 = Sunday. */
export const WEEK_DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function toKey(date: Date): string {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-');
}

/** Noon, so a clock change never moves the day. */
function fromKey(key: string): Date {
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year, month - 1, day, 12);
}

export function addDaysToKey(key: string, days: number): string {
  const date = fromKey(key);
  date.setDate(date.getDate() + days);
  return toKey(date);
}

export function weekDayOf(key: string): number {
  return fromKey(key).getDay() || 7;
}

/** "2027-01-06" → "Wed, Jan 6" */
export function formatDay(key: string): string {
  const date = fromKey(key);
  return `${WEEK_DAYS[weekDayOf(key) - 1].slice(0, 3)}, ${MONTHS[date.getMonth()]} ${date.getDate()}`;
}

/** "Jan 6", "Wed, January 6", "1/6", "1/6/2027" or "2027-01-06". Null if it isn't a day. */
export function parseDay(text: string, today: string): string | null {
  const value = text.trim();
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(value);
  const slash = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{2}|\d{4}))?$/.exec(value);
  const word = /^(?:[a-z]+,?\s+)?([a-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(\d{4}))?$/i.exec(value);
  let year: number | null = null;
  let month = 0;
  let day = 0;
  if (iso) [year, month, day] = [Number(iso[1]), Number(iso[2]), Number(iso[3])];
  else if (slash) [year, month, day] = [slash[3] ? Number(slash[3].padStart(4, '20')) : null, Number(slash[1]), Number(slash[2])];
  else if (word) {
    month = MONTHS.findIndex((name) => name.toLowerCase() === word[1].slice(0, 3).toLowerCase()) + 1;
    [year, day] = [word[3] ? Number(word[3]) : null, Number(word[2])];
  }
  const build = (y: number) => {
    const date = new Date(y, month - 1, day, 12);
    return month >= 1 && date.getMonth() === month - 1 && date.getDate() === day ? toKey(date) : null;
  };
  if (!month || !day) return null;
  if (year) return build(year);
  // No year typed: the next time that day comes around.
  const thisYear = Number(today.slice(0, 4));
  const key = build(thisYear);
  return key && key >= today ? key : build(thisYear + 1);
}

/** [1, 3, 5] → "Monday, Wednesday and Friday" */
export function listDays(days: number[]): string {
  const names = [...days].sort().map((day) => WEEK_DAYS[day - 1]);
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : (names[0] ?? '');
}

/** Every matching day from `start`, up to 8 weeks ahead. */
export function weeklyDates(days: number[], start: string): string[] {
  return Array.from({ length: 57 }, (_, index) => addDaysToKey(start, index)).filter((key) => days.includes(weekDayOf(key)));
}

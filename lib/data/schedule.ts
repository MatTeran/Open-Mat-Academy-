import type {
  ClassLevel,
  ScheduleClass,
  ScheduleFilter,
  ScheduleGiFilter,
  Weekday,
} from '../../types/schedule';

export const WEEKDAYS: { key: Weekday; label: string; short: string }[] = [
  { key: 'mon', label: 'Monday', short: 'Mon' },
  { key: 'tue', label: 'Tuesday', short: 'Tue' },
  { key: 'wed', label: 'Wednesday', short: 'Wed' },
  { key: 'thu', label: 'Thursday', short: 'Thu' },
  { key: 'fri', label: 'Friday', short: 'Fri' },
  { key: 'sat', label: 'Saturday', short: 'Sat' },
  { key: 'sun', label: 'Sunday', short: 'Sun' },
];

export const SCHEDULE_FILTERS: { key: ScheduleFilter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'adult_bjj', label: 'Adult BJJ' },
  { key: 'youth_bjj', label: 'Youth BJJ' },
  { key: 'pee_wee_bjj', label: 'Pee Wee' },
  { key: 'womens_bjj', label: "Women's BJJ" },
  { key: 'boxing', label: 'Boxing' },
  { key: 'muay_thai', label: 'Muay Thai' },
  { key: 'wrestling', label: 'Wrestling' },
  { key: 'peak_performance', label: 'Peak Perf.' },
  { key: 'taekwondo', label: 'TKD' },
  { key: 'open_mat', label: 'Open Mat' },
];

export const SCHEDULE_GI_FILTERS: {
  key: ScheduleGiFilter;
  label: string;
}[] = [
  { key: 'all', label: 'All formats' },
  { key: 'gi', label: 'BJJ · Gi' },
  { key: 'no_gi', label: 'BJJ · No-Gi' },
];

export const CLASS_LEVEL_LABELS: Record<ClassLevel, string> = {
  adult_bjj: 'Adult BJJ',
  youth_bjj: 'Youth BJJ',
  pee_wee_bjj: 'Pee Wee BJJ',
  womens_bjj: "Women's BJJ",
  boxing: 'Boxing',
  muay_thai: 'Muay Thai',
  wrestling: 'Wrestling',
  peak_performance: 'Peak Performance',
  taekwondo: 'Tae Kwon Do',
  open_mat: 'Open Mat / Gym',
};

/** Flyer legend colors for schedule chips. */
export const CLASS_LEVEL_COLORS: Record<ClassLevel, string> = {
  adult_bjj: '#1E3A8A',
  youth_bjj: '#14B8A6',
  pee_wee_bjj: '#86EFAC',
  womens_bjj: '#EC4899',
  boxing: '#EF4444',
  muay_thai: '#FB923C',
  wrestling: '#8B5CF6',
  peak_performance: '#166534',
  taekwondo: '#FDE047',
  open_mat: '#FEF3C7',
};

function cls(
  day: Weekday,
  startTime: string,
  endTime: string,
  title: string,
  level: ClassLevel,
  giType: ScheduleClass['giType'],
  instructor: string,
  extras: Partial<Pick<ScheduleClass, 'spotsLeft' | 'note' | 'id'>> = {},
): ScheduleClass {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 28);
  return {
    id: extras.id ?? `${day}-${startTime.replace(':', '')}-${slug}`,
    day,
    title,
    startTime,
    endTime,
    instructor,
    giType,
    level,
    spotsLeft: extras.spotsLeft ?? 12,
    note: extras.note,
  };
}

/**
 * Official My Gi weekly class board
 * (3200 Naglee Rd STE #106, Tracy CA).
 */
export const WEEKLY_SCHEDULE: ScheduleClass[] = [
  // —— Monday ——
  cls('mon', '05:30', '06:30', 'Jiu Jitsu GI', 'adult_bjj', 'gi', 'Coach Rivera', {
    spotsLeft: 10,
  }),
  cls('mon', '11:00', '12:30', 'Jiu Jitsu GI', 'adult_bjj', 'gi', 'Coach Silva', {
    id: 'mon-1100-jiu-jitsu-gi',
    spotsLeft: 14,
  }),
  cls('mon', '16:00', '16:30', 'Pee Wee BJJ (Ages 4–7)', 'pee_wee_bjj', 'gi', 'Coach Park', {
    spotsLeft: 8,
  }),
  cls('mon', '16:30', '17:30', 'Youth BJJ (Ages 8–12)', 'youth_bjj', 'gi', 'Coach Park', {
    spotsLeft: 10,
  }),
  cls('mon', '16:30', '17:30', "Women's BJJ", 'womens_bjj', 'gi', 'Coach Mendes', {
    id: 'mon-1630-womens-bjj',
    spotsLeft: 10,
  }),
  cls('mon', '19:00', '20:30', 'Adult/Teen BJJ (No GI)', 'adult_bjj', 'no_gi', 'Coach Rivera', {
    spotsLeft: 12,
  }),

  // —— Tuesday ——
  cls('tue', '16:00', '16:30', 'Pee Wee BJJ (Ages 4–7)', 'pee_wee_bjj', 'gi', 'Coach Park', {
    spotsLeft: 8,
  }),
  cls('tue', '16:30', '17:30', 'Youth BJJ (Ages 8–12)', 'youth_bjj', 'gi', 'Coach Park', {
    spotsLeft: 10,
  }),
  cls('tue', '19:00', '20:30', 'Adult/Teen BJJ (GI)', 'adult_bjj', 'gi', 'Coach Mendes', {
    spotsLeft: 14,
  }),

  // —— Wednesday ——
  cls('wed', '05:30', '06:30', 'Jiu Jitsu GI', 'adult_bjj', 'gi', 'Coach Rivera', {
    spotsLeft: 10,
  }),
  cls('wed', '10:00', '11:00', "Women's BJJ", 'womens_bjj', 'gi', 'Coach Mendes', {
    id: 'wed-1000-womens-bjj',
    spotsLeft: 10,
  }),
  cls('wed', '11:00', '12:30', 'Jiu Jitsu GI', 'adult_bjj', 'gi', 'Coach Silva', {
    id: 'wed-1100-jiu-jitsu-gi',
    spotsLeft: 14,
  }),
  cls('wed', '16:00', '16:30', 'Pee Wee BJJ (Ages 4–7)', 'pee_wee_bjj', 'gi', 'Coach Park', {
    spotsLeft: 8,
  }),
  cls('wed', '16:30', '17:30', 'Youth BJJ (Ages 8–12)', 'youth_bjj', 'gi', 'Coach Park', {
    spotsLeft: 10,
  }),
  cls('wed', '19:00', '20:30', 'Adult/Teen BJJ (No GI)', 'adult_bjj', 'no_gi', 'Coach Rivera', {
    spotsLeft: 12,
  }),

  // —— Thursday ——
  cls('thu', '16:00', '16:30', 'Pee Wee BJJ (No GI Ages 4–7)', 'pee_wee_bjj', 'no_gi', 'Coach Park', {
    spotsLeft: 8,
  }),
  cls('thu', '16:30', '17:30', 'Youth BJJ (No GI Ages 8–12)', 'youth_bjj', 'no_gi', 'Coach Park', {
    spotsLeft: 10,
  }),
  cls('thu', '19:00', '20:30', 'Adult/Teen BJJ (GI)', 'adult_bjj', 'gi', 'Coach Rivera', {
    spotsLeft: 14,
  }),

  // —— Friday ——
  cls('fri', '05:30', '06:30', 'Jiu Jitsu GI', 'adult_bjj', 'gi', 'Coach Mendes', {
    spotsLeft: 10,
  }),
  cls('fri', '11:00', '12:30', 'Jiu Jitsu GI', 'adult_bjj', 'gi', 'Coach Silva', {
    id: 'fri-1100-jiu-jitsu-gi',
    spotsLeft: 14,
  }),
  cls('fri', '16:00', '16:30', 'Pee Wee BJJ (Ages 4–7)', 'pee_wee_bjj', 'gi', 'Coach Park', {
    spotsLeft: 8,
  }),
  cls('fri', '16:30', '17:30', 'Youth BJJ (Ages 8–12)', 'youth_bjj', 'gi', 'Coach Park', {
    spotsLeft: 10,
  }),
  cls('fri', '19:00', '20:30', 'Adult/Teen Takedown', 'adult_bjj', 'gi_no_gi', 'Coach Rivera', {
    spotsLeft: 12,
  }),

  // —— Saturday ——
  cls('sat', '10:00', '12:00', 'Open Mat (GI / No GI)', 'open_mat', 'gi_no_gi', 'Coach Silva', {
    spotsLeft: 30,
  }),

  // —— Sunday ——
];

export const SCHEDULE_META = {
  academy: 'My Gi',
  address: '3200 Naglee Rd, STE #106, Tracy CA',
  phone: '(209) 752-8013',
  website: 'openmatacademy.com',
  notes: ['Saturday open mat: 10 AM–12 PM'],
} as const;

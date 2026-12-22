import type {
  AchievementBadge,
  Challenge,
  RecentAchievement,
  TrainingDayStatus,
  TrainingStreak,
} from '../types/journey';

/** One class the member checked in to. */
export interface JourneyVisit {
  /** YYYY-MM-DD in the gym's calendar. */
  date: string;
  /** HH:mm */
  startTime: string;
  isOpenMat: boolean;
}

export interface JourneyFacts {
  visits: JourneyVisit[];
  /** Techniques logged, with the date of each session. */
  techniques: { id: string; date: string }[];
}

export const XP_PER_CLASS = 100;
const DAY_KEYS: TrainingDayStatus['key'][] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const DAY_LABELS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

function key(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}
function addDays(date: Date, days: number): Date {
  const next = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  next.setDate(next.getDate() + days);
  return next;
}
function monday(date: Date): Date {
  return addDays(date, -((date.getDay() + 6) % 7));
}
const isEarly = (visit: JourneyVisit) => visit.startTime <= '06:00';
const isEvening = (visit: JourneyVisit) => visit.startTime >= '18:00';

/** Weeks in a row with at least one class. This week only counts once trained. */
export function weekStreaks(visits: JourneyVisit[], now: Date): { current: number; best: number } {
  const weeks = new Set(
    visits.map((visit) => {
      const [y, m, d] = visit.date.split('-').map(Number);
      return key(monday(new Date(y, m - 1, d)));
    }),
  );
  let cursor = monday(now);
  if (!weeks.has(key(cursor))) cursor = addDays(cursor, -7);
  let current = 0;
  while (weeks.has(key(cursor))) {
    current += 1;
    cursor = addDays(cursor, -7);
  }
  let best = 0;
  for (const week of weeks) {
    const [y, m, d] = week.split('-').map(Number);
    let start = new Date(y, m - 1, d);
    if (weeks.has(key(addDays(start, -7)))) continue;
    let run = 0;
    while (weeks.has(key(start))) {
      run += 1;
      start = addDays(start, 7);
    }
    best = Math.max(best, run);
  }
  return { current, best };
}

export function buildLiveStreak(visits: JourneyVisit[], now: Date): TrainingStreak {
  const start = monday(now);
  const days = new Set(visits.map((visit) => visit.date));
  const weekDays = DAY_KEYS.map((day, index) => {
    const date = key(addDays(start, index));
    return { key: day, label: DAY_LABELS[index], completed: days.has(date), isToday: date === key(now) };
  });
  const { current, best } = weekStreaks(visits, now);
  return {
    currentStreak: current,
    bestStreak: best,
    weeklyTrainingDays: weekDays.filter((day) => day.completed).length,
    weekDays,
    unit: 'week',
  };
}

function longestDayRun(visits: JourneyVisit[]): number {
  const days = new Set(visits.map((visit) => visit.date));
  let best = 0;
  for (const day of days) {
    const [y, m, d] = day.split('-').map(Number);
    let cursor = new Date(y, m - 1, d);
    if (days.has(key(addDays(cursor, -1)))) continue;
    let run = 0;
    while (days.has(key(cursor))) {
      run += 1;
      cursor = addDays(cursor, 1);
    }
    best = Math.max(best, run);
  }
  return best;
}

/** Date the member reached `target`, from dates in any order. */
function reachedOn(dates: string[], target: number): string | null {
  return [...dates].sort()[target - 1] ?? null;
}

export function buildLiveBadges(catalog: AchievementBadge[], facts: JourneyFacts): AchievementBadge[] {
  const firstSeen = new Map<string, string>();
  for (const item of [...facts.techniques].sort((a, b) => a.date.localeCompare(b.date))) {
    if (!firstSeen.has(item.id)) firstSeen.set(item.id, item.date);
  }
  const dates = (list: JourneyVisit[]) => list.map((visit) => visit.date);
  return catalog.map((badge) => {
    let earned: string[] = [];
    let progress = 0;
    switch (badge.requirementType) {
      case 'classes': earned = dates(facts.visits); break;
      case 'open_mats': earned = dates(facts.visits.filter((visit) => visit.isOpenMat)); break;
      case 'early_bird_classes': earned = dates(facts.visits.filter(isEarly)); break;
      case 'evening_classes': earned = dates(facts.visits.filter(isEvening)); break;
      case 'techniques': earned = Array.from(firstSeen.values()); break;
      case 'streak_days': progress = longestDayRun(facts.visits); break;
      default: progress = 0; // Not tracked yet: stays locked rather than pretending.
    }
    if (earned.length > 0) progress = earned.length;
    const isUnlocked = progress >= badge.requirementTarget;
    return {
      ...badge,
      currentProgress: Math.min(progress, badge.requirementTarget),
      isUnlocked,
      unlockedAt: isUnlocked && earned.length > 0 ? reachedOn(earned, badge.requirementTarget) : null,
    };
  });
}

export function buildLiveChallenges(catalog: Challenge[], facts: JourneyFacts, now: Date): Challenge[] {
  return catalog.map((challenge) => {
    const start = challenge.period === 'weekly' ? monday(now) : new Date(now.getFullYear(), now.getMonth(), 1);
    const end = challenge.period === 'weekly' ? addDays(start, 6) : new Date(now.getFullYear(), now.getMonth() + 1, 0);
    const inside = (date: string) => date >= key(start) && date <= key(end);
    const visits = facts.visits.filter((visit) => inside(visit.date));
    let progress = visits.length;
    if (challenge.type === 'open_mats') progress = visits.filter((visit) => visit.isOpenMat).length;
    if (challenge.type === 'early_bird') progress = visits.filter(isEarly).length;
    if (challenge.type === 'night_owl') progress = visits.filter(isEvening).length;
    if (challenge.type === 'learn_techniques') {
      const before = new Set(facts.techniques.filter((item) => item.date < key(start)).map((item) => item.id));
      progress = new Set(
        facts.techniques.filter((item) => inside(item.date) && !before.has(item.id)).map((item) => item.id),
      ).size;
    }
    return {
      ...challenge,
      currentProgress: Math.min(progress, challenge.target),
      startDate: start.toISOString(),
      endDate: new Date(end.getFullYear(), end.getMonth(), end.getDate(), 23, 59, 59).toISOString(),
      status: progress >= challenge.target ? 'completed' : 'active',
    };
  });
}

export function recentFrom(badges: AchievementBadge[]): RecentAchievement[] {
  return badges
    .filter((badge) => badge.isUnlocked && badge.unlockedAt)
    .sort((a, b) => (b.unlockedAt ?? '').localeCompare(a.unlockedAt ?? ''))
    .slice(0, 6)
    .map((badge) => ({ id: `live-${badge.id}`, badgeId: badge.id, name: badge.name, unlockedAt: badge.unlockedAt! }));
}
